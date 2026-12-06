import {
  criarErroPublicoSemCampos,
  statusErroHttp,
} from '../../../packages/contracts/src/erros.ts';
import { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import { REFERENCIA_DRIVE } from './compor-documento-caso-nativo.ts';
import { carregarConfiguracaoServidor, servicoAtivo } from './configuracao-servidor.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';
import { criarPortaDrive } from './google-drive.ts';
import { lerSegredoIntegracao } from './segredo-integracao.ts';
import { atenderTelaFicha, type ServicoDaTela } from './tela-ficha.ts';

type DecidirServico = (
  pool: DependenciasNativas['pool'],
  chave: string,
  variavelDeAmbiente: string,
) => Promise<boolean>;

/** Interruptores que as rotas por bloco decidem na Edge, com a mesma chave e o mesmo padrão
 * (ambiente) de cada rota (`retrato` vale para retrato e relatos, como `ffcm.pacientes.ativo` na rota
 * de pacientes). Documentos não tem padrão de ambiente: desligado sem catálogo. Etapas, Plano,
 * Diário e Portal também são conferidos no banco, como nas rotas. */
const interruptores: Record<ServicoDaTela, readonly [string, string | null]> = {
  retrato: ['ffcm.pacientes.ativo', 'FFCM_PACIENTES_ATIVADO'],
  pendencias: ['ffcm.pendencias.ativas', 'FFCM_PENDENCIAS_ATIVADAS'],
  linha_tempo: ['ffcm.linha_tempo.ativa', 'FFCM_LINHA_TEMPO_ATIVA'],
  documentos: ['ffcm.documentos.ativo', null],
  situacao: ['ffcm.cadastro.edicao_ativa', 'FFCM_EDICAO_PACIENTE_ATIVADA'],
  plano: ['ffcm.plano.ativo', 'FFCM_PLANO_ATIVADO'],
  rede: ['ffcm.rede_cuidado.ativa', 'FFCM_REDE_CUIDADO_ATIVADA'],
  tarefas: ['ffcm.tarefas.ativas', 'FFCM_TAREFAS_ATIVADAS'],
  anamnese: ['ffcm.anamnese.ativa', 'FFCM_ANAMNESE_ATIVADA'],
};

/** Montagem das portas da tela da ficha na agregadora `api`. */
export function atenderTelaFichaEdge(
  request: Request,
  obterDependencias: () => DependenciasNativas,
  decidirServico: DecidirServico,
): Promise<Response> {
  let dependencias: DependenciasNativas;
  let contexto: ReturnType<typeof criarContextoAuthNativo>;
  try {
    dependencias = obterDependencias();
    contexto = criarContextoAuthNativo(request, dependencias.fonte);
  } catch {
    return Promise.resolve(
      Response.json(criarErroPublicoSemCampos('servico_indisponivel', crypto.randomUUID()), {
        status: statusErroHttp.servico_indisponivel,
        headers: {
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        },
      }),
    );
  }
  const { pool } = dependencias;
  return atenderTelaFicha(request, {
    contexto,
    keyIdAtestado: dependencias.keyIdAtestado,
    carregarCofre: () =>
      carregarCofreNativo(
        pool,
        dependencias.referencias,
        dependencias.keyIdAtestado,
        request.signal,
      ),
    servicoAtivo: (servico) => {
      const [chave, variavel] = interruptores[servico];
      return variavel === null
        ? servicoAtivo(pool, chave, false)
        : decidirServico(pool, chave, variavel);
    },
    // Só no pedido de blocos com `documentos`: a primeira dobra não fala com o Google.
    drive: async () => {
      const configuracao = await carregarConfiguracaoServidor(pool);
      const raiz = configuracao.get('ffcm.documentos.drive_pasta_raiz')?.valor;
      if (typeof raiz !== 'string' || raiz.trim().length === 0) return undefined;
      const porta = criarPortaDrive(
        await lerSegredoIntegracao(pool, REFERENCIA_DRIVE),
        request.signal,
      );
      return porta.consultarCompartilhamento?.bind(porta);
    },
  });
}
