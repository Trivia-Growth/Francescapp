import { FalhaApi } from './api.js';

/** Tom da família (FR-113, `docs/projeto/tom-por-perfil.md`). Traduz o código de erro para
 * a voz acolhedora do Portal, na tela, sem tocar nas mensagens públicas do servidor
 * (`packages/contracts/src/erros.ts`, que são contrato). Código novo ou desconhecido cai na
 * frase genérica: a família nunca lê código, sigla nem "erro". */
const FALHA_GENERICA = 'Não conseguimos concluir agora. Tente de novo em instantes.';

const porCodigo: Readonly<Record<string, string>> = Object.freeze({
  entrada_invalida: 'Alguma informação não está certa. Confira e tente de novo.',
  nao_autenticado: 'Sua sessão terminou. Entre de novo para continuar.',
  sem_permissao: 'Esta informação não está disponível para o seu acesso.',
  nao_encontrado: 'Não encontramos esta informação.',
  conflito: 'Esta informação mudou. Abra de novo para ver a versão mais recente.',
  conflito_versao: 'Esta informação mudou. Abra de novo para ver a versão mais recente.',
  conflito_idempotencia: 'Já recebemos este envio. Confira se ele já aparece na lista.',
  limite_excedido: 'Foram muitas tentativas seguidas. Aguarde um instante e tente de novo.',
  resultado_incerto:
    'Não conseguimos confirmar se o seu envio foi salvo. Toque em enviar mais uma vez para conferir.',
});

export function mensagemFalhaFamilia(erro: unknown): string {
  if (erro instanceof FalhaApi && Object.hasOwn(porCodigo, erro.codigo)) {
    return porCodigo[erro.codigo] ?? FALHA_GENERICA;
  }
  return FALHA_GENERICA;
}
