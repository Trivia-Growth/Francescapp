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

export class GoogleResultadoIndeterminado extends Error {
  constructor() {
    super('Google Agenda não confirmou a mutação.');
  }
}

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

  const mutar = async (
    caminho: string,
    metodo: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    dados?: object,
  ) => {
    const resposta = await chamar(caminho, metodo, dados).catch(() => {
      throw new GoogleResultadoIndeterminado();
    });
    if (resposta.status === 408 || resposta.status >= 500) throw new GoogleResultadoIndeterminado();
    return resposta;
  };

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

  const daConta = (regra: RegraAcl, email: string) =>
    regra.scope.type === 'user' && regra.scope.value?.toLowerCase() === email;
  const listarAcl = (caminho: string) => listar(caminho, regraAcl);
  const limparAcl = async (
    caminho: string,
    dono: string,
    regras: RegraAcl[],
    manter?: string,
    preferir?: string,
  ) => {
    const proprietario = (r: RegraAcl) => r.role === 'owner' && daConta(r, dono);
    const leitor = (r: RegraAcl) =>
      manter !== undefined && r.role === 'reader' && daConta(r, manter);
    const retirar = regras.filter((r) => !proprietario(r) && !leitor(r));
    // A conta do profissional vem primeiro. Uma regra extra com falha não impede as outras retiradas.
    retirar.sort((a, b) => Number(daConta(b, preferir ?? '')) - Number(daConta(a, preferir ?? '')));
    let incerta = false;
    for (const regra of retirar) {
      try {
        const resposta = await mutar(`${caminho}/${encodeURIComponent(regra.id)}`, 'DELETE');
        if (!ausente(resposta)) confirmar(resposta);
      } catch (erro) {
        // A lista final decide se ainda há acesso. Não interromper a retirada de outras regras.
        incerta ||= erro instanceof GoogleResultadoIndeterminado;
      }
    }
    const atuais = await listarAcl(caminho).catch(() => {
      if (incerta) throw new GoogleResultadoIndeterminado();
      throw new Error('Suspensão Google Agenda pendente.');
    });
    if (!atuais.some(proprietario) || atuais.some((r) => !proprietario(r) && !leitor(r))) {
      if (incerta) throw new GoogleResultadoIndeterminado();
      throw new Error('Suspensão Google Agenda pendente.');
    }
    return atuais;
  };

  const buscarAgenda = async (marca: string) => {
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
    return existentes.length === 1 ? agendaGoogleSecundaria.parse(existentes[0]?.id) : null;
  };

  const marcaAgenda = async (usuario: string) => `ffcmapp:agenda:${await digest(usuario)}`;

  return {
    async buscarAgenda(usuario: string) {
      return buscarAgenda(await marcaAgenda(usuario));
    },
    async criarAgenda(usuario: string) {
      const marca = await marcaAgenda(usuario);
      const existente = await buscarAgenda(marca);
      if (existente) return existente;
      const resposta = await mutar('/calendars', 'POST', {
        summary: 'Agenda Francescato',
        description: marca,
        timeZone: 'America/Sao_Paulo',
      });
      confirmar(resposta);
      try {
        return z.object({ id: agendaGoogleSecundaria }).parse(await resposta.json()).id;
      } catch {
        throw new GoogleResultadoIndeterminado();
      }
    },
    async suspender(agenda: string, dono: string, alvo?: string, aoObservar?: () => Promise<void>) {
      const caminho = recurso(agenda, 'acl');
      const regras = await listarAcl(caminho);
      const observada =
        alvo !== undefined && regras.some((r) => r.role === 'reader' && daConta(r, alvo));
      try {
        if (observada) await aoObservar?.();
      } finally {
        await limparAcl(caminho, dono, regras, undefined, alvo);
      }
      return observada;
    },
    async compartilhar(agenda: string, proprietario: string, email: string) {
      const alvo = z.email().max(254).parse(email.toLowerCase());
      if (alvo === proprietario) throw new Error('Destinatário inválido.');
      const caminho = recurso(agenda, 'acl');
      const leitor = (r: RegraAcl) => r.role === 'reader' && daConta(r, alvo);
      const regras = await limparAcl(caminho, proprietario, await listarAcl(caminho), alvo);
      if (regras.some(leitor)) return;
      const criada = await mutar(`${caminho}?sendNotifications=true`, 'POST', {
        role: 'reader',
        scope: { type: 'user', value: alvo },
      });
      if (criada.status !== 409) confirmar(criada);
      try {
        const atuais = await listarAcl(caminho);
        if (
          atuais.filter(leitor).length !== 1 ||
          !atuais.some((r) => r.role === 'owner' && daConta(r, proprietario)) ||
          atuais.some((r) => !leitor(r) && !(r.role === 'owner' && daConta(r, proprietario)))
        )
          throw new Error();
      } catch {
        throw new GoogleResultadoIndeterminado();
      }
    },
    async eventoObservado(agenda: string, id: string, tentativa: string) {
      const resposta = await chamar(
        `${recurso(agenda, 'events')}/${encodeURIComponent(id)}`,
        'GET',
      );
      if (ausente(resposta)) return false;
      confirmar(resposta);
      const evento = z
        .object({
          extendedProperties: z
            .object({
              private: z.object({ tentativa: z.string().optional() }).optional(),
            })
            .optional(),
        })
        .parse(await resposta.json());
      return evento.extendedProperties?.private?.tentativa === tentativa;
    },
    async remover(agenda: string, id: string) {
      const caminho = `${recurso(agenda, 'events')}/${encodeURIComponent(id)}`;
      // O Google pode reter o detalhe cancelado na lixeira do organizador.
      const limpo = await mutar(`${caminho}?sendUpdates=none`, 'PATCH', {
        summary: 'Compromisso removido',
        description: '',
        location: '',
      });
      if (!ausente(limpo)) confirmar(limpo);
      const resposta = await mutar(`${caminho}?sendUpdates=none`, 'DELETE');
      if (!ausente(resposta)) confirmar(resposta);
    },
    async enviar(agenda: string, id: string, evento: EventoEspelho, tentativa?: string) {
      const caminho = recurso(agenda, 'events');
      const item = {
        ...evento,
        id,
        status: 'confirmed',
        visibility: 'default',
        extendedProperties: { private: { origem: 'ffcmapp-espelho', tentativa } },
        reminders: { useDefault: false },
      };
      const atualizar = () => mutar(`${caminho}/${id}?sendUpdates=none`, 'PUT', item);
      const alterada = await atualizar();
      if (!ausente(alterada)) {
        confirmar(alterada);
        return;
      }
      const criada = await mutar(`${caminho}?sendUpdates=none`, 'POST', item);
      if (criada.status === 409) confirmar(await atualizar());
      else confirmar(criada);
    },
  };
}
