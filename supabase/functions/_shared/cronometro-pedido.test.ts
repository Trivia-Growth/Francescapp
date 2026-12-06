import { expect, it, vi } from 'vitest';
import {
  cabecalhoServerTiming,
  comMedidor,
  etapaDaUrl,
  fetchMedido,
  medirEtapa,
  modoServerTiming,
  novoMedidor,
  registroServerTiming,
} from './cronometro-pedido.ts';
import { fonteComSegredoProxy, pedidoAssinado } from './edge/assinatura-proxy.teste-apoio.ts';
import { criarFuncaoEdge } from './edge/funcao-edge.ts';

/** Cronômetro por etapa (plano de arquitetura de 06/12/2026, etapa a). O que importa provar:
 * classifica pela rota e nunca expõe caminho concreto, ID ou conteúdo; desligado não muda a
 * resposta; pedidos simultâneos não misturam medidores. */

const supabase = 'https://projeto-ficticio.supabase.co';

it('classifica pela rota do Supabase: GoTrue, RPC de sessão, demais RPCs', () => {
  expect(etapaDaUrl(`${supabase}/auth/v1/user`)).toBe('auth');
  expect(etapaDaUrl(`${supabase}/rest/v1/rpc/consultar_sessao_pedido_nativa`)).toBe('sessao');
  expect(etapaDaUrl(`${supabase}/rest/v1/rpc/admitir_sessao_interna_nativa`)).toBe('sessao');
  expect(etapaDaUrl(`${supabase}/rest/v1/rpc/plano_cuidado_privado`)).toBe('rpc');
  expect(etapaDaUrl(`${supabase}/storage/v1/object/x`)).toBe('rpc');
  expect(etapaDaUrl('https://oauth2.googleapis.com/token')).toBeNull();
  expect(etapaDaUrl('não é url')).toBeNull();
});

it('soma tempo e contagem por etapa só dentro de um pedido medido', async () => {
  const base = vi.fn(async () => new Response('{}'));
  const medido = fetchMedido(base as unknown as typeof fetch);
  await medido(`${supabase}/rest/v1/rpc/plano_cuidado_privado`); // fora de pedido: não acumula
  const medidor = novoMedidor();
  await comMedidor(medidor, async () => {
    await Promise.all([
      medido(`${supabase}/auth/v1/user`),
      medido(`${supabase}/rest/v1/rpc/consultar_sessao_pedido_nativa`),
      medido(`${supabase}/rest/v1/rpc/plano_cuidado_privado`),
      medido(`${supabase}/rest/v1/rpc/plano_cuidado_privado`),
      medirEtapa('cofre', async () => 1),
    ]);
  });
  expect(base).toHaveBeenCalledTimes(5);
  expect(Object.fromEntries([...medidor.etapas].map(([etapa, { n }]) => [etapa, n]))).toEqual({
    auth: 1,
    sessao: 1,
    rpc: 2,
    cofre: 1,
  });
  const cabecalho = cabecalhoServerTiming(medidor);
  expect(cabecalho).toMatch(
    /^auth;dur=[\d.]+;desc="1", sessao;dur=[\d.]+;desc="1", cofre;dur=[\d.]+;desc="1", rpc;dur=[\d.]+;desc="2", total;dur=[\d.]+$/,
  );
  // Nada além de nomes de etapa e números: nem a RPC chamada, nem o domínio.
  expect(cabecalho).not.toMatch(/plano|consultar|supabase/);
  const registro = JSON.parse(
    registroServerTiming(medidor, '/api/pacientes/:paciente_id/plano', 'GET', 200),
  );
  expect(registro.server_timing).toMatchObject({
    metodo: 'GET',
    padrao: '/api/pacientes/:paciente_id/plano',
    status: 200,
    etapas: { rpc: [2, expect.any(Number)] },
  });
});

it('pedidos simultâneos não misturam medidores', async () => {
  const a = novoMedidor();
  const b = novoMedidor();
  const espera = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));
  await Promise.all([
    comMedidor(a, async () => {
      await espera(5);
      await medirEtapa('rpc', () => espera(1));
    }),
    comMedidor(b, async () => {
      await medirEtapa('cofre', () => espera(1));
      await medirEtapa('cofre', () => espera(1));
    }),
  ]);
  expect([...a.etapas.keys()]).toEqual(['rpc']);
  expect(b.etapas.get('cofre')?.n).toBe(2);
});

it('lê o modo: vazio desliga; cabecalho e registro são independentes', () => {
  expect(modoServerTiming(undefined)).toEqual({ cabecalho: false, registro: false });
  expect(modoServerTiming('true')).toEqual({ cabecalho: false, registro: false });
  expect(modoServerTiming('cabecalho')).toEqual({ cabecalho: true, registro: false });
  expect(modoServerTiming('registro, cabecalho')).toEqual({ cabecalho: true, registro: true });
});

const base = 'https://projeto-ficticio.supabase.co/functions/v1/api';
const definicao = {
  nome: 'api',
  caminhos: ['/api/pacientes/:paciente_id/plano'],
  async atender() {
    await medirEtapa('rpc', async () => undefined);
    return Response.json({ ok: true }, { headers: { 'x-proprio': '1' } });
  },
};
const caminhoConcreto = '/api/pacientes/10000000-0000-4000-8000-000000000001/plano';

it('desligado por padrão: a borda responde sem Server-Timing e sem registro', async () => {
  const registro = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const atender = criarFuncaoEdge(definicao, fonteComSegredoProxy);
  const resposta = await atender(
    await pedidoAssinado(`${base}${caminhoConcreto}`, 'api', '/api/pacientes/:paciente_id/plano'),
  );
  expect(resposta.status).toBe(200);
  expect(resposta.headers.get('Server-Timing')).toBeNull();
  expect(registro).not.toHaveBeenCalled();
  registro.mockRestore();
});

it('ligado: cabeçalho com borda, rpc e total; registro com o padrão, nunca o caminho concreto', async () => {
  const registro = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const atender = criarFuncaoEdge(definicao, {
    ...fonteComSegredoProxy,
    FFCM_SERVER_TIMING: 'cabecalho,registro',
  });
  const resposta = await atender(
    await pedidoAssinado(`${base}${caminhoConcreto}`, 'api', '/api/pacientes/:paciente_id/plano'),
  );
  expect(resposta.status).toBe(200);
  expect(resposta.headers.get('x-proprio')).toBe('1');
  expect(await resposta.json()).toEqual({ ok: true });
  expect(resposta.headers.get('Server-Timing')).toMatch(
    /^borda;dur=[\d.]+;desc="1", rpc;dur=[\d.]+;desc="1", total;dur=[\d.]+$/,
  );
  const linha = String(registro.mock.calls[0]?.[0]);
  expect(JSON.parse(linha).server_timing.padrao).toBe('/api/pacientes/:paciente_id/plano');
  expect(linha).not.toContain('10000000-0000-4000-8000-000000000001');
  // Recusa da borda também é medida, sem padrão quando o caminho não casa.
  const recusa = await atender(new Request(`${base}/api/desconhecida`));
  expect(recusa.status).toBe(404);
  expect(recusa.headers.get('Server-Timing')).toMatch(/^total;dur=/);
  registro.mockRestore();
});
