import { describe, expect, it } from 'vitest';
import { metadadosAadSchema } from '../../../packages/contracts/src/rpc.ts';

import {
  criarCifraAutenticada,
  ErroChaveIndisponivel,
  type MetadadosAad,
} from './cifra-autenticada.ts';

const aad: MetadadosAad = {
  tabela: 'cadastro.paciente',
  registro_id: 'd3bc7baf-8868-44ca-97a2-a5dfe73e567a',
  campo: 'nome',
  formato: 1,
};

function criarCifraParaTeste() {
  return criarCifraAutenticada({
    keyIdAtiva: 'pii-v2',
    chavesDeCifra: {
      'pii-v1': new Uint8Array(32).fill(17),
      'pii-v2': new Uint8Array(32).fill(29),
    },
    chaveHmac: new Uint8Array(32).fill(43),
  });
}

describe('cifra autenticada de campos', () => {
  it('recupera o valor fictício no mesmo AAD', async () => {
    const cifra = criarCifraParaTeste();
    const campo = await cifra.cifrar('Pessoa Fictícia', aad);

    expect(campo).toMatchObject({ formato: 1, key_id: 'pii-v2' });
    await expect(cifra.decifrar(campo, aad)).resolves.toBe('Pessoa Fictícia');
  });

  it('vincula email e motivo à concessão e ao campo', async () => {
    const cifra = criarCifraParaTeste();
    const concessao = {
      tabela: 'identidade.concessao_equipe',
      registro_id: 'd3bc7baf-8868-44ca-97a2-a5dfe73e567a',
      campo: 'email',
      formato: 1,
    } as const;
    const email = await cifra.cifrar('pessoa@example.test', concessao);
    const motivo = await cifra.cifrar('Motivo fictício', { ...concessao, campo: 'motivo' });
    await expect(cifra.decifrar(email, concessao)).resolves.toBe('pessoa@example.test');
    await expect(cifra.decifrar(motivo, { ...concessao, campo: 'motivo' })).resolves.toBe(
      'Motivo fictício',
    );
    await expect(cifra.decifrar(email, { ...concessao, campo: 'motivo' })).rejects.toThrow();
    await expect(
      cifra.decifrar(email, { ...concessao, registro_id: 'd3bc7baf-8868-44ca-97a2-a5dfe73e567b' }),
    ).rejects.toThrow();
    await expect(cifra.cifrar('x', { ...concessao, campo: 'outro' } as never)).rejects.toThrow();
  });

  it('aceita o nome só na concessão de equipe, sem mudar o que já estava gravado (M1b)', async () => {
    const cifra = criarCifraParaTeste();
    const concessao = {
      tabela: 'identidade.concessao_equipe',
      registro_id: 'd3bc7baf-8868-44ca-97a2-a5dfe73e567a',
      formato: 1,
    } as const;
    // Envelopes gerados pelo código ANTERIOR a esta mudança, com as mesmas chaves fictícias:
    // a linha antiga (e-mail e motivo, sem nome) continua legível.
    const emailAntigo = {
      formato: 1,
      key_id: 'pii-v2',
      nonce: 'kSfQmby27smUU2st',
      ciphertext: '9xUFoIl1Y_npSQophliX2k4-_bbVxac_2E0',
      tag: '4A-o_M-IPa9A3LNo6ElVOg',
    } as const;
    const motivoAntigo = {
      formato: 1,
      key_id: 'pii-v2',
      nonce: 'ucYsO63H4ITrMpmL',
      ciphertext: 'YCMMOZcaCs0I_ra8MYhlcSBLxYRxSgk',
      tag: 'eYLyP5HYEE7QyVXVumSrrw',
    } as const;
    await expect(cifra.decifrar(emailAntigo, { ...concessao, campo: 'email' })).resolves.toBe(
      'pessoa.antiga@example.test',
    );
    await expect(cifra.decifrar(motivoAntigo, { ...concessao, campo: 'motivo' })).resolves.toBe(
      'Motivo antigo fictício',
    );
    // Envelope do campo do #355, gerado em 0461a75d antes dos AAD do Portal.
    const nome = {
      formato: 1,
      key_id: 'pii-v2',
      nonce: 'FrpzaLSLiTxMX7Wy',
      ciphertext: 'GxBKM8XgW81PQyUjURTMU_Q6M0BM',
      tag: 'atbpJGGuRVZ-Md5iiScC-g',
    } as const;
    await expect(cifra.decifrar(nome, { ...concessao, campo: 'nome' })).resolves.toBe(
      'Ana Ficcional [TESTE]',
    );
    // O nome de uma concessão não abre em outra, nem como outro campo, nem no acesso gerenciado.
    await expect(
      cifra.decifrar(nome, {
        ...concessao,
        campo: 'nome',
        registro_id: 'd3bc7baf-8868-44ca-97a2-a5dfe73e567b',
      }),
    ).rejects.toThrow();
    await expect(cifra.decifrar(nome, { ...concessao, campo: 'email' })).rejects.toThrow();
    await expect(
      cifra.decifrar(nome, { ...concessao, tabela: 'identidade.acesso_gerenciado', campo: 'nome' }),
    ).rejects.toThrow();
    // O convite familiar não ganhou o campo.
    await expect(
      cifra.cifrar('x', {
        ...concessao,
        tabela: 'identidade.convite_familiar',
        campo: 'nome',
      } as never),
    ).rejects.toThrow();
  });

  it('abre o envelope da pré-anamnese por link gerado em 0461a75d', async () => {
    const cifra = criarCifraParaTeste();
    await expect(
      cifra.decifrar(
        {
          formato: 1,
          key_id: 'pii-v2',
          nonce: '0vRoGy4ixYO1scol',
          ciphertext: 'M4vHd3x-KfEtKrk-SReuR3o-e85sx6Zw7w',
          tag: '7CNQBEeTYshURySrlcB5vQ',
        },
        {
          tabela: 'cadastro.pre_anamnese_link',
          paciente_id: '10000000-0000-4000-8000-000000000001',
          registro_id: aad.registro_id,
          versao: 1,
          campo: 'conteudo',
          formato: 1,
        },
      ),
    ).resolves.toBe('[TESTE] Original do link.');
  });

  it('cifra a justificativa da complexidade e vincula o envelope à versão', async () => {
    const cifra = criarCifraParaTeste();
    const versao = {
      tabela: 'cadastro.complexidade_caso',
      registro_id: 'd3bc7baf-8868-44ca-97a2-a5dfe73e567a',
      campo: 'justificativa',
      formato: 1,
    } as const;
    const envelope = await cifra.cifrar('Justificativa fictícia.', versao);
    await expect(cifra.decifrar(envelope, versao)).resolves.toBe('Justificativa fictícia.');
    await expect(
      cifra.decifrar(envelope, { ...versao, registro_id: 'd3bc7baf-8868-44ca-97a2-a5dfe73e567b' }),
    ).rejects.toThrow();
    await expect(cifra.cifrar('x', { ...versao, campo: 'outro' } as never)).rejects.toThrow();
  });

  it('liga o histórico da família ao caso, à linha e ao campo, aceitando UUID em maiúsculas (2C-1)', async () => {
    const cifra = criarCifraParaTeste();
    const historico = {
      tabela: 'cadastro.alteracao_cadastro_familia',
      paciente_id: 'd3bc7baf-8868-44ca-97a2-a5dfe73e567a',
      registro_id: '5a1e1f37-1f6f-4c52-8b0f-1c1f6a1f0c11',
      campo: 'valor_novo',
      formato: 1,
    } as const;
    const campo = await cifra.cifrar('[TESTE] Juca', historico);
    await expect(
      cifra.decifrar(campo, { ...historico, paciente_id: historico.paciente_id.toUpperCase() }),
    ).resolves.toBe('[TESTE] Juca');
    for (const trocado of [
      { ...historico, campo: 'valor_anterior' as const },
      { ...historico, registro_id: 'd3bc7baf-8868-44ca-97a2-a5dfe73e567a' },
      { ...historico, paciente_id: '5a1e1f37-1f6f-4c52-8b0f-1c1f6a1f0c11' },
    ])
      await expect(cifra.decifrar(campo, trocado)).rejects.toThrow();
    await expect(cifra.decifrar(campo, { ...aad, campo: 'nome_preferencia' })).rejects.toThrow();
    await expect(
      cifra.cifrar('x', { ...historico, campo: 'nome' } as unknown as MetadadosAad),
    ).rejects.toThrow();
  });

  it('gera nonces distintos para o mesmo valor e AAD', async () => {
    const cifra = criarCifraParaTeste();
    const primeiro = await cifra.cifrar('Pessoa Fictícia', aad);
    const segundo = await cifra.cifrar('Pessoa Fictícia', aad);

    expect(primeiro.nonce).not.toBe(segundo.nonce);
    expect(primeiro.ciphertext).not.toBe(segundo.ciphertext);
  });

  it('recusa AAD alterado', async () => {
    const cifra = criarCifraParaTeste();
    const campo = await cifra.cifrar('Pessoa Fictícia', aad);

    await expect(cifra.decifrar(campo, { ...aad, campo: 'nome_preferencia' })).rejects.toThrow(
      'Não foi possível processar o campo cifrado.',
    );
  });

  it('recusa tag adulterada', async () => {
    const cifra = criarCifraParaTeste();
    const campo = await cifra.cifrar('Pessoa Fictícia', aad);
    const tagAdulterada = `${campo.tag.slice(0, -1)}${campo.tag.endsWith('A') ? 'B' : 'A'}`;

    await expect(cifra.decifrar({ ...campo, tag: tagAdulterada }, aad)).rejects.toThrow(
      'Não foi possível processar o campo cifrado.',
    );
  });

  it('recusa ciphertext adulterado ou fora do limite do contrato', async () => {
    const cifra = criarCifraParaTeste();
    const campo = await cifra.cifrar('Pessoa Fictícia', aad);
    const ciphertextAdulterado = `${campo.ciphertext.slice(0, -1)}${campo.ciphertext.endsWith('A') ? 'B' : 'A'}`;

    await expect(
      cifra.decifrar({ ...campo, ciphertext: ciphertextAdulterado }, aad),
    ).rejects.toThrow('Não foi possível processar o campo cifrado.');
    await expect(cifra.decifrar({ ...campo, ciphertext: 'A'.repeat(32_769) }, aad)).rejects.toThrow(
      'Não foi possível processar o campo cifrado.',
    );
  });

  it('recusa nonce adulterado', async () => {
    const cifra = criarCifraParaTeste();
    const campo = await cifra.cifrar('Pessoa Fictícia', aad);
    const nonceAdulterado = `${campo.nonce.slice(0, -1)}${campo.nonce.endsWith('A') ? 'B' : 'A'}`;

    await expect(cifra.decifrar({ ...campo, nonce: nonceAdulterado }, aad)).rejects.toThrow(
      'Não foi possível processar o campo cifrado.',
    );
  });

  it('lê envelope cifrado com a chave anterior', async () => {
    const cifraAnterior = criarCifraAutenticada({
      keyIdAtiva: 'pii-v1',
      chavesDeCifra: { 'pii-v1': new Uint8Array(32).fill(17) },
      chaveHmac: new Uint8Array(32).fill(43),
    });
    const campoAnterior = await cifraAnterior.cifrar('Pessoa Fictícia', aad);
    const cifraComRotacao = criarCifraParaTeste();

    await expect(cifraComRotacao.decifrar(campoAnterior, aad)).resolves.toBe('Pessoa Fictícia');
  });

  it('nega cifra e decifra quando a chave indicada está ausente', async () => {
    expect(() =>
      criarCifraAutenticada({
        keyIdAtiva: 'pii-ausente',
        chavesDeCifra: { 'pii-v1': new Uint8Array(32).fill(17) },
        chaveHmac: new Uint8Array(32).fill(43),
      }),
    ).toThrow(ErroChaveIndisponivel);

    const cifra = criarCifraParaTeste();
    const campo = await cifra.cifrar('Pessoa Fictícia', aad);
    await expect(cifra.decifrar({ ...campo, key_id: 'pii-ausente' }, aad)).rejects.toThrow(
      ErroChaveIndisponivel,
    );

    await expect(cifra.decifrar({ ...campo, key_id: undefined } as never, aad)).rejects.toThrow(
      'Não foi possível processar o campo cifrado.',
    );
  });

  it('nega configuração com HMAC ausente, inválido ou reutilizado para cifra', () => {
    const chavesDeCifra = { 'pii-v1': new Uint8Array(32).fill(17) };

    expect(() =>
      criarCifraAutenticada({
        keyIdAtiva: 'pii-v1',
        chavesDeCifra,
        chaveHmac: new Uint8Array(31).fill(43),
      }),
    ).toThrow(ErroChaveIndisponivel);
    expect(() =>
      criarCifraAutenticada({
        keyIdAtiva: 'pii-v1',
        chavesDeCifra,
        chaveHmac: new Uint8Array(32).fill(17),
      }),
    ).toThrow(ErroChaveIndisponivel);
  });

  it('preserva leitura antiga mas impede gravar quando a chave ativa repete material anterior', async () => {
    const anterior = criarCifraAutenticada({
      keyIdAtiva: 'pii-v1',
      chavesDeCifra: { 'pii-v1': new Uint8Array(32).fill(17) },
      chaveHmac: new Uint8Array(32).fill(43),
    });
    const campo = await anterior.cifrar('Pessoa Fictícia', aad);
    const repetida = criarCifraAutenticada({
      keyIdAtiva: 'pii-v2',
      chavesDeCifra: {
        'pii-v1': new Uint8Array(32).fill(17),
        'pii-v2': new Uint8Array(32).fill(17),
      },
      chaveHmac: new Uint8Array(32).fill(43),
    });
    await expect(repetida.decifrar(campo, aad)).resolves.toBe('Pessoa Fictícia');
    await expect(repetida.cifrar('Pessoa Fictícia', aad)).rejects.toThrow(ErroChaveIndisponivel);
    const corrigida = criarCifraAutenticada({
      keyIdAtiva: 'pii-v3',
      chavesDeCifra: {
        'pii-v1': new Uint8Array(32).fill(17),
        'pii-v2': new Uint8Array(32).fill(17),
        'pii-v3': new Uint8Array(32).fill(29),
      },
      chaveHmac: new Uint8Array(32).fill(43),
    });
    await expect(corrigida.decifrar(campo, aad)).resolves.toBe('Pessoa Fictícia');
    await expect(corrigida.cifrar('Pessoa Fictícia', aad)).resolves.toMatchObject({
      key_id: 'pii-v3',
    });
  });

  it('calcula HMAC estável para o mesmo comando lógico', async () => {
    const cifra = criarCifraParaTeste();
    const comandoLogico = 'concessao:email:pessoa.ficticia@exemplo.test';

    await expect(cifra.calcularHmac(comandoLogico)).resolves.toBe(
      await cifra.calcularHmac(comandoLogico),
    );
  });
});

describe('cifra autenticada do rascunho de diário (AAD paciente/autor/rascunho/versão)', () => {
  const aadDiario: MetadadosAad = {
    tabela: 'cadastro.diario_rascunho_textual',
    paciente_id: 'd3bc7baf-8868-44ca-97a2-a5dfe73e567a',
    autor_usuario_id: 'd3bc7baf-8868-44ca-97a2-a5dfe73e567b',
    registro_id: 'd3bc7baf-8868-44ca-97a2-a5dfe73e567c',
    versao: 1,
    campo: 'conteudo',
    formato: 1,
  };

  it('recupera o rascunho fictício no mesmo AAD', async () => {
    const cifra = criarCifraParaTeste();
    const campo = await cifra.cifrar('Rascunho fictício', aadDiario);

    await expect(cifra.decifrar(campo, aadDiario)).resolves.toBe('Rascunho fictício');
  });

  it('recusa substituição de paciente_id', async () => {
    const cifra = criarCifraParaTeste();
    const campo = await cifra.cifrar('Rascunho fictício', aadDiario);

    await expect(
      cifra.decifrar(campo, {
        ...aadDiario,
        paciente_id: 'd3bc7baf-8868-44ca-97a2-a5dfe73e567d',
      }),
    ).rejects.toThrow('Não foi possível processar o campo cifrado.');
  });

  it('recusa substituição de autor_usuario_id', async () => {
    const cifra = criarCifraParaTeste();
    const campo = await cifra.cifrar('Rascunho fictício', aadDiario);

    await expect(
      cifra.decifrar(campo, {
        ...aadDiario,
        autor_usuario_id: 'd3bc7baf-8868-44ca-97a2-a5dfe73e567d',
      }),
    ).rejects.toThrow('Não foi possível processar o campo cifrado.');
  });

  it('recusa substituição de registro_id (outro rascunho)', async () => {
    const cifra = criarCifraParaTeste();
    const campo = await cifra.cifrar('Rascunho fictício', aadDiario);

    await expect(
      cifra.decifrar(campo, {
        ...aadDiario,
        registro_id: 'd3bc7baf-8868-44ca-97a2-a5dfe73e567d',
      }),
    ).rejects.toThrow('Não foi possível processar o campo cifrado.');
  });

  it('recusa substituição de versão', async () => {
    const cifra = criarCifraParaTeste();
    const campo = await cifra.cifrar('Rascunho fictício', aadDiario);

    await expect(cifra.decifrar(campo, { ...aadDiario, versao: 2 })).rejects.toThrow(
      'Não foi possível processar o campo cifrado.',
    );
  });
});

it('recupera a publicação familiar apenas com a revisão cifrada', async () => {
  const cifra = criarCifraParaTeste();
  const aad = {
    tabela: 'cadastro.portal_familia_publicacao',
    registro_id: 'd3bc7baf-8868-44ca-97a2-a5dfe73e567a',
    campo: 'conteudo',
    formato: 1,
  } as const;
  const envelope = await cifra.cifrar('Recado fictício', aad);
  await expect(cifra.decifrar(envelope, aad)).resolves.toBe('Recado fictício');
  await expect(
    cifra.decifrar(envelope, { ...aad, registro_id: 'd3bc7baf-8868-44ca-97a2-a5dfe73e567b' }),
  ).rejects.toThrow('Não foi possível processar o campo cifrado.');
});

describe('AAD do cadastro e relato no Portal', () => {
  const base = {
    paciente_id: '10000000-0000-4000-8000-000000000001',
    autor_id: '10000000-0000-4000-8000-000000000002',
    vinculo_id: '10000000-0000-4000-8000-000000000003',
    registro_id: '10000000-0000-4000-8000-000000000004',
    versao: 1,
    campo: 'conteudo',
    formato: 1,
  } as const;
  const rascunho = { ...base, tabela: 'cadastro.cadastro_relato_portal_rascunho' } as const;
  const original = {
    ...base,
    tabela: 'cadastro.cadastro_relato_portal_original',
    rascunho_versao: 1,
  } as const;
  const outroId = '10000000-0000-4000-8000-000000000005';
  const texto = '[TESTE] Relato fictício.';
  const cifraLocal = () =>
    criarCifraAutenticada({
      keyIdAtiva: 'teste-efemera',
      chavesDeCifra: { 'teste-efemera': crypto.getRandomValues(new Uint8Array(32)) },
      chaveHmac: crypto.getRandomValues(new Uint8Array(32)),
    });

  it('isola os envelopes entre domínios, caso, autor, vínculo, registro e revisão', async () => {
    const cifra = cifraLocal();
    const cifradoRascunho = await cifra.cifrar(texto, rascunho);
    const cifradoOriginal = await cifra.cifrar(texto, original);
    await expect(cifra.decifrar(cifradoRascunho, original)).rejects.toThrow();
    await expect(cifra.decifrar(cifradoOriginal, rascunho)).rejects.toThrow();
    for (const campo of ['paciente_id', 'autor_id', 'vinculo_id', 'registro_id'] as const) {
      await expect(
        cifra.decifrar(cifradoRascunho, { ...rascunho, [campo]: outroId }),
      ).rejects.toThrow();
      await expect(
        cifra.decifrar(cifradoOriginal, { ...original, [campo]: outroId }),
      ).rejects.toThrow();
    }
    await expect(cifra.decifrar(cifradoRascunho, { ...rascunho, versao: 2 })).rejects.toThrow();
    await expect(
      cifra.decifrar(cifradoOriginal, { ...original, rascunho_versao: 2 }),
    ).rejects.toThrow();
  });

  it('abre os dois vetores fixos do Portal com UUIDs em qualquer caixa', async () => {
    const cifra = criarCifraParaTeste();
    // Vetores gerados após fixar a canonicalização dos UUIDs em minúsculas.
    const ids = {
      paciente_id: 'a0000000-0000-4000-8000-000000000001',
      autor_id: 'b0000000-0000-4000-8000-000000000002',
      vinculo_id: 'c0000000-0000-4000-8000-000000000003',
      registro_id: 'd0000000-0000-4000-8000-000000000004',
    };
    const maiusculos = {
      paciente_id: ids.paciente_id.toUpperCase(),
      autor_id: ids.autor_id.toUpperCase(),
      vinculo_id: ids.vinculo_id.toUpperCase(),
      registro_id: ids.registro_id.toUpperCase(),
    };
    const vetores = [
      {
        aad: { ...rascunho, ...ids, versao: 2 },
        envelope: {
          formato: 1,
          key_id: 'pii-v2',
          nonce: 'ccMh_9z7Tzkrd0Sb',
          ciphertext: 'A8ti72u_qn37lo0JDzFzYst5MbjVbqA',
          tag: 'bgDINbEXj7qIbWqCXLKheQ',
        },
        texto: '[TESTE] Vetor rascunho.',
      },
      {
        aad: { ...original, ...ids, rascunho_versao: 2 },
        envelope: {
          formato: 1,
          key_id: 'pii-v2',
          nonce: 'RLtCA_60RyV-HvXN',
          ciphertext: 'FVITBRFJQ6kcSwJjlb_JvBHrmLUdD3k',
          tag: 'FxzvgfKE455aW3ThQsMZ_Q',
        },
        texto: '[TESTE] Vetor original.',
      },
    ] as const;
    for (const vetor of vetores) {
      await expect(cifra.decifrar(vetor.envelope, vetor.aad)).resolves.toBe(vetor.texto);
      const caixaAlta = { ...vetor.aad, ...maiusculos };
      await expect(cifra.decifrar(vetor.envelope, caixaAlta)).resolves.toBe(vetor.texto);
      const recente = await cifra.cifrar(vetor.texto, caixaAlta);
      await expect(cifra.decifrar(recente, vetor.aad)).resolves.toBe(vetor.texto);
    }
  });

  it('ordena as chaves e valida estritamente o contrato comum e a entrada da cifra', async () => {
    const cifra = cifraLocal();
    for (const metadados of [rascunho, original]) {
      expect(metadadosAadSchema.parse(metadados)).toEqual(metadados);
      const cifrado = await cifra.cifrar(texto, metadados);
      const reordenado = Object.fromEntries(
        Object.entries(metadados).reverse(),
      ) as unknown as typeof metadados;
      await expect(cifra.decifrar(cifrado, reordenado)).resolves.toBe(texto);
      const invalidos = [
        { ...metadados, campo: 'nome' },
        { ...metadados, formato: 2 },
        { ...metadados, versao: 0 },
        { ...metadados, versao: 2_147_483_648 },
        { ...metadados, versao: 1.5 },
        { ...metadados, autor_id: 'invalido' },
        { ...metadados, extra: true },
      ];
      for (const invalido of invalidos) {
        expect(metadadosAadSchema.safeParse(invalido).success).toBe(false);
        await expect(cifra.cifrar(texto, invalido as never)).rejects.toThrow();
        await expect(cifra.decifrar(cifrado, invalido as never)).rejects.toThrow();
      }
    }
    for (const invalido of [
      { ...rascunho, rascunho_versao: 1 },
      { ...original, versao: 2 },
      { ...original, rascunho_versao: 0 },
      { ...original, rascunho_versao: undefined },
    ]) {
      expect(metadadosAadSchema.safeParse(invalido).success).toBe(false);
      await expect(cifra.cifrar(texto, invalido as never)).rejects.toThrow();
    }
  });
});
