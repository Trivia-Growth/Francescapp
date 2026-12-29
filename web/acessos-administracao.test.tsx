// @vitest-environment jsdom
// PREPARADO, NÃO EXECUTADO. Provas locais não demonstram provisionamento Auth real.
import { fireEvent } from '@testing-library/dom';
import { afterEach, expect, it, vi } from 'vitest';
import { createElement, type ComponentProps } from 'react';
import { render } from '@testing-library/react';
import { TelaAcessos } from './acessos-administracao.js';
import { criarServicoAcessosHttp } from './servico-acessos-http.js';
import { FalhaApi } from './api.js';
import { criarErroPublicoSemCampos } from '../packages/contracts/src/erros.js';
import type { Acesso, ListaAcessos } from '../packages/contracts/src/acessos.js';

function montarAcessosAdministracao(
  raiz: HTMLElement,
  servico: ComponentProps<typeof TelaAcessos>['servico'],
  opcoes: ComponentProps<typeof TelaAcessos>['opcoes'],
) {
  return render(createElement(TelaAcessos, { servico, opcoes }), { container: raiz }).unmount;
}

const usuario = '10000000-0000-4000-8000-000000000001';
const sessao = '20000000-0000-4000-8000-000000000001';
const operacao = '30000000-0000-4000-8000-000000000001';
const acesso: Acesso = {
  operacao_id: operacao,
  usuario_id: null,
  nome: 'Pessoa fictícia',
  email: 'pessoa@example.test',
  funcao: 'case_manager',
  metodo: 'interno',
  estado: 'aguardando_confirmacao_email',
  criado_em: '2026-11-18T12:00:00Z',
  criado_por_usuario_id: usuario,
};
let desmontar: (() => void) | undefined;
afterEach(() => {
  desmontar?.();
  desmontar = undefined;
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function preparar(
  falhaLista = false,
  itens: ListaAcessos['itens'] = [acesso],
  opcoes: Partial<ComponentProps<typeof TelaAcessos>['opcoes']> = {},
) {
  const identidadeAtual = () => ({ usuario_id: usuario, session_id: sessao });
  const servico = criarServicoAcessosHttp(identidadeAtual);
  const listar = vi.spyOn(servico, 'listar').mockResolvedValue({ itens, proximo_cursor: null });
  if (falhaLista) listar.mockRejectedValueOnce(new FalhaApi('servico_indisponivel', 503));
  const criar = vi.spyOn(servico, 'criar').mockRejectedValue(new FalhaApi('pendencia_externa'));
  const consultar = vi.spyOn(servico, 'consultarOperacao').mockResolvedValue(acesso);
  const raiz = document.createElement('div');
  desmontar = montarAcessosAdministracao(raiz, servico, {
    identidadeAtual,
    acessoPerdido: vi.fn(),
    ...opcoes,
  });
  return { raiz, criar, consultar, servico };
}
/* REESCRITO na migração para React (VIS-018 manda nomear).
 *
 * O auxiliar antigo procurava o controle DENTRO do `<label>`, porque a versão imperativa
 * aninhava um no outro. Isso é a forma do nó, não o comportamento: a camada de componente
 * põe rótulo e controle lado a lado, ligados por `for`/`id`, que é o que dá nome acessível
 * a um campo e o que um leitor de tela usa. O auxiliar passou a seguir essa ligação —
 * continua achando o campo "pelo rótulo", como a prova sempre quis, e agora sem depender
 * de quem é filho de quem. */
function campo(raiz: HTMLElement, nome: string) {
  const label = [...raiz.querySelectorAll('label')].find((item) =>
    item.textContent?.startsWith(nome),
  );
  const controle = label?.htmlFor
    ? raiz.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
        `#${label.htmlFor}`,
      )
    : null;
  if (!controle) throw new Error('Campo ausente');
  return controle;
}

/* REESCRITO pelo mesmo motivo. Escrever `.value` e despachar um `Event` cru imita por fora
 * a implementação de um campo não controlado; `fireEvent` produz o evento que o navegador
 * produz quando alguém digita ou escolhe, e vale para campo controlado ou não. */
function preencher(raiz: HTMLElement, nome: string, valor: string) {
  const controle = campo(raiz, nome);
  fireEvent.change(controle, { target: { value: valor } });
  return controle;
}

function enviarFormulario(raiz: HTMLElement) {
  const formulario = raiz.querySelector('form');
  if (!formulario) throw new Error('Formulário ausente');
  fireEvent.submit(formulario);
}

/** A região da tela, que é quem declara `aria-busy`. Antes era a própria raiz recebida de
 *  `main.ts`; agora a raiz é só o hospedeiro da ilha e quem fala é o conteúdo. */
function regiao(raiz: HTMLElement) {
  const alvo = raiz.querySelector('[data-tela="acessos"]');
  if (!alvo) throw new Error('Região da tela ausente');
  return alvo;
}

/** As linhas da listagem pelo nome acessível que a tela publica, não pela forma do nó. */
const linhas = (raiz: HTMLElement) => [
  ...raiz.querySelectorAll('ul[aria-label="Acessos criados por esta administração"] > li'),
];
function botao(raiz: HTMLElement, texto: string) {
  const item = [...raiz.querySelectorAll('button')].find((b) => b.textContent === texto);
  if (!item) throw new Error('Ação ausente');
  return item;
}
it('limpa senha antes da chamada e cerca resposta perdida sem repetir escrita, inclusive após remontar', async () => {
  const p = preparar();
  await vi.waitFor(() => expect(p.raiz.textContent).toContain('Acessos consultados'));
  for (const [nome, valor] of [
    ['Nome', 'Pessoa fictícia'],
    ['E-mail', 'nova@example.test'],
    ['Função', 'case_manager'],
    ['Como', 'interno'],
    ['Por que esta pessoa precisa de acesso?', 'Teste fictício'],
  ])
    preencher(p.raiz, nome, valor);
  const senha = preencher(p.raiz, 'Senha', 'senha-ficticia-sem-valor');
  p.criar.mockImplementation(async () => {
    expect(senha.value).toBe('');
    throw new FalhaApi('pendencia_externa');
  });
  enviarFormulario(p.raiz);
  await vi.waitFor(() => expect(p.raiz.textContent).toContain('Cadastro sem confirmação'));
  expect(p.criar).toHaveBeenCalledOnce();
  expect(p.raiz.querySelector('fieldset')?.disabled).toBe(true);
  expect(JSON.stringify({ ...sessionStorage })).not.toContain('senha-ficticia-sem-valor');
  enviarFormulario(p.raiz);
  expect(p.criar).toHaveBeenCalledOnce();
  const id = p.criar.mock.calls[0]?.[0].operacao_id;
  if (!id) throw new Error('Operação ausente');
  desmontar?.();
  const seguinte = preparar();
  seguinte.consultar.mockResolvedValue({ ...acesso, operacao_id: id });
  await vi.waitFor(() => expect(seguinte.raiz.textContent).toContain('cadastro pendente'));
  await vi.waitFor(() => expect(regiao(seguinte.raiz).getAttribute('aria-busy')).toBe('false'));
  expect(campo(seguinte.raiz, 'Senha').value).toBe('');
  botao(seguinte.raiz, 'Conferir cadastro pendente').click();
  await vi.waitFor(() =>
    expect(seguinte.raiz.textContent).toContain('Nenhuma senha foi reenviada'),
  );
  expect(seguinte.raiz.textContent).toContain('Para dar acesso a um caso, abra a ficha.');
  expect(seguinte.criar).not.toHaveBeenCalled();
  expect(seguinte.consultar).toHaveBeenCalledWith(id);
});
// Orca 27: a conta interna do Financeiro sai pelo mesmo formulário, com o escopo dela dito na
// tela. Sem a dica, a Administradora leria que o acesso "depende de concessão na Ficha", um
// passo que o perfil Financeiro não tem (o banco recusa vínculo de caso a ele).
it('cria conta interna do Financeiro com o escopo próprio, sem mandar conceder caso', async () => {
  const p = preparar();
  await vi.waitFor(() => expect(p.raiz.textContent).toContain('Acessos consultados'));
  preencher(p.raiz, 'Como', 'google_workspace');
  preencher(p.raiz, 'Função', 'financeiro');
  // Google não é caminho desta conta: a escolha anterior é desfeita e a opção fica indisponível.
  expect(campo(p.raiz, 'Como').value).toBe('');
  expect(
    campo(p.raiz, 'Como').querySelector<HTMLOptionElement>('option[value="google_workspace"]')
      ?.disabled,
  ).toBe(true);
  const dica = 'Acesso só ao financeiro de todos os casos, sem acesso à ficha do caso';
  expect(p.raiz.textContent).toContain(dica);
  for (const [nome, valor] of [
    ['Nome', 'Financeiro fictício'],
    ['E-mail', 'financeiro@example.test'],
    ['Como', 'interno'],
    ['Por que esta pessoa precisa de acesso?', 'Teste fictício'],
  ])
    preencher(p.raiz, nome, valor);
  const escrever = vi.fn(async (_texto: string) => {});
  const anterior = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: escrever },
  });
  try {
    fireEvent.click(botao(p.raiz, 'Gerar senha temporária'));
    const temporaria = campo(p.raiz, 'Senha').value;
    expect(temporaria).toHaveLength(24);
    expect(temporaria).toMatch(/[A-Z]/);
    expect(temporaria).toMatch(/[a-z]/);
    expect(temporaria).toMatch(/[0-9]/);
    expect(temporaria).toMatch(/[-_]/);
    fireEvent.click(botao(p.raiz, 'Copiar senha temporária'));
    expect(escrever).toHaveBeenCalledWith(temporaria);
    p.criar.mockImplementation(async (entrada) => ({
      ...acesso,
      operacao_id: entrada.operacao_id,
      funcao: 'financeiro',
      email: 'financeiro@example.test',
    }));
    enviarFormulario(p.raiz);
    // Sucesso limpa o formulário: a dica do campo some e o escopo fica na mensagem de resultado.
    await vi.waitFor(() => expect(campo(p.raiz, 'Função').value).toBe(''));
    expect(p.criar).toHaveBeenCalledOnce();
    expect(p.criar.mock.calls[0]?.[0]).toMatchObject({ funcao: 'financeiro', metodo: 'interno' });
    expect(regiao(p.raiz).textContent).toContain(dica);
    expect(regiao(p.raiz).textContent).not.toContain('Para dar acesso a um caso, abra a ficha.');
    expect(campo(p.raiz, 'Senha').value).toBe('');
    expect(p.raiz.textContent).toContain('Aguardando troca de senha');
    fireEvent.click(botao(p.raiz, 'Copiar instruções de acesso'));
    const mensagem = escrever.mock.calls[1]?.[0];
    expect(mensagem).toContain(window.location.origin);
    expect(mensagem).toContain('financeiro@example.test');
    expect(mensagem).toContain('senha temporária entregue em separado');
    expect(mensagem).not.toContain(temporaria);
    expect(mensagem).not.toContain('código');
    expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain(temporaria);
  } finally {
    if (anterior) Object.defineProperty(navigator, 'clipboard', anterior);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});
it('Google não envia senha e função não ganha valor padrão', async () => {
  const p = preparar();
  await vi.waitFor(() => expect(p.raiz.textContent).toContain('Acessos consultados'));
  expect(campo(p.raiz, 'Função').value).toBe('');
  preencher(p.raiz, 'Como', 'interno');
  preencher(p.raiz, 'Senha', 'senha-ficticia-sem-valor');
  preencher(p.raiz, 'Como', 'google_workspace');
  expect(campo(p.raiz, 'Senha').value).toBe('');
  expect(campo(p.raiz, 'Senha').disabled).toBe(true);
});
it('paginação consulta próximo cursor sem perder acessos anteriores', async () => {
  const p = preparar();
  await vi.waitFor(() => expect(p.raiz.textContent).toContain('Acessos consultados'));
  vi.mocked(p.servico.listar).mockResolvedValueOnce({ itens: [acesso], proximo_cursor: operacao });
  botao(p.raiz, 'Atualizar acessos').click();
  await vi.waitFor(() => expect(botao(p.raiz, 'Carregar mais acessos').hidden).toBe(false));
  vi.mocked(p.servico.listar).mockResolvedValueOnce({
    itens: [{ ...acesso, operacao_id: usuario, nome: 'Outra pessoa fictícia' }],
    proximo_cursor: null,
  });
  botao(p.raiz, 'Carregar mais acessos').click();
  await vi.waitFor(() => expect(p.raiz.textContent).toContain('Outra pessoa fictícia'));
  expect(p.raiz.textContent).toContain('Pessoa fictícia');
  expect(p.servico.listar).toHaveBeenLastCalledWith(operacao, { incluirCasosVigentes: true });
});
it('rejeição definitiva libera novo cadastro, mas GET nulo após incerteza não libera', async () => {
  const p = preparar();
  await vi.waitFor(() => expect(p.raiz.textContent).toContain('Acessos consultados'));
  for (const [nome, valor] of [
    ['Nome', 'Pessoa fictícia'],
    ['E-mail', 'nova@example.test'],
    ['Função', 'familia'],
    ['Como', 'google_workspace'],
    ['Por que esta pessoa precisa de acesso?', 'Teste fictício'],
  ])
    preencher(p.raiz, nome, valor);
  p.criar.mockRejectedValueOnce(new FalhaApi('conflito', 409));
  enviarFormulario(p.raiz);
  await vi.waitFor(() => expect(p.raiz.textContent).toContain('Cadastro recusado'));
  expect(p.raiz.querySelector('fieldset')?.disabled).toBe(false);
  enviarFormulario(p.raiz);
  await vi.waitFor(() => expect(p.raiz.textContent).toContain('Cadastro sem confirmação'));
  p.consultar.mockResolvedValueOnce(null);
  botao(p.raiz, 'Conferir cadastro pendente').click();
  await vi.waitFor(() => expect(p.raiz.textContent).toContain('Resultado ainda não confirmado'));
  expect(p.raiz.querySelector('fieldset')?.disabled).toBe(true);
});
it('falha ao ler recuperação mantém criação fechada mesmo após listar', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('storage indisponível');
  });
  const p = preparar();
  await vi.waitFor(() => expect(p.raiz.textContent).toContain('Recuperação local indisponível'));
  expect(p.raiz.querySelector('fieldset')?.disabled).toBe(true);
});

it('lista indisponível não aceita cadastro nem conserva skeleton e só libera após consulta autorizada', async () => {
  const p = preparar(true);
  expect(p.raiz.querySelector('fieldset')?.disabled).toBe(true);
  await vi.waitFor(() => expect(p.raiz.textContent).toContain('Não foi possível consultar'));
  expect(p.raiz.querySelector('fieldset')?.disabled).toBe(true);
  // REESCRITO: contar filhos do primeiro `<ul>` era contar nós. A listagem tem nome
  // acessível, e é por ele que a prova a encontra agora.
  expect(linhas(p.raiz)).toHaveLength(0);
  enviarFormulario(p.raiz);
  expect(p.criar).not.toHaveBeenCalled();
  botao(p.raiz, 'Atualizar acessos').click();
  await vi.waitFor(() => expect(p.raiz.querySelector('fieldset')?.disabled).toBe(false));
});

// R-07: só um resultado terminal comprovado libera uma NOVA operação manual.
it.each(['reservado', 'falha_confirmada'] as const)(
  'recuperação %s não repete senha ou cadastro e respeita estado terminal',
  async (estado) => {
    const chave = `acesso-operacao:${usuario}:${sessao}`;
    sessionStorage.setItem(chave, operacao);
    const p = preparar();
    p.consultar.mockResolvedValueOnce({ ...acesso, estado });
    await vi.waitFor(() => expect(p.raiz.textContent).toContain('cadastro pendente'));
    await vi.waitFor(() => expect(regiao(p.raiz).getAttribute('aria-busy')).toBe('false'));
    expect(p.raiz.querySelector('fieldset')?.disabled).toBe(true);
    botao(p.raiz, 'Conferir cadastro pendente').click();
    await vi.waitFor(() =>
      expect(p.raiz.textContent).toContain(
        estado === 'falha_confirmada'
          ? 'Criação recusada; nenhuma conta criada'
          : 'Resultado ainda não confirmado',
      ),
    );
    expect(p.raiz.querySelector('fieldset')?.disabled).toBe(estado === 'reservado');
    expect(sessionStorage.getItem(chave)).toBe(estado === 'reservado' ? operacao : null);
    expect(campo(p.raiz, 'Senha').value).toBe('');
    expect(p.criar).not.toHaveBeenCalled();
    if (estado === 'falha_confirmada')
      expect(p.raiz.textContent).toContain('Confira a política da senha');
  },
);

it('recusa confirmada pela linha também encerra a pendência correspondente, sem novo POST', async () => {
  const chave = `acesso-operacao:${usuario}:${sessao}`;
  sessionStorage.setItem(chave, operacao);
  const p = preparar();
  p.consultar.mockResolvedValueOnce({ ...acesso, estado: 'falha_confirmada' });
  await vi.waitFor(() => expect(p.raiz.textContent).toContain('cadastro pendente'));
  await vi.waitFor(() => expect(regiao(p.raiz).getAttribute('aria-busy')).toBe('false'));
  botao(p.raiz, 'Conferir situação').click();
  await vi.waitFor(() =>
    expect(p.raiz.textContent).toContain('Criação recusada; nenhuma conta criada'),
  );
  expect(p.raiz.querySelector('fieldset')?.disabled).toBe(false);
  expect(sessionStorage.getItem(chave)).toBeNull();
  expect(p.criar).not.toHaveBeenCalled();
});
it('estado terminal de outra operação não descarta a pendência em recuperação', async () => {
  const chave = `acesso-operacao:${usuario}:${sessao}`;
  sessionStorage.setItem(chave, operacao);
  const p = preparar();
  p.consultar.mockResolvedValueOnce({
    ...acesso,
    operacao_id: usuario,
    estado: 'falha_confirmada',
  });
  await vi.waitFor(() => expect(p.raiz.textContent).toContain('cadastro pendente'));
  await vi.waitFor(() => expect(regiao(p.raiz).getAttribute('aria-busy')).toBe('false'));
  botao(p.raiz, 'Conferir cadastro pendente').click();
  await vi.waitFor(() => expect(p.raiz.textContent).toContain('Cadastro sem confirmação'));
  expect(p.raiz.querySelector('fieldset')?.disabled).toBe(true);
  expect(sessionStorage.getItem(chave)).toBe(operacao);
  expect(p.criar).not.toHaveBeenCalled();
});

// R-08: atravessa UI + serviço real; mocks de serviço ocultavam o terceiro
// argumento de FalhaApi e transformavam incerteza de rede em perda de sessão.
it.each([
  'transporte interrompido',
  'aceito 202',
  'pendência 503',
  'código/status contraditórios',
] as const)('mantém conferência na mesma sessão após %s', async (caso) => {
  sessionStorage.setItem('modo-acesso', 'interno');
  sessionStorage.setItem('fluxo-interno', 'a'.repeat(22));
  let op: string | undefined;
  let postagens = 0;
  let consultas = 0;
  vi.stubGlobal('fetch', async (url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'POST') {
      postagens += 1;
      op = JSON.parse(String(init.body)).operacao_id;
      if (caso === 'transporte interrompido')
        throw new DOMException('Timeout fictício', 'AbortError');
      if (caso === 'aceito 202') return new Response(null, { status: 202 });
      return Response.json(
        criarErroPublicoSemCampos(
          caso === 'pendência 503' ? 'pendencia_externa' : 'entrada_invalida',
          usuario,
        ),
        { status: caso === 'pendência 503' ? 503 : 500 },
      );
    }
    if (String(url).includes('/operacoes/')) {
      consultas += 1;
      return Response.json({
        dados: { ...acesso, operacao_id: op, estado: 'reservado' },
        request_id: usuario,
      });
    }
    return Response.json({ dados: { itens: [acesso], proximo_cursor: null }, request_id: usuario });
  });
  const identidadeAtual = () => ({ usuario_id: usuario, session_id: sessao });
  const acessoPerdido = vi.fn();
  const raiz = document.createElement('div');
  desmontar = montarAcessosAdministracao(raiz, criarServicoAcessosHttp(identidadeAtual), {
    identidadeAtual,
    acessoPerdido,
  });
  await vi.waitFor(() => expect(raiz.textContent).toContain('Acessos consultados'));
  for (const [nome, valor] of [
    ['Nome', 'Pessoa fictícia'],
    ['E-mail', 'nova@example.test'],
    ['Função', 'familia'],
    ['Como', 'interno'],
    ['Por que esta pessoa precisa de acesso?', 'Teste fictício'],
  ])
    preencher(raiz, nome, valor);
  preencher(raiz, 'Senha', 'senha-ficticia-sem-valor');
  enviarFormulario(raiz);
  await vi.waitFor(() => expect(raiz.textContent).toContain('Cadastro sem confirmação'));
  expect(acessoPerdido).not.toHaveBeenCalled();
  expect(raiz.querySelector('fieldset')?.disabled).toBe(true);
  expect(campo(raiz, 'Senha').value).toBe('');
  expect(postagens).toBe(1);
  botao(raiz, 'Conferir cadastro pendente').click();
  await vi.waitFor(() => expect(raiz.textContent).toContain('Resultado ainda não confirmado'));
  expect(consultas).toBe(1);
  expect(postagens).toBe(1);
  expect(acessoPerdido).not.toHaveBeenCalled();
});

// ── Orca 27: revogar e reativar ─────────────────────────────────────────────────────────────
const ativo: Acesso = {
  ...acesso,
  usuario_id: '40000000-0000-4000-8000-000000000001',
  estado: 'ativo',
};
function prepararMudanca() {
  const p = preparar(false, [ativo]);
  const mudar = vi.spyOn(p.servico, 'mudarSituacao');
  return { ...p, mudar };
}
const acaoDialogo = (marca: string) => {
  const alvo = document.body.querySelector<HTMLButtonElement>(`[data-acao="${marca}"]`);
  if (!alvo) throw new Error('Ação do diálogo ausente');
  return alvo;
};
it('revogar exige motivo, envia só ação e motivo e mostra quem, quando e motivo na linha', async () => {
  const p = prepararMudanca();
  p.mudar.mockResolvedValueOnce({
    ...ativo,
    estado: 'revogado',
    sessoes_encerradas: 2,
    revogacao: {
      em: '2026-12-05T13:00:00Z',
      por_usuario_id: usuario,
      motivo: 'Desligamento fictício',
    },
  });
  await vi.waitFor(() => expect(regiao(p.raiz).getAttribute('aria-busy')).toBe('false'));
  const gerenciar = botao(p.raiz, 'Revogar acesso').closest('details');
  expect(gerenciar?.open).toBe(false);
  const resumo = gerenciar?.querySelector('summary');
  expect(resumo?.textContent).toContain('Gerenciar acesso de Pessoa fictícia');
  resumo?.click();
  expect(gerenciar?.open).toBe(true);
  expect(p.mudar).not.toHaveBeenCalled();
  botao(p.raiz, 'Revogar acesso').click();
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain('Revogar o acesso de Pessoa fictícia?'),
  );
  expect(document.body.textContent).toContain('sessões abertas desta pessoa serão encerradas');
  acaoDialogo('revogar-conta').click();
  await vi.waitFor(() => expect(document.body.textContent).toContain('Informe o motivo.'));
  expect(p.mudar).not.toHaveBeenCalled();
  const motivo = document.body.querySelector<HTMLTextAreaElement>('#acesso-motivo-mudanca');
  if (!motivo) throw new Error('Motivo ausente');
  fireEvent.change(motivo, { target: { value: '  Desligamento fictício ' } });
  acaoDialogo('revogar-conta').click();
  await vi.waitFor(() =>
    expect(p.raiz.textContent).toContain('As sessões abertas foram encerradas'),
  );
  expect(p.mudar).toHaveBeenCalledExactlyOnceWith(ativo.operacao_id, {
    acao: 'revogar',
    motivo: 'Desligamento fictício',
  });
  expect(linhas(p.raiz)[0]?.textContent).toContain('Acesso revogado');
  expect(linhas(p.raiz)[0]?.textContent).toContain('Motivo: Desligamento fictício');
  expect(botao(p.raiz, 'Reativar acesso')).toBeTruthy();
  expect(
    [...p.raiz.querySelectorAll('button')].some((b) => b.textContent === 'Revogar acesso'),
  ).toBe(false);
});
it('revogação recusada (última Administradora) não muda a linha e explica', async () => {
  const p = prepararMudanca();
  p.mudar.mockRejectedValueOnce(new FalhaApi('conflito', 409));
  await vi.waitFor(() => expect(regiao(p.raiz).getAttribute('aria-busy')).toBe('false'));
  botao(p.raiz, 'Revogar acesso').click();
  const motivo = await vi.waitFor(() => {
    const alvo = document.body.querySelector<HTMLTextAreaElement>('#acesso-motivo-mudanca');
    if (!alvo) throw new Error('Motivo ausente');
    return alvo;
  });
  fireEvent.change(motivo, { target: { value: 'Fictício' } });
  acaoDialogo('revogar-conta').click();
  await vi.waitFor(() => expect(p.raiz.textContent).toContain('última Administradora'));
  expect(linhas(p.raiz)[0]?.textContent).toContain('Acesso ativo');
});
it('a própria conta avisa que a sessão será encerrada', async () => {
  const p = preparar(false, [{ ...ativo, usuario_id: usuario, funcao: 'administrador' }]);
  await vi.waitFor(() => expect(regiao(p.raiz).getAttribute('aria-busy')).toBe('false'));
  await vi.waitFor(() => expect(p.raiz.textContent).toContain('Acesso ativo'));
  botao(p.raiz, 'Revogar acesso').click();
  await vi.waitFor(() => expect(document.body.textContent).toContain('Esta é a sua conta'));
});

it('distingue vínculos confirmados de total ausente e filtra sem consultar fichas', async () => {
  const abrirCasos = vi.fn();
  const p = preparar(
    false,
    [
      { ...ativo, nome: 'Célia Teste', funcao: 'profissional', casos_vigentes: 0 },
      { ...ativo, nome: 'Lia Teste', operacao_id: usuario, usuario_id: usuario, funcao: 'familia' },
      {
        ...ativo,
        nome: 'Rita Teste',
        casos_vigentes: 3,
        operacao_id: sessao,
        usuario_id: sessao,
        funcao: 'profissional',
      },
    ],
    {
      abrirCasos,
    },
  );
  await vi.waitFor(() => expect(linhas(p.raiz)).toHaveLength(3));
  const [celia, lia, rita] = linhas(p.raiz);
  expect(celia?.textContent).toContain('Vincular caso');
  expect(lia?.textContent).toContain('Ver na ficha');
  expect(lia?.textContent).not.toContain('Vincular caso');
  expect(rita?.textContent).toContain('Casos3');
  expect(p.servico.listar).toHaveBeenCalledWith(undefined, { incluirCasosVigentes: true });
  preencher(p.raiz, 'Buscar pessoa', 'CELIA');
  expect(linhas(p.raiz)).toHaveLength(1);
  botao(p.raiz, 'Vincular caso').click();
  expect(abrirCasos).toHaveBeenCalledWith({
    usuarioId: ativo.usuario_id,
    nome: 'Célia Teste',
    email: ativo.email,
  });
  preencher(p.raiz, 'Filtrar por função', 'familia');
  expect(linhas(p.raiz)).toHaveLength(0);
  botao(p.raiz, 'Limpar filtros').click();
  preencher(p.raiz, 'Filtrar por situação', 'sem_caso');
  expect(linhas(p.raiz)).toHaveLength(1);
  expect(linhas(p.raiz)[0]?.textContent).toContain('Célia Teste');
  expect(p.servico.listar).toHaveBeenCalledOnce();
});
