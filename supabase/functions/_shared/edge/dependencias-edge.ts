import { configurarDependenciasComConexao } from '../../../../netlify/functions/_shared/configurar-dependencias-nativas.ts';
import { ErroConfiguracaoIndisponivel, type FonteDeConfiguracao } from '../configuracao.ts';
import { criarConexaoSupavisor } from './conexao-supavisor.ts';

/** Edge entrega uma conexão por operação ao Supavisor. O pool da Netlify continua na Netlify. */
export function configurarDependenciasEdge(fonte: FonteDeConfiguracao) {
  return configurarDependenciasComConexao(fonte, (configuracao) => {
    const { host, porta, usuario, certificadoCa } = configuracao;
    if (/^(postgres|service_role|supabase_admin)(\.|$)/i.test(usuario))
      throw new ErroConfiguracaoIndisponivel();
    const poolerLocal = host === '127.0.0.1' || host === 'localhost';
    // O pooler da CLI local pode não negociar TLS. Os demais destinos exigem CA.
    if (poolerLocal && porta === 55425) {
      return criarConexaoSupavisor({
        host,
        porta,
        usuario,
        banco: configuracao.banco,
        senha: configuracao.senha,
        ...(certificadoCa ? { certificadoCa } : {}),
      });
    }
    if (porta !== 6543 || !/\.pooler\.supabase\.com$/i.test(host))
      throw new ErroConfiguracaoIndisponivel();
    return criarConexaoSupavisor(configuracao);
  });
}
