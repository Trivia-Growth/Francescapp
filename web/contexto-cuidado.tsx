import { rotuloExibicao } from './rotulo-exibicao.js';
/* Contexto do cuidado (FR-005), no painel React da ficha.
 *
 * Migrado junto com `rede-cuidado.tsx` e o hospedeiro `editor-documento-paciente.ts`: os
 * três formavam um conjunto host/corpo em DOM imperativo, e migrar um corpo sem o
 * hospedeiro deixaria o hospedeiro por baixo — trabalho negativo. O hospedeiro virou um
 * HOOK (`usarEditorDocumentoPaciente`) que concentra só a máquina de consulta/salvamento;
 * cada tela passou a ser um componente autocontido, como `anamnese.tsx` e
 * `acessos-administracao.tsx`.
 *
 * O que NÃO mudou (VIS-018): as seis categorias do requisito e seus rótulos/ajuda, o
 * vínculo opcional com objetivos do plano (sem conceder acesso), a preservação de vínculos
 * cujo objetivo não tem caixa na tela (arquivado, de outra página, ou lista não carregada),
 * a paginação de objetivos com guarda de cursor repetido, a recusa de elemento em branco,
 * e o aviso de conflito de versão sem perder o rascunho.
 *
 * Os campos continuam NÃO controlados — o DOM é quem tem o valor — pela mesma razão de
 * `anamnese.tsx`: `coletar()` lê o formulário no envio, e os testes atribuem `.value` e
 * `.checked` crus antes de disparar `submit`. */
import { CalendarRange } from 'lucide-react';
import { CabecalhoSecaoFicha } from './cabecalho-secao-ficha.js';
import { LoaderCircle } from 'lucide-react';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  CATEGORIAS_CONTEXTO,
  type CategoriaContexto,
  type ElementoContexto,
} from '../packages/contracts/src/contexto-cuidado.js';
import { mensagemFalha } from './api.js';
import {
  type ColetaEditorDocumento,
  usarEditorDocumentoPaciente,
} from './editor-documento-paciente.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { ConfirmacaoGravacao } from './componentes/ui/confirmacao-gravacao.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { EstadoErro } from './componentes/ui/estado-erro.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import type { ServicoDocumentoPaciente } from './servico-documento-paciente-http.js';
import { Formulario } from './telas/formulario.js';

/** FR-005: rótulos em português do usuário, na ordem em que o requisito os lista. */
const ROTULOS: Record<CategoriaContexto, string> = {
  rotina: 'Rotina',
  recursos: 'Recursos',
  barreiras: 'Barreiras',
  preferencias: 'Preferências',
  pontos_fortes: 'Pontos fortes',
  importante_para_paciente: 'O que a pessoa considera importante',
};

const PERGUNTAS: Record<CategoriaContexto, string> = {
  rotina: 'Como é o dia a dia?',
  recursos: 'Que apoio está disponível?',
  barreiras: 'O que dificulta o cuidado?',
  preferencias: 'Como a pessoa prefere receber cuidados?',
  pontos_fortes: 'Quais são os pontos fortes da pessoa?',
  importante_para_paciente: 'O que mais importa para a pessoa?',
};

const AJUDA: Record<CategoriaContexto, string> = {
  rotina: 'Como são os dias da pessoa acompanhada: horários, hábitos e compromissos fixos.',
  recursos: 'O que já apoia o cuidado: pessoas, serviços, benefícios, equipamentos.',
  barreiras: 'O que dificulta o cuidado: distância, custo, falta de apoio, saúde.',
  preferencias: 'Como a pessoa prefere receber cuidados e informações.',
  pontos_fortes: 'Capacidades e qualidades da pessoa acompanhada que o cuidado pode usar.',
  importante_para_paciente: 'O que a própria pessoa diz que mais importa para ela.',
};

export type ObjetivoDisponivel = { id: string; titulo: string };
export type ConsultaObjetivosContexto = (
  pacienteId: string,
  cursor?: string,
) => Promise<{ itens: ObjetivoDisponivel[]; proximo_cursor: string | null }>;
export type ServicoContextoCuidado = ServicoDocumentoPaciente<ElementoContexto[]>;

function idCampo(id: string): string {
  return `contexto-${id}`;
}

function IndicadorAcao() {
  return (
    <LoaderCircle size={16} className="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
  );
}

type LinhaLocal = {
  id: string;
  categoria: CategoriaContexto;
  descricaoInicial: string;
  objetivosOriginais: readonly string[];
};

function LinhaContexto({
  linha,
  disponiveis,
  aoRemover,
}: {
  linha: LinhaLocal;
  disponiveis: ReadonlyMap<string, ObjetivoDisponivel>;
  aoRemover: () => void;
}) {
  const [nomeAtual, definirNomeAtual] = useState(linha.descricaoInicial);
  const exibidos = [...disponiveis.values()];
  const preservados = linha.objetivosOriginais.filter((id) => !disponiveis.has(id));
  return (
    <li className="grid min-w-0 gap-sistema-3 border-t border-sistema-contorno pt-sistema-3">
      <AreaTexto
        id={idCampo(linha.id)}
        rotulo="Descrição"
        classeEnvelope="mb-0 max-w-formulario"
        linhas={3}
        maxLength={2000}
        defaultValue={linha.descricaoInicial}
        placeholder={AJUDA[linha.categoria]}
        onInput={(evento) => definirNomeAtual(evento.currentTarget.value)}
      />
      <fieldset
        className="m-0 grid min-w-0 max-w-formulario gap-sistema-1 border-0 p-0"
        hidden={exibidos.length === 0}
      >
        <legend className="sr-only">Objetivos do plano relacionados</legend>
        <p className="m-0 text-controle" aria-hidden="true">
          Objetivos do plano relacionados
        </p>
        {exibidos.map((objetivo) => (
          <label
            key={objetivo.id}
            className="m-0 flex min-h-alvo-toque min-w-0 flex-nowrap items-center justify-start gap-sistema-2 wrap-anywhere text-controle"
          >
            <input
              type="checkbox"
              className="size-5 min-h-5 shrink-0 p-0 accent-sistema-acao"
              data-linha={linha.id}
              value={objetivo.id}
              defaultChecked={linha.objetivosOriginais.includes(objetivo.id)}
            />{' '}
            {rotuloExibicao(objetivo.titulo)}
          </label>
        ))}
      </fieldset>
      <p
        className="m-0 max-w-texto text-meta text-sistema-texto-secundario"
        hidden={preservados.length === 0}
      >
        {preservados.length
          ? `${preservados.length} objetivo(s) vinculado(s) fora desta lista continuam guardados.`
          : ''}
      </p>
      <Botao
        className="m-0 justify-self-start"
        peso="discreto"
        rotuloLeitura={`Remover de ${ROTULOS[linha.categoria].toLowerCase()}: ${
          nomeAtual.trim() || 'elemento em branco'
        }`}
        aoAtivar={aoRemover}
      >
        Remover
      </Botao>
    </li>
  );
}

export type RefCorpoDocumento<T> = { coletar(): ColetaEditorDocumento<T> };

type PropsCorpoContextoCuidado = {
  lendo: boolean;
  conteudo: ElementoContexto[] | null;
  objetivosIniciais: readonly ObjetivoDisponivel[];
  consultarObjetivos?: ConsultaObjetivosContexto;
  pacienteId: string;
  bloqueado: boolean;
  aoAlterar: () => void;
  descartarAcesso: (erro: unknown) => boolean;
};

const CorpoContextoCuidado = forwardRef<
  RefCorpoDocumento<ElementoContexto[]>,
  PropsCorpoContextoCuidado
>(function CorpoContextoCuidado(
  {
    conteudo,
    lendo,
    objetivosIniciais,
    consultarObjetivos,
    pacienteId,
    bloqueado,
    aoAlterar,
    descartarAcesso,
  },
  ref,
) {
  const [linhas, definirLinhas] = useState<LinhaLocal[]>(() =>
    (conteudo ?? []).map((item) => ({
      id: item.id,
      categoria: item.categoria,
      descricaoInicial: item.descricao,
      objetivosOriginais: item.objetivos,
    })),
  );
  const [disponiveis, definirDisponiveis] = useState<Map<string, ObjetivoDisponivel>>(
    () => new Map(objetivosIniciais.map((objetivo) => [objetivo.id, objetivo])),
  );
  const [avisoObjetivos, definirAvisoObjetivos] = useState('Carregando objetivos do plano…');
  const [carregarMaisVisivel, definirCarregarMaisVisivel] = useState(false);
  const [carregarMaisTexto, definirCarregarMaisTexto] = useState('Carregar mais objetivos');
  const [carregandoObjetivos, definirCarregandoObjetivos] = useState(false);
  const cursorRef = useRef<string | undefined>(undefined);
  const terminouRef = useRef(false);
  const cursoresRef = useRef<Set<string>>(new Set());
  const carregandoRef = useRef(false);
  const envelope = useRef<HTMLDivElement>(null);
  const focoPendenteRef = useRef<string | null>(null);

  const carregarObjetivos = useCallback(async () => {
    if (!consultarObjetivos || carregandoRef.current || terminouRef.current) return;
    carregandoRef.current = true;
    definirCarregandoObjetivos(true);
    definirAvisoObjetivos('Carregando objetivos do plano…');
    try {
      const pagina = await consultarObjetivos(pacienteId, cursorRef.current);
      if (
        pagina.proximo_cursor &&
        (pagina.proximo_cursor === cursorRef.current ||
          cursoresRef.current.has(pagina.proximo_cursor))
      )
        throw new Error('Cursor repetido.');
      let tamanhoFinal = 0;
      flushSync(() => {
        definirDisponiveis((atual) => {
          const proximo = new Map(atual);
          for (const item of pagina.itens) proximo.set(item.id, item);
          tamanhoFinal = proximo.size;
          return proximo;
        });
      });
      if (cursorRef.current) cursoresRef.current.add(cursorRef.current);
      cursorRef.current = pagina.proximo_cursor ?? undefined;
      terminouRef.current = !cursorRef.current;
      flushSync(() => {
        definirCarregarMaisTexto('Carregar mais objetivos');
        definirCarregarMaisVisivel(!terminouRef.current);
        definirAvisoObjetivos(
          tamanhoFinal
            ? `${tamanhoFinal} objetivo(s) do plano disponível(is) para vínculo.`
            : 'Nenhum objetivo disponível no plano deste caso.',
        );
      });
    } catch (erro) {
      if (descartarAcesso(erro)) return;
      flushSync(() => {
        definirAvisoObjetivos(
          'Não foi possível carregar os objetivos. Seus vínculos anteriores continuam guardados.',
        );
        definirCarregarMaisTexto('Tentar carregar objetivos novamente');
        definirCarregarMaisVisivel(true);
      });
    } finally {
      carregandoRef.current = false;
      flushSync(() => definirCarregandoObjetivos(false));
    }
  }, [consultarObjetivos, pacienteId, descartarAcesso]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: roda só na montagem deste corpo — cada versão nova é uma montagem nova, via `key={geracao}` no chamador.
  useEffect(() => {
    if (consultarObjetivos) void carregarObjetivos();
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      coletar: (): ColetaEditorDocumento<ElementoContexto[]> => {
        const resultado: ElementoContexto[] = [];
        for (const linha of linhas) {
          const campo = envelope.current?.querySelector<HTMLTextAreaElement>(
            `[id="${idCampo(linha.id)}"]`,
          );
          const descricao = campo?.value.trim() ?? '';
          if (!descricao)
            return {
              aviso: 'Preencha ou remova os elementos em branco.',
              foco: campo ?? undefined,
            };
          const caixas = [
            ...(envelope.current?.querySelectorAll<HTMLInputElement>(
              `input[type="checkbox"][data-linha="${linha.id}"]`,
            ) ?? []),
          ];
          const marcados = caixas.filter((caixa) => caixa.checked).map((caixa) => caixa.value);
          const vistos = new Set(caixas.map((caixa) => caixa.value));
          const preservados = linha.objetivosOriginais.filter((id) => !vistos.has(id));
          resultado.push({
            id: linha.id,
            categoria: linha.categoria,
            descricao,
            objetivos: [...marcados, ...preservados],
          });
        }
        return { conteudo: resultado };
      },
    }),
    [linhas],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: `linhas` não é lida no corpo — é o GATILHO: depois de cada pintura em que a lista de linhas muda, o foco pendente (se houver) é aplicado ao nó recém-montado.
  useEffect(() => {
    const pendente = focoPendenteRef.current;
    if (!pendente) return;
    focoPendenteRef.current = null;
    envelope.current?.querySelector<HTMLTextAreaElement>(`[id="${idCampo(pendente)}"]`)?.focus();
  }, [linhas]);

  const adicionar = (categoria: CategoriaContexto) => {
    const id = crypto.randomUUID();
    focoPendenteRef.current = id;
    flushSync(() => {
      definirLinhas((atuais) => [
        ...atuais,
        { id, categoria, descricaoInicial: '', objetivosOriginais: [] },
      ]);
    });
    aoAlterar();
  };

  const remover = (id: string) => {
    flushSync(() => {
      definirLinhas((atuais) => atuais.filter((linha) => linha.id !== id));
    });
    aoAlterar();
  };

  return (
    <div
      ref={envelope}
      className="ficha-secao-cartoes"
      inert={bloqueado || undefined}
      onInput={aoAlterar}
      onChange={aoAlterar}
    >
      {consultarObjetivos ? (
        <div className="col-span-full grid gap-sistema-3">
          {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` no `<p>` é o gancho que a tela já usa. */}
          <p
            role="status"
            aria-live="polite"
            className="m-0 max-w-texto text-meta text-sistema-texto-secundario empty:hidden"
          >
            {lendo && !carregarMaisVisivel ? '' : avisoObjetivos}
          </p>
          <Botao
            className="m-0 justify-self-start"
            peso="secundario"
            hidden={!carregarMaisVisivel}
            disabled={carregandoObjetivos}
            aoAtivar={() => void carregarObjetivos()}
          >
            {carregarMaisTexto}
          </Botao>
        </div>
      ) : null}
      {lendo
        ? CATEGORIAS_CONTEXTO.map((categoria) => {
            const itens = conteudo?.filter((item) => item.categoria === categoria);
            if (!itens?.length) return null;
            return (
              <section key={categoria} className="ficha-secao-regiao grid gap-sistema-3">
                <h3 className="m-0 text-item">{PERGUNTAS[categoria]}</h3>
                <ul className="m-0 grid list-none gap-sistema-3 p-0">
                  {itens.map((item) => {
                    const titulos = item.objetivos.flatMap((id) => {
                      const objetivo = disponiveis.get(id);
                      return objetivo ? [rotuloExibicao(objetivo.titulo)] : [];
                    });
                    return (
                      <li key={item.id} className="grid gap-sistema-1 wrap-anywhere">
                        <p className="m-0 max-w-texto whitespace-pre-wrap">{item.descricao}</p>
                        {titulos.length ? (
                          <p className="m-0 text-meta text-sistema-texto-secundario">
                            Objetivos relacionados: {titulos.join(' · ')}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })
        : null}
      {CATEGORIAS_CONTEXTO.map((categoria) => {
        const linhasCategoria = linhas.filter((linha) => linha.categoria === categoria);
        return (
          <fieldset
            hidden={lendo}
            key={categoria}
            className={lendo ? 'hidden' : 'ficha-secao-regiao m-0 grid gap-sistema-3'}
          >
            <legend className="sr-only">{ROTULOS[categoria]}</legend>
            <p aria-hidden="true" className="m-0 wrap-anywhere text-item">
              {ROTULOS[categoria]}
            </p>
            <p className="m-0 max-w-texto text-corpo text-sistema-texto-secundario">
              {AJUDA[categoria]}
            </p>
            <ul className="m-0 grid list-none gap-sistema-3 p-0 empty:hidden">
              {linhasCategoria.map((linha) => (
                <LinhaContexto
                  key={linha.id}
                  linha={linha}
                  disponiveis={disponiveis}
                  aoRemover={() => remover(linha.id)}
                />
              ))}
            </ul>
            <Botao
              className="m-0 justify-self-start"
              peso="secundario"
              disabled={bloqueado}
              aoAtivar={() => adicionar(categoria)}
            >
              {`Adicionar em ${ROTULOS[categoria].toLowerCase()}`}
            </Botao>
          </fieldset>
        );
      })}
    </div>
  );
});

export function TelaContextoCuidado({
  pacienteId,
  servico,
  acessoPerdido,
  alteracaoPendente,
  objetivosIniciais,
  consultarObjetivos,
  aoSalvarNoGuia,
}: {
  pacienteId: string;
  servico: ServicoContextoCuidado;
  acessoPerdido: (erro: unknown) => void;
  alteracaoPendente: (pendente: boolean) => void;
  aoSalvarNoGuia?: (salvo: ElementoContexto[] | null) => void;
  objetivosIniciais: readonly ObjetivoDisponivel[];
  consultarObjetivos?: ConsultaObjetivosContexto;
}) {
  const editor = usarEditorDocumentoPaciente<ElementoContexto[]>(
    pacienteId,
    servico,
    acessoPerdido,
    alteracaoPendente,
    {
      carregando: 'Carregando contexto do cuidado…',
      salvando: 'Salvando contexto do cuidado…',
      salvo: 'Contexto do cuidado salvo.',
      conflito:
        'O contexto foi alterado por outra pessoa. Copie seu rascunho antes de recarregar a página para consultar a versão atual; suas alterações ainda não foram salvas.',
    },
    aoSalvarNoGuia,
  );
  const [editando, definirEditando] = useState(false);
  const corpoRef = useRef<RefCorpoDocumento<ElementoContexto[]>>(null);

  if (editor.descartada) return null;

  if (editor.consulta.fase === 'carregando')
    return (
      <>
        {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
        <p role="status">Carregando contexto do cuidado…</p>
        <Esqueleto ocupado />
      </>
    );

  if (editor.consulta.fase === 'erro')
    return (
      <EstadoErro
        titulo={mensagemFalha(editor.consulta.erro)}
        texto="Esta área não foi carregada. Nada foi alterado."
        acao={
          <Botao peso="secundario" aoAtivar={editor.tentarNovamenteConsulta}>
            Tentar novamente
          </Botao>
        }
      />
    );

  const travado = editor.temPendente || editor.enviando;
  const vazio = !(editor.consulta.conteudo ?? []).length;

  const podeLer = !aoSalvarNoGuia && !vazio;
  const lendo = podeLer && !editando;
  return (
    <Formulario
      aoEnviar={(_formulario) => {
        if (lendo) return;
        if (editor.temPendente || editor.conflitoVersao) return;
        const coletado = corpoRef.current?.coletar();
        if (coletado) editor.enviarColetado(coletado);
      }}
      noValidate
      className="m-0 grid min-w-0 max-w-none gap-sistema-4"
    >
      {aoSalvarNoGuia ? null : (
        <CabecalhoSecaoFicha icone={CalendarRange} titulo="Contexto do cuidado" />
      )}
      {podeLer ? (
        <Botao
          className="m-0 justify-self-start"
          peso="secundario"
          disabled={travado || editor.conflitoVersao}
          aoAtivar={() => definirEditando(!editando)}
        >
          {lendo ? 'Editar rotina e recursos' : 'Ver registros salvos'}
        </Botao>
      ) : null}
      {vazio ? (
        <EstadoVazio
          titulo="Nenhum elemento registrado ainda."
          texto="Use “Adicionar” em cada bloco."
        />
      ) : null}
      <CorpoContextoCuidado
        lendo={lendo}
        key={editor.geracao}
        ref={corpoRef}
        conteudo={editor.consulta.conteudo}
        objetivosIniciais={objetivosIniciais}
        consultarObjetivos={consultarObjetivos}
        pacienteId={pacienteId}
        bloqueado={travado}
        aoAlterar={() => alteracaoPendente(true)}
        descartarAcesso={editor.descartarAcesso}
      />
      <ConfirmacaoGravacao
        salvo={editor.salvo}
        data-tone={editor.conflitoVersao ? 'error' : undefined}
        className="max-w-texto wrap-anywhere text-meta text-sistema-texto-secundario"
      >
        {editor.aviso}
      </ConfirmacaoGravacao>
      <div
        hidden={lendo}
        className={lendo ? 'hidden' : 'flex min-w-0 flex-wrap justify-end gap-sistema-3'}
      >
        <Botao
          className="m-0"
          tipo="submit"
          peso="principal"
          disabled={travado || editor.conflitoVersao}
        >
          {aoSalvarNoGuia ? 'Salvar e continuar' : 'Salvar contexto'}
          {editor.enviando && !editor.retryVisivel ? <IndicadorAcao /> : null}
        </Botao>
        {editor.retryVisivel ? (
          <Botao
            className="m-0"
            peso="secundario"
            disabled={editor.enviando}
            aoAtivar={editor.confirmarRetry}
          >
            Tentar confirmar salvamento
            {editor.enviando ? <IndicadorAcao /> : null}
          </Botao>
        ) : null}
      </div>
    </Formulario>
  );
}

/** Interface isolada; montagem depende da integração segura do servidor. */
