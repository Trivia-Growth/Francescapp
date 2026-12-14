import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import { ativarConviteFamiliarNativo } from './auth-nativo/ativar-convite-familiar.ts';
import { caixaConviteFamiliarLocal } from './auth-nativo/caixa-convite-familiar-local.ts';
import { conviteLinkAtivo } from './auth-nativo/link-convite-familiar.ts';
import { resgatarLinkConviteFamiliarNativo } from './auth-nativo/resgatar-link-convite-familiar.ts';
import { concluirGoogleNativo } from './auth-nativo/callback.ts';
import { entrarFamiliarNativa } from './auth-nativo/familiar.ts';
import { iniciarGoogleNativo } from './auth-nativo/google.ts';
import { encerrarSessaoFamiliarPrivada } from './auth-nativo/saida-familiar.ts';
import { consultarSessaoNativa } from './auth-nativo/sessao.ts';
import { consultarSessaoFamiliarPrivada } from './auth-nativo/sessao-familiar.ts';
import { encerrarSessaoNativa } from './auth-nativo/saida.ts';
import { renovarAcessoNativo } from './auth-nativo/renovacao.ts';
import { entrarTecnicaNativa } from './auth-nativo/tecnica.ts';
import { entrarInternoNativo } from './auth-nativo/interno.ts';
import { confirmarEmailInternoNativo } from './auth-nativo/confirmar-email-interno.ts';

import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import {
  configurarDependenciasNativas,
  type DependenciasNativas,
} from './configurar-dependencias-nativas.ts';

// FORA da configuração em banco, de propósito (13/11/2026). Os interruptores desta rota
// continuam vindo só da variável de ambiente: ler a configuração do banco para decidir se a
// autenticação funciona cria um impasse sem saída — um valor errado tranca todo mundo para
// fora, e corrigi-lo na tela exige exatamente a sessão que deixou de ser possível. Não
// "corrija" isto migrando para `servicoAtivo`.
export function criarRotaAuth(
  fonte: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas = configurarDependenciasNativas,
) {
  let dependencias: DependenciasNativas | undefined;
  const obterDependencias = () => {
    dependencias ??= configurar(fonte);
    return dependencias;
  };

  return async function auth(request: Request): Promise<Response> {
    // A saída continua disponível para sessões existentes mesmo com a entrada bloqueada.
    const caminho = new URL(request.url).pathname;
    // Remover o bloqueio somente após implementar e provar o contrato SQL e o callback.
    const ativacaoFamiliarComprovada = false;
    if (
      (fonte.FFCM_AUTH_ATIVADO !== 'true' &&
        caminho !== '/api/sessao/sair' &&
        caminho !== '/api/familiar/sessao/sair') ||
      ((caminho === '/api/familiar/sessao' || caminho === '/api/auth/familiar') &&
        fonte.FFCM_AUTH_FAMILIAR_ATIVADO !== 'true') ||
      (caminho === '/api/auth/familiar/ativar' &&
        ((!ativacaoFamiliarComprovada &&
          !caixaConviteFamiliarLocal(fonte) &&
          !conviteLinkAtivo(fonte)) ||
          fonte.FFCM_CONVITE_FAMILIAR_ATIVO !== 'true' ||
          fonte.FFCM_AUTH_FAMILIAR_ATIVADO !== 'true')) ||
      // Link copiável: entradas próprias da Edge e chave do banco (no resgate).
      (caminho === '/api/auth/familiar/convite-link' &&
        (!conviteLinkAtivo(fonte) || fonte.FFCM_AUTH_FAMILIAR_ATIVADO !== 'true')) ||
      (caminho === '/api/auth/tecnica' && fonte.FFCM_AUTH_TECNICA_ATIVADO !== 'true') ||
      (caminho.startsWith('/api/auth/interno') && fonte.FFCM_AUTH_INTERNO_ATIVADO !== 'true')
    ) {
      return Response.json(criarErroPublicoSemCampos('servico_indisponivel', crypto.randomUUID()), {
        status: 503,
        headers: {
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        },
      });
    }
    switch (caminho) {
      case '/api/auth/google':
        return iniciarGoogleNativo(request, fonte);
      case '/api/auth/tecnica':
        return entrarTecnicaNativa(request, fonte);
      case '/api/auth/interno':
        return entrarInternoNativo(request, fonte, obterDependencias);
      case '/api/auth/interno/confirmacao/solicitar':
        return confirmarEmailInternoNativo(request, fonte, 'solicitar');
      case '/api/auth/interno/confirmacao/verificar':
        return confirmarEmailInternoNativo(request, fonte, 'verificar');
      case '/api/auth/familiar':
        return entrarFamiliarNativa(request, fonte, obterDependencias);
      case '/api/auth/familiar/ativar':
        return ativarConviteFamiliarNativo(request, fonte, obterDependencias);
      case '/api/auth/familiar/convite-link':
        return resgatarLinkConviteFamiliarNativo(request, fonte, obterDependencias);
      case '/api/auth/callback':
        return concluirGoogleNativo(request, fonte);
      case '/api/sessao':
        return consultarSessaoNativa(request, fonte);
      case '/api/auth/renovar':
        return renovarAcessoNativo(request, fonte);
      case '/api/sessao/sair':
        return encerrarSessaoNativa(request, fonte);
      case '/api/familiar/sessao':
        return consultarSessaoFamiliarPrivada(request, fonte);
      case '/api/familiar/sessao/sair':
        return encerrarSessaoFamiliarPrivada(request, fonte);
      default:
        return Response.json(criarErroPublicoSemCampos('nao_encontrado', crypto.randomUUID()), {
          status: 404,
          headers: {
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
          },
        });
    }
  };
}
