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
