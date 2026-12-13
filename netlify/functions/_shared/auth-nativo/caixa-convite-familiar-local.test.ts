import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  caixaConviteFamiliarLocal,
  entregarConviteFamiliarNaCaixa,
} from './caixa-convite-familiar-local.ts';

const fonte = {
  FFCM_CONVITE_FAMILIAR_ATIVO: 'true',
  FFCM_INTEGRACOES_SIMULADAS: '1',
  FFCM_APP_ORIGIN: 'http://localhost:26001',
  FFCM_SUPABASE_URL: 'http://127.0.0.1:55421',
  FFCM_CONVITE_FAMILIAR_CAIXA_LOCAL: 'http://127.0.0.1:55424',
};
const link = new URL('http://localhost:26001/convite-familiar/#prova=fixture');

afterEach(() => vi.unstubAllGlobals());

describe('Entrega do convite familiar na caixa descartável', () => {
  it.each([
    { FFCM_INTEGRACOES_SIMULADAS: undefined },
    { FFCM_CONVITE_FAMILIAR_ATIVO: 'false' },
    { FFCM_APP_ORIGIN: 'https://app.example.test' },
    { FFCM_SUPABASE_URL: 'https://remoto.supabase.co' },
    { FFCM_CONVITE_FAMILIAR_CAIXA_LOCAL: 'http://127.0.0.1:55424/relay' },
    { FFCM_CONVITE_FAMILIAR_CAIXA_LOCAL: 'http://127.0.0.1:55424@caixa.example.test/' },
  ])('fecha antes de chamar a rede quando a configuração é incompatível', async (desvio) => {
    const rede = vi.fn();
    vi.stubGlobal('fetch', rede);
    const ambiente = { ...fonte, ...desvio };

    expect(caixaConviteFamiliarLocal(ambiente)).toBeUndefined();
    await expect(
      entregarConviteFamiliarNaCaixa(
        ambiente,
        'responsavel@example.test',
        link,
        new AbortController().signal,
      ),
    ).resolves.toBe('falha');
    expect(rede).not.toHaveBeenCalled();
  });

  it('recusa destinatário real ou destino de link fora da origem', async () => {
    const rede = vi.fn();
    vi.stubGlobal('fetch', rede);
    const sinal = new AbortController().signal;

    await expect(
      entregarConviteFamiliarNaCaixa(fonte, 'externo@example.com', link, sinal),
    ).resolves.toBe('falha');
    await expect(
      entregarConviteFamiliarNaCaixa(
        fonte,
        'responsavel@example.test',
        new URL('https://app.example.test/convite-familiar/#prova=fixture'),
        sinal,
      ),
    ).resolves.toBe('falha');
    expect(rede).not.toHaveBeenCalled();
  });

  it('endereça só o destinatário fictício e exige o recibo antes de declarar envio', async () => {
    const rede = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ ID: 'mensagem' }));
    vi.stubGlobal('fetch', rede);

    await expect(
      entregarConviteFamiliarNaCaixa(
        fonte,
        'responsavel@example.test',
        link,
        new AbortController().signal,
      ),
    ).resolves.toBe('enviado');
    const [alvo, pedido] = rede.mock.calls[0] ?? [];
    expect(String(alvo)).toBe('http://127.0.0.1:55424/api/v1/send');
    expect(pedido?.redirect).toBe('error');
    expect(JSON.parse(String(pedido?.body))).toEqual({
      From: { Email: 'convites@ffcm.test' },
      To: [{ Email: 'responsavel@example.test' }],
      Subject: 'Seu convite para o FFCMApp',
      Text: expect.stringContaining(link.href),
    });
  });

  it('trata perda de resposta e ausência de recibo como incerteza, sem repetir', async () => {
    const rede = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('Conexão encerrada.'))
      .mockResolvedValueOnce(Response.json({}));
    vi.stubGlobal('fetch', rede);

    for (let tentativa = 0; tentativa < 2; tentativa++) {
      await expect(
        entregarConviteFamiliarNaCaixa(
          fonte,
          'responsavel@example.test',
          link,
          new AbortController().signal,
        ),
      ).resolves.toBe('resultado_incerto');
      expect(rede).toHaveBeenCalledTimes(tentativa + 1);
    }
  });
});
