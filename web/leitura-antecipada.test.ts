import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ClienteFFCM } from './api.js';

/* Leitura antecipada (F1 do diagnóstico de carregamento de 01/12/2026): com o id que a aba
 * guardou, um GET sai junto com `/api/sessao`. O que se prova aqui é o lado do cliente: a
 * resposta só chega a quem pediu depois da confirmação, e só se a sessão confirmada for a do
 * pedido. A recusa do id sem cookie, no servidor, está em
 * `netlify/functions/_shared/sessao-presumida-sem-cookie.test.ts`. */

const id = '10000000-0000-4000-8000-000000000001';
const guardada = '20000000-0000-4000-8000-000000000001';
const outra = '30000000-0000-4000-8000-000000000001';
const sessao = (session_id: string) => ({
  session_id,
  usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
  capacidades: [],
});
const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
const barreira = { epoca: 1, reserva: null, resultado_pendente: null };

let itens: Map<string, string>;
beforeEach(() => {
  itens = new Map([
    ['modo-acesso', 'google'],
    ['fluxo-google', 'AAAAAAAAAAAAAAAAAAAAAA'],
    ['sessao-google', guardada],
  ]);
  vi.stubGlobal('sessionStorage', {
    getItem: (chave: string) => itens.get(chave) ?? null,
    setItem: (chave: string, valor: string) => itens.set(chave, valor),
    removeItem: (chave: string) => itens.delete(chave),
  });
  vi.stubGlobal('window', { location: { origin: 'https://app.example.test' } });
});
afterEach(() => vi.unstubAllGlobals());

/** `/api/sessao` fica pendente até o teste decidir; as demais rotas respondem na hora. */
function servidor() {
  let responder: (resposta: Response) => void = () => {};
  const sessaoPendente = new Promise<Response>((resolver) => {
    responder = resolver;
  });
  const enderecados: (string | null)[] = [];
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    if (url.pathname === '/api/sessao') return sessaoPendente;
    enderecados.push(new Headers(init.headers).get('x-sessao'));
    return envelope(barreira);
  });
  return { responder, enderecados };
}

it('sai com o id guardado e só entrega a resposta depois de confirmar a mesma sessão', async () => {
  const { responder, enderecados } = servidor();
  const cliente = new ClienteFFCM();
  const confirmando = cliente.consultarSessao();
  const antecipada = cliente.anteciparLeitura(() => cliente.consultarBarreira());
  expect(antecipada).not.toBeNull();
  let entregue = false;
  void antecipada?.then(() => {
    entregue = true;
  });
  await vi.waitFor(() => expect(enderecados).toEqual([guardada]));
  await new Promise((resolver) => setTimeout(resolver, 20));
  expect(entregue).toBe(false);
  responder(envelope(sessao(guardada)));
  await confirmando;
  await expect(antecipada).resolves.toEqual(barreira);
});

it('sessão confirmada com outro id recusa a antecipada, sem entregar o dado', async () => {
  const { responder } = servidor();
  const cliente = new ClienteFFCM();
  const confirmando = cliente.consultarSessao();
  const antecipada = cliente.anteciparLeitura(() => cliente.consultarBarreira());
  responder(envelope(sessao(outra)));
  await confirmando;
  await expect(antecipada).rejects.toMatchObject({ codigo: 'nao_autenticado', status: 401 });
  // A sessão nova passa a ser a guardada para a próxima abertura.
  expect(itens.get('sessao-google')).toBe(outra);
});

it('recusa de /api/sessao recusa a antecipada e apaga o id guardado', async () => {
  const { responder } = servidor();
  const cliente = new ClienteFFCM();
  const confirmando = cliente.consultarSessao();
  const antecipada = cliente.anteciparLeitura(() => cliente.consultarBarreira());
  responder(
    Response.json(
      { erro: { codigo: 'nao_autenticado', mensagem: 'Sessão inválida.' }, request_id: id },
      { status: 401 },
    ),
  );
  await expect(confirmando).rejects.toMatchObject({ status: 401 });
  await expect(antecipada).rejects.toMatchObject({ status: 401 });
  expect(itens.has('sessao-google')).toBe(false);
});

it('nada sai antes da sessão sem confirmação em curso ou sem id guardado', async () => {
  const { responder, enderecados } = servidor();
  const cliente = new ClienteFFCM();
  expect(cliente.anteciparLeitura(() => cliente.consultarBarreira())).toBeNull();
  itens.delete('sessao-google');
  const confirmando = cliente.consultarSessao();
  expect(cliente.anteciparLeitura(() => cliente.consultarBarreira())).toBeNull();
  responder(envelope(sessao(guardada)));
  await confirmando;
  expect(enderecados).toEqual([]);
  // Confirmada, o id do Google passa a ficar guardado na aba.
  expect(itens.get('sessao-google')).toBe(guardada);
});

it('id guardado fora do formato de sessão não é endereçado', () => {
  itens.set('sessao-google', 'qualquer-coisa');
  expect(new ClienteFFCM().sessaoPresumida()).toBeNull();
});
