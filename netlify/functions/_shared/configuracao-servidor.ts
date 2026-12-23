import type {
  ClienteCofrePostgres,
  ConexaoCofrePostgres,
} from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import {
  tipoConfiguracaoSchema,
  valorConfiguracaoSchema,
  valorCompativel,
  type TipoConfiguracao,
  type ValorConfiguracao,
} from '../../../packages/contracts/src/configuracao-sistema.ts';
import { medirEtapa } from '../../../supabase/functions/_shared/cronometro-pedido.ts';
import { causaDaFalha, registrarFalhaOperacional } from './falha-operacional.ts';

/** Leitura da configuração gravada no banco pelo processo do servidor.
 *
 * Diretriz do solicitante (11/11/2026): o que é variável vem do banco, preenchido pela tela.
 * A variável de ambiente continua existindo como PADRÃO para chave ausente no banco. Falha de
 * leitura jamais LIGA um serviço: desde 05/12/2026, sem leitura confirmada dentro da idade
 * máxima (60 s), os interruptores ficam desligados (falha fechada) e os demais valores caem
 * no padrão de código.
 *
 * Só enxerga chaves `exposicao = 'servidor'`, por `identidade.ler_configuracao_sistema_publica()`,
 * alcançada pela cadeia de papéis de `20261117420000_configuracao_sistema_leitor_servidor.sql`.
 * Esta leitura NÃO é autorização: decide disponibilidade do serviço, não permissão de quem
 * chama. A rota continua validando sessão, concessão e atestado no banco. */

const JANELA_MS = 30_000;
/** Idade máxima da última leitura confirmada pelo banco (achado 4 da revisão do #258,
 * 05/12/2026). Passado esse prazo sem conseguir reler, o mapa antigo deixa de valer: chaves
 * de número, lista e texto caem no padrão de código, e os interruptores (`servicoAtivo`) ficam
 * DESLIGADOS — um módulo desligado na tela não pode continuar ligado indefinidamente só porque
 * a releitura falha. */
const IDADE_MAXIMA_MS = 60_000;
/** Uma segunda tentativa no processo FRIO, e só nele. Medido em produção em 13/11/2026: a
 * primeira requisição a um processo novo às vezes não conclui a leitura (conexão fria ao
 * PostgreSQL), e aí o serviço inteiro respondia "indisponível" porque o padrão de ambiente
 * passou a ser `false` quando as variáveis duplicadas saíram do Netlify. Uma falha passageira
 * não pode desligar uma tela. Quando já existe leitura anterior em cache, não há retentativa:
 * o valor conhecido vale, como antes. */
const ESPERA_RETENTATIVA_MS = 150;

type Linha = {
  valor: ValorConfiguracao;
  tipo: TipoConfiguracao;
  versao: number;
  /** Faixa declarada no catálogo (migration `20261128100000`). `undefined` quando a chave
   * não declara limite, ou quando o banco ainda não tem as colunas. */
  minimo?: number;
  maximo?: number;
};

let cache: { em: number; valores: ReadonlyMap<string, Linha> } | undefined;
let emVoo: Promise<ReadonlyMap<string, Linha>> | undefined;

/** Só para testes: descarta a janela de cache entre casos. */
export function esquecerConfiguracaoServidor(): void {
  cache = undefined;
  emVoo = undefined;
}

function ler(pool: ConexaoCofrePostgres): Promise<ReadonlyMap<string, Linha>> {
  return medirEtapa('config', () => lerDoBanco(pool));
}

async function lerDoBanco(pool: ConexaoCofrePostgres): Promise<ReadonlyMap<string, Linha>> {
  let cliente: ClienteCofrePostgres | undefined;
  let destruir = true;
  try {
    cliente = await pool.connect();
    await cliente.query('BEGIN');
    await cliente.query("SET LOCAL statement_timeout = '3s'");
    await cliente.query('SET LOCAL ROLE ffcmapp_configuracao_leitor_executor');
    const resultado = await cliente.query(
      'select identidade.ler_configuracao_sistema_publica() as configuracao',
    );
    await cliente.query('COMMIT');
    destruir = false;
    const bruto: unknown = resultado.rows[0]?.configuracao;
    if (bruto === null || typeof bruto !== 'object' || Array.isArray(bruto)) throw new Error();
    const valores = new Map<string, Linha>();
    for (const [chave, item] of Object.entries(bruto as Record<string, unknown>)) {
      if (item === null || typeof item !== 'object' || Array.isArray(item)) continue;
      const { valor, tipo, versao, minimo, maximo } = item as Record<string, unknown>;
      const tipoValidado = tipoConfiguracaoSchema.safeParse(tipo);
      const valorValidado = valorConfiguracaoSchema.safeParse(valor);
      if (!tipoValidado.success || !valorValidado.success) continue;
      if (!valorCompativel(tipoValidado.data, valorValidado.data)) continue;
      if (!Number.isInteger(versao)) continue;
      valores.set(chave, {
        valor: valorValidado.data,
        tipo: tipoValidado.data,
        versao: versao as number,
        // Faixa só é aceita quando vem inteira e coerente. Qualquer coisa fora disso é
        // tratada como "sem faixa do banco", e a faixa de código continua valendo: uma
        // leitura estranha não pode AFROUXAR um teto.
        ...(Number.isSafeInteger(minimo) ? { minimo: minimo as number } : {}),
        ...(Number.isSafeInteger(maximo) ? { maximo: maximo as number } : {}),
      });
    }
    return valores;
  } finally {
    await cliente?.release(destruir);
  }
}

/** Primeira leitura do processo: tenta duas vezes antes de desistir. Já havendo cache, uma
 * falha mantém o valor conhecido e não custa uma segunda conexão. */
async function lerComRetentativaNoFrio(
  pool: ConexaoCofrePostgres,
): Promise<ReadonlyMap<string, Linha>> {
  try {
    return await ler(pool);
  } catch (erro) {
    if (cache) throw erro;
    await new Promise((resolver) => setTimeout(resolver, ESPERA_RETENTATIVA_MS));
    return await ler(pool);
  }
}

type LeituraConfiguracao = Readonly<{
  valores: ReadonlyMap<string, Linha>;
  /** `true` quando os valores vêm de uma leitura do banco com menos de `IDADE_MAXIMA_MS`. */
  confirmada: boolean;
}>;

const NAO_CONFIRMADA: LeituraConfiguracao = Object.freeze({
  valores: new Map<string, Linha>(),
  confirmada: false,
});

function cacheDentroDaIdade(): LeituraConfiguracao | undefined {
  return cache && Date.now() - cache.em <= IDADE_MAXIMA_MS
    ? { valores: cache.valores, confirmada: true }
    : undefined;
}

async function carregarLeitura(pool: ConexaoCofrePostgres): Promise<LeituraConfiguracao> {
  const agora = Date.now();
  if (cache && agora - cache.em < JANELA_MS) return { valores: cache.valores, confirmada: true };
  // Uma leitura em voo por processo: uma rajada de requisições não vira uma rajada de
  // conexões ao banco.
  emVoo ??= lerComRetentativaNoFrio(pool)
    .then((valores) => {
      cache = { em: Date.now(), valores };
      return valores;
    })
    .catch((erro: unknown) => {
      // Terceiro ponto cego, achado em 13/11/2026: quando esta leitura falha, cada rota cai no
      // padrão e se declara indisponível — e nada registrava o porquê. Sem mensagem do banco:
      // só a causa reduzida a um identificador curto.
      registrarFalhaOperacional({
        rota: 'configuracao-servidor',
        etapa: 'operacao',
        request_id: crypto.randomUUID(),
        causa: causaDaFalha(erro),
      });
      throw erro;
    })
    .finally(() => {
      emVoo = undefined;
    });
  try {
    await emVoo;
  } catch {
    // Falhou a releitura: vale a última leitura só enquanto estiver dentro da idade máxima.
    return cacheDentroDaIdade() ?? NAO_CONFIRMADA;
  }
  return cacheDentroDaIdade() ?? NAO_CONFIRMADA;
}

/** Carrega (com janela curta de cache) o mapa de configuração do servidor. Devolve um mapa
 * vazio quando não há leitura confirmada dentro da idade máxima — quem chama decide o padrão. */
export async function carregarConfiguracaoServidor(
  pool: ConexaoCofrePostgres,
): Promise<ReadonlyMap<string, Linha>> {
  return (await carregarLeitura(pool)).valores;
}

/** Lê uma chave de texto (FR-010 usa uma para o modelo de transcrição). `aceitos`, quando
 * informado, é a lista fechada do catálogo: valor fora dela cai no padrão em vez de ser
 * repassado ao provedor — identificador inválido viraria falha só em produção. */
export async function textoConfigurado(
  pool: ConexaoCofrePostgres,
  chave: string,
  padrao: string,
  aceitos?: readonly string[],
): Promise<string> {
  try {
    const valores = await carregarConfiguracaoServidor(pool);
    const linha = valores.get(chave);
    if (!linha || linha.tipo !== 'texto' || typeof linha.valor !== 'string') return padrao;
    const valor = linha.valor.trim();
    if (!valor) return padrao;
    if (aceitos && !aceitos.includes(valor)) return padrao;
    return valor;
  } catch {
    return padrao;
  }
}

/** Lê uma chave numérica inteira. Fora de faixa, não inteira, ausente ou ilegível cai no
 * padrão — nunca em "sem limite", porque este número costuma ser um teto.
 *
 * `minimo`/`maximo` são o teto DE CÓDIGO (FR-085, S2: "a configuração pode baixar, nunca
 * subir"). A faixa declarada no catálogo entra por cima, e só para RESTRINGIR: a faixa
 * efetiva é a interseção das duas. Uma faixa do banco mais permissiva que o código é
 * ignorada, não obedecida — senão a tela alargaria um teto de proteção.
 *
 * A recusa de gravação fora de faixa é do BANCO (CHECK em `identidade.configuracao_sistema`
 * e `ENTRADA_INVALIDA` na operação administrativa). Aqui a faixa continua existindo apenas
 * como falha fechada de leitura: se um valor fora de faixa chegar a este ponto, ele cai no
 * padrão em vez de virar limite. */
export async function numeroConfigurado(
  pool: ConexaoCofrePostgres,
  chave: string,
  padrao: number,
  minimo: number,
  maximo: number,
): Promise<number> {
  try {
    const valores = await carregarConfiguracaoServidor(pool);
    const linha = valores.get(chave);
    if (!linha || linha.tipo !== 'numero' || typeof linha.valor !== 'number') return padrao;
    const pisoEfetivo = linha.minimo === undefined ? minimo : Math.max(minimo, linha.minimo);
    const tetoEfetivo = linha.maximo === undefined ? maximo : Math.min(maximo, linha.maximo);
    if (!Number.isInteger(linha.valor) || linha.valor < pisoEfetivo || linha.valor > tetoEfetivo)
      return padrao;
    return linha.valor;
  } catch {
    return padrao;
  }
}

/** Lê uma chave de lista (FR-009 usa uma para as áreas da síntese). `padrao` vale sempre que
 * o banco não traz a chave, não traz lista ou não responde — pelo mesmo motivo de
 * `servicoAtivo`: falha de leitura não inventa configuração, mantém a que já valia. */
export async function listaConfigurada(
  pool: ConexaoCofrePostgres,
  chave: string,
  padrao: readonly string[],
): Promise<string[]> {
  try {
    const valores = await carregarConfiguracaoServidor(pool);
    const linha = valores.get(chave);
    if (!linha || linha.tipo !== 'lista' || !Array.isArray(linha.valor)) return [...padrao];
    return [...linha.valor];
  } catch {
    return [...padrao];
  }
}

/** Decide um interruptor booleano. Sem leitura confirmada pelo banco dentro da idade máxima
 * (banco fora, processo frio sem leitura, releitura falhando há mais de 60 s), o módulo fica
 * DESLIGADO — falha fechada, decisão da coordenação de 05/12/2026 que substitui a regra de
 * 11/11/2026 de cair no padrão de ambiente. Com leitura confirmada, `padraoAmbiente` só vale
 * quando o banco não traz a chave ou não traz booleano. */
export async function servicoAtivo(
  pool: ConexaoCofrePostgres,
  chave: string,
  padraoAmbiente: boolean,
): Promise<boolean> {
  try {
    const leitura = await carregarLeitura(pool);
    if (!leitura.confirmada) return false;
    const linha = leitura.valores.get(chave);
    if (!linha || linha.tipo !== 'booleano' || typeof linha.valor !== 'boolean')
      return padraoAmbiente;
    return linha.valor;
  } catch {
    return false;
  }
}
