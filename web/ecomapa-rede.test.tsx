// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EcomapaRede, type PessoaEcomapa } from './ecomapa-rede.tsx';

/* Item 27: o desenho é imagem; a lista agrupada é o caminho de teclado e leitor de tela e
 * precisa abrir o mesmo detalhe. No modo família, a natureza do vínculo não pode aparecer
 * em lugar nenhum (decisão de 05/12/2026). */

const pessoas: PessoaEcomapa[] = [
  {
    id: 'a',
    nome: 'Maria Lima',
    grupo: 'familia',
    tipo: 'Familiar',
    natureza: 'tensao',
    detalhes: [{ rotulo: 'Contato', valor: '(11) 90000-0000' }],
  },
  { id: 'b', nome: 'Dra. Ana Prado', grupo: 'profissionais', tipo: 'Profissional', natureza: null },
  { id: 'c', nome: 'Escola Aurora', grupo: 'servicos', tipo: 'Escola', natureza: 'forte' },
];

afterEach(cleanup);

describe('ecomapa da rede de cuidado', () => {
  it('resume o desenho e agrupa a lista por família, profissionais e serviços', () => {
    render(<EcomapaRede centro="João Souza" pessoas={pessoas} mostrarNatureza />);
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain(
      'Família: 1, Profissionais: 1, Serviços: 1',
    );
    for (const grupo of ['Família', 'Profissionais', 'Serviços'])
      expect(screen.getByRole('heading', { name: new RegExp(`^${grupo}`) })).toBeTruthy();
    // Registro antigo sem natureza aparece como "não informado", não como ausência silenciosa.
    expect(
      screen.getByRole('button', { name: /Dra\. Ana Prado.*Vínculo não informado/ }),
    ).toBeTruthy();
  });

  it('a lista abre o detalhe com foco no título e o Escape devolve o foco ao item', () => {
    render(<EcomapaRede centro="João Souza" pessoas={pessoas} mostrarNatureza />);
    const item = screen.getByRole('button', { name: /Maria Lima/ });
    item.focus();
    fireEvent.click(item);
    const detalhe = screen.getByRole('region', { name: 'Maria Lima' });
    expect(within(detalhe).getByText('Vínculo com tensão')).toBeTruthy();
    expect(within(detalhe).getByText('(11) 90000-0000')).toBeTruthy();
    expect(item.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(detalhe, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Maria Lima' })).toBeNull();
    expect(document.activeElement).toBe(item);
  });

  it('no modo família não mostra natureza nem legenda de vínculo', () => {
    const { container } = render(
      <EcomapaRede
        centro="João Souza"
        pessoas={pessoas.map(({ natureza: _n, detalhes: _d, ...resto }) => resto)}
        mostrarNatureza={false}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Maria Lima/ }));
    expect(container.textContent).not.toMatch(/tensão|forte|fraco|Vínculo/);
    expect(container.querySelector('[data-natureza="tensao"]')).toBeNull();
  });
});
