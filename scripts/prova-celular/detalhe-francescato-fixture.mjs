import { criarErroPublicoSemCampos, statusErroHttp } from '../../packages/contracts/src/erros.ts';
import { registrarEtapaCasoSchema } from '../../packages/contracts/src/etapas-caso.ts';
import { envelope, id, USUARIO_ID } from '../../web/fixtures/comum.ts';
import { caso } from './francescato-fixture.mjs';
import { obterRespostaConteudo } from './home-conteudo-fixture.mjs';

export const detalhe = `/api/pacientes/${caso.id}`;
export const etapa = `/api/casos/${caso.id}/etapa`;
export const historico = `${etapa}/historico`;
export const andamento = `/api/casos/${caso.id}/andamento`;
export const linhaTempo = `${detalhe}/linha-tempo`;
export const diario = `${detalhe}/diario`;
const rotasEtapa = new Set([etapa, historico, andamento]);

export function erroDetalhe(codigo) {
  return { status: statusErroHttp[codigo], corpo: criarErroPublicoSemCampos(codigo, id(99, 1)) };
}

export function iniciarDetalhe(perfil = 'administrador', extra = 'normal') {
  const perfilSessao = perfil === 'case_manager' ? 'profissional' : perfil;
  return {
    perfil: perfilSessao,
    podeAlterar: perfil === 'administrador' || perfil === 'case_manager',
    etapa: null,
    transicoes: [],
    chaves: new Map(),
    extra: extra === 'agenda-lenta' ? extra : 'normal',
    fecharEtapas: extra === 'etapas-fechadas',
    perderResposta: extra === 'etapa-incerta',
  };
}

export function rotaEtapaDetalhe(caminho) {
  return rotasEtapa.has(caminho);
}

export function responderDetalhe(url, metodo, cenario, corpo, chave) {
  const caminho = url.pathname;
  if (cenario.sessaoRevogada) return erroDetalhe('nao_autenticado');
  const sucesso = (dados) => ({ status: 200, corpo: envelope(dados) });
  if (caminho === linhaTempo && metodo === 'GET' && cenario.perfil !== 'familia')
    return sucesso({ paciente_id: caso.id, papel: 'colaborador', itens: [], proximo_cursor: null });
  if (!rotaEtapaDetalhe(caminho)) return obterRespostaConteudo(url, metodo, cenario);
  if (cenario.fecharEtapas) return erroDetalhe('nao_encontrado');
  const atual = cenario.transicoes.at(-1);
  if (cenario.perfil === 'familia')
    return metodo === 'GET' && caminho === etapa
      ? sucesso({ etapa: cenario.etapa })
      : erroDetalhe('sem_permissao');
  if (metodo === 'GET') {
    if (caminho === andamento) return sucesso({ andamento: { concluidos: 1, total: 2 } });
    if (caminho === historico)
      return sucesso({ itens: [...cenario.transicoes].reverse(), proxima_versao: null });
    return sucesso({
      etapa: cenario.etapa,
      versao: atual?.versao ?? 0,
      pode_alterar: cenario.podeAlterar,
      motivos_atencao: [],
    });
  }
  if (metodo !== 'POST' || caminho !== etapa || !cenario.podeAlterar)
    return erroDetalhe('sem_permissao');
  const entrada = registrarEtapaCasoSchema.safeParse(corpo);
  if (!entrada.success || typeof chave !== 'string' || chave.length < 16)
    return erroDetalhe('entrada_invalida');
  const assinatura = JSON.stringify(entrada.data);
  const repetida = cenario.chaves.get(chave);
  if (repetida)
    return repetida.assinatura === assinatura
      ? sucesso(repetida.resultado)
      : erroDetalhe('conflito_idempotencia');
  if (entrada.data.versao_esperada !== (atual?.versao ?? 0)) return erroDetalhe('conflito_versao');
  const resultado = { etapa: entrada.data.etapa, versao: entrada.data.versao_esperada + 1 };
  cenario.transicoes.push({
    ...resultado,
    id: id(99, resultado.versao),
    etapa_anterior: cenario.etapa,
    ator_usuario_id: USUARIO_ID,
    criada_em: '2026-12-02T19:00:00Z',
    motivo: entrada.data.motivo ?? null,
  });
  cenario.etapa = resultado.etapa;
  cenario.chaves.set(chave, { assinatura, resultado });
  if (cenario.perderResposta) {
    cenario.perderResposta = false;
    return erroDetalhe('pendencia_externa');
  }
  return sucesso(resultado);
}
