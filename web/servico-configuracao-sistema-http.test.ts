// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { criarServicoConfiguracaoSistemaHttp } from './servico-configuracao-sistema-http.js';

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it('recusa o endereço do consentimento institucional quando a sessão muda durante a leitura do corpo', async () => {
  sessionStorage.setItem('modo-acesso', 'google');
  sessionStorage.setItem('fluxo-google', 'a'.repeat(22));
  let sessao = 'inicial';
  const resposta = Response.json({});
  const ler = vi.spyOn(resposta, 'json').mockImplementation(async () => {
    sessao = 'segunda';
    return { url: 'https://accounts.google.com/o/oauth2/v2/auth' };
  });
  const buscar = vi.fn(async () => resposta);
  vi.stubGlobal('fetch', buscar);
  const servico = criarServicoConfiguracaoSistemaHttp(() => ({
    usuario_id: 'equipe',
    session_id: sessao,
  }));
  if (!servico.agendaInstitucional) throw new Error('Serviço indisponível');
  await expect(servico.agendaInstitucional.conectar()).rejects.toMatchObject({
    codigo: 'nao_autenticado',
    status: 401,
  });
  expect(ler).toHaveBeenCalledOnce();
  expect(buscar).toHaveBeenCalledOnce();
});
