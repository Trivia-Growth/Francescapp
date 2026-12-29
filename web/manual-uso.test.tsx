// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { PERFIS_MANUAL } from './manual-uso-catalogo.js';
import { CAPITULOS_MANUAL, ROTEIROS_INICIAIS } from './manual-uso-conteudo.js';
import { TelaRegrasAtendimento } from './regras-atendimento.js';
import { definirTourDisponivel, eventoReabrirTour } from './tour-estado.js';

afterEach(() => {
  cleanup();
  definirTourDisponivel(null);
});

it('encontra uma tarefa sem acentos, lê e segue vínculos internos sem perder os filtros', async () => {
  const pessoa = userEvent.setup();
  const consultar = vi.fn(async () => []);
  const tela = render(<TelaRegrasAtendimento servico={{ consultar }} />);
  await pessoa.click(tela.getByText('Manual de uso', { exact: true }));
  const busca = await tela.findByRole('searchbox', { name: 'Buscar tarefa' });
  expect(busca.placeholder).toBe('Ex.: registrar evolução');
  const categoria = tela.getByRole('combobox', { name: 'Categoria' });
  const perfil = tela.getByRole('combobox', { name: 'Quem usa' });
  await pessoa.selectOptions(
    categoria,
    tela.getByRole<HTMLOptionElement>('option', { name: 'Administrar acessos e configuração' }),
  );
  await pessoa.selectOptions(
    perfil,
    tela.getByRole<HTMLOptionElement>('option', { name: 'Administração' }),
  );
  await pessoa.type(busca, 'CONFIGURACAO DO SISTEMA');
  const resultado = tela.getByRole('button', { name: 'Ajustar a Configuração do sistema' });
  expect(resultado.textContent).toBe('Ajustar a Configuração do sistema');
  expect(resultado.getAttribute('aria-describedby')).toBe(
    'manual-resumo-configuracao manual-publico-configuracao',
  );
  resultado.focus();
  await pessoa.keyboard('{Enter}');

  const titulo = tela.getByRole('heading', { name: 'Ajustar a Configuração do sistema' });
  expect(document.activeElement).toBe(titulo);
  for (const nome of [
    'Quando usar',
    'Caminho no app',
    'Passo a passo',
    'Configuração',
    'Como conferir',
    'Dúvidas',
  ]) {
    expect(tela.getByRole('heading', { name: nome })).toBeTruthy();
  }
  await pessoa.click(tela.getByRole('button', { name: 'Preencher Anamnese, Saúde e Rotina' }));
  expect(document.activeElement).toBe(
    tela.getByRole('heading', { name: 'Preencher Anamnese, Saúde e Rotina' }),
  );
  await pessoa.click(tela.getByRole('button', { name: 'Voltar ao índice' }));
  const buscaAoVoltar = tela.getByRole<HTMLInputElement>('searchbox', { name: 'Buscar tarefa' });
  expect(buscaAoVoltar.value).toBe('CONFIGURACAO DO SISTEMA');
  expect(document.activeElement).toBe(buscaAoVoltar);
  expect(tela.getByRole<HTMLSelectElement>('combobox', { name: 'Quem usa' }).value).toBe(
    'administracao',
  );
  expect(consultar).toHaveBeenCalledTimes(1);
});

it.each([
  ['Navegar pelas áreas', 'Navegar, buscar e consultar avisos'],
  ['Conferir acesso por perfil', 'Entender o que cada perfil consegue fazer'],
  ['Ver roteiro de tarefas', 'Atribuir e acompanhar tarefas'],
  ['Ver roteiro do Diário da equipe', 'Registrar evolução e publicar no Diário'],
  ['Ver roteiro do relato familiar', 'Enviar relato familiar'],
])('abre pelo início do guia: %s', async (acao, artigo) => {
  const pessoa = userEvent.setup();
  const tela = render(
    <TelaRegrasAtendimento
      servico={{
        consultar: async () => [
          {
            chave: 'ffcm.acolhimento.faixa.titulo',
            rotulo: '[TESTE] Apresentação institucional',
            valor: '[TESTE] Acolhimento publicado',
            versao: 1,
            atualizado_em: '2026-12-28T12:00:00Z',
          },
        ],
      }}
    />,
  );

  await tela.findByRole('heading', { name: '[TESTE] Acolhimento publicado' });
  expect(tela.getAllByRole('heading', { level: 2 })).toEqual([
    tela.getByRole('heading', { name: 'Como funciona e onde pedir ajuda' }),
  ]);
  expect(tela.getByText(/reúne o acompanhamento de cada pessoa entre atendimentos/)).toBeTruthy();
  expect(tela.queryByRole('searchbox')).toBeNull();

  await pessoa.click(tela.getByRole('button', { name: acao }));
  expect(document.activeElement).toBe(tela.getByRole('heading', { name: artigo }));

  await pessoa.click(tela.getByRole('button', { name: 'Voltar ao índice' }));
  expect(document.activeElement).toBe(tela.getByRole('searchbox', { name: 'Buscar tarefa' }));
});

it('filtra a ajuda da Família, dá saída para busca vazia e preserva regras, instalação e tour', async () => {
  definirTourDisponivel('familia');
  const pessoa = userEvent.setup();
  const consultar = vi.fn(async () => [
    {
      chave: 'ffcm.regras.canais',
      rotulo: 'Onde pedir ajuda',
      valor: 'Use o canal fictício de suporte.',
      versao: 1,
      atualizado_em: '2026-12-12T12:00:00Z',
    },
  ]);
  const tela = render(<TelaRegrasAtendimento servico={{ consultar }} />);
  await pessoa.click(tela.getByText('Manual de uso', { exact: true }));
  await pessoa.selectOptions(
    await tela.findByRole('combobox', { name: 'Quem usa' }),
    tela.getByRole<HTMLOptionElement>('option', { name: 'Família' }),
  );
  expect(tela.getByRole('button', { name: 'Navegar no portal da família' })).toBeTruthy();
  expect(
    tela.queryByRole('button', { name: 'Cadastrar novo caso e conferir as etapas' }),
  ).toBeNull();
  const vincular = tela.getByRole('button', { name: 'Vincular ou revisar o acesso da família' });
  vincular.focus();
  await pessoa.keyboard('{Enter}');
  expect(document.activeElement).toBe(
    tela.getByRole('heading', { name: 'Vincular ou revisar o acesso da família' }),
  );
  expect(tela.getByText(/Antes de enviar o cadastro, use Copiar senha temporária/i)).toBeTruthy();
  expect(tela.getByText(/Confirme a nova senha e escolhe Trocar senha e entrar/)).toBeTruthy();
  expect(tela.getByText(/depois da troca de senha.*Dar acesso ao caso/i)).toBeTruthy();
  await pessoa.tab();
  expect(document.activeElement).toBe(tela.getByRole('button', { name: 'Voltar ao índice' }));
  await pessoa.keyboard('{Enter}');
  const busca = tela.getByRole<HTMLInputElement>('searchbox', { name: 'Buscar tarefa' });
  expect(document.activeElement).toBe(busca);
  await pessoa.type(busca, 'nenhum verbete corresponde ao texto');
  expect(tela.getByText(/Nenhuma tarefa encontrada/)).toBeTruthy();
  await pessoa.click(tela.getByRole('button', { name: 'Limpar filtros' }));
  expect(busca.value).toBe('');
  expect(document.activeElement).toBe(busca);
  expect(tela.getByText('Use o canal fictício de suporte.')).toBeTruthy();
  expect(tela.getByRole('link', { name: 'Instalar o app' }).getAttribute('href')).toBe(
    '#regras/instalar',
  );
  const reabrir = vi.fn();
  window.addEventListener(eventoReabrirTour, reabrir, { once: true });
  await pessoa.click(tela.getByRole('button', { name: 'Rever o tour' }));
  expect(reabrir).toHaveBeenCalledTimes(1);
  expect(consultar).toHaveBeenCalledTimes(1);
});

it('busca pelo objetivo e mantém o destino da conta ao consultar outro perfil', async () => {
  definirTourDisponivel('familia');
  const pessoa = userEvent.setup();
  const tela = render(<TelaRegrasAtendimento servico={{ consultar: async () => [] }} />);
  await pessoa.click(tela.getByRole('button', { name: 'Buscar no manual' }));
  const busca = tela.getByRole('searchbox', { name: 'Buscar tarefa' });
  expect(document.activeElement).toBe(busca);
  await pessoa.type(busca, 'pedir retorno');
  await pessoa.click(tela.getByRole('button', { name: 'Enviar relato familiar' }));
  expect(tela.getByRole('link', { name: 'Abrir meu portal' }).getAttribute('href')).toBe('#home');
  expect(tela.getByText(/use Enviar mensagem/)).toBeTruthy();

  await pessoa.click(tela.getByRole('button', { name: 'Ver roteiro de cobranças' }));
  expect(tela.queryByRole('link', { name: 'Abrir o Financeiro' })).toBeNull();
  await pessoa.click(tela.getByRole('button', { name: 'Voltar ao índice' }));
  expect(tela.getByRole<HTMLInputElement>('searchbox').value).toBe('pedir retorno');
});

it('mantém IDs estáveis e vínculos dentro do catálogo de tarefas', () => {
  const tarefas = CAPITULOS_MANUAL.flatMap(({ tarefas }) => tarefas);
  const ids = new Set(tarefas.map(({ id }) => id));
  expect(ids.size).toBe(tarefas.length);
  for (const roteiro of ROTEIROS_INICIAIS) expect(ids.has(roteiro.tarefa)).toBe(true);
  for (const tarefa of tarefas) {
    expect(tarefa.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    expect(tarefa.passos.length).toBeGreaterThan(0);
    expect(tarefa.perfis.length).toBeGreaterThan(0);
    for (const id of tarefa.relacionados ?? []) {
      expect(id).not.toBe(tarefa.id);
      expect(ids.has(id), id).toBe(true);
    }
  }
});

it('oferece Markdown UTF-8 navegável com o catálogo inteiro e sem dados do atendimento', async () => {
  const consultar = vi.fn(async () => [
    {
      chave: 'ffcm.regras.canais',
      rotulo: '[TESTE] Canal',
      valor: '[TESTE] Texto do ambiente com pessoa-ficticia@example.test',
      versao: 1,
      atualizado_em: '2026-12-28T12:00:00Z',
    },
  ]);
  const tela = render(<TelaRegrasAtendimento servico={{ consultar }} />);
  await tela.findByText('[TESTE] Texto do ambiente com pessoa-ficticia@example.test');

  const link = tela.getByRole<HTMLAnchorElement>('link', { name: 'Baixar guia para IA (.md)' });
  expect(link.download).toBe('francescapp-guia-para-ia.md');
  const prefixo = 'data:text/markdown;charset=utf-8,';
  expect(link.href.startsWith(prefixo)).toBe(true);
  const markdown = decodeURIComponent(link.href.slice(prefixo.length));
  const [indice, conteudo] = markdown.split('<a id="roteiros"></a>');

  expect(indice).toContain('## Índice');
  expect(indice).toContain('Edição 2');
  expect(indice).toContain('não consulta dados');
  expect(indice).toContain('Todas as famílias vinculadas');
  expect(conteudo).toContain('Histórico de alterações');
  expect(indice).toContain('Trocar senha e entrar');
  expect(indice).toContain('Reenviar anotações pendentes');
  expect(conteudo).toContain('Anotações antigas continuam privadas');
  expect(conteudo).toContain('Conta › Anotações da apresentação');
  expect(conteudo).toContain('envia automaticamente à Administração');
  expect(conteudo).toContain('Copiar instruções de acesso');
  expect(conteudo).toContain('Atualizar tarefa');
  expect(conteudo).toContain('Registrar evolução');
  expect(conteudo).toContain('Medida ou unidade');
  expect(conteudo).toContain('Diário da equipe');
  expect(conteudo).toContain('Aguardando troca de senha');
  expect(conteudo).toContain('A sessão abre automaticamente');
  expect(conteudo).not.toMatch(
    /Enviar código de confirmação|Verificar código|confirmar o cadastro por código/i,
  );
  expect(conteudo).toContain('Pedir acesso para outra pessoa');
  expect(conteudo).toContain('Baixar proposta para revisão');
  expect(conteudo).not.toMatch(
    /Mais › (Configuração do caso|Saúde e contexto|Trabalho e plantão)|Administração › (Sistema|Governança) ›/,
  );
  for (const [, alvo] of markdown.matchAll(/\]\(#([a-z0-9-]+)\)/g)) {
    expect(markdown).toContain(`<a id="${alvo}"></a>`);
  }
  expect(indice).toContain('PT-BR');
  expect(indice).toContain('Não invente recursos');
  expect(indice).toContain('Não peça dados sensíveis');

  const ids = [...conteudo.matchAll(/<a id="tarefa-([^"]+)"><\/a>/g)].map(([, id]) => id);
  const tarefas = CAPITULOS_MANUAL.flatMap(({ tarefas }) => tarefas);
  expect(ids).toEqual(tarefas.map(({ id }) => id));
  expect(ids).toHaveLength(44);
  expect(new Set(ids).size).toBe(ids.length);

  for (const capitulo of CAPITULOS_MANUAL) {
    expect(indice).toContain(`[${capitulo.titulo}](#area-${capitulo.id})`);
    expect(conteudo).toContain(`<a id="area-${capitulo.id}"></a>`);
    for (const tarefa of capitulo.tarefas) {
      expect(indice).toContain(`[${tarefa.titulo}](#tarefa-${tarefa.id})`);
      const inicio = conteudo.indexOf(`<a id="tarefa-${tarefa.id}"></a>`);
      const proximo = conteudo.indexOf('<a id=', inicio + 1);
      const artigo = conteudo.slice(inicio, proximo === -1 ? undefined : proximo);
      for (const trecho of [
        tarefa.resumo,
        tarefa.quando,
        tarefa.caminho,
        tarefa.perfis.map((perfil) => PERFIS_MANUAL[perfil]).join(', '),
        ...tarefa.passos,
        ...tarefa.conferir,
        ...(tarefa.configurar ?? []),
        ...(tarefa.duvidas ?? []).flatMap(({ pergunta, resposta }) => [pergunta, resposta]),
        ...(tarefa.relacionados ?? []).map((id) => `](#tarefa-${id})`),
      ]) {
        expect(artigo).toContain(trecho);
      }
    }
  }

  for (const roteiro of ROTEIROS_INICIAIS) {
    expect(conteudo).toContain(`### ${roteiro.titulo}`);
    for (const passo of roteiro.passos) expect(conteudo).toContain(passo);
  }

  expect(markdown).not.toContain('[TESTE] Texto do ambiente');
  expect(markdown).not.toMatch(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i);
  expect(markdown).not.toMatch(/https?:\/\/|Bearer\s+\S+|eyJ[\w-]+\.[\w-]+\.[\w-]+/i);
  expect(consultar).toHaveBeenCalledTimes(1);
});
