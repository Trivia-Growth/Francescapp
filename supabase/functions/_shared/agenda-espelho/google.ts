import { z } from 'zod';
import { resolverUrlIntegracao } from '../integracao-url.ts';

const idGoogle = z.string().min(1).max(300);
export const agendaGoogleSecundaria = idGoogle.refine(
  (valor) =>
    /^[a-z0-9_.+@-]+$/i.test(valor) && !['primary', '.', '..'].includes(valor.toLowerCase()),
);
const regraAcl = z.object({
  id: idGoogle,
  role: z.string(),
  scope: z.object({ type: z.string(), value: z.string().optional() }),
});
type RegraAcl = z.infer<typeof regraAcl>;

const base = 'https://www.googleapis.com/calendar/v3';
const ausente = (r: Response) => r.status === 404 || r.status === 410;
const confirmar = (r: Response) => {
  if (!r.ok) throw new Error('Google Agenda indisponível.');
};

async function digest(valor: string): Promise<string> {
  const dados = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(valor));
  return Array.from(new Uint8Array(dados), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** O Google aceita caracteres base32hex, inclusive todos os caracteres do hexadecimal. */
export const idEspelhoGoogle = (origem: 'compromisso' | 'turno', item: string) =>
  digest(`ffcmapp:agenda-espelho:v1:${origem}:${item}`);

export type EventoEspelho = Readonly<{
  summary: string;
  description: string;
  start: { dateTime: string };
  end: { dateTime: string };
}>;

export function criarGoogleEspelho(
  accessToken: string,
  sinal: AbortSignal,
  buscar: typeof fetch = fetch,
) {
  const chamar = async (caminho: string, method: string, dados?: object) =>
    buscar(resolverUrlIntegracao(base + caminho), {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: dados ? JSON.stringify(dados) : undefined,
      redirect: 'error',
      signal: AbortSignal.any([sinal, AbortSignal.timeout(3500)]),
    });

  const listar = async <T>(
    caminho: string,
    schema: z.ZodType<T>,
    filtros?: Record<string, string>,
  ) => {
    const itens: T[] = [];
    const consulta = new URLSearchParams({ maxResults: '100', ...filtros });
    for (let pagina = 0; pagina < 10; pagina++) {
      const resposta = await chamar(`${caminho}?${consulta}`, 'GET');
      confirmar(resposta);
      const dados = z
        .object({
          items: z.array(schema).max(100).default([]),
          nextPageToken: z.string().min(1).max(4096).optional(),
        })
        .parse(await resposta.json());
      itens.push(...dados.items);
      if (!dados.nextPageToken) return itens;
      consulta.set('pageToken', dados.nextPageToken);
    }
    throw new Error('Lista Google Agenda incompleta.');
  };

  const recurso = (agenda: string, colecao: 'events' | 'acl') =>
    `/calendars/${encodeURIComponent(agendaGoogleSecundaria.parse(agenda))}/${colecao}`;

  const reconciliarAcl = async (agenda: string, dono: string, alvo?: string) => {
    const caminho = recurso(agenda, 'acl');
    const regras = await listar(caminho, regraAcl);
    const regraDoDestinatario = (regra: RegraAcl) =>
      alvo !== undefined &&
      regra.scope.type === 'user' &&
      regra.scope.value?.toLowerCase() === alvo &&
      regra.role === 'reader';

    for (const regra of regras) {
      // O proprietário de dados do calendário não tem regra removível.
      if (regra.role === 'owner') {
        if (regra.scope.type === 'user' && regra.scope.value?.toLowerCase() === dono) continue;
        throw new Error('Proprietário inesperado no Google Agenda.');
      }
      if (!regraDoDestinatario(regra)) {
        const retirada = await chamar(`${caminho}/${encodeURIComponent(regra.id)}`, 'DELETE');
        if (!ausente(retirada)) confirmar(retirada);
      }
    }
    if (alvo !== undefined && !regras.some(regraDoDestinatario)) {
      const criada = await chamar(`${caminho}?sendNotifications=true`, 'POST', {
        role: 'reader',
        scope: { type: 'user', value: alvo },
      });
      // Se uma resposta anterior se perdeu, a consulta seguinte confirma a regra e o papel.
      if (criada.status !== 409) confirmar(criada);
    }
    const atuais = await listar(caminho, regraAcl);
    const naoDonos = atuais.filter(
      (r) => r.role !== 'owner' || r.scope.type !== 'user' || r.scope.value?.toLowerCase() !== dono,
    );
    if (
      alvo === undefined
        ? naoDonos.length !== 0
        : naoDonos.length !== 1 || !naoDonos.every(regraDoDestinatario)
    )
      throw new Error('Compartilhamento Google Agenda não confirmado.');
  };

  const dono = '';
  return {
    async criarAgenda(usuario: string) {
      // A descrição recupera uma criação bem-sucedida cuja resposta não chegou à Edge.
      const marca = `ffcmapp:agenda:${await digest(usuario)}`;
      const candidatas = await listar(
        '/users/me/calendarList',
        z.object({
          id: idGoogle,
          description: z.string().optional(),
          primary: z.boolean().optional(),
        }),
        { minAccessRole: 'owner', showHidden: 'true' },
      );
      const existentes = candidatas.filter((c) => !c.primary && c.description === marca);
      if (existentes.length > 1) throw new Error('Agenda institucional ambígua.');
      if (existentes.length === 1) return agendaGoogleSecundaria.parse(existentes[0]?.id);
      const resposta = await chamar('/calendars', 'POST', {
        summary: 'Agenda Francescato',
        description: marca,
        timeZone: 'America/Sao_Paulo',
      });
      confirmar(resposta);
      return z.object({ id: agendaGoogleSecundaria }).parse(await resposta.json()).id;
    },
    suspender(agenda: string, proprietario: string) {
      return reconciliarAcl(agenda, proprietario);
    },
    compartilhar(agenda: string, proprietario: string, email: string) {
      const alvo = z.email().max(254).parse(email.toLowerCase());
      if (alvo === proprietario) throw new Error('Destinatário inválido.');
      return reconciliarAcl(agenda, proprietario, alvo);
    },
    async remover(agenda: string, id: string) {
      const caminho = `${recurso(agenda, 'events')}/${encodeURIComponent(id)}`;
      // O Google pode reter o detalhe cancelado na lixeira do organizador.
      const limpo = await chamar(`${caminho}?sendUpdates=none`, 'PATCH', {
        summary: 'Compromisso removido',
        description: '',
        location: '',
      });
      if (!ausente(limpo)) confirmar(limpo);
      const resposta = await chamar(`${caminho}?sendUpdates=none`, 'DELETE');
      if (!ausente(resposta)) confirmar(resposta);
    },
    async enviar(agenda: string, id: string, evento: EventoEspelho) {
      const caminho = recurso(agenda, 'events');
      const item = {
        ...evento,
        id,
        status: 'confirmed',
        visibility: 'default',
        extendedProperties: { private: { origem: 'ffcmapp-espelho' } },
        reminders: { useDefault: false },
      };
      const atualizar = () => chamar(`${caminho}/${id}?sendUpdates=none`, 'PUT', item);
      const alterada = await atualizar();
      if (!ausente(alterada)) {
        confirmar(alterada);
        return;
      }
      const criada = await chamar(`${caminho}?sendUpdates=none`, 'POST', item);
      if (criada.status === 409) confirmar(await atualizar());
      else confirmar(criada);
    },
  };
}
