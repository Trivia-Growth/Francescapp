// @vitest-environment jsdom

import { afterEach, expect, it, vi } from 'vitest';
import {
  abrirAnotacoes,
  faseAnotacoes,
  formatarDataAnotacao,
  prefixoAnotacoes,
  telaAnotacao,
  textoDasAnotacoes,
} from './anotacoes-ajustes.js';

const antes = Date.parse('2026-12-14T02:59:59.999Z');
const inicio = antes + 1;
const fim = Date.parse('2026-12-21T03:00:00.000Z');

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

it('aplica os limites exatos de Brasília, inclusive na aba já aberta', () => {
  const caderno = abrirAnotacoes(localStorage, 'conta-a');
  expect(faseAnotacoes(antes)).toBe('antes');
  expect(caderno.definirAtiva(true, antes)).toBe(false);
  expect(faseAnotacoes(inicio)).toBe('coleta');
  expect(caderno.salvar('Anamnese', 'Ajuste fictício', inicio)).toBe(false);
  expect(caderno.definirAtiva(true, inicio)).toBe(true);
  expect(caderno.salvar('Anamnese', 'Ajuste fictício', fim - 1)).toBe(true);
  expect(faseAnotacoes(fim)).toBe('depois');
  expect(caderno.salvar('Anamnese', 'Ajuste fora da janela', fim)).toBe(false);
  expect(caderno.definirAtiva(false, fim)).toBe(false);
  expect(textoDasAnotacoes(caderno.lerNotas())).toContain('20/12/2026, 23:59 (Brasília)');
  expect(caderno.lerNotas()).toHaveLength(1);
  expect(formatarDataAnotacao(inicio)).toBe('14/12/2026, 00:00');
});

it('isola adesão, notas e exportação e não sobrescreve entre abas', () => {
  const primeira = abrirAnotacoes(localStorage, 'conta-a');
  const segunda = abrirAnotacoes(localStorage, 'conta-a');
  const outra = abrirAnotacoes(localStorage, 'conta-b');
  primeira.definirAtiva(true, inicio);
  primeira.salvar('Anamnese', '  Revisar tamanho. ', inicio);
  segunda.salvar('Saúde', 'Rever um rótulo.', inicio + 1);
  segunda.definirAtiva(false, inicio);
  expect(primeira.consultar()).toEqual({ ativa: false, temNotas: true });
  expect(outra.consultar(inicio)).toEqual({ ativa: false, temNotas: false });
  expect(outra.lerNotas()).toEqual([]);
  const notas = primeira.lerNotas();
  expect(notas).toEqual([
    { tela: 'Anamnese', texto: 'Revisar tamanho.', data: new Date(inicio).toISOString() },
    { tela: 'Saúde', texto: 'Rever um rótulo.', data: new Date(inicio + 1).toISOString() },
  ]);
  expect(textoDasAnotacoes(notas)).not.toMatch(/conta-a|conta-b/);
});

it.each([
  ['Gestão do caso', 'Complexidade e responsável'],
  ['Papéis declarados', 'Papéis na rede de cuidado'],
  ['Estado emocional observado', 'Opções de estado emocional'],
  ['Credenciais das integrações', 'Integrações'],
  ['Auditoria', 'Histórico de ações'],
  ['Solicitações do titular', 'Pedidos de dados pessoais'],
])('lê e exporta nota v1 gravada como %s', (anterior, atual) => {
  const conta = 'conta-a';
  const data = new Date(inicio).toISOString();
  const texto = 'Nota fictícia da versão anterior';
  const chave = `${prefixoAnotacoes(conta)}nota.legada`;
  const original = JSON.stringify({ tela: anterior, data, texto });
  localStorage.setItem(chave, original);

  const notas = abrirAnotacoes(localStorage, conta).lerNotas();
  expect(notas).toEqual([{ tela: atual, data, texto }]);
  expect(textoDasAnotacoes(notas)).toBe(`${atual}\n14/12/2026, 00:00 (Brasília)\n\n${texto}`);
  expect(localStorage.getItem(chave)).toBe(original);
});

it('abre a apresentação sem configuração, permite ocultar e mantém as notas por conta', () => {
  const data = Date.parse('2026-12-29T12:00:00-03:00');
  const caderno = abrirAnotacoes(localStorage, 'apresentacao');
  expect(caderno.consultar(data)).toEqual({ ativa: true, temNotas: false });
  expect(caderno.salvar('Casos', 'Rever a coluna', data)).toBe(true);
  expect(caderno.definirAtiva(false, data)).toBe(true);
  expect(caderno.salvar('Anamnese', 'Não gravar', data)).toBe(false);
  expect(caderno.consultar(data)).toEqual({ ativa: false, temNotas: true });
  expect(caderno.lerNotas()).toHaveLength(1);
});

it('não registra uma nota ao falhar por quota', () => {
  const caderno = abrirAnotacoes(localStorage, 'conta-a');
  caderno.definirAtiva(true, inicio);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Armazenamento cheio', 'QuotaExceededError');
  });
  expect(() => caderno.salvar('Saúde', 'Ajuste fictício', inicio)).toThrow('Armazenamento cheio');
  expect(caderno.consultar()).toEqual({ ativa: true, temNotas: false });
});

it.each([
  ['anamnese', 'Anamnese'],
  ['linha-tempo', 'Linha do tempo'],
  ['saude', 'Saúde'],
  ['escala-turnos', 'Escala de turnos'],
  ['cadastro-guiado', 'Cadastro guiado'],
  ['guia-identificacao', 'Cadastro guiado'],
  ['#paciente/identificador-private/anamnese', 'Ficha do caso'],
  ['constructor', 'Ficha do caso'],
])('mapeia a seção conhecida %s sem propagar dados de rota', (secao, resultado) => {
  expect(telaAnotacao({ destino: 'carteira', secao })).toBe(resultado);
});

it('distingue áreas de Administração e usa rótulo genérico para chaves desconhecidas', () => {
  expect(telaAnotacao({ destino: 'administracao', areaAdministrativa: 'acessos' })).toBe('Acessos');
  expect(telaAnotacao({ destino: 'administracao', areaAdministrativa: 'configuracao' })).toBe(
    'Configuração',
  );
  expect(telaAnotacao({ destino: 'administracao', areaAdministrativa: 'desconhecida' })).toBe(
    'Administração',
  );
});

it('separa a fila compartilhada das notas privadas, preserva o identificador e confirma só a nota enviada', () => {
  const caderno = abrirAnotacoes(localStorage, 'conta-teste');
  const agora = Date.parse('2026-12-29T12:00:00-03:00');
  const id = crypto.randomUUID();
  caderno.salvar('Agenda', 'Nota privada de outro período.', agora);
  caderno.salvar('Casos', ' Ajustar a largura. ', agora, id);
  const fila = [{ id, tela: 'Casos', texto: 'Ajustar a largura.' }];
  expect(caderno.pendentes()).toEqual(fila);
  expect(abrirAnotacoes(localStorage, 'conta-teste').pendentes()).toEqual(fila);
  expect(abrirAnotacoes(localStorage, 'outra').pendentes()).toEqual([]);
  caderno.confirmar(id);
  expect(caderno.pendentes()).toEqual([]);
  expect(caderno.lerNotas()).toHaveLength(2);
  expect(textoDasAnotacoes(caderno.lerNotas())).not.toContain(id);
});
