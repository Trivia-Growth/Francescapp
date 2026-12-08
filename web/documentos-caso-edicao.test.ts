// @vitest-environment jsdom
import { act, fireEvent, render, within } from '@testing-library/react';
import { createElement, type ComponentProps } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { TelaDocumentosCaso } from './documentos-caso.tsx';
import { criarServicoDocumentosHttp, type ServicoDocumentos } from './servico-documentos-http.ts';
import { FalhaApi } from './api.ts';
import { criarErroPublicoSemCampos } from '../packages/contracts/src/erros.ts';
import type { DocumentoCaso } from '../packages/contracts/src/documento-caso.ts';

type Propriedades = ComponentProps<typeof TelaDocumentosCaso>;

function montarDocumentosCaso(
  raiz: HTMLElement,
  pacienteId: string,
  servico: Propriedades['servico'],
  obterCategorias: Propriedades['obterCategorias'],
  acessoPerdido: Propriedades['acessoPerdido'],
  alteracaoPendente: Propriedades['alteracaoPendente'],
  ehFamilia: boolean,
) {
  const painel = render(
    createElement(TelaDocumentosCaso, {
      pacienteId,
      servico,
      obterCategorias,
      acessoPerdido,
      alteracaoPendente,
      ehFamilia,
    }),
    { container: raiz },
  );
  return () => painel.rerender(null);
}
function exigir<T>(valor: T | null | undefined): T {
  if (valor === null || valor === undefined) throw new Error('Pré-condição do teste ausente.');
  return valor;
}
const paciente = 'c0000000-0000-4000-8000-000000000003';
const atual: DocumentoCaso = {
  documento_id: 'd0000000-0000-4000-8000-000000000004',
  registro_id: 'e0000000-0000-4000-8000-000000000005',
  versao: 2,
  categoria: 'Laudo',
  origem: 'Origem fictícia',
  data_documento: '2026-11-01',
  audiencia: 'equipe_e_familia',
  estado: 'disponivel',
  nome_visivel: 'ficticio.pdf',
  drive_file_id: 'arquivo-ficticio',
  descricao: 'Descrição preservada',
};
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});
async function montar(gravar: ServicoDocumentos['gravar'], familiar = false) {
  const raiz = document.createElement('div');
  const acessoPerdido = vi.fn();
  const consultar = vi.fn(async () => [atual]);
  const desmontar = montarDocumentosCaso(
    raiz,
    paciente,
    { consultar, gravar },
    () => ['Laudo'],
    acessoPerdido,
    () => {},
    familiar,
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('ficticio.pdf'));
  return { raiz, acessoPerdido, consultar, desmontar };
}
it('edita audiência, estado e metadados da versão atual sem arquivo nem perda do conteúdo', async () => {
  const gravar = vi
    .fn<ServicoDocumentos['gravar']>()
    .mockResolvedValue([{ ...atual, versao: 3, audiencia: 'equipe', estado: 'indisponivel' }]);
  const { raiz, desmontar } = await montar(gravar);
  const editor = exigir(raiz.querySelector('details form'));
  const selects = editor.querySelectorAll('select');
  exigir(selects[1]).value = 'equipe';
  exigir(selects[2]).value = 'indisponivel';
  editor.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(gravar).toHaveBeenCalledTimes(1));
  const entrada = exigir(gravar.mock.calls[0])[1];
  expect(entrada).toMatchObject({
    documento_id: atual.documento_id,
    versao_esperada: 2,
    chave_idempotencia: expect.any(String),
    metadado: {
      categoria: atual.categoria,
      origem: atual.origem,
      data_documento: atual.data_documento,
      audiencia: 'equipe',
      estado: 'indisponivel',
    },
    conteudo: {
      nome_visivel: atual.nome_visivel,
      drive_file_id: atual.drive_file_id,
      descricao: atual.descricao,
    },
  });
  expect(entrada.arquivo).toBeUndefined();
  expect(editor.querySelector('input[type=file]')).toBeNull();
  desmontar();
});
it('família não recebe controles de edição de metadados', async () => {
  const gravar = vi.fn<ServicoDocumentos['gravar']>();
  const { raiz, desmontar } = await montar(gravar, true);
  expect(raiz.querySelector('details')).toBeNull();
  expect(gravar).not.toHaveBeenCalled();
  desmontar();
});
it('resultado incerto preserva mesma chave, comando e versão para replay sem arquivo', async () => {
  const gravar = vi
    .fn<ServicoDocumentos['gravar']>()
    .mockRejectedValueOnce(new FalhaApi('servico_indisponivel', 0))
    .mockResolvedValueOnce([{ ...atual, versao: 3 }]);
  const { raiz, desmontar } = await montar(gravar);
  const form = exigir(raiz.querySelector('details form'));
  form.dispatchEvent(new Event('submit', { cancelable: true }));
  await vi.waitFor(() => expect(raiz.textContent).toContain('Repetir mesma alteração'));
  expect(
    [...form.querySelectorAll('input,select')].every(
      (campo) => (campo as HTMLInputElement).disabled,
    ),
  ).toBe(true);
  form.dispatchEvent(new Event('submit', { cancelable: true }));
  await vi.waitFor(() => expect(gravar).toHaveBeenCalledTimes(2));
  expect(exigir(gravar.mock.calls[1])[1]).toEqual(exigir(gravar.mock.calls[0])[1]);
  expect(exigir(gravar.mock.calls[1])[1].arquivo).toBeUndefined();
  desmontar();
});
it('negativa do servidor durante edição descarta acesso e dados da tela', async () => {
  const gravar = vi
    .fn<ServicoDocumentos['gravar']>()
    .mockRejectedValue(new FalhaApi('sem_permissao', 403));
  const { raiz, acessoPerdido, desmontar } = await montar(gravar);
  exigir(raiz.querySelector('details form')).dispatchEvent(
    new Event('submit', { cancelable: true }),
  );
  await vi.waitFor(() => expect(acessoPerdido).toHaveBeenCalledTimes(1));
  expect(raiz.childElementCount).toBe(0);
  desmontar();
});
it('HTTP preserva chave explícita e classifica resposta perdida de edição como incerta', async () => {
  sessionStorage.setItem('modo-acesso', 'interno');
  sessionStorage.setItem('fluxo-interno', 'a'.repeat(22));
  const fetch = vi.fn().mockRejectedValue(new Error('resposta perdida'));
  vi.stubGlobal('fetch', fetch);
  const servico = criarServicoDocumentosHttp(() => ({
    usuario_id: atual.documento_id,
    session_id: atual.registro_id,
  }));
  const entrada = {
    documento_id: atual.documento_id,
    versao_esperada: atual.versao,
    chave_idempotencia: 'chave-edicao-ficticia',
    metadado: { categoria: atual.categoria, audiencia: atual.audiencia, estado: atual.estado },
    conteudo: { nome_visivel: atual.nome_visivel, drive_file_id: atual.drive_file_id },
  };
  await expect(servico.gravar(paciente, entrada)).rejects.toMatchObject({
    codigo: 'servico_indisponivel',
    status: 0,
  });
  expect((exigir(fetch.mock.calls[0])[1].headers as Headers).get('x-chave-idempotencia')).toBe(
    entrada.chave_idempotencia,
  );
});

it('categoria do editor vem do catálogo e preserva categoria histórica retirada', async () => {
  const gravar = vi.fn<ServicoDocumentos['gravar']>();
  const raiz = document.createElement('div');
  const desmontar = montarDocumentosCaso(
    raiz,
    paciente,
    { consultar: async () => [atual], gravar },
    () => ['Receita'],
    () => {},
    () => {},
    false,
  );
  await vi.waitFor(() => expect(raiz.querySelector('details form select')).not.toBeNull());
  const categoria = exigir(raiz.querySelector<HTMLSelectElement>('details form select'));
  expect([...categoria.options].map((o) => [o.value, o.text])).toEqual([
    ['Laudo', 'Laudo (categoria anterior, preservada)'],
    ['Receita', 'Receita'],
  ]);
  expect(categoria.value).toBe('Laudo');
  expect(raiz.querySelector('details form input[required]')).toBeNull();
  desmontar();
});

it('upload acima de4MiB é recusado na interface antes do serviço', async () => {
  const gravar = vi.fn<ServicoDocumentos['gravar']>();
  const { raiz, desmontar } = await montar(gravar);
  const arquivo = exigir(raiz.querySelector<HTMLInputElement>('input[type="file"]'));
  Object.defineProperty(arquivo, 'files', {
    value: [new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'ficticio.pdf')],
  });
  const form = exigir(arquivo.closest('form'));
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  expect(raiz.textContent).toContain('até 4 MiB');
  expect(gravar).not.toHaveBeenCalled();
  desmontar();
});

function dadosDoAnexo(raiz: HTMLElement) {
  const arquivo = exigir(raiz.querySelector<HTMLInputElement>('#documento-arquivo'));
  const categoria = exigir(raiz.querySelector<HTMLSelectElement>('#documento-categoria'));
  const audiencia = exigir(raiz.querySelector<HTMLSelectElement>('#documento-audiencia'));
  const origem = exigir(raiz.querySelector<HTMLInputElement>('#documento-origem'));
  const data = exigir(raiz.querySelector<HTMLInputElement>('#documento-data'));
  const form = exigir(arquivo.form);
  return { arquivo, categoria, audiencia, origem, data, form };
}

function conteudoDoArquivo(arquivo: File): Promise<string> {
  return new Promise((resolver, rejeitar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(String(leitor.result));
    leitor.onerror = () => rejeitar(leitor.error);
    leitor.readAsText(arquivo);
  });
}

it('reconcilia um anexo salvo com resposta perdida usando o mesmo multipart', async () => {
  sessionStorage.setItem('modo-acesso', 'interno');
  sessionStorage.setItem('fluxo-interno', 'a'.repeat(22));
  const salvos = new Map<string, { comando: string; documento: DocumentoCaso }>();
  const recebidos: { chave: string; comando: string }[] = [];
  const resposta = (documentos: DocumentoCaso[]) =>
    Response.json({ dados: { documentos }, request_id: atual.registro_id });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, req: RequestInit) => {
      if (req.method === 'GET') return resposta([atual]);
      const corpo = req.body as FormData;
      const chave = exigir(new Headers(req.headers).get('x-chave-idempotencia'));
      const arquivo = corpo.get('arquivo') as File;
      const metadado = JSON.parse(String(corpo.get('metadado')));
      const documentoId = String(corpo.get('documento_id'));
      const comando = JSON.stringify({
        documentoId,
        versao: corpo.get('versao_esperada'),
        metadado,
        conteudo: corpo.get('conteudo'),
        arquivo: {
          nome: arquivo.name,
          tipo: arquivo.type,
          texto: await conteudoDoArquivo(arquivo),
        },
      });
      recebidos.push({ chave, comando });
      const anterior = salvos.get(chave);
      if (anterior) {
        if (anterior.comando !== comando)
          return Response.json(
            criarErroPublicoSemCampos('conflito_idempotencia', atual.registro_id),
            { status: 409 },
          );
        return resposta([atual, anterior.documento]);
      }
      salvos.set(chave, {
        comando,
        documento: {
          ...atual,
          ...metadado,
          documento_id: documentoId,
          nome_visivel: arquivo.name,
          versao: 1,
        },
      });
      throw new Error('Resposta perdida depois do commit fictício');
    }),
  );
  const servico = criarServicoDocumentosHttp(() => ({
    usuario_id: atual.documento_id,
    session_id: atual.registro_id,
  }));
  const raiz = document.createElement('div');
  const desmontar = montarDocumentosCaso(
    raiz,
    paciente,
    servico,
    () => ['Laudo', 'Receita'],
    vi.fn(),
    vi.fn(),
    false,
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain(atual.nome_visivel));
  const campos = dadosDoAnexo(raiz);
  fireEvent.change(campos.arquivo, {
    target: {
      files: [new File(['bytes da intenção'], 'relatorio.pdf', { type: 'application/pdf' })],
    },
  });
  fireEvent.change(campos.categoria, { target: { value: 'Laudo' } });
  fireEvent.change(campos.audiencia, { target: { value: 'equipe' } });
  fireEvent.change(campos.origem, { target: { value: ' Origem do anexo ' } });
  fireEvent.change(campos.data, { target: { value: '2026-11-27' } });
  fireEvent.submit(campos.form);
  fireEvent.submit(campos.form);
  await vi.waitFor(() => expect(raiz.textContent).toContain('O envio pode ter sido concluído.'));
  expect(recebidos).toHaveLength(1);
  expect(within(campos.form).getByRole('button', { name: 'Repetir o mesmo envio' })).toBeTruthy();
  expect(
    [campos.arquivo, campos.categoria, campos.audiencia, campos.origem, campos.data].every(
      (campo) => campo.disabled,
    ),
  ).toBe(true);

  // Mudar valores no DOM (mesmo fora dos controles nativos) jamais altera a intenção capturada.
  fireEvent.change(campos.arquivo, {
    target: { files: [new File(['outros bytes'], 'outro.pdf', { type: 'application/pdf' })] },
  });
  campos.categoria.value = 'Receita';
  campos.audiencia.value = 'equipe_e_familia';
  campos.origem.value = 'Outra origem';
  campos.data.value = '2026-11-28';
  fireEvent.submit(campos.form);

  await vi.waitFor(() => expect(recebidos).toHaveLength(2));
  expect(recebidos[1]).toEqual(recebidos[0]);
  expect(recebidos[0]?.comando).toContain('bytes da intenção');
  expect(recebidos[0]?.comando).toContain('"data_documento":"2026-11-27"');
  expect(recebidos[0]?.comando).toContain('"origem":"Origem do anexo"');
  expect(salvos.size).toBe(1);
  await vi.waitFor(() => expect(within(raiz).getAllByText('relatorio.pdf')).toHaveLength(1));
  desmontar();
});

it('destrava uma recusa confirmada e gera outra chave e ID depois de descartar uma tentativa', async () => {
  const gravar = vi
    .fn<ServicoDocumentos['gravar']>()
    .mockRejectedValueOnce(new FalhaApi('entrada_invalida', 422))
    .mockRejectedValueOnce(new FalhaApi('pendencia_externa', 503))
    .mockResolvedValueOnce([atual]);
  const { raiz, desmontar } = await montar(gravar);
  const { arquivo, categoria, audiencia, origem, form } = dadosDoAnexo(raiz);
  function preencher(nome: string) {
    fireEvent.change(arquivo, { target: { files: [new File([nome], nome)] } });
    fireEvent.change(categoria, { target: { value: 'Laudo' } });
    fireEvent.change(audiencia, { target: { value: 'equipe' } });
  }
  preencher('primeiro.pdf');
  fireEvent.submit(form);
  await vi.waitFor(() => expect(raiz.textContent).toContain('Dados inválidos.'));
  expect(arquivo.disabled || categoria.disabled || audiencia.disabled || origem.disabled).toBe(
    false,
  );
  expect(within(form).queryByRole('button', { name: 'Descartar tentativa' })).toBeNull();

  fireEvent.change(origem, { target: { value: 'Origem corrigida' } });
  fireEvent.submit(form);
  await vi.waitFor(() => expect(raiz.textContent).toContain('O envio pode ter sido concluído.'));
  const [primeira, corrigida] = gravar.mock.calls.map(([, entrada]) => entrada);
  expect(corrigida.chave_idempotencia).not.toBe(primeira.chave_idempotencia);
  expect(corrigida.metadado.origem).toBe('Origem corrigida');

  fireEvent.click(within(form).getByRole('button', { name: 'Descartar tentativa' }));
  expect(categoria.disabled || audiencia.disabled || arquivo.disabled).toBe(false);
  expect(categoria.value).toBe('');
  expect(audiencia.value).toBe('');
  expect(origem.value).toBe('');
  expect(raiz.textContent).toContain('O documento ainda pode ter sido anexado.');

  preencher('nova-intencao.pdf');
  fireEvent.submit(form);
  await vi.waitFor(() => expect(raiz.textContent).toContain('Documento anexado.'));
  const nova = exigir(gravar.mock.calls[2])[1];
  expect(nova.chave_idempotencia).not.toBe(corrigida.chave_idempotencia);
  expect(nova.documento_id).not.toBe(corrigida.documento_id);
  expect(nova.arquivo?.name).toBe('nova-intencao.pdf');
  desmontar();
});

it('negativa do envio remove a seção, inclusive a tentativa e seus comandos', async () => {
  const erro = new FalhaApi('sem_permissao', 403);
  const gravar = vi.fn<ServicoDocumentos['gravar']>().mockRejectedValue(erro);
  const { raiz, acessoPerdido, desmontar } = await montar(gravar);
  const { arquivo, categoria, audiencia, form } = dadosDoAnexo(raiz);
  fireEvent.change(arquivo, { target: { files: [new File(['fictício'], 'anexo.pdf')] } });
  fireEvent.change(categoria, { target: { value: 'Laudo' } });
  fireEvent.change(audiencia, { target: { value: 'equipe' } });
  fireEvent.submit(form);

  await vi.waitFor(() => expect(acessoPerdido).toHaveBeenCalledWith(erro));
  expect(raiz.childElementCount).toBe(0);
  expect(gravar).toHaveBeenCalledTimes(1);
  desmontar();
});

it('publica leitura e download antes do catálogo, abrindo a escrita quando ele termina', async () => {
  let resolver!: () => void;
  const categoriasProntas = new Promise<void>((resolve) => {
    resolver = resolve;
  });
  const consultar = vi.fn(async () => [atual]);
  const gravar = vi.fn<ServicoDocumentos['gravar']>();
  const obterCategorias = vi.fn(() => ['Receita']);
  const { container, unmount } = render(
    createElement(TelaDocumentosCaso, {
      pacienteId: paciente,
      servico: { consultar, gravar, baixar: vi.fn() },
      obterCategorias,
      categoriasProntas,
      acessoPerdido: vi.fn(),
      alteracaoPendente: vi.fn(),
      ehFamilia: false,
    }),
  );

  expect(consultar).toHaveBeenCalledWith(paciente);
  await within(container).findByText(atual.nome_visivel);
  expect(
    within(container).getByRole('button', { name: `Baixar ${atual.nome_visivel}` }),
  ).toBeTruthy();
  expect(container.querySelector('form')).toBeNull();
  expect(obterCategorias).not.toHaveBeenCalled();

  await act(async () => resolver());
  expect([...dadosDoAnexo(container).categoria.options].map(({ value }) => value)).toEqual([
    '',
    'Receita',
  ]);
  expect(container.querySelector('details form')).not.toBeNull();
  expect(consultar).toHaveBeenCalledTimes(1);
  expect(gravar).not.toHaveBeenCalled();
  unmount();
});

it('processa a negativa de leitura antes de o catálogo terminar', async () => {
  const erro = new FalhaApi('sem_permissao', 403);
  const acessoPerdido = vi.fn();
  const obterCategorias = vi.fn(() => ['Laudo']);
  const { container, unmount } = render(
    createElement(TelaDocumentosCaso, {
      pacienteId: paciente,
      servico: { consultar: vi.fn().mockRejectedValue(erro), gravar: vi.fn() },
      obterCategorias,
      categoriasProntas: new Promise<void>(() => {}),
      acessoPerdido,
      alteracaoPendente: vi.fn(),
      ehFamilia: false,
    }),
  );

  await vi.waitFor(() => expect(acessoPerdido).toHaveBeenCalledWith(erro));
  expect(container.childElementCount).toBe(0);
  expect(obterCategorias).not.toHaveBeenCalled();
  unmount();
});

it('envia o termo do guia com audiência interna e só avança após confirmar o arquivo enviado', async () => {
  const raiz = document.createElement('div');
  const aoSalvarTermo = vi.fn();
  const gravar = vi
    .fn<ServicoDocumentos['gravar']>()
    .mockImplementationOnce(async (_, entrada) => [
      { ...atual, ...entrada.metadado, documento_id: entrada.documento_id, estado: 'indisponivel' },
    ])
    .mockImplementation(async (_, entrada) => [
      { ...atual, ...entrada.metadado, documento_id: entrada.documento_id, estado: 'disponivel' },
    ]);
  render(
    createElement(TelaDocumentosCaso, {
      pacienteId: paciente,
      servico: { consultar: async () => [], gravar },
      obterCategorias: () => ['Laudo', 'Termo'],
      acessoPerdido: vi.fn(),
      alteracaoPendente: vi.fn(),
      ehFamilia: false,
      aoSalvarTermo,
    }),
    { container: raiz },
  );
  await vi.waitFor(() => expect(raiz.querySelector('input[type=file]')).not.toBeNull());
  expect(raiz.querySelector('#documento-categoria, #documento-audiencia')).toBeNull();
  const arquivo = new File(['termo fictício'], 'termo.pdf', { type: 'application/pdf' });
  const campo = exigir(raiz.querySelector<HTMLInputElement>('input[type=file]'));
  fireEvent.change(campo, { target: { files: [arquivo] } });
  expect(within(raiz).getByRole('button', { name: 'Anexar e continuar' })).toBeDefined();
  const form = exigir(campo.form);
  fireEvent.submit(form);
  await vi.waitFor(() => expect(raiz.textContent).toContain('O termo ainda não está disponível.'));
  expect(aoSalvarTermo).not.toHaveBeenCalled();
  fireEvent.change(campo, { target: { files: [arquivo] } });
  fireEvent.submit(form);
  await vi.waitFor(() => expect(aoSalvarTermo).toHaveBeenCalledTimes(1));
  expect(gravar).toHaveBeenCalledWith(
    paciente,
    expect.objectContaining({
      arquivo,
      metadado: { categoria: 'Termo', audiencia: 'equipe', estado: 'disponivel' },
    }),
  );
});
