// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { createElement, type ComponentProps } from 'react';
import { expect, it, vi } from 'vitest';
import { TelaRegrasAtendimento } from './regras-atendimento.js';
import { FalhaApi } from './api.ts';

function montarRegrasAtendimento(
  raiz: HTMLElement,
  servico: ComponentProps<typeof TelaRegrasAtendimento>['servico'],
) {
  return render(createElement(TelaRegrasAtendimento, { servico }), { container: raiz }).unmount;
}

/* Primeira prova desta tela (25/11/2026, migração para React). FR-041: as regras são
 * leitura aberta a QUALQUER sessão autenticada — profissional, paciente e familiar veem a
 * mesma tela, sem caminho por perfil. O recorte do que é publicado é do banco, que só
 * devolve as chaves de exposição pública; a tela não escolhe nada e não tem formulário.
 *
 * Positivo: sessão autenticada lê o que o servidor publicou, na ordem de FR-041.
 * Negativo: recusa do servidor não expõe conteúdo nem inventa regra. */

function regra(chave: string, rotulo: string, valor: string) {
  return { chave, rotulo, valor, atualizado_em: '2026-11-18T12:00:00Z' };
}

it('positivo: sessão autenticada lê as regras publicadas, com "onde pedir ajuda" primeiro', async () => {
  const raiz = document.createElement('div');
  const consultar = vi
    .fn()
    .mockResolvedValue([
      regra('ffcm.regras.diario', 'Uso do diário fictício', 'Texto fictício do diário.'),
      regra('ffcm.regras.canais', 'Onde pedir ajuda fictício', 'Texto fictício dos canais.'),
    ]);
  const desmontar = montarRegrasAtendimento(raiz, { consultar });
  try {
    await vi.waitFor(() => expect(raiz.textContent).toContain('Texto fictício dos canais.'));
    const titulos = [...raiz.querySelectorAll('h2')].map((item) => item.textContent);
    expect(titulos).toEqual([
      'Como funciona e onde pedir ajuda',
      'Onde pedir ajuda fictício',
      'Uso do diário fictício',
    ]);
    // Somente leitura: a tela não oferece nenhum caminho de edição.
    expect(raiz.querySelector('form')).toBeNull();
    expect(raiz.querySelector('input')).toBeNull();
  } finally {
    desmontar();
  }
});

it('negativo: recusa do servidor não expõe regra nenhuma e oferece recuperação', async () => {
  const raiz = document.createElement('div');
  const consultar = vi.fn().mockRejectedValue(new FalhaApi('sem_permissao', 403));
  const desmontar = montarRegrasAtendimento(raiz, { consultar });
  try {
    await vi.waitFor(() =>
      expect(raiz.textContent).toContain('Não foi possível carregar as regras.'),
    );
    expect(raiz.querySelectorAll('h2')).toHaveLength(1);
    expect(raiz.querySelector('[aria-busy="true"]')).toBeNull();
    // Erro sem saída é beco: o recarregar continua alcançável.
    expect(
      [...raiz.querySelectorAll('button')].some((item) => item.textContent === 'Recarregar'),
    ).toBe(true);
  } finally {
    desmontar();
  }
});

/* Tarefa 7.3: as quatro chaves nascem com "Preencha aqui…" (migration de semente). Conferido em
 * produção em 01/12/2026: continuavam assim, e a família via a instrução como se fosse regra. */
const semente = regra(
  'ffcm.regras.canais',
  'Onde pedir ajuda',
  'Preencha aqui por onde pedir ajuda: telefone, e-mail e horário de atendimento.',
);

it('família não vê o texto de semente: aparece que a equipe ainda não publicou', async () => {
  const raiz = document.createElement('div');
  const consultar = vi
    .fn()
    .mockResolvedValue([semente, regra('ffcm.regras.diario', 'Uso do diário', 'Texto real.')]);
  const desmontar = montarRegrasAtendimento(raiz, { consultar });
  try {
    await vi.waitFor(() => expect(raiz.textContent).toContain('Texto real.'));
    expect(raiz.textContent).not.toContain('Preencha aqui');
    expect(raiz.textContent).toContain('A equipe ainda não publicou este texto.');
    expect(raiz.querySelector('a[href="#administracao/configuracao"]')).toBeNull();
  } finally {
    desmontar();
  }
});

it('quem administra vê o aviso com o caminho da Configuração, sem o texto de semente', async () => {
  const raiz = document.createElement('div');
  const consultar = vi.fn().mockResolvedValue([semente]);
  const desmontar = render(
    createElement(TelaRegrasAtendimento, { servico: { consultar }, podeEditar: true }),
    { container: raiz },
  ).unmount;
  try {
    await vi.waitFor(() =>
      expect(raiz.textContent).toContain('A equipe ainda não publicou este texto.'),
    );
    expect(raiz.textContent).not.toContain('Preencha aqui');
    expect(raiz.querySelector('a[href="#administracao/configuracao"]')?.textContent).toBe(
      'Administração → Configuração',
    );
  } finally {
    desmontar();
  }
});
