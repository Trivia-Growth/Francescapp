import { DicaContextual } from './componentes/ui/dica-contextual.js';
import { Mic, PencilLine } from 'lucide-react';
import { areaContatoCoordenacao } from '../packages/contracts/src/contato-coordenacao.js';
import { lazy, Suspense, useEffect, useEffectEvent, useRef, useState } from 'react';
import type { PacienteLista } from '../packages/contracts/src/cadastro.js';
import {
  salvarRegistroDiarioSchema,
  type SalvarRegistroDiario,
} from '../packages/contracts/src/diario.js';
import { exigeNovoAcesso, mensagemFalha, resultadoIncerto, semPermissao } from './api.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { confirmar } from './confirmacao.js';
import { Dialogo } from './componentes/ui/dialogo.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import { Campo } from './componentes/ui/campo.js';
import { CaixaDeMarcacao } from './telas/caixa-de-marcacao.js';
import { Formulario } from './telas/formulario.js';
import type { PaginaCarteira } from './home-profissional.js';
import type { AberturaRegistro } from './hoje-profissional.js';
import { consultarDisponibilidadeDiario, type ServicoDiario } from './servico-diario-http.js';
import { consultarDisponibilidadeTranscricao } from './servico-transcricao-http.js';
import type { ServicoTranscricao } from './transcricao-audio.js';

const Audio = lazy(async () => ({
  default: (await import('./transcricao-audio.js')).TelaTranscricaoAudio,
}));

export type AbrirContatoRapido = (
  pessoa: PessoaRegistro,
  aoCancelar: () => void,
  aoConcluir: (aviso: string) => void,
) => void;

type PessoaRegistro = Pick<PacienteLista, 'id' | 'nome' | 'nome_preferencia'>;

type Props = {
  abrirContato?: AbrirContatoRapido;
  aoAbrirNoTurno?: () => void;

  listarCasos(cursor: string | undefined, sinal: AbortSignal): Promise<PaginaCarteira>;
  lerCasoDoTurno?(id: string, sinal: AbortSignal): Promise<PessoaRegistro | undefined>;
  gravar: ServicoDiario['salvar'];
  criarTranscricao(): ServicoTranscricao;
  aoCompleto(pessoa: PessoaRegistro): Promise<void>;
  acessoPerdido(erro: unknown): void;
  aoRecusarCaso(): void;
};

const dataHoje = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});
const opcoesAudio = {
  duracaoMaxima: 15,
  mensagemTranscricaoIndisponivel:
    'A transcrição não ficou pronta a tempo. O texto que você já digitou continua aqui. Você pode concluir o registro por escrito.',
};
const contextoIndisponivel =
  'Não foi possível confirmar o acesso à pessoa do turno. Escolha uma pessoa disponível ou tente novamente.';
const idSelecaoPessoa = 'rapido-pessoa';

function Editor({
  listarCasos,
  lerCasoDoTurno,
  gravar,
  criarTranscricao,
  aoCompleto,
  acessoPerdido,
  aoRecusarCaso,
  aoFechar,
  abertura,
  aoAbrirNoTurno,
  abrirContato,
}: Props & { abertura: AberturaRegistro; aoFechar(aviso?: string): void }) {
  const controle = useRef<AbortController>(null);
  const tentativa = useRef<{ chave: string; entrada: SalvarRegistroDiario } | null>(null);
  const enviando = useRef(false);
  const textoRef = useRef<HTMLTextAreaElement>(null);
  const pessoaRef = useRef<HTMLSelectElement>(null);
  const ultimaAbertura = useRef<AberturaRegistro | null>(null);
  const confirmandoTroca = useRef(false);
  const [pessoas, definirPessoas] = useState<PessoaRegistro[]>();
  const [cursor, definirCursor] = useState<string>();
  const [pacienteId, definirPacienteId] = useState<string>();
  const [disponibilidade, definirDisponibilidade] =
    useState<Awaited<ReturnType<typeof consultarDisponibilidadeDiario>>>();
  const [vozDisponivel, definirVozDisponivel] = useState(false);
  const [transcricao, definirTranscricao] = useState<ServicoTranscricao>();
  const [modelo, definirModelo] = useState('');
  const [area, definirArea] = useState('');
  const [texto, definirTexto] = useState('');
  const [vozRevisada, definirVozRevisada] = useState(false);
  const [compartilhar, definirCompartilhar] = useState(false);
  const [ocupada, definirOcupada] = useState(false);
  const [carregando, definirCarregando] = useState(true);
  const [semVinculo, definirSemVinculo] = useState(false);
  const [aviso, definirAviso] = useState('');
  const [avisoContexto, definirAvisoContexto] = useState('');

  useEffect(() => {
    const pedido = new AbortController();
    controle.current = pedido;
    const { signal } = pedido;
    void consultarDisponibilidadeDiario(signal).then((dados) => {
      if (!signal.aborted) definirDisponibilidade(dados);
    });
    void consultarDisponibilidadeTranscricao(signal).then((disponivel) => {
      if (!signal.aborted) definirVozDisponivel(disponivel);
    });
    return () => pedido.abort();
  }, []);

  useEffect(() => {
    const pedido = new AbortController();
    void listarCasos(undefined, pedido.signal).then(
      ({ itens, proximo_cursor }) => {
        if (pedido.signal.aborted) return;
        definirPessoas(itens);
        definirCursor(proximo_cursor ?? undefined);
        definirCarregando(false);
      },
      (erro: unknown) => {
        if (pedido.signal.aborted) return;
        if (exigeNovoAcesso(erro)) {
          acessoPerdido(erro);
          return;
        }
        definirAviso(mensagemFalha(erro));
        definirCarregando(false);
      },
    );
    return () => pedido.abort();
  }, [acessoPerdido, listarCasos]);

  const pessoa = pessoas?.find(({ id }) => id === pacienteId);
  const escolhido = disponibilidade?.modelos.find(({ tipo }) => tipo === modelo);
  const registrandoContato = Boolean(
    abrirContato && pessoa && escolhido?.area === areaContatoCoordenacao,
  );

  const bloquearContexto =
    ocupada || semVinculo || registrandoContato || tentativa.current !== null;
  const aplicarContextoDoTurno = useEffectEvent(async (alvo: string) => {
    const sinal = controle.current?.signal;
    if (!sinal || sinal.aborted || bloquearContexto || confirmandoTroca.current) return;

    if (!pessoas?.some(({ id }) => id === alvo)) {
      definirCarregando(true);
      definirAvisoContexto('');
      try {
        const caso = await lerCasoDoTurno?.(alvo, sinal);
        if (sinal.aborted) return;
        if (caso?.id !== alvo) {
          definirAvisoContexto(contextoIndisponivel);
          aoRecusarCaso();
          return;
        }
        definirPessoas((atuais) => [...(atuais ?? []), caso]);
      } catch (erro) {
        if (sinal.aborted) return;
        if (semPermissao(erro)) aoRecusarCaso();
        else if (exigeNovoAcesso(erro)) acessoPerdido(erro);
        definirAvisoContexto(mensagemFalha(erro));
        return;
      } finally {
        if (!sinal.aborted) definirCarregando(false);
      }
    }
    if (pacienteId === alvo) {
      (textoRef.current ?? pessoaRef.current)?.focus();
      return;
    }
    if (texto.trim() || transcricao) {
      confirmandoTroca.current = true;
      // A confirmação abre com flushSync e deve sair do efeito antes de montar o diálogo.
      await Promise.resolve();
      const aceitou = await confirmar(
        {
          titulo: 'Descartar rascunho e trocar de pessoa?',
          detalhe: 'O rascunho atual será descartado para abrir o registro da pessoa do turno.',
          acao: 'Descartar e trocar',
          cancelar: 'Continuar editando',
        },
        sinal,
      );
      confirmandoTroca.current = false;
      if (!aceitou || sinal.aborted || enviando.current) return;
    }
    definirTexto('');
    definirTranscricao(undefined);
    definirVozRevisada(false);
    definirCompartilhar(false);
    definirModelo('');
    definirArea('');
    definirPacienteId(alvo);
    definirAvisoContexto('');
    requestAnimationFrame(() => {
      if (!sinal.aborted) pessoaRef.current?.focus();
    });
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: Effect Event lê o rascunho atual sem disparar o efeito.
  useEffect(() => {
    if (carregando || !pessoas || abertura === ultimaAbertura.current) return;
    ultimaAbertura.current = abertura;
    if (abertura.pacienteId) void aplicarContextoDoTurno(abertura.pacienteId);
  }, [abertura, carregando, pessoas]);

  async function carregarMais() {
    const sinal = controle.current?.signal;
    if (!cursor || !sinal || carregando) return;
    definirCarregando(true);
    try {
      const pagina = await listarCasos(cursor, sinal);
      if (sinal.aborted) return;
      definirPessoas((atuais) => {
        const lista = new Map(atuais?.map((item) => [item.id, item]));
        for (const item of pagina.itens) lista.set(item.id, item);
        return [...lista.values()];
      });
      definirCursor(pagina.proximo_cursor ?? undefined);
    } catch (erro) {
      if (sinal.aborted) return;
      if (exigeNovoAcesso(erro)) acessoPerdido(erro);
      definirAviso(mensagemFalha(erro));
    } finally {
      if (!sinal.aborted) definirCarregando(false);
    }
  }

  function tratarRecusa(erro: unknown) {
    if (semPermissao(erro)) {
      definirSemVinculo(true);
      definirTranscricao(undefined);
      definirAviso(
        'O acesso a este caso foi recusado. O texto que você escreveu continua disponível para copiar.',
      );
      aoRecusarCaso();
      return true;
    }
    if (!exigeNovoAcesso(erro)) return false;
    acessoPerdido(erro);
    return true;
  }

  async function salvar() {
    const sinal = controle.current?.signal;
    if (!sinal || sinal.aborted || enviando.current || carregando || !pessoa || semVinculo) return;
    const entrada = salvarRegistroDiarioSchema.safeParse({
      tipo: 'evolucao_profissional',
      estado: 'publicado',
      versao_esperada: 0,
      audiencia: compartilhar ? 'equipe_e_familia' : 'equipe',
      atencao: false,
      retorno_solicitado: false,
      origem_conteudo: vozRevisada ? 'audio_transcrito' : 'texto',
      conteudo: {
        data: dataHoje.format(new Date()),
        area: escolhido?.area ?? area,
        atividade: texto,
      },
    });
    if (!entrada.success) {
      definirAviso('Escolha o modelo ou a área e descreva a atividade realizada.');
      return;
    }

    enviando.current = true;
    definirOcupada(true);
    definirAviso('Registrando atendimento…');
    try {
      tentativa.current ??= { chave: crypto.randomUUID(), entrada: entrada.data };
      await gravar(pessoa.id, tentativa.current.entrada, tentativa.current.chave);
      if (!sinal.aborted)
        aoFechar(
          compartilhar
            ? 'Atendimento registrado para a equipe e a família.'
            : 'Atendimento registrado para a equipe.',
        );
    } catch (erro) {
      if (sinal.aborted) return;
      if (!tratarRecusa(erro)) {
        if (!resultadoIncerto(erro)) tentativa.current = null;
        definirAviso(
          resultadoIncerto(erro)
            ? 'O registro ficou sem confirmação. Tente confirmar o envio deste mesmo texto.'
            : mensagemFalha(erro),
        );
      }
    } finally {
      enviando.current = false;
      if (!sinal.aborted) definirOcupada(false);
    }
  }

  async function completo() {
    if (!pessoa || ocupada || texto.trim() || transcricao) return;
    definirOcupada(true);
    try {
      await aoCompleto(pessoa);
    } catch (erro) {
      if (!controle.current?.signal.aborted && !tratarRecusa(erro))
        definirAviso(mensagemFalha(erro));
    } finally {
      if (!controle.current?.signal.aborted) definirOcupada(false);
    }
  }

  const fechar = () => {
    if (ocupada) return;
    if (!texto.trim() && !transcricao) {
      aoFechar();
      return;
    }
    void confirmar(
      {
        titulo: 'Descartar rascunho?',
        detalhe: 'O texto que está neste formulário será removido.',
        acao: 'Descartar',
        cancelar: 'Continuar editando',
      },
      controle.current?.signal,
    ).then((aceitou) => {
      if (aceitou && !enviando.current) aoFechar();
    });
  };

  const motivoBloqueio = carregando
    ? 'Aguarde a consulta das pessoas acompanhadas.'
    : ocupada
      ? 'Aguarde a confirmação do envio.'
      : !pessoa
        ? 'Escolha a pessoa acompanhada.'
        : !disponibilidade?.disponivel
          ? 'Aguarde o Diário ficar disponível para registrar.'
          : !(escolhido?.area ?? area).trim()
            ? 'Escolha ou informe a área do atendimento.'
            : !texto.trim()
              ? 'Descreva a atividade realizada.'
              : '';

  return (
    <Dialogo
      aberto={!registrandoContato}
      aoFechar={fechar}
      aoEsc={(evento) => {
        const alvo = evento.target;
        // Radix recebe Esc em captura, antes de a seleção recolher a lista no gatilho.
        if (
          alvo instanceof HTMLElement &&
          alvo.getAttribute('aria-controls') === `${idSelecaoPessoa}-lista` &&
          alvo.getAttribute('aria-expanded') === 'true'
        ) {
          evento.preventDefault();
        }
      }}
      titulo="Registro rápido"
      descricao="Registre o atendimento de hoje no Diário do caso."
      avisoAcoes={semVinculo || registrandoContato ? undefined : motivoBloqueio}
      acoes={
        semVinculo || registrandoContato
          ? []
          : [
              {
                rotulo: ocupada
                  ? 'Aguarde…'
                  : tentativa.current
                    ? 'Confirmar envio'
                    : 'Registrar atendimento',
                peso: 'principal',
                marca: 'registrar-atendimento',
                desligada: Boolean(motivoBloqueio),
                fecha: false,
                aoAtivar: () => void salvar(),
              },
              {
                rotulo: 'Abrir formulário completo',
                peso: 'discreto',
                desligada:
                  !pessoa || carregando || ocupada || Boolean(texto.trim()) || Boolean(transcricao),
                fecha: false,
                aoAtivar: () => void completo(),
              },
            ]
      }
    >
      {registrandoContato ? null : (
        <Formulario noValidate className="hoje-registro-formulario" aoEnviar={() => void salvar()}>
          {semVinculo ? (
            <AreaTexto id="rapido-rascunho" rotulo="Seu rascunho" readOnly value={texto} />
          ) : (
            <>
              <SelecaoAprimorada
                id={idSelecaoPessoa}
                ref={pessoaRef}
                rotulo="Pessoa acompanhada"
                classeEnvelope="[&_[role=listbox]]:static [&_[role=listbox]]:mt-sistema-1"
                value={pessoa?.id ?? ''}
                disabled={
                  carregando ||
                  !pessoas?.length ||
                  ocupada ||
                  Boolean(texto.trim()) ||
                  Boolean(transcricao)
                }
                onChange={({ currentTarget }) => {
                  definirPacienteId(currentTarget.value);
                  definirCompartilhar(false);
                  definirVozRevisada(false);
                  definirAvisoContexto('');
                }}
              >
                <option value="">Selecione uma pessoa</option>
                {pessoas?.map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.nome_preferencia ?? p.nome}
                  </option>
                ))}
              </SelecaoAprimorada>
              {aoAbrirNoTurno ? (
                <div className="flex flex-wrap items-center">
                  <Botao
                    peso="discreto"
                    disabled={carregando || bloquearContexto}
                    aoAtivar={aoAbrirNoTurno}
                  >
                    Registrar neste turno
                  </Botao>
                  <DicaContextual dica="registroTurno" rotulo="Registrar neste turno" />
                </div>
              ) : null}
              {avisoContexto ? <output aria-live="polite">{avisoContexto}</output> : null}
              {carregando ? <output>Consultando pessoas acompanhadas…</output> : null}
              {!carregando && pessoas?.length === 0 ? (
                <output>
                  {cursor
                    ? 'Nenhuma pessoa nesta página. Carregue mais pessoas.'
                    : 'Nenhuma pessoa acompanhada disponível.'}
                </output>
              ) : null}
              {cursor ? (
                <Botao
                  peso="discreto"
                  disabled={carregando || ocupada}
                  aoAtivar={() => void carregarMais()}
                >
                  Carregar mais pessoas
                </Botao>
              ) : null}
              {pessoa && disponibilidade?.disponivel ? (
                <fieldset
                  className="hoje-registro-formulario"
                  disabled={carregando || ocupada || tentativa.current !== null}
                >
                  {disponibilidade.modelos.length ? (
                    <SelecaoAprimorada
                      id="rapido-modelo"
                      rotulo="Modelo de atendimento"
                      dica="Use um modelo para preencher a área ou escolha a área abaixo."
                      value={modelo}
                      disabled={Boolean(texto.trim()) || Boolean(transcricao)}
                      onChange={({ currentTarget }) => {
                        const tipo = currentTarget.value;
                        definirModelo(tipo);
                        if (
                          disponibilidade.modelos.some(
                            (item) => item.tipo === tipo && item.area === areaContatoCoordenacao,
                          )
                        )
                          abrirContato?.(pessoa, () => definirModelo(''), aoFechar);
                      }}
                    >
                      <option value="">Sem modelo</option>
                      {disponibilidade.modelos
                        .filter(({ area }) => abrirContato || area !== areaContatoCoordenacao)
                        .map(({ tipo }) => (
                          <option key={tipo}>{tipo}</option>
                        ))}
                    </SelecaoAprimorada>
                  ) : null}
                  {!escolhido &&
                    (disponibilidade.areas.length ? (
                      <SelecaoAprimorada
                        id="rapido-area"
                        rotulo="Área"
                        dica="Informe a área do atendimento, como Fisioterapia."
                        value={area}
                        onChange={({ currentTarget }) => definirArea(currentTarget.value)}
                      >
                        <option value="">Selecione a área</option>
                        {disponibilidade.areas
                          .filter((nome) => nome !== areaContatoCoordenacao)
                          .map((nome) => (
                            <option key={nome}>{nome}</option>
                          ))}
                      </SelecaoAprimorada>
                    ) : (
                      <Campo
                        id="rapido-area"
                        rotulo="Área"
                        placeholder="Fisioterapia"
                        maxLength={120}
                        value={area}
                        onChange={({ currentTarget }) => definirArea(currentTarget.value)}
                      />
                    ))}
                  {vozDisponivel && !transcricao ? (
                    <div className="flex flex-wrap items-center">
                      <Botao
                        peso="secundario"
                        aoAtivar={() => definirTranscricao(() => criarTranscricao())}
                      >
                        <Mic size={17} aria-hidden /> Ditar registro
                      </Botao>
                      <DicaContextual dica="ditarRegistro" rotulo="Ditar registro" />
                    </div>
                  ) : null}
                  {transcricao ? (
                    <Suspense fallback={<output>Abrindo gravação…</output>}>
                      <Audio
                        pacienteId={pessoa.id}
                        servico={transcricao}
                        opcoes={{
                          ...opcoesAudio,
                          aoReterRascunho: (rascunho) =>
                            definirTexto((anterior) =>
                              anterior ? `${anterior}\n\n${rascunho}` : rascunho,
                            ),
                        }}
                        acessoPerdido={tratarRecusa}
                        aoConfirmar={(revisado) => {
                          definirTexto((anterior) =>
                            anterior ? `${anterior}\n\n${revisado}` : revisado,
                          );
                          definirVozRevisada(true);
                          textoRef.current?.focus();
                        }}
                      />
                    </Suspense>
                  ) : null}
                  <AreaTexto
                    id="rapido-texto"
                    ref={textoRef}
                    rotulo="Atividade realizada"
                    placeholder="Caminhou por 10 minutos com apoio"
                    dica={escolhido?.orientacao}
                    maxLength={2000}
                    value={texto}
                    onChange={({ currentTarget }) => definirTexto(currentTarget.value)}
                  />
                  <CaixaDeMarcacao
                    id="rapido-familia"
                    rotulo="Compartilhar este registro com a família"
                    checked={compartilhar}
                    onChange={({ currentTarget }) => definirCompartilhar(currentTarget.checked)}
                  />
                  <p>
                    {compartilhar
                      ? 'Visível para a equipe e a família do caso.'
                      : 'Visível somente para a equipe do caso.'}
                  </p>
                </fieldset>
              ) : null}
              {pessoa && disponibilidade === undefined ? (
                <output>Consultando o Diário…</output>
              ) : null}
              {pessoa && disponibilidade?.disponivel === false ? (
                <p>O Diário está indisponível agora.</p>
              ) : null}
            </>
          )}
          <output aria-live="polite">{aviso}</output>
        </Formulario>
      )}
    </Dialogo>
  );
}

export function RegistroRapido({
  abertura,
  aoAbrir,
  aoFechar,
  ...props
}: Props & {
  abertura: AberturaRegistro | null;
  aoAbrir(): void;
  aoFechar(): void;
}) {
  const [aviso, definirAviso] = useState('');
  return (
    <>
      <p>Registre por texto ou voz. Você também pode usar o formulário completo do Diário.</p>
      <Botao peso="principal" aoAtivar={aoAbrir}>
        <PencilLine size={17} aria-hidden /> Registrar atendimento
      </Botao>
      {aviso ? <output>{aviso}</output> : null}
      {abertura ? (
        <Editor
          {...props}
          abertura={abertura}
          aoFechar={(mensagem) => {
            aoFechar();
            if (mensagem) definirAviso(mensagem);
          }}
        />
      ) : null}
    </>
  );
}
