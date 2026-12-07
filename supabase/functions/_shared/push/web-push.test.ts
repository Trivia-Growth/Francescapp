import { describe, expect, it, vi } from 'vitest';
import { despacharAvisos, type Entrega, type FilaAvisos } from './despacho.ts';
import { criarFuncaoEnvio } from './funcao-envio.ts';
import {
  cabecalhoVapid,
  cifrarConteudo,
  deBase64url,
  enviarPush,
  importarChaveVapid,
  paraBase64url,
} from './web-push.ts';

const codificador = new TextEncoder();

/** Par VAPID de teste, gerado na hora: nunca uma chave real. */
async function parVapidDeTeste() {
  const par = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const publica = paraBase64url(
    new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey)),
  );
  const jwk = await crypto.subtle.exportKey('jwk', par.privateKey);
  return { publica, privada: jwk.d as string, verificar: par.publicKey };
}

/** Aparelho fictício: o lado que recebe e decifra (RFC 8291, papel do agente do usuário). */
async function aparelhoDeTeste() {
  const par = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const publica = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  const segredo = crypto.getRandomValues(new Uint8Array(16));
  const hkdf = async (sal: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number) =>
    new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'HKDF', hash: 'SHA-256', salt: sal as BufferSource, info: info as BufferSource },
        await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveBits']),
        bytes * 8,
      ),
    );
  return {
    destino: { p256dh: paraBase64url(publica), segredo: paraBase64url(segredo) },
    async decifrar(corpo: Uint8Array): Promise<string> {
      const sal = corpo.slice(0, 16);
      const rs = new DataView(corpo.buffer, corpo.byteOffset + 16, 4).getUint32(0);
      const tamanhoChave = corpo[20] ?? 0;
      const remetente = corpo.slice(21, 21 + tamanhoChave);
      expect(rs).toBe(4096);
      expect(tamanhoChave).toBe(65);
      const chaveRemetente = await crypto.subtle.importKey(
        'raw',
        remetente,
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        [],
      );
      const compartilhado = new Uint8Array(
        await crypto.subtle.deriveBits(
          { name: 'ECDH', public: chaveRemetente },
          par.privateKey,
          256,
        ),
      );
      const info = new Uint8Array([
        ...codificador.encode('WebPush: info\0'),
        ...publica,
        ...remetente,
      ]);
      const ikm = await hkdf(segredo, compartilhado, info, 32);
      const cek = await hkdf(sal, ikm, codificador.encode('Content-Encoding: aes128gcm\0'), 16);
      const nonce = await hkdf(sal, ikm, codificador.encode('Content-Encoding: nonce\0'), 12);
      const claro = new Uint8Array(
        await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: nonce },
          await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']),
          corpo.slice(21 + tamanhoChave),
        ),
      );
      expect(claro.at(-1)).toBe(2);
      return new TextDecoder().decode(claro.slice(0, -1));
    },
  };
}

describe('Web Push (VAPID e aes128gcm)', () => {
  it('assina o VAPID com ES256 para a origem do serviço de push', async () => {
    const par = await parVapidDeTeste();
    const chave = await importarChaveVapid(par.publica, par.privada);
    const cabecalho = await cabecalhoVapid(
      'https://fcm.googleapis.com/fcm/send/abc',
      chave,
      'https://app.exemplo.test',
      1_000,
    );
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(cabecalho) ?? [];
    expect(k).toBe(par.publica);
    const [h, c, s] = (jwt ?? '').split('.');
    expect(JSON.parse(new TextDecoder().decode(deBase64url(h ?? '')))).toEqual({
      typ: 'JWT',
      alg: 'ES256',
    });
    expect(JSON.parse(new TextDecoder().decode(deBase64url(c ?? '')))).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: 1_000 + 12 * 3600,
      sub: 'https://app.exemplo.test',
    });
    const valida = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      par.verificar,
      deBase64url(s ?? ''),
      codificador.encode(`${h}.${c}`),
    );
    expect(valida).toBe(true);
    // Outra chave não valida a mesma assinatura.
    const outra = await parVapidDeTeste();
    expect(
      await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        outra.verificar,
        deBase64url(s ?? ''),
        codificador.encode(`${h}.${c}`),
      ),
    ).toBe(false);
  });

  it('recusa chave VAPID malformada', async () => {
    await expect(importarChaveVapid('AAAA', 'BBBB')).rejects.toThrow();
  });

  it('cifra para o aparelho, que decifra só tipo e rota', async () => {
    const aparelho = await aparelhoDeTeste();
    const conteudo = JSON.stringify({ t: 'equipe_respondeu', r: '#paciente/x/diario' });
    const corpo = await cifrarConteudo(codificador.encode(conteudo), aparelho.destino);
    expect(new TextDecoder('utf-8', { fatal: false }).decode(corpo)).not.toContain('equipe');
    expect(await aparelho.decifrar(corpo)).toBe(conteudo);
    // Outro aparelho não decifra.
    const outro = await aparelhoDeTeste();
    await expect(outro.decifrar(corpo)).rejects.toThrow();
  });

  it('reproduz o exemplo publicado da RFC 8291 (seção 5)', async () => {
    // Valores do exemplo da RFC: chaves, sal e mensagem final são do texto, não deste código.
    const publicaServidor = deBase64url(
      'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
    );
    const efemera = {
      publicKey: await crypto.subtle.importKey(
        'raw',
        publicaServidor,
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        [],
      ),
      privateKey: await crypto.subtle.importKey(
        'jwk',
        {
          kty: 'EC',
          crv: 'P-256',
          x: paraBase64url(publicaServidor.slice(1, 33)),
          y: paraBase64url(publicaServidor.slice(33, 65)),
          d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
        },
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        ['deriveBits'],
      ),
    } as CryptoKeyPair;
    const corpo = await cifrarConteudo(
      codificador.encode('When I grow up, I want to be a watermelon'),
      {
        p256dh:
          'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
        segredo: 'BTBZMqHH6r4Tts7J_aSIgg',
      },
      { efemera, sal: deBase64url('DGv6ra1nlYgDCS1FRnbzlw') },
    );
    expect(paraBase64url(corpo)).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });

  it('trata 410 e 404 como inscrição vencida e não segue redirecionamento', async () => {
    const corpo = new Uint8Array([1]);
    for (const [status, esperado] of [
      [201, 'entregue'],
      [410, 'vencida'],
      [404, 'vencida'],
      [429, 'falhou'],
      [500, 'falhou'],
    ] as const) {
      const buscar = vi.fn(
        async (_url: string | URL | Request, _init?: RequestInit) => new Response(null, { status }),
      );
      expect(
        await enviarPush('https://fcm.googleapis.com/fcm/send/a', corpo, 'vapid', buscar),
      ).toBe(esperado);
      expect(buscar.mock.calls[0]?.[1]).toMatchObject({ redirect: 'manual', method: 'POST' });
    }
  });

  it('nunca faz POST fora dos serviços de push conhecidos', async () => {
    const buscar = vi.fn(
      async (_url: string | URL | Request, _init?: RequestInit) =>
        new Response(null, { status: 201 }),
    );
    for (const endpoint of [
      'https://atacante.example/coletar',
      'http://fcm.googleapis.com/fcm/send/a',
      'https://fcm.googleapis.com.atacante.example/a',
      'https://169.254.169.254/latest',
    ])
      expect(await enviarPush(endpoint, new Uint8Array([1]), 'vapid', buscar)).toBe('vencida');
    expect(buscar).not.toHaveBeenCalled();
  });
});

describe('Despacho da fila', () => {
  async function cenario(statusPorEndpoint: Record<string, number>) {
    const aparelho = await aparelhoDeTeste();
    const entregas: Entrega[] = Object.keys(statusPorEndpoint).map((endpoint, i) => ({
      inscricao_id: `00000000-0000-4000-8000-00000000000${i}`,
      endpoint,
      ...aparelho.destino,
      tipo: 'relatorio_mes',
      rota: '#paciente/44000000-0000-4000-8000-000000000001/relatorio-mensal',
    }));
    const vencidas = vi.fn(async (_ids: readonly string[]) => undefined);
    const fila: FilaAvisos = { reservar: vi.fn(async () => entregas), vencidas };
    const corpos: Uint8Array[] = [];
    const buscar = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      corpos.push(init?.body as Uint8Array);
      return new Response(null, { status: statusPorEndpoint[String(url)] ?? 500 });
    }) as unknown as typeof fetch;
    const par = await parVapidDeTeste();
    const chave = await importarChaveVapid(par.publica, par.privada);
    return { aparelho, entregas, vencidas, fila, corpos, buscar, chave };
  }

  it('entrega, remove as vencidas e conta falhas sem expor dados', async () => {
    const c = await cenario({
      'https://fcm.googleapis.com/fcm/send/ok': 201,
      'https://updates.push.services.mozilla.com/wpush/v2/velha': 410,
      'https://web.push.apple.com/erro': 500,
    });
    const resumo = await despacharAvisos(
      c.fila,
      { chave: c.chave, contato: 'mailto:x@exemplo.test' },
      c.buscar,
    );
    expect(resumo).toEqual({ entregues: 1, vencidas: 1, falhas: 1 });
    expect(c.vencidas).toHaveBeenCalledWith([c.entregas[1]?.inscricao_id]);
    const conteudo = JSON.parse(await c.aparelho.decifrar(c.corpos[0] as Uint8Array));
    expect(conteudo).toEqual({
      t: 'relatorio_mes',
      r: '#paciente/44000000-0000-4000-8000-000000000001/relatorio-mensal',
    });
  });

  it('a função só esvazia a fila com a chave de despacho', async () => {
    const c = await cenario({ 'https://fcm.googleapis.com/fcm/send/ok': 201 });
    const par = await parVapidDeTeste();
    const fonte = {
      FFCM_PUSH_DESPACHO_CHAVE: 'k'.repeat(40),
      FFCM_PUSH_VAPID_PUBLICA: par.publica,
      FFCM_PUSH_VAPID_PRIVADA: par.privada,
      FFCM_APP_ORIGIN: 'https://app.exemplo.test',
    };
    const atender = criarFuncaoEnvio(fonte, () => c.fila, c.buscar);
    const pedir = (chave?: string, metodo = 'POST') =>
      atender(
        new Request('https://edge.test/avisos-aparelho-envio', {
          method: metodo,
          headers: chave ? { 'x-ffcm-despacho': chave } : {},
        }),
      );
    expect((await pedir()).status).toBe(404);
    expect((await pedir('k'.repeat(39))).status).toBe(404);
    expect((await pedir('k'.repeat(40), 'GET')).status).toBe(404);
    expect(c.fila.reservar).not.toHaveBeenCalled();
    const resposta = await pedir('k'.repeat(40));
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ entregues: 1, vencidas: 0, falhas: 0 });
    // Sem chave de despacho configurada, nada é aceito.
    const semChave = criarFuncaoEnvio({ ...fonte, FFCM_PUSH_DESPACHO_CHAVE: '' }, () => c.fila);
    expect(
      (
        await semChave(
          new Request('https://edge.test/x', {
            method: 'POST',
            headers: { 'x-ffcm-despacho': '' },
          }),
        )
      ).status,
    ).toBe(404);
  });
});
