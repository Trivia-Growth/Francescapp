import { z } from 'zod';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { conteudoRelatoDiarioSchema } from '../../../packages/contracts/src/diario.ts';
import {
  type CodigoErro,
  criarErroPublicoSemCampos,
  statusErroHttp,
} from '../../../packages/contracts/src/erros.ts';
import {
  caminhosFichaEquipe,
  fichaEquipeRpcSchemas,
  relatosEquipeSchema,
  retratoEquipeSchema,
} from '../../../packages/contracts/src/ficha-equipe.ts';
import {
  dadosPublicacaoFamilia,
  erroPortalFamiliaRpcSchema,
} from '../../../packages/contracts/src/portal-familia.ts';
import type { AdaptadorCifra } from '../../../packages/contracts/src/rpc.ts';
import { casarCaminho } from '../../../supabase/functions/_shared/edge/caminho-edge.ts';
import { aadPublicacao, resumirTrecho, webpValido } from './acompanhamento-familia.ts';
import { credencialAuthRejeitada, type criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import type { carregarCofreNativo } from './cofre-nativo.ts';

type Decifrador = Pick<AdaptadorCifra, 'decifrar'>;

export async function projetarRetrato(resposta: unknown, id: string, cifra: Decifrador) {
  const { paciente_id, dados } = fichaEquipeRpcSchemas.retrato.parse(resposta);
  if (paciente_id !== id) throw new Error();
  if (!dados) return { foto: null };
  const { foto } = dadosPublicacaoFamilia.identidade.parse(
    JSON.parse(await cifra.decifrar(dados.conteudo, aadPublicacao(dados.revisao_id))),
  );
  return retratoEquipeSchema.parse({ foto: foto && webpValido(foto) ? foto : null });
}

export async function projetarRelatos(resposta: unknown, id: string, cifra: Decifrador) {
  const { paciente_id, dados } = fichaEquipeRpcSchemas.relatos.parse(resposta);
  if (paciente_id !== id) throw new Error();
  const relatos = await Promise.all(
    dados.map(async (relato) => {
      const { conteudo, autor, autor_id, diario_registro_id, registro_id, versao, instante } =
        relato;
      const [texto, nome] = await Promise.all([
        cifra.decifrar(conteudo, {
          tabela: 'cadastro.diario_registro_versao',
          paciente_id,
          diario_registro_id,
          registro_id,
          versao,
          campo: 'conteudo',
          formato: 1,
        }),
        autor
          ? cifra
              .decifrar(autor.nome, {
                tabela: 'identidade.acesso_gerenciado',
                registro_id: autor.operacao_id,
                campo: 'nome',
                formato: 1,
              })
              .catch(() => null)
          : null,
      ]);
      const { descricao } = conteudoRelatoDiarioSchema.parse(JSON.parse(texto));
      const nomeValido = z.string().trim().min(1).max(300).safeParse(nome);
      return {
        diario_registro_id,
        instante,
        autor: { id: autor_id, nome: nomeValido.data ?? null },
        trecho: resumirTrecho(descricao),
      };
    }),
  );
  return relatosEquipeSchema.parse(relatos);
}

export async function atenderFichaEquipe(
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
  const rota = casarCaminho(Object.values(caminhosFichaEquipe), url.pathname);
  if (!rota || request.method !== 'GET') return erro('nao_encontrado');
  const caso = uuidSchema.safeParse(rota.parametros.paciente_id);
  const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
  if (url.search || !caso.success || !sessao.success) return erro('entrada_invalida');
  const paciente_id = caso.data.toLowerCase();
  const sessaoId = sessao.data.toLowerCase();
  const projecao = rota.padrao === caminhosFichaEquipe.retrato ? 'retrato' : 'relatos';

  try {
    const usuario = await contexto.cliente.auth.getUser();
    request.signal.throwIfAborted();
    if (contexto.cookiesAlterados) return erro('nao_autenticado');
    if (usuario.error)
      return erro(
        credencialAuthRejeitada(usuario.error) ? 'nao_autenticado' : 'servico_indisponivel',
      );
    if (!usuario.data.user) return erro('nao_autenticado');

    const cofre = await carregarCofre();
    const entrada = { paciente_id, request_id: requestId };
    const agora = Date.now();
    const prova = await cofre.atestador.atestarEntrada(
      {
        key_id: keyIdAtestado,
        emitido_em: new Date(agora).toISOString(),
        expira_em: new Date(agora + 30_000).toISOString(),
        request_id: requestId,
        usuario_id: usuario.data.user.id,
        session_id: sessaoId,
        operacao: `api.ficha_equipe_${projecao}`,
      },
      entrada,
    );
    request.signal.throwIfAborted();
    const resultado = await contexto.cliente.schema('api').rpc('ficha_equipe_leitura', {
      p_sessao_id: sessaoId,
      p_request_id: requestId,
      p_paciente_id: paciente_id,
      p_projecao: projecao,
      p_comando: {
        entrada: { ...entrada, atestado: prova.atestado },
        entrada_canonica: prova.entradaCanonica,
        dados_canonicos: prova.dadosCanonicos,
      },
    });
    request.signal.throwIfAborted();
    if (contexto.cookiesAlterados || resultado.status === 401) return erro('nao_autenticado');
    if (resultado.error) return erro('servico_indisponivel');
    const negativa = erroPortalFamiliaRpcSchema.safeParse(resultado.data);
    if (negativa.success) return erro(negativa.data.erro.codigo);
    const projetar = projecao === 'retrato' ? projetarRetrato : projetarRelatos;
    const dados = await projetar(resultado.data, paciente_id, cofre.cifra);
    request.signal.throwIfAborted();
    return Response.json({ dados, request_id: requestId }, { headers });
  } catch {
    return erro('servico_indisponivel');
  }
}
