import { z } from 'zod';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  criarErroPublicoSemCampos,
  statusErroHttp,
  type CodigoErro,
} from '../../../packages/contracts/src/erros.ts';
import {
  acompanhamentoFamiliaRpcSchema,
  acompanhamentoFamiliaSchema,
  caminhoAcompanhamentoFamilia,
  caminhoPublicacoesFamilia,
  dadosPublicacaoFamilia,
  erroPortalFamiliaRpcSchema,
  gravarPublicacaoFamiliaSchema,
  publicacaoFamiliaConfirmadaSchema,
} from '../../../packages/contracts/src/portal-familia.ts';
import type { AdaptadorCifra } from '../../../packages/contracts/src/rpc.ts';
import { casarCaminho } from '../../../supabase/functions/_shared/edge/caminho-edge.ts';
import { credencialAuthRejeitada, type criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import type { carregarCofreNativo } from './cofre-nativo.ts';
import { criarIdempotenciaNativa } from './idempotencia-nativa.ts';
import { lerJsonLimitado } from './ler-json-ate-8-kib.ts';

const civil = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

function calcularIdade(nascimento: string) {
  const hoje = civil.format(new Date());
  const data = z.iso.date().parse(nascimento);
  const idade =
    Number(hoje.slice(0, 4)) - Number(data.slice(0, 4)) - Number(hoje.slice(5) < data.slice(5));
  return idade >= 0 && idade <= 130 ? idade : null;
}

function webpValido(base64: string) {
  try {
    const binario = atob(base64);
    if (btoa(binario) !== base64 || !binario.startsWith('RIFF') || binario.slice(8, 12) !== 'WEBP')
      return false;
    const bytes = Uint8Array.from(binario, (letra) => letra.charCodeAt(0));
    if (bytes.length < 30) return false;
    const cabecalho = new DataView(bytes.buffer);
    if (cabecalho.getUint32(4, true) !== bytes.length - 8) return false;
    const bloco = binario.slice(12, 16);
    if (bloco !== 'VP8 ' || binario.slice(23, 26) !== '\x9d\x01\x2a') return false;
    const largura = cabecalho.getUint16(26, true) & 0x3fff;
    const altura = cabecalho.getUint16(28, true) & 0x3fff;
    return largura > 0 && largura <= 512 && altura > 0 && altura <= 512;
  } catch {
    return false;
  }
}

function aadPublicacao(registro_id: string) {
  return {
    tabela: 'cadastro.portal_familia_publicacao',
    registro_id,
    campo: 'conteudo',
    formato: 1,
  } as const;
}

async function projetarAcompanhamento(
  resposta: z.output<typeof acompanhamentoFamiliaRpcSchema>,
  cifra: Pick<AdaptadorCifra, 'decifrar'>,
) {
  const { paciente_id, publicacoes, nascimento, retorno } = resposta;
  const dados: z.output<typeof acompanhamentoFamiliaSchema> = {
    paciente_id,
    identidade: null,
    compromissos: [],
    recados: [],
    retorno,
  };
  if (publicacoes.length === 0) return dados;
  const decifradas = await Promise.all(
    publicacoes.map((row) => cifra.decifrar(row.conteudo, aadPublicacao(row.revisao_id))),
  );
  for (const [indice, registro] of publicacoes.entries()) {
    const valor: unknown = JSON.parse(decifradas[indice] ?? '');
    switch (registro.tipo) {
      case 'identidade': {
        const { foto, exibir_idade, condicao, modalidade } =
          dadosPublicacaoFamilia.identidade.parse(valor);
        const idade =
          exibir_idade && nascimento
            ? calcularIdade(
                await cifra.decifrar(nascimento, {
                  tabela: 'cadastro.paciente',
                  registro_id: paciente_id,
                  campo: 'data_nascimento',
                  formato: nascimento.formato,
                }),
              )
            : null;
        dados.identidade = {
          foto: foto && webpValido(foto) ? foto : null,
          idade,
          condicao,
          modalidade,
        };
        break;
      }
      case 'compromisso':
        dados.compromissos.push({
          ...dadosPublicacaoFamilia.compromisso.parse(valor),
          id: registro.id,
        });
        break;
      case 'recado':
        dados.recados.push({
          ...dadosPublicacaoFamilia.recado.parse(valor),
          id: registro.id,
          instante: registro.publicado_em,
        });
        break;
    }
  }
  return acompanhamentoFamiliaSchema.parse(dados);
}

export async function atenderAcompanhamentoFamilia(
  request: Request,
  contexto: ReturnType<typeof criarContextoAuthNativo>,
  carregarCofre: () => ReturnType<typeof carregarCofreNativo>,
  keyIdAtestado: string,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const headers = {
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };
  const erro = (codigo: CodigoErro) =>
    Response.json(criarErroPublicoSemCampos(codigo, requestId), {
      status: statusErroHttp[codigo],
      headers,
    });
  const url = new URL(request.url);
  const gravar = request.method === 'PUT';
  const rota = casarCaminho(
    [gravar ? caminhoPublicacoesFamilia : caminhoAcompanhamentoFamilia],
    url.pathname,
  );
  if (!rota || (!gravar && request.method !== 'GET')) return erro('nao_encontrado');
  if (url.search || (gravar && request.headers.get('origin') !== contexto.origem))
    return erro('entrada_invalida');

  const caso = uuidSchema.safeParse(rota.parametros.paciente_id);
  const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
  if (!caso.success || !sessao.success) return erro('entrada_invalida');
  const pacienteId = caso.data.toLowerCase();
  const sessaoId = sessao.data.toLowerCase();

  try {
    const usuario = await contexto.cliente.auth.getUser();
    request.signal.throwIfAborted();
    if (contexto.cookiesAlterados) return erro('nao_autenticado');
    if (usuario.error)
      return erro(
        credencialAuthRejeitada(usuario.error) ? 'nao_autenticado' : 'servico_indisponivel',
      );
    if (!usuario.data.user) return erro('nao_autenticado');

    const publicacao = gravar
      ? gravarPublicacaoFamiliaSchema.safeParse(
          await lerJsonLimitado(request, 21_000).catch(() => null),
        )
      : null;
    if (publicacao && !publicacao.success) return erro('entrada_invalida');
    const cofre = await carregarCofre();
    let entrada: Record<string, unknown> = { tipo: 'consultar', paciente_id: pacienteId };
    if (publicacao?.success) {
      const { tipo } = publicacao.data;
      const id = publicacao.data.id.toLowerCase();
      if (
        (tipo === 'identidade' && id !== pacienteId) ||
        (tipo !== 'identidade' && tipo !== 'retirar' && id === pacienteId)
      )
        return erro('entrada_invalida');
      if (
        tipo === 'identidade' &&
        publicacao.data.dados.foto &&
        !webpValido(publicacao.data.dados.foto)
      )
        return erro('entrada_invalida');
      if (
        tipo === 'compromisso' &&
        publicacao.data.dados.fim &&
        Date.parse(publicacao.data.dados.fim) <= Date.parse(publicacao.data.dados.inicio)
      )
        return erro('entrada_invalida');
      entrada = { id, tipo, paciente_id: pacienteId };
      if (tipo !== 'retirar') {
        const { dados, visivel } = publicacao.data;
        const revisao_id = crypto.randomUUID();
        const digest = await criarIdempotenciaNativa(cofre.cifra).calcularDigestIdempotencia(
          cofre.atestador.canonicalizar({
            operacao: 'api.gravar_publicacao_familia',
            paciente_id: pacienteId,
            autor_id: usuario.data.user.id,
            id,
            tipo,
            visivel,
            dados,
          }),
        );
        entrada = {
          ...entrada,
          revisao_id,
          digest,
          visivel,
          inicio: tipo === 'compromisso' ? publicacao.data.dados.inicio : null,
          exibir_idade: tipo === 'identidade' && publicacao.data.dados.exibir_idade,
          conteudo: await cofre.cifra.cifrar(JSON.stringify(dados), aadPublicacao(revisao_id)),
        };
      }
    }
    const agora = Date.now();
    const prova = await cofre.atestador.atestarEntrada(
      {
        key_id: keyIdAtestado,
        emitido_em: new Date(agora).toISOString(),
        expira_em: new Date(agora + 30_000).toISOString(),
        request_id: requestId,
        usuario_id: usuario.data.user.id,
        session_id: sessaoId,
        operacao: gravar ? 'api.gravar_publicacao_familia' : 'api.consultar_acompanhamento_familia',
      },
      entrada,
    );
    const comando = {
      entrada: { ...entrada, atestado: prova.atestado },
      entrada_canonica: prova.entradaCanonica,
      dados_canonicos: prova.dadosCanonicos,
    };
    request.signal.throwIfAborted();
    const resultado = await contexto.cliente.schema('api').rpc('acompanhamento_familia', {
      p_sessao_id: sessaoId,
      p_request_id: requestId,
      p_paciente_id: pacienteId,
      p_comando: comando,
    });
    request.signal.throwIfAborted();
    if (contexto.cookiesAlterados) return erro('nao_autenticado');
    if (resultado.error)
      return erro(
        resultado.status === 401
          ? 'nao_autenticado'
          : resultado.error.code === 'PGRST202'
            ? 'nao_encontrado'
            : 'servico_indisponivel',
      );
    const negativa = erroPortalFamiliaRpcSchema.safeParse(resultado.data);
    if (negativa.success) return erro(negativa.data.erro.codigo);
    if (resultado.data?.erro?.codigo === 'conflito') return erro('conflito');
    if (gravar) {
      const dados = publicacaoFamiliaConfirmadaSchema.parse(resultado.data);
      return Response.json({ dados, request_id: requestId }, { headers });
    }
    const cifrada = acompanhamentoFamiliaRpcSchema.parse(resultado.data);
    if (cifrada.paciente_id !== pacienteId) return erro('servico_indisponivel');
    const dados = await projetarAcompanhamento(cifrada, cofre.cifra);
    request.signal.throwIfAborted();
    return Response.json({ dados, request_id: requestId }, { headers });
  } catch {
    return erro('servico_indisponivel');
  }
}
