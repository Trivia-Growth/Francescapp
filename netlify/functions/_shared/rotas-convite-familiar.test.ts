import { describe, expect, it, vi } from 'vitest';
import { criarRotaAuth } from './rota-auth.ts';
import { criarRotaCancelarConviteFamiliar } from './rota-cancelar-convite-familiar.ts';
import { criarRotaConsultaConviteFamiliar } from './rota-consulta-convite-familiar.ts';
import { criarRotaConvitesFamiliares } from './rota-convites-familiares.ts';

describe('convite familiar publicado', () => {
  it('recusa as quatro rotas mesmo com os interruptores ativos', async () => {
    const configurar = vi.fn(() => {
      throw new Error('O gate precisa recusar antes de qualquer integração.');
    });
    const ambiente = {
      FFCM_APP_ORIGIN: 'https://app.example.test',
      FFCM_SUPABASE_URL: 'https://auth.example.test',
      FFCM_AUTH_ATIVADO: 'true',
      FFCM_AUTH_FAMILIAR_ATIVADO: 'true',
      FFCM_CONVITE_FAMILIAR_ATIVO: 'true',
    };
    const rotas = [
      ['/api/auth/familiar/ativar', criarRotaAuth(ambiente, configurar)],
      ['/api/admin/convites-familiares', criarRotaConvitesFamiliares(ambiente, configurar)],
      [
        '/api/admin/convites-familiares/consulta',
        criarRotaConsultaConviteFamiliar(ambiente, configurar),
      ],
      [
        '/api/admin/convites-familiares/cancelamento',
        criarRotaCancelarConviteFamiliar(ambiente, configurar),
      ],
    ] as const;
    for (const [caminho, rota] of rotas) {
      const resposta = await rota(new Request(`${ambiente.FFCM_APP_ORIGIN}${caminho}`));
      expect(resposta.status).toBe(503);
      expect(await resposta.json()).toMatchObject({ erro: { codigo: 'servico_indisponivel' } });
      expect(resposta.headers.has('set-cookie')).toBe(false);
    }
    expect(configurar).not.toHaveBeenCalled();
  });
});

it('cancelamento lê o JSON e ainda chega à recusa de autenticação na bancada', async () => {
  const origem = 'http://localhost:55427';
  const fonte = {
    FFCM_APP_ORIGIN: origem,
    FFCM_SUPABASE_URL: 'http://127.0.0.1:55421',
    FFCM_SUPABASE_ANON_KEY: 'chave-publica-fixture',
    FFCM_CONVITE_FAMILIAR_ATIVO: 'true',
  };
  const connect = vi.fn(() => {
    throw new Error('Um pedido sem sessão não pode abrir o cofre.');
  });
  const rota = criarRotaCancelarConviteFamiliar(fonte, () => ({
    fonte,
    pool: { options: {}, connect },
    referencias: {
      keyIdAtiva: 'fixture',
      referenciasCifra: { fixture: 'ffcmapp.cifra.fixture' },
      referenciaHmac: 'ffcmapp.cifra.fixture-hmac',
    },
    keyIdAtestado: 'fixture',
  }));
  const pedido = new Request(`${origem}/api/admin/convites-familiares/cancelamento`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origem },
    body: JSON.stringify({
      convite_id: '10000000-0000-4000-8000-000000000001',
      acesso_id: '10000000-0000-4000-8000-000000000002',
      motivo: 'Revogação fictícia',
    }),
  });
  const resposta = await rota(pedido);
  expect(pedido.bodyUsed).toBe(true);
  expect(resposta.status).toBe(401);
  expect(await resposta.json()).toMatchObject({ erro: { codigo: 'nao_autenticado' } });
  expect(connect).not.toHaveBeenCalled();
});
