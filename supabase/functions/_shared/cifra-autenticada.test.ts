import { describe, expect, it } from 'vitest';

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
    const nome = await cifra.cifrar('Ana Ficcional [TESTE]', { ...concessao, campo: 'nome' });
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
