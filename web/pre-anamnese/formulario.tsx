import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  caminhoPreAnamnesePublica,
  camposPreAnamnese,
  disponibilidadePreAnamneseSchema,
  limiteRespostaPreAnamnese,
  relatoPreAnamneseSchema,
  rotulosPreAnamnese,
  tokenPreAnamneseSchema,
  type CampoPreAnamnese,
  type DestinatarioPreAnamnese,
  type RelatoPreAnamnese,
} from '../../packages/contracts/src/pre-anamnese.js';
import './tela.css';

const campos: Readonly<Record<CampoPreAnamnese, { dica: string; exemplo: string }>> = {
  identificacao: {
    dica: 'Escreva o nome da pessoa que vai receber o acompanhamento e como ela prefere ser chamada.',
    exemplo: 'Lara Alves, que prefere ser chamada de Lara.',
  },
  motivo: {
    dica: 'Conte o que levou vocês a buscar acompanhamento agora.',
    exemplo: 'Após a alta, precisamos de apoio na adaptação em casa.',
  },
  encaminhamento: {
    dica: 'Indique quem sugeriu o acompanhamento, se houve encaminhamento.',
    exemplo: 'A equipe do ambulatório sugeriu procurar a coordenação.',
  },
  historia: {
    dica: 'Conte quando a demanda começou e o que já ajudou até aqui.',
    exemplo: 'A rotina mudou no início do semestre e as manhãs ficaram mais difíceis.',
  },
  potencialidades: {
    dica: 'Pense em interesses, habilidades e recursos que ajudam no cotidiano.',
    exemplo: 'Gosta de desenhar e se organiza bem com um quadro de tarefas.',
  },
  rotina: {
    dica: 'Descreva um dia comum e em quais momentos há necessidade de apoio.',
    exemplo: 'Vai à escola de manhã e precisa de ajuda para organizar a mochila.',
  },
  saude: {
    dica: 'Informe os acompanhamentos e tratamentos que a família conhece.',
    exemplo: 'Faz acompanhamento de fisioterapia uma vez por semana.',
  },
  relacoes: {
    dica: 'Conte com quem a pessoa convive e quem costuma participar do cuidado.',
    exemplo: 'Mora com a mãe. A avó acompanha parte das consultas.',
  },
  rede: {
    dica: 'Liste pessoas, serviços ou instituições que já dão apoio.',
    exemplo: 'A professora e a equipe da unidade de saúde ajudam na rotina.',
  },
  expectativas: {
    dica: 'Diga o que vocês esperam do acompanhamento e quais mudanças são prioritárias.',
    exemplo: 'Queremos que consiga participar mais das atividades em família.',
  },
};

const total = camposPreAnamnese.length + 2;
const perguntasParaPaciente: Readonly<Record<CampoPreAnamnese, { dica: string; exemplo: string }>> =
  {
    identificacao: { dica: 'Como você prefere ser chamado?', exemplo: 'Lara.' },
    motivo: {
      dica: 'O que fez você buscar acompanhamento agora?',
      exemplo: 'Quero voltar a organizar minha rotina depois da alta.',
    },
    encaminhamento: { dica: 'Quem sugeriu o acompanhamento?', exemplo: 'A equipe do ambulatório.' },
    historia: {
      dica: 'Quando isso começou e o que já ajudou você?',
      exemplo: 'Caminhar me ajudou.',
    },
    potencialidades: {
      dica: 'Quais interesses, habilidades e recursos ajudam você?',
      exemplo: 'Gosto de desenhar e uso uma lista para organizar o dia.',
    },
    rotina: {
      dica: 'Como é seu dia e quando você precisa de apoio?',
      exemplo: 'Trabalho de manhã e preciso de ajuda para organizar as compras.',
    },
    saude: {
      dica: 'Quais acompanhamentos e tratamentos você faz?',
      exemplo: 'Faço fisioterapia uma vez por semana.',
    },
    relacoes: {
      dica: 'Com quem você convive e quem participa do seu cuidado?',
      exemplo: 'Moro com meu irmão. Minha tia me acompanha nas consultas.',
    },
    rede: {
      dica: 'Quem mais ajuda você no dia a dia?',
      exemplo: 'A equipe da unidade de saúde e uma amiga do trabalho.',
    },
    expectativas: {
      dica: 'O que você espera do acompanhamento?',
      exemplo: 'Quero voltar a sair para encontrar amigos.',
    },
  };
type Abertura = 'verificando' | 'pronta' | 'indisponivel' | 'falha' | 'recebida';

async function pedir(
  token: string,
  sinal: AbortSignal,
  relato?: RelatoPreAnamnese,
): Promise<Response> {
  return fetch(caminhoPreAnamnesePublica, {
    method: 'POST',
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(relato ? { acao: 'enviar', token, relato } : { acao: 'validar', token }),
    signal: AbortSignal.any([sinal, AbortSignal.timeout(20_000)]),
  });
}

export function Formulario({ tokenInicial }: { tokenInicial: string | null }) {
  const token = useRef(tokenInicial);
  const titulo = useRef<HTMLHeadingElement>(null);
  const [abertura, definirAbertura] = useState<Abertura>(
    tokenInicial ? 'verificando' : 'indisponivel',
  );
  const [novaTentativa, definirNovaTentativa] = useState(0);
  const [passo, definirPasso] = useState(0);
  const [editando, definirEditando] = useState(false);
  const [nome, definirNome] = useState('');
  const [destinatario, definirDestinatario] = useState<DestinatarioPreAnamnese>('familia');
  const [vinculo, definirVinculo] = useState<'familiar' | 'responsavel' | ''>('');
  const [respostas, definirRespostas] = useState<Partial<Record<CampoPreAnamnese, string>>>({});
  const [enviando, definirEnviando] = useState(false);
  const [mensagem, definirMensagem] = useState('');
  const [incerto, definirIncerto] = useState(false);
  const controlador = useRef<AbortController | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: contador reinicia a validação manual.
  useEffect(() => {
    if (!token.current) return;
    const controle = new AbortController();
    const conferir = async () => {
      try {
        const resposta = await pedir(token.current ?? '', controle.signal);
        if (controle.signal.aborted) return;
        if (resposta.ok) {
          const dados = disponibilidadePreAnamneseSchema.parse((await resposta.json()).dados);
          if (controle.signal.aborted) return;
          definirDestinatario(dados.destinatario ?? 'familia');
          definirAbertura('pronta');
        } else {
          definirAbertura(resposta.status === 404 ? 'indisponivel' : 'falha');
        }
        if (resposta.status === 429) definirMensagem('Aguarde um minuto e tente novamente.');
      } catch {
        if (!controle.signal.aborted) definirAbertura('falha');
      }
    };
    void conferir();
    return () => controle.abort();
  }, [novaTentativa]);

  useEffect(() => () => controlador.current?.abort(), []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: mover o foco ao título ao trocar de etapa ou de estado.
  useEffect(() => titulo.current?.focus(), [passo, abertura]);

  const campo = camposPreAnamnese[passo - 1];
  const paciente = destinatario === 'paciente';
  const perguntas = paciente ? perguntasParaPaciente : campos;
  const fim = passo === total - 1;
  const respondidas = camposPreAnamnese.filter((item) => respostas[item]?.trim()).length;
  const protegerSaida =
    abertura === 'pronta' && (Boolean(nome.trim()) || Boolean(vinculo) || respondidas > 0);

  useEffect(() => {
    if (!protegerSaida) return;
    function avisarSaida(evento: BeforeUnloadEvent) {
      evento.preventDefault();
      evento.returnValue = '';
    }
    window.addEventListener('beforeunload', avisarSaida);
    return () => window.removeEventListener('beforeunload', avisarSaida);
  }, [protegerSaida]);

  function encerrar(estado: 'recebida' | 'indisponivel') {
    token.current = null;
    definirRespostas({});
    definirNome('');
    definirVinculo('');
    definirAbertura(estado);
  }

  function editar(indice: number) {
    definirMensagem('');
    definirEditando(true);
    definirPasso(indice);
  }

  async function enviar() {
    if (!token.current || controlador.current) return;
    const dados = relatoPreAnamneseSchema.safeParse({
      informante: { nome, vinculo: paciente ? 'paciente' : vinculo },
      respostas: Object.fromEntries(Object.entries(respostas).filter(([, valor]) => valor.trim())),
    });
    if (!dados.success) {
      definirMensagem('Confira a identificação e as respostas antes de enviar.');
      return;
    }
    const controle = new AbortController();
    controlador.current = controle;
    definirEnviando(true);
    definirMensagem('');
    try {
      const resposta = await pedir(token.current, controle.signal, dados.data);
      if (controle.signal.aborted) return;
      if (resposta.ok) {
        encerrar('recebida');
      } else if (resposta.status === 404) {
        encerrar('indisponivel');
      } else if (resposta.status === 429) {
        definirMensagem('Aguarde um minuto e tente enviar novamente.');
      } else if (resposta.status === 422) {
        definirMensagem('As respostas ficaram longas demais para enviar. Volte e reduza o texto.');
      } else {
        definirIncerto(true);
        definirMensagem(
          'O envio ainda não foi confirmado. Se continuar assim, peça à coordenação para conferir o recebimento.',
        );
      }
    } catch {
      if (!controle.signal.aborted) {
        definirIncerto(true);
        definirMensagem('Sem confirmação de envio. Verifique a conexão e tente novamente.');
      }
    } finally {
      controlador.current = null;
      if (!controle.signal.aborted) definirEnviando(false);
    }
  }

  function avancar() {
    definirMensagem('');
    if (passo === 0 && (!nome.trim() || (!paciente && !vinculo))) {
      definirMensagem(
        paciente ? 'Informe seu nome.' : 'Informe seu nome e sua relação com a pessoa atendida.',
      );
    } else if (campo === 'identificacao' && !respostas.identificacao?.trim()) {
      definirMensagem(
        paciente ? 'Informe como prefere ser chamado.' : 'Informe o nome da pessoa atendida.',
      );
    } else if (editando) {
      definirEditando(false);
      definirPasso(total - 1);
    } else if (fim) {
      void enviar();
    } else {
      definirPasso(passo + 1);
    }
  }

  const mensagemDeEstado = {
    verificando: 'Verificando o link…',
    pronta: '',
    indisponivel: incerto
      ? 'Este link não está disponível. Peça à coordenação do cuidado para confirmar se recebeu suas respostas.'
      : 'Este link não está disponível. Pode ter expirado, sido cancelado ou já ter sido usado. Se ainda precisar responder, peça outro link à coordenação do cuidado.',
    falha: 'Não conseguimos verificar o link agora. Confira a conexão e tente novamente.',
    recebida: 'A coordenação do cuidado recebeu suas respostas.',
  }[abertura];

  return (
    <main>
      <header>
        <span className="marca">Francescato</span>
        <span>Pré-anamnese</span>
      </header>
      {abertura === 'pronta' ? (
        <>
          <div className="progresso">
            <label htmlFor="passos">
              {editando ? 'Edição' : `Passo ${passo + 1} de ${total}`} ·{' '}
              {campo
                ? `Pergunta ${passo} de ${camposPreAnamnese.length} · ${campo === 'identificacao' ? 'Obrigatória' : 'Opcional'}`
                : fim
                  ? 'Revisão'
                  : 'Sobre você'}
            </label>
            <progress id="passos" value={editando ? total : passo + 1} max={total} />
            {campo ? (
              <span>
                {respondidas} de {camposPreAnamnese.length} respostas preenchidas
              </span>
            ) : null}
          </div>
          <form
            autoComplete="off"
            onSubmit={(evento) => {
              evento.preventDefault();
              avancar();
            }}
          >
            <h1 ref={titulo} tabIndex={-1}>
              {campo
                ? rotulosPreAnamnese[campo]
                : fim
                  ? 'Confira suas respostas'
                  : 'Quem está respondendo?'}
            </h1>
            {passo === 0 ? (
              <>
                <p>
                  {paciente
                    ? 'Este link é para você responder sobre seu próprio acompanhamento. Se buscou ajuda por conta própria, conte o que motivou sua decisão.'
                    : 'Este link é para um familiar ou responsável. Informe seu nome aqui. Na próxima etapa, você vai identificar a pessoa que recebe o cuidado.'}
                </p>
                <p className="opcional">
                  Este formulário recebe apenas texto e não aceita anexos. Para enviar documentos,
                  fale com a coordenação do cuidado.
                </p>
                <p className="opcional">
                  Este formulário não salva rascunho. Se você fechar ou atualizar a página, pode
                  perder o que preencheu.
                </p>
                <label htmlFor="informante">Seu nome</label>
                <input
                  id="informante"
                  value={nome}
                  maxLength={100}
                  required
                  onChange={(evento) => definirNome(evento.target.value)}
                  placeholder="Ex.: Marta Alves"
                />
                {!paciente && (
                  <>
                    <label htmlFor="vinculo">Sua relação com a pessoa atendida</label>
                    <select
                      id="vinculo"
                      value={vinculo}
                      required
                      onChange={(evento) =>
                        definirVinculo(
                          evento.target.value === 'familiar'
                            ? 'familiar'
                            : evento.target.value === 'responsavel'
                              ? 'responsavel'
                              : '',
                        )
                      }
                    >
                      <option value="">Selecione</option>
                      <option value="familiar">Familiar</option>
                      <option value="responsavel">Responsável</option>
                    </select>
                  </>
                )}
              </>
            ) : campo ? (
              <>
                <label htmlFor="resposta">{perguntas[campo].dica}</label>
                <textarea
                  id="resposta"
                  key={campo}
                  maxLength={limiteRespostaPreAnamnese}
                  required={campo === 'identificacao'}
                  value={respostas[campo] ?? ''}
                  onChange={(evento) =>
                    definirRespostas({ ...respostas, [campo]: evento.target.value })
                  }
                  aria-describedby="orientacao"
                  rows={5}
                />
                <div className="opcional" id="orientacao">
                  <p>Exemplo: {perguntas[campo].exemplo}</p>
                  <p>
                    {campo !== 'identificacao' && !respostas[campo]?.trim()
                      ? 'Para pular, clique em “Continuar”. '
                      : null}
                    {respostas[campo]?.length ?? 0} de {limiteRespostaPreAnamnese} caracteres
                  </p>
                </div>
              </>
            ) : (
              <>
                <p>
                  A coordenação do cuidado vai revisar o que você preencheu. Depois do envio, o link
                  será encerrado.
                </p>
                <output>
                  {respondidas} de {camposPreAnamnese.length} perguntas respondidas
                </output>
                <dl>
                  <div>
                    <dt>
                      Quem responde
                      <button
                        type="button"
                        disabled={enviando}
                        className="editar"
                        onClick={() => editar(0)}
                        aria-label="Editar identificação de quem responde"
                      >
                        Editar
                      </button>
                    </dt>
                    <dd>
                      {nome.trim()} ·{' '}
                      {paciente ? 'Paciente' : vinculo === 'familiar' ? 'Familiar' : 'Responsável'}
                    </dd>
                  </div>
                  {camposPreAnamnese.map((item, indice) => (
                    <div key={item}>
                      <dt>
                        {rotulosPreAnamnese[item]}
                        <button
                          type="button"
                          disabled={enviando}
                          className="editar"
                          aria-label={`Editar: ${rotulosPreAnamnese[item]}`}
                          onClick={() => editar(indice + 1)}
                        >
                          Editar
                        </button>
                      </dt>
                      <dd>
                        {respostas[item]?.trim() || <span className="opcional">Sem resposta</span>}
                      </dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
            {mensagem ? (
              <p role="alert" className="alerta">
                {mensagem}
              </p>
            ) : null}
            <footer>
              {passo > 0 && !editando ? (
                <button
                  type="button"
                  disabled={enviando}
                  className="secundario"
                  onClick={() => {
                    definirMensagem('');
                    definirPasso(passo - 1);
                  }}
                >
                  Voltar
                </button>
              ) : null}
              <button type="submit" disabled={enviando}>
                {enviando
                  ? 'Enviando…'
                  : fim
                    ? 'Enviar respostas'
                    : editando
                      ? 'Voltar à revisão'
                      : 'Continuar'}
              </button>
            </footer>
          </form>
        </>
      ) : (
        <section className="estado">
          <h1 ref={titulo} tabIndex={-1}>
            {abertura === 'recebida' ? 'Respostas enviadas' : 'Pré-anamnese'}
          </h1>
          <output>{mensagemDeEstado}</output>
          {abertura === 'falha' ? (
            <>
              {mensagem ? (
                <p role="alert" className="alerta">
                  {mensagem}
                </p>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  definirAbertura('verificando');
                  definirMensagem('');
                  definirNovaTentativa(novaTentativa + 1);
                }}
              >
                Tentar novamente
              </button>
            </>
          ) : null}
        </section>
      )}
    </main>
  );
}

const resultadoToken = tokenPreAnamneseSchema.safeParse(location.hash.slice(1));
if (location.hash || location.search) history.replaceState(null, '', location.pathname);
const raiz = document.getElementById('pre-anamnese');
if (raiz)
  createRoot(raiz).render(
    <Formulario tokenInicial={resultadoToken.success ? resultadoToken.data : null} />,
  );
