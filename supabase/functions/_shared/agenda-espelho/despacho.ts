import { z } from 'zod';
import {
  campoCifradoSchema,
  pacienteBasicoRpcSaidaSchema,
} from '../../../../packages/contracts/src/rpc.ts';
import { projetarPacienteBasicoExperimental } from '../../../../packages/cadastro/src/projetar-paciente-experimental.ts';
import type { Cifra } from '../../../../netlify/functions/_shared/agenda-operacao.ts';
import type { ConexaoCofrePostgres } from '../cofre-vault-postgres.ts';
import {
  agendaGoogleSecundaria,
  type criarGoogleEspelho,
  GoogleResultadoIndeterminado,
  idEspelhoGoogle,
} from './google.ts';
import { transacaoEspelho } from './postgres.ts';

const base = z.object({ usuario: z.uuid(), agenda: agendaGoogleSecundaria.nullable() });
const item = z.object({ origem: z.enum(['compromisso', 'turno']), item: z.uuid() });
const modalidade = { presencial: 'Presencial', online: 'Online', telefone: 'Telefone' };
const tipos = {
  sessao: 'Sessão',
  consulta: 'Consulta',
  visita: 'Visita',
  reuniao: 'Reunião',
  turno: 'Turno',
};
const destinatario = { concessao: z.uuid(), email: campoCifradoSchema };
const unidade = z.discriminatedUnion('acao', [
  base.extend({ acao: z.enum(['preparar', 'descansar']) }),
  base.extend({ acao: z.literal('suspender'), ...z.object(destinatario).partial().shape }),
  base.extend({ acao: z.literal('reconciliar_agenda') }),
  base.extend({
    acao: z.literal('reconciliar_evento'),
    agenda: agendaGoogleSecundaria,
    ...item.shape,
    versao: z.number().int().positive(),
    tentativa: z.uuid(),
  }),
  base.extend({
    acao: z.literal('reconciliar_acl'),
    agenda: agendaGoogleSecundaria,
    ...destinatario,
    observada: z.boolean(),
  }),
  base.extend({ acao: z.literal('criar_agenda'), agenda: z.null() }),
  base.extend({ acao: z.literal('remover'), ...item.shape }),
  base.extend({
    acao: z.literal('compartilhar'),
    agenda: agendaGoogleSecundaria,
    ...destinatario,
  }),
  base.extend({
    acao: z.literal('enviar'),
    agenda: agendaGoogleSecundaria,
    ...item.shape,
    versao: z.number().int().positive(),
    inicio: z.iso.datetime({ offset: true }),
    fim: z.iso.datetime({ offset: true }),
    tipo: z.enum(['sessao', 'consulta', 'visita', 'reuniao', 'turno']),
    modalidade: z.enum(['presencial', 'online', 'telefone']).nullable(),
    pessoa: pacienteBasicoRpcSaidaSchema,
  }),
]);
type Execucao = z.infer<typeof unidade>;
const papel = 'ffcmapp_agenda_espelho_executor';

export async function lerTokenEspelho(pool: ConexaoCofrePostgres) {
  return transacaoEspelho(pool, papel, async (db) => {
    const r = await db.query('select identidade.agenda_espelho_ler_token() as resultado');
    return z
      .object({
        refresh: z.string().min(1).max(4096),
        proprietario: z.email().max(254),
      })
      .nullable()
      .parse(r.rows[0]?.resultado);
  });
}

const fuso = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  dateStyle: 'short',
  timeStyle: 'short',
});

export async function executarEspelho(
  tarefa: Execucao,
  google: ReturnType<typeof criarGoogleEspelho>,
  cifra: Pick<Cifra, 'decifrar'>,
  proprietario: string,
  origemApp: string,
  tentativa?: string,
  aoObservar?: () => Promise<void>,
): Promise<string | null> {
  switch (tarefa.acao) {
    case 'criar_agenda':
      return google.criarAgenda(tarefa.usuario);
    case 'reconciliar_agenda': {
      const agenda = await google.buscarAgenda(tarefa.usuario);
      if (!agenda) throw new GoogleResultadoIndeterminado();
      return agenda;
    }
    case 'reconciliar_evento': {
      const id = await idEspelhoGoogle(tarefa.origem, tarefa.item);
      if (!(await google.eventoObservado(tarefa.agenda, id, tarefa.tentativa)))
        throw new GoogleResultadoIndeterminado();
      return null;
    }
    case 'reconciliar_acl':
    case 'suspender': {
      if (!tarefa.agenda) return null;
      const alvo =
        tarefa.concessao && tarefa.email
          ? await cifra
              .decifrar(tarefa.email, {
                tabela: 'identidade.concessao_equipe',
                campo: 'email',
                registro_id: tarefa.concessao,
                formato: 1,
              })
              .then(
                (email) => email.toLowerCase(),
                () => undefined,
              )
          : undefined;
      const observada = await google.suspender(tarefa.agenda, proprietario, alvo, aoObservar);
      if (tarefa.acao === 'reconciliar_acl' && !tarefa.observada && !observada)
        throw new GoogleResultadoIndeterminado();
      return null;
    }
    case 'compartilhar': {
      const email = await cifra.decifrar(tarefa.email, {
        tabela: 'identidade.concessao_equipe',
        campo: 'email',
        registro_id: tarefa.concessao,
        formato: 1,
      });
      await google.compartilhar(tarefa.agenda, proprietario, email);
      return null;
    }
    case 'remover':
      if (tarefa.agenda)
        await google.remover(tarefa.agenda, await idEspelhoGoogle(tarefa.origem, tarefa.item));
      return null;
    case 'enviar': {
      const pessoa = await projetarPacienteBasicoExperimental(tarefa.pessoa, cifra);
      const tipo = tipos[tarefa.tipo];
      const inicio = new Date(tarefa.inicio);
      const fim = new Date(tarefa.fim);
      const descricao = [
        `Tipo: ${tipo}`,
        `Horário: ${fuso.formatRange(inicio, fim)}`,
        tarefa.modalidade ? `Modalidade: ${modalidade[tarefa.modalidade]}` : null,
        new URL('/#agenda', origemApp).toString(),
      ]
        .filter(Boolean)
        .join('\n');
      await google.enviar(
        tarefa.agenda,
        await idEspelhoGoogle(tarefa.origem, tarefa.item),
        {
          summary: `${tipo} · ${pessoa.nome_preferencia || pessoa.nome}`,
          description: descricao,
          start: { dateTime: inicio.toISOString() },
          end: { dateTime: fim.toISOString() },
        },
        tentativa,
      );
      return null;
    }
    default:
      return null;
  }
}

export async function despacharEspelho(
  pool: ConexaoCofrePostgres,
  google: ReturnType<typeof criarGoogleEspelho>,
  cifra: Pick<Cifra, 'decifrar'>,
  proprietario: string,
  origem: string,
  sinal: AbortSignal,
) {
  let confirmadas = 0;
  let falhas = 0;
  for (let i = 0; i < 20 && !sinal.aborted; i++) {
    const estado = await transacaoEspelho(pool, papel, async (db) => {
      const r = await db.query('select operacao.agenda_espelho_proximo() as resultado');
      if (r.rows[0]?.resultado === null) return 'vazio';
      const identificacao = base.pick({ usuario: true }).parse(r.rows[0]?.resultado);
      const entrada = unidade.safeParse(r.rows[0]?.resultado);
      const falhar = (
        resultado: 'payload_invalido' | 'resultado_incerto' | 'provedor_indisponivel',
        confirmarSemEnvio = false,
      ) =>
        db.query('select operacao.agenda_espelho_falhar($1::uuid,$2::text,$3::boolean)', [
          identificacao.usuario,
          resultado,
          confirmarSemEnvio,
        ]);
      if (!entrada.success) {
        await falhar('payload_invalido');
        return 'falha';
      }
      const tarefa = entrada.data;
      const recibo = {
        usuario: tarefa.usuario,
        acao: tarefa.acao,
        ...('origem' in tarefa ? { origem: tarefa.origem, item: tarefa.item } : {}),
        ...('versao' in tarefa ? { versao: tarefa.versao } : {}),
        ...('concessao' in tarefa ? { concessao: tarefa.concessao } : {}),
      };
      const mutacao =
        tarefa.acao === 'criar_agenda' ||
        tarefa.acao === 'enviar' ||
        tarefa.acao === 'compartilhar';
      const tentativa = mutacao ? crypto.randomUUID() : undefined;
      if (tentativa) {
        // A intenção sobrevive até à queda da conexão que detém a linha do profissional.
        await transacaoEspelho(pool, papel, (diario) =>
          diario.query('select operacao.agenda_espelho_reservar($1::uuid,$2::uuid,$3::jsonb)', [
            tarefa.usuario,
            tentativa,
            JSON.stringify({
              ...recibo,
              ...(tarefa.acao === 'compartilhar' ? { email: tarefa.email } : {}),
            }),
          ]),
        );
      }
      let agenda: string | null;
      try {
        const observar =
          tarefa.acao === 'reconciliar_acl'
            ? async () => {
                await db.query('select operacao.agenda_espelho_observar_acl($1::uuid)', [
                  tarefa.usuario,
                ]);
              }
            : undefined;
        agenda = await executarEspelho(
          tarefa,
          google,
          cifra,
          proprietario,
          origem,
          tentativa,
          observar,
        );
      } catch (erro) {
        const incerto = erro instanceof GoogleResultadoIndeterminado;
        await falhar(incerto ? 'resultado_incerto' : 'provedor_indisponivel', mutacao && !incerto);
        return 'falha';
      }
      await db.query('select operacao.agenda_espelho_confirmar($1::jsonb,$2::text)', [
        JSON.stringify(recibo),
        agenda,
      ]);
      return 'confirmada';
    });
    if (estado === 'vazio') break;
    if (estado === 'falha') falhas++;
    else confirmadas++;
  }
  return { confirmadas, falhas };
}
