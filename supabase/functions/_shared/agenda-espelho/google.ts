import { z } from 'zod';
import { resolverUrlIntegracao } from '../integracao-url.ts';

const idGoogle = z.string().min(1).max(300);
export const agendaGoogleSecundaria = idGoogle.refine(
  (valor) =>
    /^[a-z0-9_.+@-]+$/i.test(valor) && !['primary', '.', '..'].includes(valor.toLowerCase()),
);
const etagGoogle = z.string().regex(/^"[^"\r\n]{1,254}"$/);
const regraAcl = z.object({
  etag: etagGoogle.optional().catch(undefined),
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

export class GoogleRetiradaAclIndeterminada extends GoogleResultadoIndeterminado {}
export class GoogleAclDivergente extends Error {}
export class GooglePrazoAntesDoEnvio extends Error {
  constructor() {
    super('Prazo do despacho esgotado antes do envio.');
  }
}

type AntesDeEnviar = () => Promise<void>;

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
  const chamar = async (caminho: string, method: string, dados?: object, etag?: string) =>
    buscar(resolverUrlIntegracao(base + caminho), {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...(etag ? { 'If-Match': etag } : {}),
      },
      body: dados ? JSON.stringify(dados) : undefined,
      redirect: 'error',
      signal: AbortSignal.any([sinal, AbortSignal.timeout(3500)]),
    });

  const mutar = async (
    caminho: string,
    metodo: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    opcoes: { dados?: object; etag?: string; aoEnviar?: AntesDeEnviar } = {},
  ) => {
    if (sinal.aborted) throw new GooglePrazoAntesDoEnvio();
    await opcoes.aoEnviar?.();
    // O commit do diário pode terminar depois do prazo. Daqui até o fetch não há outro await.
    if (sinal.aborted) throw new GooglePrazoAntesDoEnvio();
    const resposta = await chamar(caminho, metodo, opcoes.dados, opcoes.etag).catch(() => {
      throw new GoogleResultadoIndeterminado();
    });
    if (resposta.status === 408 || resposta.status >= 500) throw new GoogleResultadoIndeterminado();
    return resposta;
  };

  const listar = async <T>(
    caminho: string,
    schema: z.ZodType<T>,
    opcoes: {
      filtros?: Record<string, string>;
      maxPorPagina?: number;
      metadados?: z.ZodRawShape;
    } = {},
  ) => {
    const { filtros, maxPorPagina = 100, metadados } = opcoes;
    const paginaGoogle = z.object({
      ...metadados,
      items: z.array(schema).max(maxPorPagina).default([]),
      nextPageToken: z.string().min(1).max(4096).optional(),
    });
    const itens: T[] = [];
    const consulta = new URLSearchParams({ ...filtros, maxResults: String(maxPorPagina) });
    for (let pagina = 0; pagina < 10; pagina++) {
      const resposta = await chamar(`${caminho}?${consulta}`, 'GET');
      confirmar(resposta);
      const dados = paginaGoogle.parse(await resposta.json());
      itens.push(...dados.items);
      if (!dados.nextPageToken) return itens;
      consulta.set('pageToken', dados.nextPageToken);
    }
    throw new Error('Lista Google Agenda incompleta.');
  };

  const calendario = (agenda: string) =>
    `/calendars/${encodeURIComponent(agendaGoogleSecundaria.parse(agenda))}`;
  const recurso = (agenda: string, colecao: 'events' | 'acl') => `${calendario(agenda)}/${colecao}`;
  const confirmarAusenciaDoEvento = async (agenda: string, dono: string, id: string) => {
    const resposta = await chamar(calendario(agenda), 'GET');
    confirmar(resposta);
    const dados = z
      .object({ id: agendaGoogleSecundaria, dataOwner: z.string() })
      .parse(await resposta.json());
    if (dados.id !== agenda || dados.dataOwner.toLowerCase() !== dono)
      throw new Error('Proprietário de dados Google Agenda não confirmado.');
    // A leitura que prova a ausência também precisa provar acesso em todas as páginas.
    // Não filtre por data ou marca do espelho: um evento ativo pode ter sido alterado.
    const eventos = await listar(
      recurso(agenda, 'events'),
      z.object({ id: idGoogle, status: z.string().optional() }),
      {
        maxPorPagina: 2500,
        filtros: {
          fields: 'kind,accessRole,nextPageToken,items(id,status)',
          showDeleted: 'true',
        },
        metadados: { kind: z.literal('calendar#events'), accessRole: z.literal('owner') },
      },
    );
    if (eventos.some((evento) => evento.id === id && evento.status !== 'cancelled'))
      throw new Error('Ausência do evento no Google Agenda não confirmada.');
  };

  const daConta = (regra: RegraAcl, email: string) =>
    regra.scope.type === 'user' && regra.scope.value?.toLowerCase() === email;
  const doProprietario = (regra: RegraAcl, dono: string) =>
    regra.role === 'owner' && daConta(regra, dono);
  const listarAcl = (caminho: string) => listar(caminho, regraAcl);

  const marcaAgenda = async (usuario: string, tentativa: string) =>
    `ffcmapp:agenda:${await digest(`${usuario}:${tentativa}`)}`;
  const buscarAgenda = async (marca: string, dono: string) => {
    const candidatas = await listar(
      '/users/me/calendarList',
      z.object({
        id: idGoogle,
        description: z.string().optional(),
        primary: z.boolean().optional(),
        dataOwner: z.string().optional(),
      }),
      { filtros: { minAccessRole: 'owner', showHidden: 'true' } },
    );
    const existentes = candidatas.filter((c) => !c.primary && c.description === marca);
    if (existentes.length > 1 || (existentes[0] && existentes[0].dataOwner?.toLowerCase() !== dono))
      throw new Error('Agenda institucional ambígua.');
    return existentes.length === 1 ? agendaGoogleSecundaria.parse(existentes[0]?.id) : null;
  };

  return {
    async buscarAgenda(usuario: string, tentativa: string, dono: string) {
      return buscarAgenda(await marcaAgenda(usuario, tentativa), dono);
    },
    async criarAgenda(usuario: string, tentativa: string, dono: string, aoEnviar?: AntesDeEnviar) {
      const marca = await marcaAgenda(usuario, tentativa);
      const existente = await buscarAgenda(marca, dono);
      if (existente) return existente;
      const resposta = await mutar('/calendars', 'POST', {
        dados: { summary: 'Agenda Francescato', description: marca, timeZone: 'America/Sao_Paulo' },
        aoEnviar,
      });
      confirmar(resposta);
      try {
        const criada = z
          .object({ id: agendaGoogleSecundaria, dataOwner: z.string() })
          .parse(await resposta.json());
        if (criada.dataOwner.toLowerCase() !== dono) throw new Error();
        return criada.id;
      } catch {
        throw new GoogleResultadoIndeterminado();
      }
    },
    async suspender(
      agenda: string,
      dono: string,
      alvo?: string,
      aoObservar?: AntesDeEnviar,
      antesDeRetirar?: AntesDeEnviar,
    ) {
      const caminho = recurso(agenda, 'acl');
      const regras = await listarAcl(caminho);
      const observada =
        alvo !== undefined && regras.some((r) => r.role === 'reader' && daConta(r, alvo));
      if (observada) await aoObservar?.();
      const retirar = regras.filter((r) => !doProprietario(r, dono));
      retirar.sort((a, b) => Number(daConta(b, alvo ?? '')) - Number(daConta(a, alvo ?? '')));
      let incerta = false;
      for (const regra of retirar) {
        if (!regra.etag) continue;
        // Antes do primeiro DELETE, fora do catch de respostas do Google.
        await antesDeRetirar?.();
        try {
          await mutar(`${caminho}/${encodeURIComponent(regra.id)}`, 'DELETE', { etag: regra.etag });
        } catch (erro) {
          // A falha de uma ACL não atrasa as outras retiradas.
          incerta ||= erro instanceof GoogleResultadoIndeterminado;
        }
      }
      // Uma ACL recriada poderia ter a mesma representação. Sem confirmação, não reutilizá-la.
      if (incerta) throw new GoogleRetiradaAclIndeterminada();
      const atuais = await listarAcl(caminho);
      if (
        !atuais.some((r) => doProprietario(r, dono)) ||
        atuais.some((r) => !doProprietario(r, dono))
      )
        throw new Error('Suspensão Google Agenda pendente.');
      return observada;
    },
    async compartilhar(
      agenda: string,
      proprietario: string,
      email: string,
      aoEnviar?: AntesDeEnviar,
    ) {
      const alvo = z.email().max(254).parse(email.toLowerCase());
      if (alvo === proprietario) throw new Error('Destinatário inválido.');
      const caminho = recurso(agenda, 'acl');
      const leitor = (r: RegraAcl) => r.role === 'reader' && daConta(r, alvo);
      const regraAceita = (r: RegraAcl) => leitor(r) || doProprietario(r, proprietario);
      const regras = await listarAcl(caminho);
      if (!regras.some((r) => doProprietario(r, proprietario)) || !regras.every(regraAceita))
        throw new GoogleAclDivergente();
      if (regras.some(leitor)) return;
      const criada = await mutar(`${caminho}?sendNotifications=true`, 'POST', {
        dados: { role: 'reader', scope: { type: 'user', value: alvo } },
        aoEnviar,
      });
      if (criada.status !== 409) confirmar(criada);
      try {
        const atuais = await listarAcl(caminho);
        if (
          atuais.filter(leitor).length !== 1 ||
          !atuais.some((r) => doProprietario(r, proprietario)) ||
          !atuais.every(regraAceita)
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
    async remover(agenda: string, id: string, dono: string) {
      const caminho = `${recurso(agenda, 'events')}/${encodeURIComponent(id)}`;
      const caminhoDeEscrita = `${caminho}?sendUpdates=none`;
      const versao = z.object({ etag: z.unknown(), status: z.string().optional() });
      const lerEvento = () => chamar(`${caminho}?fields=etag,status`, 'GET');
      const confirmarAusencia = () => confirmarAusenciaDoEvento(agenda, dono, id);
      const atual = await lerEvento();
      if (ausente(atual)) return confirmarAusencia();
      confirmar(atual);
      const antes = versao.parse(await atual.json());
      if (antes.status === 'cancelled') return confirmarAusencia();
      // O Google pode reter detalhes cancelados na lixeira do organizador. O PATCH e o
      // DELETE se vinculam a duas versões sucessivas, sem agir sobre uma restauração posterior.
      const limpa = await mutar(caminhoDeEscrita, 'PATCH', {
        etag: etagGoogle.parse(antes.etag),
        dados: { summary: 'Compromisso removido', description: '', location: '' },
      });
      if (ausente(limpa)) return confirmarAusencia();
      confirmar(limpa);
      const depois = versao.parse(await limpa.json());
      const retirada = await mutar(caminhoDeEscrita, 'DELETE', {
        etag: etagGoogle.parse(depois.etag),
      });
      if (ausente(retirada)) await confirmarAusencia();
      else confirmar(retirada);
    },
    async enviar(
      agenda: string,
      id: string,
      evento: EventoEspelho,
      tentativa?: string,
      aoEnviar?: AntesDeEnviar,
    ) {
      const caminho = recurso(agenda, 'events');
      const item = {
        ...evento,
        id,
        status: 'confirmed',
        visibility: 'default',
        extendedProperties: { private: { origem: 'ffcmapp-espelho', tentativa } },
        reminders: { useDefault: false },
      };
      const atualizar = () =>
        mutar(`${caminho}/${id}?sendUpdates=none`, 'PUT', { dados: item, aoEnviar });
      const alterada = await atualizar();
      if (!ausente(alterada)) {
        confirmar(alterada);
        return;
      }
      const criada = await mutar(`${caminho}?sendUpdates=none`, 'POST', { dados: item, aoEnviar });
      if (criada.status === 409) confirmar(await atualizar());
      else confirmar(criada);
    },
  };
}
