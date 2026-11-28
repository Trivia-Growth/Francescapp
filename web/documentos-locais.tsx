/* Metadados fictícios de documentos, compostos pela demonstração local a cada
 * abertura da prévia. O armazenamento de anexos e a autorização pertencem à
 * integração institucional fora da demonstração. */
import { useState } from 'react';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { Formulario } from './telas/formulario.js';

export type DocumentoLocal = { nome: string; categoria: string; metadados?: string };

type Anexo = { id: string; name: string; size: number };

export type DadosDocumentosLocais = {
  documentos: DocumentoLocal[];
  anexos?: Anexo[];
  aoAnexar?: (arquivo: File) => Promise<Anexo>;
  urlAnexo?: (id: string) => string;
  aoRegistrar: (documento: DocumentoLocal) => Promise<void>;
};

export function TelaDocumentosLocais({ dados }: { dados: DadosDocumentosLocais }) {
  const [documentos, definirDocumentos] = useState<DocumentoLocal[]>(() => [...dados.documentos]);
  const [mensagem, definirMensagem] = useState('');
  const [enviando, definirEnviando] = useState(false);

  const [anexos, definirAnexos] = useState<Anexo[]>(() => [...(dados.anexos ?? [])]);
  const [statusAnexo, definirStatusAnexo] = useState('');
  const [anexando, definirAnexando] = useState(false);

  async function aoEnviarDocumento(formulario: HTMLFormElement) {
    const nome =
      (formulario.elements.namedItem('nome') as HTMLInputElement | null)?.value.trim() ?? '';
    const categoria =
      (formulario.elements.namedItem('categoria') as HTMLInputElement | null)?.value.trim() ?? '';
    if (!nome || !categoria) {
      definirMensagem('Informe nome e categoria.');
      return;
    }
    const metadadosLimpos =
      (formulario.elements.namedItem('metadados') as HTMLInputElement | null)?.value.trim() ?? '';
    const documento: DocumentoLocal = {
      nome,
      categoria,
      ...(metadadosLimpos ? { metadados: metadadosLimpos } : {}),
    };
    if (dados.documentos.length >= 100) {
      definirMensagem('Limite de 100 documentos nesta prévia.');
      return;
    }
    definirEnviando(true);
    definirMensagem('Guardando documento…');
    try {
      await dados.aoRegistrar(documento);
    } catch {
      definirMensagem(
        'Não foi possível guardar. O rascunho foi preservado; confira a conexão ou reabra a prévia se houve alteração em outra aba.',
      );
      definirEnviando(false);
      return;
    }
    definirEnviando(false);
    dados.documentos.push(documento);
    formulario.reset();
    definirMensagem('Documento registrado nesta prévia.');
    definirDocumentos([...dados.documentos]);
  }

  async function aoEnviarAnexo(formulario: HTMLFormElement) {
    const campo = formulario.elements.namedItem('arquivo') as HTMLInputElement | null;
    const selecionado = campo?.files?.[0];
    if (!selecionado) return;
    if (selecionado.size > 2 * 1024 * 1024 || selecionado.size === 0) {
      definirStatusAnexo('Escolha um arquivo não vazio de até 2 MB.');
      return;
    }
    definirAnexando(true);
    definirStatusAnexo('Anexando…');
    try {
      const anexo = await dados.aoAnexar?.(selecionado);
      if (anexo) dados.anexos?.push(anexo);
      formulario.reset();
      definirAnexando(false);
      definirStatusAnexo('Arquivo fictício anexado.');
      definirAnexos([...(dados.anexos ?? [])]);
    } catch {
      definirAnexando(false);
      definirStatusAnexo('Não foi possível anexar. Confira tipo, tamanho, sessão e conexão local.');
    }
  }

  return (
    <div className="grid min-w-0 gap-sistema-5">
      <section
        className="grid min-w-0 content-start gap-sistema-4 rounded-superficie border border-sistema-divisor bg-sistema-superficie p-sistema-4 md:p-sistema-5"
        aria-label="Documentos fictícios"
      >
        <Formulario
          aoEnviar={(formulario) => void aoEnviarDocumento(formulario)}
          noValidate
          className="grid min-w-0 max-w-formulario gap-sistema-4"
        >
          <Campo
            id="documento-nome"
            name="nome"
            rotulo="Nome"
            required
            maxLength={200}
            disabled={enviando}
            classeEnvelope="mb-0"
          />
          <Campo
            id="documento-categoria"
            name="categoria"
            rotulo="Categoria"
            required
            maxLength={200}
            disabled={enviando}
            classeEnvelope="mb-0"
          />
          <Campo
            id="documento-metadados"
            name="metadados"
            rotulo="Metadados (opcional)"
            disabled={enviando}
            classeEnvelope="mb-0"
          />
          <div className="flex flex-wrap gap-sistema-3">
            <Botao tipo="submit" peso="principal" disabled={enviando}>
              Registrar documento
            </Botao>
          </div>
        </Formulario>
        {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` no `<p>` é o gancho que a prévia já usa. */}
        <p role="status" className="m-0 text-corpo empty:hidden">
          {mensagem}
        </p>
        <ul className="m-0 grid gap-sistema-1 pl-sistema-5 text-corpo wrap-anywhere">
          {documentos.length ? (
            documentos.map((documento, indice) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: prévia local fictícia, sem id estável vindo do servidor.
              <li key={indice}>
                {`${documento.nome} · ${documento.categoria}${
                  documento.metadados ? ` · ${documento.metadados}` : ''
                }`}
              </li>
            ))
          ) : (
            <li>Nenhum documento registrado nesta prévia.</li>
          )}
        </ul>
      </section>
      {dados.anexos && dados.aoAnexar && dados.urlAnexo ? (
        <section
          className="grid min-w-0 content-start gap-sistema-4 rounded-superficie border border-sistema-divisor bg-sistema-superficie p-sistema-4 md:p-sistema-5"
          aria-labelledby="arquivos-ficticios-titulo"
        >
          <h2 id="arquivos-ficticios-titulo" className="m-0 font-sans text-secao">
            Arquivos fictícios
          </h2>
          <p className="m-0 text-corpo">
            PDF, PNG, JPEG ou TXT, até 2 MB. Use somente arquivos fictícios.
          </p>
          <Formulario
            aoEnviar={(formulario) => void aoEnviarAnexo(formulario)}
            noValidate
            className="grid min-w-0 max-w-formulario gap-sistema-4"
          >
            <label className="grid min-w-0 gap-sistema-2 text-controle">
              Selecionar arquivo fictício
              <input
                type="file"
                name="arquivo"
                accept=".pdf,.png,.jpg,.jpeg,.txt"
                required
                disabled={anexando}
                className="block min-h-0 w-full min-w-0 rounded-none border-0 bg-transparent p-0 font-sans text-corpo font-normal text-sistema-texto file:mr-sistema-3 file:min-h-alvo-toque file:cursor-pointer file:rounded-pilula file:border file:border-solid file:border-sistema-contorno file:bg-sistema-superficie file:px-sistema-4 file:font-sans file:text-controle file:text-sistema-acao"
              />
            </label>
            <div className="flex flex-wrap gap-sistema-3">
              <Botao tipo="submit" peso="secundario" disabled={anexando}>
                Anexar arquivo
              </Botao>
            </div>
          </Formulario>
          {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
          <p role="status" className="m-0 text-corpo empty:hidden">
            {statusAnexo}
          </p>
          <ul className="m-0 grid gap-sistema-1 pl-sistema-5 text-corpo wrap-anywhere">
            {anexos.length ? (
              anexos.map((anexo) => (
                <li key={anexo.id}>
                  <a
                    href={dados.urlAnexo?.(anexo.id) ?? ''}
                    className="text-sistema-acao underline underline-offset-[0.2em]"
                  >
                    {`${anexo.name} (${anexo.size} bytes) — baixar`}
                  </a>
                </li>
              ))
            ) : (
              <li>Nenhum arquivo anexado.</li>
            )}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
