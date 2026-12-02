// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { createElement } from 'react';
import { expect, it, vi } from 'vitest';
import type { ConfiguracaoSistema } from '../packages/contracts/src/configuracao-sistema.ts';
import type { RegistroDiario } from '../packages/contracts/src/diario.ts';
import type { SinalOperacional } from '../packages/contracts/src/pendencia.ts';
import { TelaConfiguracaoSistema } from './configuracao-sistema.js';
import { TelaDiario } from './diario.js';
import { TelaPendenciasCaso } from './pendencias-caso.js';

/* F5 do diagnóstico de carregamento (01/12/2026): na volta a Diário, Pendências e
 * Configuração, o que a sessão já leu aparece recuado pelo Esqueleto (`data-forma="recuo"`)
 * enquanto a releitura não chega, como já acontecia em "Seu dia" e na Visão. A família
 * nunca recebe o guardado do Diário: o dela é esvaziado ao esconder a aba, de propósito. */

const pacienteId = '10000000-0000-4000-8000-000000000001';
const usuarioId = '30000000-0000-4000-8000-000000000002';

function pendente<T>() {
  let resolver: (valor: T) => void = () => {};
  const promessa = new Promise<T>((r) => {
    resolver = r;
  });
  return { promessa, resolver };
}

const registro = (atividade: string): RegistroDiario =>
  ({
    diario_registro_id: '20000000-0000-4000-8000-000000000001',
    registro_id: '20000000-0000-4000-8000-000000000001',
    versao: 1,
    tipo: 'evolucao_profissional',
    autor_usuario_id: usuarioId,
    estado: 'publicado',
    audiencia: 'equipe_e_familia',
    atencao: false,
    retorno_solicitado: false,
    origem_conteudo: 'texto',
    responde_registro_id: null,
    tarefa_id: null,
    criado_em: '2026-11-05T12:00:00Z',
    consultas: 0,
    conteudo: { data: '2026-11-05', area: 'Psicologia', atividade },
  }) as RegistroDiario;

function diario(ehFamilia: boolean, retidos: RegistroDiario[]) {
  const releitura = pendente<RegistroDiario[]>();
  const raiz = document.createElement('div');
  const painel = render(
    createElement(TelaDiario, {
      pacienteId,
      usuarioId,
      servico: { consultar: () => releitura.promessa, salvar: vi.fn() },
      obterAreas: () => [],
      acessoPerdido: vi.fn(),
      alteracaoPendente: () => {},
      ehFamilia,
      retidos,
    }),
    { container: raiz },
  );
  return { raiz, releitura, desmontar: () => painel.unmount() };
}

it('Diário da equipe mostra o guardado recuado e troca pela releitura', async () => {
  const { raiz, releitura, desmontar } = diario(false, [registro('Encontro guardado.')]);
  try {
    expect(raiz.textContent).toContain('Encontro guardado.');
    expect(raiz.textContent).not.toContain('Carregando o diário…');
    expect(raiz.querySelector('[data-forma="recuo"]')).not.toBeNull();
    releitura.resolver([registro('Encontro relido.')]);
    await vi.waitFor(() => expect(raiz.textContent).toContain('Encontro relido.'));
    expect(raiz.textContent).not.toContain('Encontro guardado.');
    expect(raiz.querySelector('[data-forma]')).toBeNull();
  } finally {
    desmontar();
  }
});

it('Diário da família ignora o guardado e espera a própria leitura', () => {
  const { raiz, desmontar } = diario(true, [registro('Encontro guardado.')]);
  try {
    expect(raiz.textContent).not.toContain('Encontro guardado.');
    expect(raiz.textContent).toContain('Carregando o diário…');
  } finally {
    desmontar();
  }
});

const sinal = (motivo: string): SinalOperacional => ({
  paciente_id: pacienteId,
  estado: 'atencao_operacional',
  acordo: {
    versao: 1,
    dias_entre_atualizacoes: 30,
    dias_antecedencia_revisao: 14,
    dias_retorno_encaminhamento: 21,
    proxima_revisao_em: '2026-12-01',
  },
  ultima_atualizacao_em: '2026-11-01T12:00:00+00:00',
  pendencias: [
    {
      tipo: 'revisao_proxima',
      chave_origem: 'revisao:2026-12-01',
      motivo,
      desde: '2026-11-17',
      estado: 'aberta',
      atribuido_usuario_id: null,
      tratada_em: null,
    },
  ],
  perfil_escrita_acordo: true,
});

it('Pendências mostram o guardado recuado e o substituem pela releitura', async () => {
  const releitura = pendente<SinalOperacional>();
  const raiz = document.createElement('div');
  const guardado = { sinal: sinal('Motivo guardado.'), equipe: [], escritas: [] };
  const painel = render(
    createElement(TelaPendenciasCaso, {
      pacienteId,
      servico: { consultar: () => releitura.promessa, acordar: vi.fn(), tratar: vi.fn() },
      acessoPerdido: vi.fn(),
      guardadas: {
        lido: <T,>() => guardado as T,
        ler: <T,>(_recurso: readonly string[], consultar: () => Promise<T>) => consultar(),
      },
    }),
    { container: raiz },
  );
  try {
    expect(raiz.textContent).toContain('Motivo guardado.');
    expect(raiz.querySelector('[data-forma="recuo"]')).not.toBeNull();
    releitura.resolver(sinal('Motivo relido.'));
    await vi.waitFor(() => expect(raiz.textContent).toContain('Motivo relido.'));
    expect(raiz.querySelector('[data-forma]')).toBeNull();
  } finally {
    painel.unmount();
  }
});

it('Configuração mostra os ajustes guardados recuados enquanto relê', async () => {
  const item = (valor: string): ConfiguracaoSistema => ({
    chave: 'ffcm.documentos.drive_pasta_raiz',
    valor,
    tipo: 'texto',
    rotulo: 'Pasta raiz do Drive',
    descricao: 'Em branco, envio fica indisponível.',
    exposicao: 'administracao',
    versao: 1,
    opcoes: null,
    atualizado_por_usuario_id: null,
    atualizado_em: '2026-11-18T12:00:00Z',
  });
  const releitura = pendente<ConfiguracaoSistema[]>();
  const raiz = document.createElement('div');
  const painel = render(
    createElement(TelaConfiguracaoSistema, {
      servico: { listar: () => releitura.promessa, gravar: vi.fn() },
      retidos: [item('pasta-guardada')],
    }),
    { container: raiz },
  );
  try {
    expect(raiz.querySelector('input')?.value).toBe('pasta-guardada');
    expect(raiz.querySelector('[data-forma="recuo"]')).not.toBeNull();
    releitura.resolver([item('pasta-relida')]);
    await vi.waitFor(() => expect(raiz.querySelector('input')?.value).toBe('pasta-relida'));
    expect(raiz.querySelector('[data-forma]')).toBeNull();
  } finally {
    painel.unmount();
  }
});
