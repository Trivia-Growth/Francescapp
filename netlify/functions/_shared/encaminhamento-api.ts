import { caminhoPedidos, caminhoFila } from '../../../packages/contracts/src/pedido-familiar.ts';
import {
  caminhoCadastroRelatoPortal,
  caminhoDisponibilidadeRelatoPortal,
  caminhoIncorporacaoRelatoPortal,
  caminhoOriginalRelatoPortal,
  caminhoRelatosPortalCm,
} from '../../../packages/contracts/src/cadastro-relato-portal.ts';
import { caminhoAvisosAparelho } from '../../../packages/contracts/src/avisos-aparelho.ts';
import {
  caminhoAlteracoesCadastroFamilia,
  caminhoCadastroFamilia,
} from '../../../packages/contracts/src/cadastro-familia.ts';
import {
  caminhoAlteracoesContatosFamilia,
  caminhoContatosFamilia,
} from '../../../packages/contracts/src/contato-familia.ts';
import {
  caminhoPreAnamneseCm,
  caminhoPreAnamnesePublica,
} from '../../../packages/contracts/src/pre-anamnese.ts';
import { caminhoContatoCoordenacao } from '../../../packages/contracts/src/contato-coordenacao.ts';
import { caminhoAnotacoes } from '../../../packages/contracts/src/anotacoes-ajustes.ts';
import { caminhoComplexidadeCaso } from '../../../packages/contracts/src/complexidade-caso.ts';
import {
  caminhoMinhasTarefas,
  caminhoResponsaveisTarefas,
} from '../../../packages/contracts/src/tarefa-atribuicao.ts';
import { caminhosModelosPlano } from '../../../packages/contracts/src/modelos-plano.ts';
import { caminhoBuscaGlobal } from '../../../packages/contracts/src/busca-global.ts';
import {
  caminhoCirculo,
  caminhoCirculoEquipe,
} from '../../../packages/contracts/src/circulo-familiar.ts';
import { caminhoRedeFamilia } from '../../../packages/contracts/src/rede-cuidado.ts';
import { caminhosRevisaoPlano } from '../../../packages/contracts/src/revisao-plano.ts';
import { caminhosRelatorioMensal } from '../../../packages/contracts/src/relatorio-mensal.ts';
import { caminhosProgressoObjetivos } from '../../../packages/contracts/src/progresso-objetivos.ts';
import {
  caminhoAcompanhamentoFamilia,
  caminhoPublicacoesFamilia,
} from '../../../packages/contracts/src/portal-familia.ts';
import { caminhosFichaEquipe } from '../../../packages/contracts/src/ficha-equipe.ts';
import { caminhosEtapasCaso } from '../../../packages/contracts/src/etapas-caso.ts';
import { caminhoEquipeCatalogo } from '../../../packages/contracts/src/equipe-caso.ts';
import { caminhoMeusCasos } from '../../../packages/contracts/src/meus-casos.ts';
import { caminhosCentralOperacao } from '../../../packages/contracts/src/central-operacao.ts';
import { caminhosTelaFicha } from '../../../packages/contracts/src/tela-ficha-caminhos.ts';
import { caminhoTelaLista } from '../../../packages/contracts/src/tela-lista-caminhos.ts';
import { caminhosVinculoFamilia } from '../../../packages/contracts/src/vinculo-familia.ts';
import { caminhosFotoPerfil } from '../../../packages/contracts/src/foto-perfil.ts';
/** Tabela de encaminhamento por caminho de `/api/*` (design E1, tarefa 2.1).
 *
 * Decisão de 01/12/2026: a Netlify serve só o frontend. O encaminhamento de um caminho para a
 * Edge Function é uma regra `[[redirects]]` de rewrite (status 200) no `netlify.toml`, gerada
 * a partir desta tabela — camada de CDN, **nenhuma função no meio**. Uma Netlify Function como
 * proxy manteria a partida a frio que a migração existe para tirar.
 *
 * Cada caminho escolhe o seu destino de forma independente. Na Netlify o rewrite com `force`
 * vence o `config.path` da função (medido no corte do lote 4, 03/12/2026), e entre regras vale a
 * primeira que casa, na ordem desta tabela. Por isso trocar um caminho para `edge` ou `api` são
 * duas linhas coerentes (a desta tabela e a retirada do caminho do `config.path`), e um padrão
 * com parâmetro só sai da Netlify junto com os literais que ele alcançaria
 * (`encaminhamento-simulador.test.ts`). O teste `encaminhamento-api.test.ts` recusa
 * qualquer estado em que as duas discordem, e o bloco do `netlify.toml` é sempre gerado por
 * `pnpm run encaminhamento:gerar`, nunca editado à mão.
 *
 * Reverter um caminho: `destino` volta a `netlify`, o caminho volta ao `config.path`, gerar e
 * publicar. Reverter um lote inteiro sem build: restaurar a publicação anterior da Netlify.
 *
 * O rewrite é transporte: não decide autorização, não lê corpo e não reescreve cabeçalho de
 * sessão. Ele acrescenta só duas coisas à requisição: `x-nf-sign` (`signed`), que a Edge
 * Function confere para fechar a porta direta do projeto (design E8), e `x-region`, que fixa
 * a execução em `sa-east-1`, na região do banco. */

import { createHash } from 'node:crypto';
import { prefixoDaAssinatura } from '../../../supabase/functions/_shared/edge/assinatura-proxy.ts';

/** `edge`: a Edge Function do domínio (D7). `api`: a agregadora (design E11), que atende o mesmo
 * padrão com a mesma composição. Os dois passam pelo rewrite assinado; `netlify` não gera regra. */
// E12: domínios novos sem uma função legada para reversão por caminho.
export const dominiosExclusivosDaApi: readonly string[] = [
  'agenda',
  'anotacoes-ajustes',
  'avisos-aparelho',
  'avisos-familia',
  'busca',
  'cadastro-familia',
  'cadastro-relato-portal',
  'relato-portal-cm',
  'complexidade-caso',
  'contato-familia',
  'compromissos',
  'contatos-coordenacao',
  'equipe-caso',
  'financeiro-notas-fiscais',
  'meus-casos',
  'modelos-plano',
  'operacao',
  'pre-anamnese',
  'progresso-objetivos',
  'pedido-familiar',
  'circulo-familiar',
  'rede-familia',
  'relatorio-mensal',
  'revisao-plano',
  'telas',
  'tour',
  'vinculo-familia',
];

export type DestinoDeCaminho = 'netlify' | 'edge' | 'api';

export type RotaEncaminhada = Readonly<{
  /** Padrão do encaminhamento declarado nos runtimes do domínio quando existem. */
  padrao: string;
  /** Domínio: Edge Function de domínio (D7), arquivo `netlify/functions/<funcao>.ts` e, na
   * agregadora `api` (E11), o domínio que atende o padrão. */
  funcao: string;
  destino: DestinoDeCaminho;
}>;

/** Projeto de produção (`config/ambientes.json`). Endereço público, não é segredo. */
export const baseEdgeProducao = 'https://ndbzhtraromokxjjmoav.supabase.co';
/** Região do banco: a Edge Function executa perto dele, não perto de quem chama. */
export const regiaoEdge = 'sa-east-1';

export const marcadorInicio =
  '# >>> encaminhamento-api: gerado por `pnpm run encaminhamento:gerar`; não editar à mão';
export const marcadorFim = '# <<< encaminhamento-api';

/** Cabeçalhos que `netlify.toml` declara para `/api/*`. Não se aplicam a resposta de função
 * nem a conteúdo proxiado (documentação da Netlify e medição de 01/12/2026: produção responde
 * com os cabeçalhos da rota). Ficam aqui para que a remoção acidental seja percebida (2.2). */
export const cabecalhosApiDeclarados: Readonly<Record<string, string>> = Object.freeze({
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
});

const padraoValido = /^\/api(?:\/(?:[a-z0-9][a-z0-9-]*|:[a-z][a-z0-9_]*))+$/;
const funcaoValida = /^[a-z0-9][a-z0-9-]{0,62}$/;

/** A Edge Function que recebe o rewrite: a do domínio ou a agregadora `api` (E11). A chave da
 * regra é derivada dela + prefixo, logo trocar o destino troca também o segredo da regra. */
export function funcaoPublicada(rota: RotaEncaminhada): string {
  return rota.destino === 'api' ? 'api' : rota.funcao;
}

/** Uma regra `[[redirects]]` do bloco gerado. `de` é o `from` da regra: um padrão da tabela
 * (regra explícita) ou `<prefixo>/*` (regra curinga do prefixo). */
export type RegraNetlify = Readonly<{
  de: string;
  /** Edge Function que recebe o rewrite (`funcaoPublicada`). */
  funcao: string;
  /** Grupo da chave de assinatura (`prefixoDaAssinatura`). */
  prefixo: string;
}>;

/** Nome público da variável Runtime exclusiva de production para a chave de função + prefixo.
 * As regras do mesmo par compartilham a variável; `ROTA_` era o nome das chaves por rota. */
export function variavelAssinaturaDoPrefixo(funcao: string, prefixo: string): string {
  const id = createHash('sha256').update(`v2:${funcao}:${prefixo}`).digest('hex').slice(0, 24);
  return `NETLIFY_ASSINATURA_PREFIXO_${id.toUpperCase()}`;
}

export function variavelAssinaturaDaRegra(rota: RotaEncaminhada): string {
  return variavelAssinaturaDoPrefixo(funcaoPublicada(rota), prefixoDaAssinatura(rota.padrao));
}

/** Uma regra de rewrite. `:parametro` é placeholder nos dois lados, como a Netlify documenta, e
 * `*` vira `:splat`; a Edge Function reconstrói o caminho `/api/*` a partir do sufixo
 * (`caminho-edge.ts`) e casa o padrão de novo, recusando o que não está na sua tabela. */
export function regraNetlify(
  rota: RotaEncaminhada | RegraNetlify,
  base: string = baseEdgeProducao,
): string {
  const regra = 'de' in rota ? rota : regraExplicita(rota);
  const padrao = regra.de.endsWith('/*') ? regra.de.slice(0, -2) : regra.de;
  if (!padraoValido.test(padrao)) throw new TypeError(`Padrão inválido: ${regra.de}`);
  if (!funcaoValida.test(regra.funcao)) throw new TypeError(`Função inválida: ${regra.funcao}`);
  if (prefixoDaAssinatura(padrao) !== regra.prefixo)
    throw new TypeError(`Prefixo divergente: ${regra.de}`);
  const origem = new URL(base);
  if (origem.protocol !== 'https:' || origem.pathname !== '/')
    throw new TypeError('Base das Edge Functions inválida.');
  const para = regra.de.endsWith('/*') ? `${padrao}/:splat` : padrao;
  return [
    '[[redirects]]',
    `  from = "${regra.de}"`,
    `  to = "${origem.origin}/functions/v1/${regra.funcao}${para}"`,
    '  status = 200',
    '  force = true',
    `  signed = "${variavelAssinaturaDoPrefixo(regra.funcao, regra.prefixo)}"`,
    `  headers = { x-region = "${regiaoEdge}" }`,
    ...(regra.de === caminhoPreAnamnesePublica
      ? [
          '  [redirects.rate_limit]',
          '    window_limit = 20',
          '    window_size = 60',
          '    aggregate_by = ["ip", "domain"]',
        ]
      : []),
  ].join('\n');
}

function regraExplicita(rota: RotaEncaminhada): RegraNetlify {
  if (!funcaoValida.test(rota.funcao)) throw new TypeError(`Função inválida: ${rota.funcao}`);
  if (!padraoValido.test(rota.padrao)) throw new TypeError(`Padrão inválido: ${rota.padrao}`);
  return {
    de: rota.padrao,
    funcao: funcaoPublicada(rota),
    prefixo: prefixoDaAssinatura(rota.padrao),
  };
}

/** Prefixos com regra curinga para a agregadora `api` antes de a tabela ter rotas neles, para a
 * variável de assinatura já existir quando as rotas chegarem. `/api/telas`: rotas de tela do BFF
 * (pedido da coordenação, 06/12/2026). Sem linha na tabela, a Edge responde 404 a tudo ali. Toda
 * linha que entrar num prefixo reservado precisa ter destino `api`. */
export const prefixosReservadosDaApi: readonly string[] = ['/api/telas'];

/** As regras do bloco, na ordem da tabela, seguidas das dos prefixos reservados sem rota.
 *
 * Prefixo **puro** (todas as linhas da tabela sob ele vão para a mesma Edge Function, nenhuma
 * para a Netlify) vira uma regra curinga `<prefixo>/*`, antecedida da regra exata `<prefixo>`
 * quando a tabela tem essa rota (não dependemos de o curinga casar o caminho sem barra). Prefixo
 * **misto** (rota atendida pela Netlify, ou mais de uma Edge Function) mantém uma regra explícita
 * por rota, na ordem da tabela: um curinga com `force` passaria por cima do `config.path` da
 * função Netlify. Em ambos os casos a variável é a de função + prefixo.
 *
 * O curinga leva à Edge caminhos que a tabela não tem; a Edge os recusa com o mesmo 404 público
 * (`casarCaminho`), e a assinatura não muda isso. Um `config.path` de função Netlify fora da
 * tabela sob um prefixo puro seria capturado pelo curinga: `encaminhamento-simulador.test.ts`
 * recusa esse estado. */
export function regrasNetlify(
  tabela: readonly RotaEncaminhada[] = tabelaEncaminhamentoApi,
): RegraNetlify[] {
  const destinos = new Map<string, Set<string>>();
  for (const rota of tabela) {
    const prefixo = prefixoDaAssinatura(rota.padrao);
    if (prefixo.includes(':')) throw new TypeError(`Grupo parametrizado: ${rota.padrao}`);
    destinos.set(
      prefixo,
      (destinos.get(prefixo) ?? new Set()).add(
        rota.destino === 'netlify' ? '' : funcaoPublicada(rota),
      ),
    );
  }
  for (const rota of tabela)
    if (
      prefixosReservadosDaApi.includes(prefixoDaAssinatura(rota.padrao)) &&
      rota.destino !== 'api'
    )
      throw new TypeError(`Prefixo reservado à agregadora com outro destino: ${rota.padrao}`);
  const puro = (prefixo: string) => {
    const conjunto = destinos.get(prefixo);
    return conjunto?.size === 1 && !conjunto.has('');
  };
  const regras: RegraNetlify[] = [];
  const emitidos = new Set<string>();
  for (const rota of tabela) {
    if (rota.destino === 'netlify') continue;
    const prefixo = prefixoDaAssinatura(rota.padrao);
    if (!puro(prefixo)) {
      regras.push(regraExplicita(rota));
      continue;
    }
    if (emitidos.has(prefixo)) continue;
    emitidos.add(prefixo);
    const doPrefixo = tabela.filter((outra) => prefixoDaAssinatura(outra.padrao) === prefixo);
    const exata = doPrefixo.find((outra) => outra.padrao === prefixo);
    if (exata) regras.push(regraExplicita(exata));
    // A regra pública tem limite próprio e prevalece sobre o curinga da Anamnese.
    const formularioExterno = doPrefixo.find((outra) => outra.padrao === caminhoPreAnamnesePublica);
    if (formularioExterno) regras.push(regraExplicita(formularioExterno));
    if (
      prefixosReservadosDaApi.includes(prefixo) ||
      doPrefixo.some((outra) => outra.padrao !== prefixo)
    )
      regras.push({ de: `${prefixo}/*`, funcao: funcaoPublicada(rota), prefixo });
  }
  for (const prefixo of prefixosReservadosDaApi)
    if (!emitidos.has(prefixo)) regras.push({ de: `${prefixo}/*`, funcao: 'api', prefixo });
  return regras;
}

/** O bloco inteiro do `netlify.toml`, entre os marcadores. Só caminhos em `edge` ou `api` geram regra:
 * caminho em `netlify` continua atendido pela função que o declara em `config.path`. */
export function gerarBlocoNetlifyToml(
  tabela: readonly RotaEncaminhada[] = tabelaEncaminhamentoApi,
  base: string = baseEdgeProducao,
): string {
  const vistos = new Set<string>();
  for (const rota of tabela) {
    if (vistos.has(rota.padrao)) throw new TypeError(`Padrão repetido: ${rota.padrao}`);
    vistos.add(rota.padrao);
  }
  const regras = regrasNetlify(tabela).map((regra) => regraNetlify(regra, base));
  return [marcadorInicio, ...regras.flatMap((regra) => ['', regra]), '', marcadorFim].join('\n');
}

/** Substitui o bloco gerado dentro do conteúdo do `netlify.toml`. */
export function aplicarBlocoNetlifyToml(conteudo: string, bloco: string): string {
  const inicio = conteudo.indexOf(marcadorInicio);
  const fim = conteudo.indexOf(marcadorFim);
  if (inicio === -1 || fim === -1 || fim < inicio)
    throw new TypeError('Marcadores do encaminhamento ausentes no netlify.toml.');
  return conteudo.slice(0, inicio) + bloco + conteudo.slice(fim + marcadorFim.length);
}

/** Estado do encaminhamento de produção, caminho a caminho (design E1/E4).
 *
 * Publicar a Edge Function e apontar o caminho para ela são dois atos distintos; o segundo só
 * ocorre depois da paridade provada e com o corte autorizado pelo solicitante. */
export const tabelaEncaminhamentoApi: readonly RotaEncaminhada[] = Object.freeze([
  // J9 · E12, domínio exclusivo da agregadora. Literal antes do parâmetro.
  { padrao: caminhosModelosPlano.biblioteca, funcao: 'modelos-plano', destino: 'api' },
  { padrao: caminhosModelosPlano.rascunho, funcao: 'modelos-plano', destino: 'api' },
  { padrao: caminhoBuscaGlobal, funcao: 'busca', destino: 'api' },
  { padrao: caminhosRevisaoPlano.lembretes, funcao: 'revisao-plano', destino: 'api' },
  { padrao: caminhosRevisaoPlano.plano, funcao: 'revisao-plano', destino: 'api' },
  // J11 · E12, domínio exclusivo da agregadora. Literais antes do parâmetro final.
  { padrao: caminhosRelatorioMensal.lembretes, funcao: 'relatorio-mensal', destino: 'api' },
  { padrao: caminhosRelatorioMensal.familia, funcao: 'relatorio-mensal', destino: 'api' },
  { padrao: caminhosRelatorioMensal.equipe, funcao: 'relatorio-mensal', destino: 'api' },
  // B4 · FR-117, também exclusivo da agregadora.
  { padrao: caminhosProgressoObjetivos.equipe, funcao: 'progresso-objetivos', destino: 'api' },
  { padrao: caminhosProgressoObjetivos.familia, funcao: 'progresso-objetivos', destino: 'api' },

  // Uma seção por frente, separadas: frentes paralelas acrescentam linhas só no fim da própria
  // seção, e o git não junta as alterações num mesmo trecho. Não reordenar entre seções.

  // ── Piloto (lote 1) ─────────────────────────────────────────────────────────────────────
  {
    padrao: '/api/admin/configuracao-sistema',
    funcao: 'configuracao-sistema',
    destino: 'netlify',
  },
  { padrao: '/api/regras-atendimento', funcao: 'regras-atendimento', destino: 'netlify' },
  { padrao: '/api/admin/auditoria', funcao: 'auditoria', destino: 'netlify' },
  {
    padrao: '/api/admin/preautorizacoes-familiares',
    funcao: 'preautorizacoes-familiares',
    destino: 'netlify',
  },
  {
    padrao: '/api/admin/solicitacoes-titular',
    funcao: 'solicitacoes-titular',
    destino: 'netlify',
  },

  // ── Sessão (3b) ─────────────────────────────────────────────────────────────────────────────
  // A leitura fica na agregadora. A entrada e a saída seguem no domínio auth.
  { padrao: '/api/sessao', funcao: 'auth', destino: 'api' },

  // ── Lote 7 — identidade ────────────────────────────────────────────────────────────────────
  { padrao: '/api/auth/google', funcao: 'auth', destino: 'edge' },
  { padrao: '/api/auth/tecnica', funcao: 'auth', destino: 'edge' },
  { padrao: '/api/auth/interno', funcao: 'auth', destino: 'edge' },
  { padrao: '/api/auth/interno/confirmacao/solicitar', funcao: 'auth', destino: 'edge' },
  { padrao: '/api/auth/interno/confirmacao/verificar', funcao: 'auth', destino: 'edge' },
  { padrao: '/api/auth/familiar', funcao: 'auth', destino: 'edge' },
  { padrao: '/api/auth/familiar/ativar', funcao: 'auth', destino: 'edge' },
  { padrao: '/api/auth/familiar/convite-link', funcao: 'auth', destino: 'edge' },
  { padrao: '/api/auth/callback', funcao: 'auth', destino: 'edge' },
  { padrao: '/api/auth/renovar', funcao: 'auth', destino: 'edge' },
  { padrao: '/api/sessao/sair', funcao: 'auth', destino: 'edge' },
  { padrao: '/api/familiar/sessao', funcao: 'auth', destino: 'edge' },
  { padrao: '/api/familiar/sessao/sair', funcao: 'auth', destino: 'edge' },

  // ── Lote 2 — barreiras ──────────────────────────────────────────────────────────────────────
  { padrao: '/api/acessos/barreira', funcao: 'barreira-acesso', destino: 'api' },
  { padrao: '/api/acessos/barreira/reservar', funcao: 'barreira-acesso', destino: 'api' },
  { padrao: '/api/acessos/barreira/encerrar', funcao: 'barreira-acesso', destino: 'api' },
  { padrao: '/api/acessos/barreira/reconhecer', funcao: 'barreira-acesso', destino: 'api' },
  { padrao: '/api/contatos/barreira', funcao: 'barreira-contato', destino: 'api' },
  { padrao: '/api/contatos/barreira/reservar', funcao: 'barreira-contato', destino: 'api' },
  { padrao: '/api/contatos/barreira/encerrar', funcao: 'barreira-contato', destino: 'api' },
  { padrao: '/api/contatos/barreira/reconhecer', funcao: 'barreira-contato', destino: 'api' },
  { padrao: '/api/equipe/barreira', funcao: 'barreira-equipe', destino: 'api' },
  { padrao: '/api/equipe/barreira/reservar', funcao: 'barreira-equipe', destino: 'api' },
  { padrao: '/api/equipe/barreira/encerrar', funcao: 'barreira-equipe', destino: 'api' },
  { padrao: '/api/equipe/barreira/reconhecer', funcao: 'barreira-equipe', destino: 'api' },
  { padrao: '/api/tarefas/barreira', funcao: 'barreira-tarefa', destino: 'api' },
  { padrao: '/api/tarefas/barreira/reservar', funcao: 'barreira-tarefa', destino: 'api' },
  { padrao: '/api/tarefas/barreira/encerrar', funcao: 'barreira-tarefa', destino: 'api' },
  { padrao: '/api/tarefas/barreira/reconhecer', funcao: 'barreira-tarefa', destino: 'api' },

  // ── Lote 3 — plano e coordenação ────────────────────────────────────────────────────────────
  { padrao: '/api/pacientes/:paciente_id/plano', funcao: 'plano', destino: 'api' },
  { padrao: '/api/pacientes/:paciente_id/plano/:objetivo_id', funcao: 'plano', destino: 'api' },
  {
    padrao: '/api/pacientes/:paciente_id/plano/:objetivo_id/historico',
    funcao: 'plano',
    destino: 'api',
  },
  { padrao: '/api/plano/reserva/consultar', funcao: 'plano', destino: 'api' },
  { padrao: '/api/plano/reserva', funcao: 'plano', destino: 'api' },
  { padrao: '/api/plano/reserva/encerrar', funcao: 'plano', destino: 'api' },
  { padrao: '/api/plano/reserva/reconhecer', funcao: 'plano', destino: 'api' },
  { padrao: '/api/admin/aprovador-plano', funcao: 'aprovador-plano', destino: 'api' },
  { padrao: '/api/plano/aprovar-objetivo', funcao: 'aprovar-objetivo', destino: 'api' },
  { padrao: '/api/admin/campo-extra-plano', funcao: 'campo-extra-plano', destino: 'api' },
  {
    padrao: '/api/admin/habilitacao-plano-crise',
    funcao: 'habilitacao-plano-crise',
    destino: 'api',
  },
  { padrao: '/api/pacientes/:paciente_id/plano-crise', funcao: 'plano-crise', destino: 'api' },
  {
    padrao: '/api/pacientes/:paciente_id/plano-crise/aprovacao',
    funcao: 'plano-crise',
    destino: 'api',
  },
  { padrao: '/api/plano-crise/disponibilidade', funcao: 'plano-crise', destino: 'api' },
  { padrao: '/api/pacientes/:paciente_id/orientacoes', funcao: 'orientacao', destino: 'api' },
  { padrao: '/api/orientacoes/disponibilidade', funcao: 'orientacao', destino: 'api' },
  {
    padrao: '/api/pacientes/:paciente_id/encaminhamentos',
    funcao: 'encaminhamento',
    destino: 'api',
  },
  { padrao: '/api/encaminhamentos/disponibilidade', funcao: 'encaminhamento', destino: 'api' },
  { padrao: '/api/pacientes/:paciente_id/tarefas', funcao: 'tarefas-cuidado', destino: 'api' },
  {
    padrao: '/api/pacientes/:paciente_id/tarefas/disponibilidade',
    funcao: 'tarefas-cuidado',
    destino: 'api',
  },
  // Tarefas por conta (06/12/2026): mesma função e mesmo prefixo, sem variável de assinatura nova.
  { padrao: caminhoResponsaveisTarefas, funcao: 'tarefas-cuidado', destino: 'api' },

  // ── Lote 4 — paciente, vínculos e concessões ────────────────────────────────────────────────
  // A consulta individual familiar (`/api/familiar/pacientes/:paciente_id`) continua só no
  // `config.path` da função Netlify enquanto não integra o lote.
  { padrao: '/api/pacientes', funcao: 'pacientes', destino: 'api' },
  ...Object.values(caminhosEtapasCaso).map((padrao) => ({
    padrao,
    funcao: 'pacientes',
    destino: 'api' as const,
  })),
  { padrao: '/api/pacientes/resumo', funcao: 'pacientes', destino: 'api' },
  { padrao: '/api/agenda', funcao: 'agenda', destino: 'api' },
  // J5 e J6: compromissos do caso e remarcação pela família (E12, só na agregadora).
  { padrao: '/api/agenda/compromissos', funcao: 'compromissos', destino: 'api' },
  { padrao: '/api/agenda/compromissos/:compromisso_id', funcao: 'compromissos', destino: 'api' },
  { padrao: '/api/agenda/remarcacoes', funcao: 'compromissos', destino: 'api' },
  { padrao: '/api/agenda/remarcacoes/:pedido_id', funcao: 'compromissos', destino: 'api' },
  {
    padrao: '/api/familiar/pacientes/:paciente_id/compromissos/:compromisso_id/remarcacao',
    funcao: 'compromissos',
    destino: 'api',
  },
  { padrao: caminhosCentralOperacao.atencao, funcao: 'operacao', destino: 'api' },
  { padrao: caminhosCentralOperacao.indicadores, funcao: 'operacao', destino: 'api' },
  { padrao: '/api/pacientes/casos', funcao: 'pacientes', destino: 'api' },
  {
    padrao: '/api/pacientes/:paciente_id/turnos/:turno_id/registro',
    funcao: 'pacientes',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/ultimo-turno-compartilhado',
    funcao: 'pacientes',
    destino: 'api',
  },
  { padrao: '/api/pacientes/:paciente_id/vinculo', funcao: 'pacientes', destino: 'api' },
  { padrao: '/api/familiar/pacientes', funcao: 'pacientes', destino: 'api' },
  {
    padrao: '/api/familiar/pacientes/:paciente_id/portal',
    funcao: 'pacientes',
    destino: 'api',
  },
  { padrao: caminhoAcompanhamentoFamilia, funcao: 'pacientes', destino: 'api' },
  { padrao: caminhoPublicacoesFamilia, funcao: 'pacientes', destino: 'api' },
  { padrao: caminhosFichaEquipe.retrato, funcao: 'pacientes', destino: 'api' },
  { padrao: caminhosFichaEquipe.relatos, funcao: 'pacientes', destino: 'api' },
  { padrao: '/api/cadastro/barreira', funcao: 'pacientes', destino: 'api' },
  { padrao: '/api/cadastro/barreira/reservar', funcao: 'pacientes', destino: 'api' },
  { padrao: '/api/cadastro/barreira/encerrar', funcao: 'pacientes', destino: 'api' },
  { padrao: '/api/cadastro/barreira/reconhecer', funcao: 'pacientes', destino: 'api' },
  { padrao: '/api/pacientes/:paciente_id', funcao: 'edicao-paciente', destino: 'api' },
  { padrao: caminhosFotoPerfil.paciente, funcao: 'edicao-paciente', destino: 'api' },
  {
    padrao: '/api/pacientes/edicao/disponibilidade',
    funcao: 'edicao-paciente',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/edicao/reserva/consultar',
    funcao: 'edicao-paciente',
    destino: 'api',
  },
  { padrao: '/api/pacientes/edicao/reserva', funcao: 'edicao-paciente', destino: 'api' },
  {
    padrao: '/api/pacientes/edicao/reserva/encerrar',
    funcao: 'edicao-paciente',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/edicao/reserva/reconhecer',
    funcao: 'edicao-paciente',
    destino: 'api',
  },
  { padrao: '/api/pacientes/:paciente_id/contatos', funcao: 'contato', destino: 'api' },
  { padrao: '/api/pacientes/:paciente_id/acessos', funcao: 'acesso-paciente', destino: 'api' },
  {
    padrao: '/api/pacientes/:paciente_id/acessos/:acesso_id/revogar',
    funcao: 'acesso-paciente',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/vinculos-profissionais',
    funcao: 'vinculos-profissionais',
    destino: 'api',
  },
  { padrao: '/api/admin/concessoes-equipe', funcao: 'concessoes-equipe', destino: 'api' },
  { padrao: caminhosFotoPerfil.equipe, funcao: 'concessoes-equipe', destino: 'api' },
  { padrao: caminhosFotoPerfil.propria, funcao: 'concessoes-equipe', destino: 'api' },
  { padrao: '/api/admin/convites-familiares', funcao: 'convites-familiares', destino: 'api' },
  {
    padrao: '/api/admin/convites-familiares/cancelamento',
    funcao: 'cancelar-convite-familiar',
    destino: 'api',
  },
  {
    padrao: '/api/admin/convites-familiares/consulta',
    funcao: 'consulta-convite-familiar',
    destino: 'api',
  },

  // D5 mantém Anamnese no domínio existente, com a mesma rota e o gate atestado no banco.
  // ── Lote 5 — conteúdo clínico ───────────────────────────────────────────────────────────────

  { padrao: '/api/pacientes/:paciente_id/anamnese', funcao: 'anamnese', destino: 'api' },
  {
    padrao: '/api/pacientes/:paciente_id/anamnese/historico',
    funcao: 'anamnese',
    destino: 'api',
  },
  { padrao: '/api/anamnese/historico/disponibilidade', funcao: 'anamnese', destino: 'api' },
  { padrao: caminhoPreAnamnesePublica, funcao: 'pre-anamnese', destino: 'api' },
  { padrao: caminhoPreAnamneseCm, funcao: 'pre-anamnese', destino: 'api' },
  // 2C-1 (jornada #59): a família corrige o nome de preferência; a equipe vê e desfaz.
  { padrao: caminhoCadastroFamilia, funcao: 'cadastro-familia', destino: 'api' },
  { padrao: caminhoAlteracoesCadastroFamilia, funcao: 'cadastro-familia', destino: 'api' },
  // 2C-2 (jornada #59): a família mantém os próprios contatos; a equipe vê e desfaz.
  { padrao: caminhoContatosFamilia, funcao: 'contato-familia', destino: 'api' },
  { padrao: caminhoAlteracoesContatosFamilia, funcao: 'contato-familia', destino: 'api' },
  { padrao: caminhoOriginalRelatoPortal, funcao: 'cadastro-relato-portal', destino: 'api' },
  // 2B (jornada #59): o CM lista, lê e incorpora relatos do Portal à Anamnese.
  { padrao: caminhoRelatosPortalCm, funcao: 'relato-portal-cm', destino: 'api' },
  { padrao: caminhoIncorporacaoRelatoPortal, funcao: 'relato-portal-cm', destino: 'api' },
  {
    padrao: caminhoDisponibilidadeRelatoPortal,
    funcao: 'cadastro-relato-portal',
    destino: 'api',
  },
  { padrao: caminhoCadastroRelatoPortal, funcao: 'cadastro-relato-portal', destino: 'api' },
  { padrao: '/api/pacientes/:paciente_id/diario', funcao: 'diario', destino: 'api' },
  { padrao: '/api/diario/disponibilidade', funcao: 'diario', destino: 'api' },
  { padrao: '/api/pacientes/:paciente_id/saude', funcao: 'saude', destino: 'api' },
  { padrao: '/api/saude/disponibilidade', funcao: 'saude', destino: 'api' },
  { padrao: '/api/pacientes/:paciente_id/linha-tempo', funcao: 'linha-tempo', destino: 'api' },
  {
    padrao: '/api/pacientes/:paciente_id/contexto-cuidado',
    funcao: 'contexto-cuidado',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/rede-cuidado',
    funcao: 'rede-cuidado',
    destino: 'api',
  },
  { padrao: '/api/pacientes/:paciente_id/pendencias', funcao: 'pendencias', destino: 'api' },
  {
    padrao: '/api/pacientes/:paciente_id/pendencias/acordo',
    funcao: 'pendencias',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/pendencias/tratativa',
    funcao: 'pendencias',
    destino: 'api',
  },
  { padrao: '/api/pendencias/disponibilidade', funcao: 'pendencias', destino: 'api' },
  { padrao: '/api/pacientes/:paciente_id/documentos', funcao: 'documentos', destino: 'api' },
  {
    padrao: '/api/pacientes/:paciente_id/documentos/:documento_id/arquivo',
    funcao: 'documentos',
    destino: 'api',
  },
  { padrao: '/api/documentos/disponibilidade', funcao: 'documentos', destino: 'api' },

  // ── Lote 6 — integrações externas ───────────────────────────────────────────────────────────
  { padrao: '/api/agenda/google/conectar', funcao: 'agenda-google', destino: 'edge' },
  { padrao: '/api/agenda/google/desconectar', funcao: 'agenda-google', destino: 'edge' },
  { padrao: '/api/agenda/google/desconexao/recibo', funcao: 'agenda-google', destino: 'edge' },
  { padrao: '/api/agenda/google/desconexao/cancelar', funcao: 'agenda-google', destino: 'edge' },
  { padrao: '/api/agenda/google/importacao', funcao: 'agenda-google', destino: 'edge' },
  { padrao: '/api/agenda/google/conexao', funcao: 'agenda-google', destino: 'edge' },
  { padrao: '/api/agenda/google/callback', funcao: 'agenda-google', destino: 'edge' },
  { padrao: '/api/agenda/google/compromissos', funcao: 'agenda-google', destino: 'netlify' },
  { padrao: '/api/agenda/google/operacoes', funcao: 'agenda-google', destino: 'netlify' },
  { padrao: '/api/agenda/google/vinculos', funcao: 'agenda-google', destino: 'netlify' },
  { padrao: '/api/agenda/google/vinculos/retirar', funcao: 'agenda-google', destino: 'edge' },
  { padrao: '/api/agenda/google/vinculos/consulta', funcao: 'agenda-google', destino: 'edge' },
  { padrao: '/api/agenda/google/pendencia', funcao: 'agenda-google', destino: 'edge' },
  { padrao: '/api/agenda/google/reconciliar', funcao: 'agenda-google', destino: 'netlify' },
  { padrao: '/api/pacientes/:paciente_id/transcricoes', funcao: 'transcricao', destino: 'netlify' },
  {
    padrao: '/api/pacientes/:paciente_id/transcricoes/:audio_id',
    funcao: 'transcricao',
    destino: 'edge',
  },
  { padrao: '/api/transcricao/disponibilidade', funcao: 'transcricao', destino: 'edge' },
  { padrao: '/api/pacientes/:paciente_id/exportacoes', funcao: 'exportacoes', destino: 'edge' },
  {
    padrao: '/api/pacientes/:paciente_id/exportacoes/entrega',
    funcao: 'exportacoes',
    destino: 'edge',
  },

  // ── Lote 8 — rotas fora dos lotes de 17/11 ─────────────────────────────────────────────────
  { padrao: '/api/acessos', funcao: 'acessos', destino: 'api' },
  { padrao: '/api/acessos/operacoes/:id', funcao: 'acessos', destino: 'api' },
  { padrao: '/api/avisos', funcao: 'avisos', destino: 'api' },
  { padrao: '/api/tour', funcao: 'tour', destino: 'api' },
  { padrao: caminhoAvisosAparelho, funcao: 'avisos-aparelho', destino: 'api' },
  {
    padrao: '/api/familiar/pacientes/:paciente_id/avisos',
    funcao: 'avisos-familia',
    destino: 'api',
  },
  // Item 27 (ecomapa) · E12: rede publicada para a família.
  { padrao: caminhoPedidos, funcao: 'pedido-familiar', destino: 'api' },
  { padrao: caminhoFila, funcao: 'pedido-familiar', destino: 'api' },
  { padrao: caminhoCirculo, funcao: 'circulo-familiar', destino: 'api' },
  { padrao: caminhoCirculoEquipe, funcao: 'circulo-familiar', destino: 'api' },
  { padrao: caminhoRedeFamilia, funcao: 'rede-familia', destino: 'api' },
  { padrao: '/api/avisos/leitura', funcao: 'avisos', destino: 'api' },
  { padrao: '/api/avisos/disponibilidade', funcao: 'avisos', destino: 'api' },
  {
    padrao: '/api/pacientes/:paciente_id/diario/:origem_id/conversao-tarefa',
    funcao: 'conversao-diario-tarefa',
    destino: 'api',
  },
  { padrao: '/api/admin/estado-emocional', funcao: 'estado-emocional', destino: 'api' },
  // Os caminhos com segmento literal de escala precedem o parâmetro :turno_id.
  // D5 reutiliza os domínios assinados turnos, ficha-plantao e turno-execucao.
  { padrao: '/api/pacientes/:paciente_id/turnos/abrir', funcao: 'turnos', destino: 'api' },
  { padrao: '/api/pacientes/:paciente_id/turnos/encerrar', funcao: 'turnos', destino: 'api' },
  { padrao: '/api/pacientes/:paciente_id/turnos/atual', funcao: 'turnos', destino: 'api' },
  { padrao: '/api/pacientes/:paciente_id/turnos/ultimo', funcao: 'turnos', destino: 'api' },
  { padrao: '/api/pacientes/:paciente_id/turnos/escala', funcao: 'turnos', destino: 'api' },
  {
    padrao: '/api/pacientes/:paciente_id/turnos/escala/:escala_id',
    funcao: 'turnos',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/turnos/:turno_id/passagem',
    funcao: 'turnos',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/turnos/:turno_id/passagem/ciencia',
    funcao: 'turnos',
    destino: 'api',
  },
  { padrao: '/api/pacientes/:paciente_id/turnos/:turno_id', funcao: 'turnos', destino: 'api' },
  { padrao: '/api/turnos/barreira', funcao: 'turnos', destino: 'api' },
  { padrao: '/api/turnos/barreira/reservar', funcao: 'turnos', destino: 'api' },
  { padrao: '/api/turnos/barreira/encerrar', funcao: 'turnos', destino: 'api' },
  { padrao: '/api/turnos/barreira/reconhecer', funcao: 'turnos', destino: 'api' },
  {
    padrao: '/api/pacientes/:paciente_id/ficha-plantao',
    funcao: 'ficha-plantao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/ficha-plantao/pendencias',
    funcao: 'ficha-plantao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/ficha-plantao/pendencias/resolucao',
    funcao: 'ficha-plantao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/turnos/:turno_id/ficha-plantao',
    funcao: 'ficha-plantao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/turnos/:turno_id/ficha-plantao/rascunho',
    funcao: 'ficha-plantao',
    destino: 'api',
  },
  { padrao: '/api/financeiro/disponibilidade', funcao: 'financeiro', destino: 'api' },
  { padrao: '/api/financeiro/audiencia', funcao: 'financeiro', destino: 'api' },
  { padrao: '/api/financeiro/concessoes', funcao: 'financeiro', destino: 'api' },
  {
    padrao: '/api/financeiro/concessoes/:concessao_id/conversao',
    funcao: 'financeiro',
    destino: 'api',
  },
  { padrao: '/api/financeiro/catalogo', funcao: 'financeiro', destino: 'api' },
  { padrao: '/api/financeiro/valores-acordados', funcao: 'financeiro', destino: 'api' },
  {
    padrao: '/api/financeiro/profissionais/:profissional_usuario_id/valores-acordados',
    funcao: 'financeiro',
    destino: 'api',
  },
  { padrao: '/api/financeiro/despesas', funcao: 'financeiro', destino: 'api' },
  {
    padrao: '/api/financeiro/despesas/:despesa_id/retificacoes',
    funcao: 'financeiro',
    destino: 'api',
  },
  {
    padrao: '/api/financeiro/casos/:paciente_id/despesas',
    funcao: 'financeiro',
    destino: 'api',
  },
  {
    padrao: '/api/financeiro/casos/:paciente_id/despesas/:despesa_id/comprovante',
    funcao: 'financeiro',
    destino: 'api',
  },
  { padrao: '/api/financeiro/apuracoes', funcao: 'financeiro', destino: 'api' },
  { padrao: '/api/financeiro/casos/:paciente_id/receita', funcao: 'financeiro', destino: 'api' },
  {
    padrao: '/api/financeiro/casos/:paciente_id/avulsos-sugeridos',
    funcao: 'financeiro',
    destino: 'api',
  },
  { padrao: '/api/financeiro/notas-fiscais', funcao: 'financeiro-notas-fiscais', destino: 'api' },
  {
    padrao: '/api/financeiro/notas-fiscais/:nota_id/anexo',
    funcao: 'financeiro-notas-fiscais',
    destino: 'api',
  },
  { padrao: '/api/financeiro/extrato', funcao: 'financeiro', destino: 'api' },
  { padrao: '/api/financeiro/contratos', funcao: 'financeiro', destino: 'api' },
  {
    padrao: '/api/financeiro/contratos/:contrato_id/retificacoes',
    funcao: 'financeiro',
    destino: 'api',
  },
  { padrao: '/api/financeiro/cobrancas', funcao: 'financeiro', destino: 'api' },
  {
    padrao: '/api/financeiro/cobrancas/:cobranca_id/retificacoes',
    funcao: 'financeiro',
    destino: 'api',
  },
  { padrao: '/api/financeiro/recebimentos', funcao: 'financeiro', destino: 'api' },
  {
    padrao: '/api/financeiro/recebimentos/:recebimento_id/retificacoes',
    funcao: 'financeiro',
    destino: 'api',
  },
  { padrao: '/api/admin/papel-declarado', funcao: 'papel-declarado', destino: 'api' },
  { padrao: '/api/agenda/realizacao', funcao: 'realizacao-compromisso', destino: 'api' },
  {
    padrao: '/api/agenda/realizacao/consulta',
    funcao: 'realizacao-compromisso',
    destino: 'api',
  },
  {
    padrao: '/api/agenda/realizacao/disponibilidade',
    funcao: 'realizacao-compromisso',
    destino: 'api',
  },
  { padrao: '/api/admin/segredos-integracoes', funcao: 'segredos-integracoes', destino: 'api' },
  {
    padrao: '/api/pacientes/substituicao-case-manager/disponibilidade',
    funcao: 'substituicao-case-manager',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/substituicao-case-manager',
    funcao: 'substituicao-case-manager',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/substituicao-case-manager/encerramento',
    funcao: 'substituicao-case-manager',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/execucao-turno',
    funcao: 'turno-execucao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/execucao-turno/anexos',
    funcao: 'turno-execucao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/execucao-turno/anexos/:anexo_id',
    funcao: 'turno-execucao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/execucao-turno/catalogo',
    funcao: 'turno-execucao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/execucao-turno/consentimento',
    funcao: 'turno-execucao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/execucao-turno/familiares',
    funcao: 'turno-execucao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/execucao-turno/fundamento',
    funcao: 'turno-execucao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/execucao-turno/localizacao',
    funcao: 'turno-execucao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/execucao-turno/localizacao/pdf',
    funcao: 'turno-execucao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/execucao-turno/medicacao/concessoes',
    funcao: 'turno-execucao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/execucao-turno/medicacao/prescricoes-vigentes',
    funcao: 'turno-execucao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/execucao-turno/ocorrencia/converter',
    funcao: 'turno-execucao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/execucao-turno/pdf',
    funcao: 'turno-execucao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/execucao-turno/reconciliar',
    funcao: 'turno-execucao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/execucao-turno/reconhecer',
    funcao: 'turno-execucao',
    destino: 'api',
  },
  {
    padrao: '/api/pacientes/:paciente_id/execucao-turno/relatorio',
    funcao: 'turno-execucao',
    destino: 'api',
  },
  // ── Jornadas — J4a (Meus casos) ───────────────────────────────────────────────────────────
  { padrao: caminhoContatoCoordenacao, funcao: 'contatos-coordenacao', destino: 'api' },
  { padrao: caminhoAnotacoes, funcao: 'anotacoes-ajustes', destino: 'api' },
  { padrao: caminhoComplexidadeCaso, funcao: 'complexidade-caso', destino: 'api' },
  { padrao: caminhoMeusCasos, funcao: 'meus-casos', destino: 'api' },
  { padrao: caminhoMinhasTarefas, funcao: 'meus-casos', destino: 'api' },
  // ── Jornadas — J4b (Equipe do caso pelo CM) ───────────────────────────────────────────────
  { padrao: caminhoEquipeCatalogo, funcao: 'equipe-caso', destino: 'api' },
  // ── Orca 27 (Acesso da família pela equipe) ───────────────────────────────────────────────
  { padrao: caminhosVinculoFamilia.revogacao, funcao: 'vinculo-familia', destino: 'api' },
  { padrao: caminhosVinculoFamilia.vinculos, funcao: 'vinculo-familia', destino: 'api' },
  // bff-ficha: tela da ficha em um pedido, atrás de `ffcm.telas.ficha.perfis` (no banco).
  { padrao: caminhosTelaFicha.ficha, funcao: 'telas', destino: 'api' },
  { padrao: caminhosTelaFicha.blocos, funcao: 'telas', destino: 'api' },
  // bff-lista: Lista de casos em um pedido, atrás de `ffcm.telas.lista.perfis` (no banco).
  { padrao: caminhoTelaLista, funcao: 'telas', destino: 'api' },
] as const);
