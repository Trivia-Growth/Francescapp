import { z } from 'zod';
import { conteudoEvolucaoDiarioSchema } from '../../../packages/contracts/src/diario.ts';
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
  conflitoVersaoPublicacaoFamiliaSchema,
  dadosPublicacaoFamilia,
  erroPortalFamiliaRpcSchema,
  erroGravarPublicacaoFamiliaRpcSchema,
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

/** Aceita só a forma simples: RIFF com um único bloco `VP8 ` de quadro-chave visível.
 * Bytes depois do bloco, VP8X, ALPH, EXIF, XMP ou ICCP são recusados (sem metadados). */
export function webpValido(base64: string) {
  try {
    const binario = atob(base64);
    if (btoa(binario) !== base64 || !binario.startsWith('RIFF') || binario.slice(8, 12) !== 'WEBP')
      return false;
    const bytes = Uint8Array.from(binario, (letra) => letra.charCodeAt(0));
    if (bytes.length < 30) return false;
    const cabecalho = new DataView(bytes.buffer);
    if (cabecalho.getUint32(4, true) !== bytes.length - 8) return false;
    if (binario.slice(12, 16) !== 'VP8 ') return false;
    const tamanho = cabecalho.getUint32(16, true);
    const preenchimento = tamanho % 2;
    if (tamanho < 10 || 20 + tamanho + preenchimento !== bytes.length) return false;
    if (preenchimento === 1 && bytes.at(-1) !== 0) return false;
    const marca = (bytes[20] ?? 0) | ((bytes[21] ?? 0) << 8) | ((bytes[22] ?? 0) << 16);
    const quadroChave = (marca & 1) === 0;
    const visivel = ((marca >> 4) & 1) === 1;
    const primeiraParticao = marca >>> 5;
    if (!quadroChave || !visivel || primeiraParticao === 0 || primeiraParticao > tamanho - 10)
      return false;
    if (binario.slice(23, 26) !== '\x9d\x01\x2a') return false;
    const largura = cabecalho.getUint16(26, true) & 0x3fff;
    const altura = cabecalho.getUint16(28, true) & 0x3fff;
    return largura > 0 && largura <= 512 && altura > 0 && altura <= 512;
  } catch {
    return false;
  }
}

export function aadPublicacao(registro_id: string) {
  return {
    tabela: 'cadastro.portal_familia_publicacao',
    registro_id,
    campo: 'conteudo',
    formato: 1,
  } as const;
}

export function resumirTrecho(texto: string) {
  const limpo = texto.replace(/\s+/g, ' ').trim();
  if (limpo.length <= 240) return limpo;
  return `${limpo
    .slice(0, 239)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trimEnd()}…`;
}

/** O retorno é uma região própria: se o envelope não abrir ou não validar (versão legada,
 * chave retirada), a projeção segue sem ele e sem registrar conteúdo. */
async function projetarRetorno(
  paciente_id: string,
  retorno: NonNullable<z.output<typeof acompanhamentoFamiliaRpcSchema>['retorno']>,
  cifra: Pick<AdaptadorCifra, 'decifrar'>,
): Promise<z.output<typeof acompanhamentoFamiliaSchema>['retorno']> {
  const { instante, diario_registro_id, registro_id, versao, conteudo } = retorno;
  try {
    const claro = conteudoEvolucaoDiarioSchema.parse(
      JSON.parse(
        await cifra.decifrar(conteudo, {
          tabela: 'cadastro.diario_registro_versao',
          paciente_id,
          diario_registro_id,
          registro_id,
          versao,
          campo: 'conteudo',
          formato: 1,
        }),
      ),
    );
    // O familiar já lê este retorno inteiro no Diário. O trecho prioriza o texto de família.
    const texto =
      claro.observacoesCompartilhaveis ??
      claro.orientacao ??
      claro.proximoPasso ??
      claro.atividade ??
      claro.progresso ??
      claro.area;
    return { instante, diario_registro_id, trecho: resumirTrecho(texto) };
  } catch {
    return null;
  }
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
    retorno: null,
  };
  if (retorno) dados.retorno = await projetarRetorno(paciente_id, retorno, cifra);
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

  let escritaEnviada = false;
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
      const { comando_id, versao_esperada } = publicacao.data;
      const digest = await criarIdempotenciaNativa(cofre.cifra).calcularDigestIdempotencia(
        cofre.atestador.canonicalizar({
          ...publicacao.data,
          id,
          comando_id: comando_id.toLowerCase(),
          paciente_id: pacienteId,
          autor_id: usuario.data.user.id,
        }),
      );
      entrada = {
        id,
        tipo,
        paciente_id: pacienteId,
        comando_id: comando_id.toLowerCase(),
        versao_esperada,
        digest,
      };
      if (tipo !== 'retirar') {
        const { dados, visivel } = publicacao.data;
        const revisao_id = crypto.randomUUID();
        entrada = {
          ...entrada,
          revisao_id,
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
    escritaEnviada = gravar;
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
            : gravar
              ? 'resultado_incerto'
              : 'servico_indisponivel',
      );
    const negativa = erroPortalFamiliaRpcSchema.safeParse(resultado.data);
    if (negativa.success) return erro(negativa.data.erro.codigo);
    const conflito = erroGravarPublicacaoFamiliaRpcSchema.safeParse(resultado.data);
    if (gravar && conflito.success) {
      const recusa = conflito.data.erro;
      if (recusa.codigo !== 'conflito_versao') return erro(recusa.codigo);
      const base = criarErroPublicoSemCampos(recusa.codigo, requestId);
      const corpo = conflitoVersaoPublicacaoFamiliaSchema.parse({
        ...base,
        erro: { ...base.erro, versao_atual: recusa.versao_atual },
      });
      return Response.json(corpo, { status: statusErroHttp.conflito_versao, headers });
    }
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
    return erro(escritaEnviada ? 'resultado_incerto' : 'servico_indisponivel');
  }
}
