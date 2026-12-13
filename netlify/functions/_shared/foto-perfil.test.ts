import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { limiteFotoPerfil } from '../../../packages/contracts/src/foto-perfil.ts';
import { webpValido } from '../../../packages/contracts/src/retrato-webp.ts';
import { miniaturaVp8Incompleta } from '../../../scripts/prova-celular/fixtures/foto-perfil.ts';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import { atenderFotoPerfil } from './foto-perfil.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';
import { criarRotaConcessoesEquipe } from './rota-concessoes-equipe.ts';

const { rpc, atestar, servicoAtivo, carregarCofre } = vi.hoisted(() => ({
  rpc: vi.fn(),
  atestar: vi.fn(),
  servicoAtivo: vi.fn(),
  carregarCofre: vi.fn(),
}));
const ator = '00000000-0000-4000-8000-000000000001';
const outro = '00000000-0000-4000-8000-000000000002';
const sessao = '00000000-0000-4000-8000-000000000011';
const revisao = '00000000-0000-4000-8000-000000000021';
const origem = 'http://127.0.0.1:5174';
const foto = readFileSync(
  new URL('../../../scripts/prova-celular/fixtures/retrato-familia-ficticio.webp', import.meta.url),
).toString('base64');
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture',
  chavesDeCifra: { fixture: new Uint8Array(32).fill(7) },
  chaveHmac: new Uint8Array(32).fill(9),
});

vi.mock('./auth-nativo/cliente.ts', () => ({
  criarContextoAuthNativo: () => ({ origem, cliente: { schema: () => ({ rpc }) } }),
}));
vi.mock('./auth-nativo/autenticacao-pedido.ts', () => ({
  verificarTokenAcesso: () => ({ estado: 'autenticado', usuarioId: ator, sessionId: sessao }),
}));
vi.mock('./cofre-nativo.ts', () => ({
  carregarCofreNativo: carregarCofre,
}));
vi.mock('./configuracao-servidor.ts', async (importarOriginal) => ({
  ...(await importarOriginal<typeof import('./configuracao-servidor.ts')>()),
  servicoAtivo,
}));

const deps = { keyIdAtestado: 'fixture' } as DependenciasNativas;
const comando = { operacao_id: revisao, revisao_esperada: null, foto };

function enviar(
  caminho = '/api/perfil/foto',
  corpo?: unknown,
  alvo = sessao,
  origemDoPedido = origem,
) {
  return atenderFotoPerfil(
    new Request(`${origem}${caminho}`, {
      method: corpo === undefined ? 'GET' : 'PUT',
      headers: { 'x-sessao': alvo, origin: origemDoPedido, 'content-type': 'application/json' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    }),
    deps,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  carregarCofre.mockReturnValue({ cifra, atestador: { atestarEntrada: atestar } });
  atestar.mockImplementation(async (dados, entrada) => ({
    atestado: dados,
    entradaCanonica: JSON.stringify(entrada),
    dadosCanonicos: JSON.stringify(dados),
  }));
});

it('protege o atestado e o conteúdo com alvo, sessão e revisão, sem deixar a imagem em claro na RPC', async () => {
  rpc.mockImplementation(async (_, transporte) => ({
    data: { revisao, conteudo: transporte.p_transporte.entrada.conteudo },
  }));
  const resposta = await enviar('/api/perfil/foto', comando);
  expect(resposta.status).toBe(200);
  expect(resposta.headers.get('cache-control')).toBe('private, no-store');
  expect(await resposta.json()).toMatchObject({ dados: { revisao, foto } });
  expect(atestar.mock.calls[0]).toMatchObject([
    { usuario_id: ator, session_id: sessao, operacao: 'api.foto_perfil.gravar' },
    { alvo: ator, escopo: 'propria', operacao_id: revisao, conteudo: { key_id: 'fixture' } },
  ]);
  expect(JSON.stringify(rpc.mock.calls[0])).not.toContain(foto);
});

it('não decifra para outro alvo um envelope devolvido pelo banco', async () => {
  const conteudo = await cifra.cifrar(foto, {
    tabela: 'identidade.foto_perfil',
    registro_id: revisao,
    alvo_id: ator,
    campo: 'equipe',
    formato: 1,
  });
  rpc.mockResolvedValue({ data: { revisao, conteudo } });
  const resposta = await enviar(`/api/admin/concessoes-equipe/${outro}/foto`);
  expect(resposta.status).toBe(503);
  expect(await resposta.text()).not.toContain(foto);
});

describe('recusas antes da RPC', () => {
  it.each(['PHN2Zz4=', `${foto}AAAA`, 'A'.repeat(20_000)])(
    'recusa dado inválido ou excedente',
    async (invalida) => {
      const resposta = await enviar('/api/perfil/foto', { ...comando, foto: invalida });
      expect(resposta.status).toBe(422);
      expect(rpc).not.toHaveBeenCalled();
    },
  );

  it('recusa VP8 indecodificável mesmo se passar na inspeção de contêiner', async () => {
    expect(webpValido(miniaturaVp8Incompleta)).toBe(true);
    const resposta = await enviar('/api/perfil/foto', { ...comando, foto: miniaturaVp8Incompleta });
    expect(resposta.status).toBe(422);
    expect(carregarCofre).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('recusa bloco de metadados mesmo quando os pixels são de uma imagem legítima', async () => {
    const comExif = Buffer.concat([
      Buffer.from(foto, 'base64'),
      Buffer.from('45584946020000000000', 'hex'),
    ]);
    comExif.writeUInt32LE(comExif.length - 8, 4);
    const resposta = await enviar('/api/perfil/foto', {
      ...comando,
      foto: comExif.toString('base64'),
    });
    expect(resposta.status).toBe(422);
    expect(carregarCofre).not.toHaveBeenCalled();
  });

  it('recusa escrita de origem diferente e leitura em sessão diferente', async () => {
    expect((await enviar('/api/perfil/foto', comando, sessao, 'https://exemplo.test')).status).toBe(
      403,
    );
    expect((await enviar('/api/perfil/foto', undefined, outro)).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });
});

it('decodifica uma miniatura sem metadados perto do teto', async () => {
  const miniatura = readFileSync(
    new URL('../../../scripts/prova-celular/fixtures/foto-perfil-ruido-144.webp', import.meta.url),
  ).toString('base64');
  expect(miniatura.length).toBeGreaterThan(limiteFotoPerfil - 500);
  expect(miniatura.length).toBeLessThanOrEqual(limiteFotoPerfil);
  expect(webpValido(miniatura)).toBe(true);
  rpc.mockImplementation(async (_, transporte) => ({
    data: { revisao, conteudo: transporte.p_transporte.entrada.conteudo },
  }));
  const resposta = await enviar('/api/perfil/foto', { ...comando, foto: miniatura });
  expect(resposta.status).toBe(200);
  expect(await resposta.json()).toMatchObject({ dados: { revisao, foto: miniatura } });
});

it('propaga a recusa pós-revogação sem devolver imagem', async () => {
  rpc.mockResolvedValue({ data: { erro: { codigo: 'nao_autenticado' } } });
  const resposta = await enviar('/api/perfil/foto');
  expect(resposta.status).toBe(401);
  expect(await resposta.json()).toMatchObject({ erro: { codigo: 'nao_autenticado' } });
});

it('mantém a remoção nula e propaga conflito sem tentar nova gravação', async () => {
  rpc.mockResolvedValueOnce({ data: { revisao, conteudo: null } });
  const resposta = await enviar('/api/perfil/foto', { ...comando, foto: null });
  expect(await resposta.json()).toMatchObject({ dados: { revisao, foto: null } });
  rpc.mockResolvedValueOnce({ data: { erro: { codigo: 'conflito_versao' } } });
  expect((await enviar('/api/perfil/foto', comando)).status).toBe(409);
  expect(rpc).toHaveBeenCalledTimes(2);
});

it('fecha as fotos administrativas com a listagem desligada e preserva a foto própria', async () => {
  const rota = criarRotaConcessoesEquipe({ FFCM_CONSULTA_EQUIPE_ATIVA: 'true' }, () => deps);
  const requisitar = (caminho: string, metodo = 'GET') =>
    rota(new Request(`${origem}${caminho}`, { method: metodo, headers: { 'x-sessao': sessao } }));
  const administrativa = `/api/admin/concessoes-equipe/${outro}/foto`;
  servicoAtivo.mockResolvedValue(false);

  for (const resposta of [
    await requisitar('/api/admin/concessoes-equipe'),
    await requisitar(administrativa),
    await requisitar(administrativa, 'PUT'),
  ]) {
    expect(resposta.status).toBe(503);
    expect(resposta.headers.get('cache-control')).toBe('private, no-store');
  }
  expect(rpc).not.toHaveBeenCalled();
  expect(servicoAtivo.mock.calls.map(([, chave]) => chave)).toEqual([
    'ffcm.equipe.consulta_ativa',
    'ffcm.equipe.consulta_ativa',
    'ffcm.equipe.consulta_ativa',
  ]);

  rpc.mockResolvedValueOnce({ data: { revisao: null, conteudo: null } });
  expect((await requisitar('/api/perfil/foto')).status).toBe(200);
  expect(servicoAtivo).toHaveBeenCalledTimes(3);
  servicoAtivo.mockResolvedValue(true);
  rpc.mockResolvedValueOnce({ data: { erro: { codigo: 'sem_permissao' } } });
  expect((await requisitar(administrativa)).status).toBe(403);
});
