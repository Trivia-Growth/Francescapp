import { describe, expect, it } from 'vitest';
import { grupoDaPessoa, projetarRedeFamilia, validarRedeCuidado } from '../src/rede-cuidado.ts';

/* Item 27 (ecomapa). Os campos novos ficam DENTRO do JSON cifrado, sem migration; o risco é
 * (1) quebrar registro antigo e (2) a projeção da família vazar natureza, contato ou
 * observação, ou incluir quem não foi publicado. */

const antiga = {
  id: 'a',
  nome: 'Maria Lima',
  vinculos: ['familiar', 'responsavel_legal'],
  contato: '(11) 90000-0000',
  observacao: 'Prefere ligação à tarde.',
};

describe('rede de cuidado com campos do ecomapa', () => {
  it('aceita registro antigo sem os campos novos e o devolve igual', () => {
    expect(validarRedeCuidado([antiga])).toEqual([antiga]);
  });

  it('aceita serviço sem vínculo, mas recusa pessoa sem vínculo e sem serviço', () => {
    const escola = {
      id: 'e',
      nome: 'Escola Aurora',
      vinculos: [],
      contato: null,
      observacao: null,
    };
    expect(validarRedeCuidado([{ ...escola, servico: 'escola' }])[0]).toMatchObject({
      servico: 'escola',
    });
    expect(() => validarRedeCuidado([escola])).toThrow();
  });

  it('recusa natureza, serviço ou publicação fora do catálogo', () => {
    expect(() => validarRedeCuidado([{ ...antiga, natureza: 'otima' }])).toThrow();
    expect(() => validarRedeCuidado([{ ...antiga, servico: 'igreja' }])).toThrow();
    expect(() => validarRedeCuidado([{ ...antiga, publicar_familia: 'sim' }])).toThrow();
  });

  it('agrupa por serviço, depois profissional ou cuidador, depois família; o paciente fica no centro', () => {
    expect(grupoDaPessoa({ vinculos: ['profissional'], servico: 'clinica' })).toBe('servicos');
    expect(grupoDaPessoa({ vinculos: ['familiar', 'cuidador'] })).toBe('profissionais');
    expect(grupoDaPessoa({ vinculos: ['contato_emergencia'] })).toBe('familia');
    expect(grupoDaPessoa({ vinculos: ['paciente'] })).toBeNull();
  });

  it('a família recebe só o publicado, com nome, grupo e serviço — nunca natureza, contato ou observação', () => {
    const pessoas = validarRedeCuidado([
      { ...antiga, natureza: 'tensao', publicar_familia: true },
      { ...antiga, id: 'b', nome: 'Primo não publicado', natureza: 'forte' },
      { ...antiga, id: 'c', nome: 'Antigo sem campo' },
      {
        id: 'd',
        nome: 'Clínica Sol',
        vinculos: [],
        contato: 'recepcao@example.test',
        observacao: 'Fono às terças.',
        servico: 'clinica',
        natureza: 'fraco',
        publicar_familia: true,
      },
      {
        id: 'p',
        nome: 'Paciente',
        vinculos: ['paciente'],
        contato: null,
        observacao: null,
        publicar_familia: true,
      },
    ]);
    const projecao = projetarRedeFamilia(pessoas);
    expect(projecao).toEqual({
      pessoas: [
        { id: 'a', nome: 'Maria Lima', grupo: 'familia', servico: null },
        { id: 'd', nome: 'Clínica Sol', grupo: 'servicos', servico: 'clinica' },
      ],
    });
    const texto = JSON.stringify(projecao);
    for (const proibido of [
      'tensao',
      'fraco',
      'natureza',
      '90000',
      'tarde',
      'recepcao',
      'terças',
      'vinculos',
    ])
      expect(texto).not.toContain(proibido);
  });
});
