import { expect, it, vi } from 'vitest';
import { operarNotasFiscais } from './financeiro-notas-fiscais-nativo.ts';
import type { FerramentasReceita } from './financeiro-receita-nativa.ts';

const notaId = '30000000-0000-4000-8000-000000000001';
const bytes = new TextEncoder().encode('%PDF-1.7');
const registro = {
  operacao: 'registrarNotaFiscal',
  numero: 'FISCAL-1',
  emitida_em: '2026-12-05',
  valor_centavos: 45000,
  vinculo: { tipo: 'nf_familia', cobranca_id: notaId },
  mime_type: 'application/pdf',
  bytes,
} as const;

function preparar() {
  const previa = {
    ok: true,
    dados: { id: null, drive_file_id: null, pasta_raiz: null },
    repeticao: false,
  } as const;
  const chamar = vi.fn<FerramentasReceita['chamar']>().mockResolvedValue(previa);
  const digestDe = vi.fn().mockResolvedValue('d'.repeat(43));
  const iniciar = vi.fn();
  const chamarValidado: FerramentasReceita['chamar'] = async (acao, entrada, schema) => {
    const resposta = await chamar(acao, entrada, schema);
    return resposta.ok ? { ...resposta, dados: schema.parse(resposta.dados) } : resposta;
  };
  const ferramentas = { chamar: chamarValidado, digestDe, iniciar, chaveIdempotencia: notaId };
  const porta = {
    gerarId: vi.fn().mockResolvedValue('ficticio-novo'),
    identificarDriveDaPasta: vi.fn().mockResolvedValue('raiz-fiscal-ficticia'),
    enviar: vi.fn().mockResolvedValue({ file_id: 'ficticio-novo' }),
    obter: vi.fn().mockResolvedValue(bytes),
    consultarCompartilhamento: vi.fn().mockResolvedValue('somente_servico'),
    remover: vi.fn().mockResolvedValue(undefined),
    conferir: vi.fn(),
  };
  const carregarDrive = vi.fn().mockResolvedValue({ porta, pastaRaiz: 'raiz-fiscal-ficticia' });
  const operar = (comando: Parameters<typeof operarNotasFiscais>[0]) =>
    operarNotasFiscais(comando, ferramentas, carregarDrive);
  return { operar, chamar, porta, carregarDrive };
}

it('não chega ao Drive quando o banco nega ou já registrou a nota', async () => {
  const { operar, chamar, carregarDrive } = preparar();
  chamar.mockResolvedValueOnce({ ok: false, codigo: 'sem_permissao' }).mockResolvedValueOnce({
    ok: true,
    dados: { id: notaId, drive_file_id: 'ficticio-gravado', pasta_raiz: null },
    repeticao: true,
  });
  expect(await operar(registro)).toEqual({ ok: false, codigo: 'sem_permissao' });
  expect(await operar(registro)).toEqual({ ok: true, dados: { id: notaId } });
  expect(carregarDrive).not.toHaveBeenCalled();
});

it('recusa a raiz com acesso adicional antes de enviar bytes', async () => {
  const { operar, porta } = preparar();
  porta.consultarCompartilhamento.mockResolvedValue('divergente');
  await expect(operar(registro)).rejects.toThrow('Audiência do Drive fiscal indisponível');
  expect(porta.enviar).not.toHaveBeenCalled();
});

it('retoma o mesmo arquivo após resposta perdida com upload já ocorrido', async () => {
  const { operar, chamar, porta } = preparar();
  const reservado = {
    id: null,
    drive_file_id: 'ficticio-novo',
    pasta_raiz: 'raiz-fiscal-ficticia',
  };
  chamar
    .mockResolvedValueOnce({
      ok: true,
      dados: { id: null, drive_file_id: null, pasta_raiz: null },
      repeticao: false,
    })
    .mockResolvedValueOnce({ ok: true, dados: reservado, repeticao: false })
    .mockResolvedValueOnce({ ok: true, dados: reservado, repeticao: false })
    .mockResolvedValueOnce({ ok: true, dados: { ...reservado, id: notaId }, repeticao: false });
  porta.enviar
    .mockRejectedValueOnce(new Error('timeout'))
    .mockResolvedValueOnce({ file_id: 'ficticio-novo', repetido: true });

  await expect(operar(registro)).rejects.toThrow('timeout');
  expect(await operar(registro)).toEqual({ ok: true, dados: { id: notaId } });
  expect(porta.gerarId).toHaveBeenCalledTimes(1);
  expect(porta.enviar.mock.calls.map(([envio]) => envio.idReservado)).toEqual([
    'ficticio-novo',
    'ficticio-novo',
  ]);
  expect(porta.obter).toHaveBeenCalledExactlyOnceWith('ficticio-novo', bytes.byteLength);
  expect(porta.remover).not.toHaveBeenCalled();
});

it('recusa pasta fiscal que não é raiz de Drive compartilhado', async () => {
  const { operar, porta } = preparar();
  porta.identificarDriveDaPasta.mockResolvedValue('drive-clinico');
  await expect(operar(registro)).rejects.toThrow('Raiz fiscal fora do Drive dedicado');
  expect(porta.enviar).not.toHaveBeenCalled();
});

it('descarta o anexo quando a autorização é revogada durante o download', async () => {
  const { operar, chamar, porta } = preparar();
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  chamar
    .mockResolvedValueOnce({
      ok: true,
      repeticao: false,
      dados: {
        drive_file_id: 'arquivo-gravado',
        tamanho_bytes: bytes.byteLength,
        mime_type: 'application/pdf',
        sha256: Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join(''),
      },
    })
    .mockResolvedValueOnce({ ok: false, codigo: 'sem_permissao' });
  expect(await operar({ operacao: 'lerAnexoFiscal', nota_id: notaId })).toEqual({
    ok: false,
    codigo: 'sem_permissao',
  });
  expect(porta.obter).toHaveBeenCalledExactlyOnceWith('arquivo-gravado', bytes.byteLength);
  expect(chamar).toHaveBeenCalledTimes(2);
});
