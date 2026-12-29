import { z } from 'zod';
import {
  destinos,
  secoes,
  areasAdministrativas,
  telas,
  limiteTextoAnotacao,
  novaAnotacaoSchema,
} from '../packages/contracts/src/anotacoes-ajustes.js';
export { limiteTextoAnotacao };
import { secaoDoCadastroGuiado } from './cadastro-guiado.js';

const inicio = Date.parse('2026-12-14T00:00:00-03:00');
const fim = Date.parse('2026-12-21T00:00:00-03:00');
export const inicioCompartilhamento = Date.parse('2026-12-29T00:00:00-03:00');

export function faseAnotacoes(agora: number) {
  if (agora < inicio) return 'antes';
  return agora < fim || agora >= inicioCompartilhamento ? 'coleta' : 'depois';
}

export function assinarJanelaAnotacoes(atualizar: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  function conferir() {
    clearTimeout(timer);
    atualizar();
    const agora = Date.now();
    const limite = agora < inicio ? inicio : agora < fim ? fim : inicioCompartilhamento;
    if (agora < inicioCompartilhamento)
      timer = setTimeout(conferir, Math.min(limite - agora, 60_000));
  }
  conferir();
  window.addEventListener('pageshow', conferir);
  window.addEventListener('focus', conferir);
  document.addEventListener('visibilitychange', conferir);
  return () => {
    clearTimeout(timer);
    window.removeEventListener('pageshow', conferir);
    window.removeEventListener('focus', conferir);
    document.removeEventListener('visibilitychange', conferir);
  };
}

type TelaAnotacao = (typeof telas)[number];

export function telaAnotacao({
  destino,
  secao,
  areaAdministrativa,
  familia,
  financeiro,
  instalacao,
}: {
  destino: keyof typeof destinos;
  secao?: string;
  areaAdministrativa?: string;
  familia?: boolean;
  financeiro?: boolean;
  instalacao?: boolean;
}): TelaAnotacao {
  if (destino === 'regras' && instalacao) return 'Instalar o app';
  if (destino === 'administracao') {
    if (financeiro) return 'Financeiro';
    if (areaAdministrativa && Object.hasOwn(areasAdministrativas, areaAdministrativa))
      return areasAdministrativas[areaAdministrativa as keyof typeof areasAdministrativas];
  }
  if (destino === 'carteira' && secao !== undefined) {
    if (secaoDoCadastroGuiado(secao)) return 'Cadastro guiado';
    return Object.hasOwn(secoes, secao) ? secoes[secao as keyof typeof secoes] : 'Ficha do caso';
  }
  if (destino === 'carteira' && familia) return 'Meu acompanhamento';
  return destinos[destino];
}

// O armazenamento v1 contém rótulos de tela. Reconheça os anteriores também na exportação.
const telasRenomeadas: Readonly<Partial<Record<string, TelaAnotacao>>> = {
  'Gestão do caso': secoes['gestao-caso'],
  'Papéis declarados': areasAdministrativas['papel-declarado'],
  'Estado emocional observado': areasAdministrativas['estado-emocional'],
  'Credenciais das integrações': areasAdministrativas.integracoes,
  Auditoria: areasAdministrativas.auditoria,
  'Solicitações do titular': areasAdministrativas.solicitacoes,
};

const notaSchema = z.object({
  tela: z.preprocess(
    (valor) =>
      typeof valor === 'string' && Object.hasOwn(telasRenomeadas, valor)
        ? telasRenomeadas[valor]
        : valor,
    z.enum(telas),
  ),
  data: z.string().datetime(),
  texto: z.string().min(1).max(limiteTextoAnotacao),
});
type Nota = z.infer<typeof notaSchema>;

const formatoData = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

export function formatarDataAnotacao(data: number | string): string {
  return formatoData.format(typeof data === 'string' ? Date.parse(data) : data);
}

export function prefixoAnotacoes(conta: string): string {
  return `ffcm.anotacoes-ajustes.2026-12.v1.${conta}.`;
}

export function abrirAnotacoes(armazenamento: Storage, conta: string) {
  const prefixo = prefixoAnotacoes(conta);
  const chaveAtiva = `${prefixo}ativa`;
  const prefixoNotas = `${prefixo}nota.`;
  const chaveDaNota = (chave: string) => chave.startsWith(prefixoNotas);
  const estaAtiva = (agora: number) => {
    const preferencia = armazenamento.getItem(chaveAtiva);
    return preferencia === 'sim' || (preferencia === null && agora >= inicioCompartilhamento);
  };

  return {
    consultar(agora = Date.now()) {
      return {
        ativa: estaAtiva(agora),
        temNotas: Object.keys(armazenamento).some(chaveDaNota),
      };
    },
    definirAtiva(ativa: boolean, agora: number) {
      if (faseAnotacoes(agora) !== 'coleta') return false;
      if (ativa) armazenamento.setItem(chaveAtiva, 'sim');
      else armazenamento.setItem(chaveAtiva, 'nao');
      return true;
    },
    salvar(tela: TelaAnotacao, texto: string, agora: number, envioId?: string) {
      if (faseAnotacoes(agora) !== 'coleta' || !estaAtiva(agora)) return false;
      const nota = notaSchema.parse({
        tela,
        texto: texto.trim(),
        data: new Date(agora).toISOString(),
      });
      const id = envioId ?? crypto.randomUUID();
      armazenamento.setItem(
        `${prefixoNotas}${id}`,
        JSON.stringify(envioId ? { ...nota, envioId } : nota),
      );
      return true;
    },
    pendentes() {
      return Object.keys(armazenamento)
        .filter(chaveDaNota)
        .flatMap((chave) => {
          try {
            const item = JSON.parse(armazenamento.getItem(chave) ?? 'null');
            if (!item?.envioId || chave !== prefixoNotas + item.envioId) return [];
            const nota = novaAnotacaoSchema.safeParse({
              id: item.envioId,
              tela: item.tela,
              texto: item.texto,
            });
            return nota.success ? [nota.data] : [];
          } catch (erro) {
            if (!(erro instanceof SyntaxError)) throw erro;
            return [];
          }
        });
    },
    confirmar(id: string) {
      const chave = prefixoNotas + id;
      const valor = armazenamento.getItem(chave);
      if (valor === null) return;
      const nota = notaSchema.parse(JSON.parse(valor));
      armazenamento.setItem(chave, JSON.stringify(nota));
    },
    lerNotas() {
      const notas: Nota[] = [];
      for (const chave of Object.keys(armazenamento).filter(chaveDaNota)) {
        const bruto = armazenamento.getItem(chave);
        if (bruto === null) continue;
        try {
          const nota = notaSchema.safeParse(JSON.parse(bruto));
          if (nota.success) notas.push(nota.data);
        } catch (erro) {
          if (!(erro instanceof SyntaxError)) throw erro;
          // Registro inválido fica no navegador, sem impedir a leitura das outras notas.
        }
      }
      return notas.sort((a, b) => a.data.localeCompare(b.data));
    },
  };
}

export function textoDasAnotacoes(notas: readonly Nota[]): string {
  return notas
    .map(({ tela, data, texto }) => `${tela}\n${formatarDataAnotacao(data)} (Brasília)\n\n${texto}`)
    .join('\n\n────────────────\n\n');
}
