import { expect, it, vi } from 'vitest';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import { atenderEquipeCasoCom } from './equipe-caso.ts';

// J4b: a rota só confere a sessão do pedido, chama a RPC e decifra os nomes; quem autoriza
// (CM responsável ou Administradora) e audita a recusa é o banco
// (supabase/tests/equipe_caso_local.sql). Aqui: as recusas da borda, que o cofre só abre
// depois de a RPC aceitar e que nenhum envelope cifrado sai na resposta.
const sessao = '20000000-0000-4000-8000-000000000006';
const usuario = '10000000-0000-4000-8000-000000000002';
const caso = '40000000-0000-4000-8000-000000000031';
const comNome = '10000000-0000-4000-8000-000000000008';
const comEmail = '10000000-0000-4000-8000-000000000009';
const operacao = '30000000-0000-4000-8000-000000000008';
const concessao = '30000000-0000-4000-8000-000000000009';
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture',
  chavesDeCifra: { fixture: new Uint8Array(32).fill(7) },
  chaveHmac: new Uint8Array(32).fill(9),
});

function montar(
  responder: (args: { p_request_id: string }) => unknown,
  sessaoDoPedido: string = sessao,
) {
  const catalogo = vi.fn();
  const rpc = vi.fn((nome: string, args: { p_request_id: string }) => {
    if (nome === 'consultar_sessao_pedido_nativa')
      return Promise.resolve({
        data: {
          session_id: sessaoDoPedido,
          usuario: { id: usuario, perfil: 'profissional', ativo: true, versao: 1 },
          capacidades: [],
        },
        error: null,
      });
    catalogo(args);
    return { abortSignal: async () => ({ data: responder(args), error: null, status: 200 }) };
  });
  const carregarCofre = vi.fn(async () => ({ cifra }) as never);
  const contexto = {
    cookiesAlterados: false,
    cliente: {
      auth: { getUser: async () => ({ data: { user: { id: usuario } }, error: null }) },
      schema: () => ({ rpc }),
    },
  };
  return {
    catalogo,
    carregarCofre,
    atender: (caminho: string, comSessao = true) =>
      atenderEquipeCasoCom(
        new Request(`http://localhost${caminho}`, {
          headers: comSessao ? { 'x-sessao': sessao } : {},
        }),
        contexto as never,
        carregarCofre,
      ),
  };
}

it('decifra os nomes do catálogo sem devolver envelope nem identificar quem não decifra', async () => {
  const nome = await cifra.cifrar('Bia Fictícia', {
    tabela: 'identidade.acesso_gerenciado',
    registro_id: operacao,
    campo: 'nome',
    formato: 1,
  });
  const email = await cifra.cifrar('caio.ficticio@example.test', {
    tabela: 'identidade.concessao_equipe',
    registro_id: concessao,
    campo: 'email',
    formato: 1,
  });
  const { atender, catalogo } = montar(({ p_request_id }) => ({
    ok: true,
    request_id: p_request_id,
    dados: {
      profissionais: [
        {
          id: comNome,
          nome: { id: operacao, campo: 'nome', conteudo: nome },
          elegivel: true,
          gestor: false,
        },
        {
          id: comEmail,
          nome: { id: concessao, campo: 'email', conteudo: email },
          elegivel: false,
          gestor: false,
        },
        // Envelope de outro registro não decifra: nome nulo, nunca o envelope.
        {
          id: usuario,
          nome: { id: concessao, campo: 'nome', conteudo: nome },
          elegivel: true,
          gestor: true,
        },
      ],
    },
  }));
  const resposta = await atender(`/api/pacientes/${caso}/equipe-catalogo`);
  expect(resposta.status).toBe(200);
  const corpo = await resposta.json();
  expect(corpo.dados.profissionais).toEqual([
    { id: comNome, nome: 'Bia Fictícia', elegivel: true, gestor: false },
    { id: comEmail, nome: 'Caio Ficticio', elegivel: false, gestor: false },
    { id: usuario, nome: null, elegivel: true, gestor: true },
  ]);
  expect(JSON.stringify(corpo)).not.toContain('ciphertext');
  expect(catalogo).toHaveBeenCalledWith(expect.objectContaining({ p_paciente_id: caso }));
});

it('repassa a recusa do banco sem abrir o cofre', async () => {
  const { atender, carregarCofre } = montar(({ p_request_id }) => ({
    ok: false,
    request_id: p_request_id,
    erro: { codigo: 'sem_permissao' },
  }));
  const resposta = await atender(`/api/pacientes/${caso}/equipe-catalogo`);
  expect(resposta.status).toBe(403);
  expect(carregarCofre).not.toHaveBeenCalled();
});

it('recusa na borda pedido sem sessão, de outra sessão ou com consulta extra, sem ler o catálogo', async () => {
  const aceita = () => ({ ok: true, request_id: '', dados: { profissionais: [] } });
  const semSessao = montar(aceita);
  expect((await semSessao.atender(`/api/pacientes/${caso}/equipe-catalogo`, false)).status).toBe(
    401,
  );
  const outraSessao = montar(aceita, '20000000-0000-4000-8000-000000000007');
  expect((await outraSessao.atender(`/api/pacientes/${caso}/equipe-catalogo`)).status).toBe(401);
  const consulta = montar(aceita);
  expect((await consulta.atender(`/api/pacientes/${caso}/equipe-catalogo?cursor=x`)).status).toBe(
    422,
  );
  const invalido = montar(aceita);
  expect((await invalido.atender('/api/pacientes/nao-uuid/equipe-catalogo')).status).toBe(422);
  for (const caso of [semSessao, outraSessao, consulta, invalido])
    expect(caso.catalogo).not.toHaveBeenCalled();
});
