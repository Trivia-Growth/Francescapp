import { lerRoteiroAnamnese } from '../packages/contracts/src/roteiro-anamnese.js';
import { describe, expect, it } from 'vitest';
import type { DocumentoCaso } from '../packages/contracts/src/documento-caso.js';
import {
  PASSOS_CADASTRO,
  atribuicaoInicialDoRepasse,
  progressoCadastro,
  roteiroConfiguradoDoGuia,
  secaoDoPassoCadastro,
} from './cadastro-guiado.js';
import { hashFicha, lerRotaFicha, secaoConhecidaDaFicha } from './ficha-paciente.js';

const caso = '90000000-0000-4000-8000-000000000001';
const termo: DocumentoCaso = {
  categoria: 'Termo',
  audiencia: 'equipe',
  estado: 'disponivel',
  documento_id: '90000000-0000-4000-8000-000000000002',
  registro_id: '90000000-0000-4000-8000-000000000003',
  versao: 1,
  drive_file_id: 'ficcao',
  nome_visivel: 'termo-ficticio.pdf',
};

describe('progresso do cadastro guiado', () => {
  it('retoma no primeiro passo obrigatório sem confirmação e não conta termo compartilhado ou indisponível', () => {
    const dados = {
      identificacao: true,
      rede: [
        {
          id: 'ficticio',
          nome: 'Lara Fictícia',
          vinculos: ['paciente', 'responsavel_legal'] as const,
          contato: null,
          observacao: null,
        },
      ],
    };
    expect(progressoCadastro(dados).passos.consentimentos).toBe('indisponivel');
    const pulado = progressoCadastro({
      ...dados,
      documentos: [
        { ...termo, audiencia: 'equipe_e_familia' },
        { ...termo, estado: 'indisponivel' },
      ],
    });
    expect(pulado).toMatchObject({
      concluidos: 2,
      retomar: 'consentimentos',
      passos: { consentimentos: 'pendente' },
    });
    const enviado = progressoCadastro({ ...dados, documentos: [termo] });
    expect(enviado).toMatchObject({
      concluidos: 3,
      retomar: 'historia',
      passos: { consentimentos: 'concluido' },
    });
  });

  it('reconhece respostas desconhecidas e não aplicáveis e deixa Saúde facultativa', () => {
    const roteiro = [
      { secao: 'História clínica', campo: 'Medicação' },
      { secao: 'Funcionalidade', campo: 'Apoio' },
      { secao: 'Síntese e prioridades', campo: 'Próximos passos' },
    ];
    const evidencia = {
      identificacao: true,
      rede: [
        {
          id: 'responsavel-ficticio',
          nome: 'Marta Fictícia',
          vinculos: ['responsavel_legal'] as const,
          contato: null,
          observacao: null,
        },
      ],
      documentos: [termo],
      roteiro,
      saude: null,
      contexto: [
        { id: 'r', categoria: 'rotina' as const, descricao: 'Escola pela manhã', objetivos: [] },
        { id: 'f', categoria: 'pontos_fortes' as const, descricao: 'Gosta de ler', objetivos: [] },
      ],
    };
    const secoes = roteiro.map(({ secao, campo }) => ({
      id: secao,
      camposEsperados: [campo],
      respostas: [
        {
          campo,
          estado:
            secao === 'Funcionalidade' ? ('nao_se_aplica' as const) : ('desconhecido' as const),
          fonte: 'Pessoa fictícia',
          data: '2026-12-07',
        },
      ],
    }));
    expect(progressoCadastro({ ...evidencia, anamnese: { versao: 1, secoes } })).toMatchObject({
      concluidos: 7,
      total: 7,
      retomar: undefined,
      passos: { saude: 'pendente' },
    });
    expect(
      progressoCadastro({
        ...evidencia,
        roteiro: [...roteiro, { secao: 'Funcionalidade', campo: 'Sono' }],
        anamnese: { versao: 1, secoes },
      }).retomar,
    ).toBe('funcionalidade');
  });
});

it('abre apenas os passos conhecidos pelo endereço canônico da ficha', () => {
  for (const passo of PASSOS_CADASTRO) {
    const secao = secaoDoPassoCadastro(passo.id);
    const hash = `#paciente/${caso}/cadastro-guiado/${passo.id}`;
    expect(hashFicha(caso, secao)).toBe(hash);
    expect(lerRotaFicha(hash)).toEqual({ id: caso, secao });
    expect(secaoConhecidaDaFicha(secao)).toBe(true);
  }
  expect(lerRotaFicha(`#paciente/${caso}/cadastro-guiado/${caso}`)).toBeNull();
  expect(lerRotaFicha(`#paciente/${caso}/guia-saude`)).toBeNull();
});

it('pede os mínimos da Síntese em catálogos antigos e não conta identificação sem confirmação', () => {
  const roteiro = roteiroConfiguradoDoGuia(lerRoteiroAnamnese(['Motivo e expectativa :: Demanda']));
  const parcial = {
    id: 'Síntese e prioridades',
    camposEsperados: ['Potencialidades'],
    respostas: [
      {
        campo: 'Potencialidades',
        estado: 'desconhecido' as const,
        fonte: 'Relato fictício',
        data: '2026-12-07',
      },
    ],
  };
  expect(progressoCadastro({ anamnese: { versao: 1, secoes: [parcial] }, roteiro })).toMatchObject({
    total: 6,
    concluidos: 0,
    passos: { identificacao: 'indisponivel', sintese: 'pendente' },
  });
});

it('exige campos vigentes e avulsos, preservando pendência etária da versão anterior fora da contagem', () => {
  const roteiro = lerRoteiroAnamnese(['adolescente | Funcionalidade :: Escola'], 'adolescente');
  const estado = (avulso: boolean) =>
    progressoCadastro({
      roteiro,
      anamnese: {
        versao: 2,
        secoes: [
          {
            id: 'Funcionalidade',
            camposEsperados: ['Trabalho', 'Escola', 'Outra pergunta'],
            respostas: [
              {
                campo: 'Trabalho',
                estado: 'pendente',
                sugestao_etaria: true,
                pergunta: { versao: 1, tipo: 'unica', opcoes: ['Em casa', 'Fora'] },
              },
              { campo: 'Escola', estado: 'desconhecido', fonte: 'Equipe', data: '2026-01-01' },
              avulso
                ? {
                    campo: 'Outra pergunta',
                    estado: 'desconhecido',
                    fonte: 'Equipe',
                    data: '2026-01-01',
                  }
                : { campo: 'Outra pergunta', estado: 'pendente' },
            ],
          },
        ],
      },
    }).passos.funcionalidade;
  expect(estado(false)).toBe('pendente');
  expect(estado(true)).toBe('concluido');
});

it('exige o mínimo Quem encaminhou sem marca de esperado e conclui o passo quando respondido', () => {
  const roteiro = roteiroConfiguradoDoGuia(
    lerRoteiroAnamnese(
      ['Identificação e contexto :: Demanda', 'adolescente | Funcionalidade :: Escola'],
      'adolescente',
    ),
  );
  const informante = { estado: 'desconhecido', fonte: 'Equipe', data: '2026-01-01' } as const;
  const estado = (pendente: boolean) =>
    progressoCadastro({
      roteiro,
      anamnese: {
        versao: 1,
        secoes: [
          {
            id: 'Identificação e contexto',
            camposEsperados: ['Demanda'],
            respostas: [
              { campo: 'Demanda', ...informante },
              {
                campo: 'Quem encaminhou',
                sugestao_etaria: true,
                ...(pendente ? { estado: 'pendente' as const } : informante),
              },
              { campo: 'Avulso opcional', estado: 'pendente' },
            ],
          },
        ],
      },
    }).passos.historia;
  expect(estado(true)).toBe('pendente');
  expect(estado(false)).toBe('concluido');
});

it('omite atribuição sem prova do repasse inicial vigente à própria conta', () => {
  const inicial = {
    tarefa_id: caso,
    responsavel_usuario_id: 'cm',
    versao: 1,
    com_acesso: true,
    atribuida_em: '2026-01-01T12:00:00Z',
  };
  expect(atribuicaoInicialDoRepasse([], caso, 'cm')).toBeUndefined();
  for (const mudanca of [
    { tarefa_id: 'outra' },
    { responsavel_usuario_id: 'outra' },
    { versao: 2 },
    { com_acesso: false },
    { atribuida_em: 'inválida' },
    { atribuida_em: '2999-01-01T12:00:00Z' },
  ]) {
    expect(atribuicaoInicialDoRepasse([{ ...inicial, ...mudanca }], caso, 'cm')).toBeUndefined();
  }
});
