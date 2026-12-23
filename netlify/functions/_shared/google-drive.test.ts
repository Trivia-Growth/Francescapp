import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarPortaDrive, TAMANHO_MAXIMO_DOCUMENTO } from './google-drive.ts';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('obtém bytes pelo endereço fixo sem seguir redirecionamento', async () => {
  const { porta, fetch } = preparar({});
  fetch
    .mockReset()
    .mockResolvedValueOnce(Response.json({ access_token: 'ficticio' }))
    .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3])));
  expect(await porta.obter?.('arquivo/ficticio')).toEqual(new Uint8Array([1, 2, 3]));
  expect(fetch.mock.calls[1]?.[0]).toBe(
    'https://www.googleapis.com/drive/v3/files/arquivo%2Fficticio?alt=media&supportsAllDrives=true',
  );
  expect(fetch.mock.calls[1]?.[1].redirect).toBe('error');
});

it('lê pelo ID devolvido os mesmos 88 bytes enviados na parte binária do multipart', async () => {
  const { porta, fetch } = preparar({});
  const arquivos = new Map<string, Uint8Array<ArrayBuffer>>();
  fetch.mockReset().mockImplementation(async (endereco: string, opcoes: RequestInit) => {
    const pedido = new Request(endereco, opcoes);
    const url = new URL(pedido.url);
    if (url.href === 'https://oauth2.googleapis.com/token')
      return Response.json({ access_token: 'ficticio' });

    if (
      pedido.method === 'POST' &&
      url.pathname === '/upload/drive/v3/files' &&
      url.searchParams.get('uploadType') === 'multipart'
    ) {
      const limite = pedido.headers
        .get('content-type')
        ?.match(/^multipart\/related; boundary=(.+)$/)?.[1];
      if (!limite) return new Response(null, { status: 400 });
      const corpo = Buffer.from(await pedido.arrayBuffer());
      const separador = Buffer.from(`\r\n--${limite}\r\n`);
      const parte = corpo.indexOf(separador);
      const cabecalho = parte + separador.length;
      const fimCabecalho = corpo.indexOf('\r\n\r\n', cabecalho);
      const fim = corpo.lastIndexOf(`\r\n--${limite}--\r\n`);
      if (parte < 0 || fimCabecalho < cabecalho || fim <= fimCabecalho + 4)
        return new Response(null, { status: 400 });
      expect(corpo.toString('ascii', cabecalho, fimCabecalho)).toMatch(
        /^content-type: application\/pdf$/i,
      );
      const id = 'arquivo-novo-ficticio';
      arquivos.set(id, new Uint8Array(corpo.subarray(fimCabecalho + 4, fim)));
      return Response.json({ id });
    }

    const id = url.pathname.match(/^\/drive\/v3\/files\/([^/]+)$/)?.[1];
    if (pedido.method === 'GET' && id && url.searchParams.get('alt') === 'media') {
      const bytes = arquivos.get(id);
      if (bytes) return new Response(bytes);
    }
    return new Response(null, { status: 404 });
  });

  const originais = Uint8Array.from({ length: 88 }, (_, i) => (73 * i) % 256);
  originais.set([0, 255, 13, 10, 13, 10, 128]);
  const { file_id } = await porta.enviar({
    nome: 'identificador-opaco',
    tipo: 'application/pdf',
    bytes: originais.slice(),
    pastaRaiz: 'raiz-ficticia',
  });
  expect(file_id).toBe('arquivo-novo-ficticio');
  expect(arquivos.get(file_id)?.byteLength).toBe(88);
  expect(await porta.obter?.(file_id)).toEqual(originais);
});

it('interrompe stream acima do teto mesmo com Content-Length falso', async () => {
  const { porta, fetch } = preparar({});
  const cancelar = vi.fn();
  let partes = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controle) {
      partes += 1;
      controle.enqueue(new Uint8Array(TAMANHO_MAXIMO_DOCUMENTO / 2));
    },
    cancel: cancelar,
  });
  fetch
    .mockReset()
    .mockResolvedValueOnce(Response.json({ access_token: 'ficticio' }))
    .mockResolvedValueOnce(new Response(stream, { headers: { 'Content-Length': '1' } }));
  await expect(porta.obter?.('arquivo-ficticio')).rejects.toThrow(
    'Guarda de documentos indisponível.',
  );
  expect(cancelar).toHaveBeenCalled();
  expect(partes).toBeLessThanOrEqual(4);
});
function preparar(permissoes: unknown) {
  // Material deliberadamente inválido; criptografia simulada, nenhuma credencial criada.
  vi.spyOn(crypto.subtle, 'importKey').mockResolvedValue({} as CryptoKey);
  vi.spyOn(crypto.subtle, 'sign').mockResolvedValue(new ArrayBuffer(1));
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ access_token: 'ficticio' }))
    .mockResolvedValueOnce(Response.json(permissoes));
  vi.stubGlobal('fetch', fetch);
  const porta = criarPortaDrive(
    JSON.stringify({
      client_email: 'ficticio@example.test',
      private_key: '-----BEGIN PRIVATE KEY-----YQ==-----END PRIVATE KEY-----',
    }),
    new AbortController().signal,
  );
  return { porta, fetch };
}
describe('FR-031 conferência somente leitura', () => {
  it('sinaliza público mesmo para audiência familiar e nunca escreve permissões', async () => {
    const { porta, fetch } = preparar({ permissions: [{ type: 'anyone' }] });
    expect(await porta.consultarCompartilhamento?.('arquivo-ficticio', 'equipe_e_familia')).toBe(
      'divergente',
    );
    const [url, pedido] = fetch.mock.calls[1] ?? [];
    expect(String(url)).toContain('/permissions?');
    expect(pedido.method).toBe('GET');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('domínio não equivale à equipe vinculada', async () => {
    const { porta } = preparar({ permissions: [{ type: 'domain' }] });
    expect(await porta.consultarCompartilhamento?.('arquivo-ficticio', 'equipe')).toBe(
      'divergente',
    );
  });
  it('não presume vínculo de destinatário nominal', async () => {
    const { porta } = preparar({ permissions: [{ type: 'user' }] });
    expect(await porta.consultarCompartilhamento?.('arquivo-ficticio', 'equipe')).toBe(
      'revisao_necessaria',
    );
  });
  it('percorre páginas antes de avaliar compartilhamento', async () => {
    const { porta, fetch } = preparar({
      permissions: [{ type: 'user' }],
      nextPageToken: 'pagina-ficticia',
    });
    fetch.mockResolvedValueOnce(Response.json({ permissions: [{ type: 'anyone' }] }));
    expect(await porta.consultarCompartilhamento?.('arquivo-ficticio', 'equipe')).toBe(
      'divergente',
    );
    expect(String(fetch.mock.calls[2]?.[0])).toContain('pageToken=pagina-ficticia');
  });
  it('erro não aprova compartilhamento', async () => {
    const { porta } = preparar({ permissions: 'invalido' });
    await expect(porta.consultarCompartilhamento?.('arquivo-ficticio', 'equipe')).rejects.toThrow(
      'Guarda de documentos indisponível.',
    );
  });
});

it.each(['existente', 'nova', 'concorrente'])(
  'usa reserva distribuída e confere pasta %s por ID, marker e parent',
  async (estado) => {
    const { porta, fetch } = preparar({});
    const chave = 'p'.repeat(43);
    const pasta = {
      id: 'pasta-reservada',
      mimeType: 'application/vnd.google-apps.folder',
      parents: ['raiz-ficticia'],
      appProperties: { ffcm_paciente: chave },
      trashed: false,
    };
    const reservarPasta = vi.fn(async () => ({ id: 'pasta-reservada', marcador: chave }));
    fetch
      .mockReset()
      .mockResolvedValueOnce(Response.json({ access_token: 'ficticio' }))
      .mockResolvedValueOnce(Response.json({ ids: ['candidata-ficticia'] }));
    if (estado === 'existente') fetch.mockResolvedValueOnce(Response.json(pasta));
    else
      fetch
        .mockResolvedValueOnce(new Response(null, { status: 404 }))
        .mockResolvedValueOnce(
          estado === 'concorrente'
            ? new Response(null, { status: 409 })
            : Response.json({ id: pasta.id }),
        )
        .mockResolvedValueOnce(Response.json(pasta));
    fetch.mockResolvedValueOnce(Response.json({ id: 'arquivo-novo-ficticio' }));
    await expect(
      porta.enviar({
        nome: 'identificador-opaco',
        tipo: 'application/pdf',
        bytes: new Uint8Array([1]),
        pastaRaiz: 'raiz-ficticia',
        pastaPaciente: chave,
        reservarPasta,
      }),
    ).resolves.toEqual({ file_id: 'arquivo-novo-ficticio' });
    expect(reservarPasta).toHaveBeenCalledWith('raiz-ficticia', 'candidata-ficticia');
    const upload = fetch.mock.calls.at(-1);
    expect(new TextDecoder().decode(upload?.[1].body as Uint8Array)).toContain(
      '"parents":["pasta-reservada"]',
    );
    const criacao = fetch.mock.calls.find(
      (call) =>
        typeof call[1].body === 'string' &&
        call[1].body.includes('application/vnd.google-apps.folder'),
    );
    if (estado !== 'existente')
      expect(JSON.parse(criacao?.[1].body as string)).toMatchObject({
        id: 'pasta-reservada',
        name: `caso-${chave}`,
        parents: ['raiz-ficticia'],
      });
    expect(
      fetch.mock.calls.some((call) => ['PATCH', 'DELETE'].includes(call[1].method ?? 'GET')),
    ).toBe(false);
    expect(fetch.mock.calls.some((call) => String(call[0]).includes('q='))).toBe(false);
  },
);
it.each(['parent', 'marcador', 'tipo', 'lixeira'])(
  'não adota pasta reservada incompatível: %s',
  async (divergencia) => {
    const { porta, fetch } = preparar({});
    const chave = 'p'.repeat(43);
    const pasta = {
      id: 'pasta-reservada',
      mimeType: divergencia === 'tipo' ? 'application/pdf' : 'application/vnd.google-apps.folder',
      parents: [divergencia === 'parent' ? 'raiz-alheia' : 'raiz'],
      appProperties: { ffcm_paciente: divergencia === 'marcador' ? 'outro-caso' : chave },
      trashed: divergencia === 'lixeira',
    };
    fetch
      .mockReset()
      .mockResolvedValueOnce(Response.json({ access_token: 'ficticio' }))
      .mockResolvedValueOnce(Response.json({ ids: ['candidata'] }))
      .mockResolvedValueOnce(Response.json(pasta));
    await expect(
      porta.enviar({
        nome: 'opaco',
        tipo: 'application/pdf',
        bytes: new Uint8Array([1]),
        pastaRaiz: 'raiz',
        pastaPaciente: chave,
        reservarPasta: async () => ({ id: 'pasta-reservada', marcador: chave }),
      }),
    ).rejects.toThrow('Guarda de documentos indisponível.');
    expect(fetch).toHaveBeenCalledTimes(3);
  },
);
it('timeout ao criar pasta é recuperável usando mesma reserva, sem segundo create', async () => {
  const { porta, fetch } = preparar({});
  const chave = 'p'.repeat(43);
  const entrada = {
    nome: 'opaco',
    tipo: 'application/pdf',
    bytes: new Uint8Array([1]),
    pastaRaiz: 'raiz',
    pastaPaciente: chave,
    reservarPasta: async () => ({ id: 'pasta-reservada', marcador: chave }),
  };
  fetch
    .mockReset()
    .mockResolvedValueOnce(Response.json({ access_token: 'ficticio' }))
    .mockResolvedValueOnce(Response.json({ ids: ['candidata-1'] }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockRejectedValueOnce(new Error('create confirmado, resposta perdida'));
  await expect(porta.enviar(entrada)).rejects.toThrow();
  fetch
    .mockResolvedValueOnce(Response.json({ access_token: 'ficticio' }))
    .mockResolvedValueOnce(Response.json({ ids: ['candidata-2'] }))
    .mockResolvedValueOnce(
      Response.json({
        id: 'pasta-reservada',
        mimeType: 'application/vnd.google-apps.folder',
        parents: ['raiz'],
        appProperties: { ffcm_paciente: chave },
        trashed: false,
      }),
    )
    .mockResolvedValueOnce(Response.json({ id: 'arquivo-novo' }));
  await expect(porta.enviar(entrada)).resolves.toEqual({ file_id: 'arquivo-novo' });
  expect(
    fetch.mock.calls.filter(
      (call) =>
        typeof call[1].body === 'string' &&
        call[1].body.includes('application/vnd.google-apps.folder'),
    ),
  ).toHaveLength(1);
});

it('entrega exatamente o teto sem truncar, sem depender de Content-Length', async () => {
  const { porta, fetch } = preparar({});
  const bytes = new Uint8Array(TAMANHO_MAXIMO_DOCUMENTO);
  bytes[bytes.length - 1] = 73;
  fetch
    .mockReset()
    .mockResolvedValueOnce(Response.json({ access_token: 'ficticio' }))
    .mockResolvedValueOnce(new Response(bytes));
  const obtido = await porta.obter?.('arquivo-ficticio');
  expect(obtido?.byteLength).toBe(TAMANHO_MAXIMO_DOCUMENTO);
  expect(obtido?.at(-1)).toBe(73);
});

it('upload acima do teto é recusado antes de autenticar ou chamar Google', async () => {
  const { porta, fetch } = preparar({});
  fetch.mockClear();
  await expect(
    porta.enviar({
      nome: 'ficticio.pdf',
      tipo: 'application/pdf',
      bytes: new Uint8Array(TAMANHO_MAXIMO_DOCUMENTO + 1),
      pastaRaiz: 'raiz-ficticia',
      pastaPaciente: 'paciente-ficticio',
      reservarPasta: vi.fn(),
    }),
  ).rejects.toThrow('Guarda de documentos indisponível.');
  expect(fetch).not.toHaveBeenCalled();
});

describe('audiência do Drive fiscal', () => {
  it('aceita somente a conta de serviço em todas as páginas', async () => {
    const proprio = { type: 'user', emailAddress: 'ficticio@example.test' };
    const primeiro = preparar({ permissions: [proprio] });
    await expect(
      primeiro.porta.consultarCompartilhamento?.('fiscal', 'somente_servico'),
    ).resolves.toBe('somente_servico');

    const segundo = preparar({ permissions: [proprio], nextPageToken: 'pagina-2' });
    segundo.fetch.mockResolvedValueOnce(
      Response.json({
        permissions: [{ type: 'user', emailAddress: 'outro@example.test' }],
      }),
    );
    await expect(
      segundo.porta.consultarCompartilhamento?.('fiscal', 'somente_servico'),
    ).resolves.toBe('divergente');
  });
});
