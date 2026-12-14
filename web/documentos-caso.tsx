import { CATEGORIA_TERMO, termoInterno, termoInternoDisponivel } from './cadastro-guiado.js';
/* Documentos do caso (FR-029 a FR-031), no painel React da ficha. A seção
 * acompanha downloads durante atualizações da lista e descarta o arquivo
 * quando sua resposta chega depois de sair da seção.
 *
 * O que NÃO mudou (VIS-018):
 * - anexos ficam no Google Drive institucional; o anexo que sumiu do Drive continua na
 *   lista, marcado "Não encontrado", com a orientação de regularização;
 * - classificar categoria e confirmar audiência fazem parte de concluir o envio — o botão
 *   só habilita com os dois escolhidos;
 * - família só vê a lista e o botão de baixar, nunca o formulário de envio nem o editor de
 *   metadados;
 * - o protocolo de edição é idêntico: "Conferir resultado" após salvamento incerto
 *   mantém a MESMA chave de idempotência para repetir com segurança, e os campos
 *   continuam desabilitados enquanto o resultado não é confirmado;
 * - o download continua indireto: Blob + link temporário removido logo após o clique, URL
 *   revogada em até 1s OU na desmontagem, o que vier primeiro.
 *
 * Uma gravação bem-sucedida reconstrói a lista a partir da resposta do servidor.
 * O contador `geracao` remonta as linhas e seus editores. O formulário de anexo mantém
 * a própria intenção até confirmar o envio, receber erro definitivo ou ser descartado. */
import { FileText } from 'lucide-react';
import { CabecalhoSecaoFicha } from './cabecalho-secao-ficha.js';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { LoaderCircle } from 'lucide-react';
import { CampoData } from './componentes/ui/campo-data.js';
import { Campo, EnvelopeCampo } from './componentes/ui/campo.js';
import { paraVisivel } from './componentes/ui/data-civil.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { EstadoErro } from './componentes/ui/estado-erro.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import { TAMANHO_MAXIMO_DOCUMENTO } from '../packages/contracts/src/documento-caso.js';
import type {
  AudienciaDocumento,
  DocumentoCaso,
  EstadoDocumento,
} from '../packages/contracts/src/documento-caso.js';
import { FalhaApi, exigeNovoAcesso, mensagemFalha, resultadoIncerto, semPermissao } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import type { ServicoDocumentos } from './servico-documentos-http.js';
import { Formulario, valorDe } from './telas/formulario.js';

const AUDIENCIAS = [
  ['equipe', 'Só a equipe'],
  ['equipe_e_familia', 'Equipe e família'],
] as const;

const ESTADOS_EDICAO = [
  ['disponivel', 'Disponível'],
  ['indisponivel', 'Indisponível'],
  ['removido', 'Removido'],
] as const;

const rotuloAudiencia = (valor: AudienciaDocumento) =>
  AUDIENCIAS.find(([chave]) => chave === valor)?.[1] ?? valor;

const rotuloEstado = (valor: EstadoDocumento) =>
  valor === 'disponivel' ? 'Disponível' : valor === 'indisponivel' ? 'Não encontrado' : 'Removido';

const cartaoDocumento =
  'm-0 grid min-w-0 gap-sistema-3 rounded-superficie bg-sistema-superficie p-sistema-4 shadow-cartao lateral:p-sistema-5';
const campoDocumento = 'mb-0 max-w-formulario';
const textoStatus = 'm-0 max-w-texto text-corpo text-sistema-texto-secundario empty:hidden';
const avisoDocumento =
  'm-0 max-w-texto rounded-sistema-controle border-l-[3px] border-l-aviso-filete bg-aviso-superficie px-sistema-4 py-sistema-3 text-corpo text-aviso-texto';
/* O botão do seletor de arquivo é desenhado como o botão secundário do Sistema: pílula
   com contorno, sem trocar o controle nativo (teclado, leitor de tela e arrastar). */
const seletorArquivo =
  'block w-full min-w-0 max-w-formulario rounded-none border-0 bg-transparent p-0 text-corpo text-sistema-texto-secundario file:me-sistema-3 file:min-h-alvo-toque file:cursor-pointer file:rounded-pilula file:border file:border-solid file:border-sistema-contorno file:bg-sistema-superficie file:px-sistema-4 file:font-sans file:text-controle file:text-sistema-acao focus-visible:outline-sistema-foco focus-visible:[outline-width:var(--espessura-foco)] focus-visible:[outline-offset:var(--recuo-foco)] disabled:text-sistema-desabilitado';

function IndicadorAcao() {
  return (
    <LoaderCircle size={16} className="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
  );
}

/** Data civil do documento no formato que a pessoa lê. */
function dataVisivel(iso: string | undefined): string | undefined {
  return iso ? paraVisivel(iso) || iso : undefined;
}

type EntradaGravar = Parameters<ServicoDocumentos['gravar']>[1];

function FormularioEnvio({
  pacienteId,
  servico,
  obterCategorias,
  alteracaoPendente,
  descartarAcesso,
  aoGravado,
  aoSalvarTermo,
}: {
  pacienteId: string;
  servico: ServicoDocumentos;
  obterCategorias: () => readonly string[];
  alteracaoPendente: (pendente: boolean) => void;
  descartarAcesso: (erro: unknown) => boolean;
  aoGravado: (documentos: DocumentoCaso[]) => void;
  aoSalvarTermo?: (documentos: DocumentoCaso[]) => void;
}) {
  const [faseEnvio, definirFaseEnvio] = useState<'editavel' | 'enviando' | 'incerto'>('editavel');
  const [aviso, definirAviso] = useState('');
  const arquivoRef = useRef<HTMLInputElement>(null);
  const intencaoEnvio = useRef<EntradaGravar | null>(null);
  const focarAposDescarte = useRef(false);
  const categorias = obterCategorias();
  const termoNoGuia = aoSalvarTermo !== undefined;
  const bloqueado = faseEnvio !== 'editavel';

  useLayoutEffect(() => {
    if (faseEnvio === 'editavel' && focarAposDescarte.current) {
      focarAposDescarte.current = false;
      arquivoRef.current?.focus();
    }
  }, [faseEnvio]);

  const marcarPendente = (formulario: HTMLFormElement) => {
    alteracaoPendente(
      Boolean(
        intencaoEnvio.current ||
          arquivoRef.current?.files?.length ||
          ['categoria', 'origem', 'data', 'audiencia'].some((nome) => valorDe(formulario, nome)),
      ),
    );
  };

  const enviar = async (formulario: HTMLFormElement) => {
    if (faseEnvio === 'enviando') return;
    if (!intencaoEnvio.current) {
      if (categorias.length === 0) return;
      const escolhido = arquivoRef.current?.files?.[0];
      if (!escolhido) {
        definirAviso('Escolha um arquivo para anexar.');
        return;
      }
      if (escolhido.size === 0 || escolhido.size > TAMANHO_MAXIMO_DOCUMENTO) {
        definirAviso('Escolha um arquivo de até 4 MiB.');
        return;
      }
      const categoria = termoNoGuia ? CATEGORIA_TERMO : valorDe(formulario, 'categoria');
      const audienciaEscolhida = termoNoGuia ? 'equipe' : valorDe(formulario, 'audiencia');
      const audiencia = AUDIENCIAS.find(([valor]) => valor === audienciaEscolhida)?.[0];
      if (!categorias.includes(categoria) || !audiencia) {
        definirAviso('Classifique o anexo e confirme quem pode vê-lo antes de concluir.');
        return;
      }
      const origem = valorDe(formulario, 'origem').trim();
      const data = valorDe(formulario, 'data');
      intencaoEnvio.current = {
        documento_id: crypto.randomUUID(),
        chave_idempotencia: crypto.randomUUID(),
        versao_esperada: 0,
        metadado: {
          categoria,
          ...(origem ? { origem } : {}),
          ...(data ? { data_documento: data } : {}),
          audiencia,
          estado: 'disponivel',
        },
        // O identificador real vem do Drive, no servidor.
        conteudo: { nome_visivel: escolhido.name, drive_file_id: 'pendente' },
        arquivo: escolhido,
      };
    }

    const reservado = intencaoEnvio.current;
    definirFaseEnvio('enviando');
    definirAviso('Enviando…');
    alteracaoPendente(true);
    try {
      const documentos = await servico.gravar(pacienteId, reservado);
      intencaoEnvio.current = null;
      formulario.reset();
      definirFaseEnvio('editavel');
      const termoConfirmado = documentos.some(
        (documento) =>
          documento.documento_id === reservado.documento_id && termoInternoDisponivel(documento),
      );
      definirAviso(
        termoNoGuia && !termoConfirmado
          ? 'O termo ainda não está disponível. Confira a lista antes de prosseguir.'
          : 'Documento anexado.',
      );
      aoGravado(documentos);
      if (termoConfirmado) aoSalvarTermo?.(documentos);
    } catch (erro) {
      if (descartarAcesso(erro)) return;
      const incerto = resultadoIncerto(erro);
      if (!incerto) intencaoEnvio.current = null;
      flushSync(() => {
        definirFaseEnvio(incerto ? 'incerto' : 'editavel');
        definirAviso(
          incerto
            ? 'O envio pode ter sido concluído. Repita o mesmo envio para confirmar o resultado.'
            : mensagemFalha(erro),
        );
      });
    }
  };

  const descartarTentativa = () => {
    if (faseEnvio !== 'incerto') return;
    intencaoEnvio.current = null;
    arquivoRef.current?.form?.reset();
    alteracaoPendente(false);
    focarAposDescarte.current = true;
    definirFaseEnvio('editavel');
    definirAviso('Tentativa descartada nesta tela. O documento ainda pode ter sido anexado.');
  };

  return (
    <Formulario
      className={`${cartaoDocumento} max-w-none`}
      aoEnviar={(formulario) => void enviar(formulario)}
      onChange={(evento) => marcarPendente(evento.currentTarget)}
      noValidate
    >
      <h2 className="m-0 font-sans text-item">
        {termoNoGuia ? 'Anexar termo assinado' : 'Anexar documento'}
      </h2>
      <EnvelopeCampo id="documento-arquivo" rotulo="Arquivo" className={campoDocumento}>
        <input
          ref={arquivoRef}
          id="documento-arquivo"
          name="arquivo"
          type="file"
          required
          aria-describedby="documento-arquivo-erro"
          className={seletorArquivo}
          disabled={bloqueado}
        />
      </EnvelopeCampo>
      {termoNoGuia ? null : (
        <SelecaoAprimorada
          id="documento-categoria"
          rotulo="Categoria"
          classeEnvelope={campoDocumento}
          name="categoria"
          required
          defaultValue=""
          disabled={bloqueado}
        >
          <option value="">Escolha a categoria</option>
          {categorias.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </SelecaoAprimorada>
      )}
      <Campo
        id="documento-origem"
        name="origem"
        rotulo="Origem (opcional)"
        classeEnvelope={campoDocumento}
        maxLength={120}
        disabled={bloqueado}
      />
      <CampoData
        id="documento-data"
        name="data"
        rotulo="Data do documento (opcional)"
        disabled={bloqueado}
        classeEnvelope={campoDocumento}
      />
      {termoNoGuia ? null : (
        <SelecaoAprimorada
          id="documento-audiencia"
          name="audiencia"
          rotulo="Quem pode ver"
          disabled={bloqueado}
          classeEnvelope={campoDocumento}
          required
          defaultValue=""
        >
          <option value="">Confirme quem pode ver</option>
          {AUDIENCIAS.map(([valor, rotulo]) => (
            <option key={valor} value={valor}>
              {rotulo}
            </option>
          ))}
        </SelecaoAprimorada>
      )}
      <div className="flex flex-wrap gap-sistema-3">
        <Botao
          className="m-0"
          tipo="submit"
          peso="principal"
          disabled={faseEnvio === 'enviando' || (!bloqueado && categorias.length === 0)}
        >
          {faseEnvio === 'incerto'
            ? 'Repetir o mesmo envio'
            : termoNoGuia
              ? 'Anexar e continuar'
              : 'Anexar'}
          {faseEnvio === 'enviando' ? <IndicadorAcao /> : null}
        </Botao>
        {faseEnvio === 'incerto' ? (
          <Botao peso="secundario" aoAtivar={descartarTentativa}>
            Descartar tentativa
          </Botao>
        ) : null}
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` no `<p>` é o gancho que a tela já usa. */}
      <p role="status" className={textoStatus}>
        {!bloqueado && categorias.length === 0
          ? 'Nenhuma categoria de anexo está configurada. A administração define as categorias antes do primeiro envio.'
          : aviso}
      </p>
    </Formulario>
  );
}

function EditorDocumentoCaso({
  documento,
  pacienteId,
  servico,
  obterCategorias,
  alteracaoPendente,
  descartarAcesso,
  aoAtualizarDocumentos,
}: {
  documento: DocumentoCaso;
  pacienteId: string;
  servico: ServicoDocumentos;
  obterCategorias: () => readonly string[];
  alteracaoPendente: (pendente: boolean) => void;
  descartarAcesso: (erro: unknown) => boolean;
  aoAtualizarDocumentos: (documentos: DocumentoCaso[]) => void;
}) {
  const [bloqueado, definirBloqueado] = useState(false);
  const [ocupada, definirOcupada] = useState(false);
  const [conferirVisivel, definirConferirVisivel] = useState(false);
  const [salvarTexto, definirSalvarTexto] = useState('Salvar dados');
  const [aviso, definirAviso] = useState('');
  const pendenteRef = useRef<EntradaGravar | null>(null);
  const categoriasAtuais = obterCategorias();

  const enviar = useCallback(async () => {
    const reservado = pendenteRef.current;
    if (!reservado) return;
    definirOcupada(true);
    definirAviso('Salvando dados…');
    try {
      const atualizados = await servico.gravar(pacienteId, reservado);
      aoAtualizarDocumentos(atualizados);
      alteracaoPendente(false);
    } catch (erro) {
      if (descartarAcesso(erro)) return;
      if (resultadoIncerto(erro)) {
        flushSync(() => {
          definirOcupada(false);
          definirConferirVisivel(true);
          definirSalvarTexto('Repetir mesma alteração');
          definirAviso(
            'A alteração pode ter sido salva. Confira o resultado ou repita a mesma alteração com segurança.',
          );
        });
        alteracaoPendente(true);
        return;
      }
      pendenteRef.current = null;
      flushSync(() => {
        definirOcupada(false);
        definirBloqueado(false);
        definirAviso(
          erro instanceof FalhaApi
            ? mensagemFalha(erro)
            : 'Não foi possível salvar os dados. Tente novamente.',
        );
      });
    }
  }, [pacienteId, servico, descartarAcesso, alteracaoPendente, aoAtualizarDocumentos]);

  const conferirResultado = async () => {
    const reservado = pendenteRef.current;
    if (ocupada || !reservado) return;
    definirOcupada(true);
    definirAviso('Conferindo versão atual…');
    try {
      const atualizados = await servico.consultar(pacienteId);
      const atual = atualizados.find((item) => item.documento_id === documento.documento_id);
      const esperado = reservado.metadado;
      if (
        atual &&
        atual.versao > reservado.versao_esperada &&
        atual.categoria === esperado.categoria &&
        atual.origem === esperado.origem &&
        atual.data_documento === esperado.data_documento &&
        atual.audiencia === esperado.audiencia &&
        atual.estado === esperado.estado
      ) {
        aoAtualizarDocumentos(atualizados);
        alteracaoPendente(false);
      } else {
        flushSync(() => {
          definirOcupada(false);
          definirAviso(
            atual && atual.versao !== reservado.versao_esperada
              ? 'Outra versão está disponível. A alteração pendente foi preservada; repetir verificará o conflito sem substituir a versão atual.'
              : 'A alteração ainda não aparece. Repita a mesma alteração para confirmar o resultado.',
          );
        });
      }
    } catch (erro) {
      if (descartarAcesso(erro)) return;
      flushSync(() => {
        definirOcupada(false);
        definirAviso('Não foi possível conferir. A alteração pendente continua preservada.');
      });
    }
  };

  const aoEnviarFormulario = (formulario: HTMLFormElement) => {
    // A resposta da equipe sempre traz o identificador do arquivo; só a da família o omite.
    const driveFileId = documento.drive_file_id;
    if (ocupada || driveFileId === undefined) return;
    flushSync(() => definirBloqueado(true));
    alteracaoPendente(true);
    pendenteRef.current ??= {
      documento_id: documento.documento_id,
      versao_esperada: documento.versao,
      chave_idempotencia: crypto.randomUUID(),
      metadado: {
        categoria: (formulario.elements.namedItem('categoria') as HTMLSelectElement).value.trim(),
        ...((formulario.elements.namedItem('origem') as HTMLInputElement).value.trim()
          ? { origem: (formulario.elements.namedItem('origem') as HTMLInputElement).value.trim() }
          : {}),
        ...((formulario.elements.namedItem('data') as HTMLInputElement).value
          ? { data_documento: (formulario.elements.namedItem('data') as HTMLInputElement).value }
          : {}),
        audiencia: (formulario.elements.namedItem('audiencia') as HTMLSelectElement)
          .value as DocumentoCaso['audiencia'],
        estado: (formulario.elements.namedItem('estado') as HTMLSelectElement)
          .value as DocumentoCaso['estado'],
      },
      conteudo: {
        nome_visivel: documento.nome_visivel,
        drive_file_id: driveFileId,
        ...(documento.descricao === undefined ? {} : { descricao: documento.descricao }),
      },
    };
    void enviar();
  };

  return (
    <details className="min-w-0">
      <summary className="w-fit cursor-pointer py-sistema-2 text-controle text-sistema-acao">
        Editar dados do documento
      </summary>
      <Formulario
        className="m-0 mt-sistema-2 grid min-w-0 max-w-none gap-sistema-3 rounded-none bg-transparent p-0"
        aoEnviar={aoEnviarFormulario}
        noValidate
      >
        <SelecaoAprimorada
          id={`documento-${documento.documento_id}-categoria`}
          rotulo="Categoria"
          classeEnvelope={campoDocumento}
          name="categoria"
          required
          disabled={bloqueado}
          defaultValue={documento.categoria}
        >
          {!categoriasAtuais.includes(documento.categoria) ? (
            <option value={documento.categoria}>
              {`${documento.categoria} (categoria anterior, preservada)`}
            </option>
          ) : null}
          {categoriasAtuais.map((nome) => (
            <option key={nome} value={nome}>
              {nome}
            </option>
          ))}
        </SelecaoAprimorada>
        <Campo
          id={`documento-${documento.documento_id}-origem`}
          name="origem"
          rotulo="Origem (opcional)"
          classeEnvelope={campoDocumento}
          maxLength={120}
          disabled={bloqueado}
          defaultValue={documento.origem ?? ''}
        />
        <CampoData
          id={`documento-${documento.documento_id}-data`}
          name="data"
          rotulo="Data do documento (opcional)"
          classeEnvelope={campoDocumento}
          disabled={bloqueado}
          defaultValue={documento.data_documento ?? ''}
        />
        <SelecaoAprimorada
          id={`documento-${documento.documento_id}-audiencia`}
          rotulo="Quem pode ver"
          classeEnvelope={campoDocumento}
          name="audiencia"
          disabled={bloqueado}
          defaultValue={documento.audiencia}
        >
          {AUDIENCIAS.map(([valor, rotulo]) => (
            <option key={valor} value={valor}>
              {rotulo}
            </option>
          ))}
        </SelecaoAprimorada>
        <SelecaoAprimorada
          id={`documento-${documento.documento_id}-estado`}
          rotulo="Estado do arquivo"
          classeEnvelope={campoDocumento}
          name="estado"
          disabled={bloqueado}
          defaultValue={documento.estado}
        >
          {ESTADOS_EDICAO.map(([valor, texto]) => (
            <option key={valor} value={valor}>
              {texto}
            </option>
          ))}
        </SelecaoAprimorada>
        <p className="m-0 max-w-texto text-meta text-sistema-texto-secundario">
          Alterar dados mantém o arquivo e o histórico. Removido oculta o acesso pelo app; não
          exclui o arquivo do Drive.
        </p>
        <div className="flex min-w-0 flex-wrap items-center gap-sistema-3">
          <Botao className="m-0" tipo="submit" peso="principal" disabled={ocupada}>
            {salvarTexto}
            {ocupada ? <IndicadorAcao /> : null}
          </Botao>
          <Botao
            className="m-0"
            peso="secundario"
            hidden={!conferirVisivel}
            disabled={ocupada}
            aoAtivar={() => void conferirResultado()}
          >
            Conferir resultado
            {ocupada ? <IndicadorAcao /> : null}
          </Botao>
        </div>
        {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
        <p role="status" className={textoStatus}>
          {aviso}
        </p>
      </Formulario>
    </details>
  );
}

type EstadoDownload = { ocupado: boolean; feedback: string };

function LinhaDocumento({
  documento,
  pacienteId,
  servico,
  obterCategorias,
  alteracaoPendente,
  ehFamilia,
  podeEditar,
  estadoDownload,
  aoBaixar,
  aoAtualizarDocumentos,
  descartarAcesso,
}: {
  documento: DocumentoCaso;
  pacienteId: string;
  servico: ServicoDocumentos;
  obterCategorias: () => readonly string[];
  alteracaoPendente: (pendente: boolean) => void;
  ehFamilia: boolean;
  podeEditar: boolean;
  estadoDownload?: EstadoDownload;
  aoBaixar: (documento: DocumentoCaso) => void;
  aoAtualizarDocumentos: (documentos: DocumentoCaso[]) => void;
  descartarAcesso: (erro: unknown) => boolean;
}) {
  const detalhe = [
    documento.categoria,
    documento.origem,
    dataVisivel(documento.data_documento),
    rotuloAudiencia(documento.audiencia),
    `versão ${documento.versao}`,
  ]
    .filter((parte): parte is string => typeof parte === 'string' && parte.length > 0)
    .join(' · ');

  return (
    <li
      className={cartaoDocumento}
      data-estado={documento.estado}
      data-documento-caso={documento.documento_id}
      tabIndex={-1}
    >
      <div className="grid min-w-0 justify-items-start gap-sistema-2">
        <p className="m-0 max-w-full font-sans text-item wrap-anywhere">{documento.nome_visivel}</p>
        <MarcaEstado tom={documento.estado === 'disponivel' ? 'padrao' : 'suave'}>
          {rotuloEstado(documento.estado)}
        </MarcaEstado>
        <p className="m-0 max-w-texto text-meta text-sistema-texto-secundario wrap-anywhere">
          {detalhe}
        </p>
      </div>
      {documento.estado === 'disponivel' && servico.baixar ? (
        <div className="flex min-w-0 flex-wrap items-center gap-sistema-3">
          <Botao
            className="m-0"
            peso="secundario"
            rotuloLeitura={`Baixar ${documento.nome_visivel}`}
            disabled={estadoDownload?.ocupado}
            aoAtivar={() => aoBaixar(documento)}
          >
            Baixar
            {estadoDownload?.ocupado ? <IndicadorAcao /> : null}
          </Botao>
          {/* biome-ignore lint/a11y/useSemanticElements: anuncia o andamento do download. */}
          <p role="status" className={textoStatus}>
            {estadoDownload?.feedback}
          </p>
        </div>
      ) : null}
      {podeEditar ? (
        <EditorDocumentoCaso
          documento={documento}
          pacienteId={pacienteId}
          servico={servico}
          obterCategorias={obterCategorias}
          alteracaoPendente={alteracaoPendente}
          descartarAcesso={descartarAcesso}
          aoAtualizarDocumentos={aoAtualizarDocumentos}
        />
      ) : null}
      {!ehFamilia && documento.compartilhamento ? (
        <p className={avisoDocumento}>
          {documento.compartilhamento === 'divergente'
            ? 'Pendência: compartilhamento no Drive incompatível com a audiência. Coordenação deve revisar na origem.'
            : documento.compartilhamento === 'indisponivel'
              ? 'Pendência: não foi possível conferir compartilhamento no Drive.'
              : 'Pendência: coordenação deve conferir destinatários do Drive com a audiência do caso.'}
        </p>
      ) : null}
      {documento.estado === 'indisponivel' ? (
        <p className={avisoDocumento}>
          Este arquivo não foi encontrado no Drive da Francescato. Procure a administração para
          regularizar antes de contar com ele.
        </p>
      ) : null}
    </li>
  );
}

function ListaDocumentos(props: {
  documentos: readonly DocumentoCaso[];
  pacienteId: string;
  servico: ServicoDocumentos;
  obterCategorias: () => readonly string[];
  alteracaoPendente: (pendente: boolean) => void;
  ehFamilia: boolean;
  podeEditar: boolean;
  downloads: ReadonlyMap<string, EstadoDownload>;
  aoBaixar: (documento: DocumentoCaso) => void;
  aoAtualizarDocumentos: (documentos: DocumentoCaso[]) => void;
  descartarAcesso: (erro: unknown) => boolean;
}) {
  if (!props.documentos.length)
    return <EstadoVazio titulo="Nenhum documento anexado a este caso ainda." />;
  return (
    <ul className="m-0 grid min-w-0 list-none gap-sistema-4 p-0">
      {props.documentos.map((documento) => (
        <LinhaDocumento
          key={documento.documento_id}
          documento={documento}
          estadoDownload={props.downloads.get(documento.documento_id)}
          {...props}
        />
      ))}
    </ul>
  );
}

/** FR-029 a FR-031: anexos do caso guardados no Google Drive institucional. */
export function TelaDocumentosCaso({
  pacienteId,
  servico,
  obterCategorias,
  acessoPerdido,
  alteracaoPendente,
  ehFamilia,
  focarEnvio = false,
  destacarDocumento,
  categoriasProntas,
  aoSalvarTermo,
}: {
  pacienteId: string;
  servico: ServicoDocumentos;
  obterCategorias: () => readonly string[];
  acessoPerdido: (erro: unknown) => void;
  alteracaoPendente: (pendente: boolean) => void;
  ehFamilia: boolean;
  focarEnvio?: boolean;
  destacarDocumento?: string;
  categoriasProntas?: Promise<void>;
  aoSalvarTermo?: (documentos: DocumentoCaso[]) => void;
}) {
  const [catalogo, definirCatalogo] = useState<{
    pedido: Promise<void>;
    estado: 'pronto' | 'erro';
  }>();
  const estadoCatalogo = !categoriasProntas
    ? 'pronto'
    : catalogo?.pedido === categoriasProntas
      ? catalogo.estado
      : 'carregando';
  const podeEditar = !ehFamilia && estadoCatalogo === 'pronto';
  const termoNoGuia = aoSalvarTermo !== undefined;
  const [fase, definirFase] = useState<'carregando' | 'pronta' | 'erro'>('carregando');
  const [erroCarregamento, definirErroCarregamento] = useState<unknown>(null);
  const [documentos, definirDocumentos] = useState<DocumentoCaso[]>([]);
  const [geracao, definirGeracao] = useState(0);
  const [tentativaLista, definirTentativaLista] = useState(0);
  const [descartada, definirDescartada] = useState(false);
  const envelopeRef = useRef<HTMLElement>(null);
  const destaque = useRef(destacarDocumento);
  useEffect(() => {
    if (fase !== 'pronta' || !destaque.current) return;
    const item = envelopeRef.current?.querySelector<HTMLElement>(
      `[data-documento-caso="${CSS.escape(destaque.current)}"]`,
    );
    destaque.current = undefined;
    item?.focus();
  }, [fase]);
  const focoInicialEnvio = useRef(focarEnvio);
  const [downloads, definirDownloads] = useState<ReadonlyMap<string, EstadoDownload>>(new Map());
  const ativos = useRef(new Set<string>());
  const urlsBaixadas = useRef(new Set<string>());
  const secaoAtiva = useRef(false);
  const acessoPerdidoRef = useRef(acessoPerdido);
  acessoPerdidoRef.current = acessoPerdido;
  const pendenciasLocais = useRef({ envio: false, edicao: false });
  const alteracaoPendenteRef = useRef(alteracaoPendente);
  alteracaoPendenteRef.current = alteracaoPendente;
  const servicoRef = useRef(servico);
  servicoRef.current = servico;

  const marcarPendenciaEnvio = (pendente: boolean) => {
    pendenciasLocais.current.envio = pendente;
    alteracaoPendente(pendente || pendenciasLocais.current.edicao);
  };
  const marcarPendenciaEdicao = (pendente: boolean) => {
    pendenciasLocais.current.edicao = pendente;
    alteracaoPendente(pendente || pendenciasLocais.current.envio);
  };

  useEffect(() => {
    if (ehFamilia || !categoriasProntas) return;
    let valido = true;
    void categoriasProntas.then(
      () => {
        if (valido) definirCatalogo({ pedido: categoriasProntas, estado: 'pronto' });
      },
      () => {
        if (valido) definirCatalogo({ pedido: categoriasProntas, estado: 'erro' });
      },
    );
    return () => {
      valido = false;
    };
  }, [categoriasProntas, ehFamilia]);

  useLayoutEffect(() => {
    if (!podeEditar || fase !== 'pronta' || !focoInicialEnvio.current) return;
    focoInicialEnvio.current = false;
    if (document.activeElement === document.body || document.activeElement?.id === 'ficha-title')
      envelopeRef.current?.querySelector<HTMLInputElement>('#documento-arquivo')?.focus();
  }, [podeEditar, fase]);

  const descartarAcesso = useCallback((erro: unknown): boolean => {
    if (!exigeNovoAcesso(erro)) return false;
    secaoAtiva.current = false;
    flushSync(() => definirDescartada(true));
    acessoPerdidoRef.current(erro);
    return true;
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a tentativa só existe para repetir a leitura após o erro.
  useEffect(() => {
    let valida = true;
    servicoRef.current
      .consultar(pacienteId)
      .then((lista) => {
        if (!valida) return;
        flushSync(() => {
          definirDocumentos(lista);
          definirGeracao((atual) => atual + 1);
          definirFase('pronta');
        });
      })
      .catch((erro: unknown) => {
        if (!valida || descartarAcesso(erro)) return;
        flushSync(() => {
          definirErroCarregamento(erro);
          definirFase('erro');
        });
      });
    return () => {
      valida = false;
    };
  }, [pacienteId, descartarAcesso, tentativaLista]);

  useLayoutEffect(() => {
    secaoAtiva.current = true;
    return () => {
      secaoAtiva.current = false;
      for (const url of urlsBaixadas.current) URL.revokeObjectURL(url);
      urlsBaixadas.current.clear();
      alteracaoPendenteRef.current(false);
    };
  }, []);

  async function baixarDocumento(documento: DocumentoCaso) {
    const id = documento.documento_id;
    const baixar = servico.baixar;
    if (!baixar || !secaoAtiva.current || ativos.current.has(id)) return;
    const atualizar = (ocupado: boolean, feedback: string) => {
      definirDownloads((anteriores) => new Map(anteriores).set(id, { ocupado, feedback }));
    };
    ativos.current.add(id);
    atualizar(true, 'Preparando arquivo…');
    try {
      const blob = await baixar(pacienteId, id);
      if (!secaoAtiva.current) return;
      const url = URL.createObjectURL(blob);
      urlsBaixadas.current.add(url);
      const link = document.createElement('a');
      link.href = url;
      link.download =
        documento.nome_visivel.replace(/[\p{C}/\\"<>:|?*]/gu, '_').slice(0, 180) || 'documento';
      link.hidden = true;
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => {
          if (urlsBaixadas.current.delete(url)) URL.revokeObjectURL(url);
        }, 1000);
      }
      atualizar(false, 'Arquivo enviado ao navegador para download. Confira seus downloads.');
    } catch (erro) {
      if (!secaoAtiva.current) {
        if (exigeNovoAcesso(erro) && !semPermissao(erro)) acessoPerdidoRef.current(erro);
        return;
      }
      if (descartarAcesso(erro)) return;
      atualizar(
        false,
        erro instanceof FalhaApi
          ? mensagemFalha(erro)
          : 'Não foi possível baixar o arquivo. Tente novamente.',
      );
    } finally {
      ativos.current.delete(id);
    }
  }

  const aoAtualizarDocumentos = useCallback((novos: DocumentoCaso[]) => {
    flushSync(() => {
      definirDocumentos(novos);
      definirGeracao((atual) => atual + 1);
    });
  }, []);

  if (descartada) return null;

  if (fase === 'carregando')
    return (
      <div className="grid min-w-0 gap-sistema-4">
        <Esqueleto ocupado />
        {/* biome-ignore lint/a11y/useSemanticElements: idem anamnese.tsx. */}
        <p role="status" className={textoStatus}>
          Carregando documentos…
        </p>
      </div>
    );

  if (fase === 'erro')
    return (
      <EstadoErro
        titulo={
          erroCarregamento instanceof FalhaApi
            ? mensagemFalha(erroCarregamento)
            : 'Não foi possível carregar os documentos. Tente novamente.'
        }
        texto="A lista não foi carregada. Isto não quer dizer que não haja documentos."
        acao={
          <Botao
            peso="secundario"
            aoAtivar={() => {
              definirFase('carregando');
              definirTentativaLista((valor) => valor + 1);
            }}
          >
            Tentar novamente
          </Botao>
        }
      />
    );

  return (
    <section ref={envelopeRef} className="grid min-w-0 gap-sistema-4 lateral:gap-sistema-5">
      {!ehFamilia && !termoNoGuia ? (
        <CabecalhoSecaoFicha icone={FileText} titulo="Documentos" />
      ) : null}
      {!ehFamilia && estadoCatalogo !== 'pronto' ? (
        <output className={textoStatus}>
          {estadoCatalogo === 'carregando'
            ? 'Carregando categorias de documento…'
            : 'Não foi possível carregar as categorias de documento.'}
        </output>
      ) : null}
      <div className={!ehFamilia && podeEditar ? 'ficha-secao-colunas' : 'grid min-w-0'}>
        <ListaDocumentos
          key={`lista-${geracao}`}
          documentos={termoNoGuia ? documentos.filter(termoInterno) : documentos}
          pacienteId={pacienteId}
          servico={servico}
          obterCategorias={obterCategorias}
          alteracaoPendente={marcarPendenciaEdicao}
          podeEditar={podeEditar && !termoNoGuia}
          ehFamilia={ehFamilia}
          downloads={downloads}
          aoBaixar={(documento) => void baixarDocumento(documento)}
          aoAtualizarDocumentos={aoAtualizarDocumentos}
          descartarAcesso={descartarAcesso}
        />
        {podeEditar ? (
          <FormularioEnvio
            key={pacienteId}
            pacienteId={pacienteId}
            servico={servico}
            obterCategorias={
              termoNoGuia
                ? () => obterCategorias().filter((categoria) => categoria === CATEGORIA_TERMO)
                : obterCategorias
            }
            aoSalvarTermo={aoSalvarTermo}
            alteracaoPendente={marcarPendenciaEnvio}
            descartarAcesso={descartarAcesso}
            aoGravado={(novos) => {
              // O sucesso substitui a lista e seus editores, encerrando os rascunhos de edição.
              pendenciasLocais.current.edicao = false;
              marcarPendenciaEnvio(false);
              aoAtualizarDocumentos(novos);
            }}
          />
        ) : null}
      </div>
    </section>
  );
}
