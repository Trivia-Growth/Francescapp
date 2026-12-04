import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import {
  atenderAcompanhamentoFamilia,
  resumirTrecho,
  webpValido,
} from './acompanhamento-familia.ts';

// Dados fictícios. A cifra real cobre o AAD do Diário e o fake cobre só o transporte.
const caso = '40000000-0000-4000-8000-000000000031';
const sessao = '20000000-0000-4000-8000-000000000006';
const usuario = '10000000-0000-4000-8000-000000000002';
const origem = 'http://localhost:55427';
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'teste-v1',
  chavesDeCifra: { 'teste-v1': new Uint8Array(32).fill(7) },
  chaveHmac: new Uint8Array(32).fill(9),
});
const retrato = readFileSync(
  new URL('../../../scripts/prova-celular/fixtures/retrato-familia-ficticio.webp', import.meta.url),
);

function riff(blocos: Uint8Array[]) {
  const corpo = Buffer.concat([Buffer.from('WEBP'), ...blocos]);
  const cabecalho = Buffer.alloc(8);
  cabecalho.write('RIFF', 0, 'latin1');
  cabecalho.writeUInt32LE(corpo.length, 4);
  return Buffer.concat([cabecalho, corpo]);
}
function bloco(nome: string, dados: Uint8Array) {
  const cabecalho = Buffer.alloc(8);
  cabecalho.write(nome, 0, 'latin1');
  cabecalho.writeUInt32LE(dados.length, 4);
  return Buffer.concat([cabecalho, dados, dados.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
}
const vp8 = retrato.subarray(12, 20 + retrato.readUInt32LE(16) + (retrato.readUInt32LE(16) % 2));

type Rpc = (args: Record<string, unknown>) => Promise<{
  data?: unknown;
  error?: { code?: string } | null;
  status?: number;
}>;

function montar(rpc: Rpc) {
  const chamadas: Record<string, unknown>[] = [];
  const contexto = {
    origem,
    cookiesAlterados: false,
    cliente: {
      auth: { getUser: async () => ({ data: { user: { id: usuario } }, error: null }) },
      schema: () => ({
        rpc: async (_nome: string, args: Record<string, unknown>) => {
          chamadas.push(args);
          return rpc(args);
        },
      }),
    },
  };
  const cofre = {
    cifra,
    atestador: {
      canonicalizar: (valor: unknown) => JSON.stringify(valor),
      atestarEntrada: async () => ({
        atestado: { mac: 'x' },
        entradaCanonica: '{}',
        dadosCanonicos: '{}',
      }),
    },
  };
  const atender = (request: Request) =>
    atenderAcompanhamentoFamilia(
      request,
      contexto as never,
      async () => cofre as never,
      'fixture-v1',
    );
  return { atender, chamadas };
}

const comando = {
  id: '50000000-0000-4000-8000-000000000001',
  comando_id: '60000000-0000-4000-8000-000000000001',
  versao_esperada: 0,
  tipo: 'recado',
  visivel: true,
  dados: { texto: 'Recado fictício.' },
};
const gravar = (corpo: unknown) =>
  new Request(`${origem}/api/pacientes/${caso}/publicacoes-familia`, {
    method: 'PUT',
    headers: { origin: origem, 'x-sessao': sessao, 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  });
const ler = () =>
  new Request(`${origem}/api/familiar/pacientes/${caso}/acompanhamento`, {
    headers: { 'x-sessao': sessao },
  });

describe('retrato publicado', () => {
  it('aceita só o bloco VP8 simples, sem anexos nem metadados', () => {
    expect(webpValido(retrato.toString('base64'))).toBe(true);
    const comAnexo = riff([vp8, bloco('EXIF', Buffer.from('Autor ficticio'))]);
    const extendido = riff([bloco('VP8X', Buffer.alloc(10)), vp8]);
    const lixo = Buffer.concat([retrato, Buffer.from('dados ocultos')]);
    lixo.writeUInt32LE(lixo.length - 8, 4);
    const quadroIntermediario = Buffer.from(retrato);
    quadroIntermediario[20] = (quadroIntermediario[20] ?? 0) | 1;
    for (const invalido of [comAnexo, extendido, lixo, quadroIntermediario])
      expect(webpValido(invalido.toString('base64'))).toBe(false);
  });
});

describe('gravação de publicação', () => {
  it('reenvio do mesmo comando chega com o mesmo digest, e outro conteúdo não', async () => {
    const { atender, chamadas } = montar(async () => ({ data: { id: comando.id, versao: 1 } }));
    for (const corpo of [comando, comando, { ...comando, dados: { texto: 'Outro recado.' } }])
      expect((await atender(gravar(corpo))).status).toBe(200);
    const digests = chamadas.map(
      (args) => (args.p_comando as { entrada: { digest: string } }).entrada.digest,
    );
    expect(digests[0]).toBe(digests[1]);
    expect(digests[2]).not.toBe(digests[0]);
    const entrada = (chamadas[0]?.p_comando as { entrada: Record<string, unknown> }).entrada;
    expect(entrada).toMatchObject({ comando_id: comando.comando_id, versao_esperada: 0 });
  });

  it('distingue resultado incerto de indisponibilidade e devolve o conflito de versão', async () => {
    const perdida = montar(async () => {
      throw new Error('conexão perdida');
    });
    const incerta = await perdida.atender(gravar(comando));
    expect(incerta.status).toBe(503);
    expect((await incerta.json()).erro.codigo).toBe('resultado_incerto');
    const leitura = await perdida.atender(ler());
    expect((await leitura.json()).erro.codigo).toBe('servico_indisponivel');

    const erroBanco = montar(async () => ({ data: null, error: { code: '57014' }, status: 500 }));
    expect((await (await erroBanco.atender(gravar(comando))).json()).erro.codigo).toBe(
      'resultado_incerto',
    );

    const conflito = montar(async () => ({
      data: { erro: { codigo: 'conflito_versao', versao_atual: 3 } },
    }));
    const resposta = await conflito.atender(gravar(comando));
    expect(resposta.status).toBe(409);
    const corpo = await resposta.json();
    expect(corpo.erro).toMatchObject({ codigo: 'conflito_versao', versao_atual: 3 });
    expect(resposta.headers.get('cache-control')).toBe('private, no-store');

    // Contrato estrito: campo a mais ou versão ausente no 409 não vira recusa conhecida.
    for (const recusa of [
      { codigo: 'conflito_versao' },
      { codigo: 'conflito_versao', versao_atual: 3, autor: 'x' },
    ]) {
      const fora = montar(async () => ({ data: { erro: recusa } }));
      expect((await (await fora.atender(gravar(comando))).json()).erro.codigo).toBe(
        'resultado_incerto',
      );
    }
  });
});

describe('último retorno do Diário', () => {
  it('projeta o trecho decifrado do próprio retorno com o destino no histórico', async () => {
    const diario = '70000000-0000-4000-8000-000000000001';
    const registro = '71000000-0000-4000-8000-000000000001';
    const texto = `Obrigada pelo relato. ${'Mantenham a leitura com pausas curtas. '.repeat(10)}`;
    const conteudo = await cifra.cifrar(
      JSON.stringify({ data: '2026-12-02', area: 'Rotina', observacoesCompartilhaveis: texto }),
      {
        tabela: 'cadastro.diario_registro_versao',
        paciente_id: caso,
        diario_registro_id: diario,
        registro_id: registro,
        versao: 2,
        campo: 'conteudo',
        formato: 1,
      },
    );
    const instante = '2026-12-03T12:00:00.123456+00:00';
    const { atender } = montar(async () => ({
      data: {
        paciente_id: caso,
        nascimento: null,
        publicacoes: [],
        retorno: {
          instante,
          diario_registro_id: diario,
          registro_id: registro,
          versao: 2,
          conteudo,
        },
      },
    }));
    const resposta = await atender(ler());
    expect(resposta.status).toBe(200);
    const { dados } = await resposta.json();
    expect(dados.retorno).toEqual({
      instante,
      diario_registro_id: diario,
      trecho: resumirTrecho(texto),
    });
    expect(dados.retorno.trecho).toHaveLength(240);
    expect(dados.retorno.trecho.startsWith('Obrigada pelo relato.')).toBe(true);
  });

  it('retorno que não abre vira nulo sem derrubar recados e agenda', async () => {
    const recado = '72000000-0000-4000-8000-000000000001';
    const revisao = '73000000-0000-4000-8000-000000000001';
    const conteudoRecado = await cifra.cifrar(JSON.stringify({ texto: 'Recado fictício.' }), {
      tabela: 'cadastro.portal_familia_publicacao',
      registro_id: revisao,
      campo: 'conteudo',
      formato: 1,
    });
    // Envelope cifrado para outro registro: a AAD não confere e a decifra falha.
    const alheio = await cifra.cifrar('{"data":"2026-12-02","area":"Rotina"}', {
      tabela: 'cadastro.diario_registro_versao',
      paciente_id: caso,
      diario_registro_id: '70000000-0000-4000-8000-000000000009',
      registro_id: '71000000-0000-4000-8000-000000000009',
      versao: 1,
      campo: 'conteudo',
      formato: 1,
    });
    const instante = '2026-12-03T12:00:00Z';
    const { atender } = montar(async () => ({
      data: {
        paciente_id: caso,
        nascimento: null,
        publicacoes: [
          {
            id: recado,
            revisao_id: revisao,
            tipo: 'recado',
            publicado_em: instante,
            conteudo: conteudoRecado,
          },
        ],
        retorno: {
          instante,
          diario_registro_id: '70000000-0000-4000-8000-000000000001',
          registro_id: '71000000-0000-4000-8000-000000000001',
          versao: 1,
          conteudo: alheio,
        },
      },
    }));
    const resposta = await atender(ler());
    expect(resposta.status).toBe(200);
    const { dados } = await resposta.json();
    expect(dados.retorno).toBeNull();
    expect(dados.recados).toEqual([{ id: recado, instante, texto: 'Recado fictício.' }]);
  });
});
