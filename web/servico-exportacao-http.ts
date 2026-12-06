import { exportacaoHttp } from '../packages/contracts/src/exportacao-http.ts';
import type {
  ArquivoItemExportacao,
  ConfirmarEntrega,
  RegistrarExportacao,
  RegistroExportacoes,
} from '../packages/contracts/src/exportacao.ts';
import {
  sucessoRespostaSchema,
  erroRespostaSchema,
  uuidSchema,
} from '../packages/contracts/src/comum.ts';
import { buscarProtegido, FalhaApi } from './api.ts';
import { statusErroHttp } from '../packages/contracts/src/erros.ts';
import type { ServicoExportacao } from './exportacao.js';
import { criarServicoDocumentosHttp } from './servico-documentos-http.ts';

type Identidade = { usuario_id: string; session_id: string };
type Nome = keyof typeof exportacaoHttp;

/** Serviço isolado das exportação de caso (FR-032/FR-033). Autorização é do servidor; aqui
 * só verificamos que a identidade não trocou entre o começo e o fim da chamada. */
export function criarServicoExportacaoHttp(
  identidadeAtual: () => Identidade | null,
): ServicoExportacao {
  const identidade = identidadeAtual();
  if (!identidade) throw new FalhaApi('nao_autenticado', 401);
  const enviar = async (nome: Nome, entrada: unknown, paciente: string, chave?: string) => {
    const rota = exportacaoHttp[nome];
    const corpo = rota.entrada.parse(entrada);
    const atual = identidadeAtual();
    if (
      !atual ||
      atual.usuario_id !== identidade.usuario_id ||
      atual.session_id !== identidade.session_id
    )
      throw new FalhaApi('nao_autenticado', 401);
    const caminho = rota.caminho.replace(
      ':paciente_id',
      encodeURIComponent(uuidSchema.parse(paciente)),
    );
    const headers = new Headers({ Accept: 'application/json', 'x-sessao': atual.session_id });
    let modo: string | null;
    let fluxo: string | null;
    try {
      modo = sessionStorage.getItem('modo-acesso');
      fluxo = sessionStorage.getItem(
        modo === 'interno'
          ? 'fluxo-interno'
          : modo === 'tecnica'
            ? 'fluxo-tecnico'
            : 'fluxo-google',
      );
    } catch {
      throw new FalhaApi('nao_autenticado', 401);
    }
    if (
      (modo !== 'google' && modo !== 'interno' && modo !== 'tecnica') ||
      !fluxo ||
      !/^[A-Za-z0-9_-]{22}$/.test(fluxo)
    )
      throw new FalhaApi('nao_autenticado', 401);
    headers.set('x-fluxo', fluxo);
    if (chave) headers.set('x-chave-idempotencia', uuidSchema.parse(chave));
    if (rota.metodo !== 'GET') headers.set('Content-Type', 'application/json');
    let resposta: Response;
    try {
      resposta = await buscarProtegido(caminho, {
        method: rota.metodo,
        headers,
        ...(rota.metodo === 'GET' ? {} : { body: JSON.stringify(corpo) }),
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(20_000),
      });
      if (rota.metodo !== 'GET' && resposta.status === 202) throw new Error();
      if (!resposta.headers.get('content-type')?.includes('application/json')) throw new Error();
      if (!resposta.body) throw new Error();
      const leitor = resposta.body.getReader();
      const partes: Uint8Array[] = [];
      let tamanho = 0;
      try {
        while (true) {
          const parte = await leitor.read();
          if (parte.done) break;
          tamanho += parte.value.byteLength;
          if (tamanho > 1_048_576) throw new Error();
          partes.push(parte.value);
        }
      } catch (erro) {
        void leitor.cancel().catch(() => {});
        throw erro;
      } finally {
        leitor.releaseLock();
      }
      const bytes = new Uint8Array(tamanho);
      let posicao = 0;
      for (const parte of partes) {
        bytes.set(parte, posicao);
        posicao += parte.length;
      }
      const envelope: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      const depois = identidadeAtual();
      if (
        !depois ||
        depois.usuario_id !== identidade.usuario_id ||
        depois.session_id !== identidade.session_id
      )
        throw new FalhaApi('nao_autenticado', rota.metodo === 'GET' ? 401 : 0, true);
      if (!resposta.ok) {
        const erro = erroRespostaSchema.safeParse(envelope);
        if (
          !erro.success ||
          (rota.metodo !== 'GET' && statusErroHttp[erro.data.erro.codigo] !== resposta.status)
        )
          throw new Error();
        throw new FalhaApi(erro.data.erro.codigo, resposta.status);
      }
      return sucessoRespostaSchema(rota.saida).parse(envelope).dados;
    } catch (erro) {
      if (erro instanceof FalhaApi) throw erro;
      throw new FalhaApi('servico_indisponivel');
    }
  };
  return {
    consultar: async (paciente) => (await enviar('consultar', {}, paciente)) as RegistroExportacoes,
    registrar: async (paciente, pedido: RegistrarExportacao) =>
      (await enviar('registrar', pedido, paciente, crypto.randomUUID())) as RegistroExportacoes,
    confirmar: async (paciente, entrega: ConfirmarEntrega) =>
      (await enviar('confirmar', entrega, paciente, crypto.randomUUID())) as RegistroExportacoes,
    // FR-033: os bytes do anexo vêm da MESMA rota autorizada de download que a pessoa usaria
    // à mão, uma chamada por arquivo. Não existe terceiro caminho de leitura, nem URL
    // pública, nem URL assinada guardada para depois. O serviço de documentos revalida a
    // identidade antes e depois de cada download e já aplica o teto da sua fatia.
    baixarArquivo: async (paciente, arquivo: ArquivoItemExportacao) => {
      // `anexo_turno` existe no contrato, mas a linha do tempo que alimenta o manifesto
      // ainda não publica essa fonte; recusar é mais honesto que inventar uma rota.
      if (arquivo.origem !== 'documento') throw new FalhaApi('servico_indisponivel');
      const documentos = criarServicoDocumentosHttp(identidadeAtual);
      if (!documentos.baixar) throw new FalhaApi('servico_indisponivel');
      const blob = await documentos.baixar(paciente, arquivo.id);
      const bytes = new Uint8Array(await blob.arrayBuffer()) as Uint8Array<ArrayBuffer>;
      // A rota entrega `application/octet-stream` de propósito; isso não é o tipo real do
      // arquivo, então não serve para nomear nada.
      const tipo = blob.type && blob.type !== 'application/octet-stream' ? blob.type : null;
      return { bytes, mime: tipo };
    },
  };
}
