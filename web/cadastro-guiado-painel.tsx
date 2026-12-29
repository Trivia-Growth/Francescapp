import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { exigeNovoAcesso, mensagemFalha } from './api.js';
import {
  PASSOS_CADASTRO,
  passoPreAnamnese,
  secaoDoPassoCadastro,
  type EstadoPassoCadastro,
  type PassoCadastro,
  type ProgressoCadastro,
} from './cadastro-guiado.js';
import { Botao, classesBotao } from './componentes/ui/botao.js';
import { EstadoErro } from './componentes/ui/estado-erro.js';
import { hashFicha } from './ficha-paciente.js';

export function PassoPreAnamneseGuia({
  navegar,
  children,
}: {
  navegar: (secao: string) => void;
  children?: ReactNode;
}) {
  const titulo = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => titulo.current?.focus(), []);
  return (
    <section aria-labelledby="guia-pre-anamnese-titulo" className="grid min-w-0 gap-sistema-4">
      <h2 id="guia-pre-anamnese-titulo" ref={titulo} tabIndex={-1} className="m-0 text-secao">
        Pré-anamnese (opcional)
      </h2>
      {children}
      <div className="flex flex-wrap gap-sistema-2">
        <Botao peso="secundario" aoAtivar={() => navegar(secaoDoPassoCadastro('consentimentos'))}>
          Passo anterior
        </Botao>
        <Botao peso="principal" aoAtivar={() => navegar(secaoDoPassoCadastro('historia'))}>
          Continuar para Anamnese
        </Botao>
        <Botao peso="discreto" aoAtivar={() => navegar('visao')}>
          Sair e continuar depois
        </Botao>
      </div>
    </section>
  );
}

const instrucoes: Record<PassoCadastro, { dica: string; exemplo?: string }> = {
  identificacao: {
    dica: 'A Administradora confirma a identificação e indica quem coordena o caso.',
  },
  responsaveis: {
    dica: 'Registre o responsável legal. Se a própria pessoa for responsável, marque Paciente e Responsável legal no mesmo registro. A rede não concede acesso ao aplicativo.',
    exemplo: 'Marta Fictícia, mãe e responsável legal',
  },
  consentimentos: { dica: 'Anexe o termo já assinado. O arquivo fica disponível para a equipe.' },
  historia: {
    dica: 'Registre a demanda, o encaminhamento, as expectativas e o que já se sabe da história clínica. Indique quem informou e quando.',
    exemplo: 'A família procurou acompanhamento após a alta. Fonte: mãe, 05/12.',
  },
  funcionalidade: {
    dica: 'Descreva o que foi observado ou relatado sobre comportamento, autonomia e convivência. Registre a fonte de cada resposta.',
    exemplo: 'Prepara o lanche sozinho quando os ingredientes estão separados.',
  },
  saude: {
    dica: 'Se houver informações de saúde, registre a origem e a situação de confirmação. Este passo é opcional.',
    exemplo: 'Hipótese relatada pela família, aguardando documento profissional.',
  },
  rotina: {
    dica: 'Registre como costuma ser o dia da pessoa e o que ela faz bem.',
    exemplo: 'Escola pela manhã e terapia às terças. Gosta de ler para a família.',
  },
  sintese: {
    dica: 'Reúna potencialidades, necessidades e próximos passos antes de formular objetivos.',
    exemplo: 'Usar o interesse por leitura para organizar a rotina da manhã.',
  },
};

const rotuloDoEstado: Record<EstadoPassoCadastro, string> = {
  concluido: 'Concluído',
  pendente: 'A completar',
  indisponivel: 'Sem confirmação',
};

type ProgressoDaVisita = ProgressoCadastro & { estadoRepasse?: 'pendente' | 'em_andamento' };
type LerProgresso = (sinal: AbortSignal, atualizar: boolean) => Promise<ProgressoDaVisita>;
type Leitura =
  | { estado: 'carregando' }
  | { estado: 'pronta'; progresso: ProgressoDaVisita }
  | { estado: 'erro'; erro: unknown };

function usarProgresso(ler: LerProgresso, atualizar: boolean, aoRecusar: (erro: unknown) => void) {
  const [leitura, definirLeitura] = useState<Leitura>({ estado: 'carregando' });
  const [tentativa, definirTentativa] = useState(0);

  useEffect(() => {
    const controle = new AbortController();
    const { signal } = controle;
    void ler(signal, atualizar || tentativa > 0).then(
      (progresso) => {
        if (!signal.aborted) definirLeitura({ estado: 'pronta', progresso });
      },
      (erro: unknown) => {
        if (signal.aborted) return;
        if (exigeNovoAcesso(erro)) aoRecusar(erro);
        definirLeitura({ estado: 'erro', erro });
      },
    );
    return () => controle.abort();
  }, [ler, atualizar, tentativa, aoRecusar]);

  return {
    leitura,
    tentarNovamente: () => {
      definirLeitura({ estado: 'carregando' });
      definirTentativa((valor) => valor + 1);
    },
  };
}

function temLeituraIndisponivel(progresso: ProgressoCadastro): boolean {
  return PASSOS_CADASTRO.some(
    ({ id }) => id !== 'identificacao' && progresso.passos[id] === 'indisponivel',
  );
}

type PropsProgresso = {
  pacienteId: string;
  ler: LerProgresso;
  aoRecusar: (erro: unknown) => void;
};

function MedidorCadastro({ progresso }: { progresso: ProgressoCadastro }) {
  return (
    <div className="grid max-w-texto gap-sistema-2">
      <p className="m-0 text-meta text-sistema-texto-secundario">
        Guia atual · {progresso.concluidos} de {progresso.total} passos{' '}
        {progresso.identificacaoConfirmada ? 'obrigatórios' : 'clínicos obrigatórios'} concluídos
      </p>
      {progresso.retomar ? (
        <p className="m-0 text-meta">
          Retomar em {PASSOS_CADASTRO.find(({ id }) => id === progresso.retomar)?.rotulo}
        </p>
      ) : null}
      <progress
        aria-label="Passos obrigatórios concluídos"
        value={progresso.concluidos}
        max={progresso.total}
        className="h-2 w-full accent-sistema-acao"
      />
    </div>
  );
}

type EstadoRepasse = NonNullable<ProgressoDaVisita['estadoRepasse']>;
type LerAtribuicao = (sinal: AbortSignal, estado: EstadoRepasse) => Promise<string | undefined>;

function RepasseInicial({
  estado,
  ler,
}: {
  estado: EstadoRepasse;
  ler: LerAtribuicao;
}) {
  const [instante, definirInstante] = useState<string>();
  useEffect(() => {
    const controle = new AbortController();
    void ler(controle.signal, estado).then((valor) => {
      if (!controle.signal.aborted) definirInstante(valor);
    });
    return () => controle.abort();
  }, [ler, estado]);
  if (!instante) return null;
  const data = new Date(instante);
  const minutos = Math.floor((Date.now() - data.getTime()) / 60000);
  const tempo =
    minutos < 1
      ? 'menos de 1 min'
      : minutos < 60
        ? `${minutos} min`
        : minutos < 1440
          ? `${Math.floor(minutos / 60)} h`
          : minutos < 2880
            ? '1 dia'
            : `${Math.floor(minutos / 1440)} dias`;
  const hora = data.toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Sao_Paulo',
  });
  return (
    <p className="m-0 min-w-0 wrap-anywhere text-meta">
      Completar o cadastro do caso · {estado === 'pendente' ? 'Pendente' : 'Em andamento'} ·{' '}
      Atribuída a você{' '}
      <time dateTime={instante} title={hora}>
        há {tempo}
        <span className="sr-only"> ({hora}, horário de Brasília)</span>
      </time>
    </p>
  );
}

export function ResumoCadastroGuiado({
  pacienteId,
  ler,
  aoRecusar,
  lerAtribuicao,
}: PropsProgresso & { lerAtribuicao: LerAtribuicao }) {
  const { leitura, tentarNovamente } = usarProgresso(ler, true, aoRecusar);
  return (
    <section
      aria-labelledby="cadastro-guiado-resumo"
      className="grid min-w-0 justify-items-start gap-sistema-3 rounded-superficie bg-sistema-superficie p-sistema-4 shadow-cartao"
    >
      <h3 id="cadastro-guiado-resumo" className="m-0 text-item">
        Cadastro do caso
      </h3>
      {leitura.estado === 'carregando' ? (
        <output className="text-meta">Conferindo dados gravados…</output>
      ) : leitura.estado === 'erro' ? (
        <>
          <p className="m-0 text-meta">{mensagemFalha(leitura.erro)}</p>
          <Botao peso="secundario" aoAtivar={tentarNovamente}>
            Tentar novamente
          </Botao>
        </>
      ) : (
        <>
          <MedidorCadastro progresso={leitura.progresso} />
          {leitura.progresso.estadoRepasse ? (
            <RepasseInicial
              key={leitura.progresso.estadoRepasse}
              estado={leitura.progresso.estadoRepasse}
              ler={lerAtribuicao}
            />
          ) : null}
          {temLeituraIndisponivel(leitura.progresso) ? (
            <p className="m-0 text-meta">Parte do progresso está sem confirmação.</p>
          ) : null}
          {leitura.progresso.retomar ? (
            <a
              data-atalho-da-visao=""
              className={classesBotao({ peso: 'secundario' })}
              href={hashFicha(pacienteId, secaoDoPassoCadastro(leitura.progresso.retomar))}
            >
              Continuar cadastro
            </a>
          ) : (
            <p className="m-0 text-meta">
              {leitura.progresso.identificacaoConfirmada
                ? 'Cadastro completo.'
                : 'Cadastro clínico completo.'}
            </p>
          )}
        </>
      )}
    </section>
  );
}

export function PainelCadastroGuiado({
  passo,
  ler,
  aoRecusar,
  navegar,
  criarObjetivo,
  segueParaPreAnamnese,
  children,
}: Omit<PropsProgresso, 'pacienteId'> & {
  passo?: PassoCadastro;
  navegar: (secao: string) => void;
  criarObjetivo: () => void;
  segueParaPreAnamnese?: boolean;
  children?: ReactNode;
}) {
  const { leitura, tentarNovamente } = usarProgresso(ler, false, aoRecusar);
  const titulo = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    titulo.current?.focus();
  }, []);

  const indice = PASSOS_CADASTRO.findIndex(({ id }) => id === passo);
  const atual = PASSOS_CADASTRO[indice];
  const anterior = PASSOS_CADASTRO[indice - 1];
  const seguinte = PASSOS_CADASTRO[indice + 1];
  const progresso = leitura.estado === 'pronta' ? leitura.progresso : undefined;
  const retomar = progresso?.retomar;
  const aviso = atual && instrucoes[atual.id];

  return (
    <section aria-labelledby="cadastro-guiado-titulo" className="grid min-w-0 gap-sistema-5">
      <header className="grid min-w-0 gap-sistema-3 rounded-superficie border border-sistema-contorno bg-sistema-superficie p-sistema-4 lateral:p-sistema-5">
        {atual ? (
          <p className="m-0 text-meta text-sistema-texto-secundario">
            Passo {indice + 1} de {PASSOS_CADASTRO.length}
          </p>
        ) : null}
        <h2 id="cadastro-guiado-titulo" ref={titulo} tabIndex={-1} className="m-0 text-secao">
          {atual?.rotulo ?? 'Cadastro do caso'}
        </h2>
        {aviso ? <p className="m-0 max-w-texto text-corpo">{aviso.dica}</p> : null}
        {aviso?.exemplo ? (
          <p className="m-0 max-w-texto text-meta text-sistema-texto-secundario">
            Exemplo fictício: {aviso.exemplo}
          </p>
        ) : null}
        {leitura.estado === 'carregando' ? (
          <output className="text-meta">Conferindo dados gravados…</output>
        ) : null}
        {leitura.estado === 'erro' ? (
          <EstadoErro
            titulo="Não foi possível conferir o progresso."
            acao={
              <Botao peso="secundario" aoAtivar={tentarNovamente}>
                Tentar novamente
              </Botao>
            }
          />
        ) : null}
        {progresso ? (
          <>
            <MedidorCadastro progresso={progresso} />
            {temLeituraIndisponivel(progresso) ? (
              <div className="flex flex-wrap items-center gap-sistema-2 text-meta">
                <span>Parte do progresso está sem confirmação.</span>
                <Botao peso="discreto" aoAtivar={tentarNovamente}>
                  Conferir novamente
                </Botao>
              </div>
            ) : null}
            <details>
              <summary className="cursor-pointer text-meta">Ver todos os passos</summary>
              <ol className="m-0 grid gap-sistema-1 pl-6 text-meta">
                {PASSOS_CADASTRO.map(({ id, rotulo }) => (
                  <li key={id} aria-current={id === passo ? 'step' : undefined}>
                    {rotulo} ·{' '}
                    {id === 'saude' && progresso.passos[id] === 'pendente'
                      ? 'Opcional'
                      : rotuloDoEstado[progresso.passos[id]]}
                  </li>
                ))}
              </ol>
            </details>
          </>
        ) : null}
      </header>
      {children}
      <div className="flex min-w-0 flex-wrap gap-sistema-2">
        {anterior && anterior.id !== 'identificacao' ? (
          <Botao peso="secundario" aoAtivar={() => navegar(secaoDoPassoCadastro(anterior.id))}>
            Passo anterior
          </Botao>
        ) : null}
        {atual && seguinte ? (
          <Botao
            peso="secundario"
            aoAtivar={() =>
              navegar(secaoDoPassoCadastro(segueParaPreAnamnese ? passoPreAnamnese : seguinte.id))
            }
          >
            {progresso?.passos[atual.id] === 'concluido' ? 'Continuar' : 'Pular por agora'}
          </Botao>
        ) : null}
        {atual?.id === 'sintese' && progresso?.passos.sintese !== 'concluido' ? (
          <Botao peso="secundario" aoAtivar={() => navegar('visao')}>
            Pular por agora
          </Botao>
        ) : null}
        {!atual && retomar ? (
          <Botao peso="principal" aoAtivar={() => navegar(secaoDoPassoCadastro(retomar))}>
            Continuar cadastro
          </Botao>
        ) : null}
        {!atual && progresso && !retomar ? (
          <Botao peso="principal" aoAtivar={criarObjetivo}>
            Criar o primeiro objetivo do plano
          </Botao>
        ) : null}
        <Botao peso="discreto" aoAtivar={() => navegar('visao')}>
          {progresso && !retomar ? 'Voltar à Visão do caso' : 'Sair e continuar depois'}
        </Botao>
      </div>
    </section>
  );
}
