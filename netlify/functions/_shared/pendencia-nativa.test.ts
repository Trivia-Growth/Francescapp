import { describe, expect, it, vi } from 'vitest';
import { operarPendenciaNativa } from './pendencia-nativa.ts';

// Desde 1c89481 (12/11/2026) o comando chegava ao schema estrito com `operacao` e
// `paciente_id`, e todo acordo e tratativa respondiam 422 nos dois runtimes. Prova: um corpo
// válido passa da validação e chega à autorização; um campo extra no corpo continua recusado.
const paciente_id = '60000000-0000-4000-8000-000000000001';
const acordo = {
  versao_esperada: 0,
  dias_entre_atualizacoes: 7,
  dias_antecedencia_revisao: 3,
  dias_retorno_encaminhamento: 30,
  proxima_revisao_em: null,
};
const tratativa = {
  tipo: 'revisao_proxima',
  chave_origem: '2026-12-01',
  acao: 'reconhecida',
  atribuido_usuario_id: null,
};

function operar(comando: Parameters<typeof operarPendenciaNativa>[1]) {
  const autorizar = vi.fn(async () => ({ estado: 'sem_permissao' as const }));
  const request = new Request(`http://localhost/api/pacientes/${paciente_id}/pendencias`, {
    headers: { 'x-chave-idempotencia': 'chave-ficticia-pendencia' },
  });
  const resultado = operarPendenciaNativa(request, comando, {
    autorizar,
    revalidar: autorizar,
    metadados: () => {
      throw new Error('não chega aqui');
    },
    idempotencia: { calcularDigestIdempotencia: async () => 'a'.repeat(43) },
    atestador: {
      canonicalizar: (valor) => JSON.stringify(valor),
      atestarEntrada: async () => {
        throw new Error('não chega aqui');
      },
    },
    executar: async () => {
      throw new Error('não chega aqui');
    },
  });
  return { resultado, autorizar };
}

describe('validação do corpo das pendências', () => {
  it.each([
    ['acordar', acordo],
    ['tratar', tratativa],
  ] as const)('%s com corpo válido chega à autorização', async (operacao, corpo) => {
    const { resultado, autorizar } = operar({ operacao, paciente_id, ...corpo });
    expect(await resultado).toMatchObject({ ok: false, erro: { codigo: 'sem_permissao' } });
    expect(autorizar).toHaveBeenCalledOnce();
  });

  it.each([
    ['acordar', acordo],
    ['tratar', tratativa],
  ] as const)(
    '%s com campo extra no corpo segue recusado antes da autorização',
    async (operacao, corpo) => {
      const { resultado, autorizar } = operar({ operacao, paciente_id, ...corpo, extra: true });
      expect(await resultado).toMatchObject({ ok: false, erro: { codigo: 'entrada_invalida' } });
      expect(autorizar).not.toHaveBeenCalled();
    },
  );
});
