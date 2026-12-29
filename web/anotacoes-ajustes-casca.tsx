import { createPortal } from 'react-dom';
import './estilos/anotar-apresentacao.css';
import { NotebookPen } from 'lucide-react';
import {
  type MouseEvent,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  abrirAnotacoes,
  assinarJanelaAnotacoes,
  faseAnotacoes,
  formatarDataAnotacao,
  limiteTextoAnotacao,
  prefixoAnotacoes,
  type telaAnotacao,
  textoDasAnotacoes,
} from './anotacoes-ajustes.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { Dialogo } from './componentes/ui/dialogo.js';

const faseAtual = () => faseAnotacoes(Date.now());
const erroArmazenamento = 'Não foi possível usar o armazenamento deste navegador.';
const erroSalvar = 'Não foi possível salvar a anotação. Confira o armazenamento do navegador.';

export function useAnotacoesAjustes(
  conta: string | undefined,
  tela: ReturnType<typeof telaAnotacao>,
  aoSair: () => void,
  contextoDaTela: string,
) {
  const fase = useSyncExternalStore(assinarJanelaAnotacoes, faseAtual);
  const [, atualizar] = useState(0);
  const [abertaEm, definirAbertaEm] = useState<number | null>(null);
  const [texto, definirTexto] = useState('');
  const [erro, definirErro] = useState('');
  const [avisoConta, definirAvisoConta] = useState('');
  const [contaQuePediuSaida, definirContaQuePediuSaida] = useState<string | null>(null);
  const [avisoSaida, definirAvisoSaida] = useState('');
  const [salva, definirSalva] = useState(false);
  const campo = useRef<HTMLTextAreaElement>(null);

  const fechar = useCallback(() => {
    definirAbertaEm(null);
    definirTexto('');
    definirErro('');
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: A mudança de conta ou tela encerra o editor antes de pintar.
  useLayoutEffect(() => {
    fechar();
    definirAvisoConta('');
    definirContaQuePediuSaida(null);
    definirAvisoSaida('');
    definirSalva(false);
  }, [conta, tela, contextoDaTela, fechar]);

  useLayoutEffect(() => {
    if (!conta) return;
    const prefixo = prefixoAnotacoes(conta);
    function aoMudar(evento: StorageEvent) {
      if (evento.key === null || evento.key.startsWith(prefixo)) atualizar((valor) => valor + 1);
    }
    window.addEventListener('storage', aoMudar);
    return () => window.removeEventListener('storage', aoMudar);
  }, [conta]);

  let ativa = false;
  let temNotas = false;
  let notas: ReturnType<ReturnType<typeof abrirAnotacoes>['lerNotas']> = [];
  if (conta) {
    try {
      const caderno = abrirAnotacoes(window.localStorage, conta);
      ({ ativa, temNotas } = caderno.consultar());
      if (temNotas) notas = caderno.lerNotas();
    } catch {
      // A conta ainda pode tentar ativar e receber a mensagem de erro.
    }
  }
  const podeAnotar = Boolean(conta && fase === 'coleta' && ativa);

  useLayoutEffect(() => {
    if (!podeAnotar) fechar();
  }, [podeAnotar, fechar]);

  useLayoutEffect(() => {
    if (!salva) return;
    const timer = setTimeout(() => definirSalva(false), 2600);
    return () => clearTimeout(timer);
  }, [salva]);

  if (!conta) return null;

  function alternar(identidade: string) {
    definirAvisoConta('');
    try {
      const alterou = abrirAnotacoes(window.localStorage, identidade).definirAtiva(
        !ativa,
        Date.now(),
      );
      if (alterou) atualizar((valor) => valor + 1);
    } catch {
      definirAvisoConta(erroArmazenamento);
    }
  }

  function exportar(identidade: string) {
    try {
      const notas = abrirAnotacoes(window.localStorage, identidade).lerNotas();
      if (notas.length === 0) return 'Nenhuma anotação disponível neste navegador.';
      const arquivo = new Blob([textoDasAnotacoes(notas), '\n'], {
        type: 'text/plain;charset=utf-8',
      });
      const url = URL.createObjectURL(arquivo);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'anotacoes-de-ajustes.txt';
      try {
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 0);
      }
    } catch {
      return 'Não foi possível exportar as anotações deste navegador.';
    }
  }

  function fecharConfirmacaoSaida() {
    definirContaQuePediuSaida(null);
    definirAvisoSaida('');
  }

  function pedirSaida(evento: MouseEvent<HTMLButtonElement>, identidade: string) {
    let precisaConfirmar = temNotas;
    try {
      // Uma outra aba pode ter salvo desde o último render.
      precisaConfirmar = abrirAnotacoes(window.localStorage, identidade).consultar().temNotas;
    } catch {
      // Se a leitura falhar agora, mantém a última informação disponível.
    }
    if (!precisaConfirmar) {
      aoSair();
      return;
    }
    evento.currentTarget.focus();
    definirContaQuePediuSaida(identidade);
  }

  function salvar(identidade: string) {
    const conteudo = texto.trim();
    if (!conteudo) {
      definirErro('Escreva o ajuste que deseja registrar.');
      campo.current?.focus();
      return false;
    }
    if (document.hidden || faseAtual() !== 'coleta') {
      fechar();
      return false;
    }
    try {
      const registrou = abrirAnotacoes(window.localStorage, identidade).salvar(
        tela,
        conteudo,
        Date.now(),
      );
      if (!registrou) {
        atualizar((valor) => valor + 1);
        return false;
      }
      atualizar((valor) => valor + 1);
      definirSalva(true);
      return true;
    } catch {
      definirErro(erroSalvar);
      campo.current?.focus();
      return false;
    }
  }

  return {
    pedirSaida: (evento: MouseEvent<HTMLButtonElement>) => pedirSaida(evento, conta),
    confirmacaoSaida: (
      <Dialogo
        aberto={contaQuePediuSaida === conta}
        aoFechar={fecharConfirmacaoSaida}
        titulo="Sair e apagar anotações?"
        descricao="Ao sair, as anotações locais serão apagadas deste navegador. Se quiser guardá-las, exporte e confira o download antes de sair."
        medida="decisao"
        acoes={[
          {
            rotulo: 'Exportar anotações',
            fecha: false,
            aoAtivar: () => {
              definirAvisoSaida(exportar(conta) ?? '');
              return undefined;
            },
          },
          { rotulo: 'Voltar', peso: 'principal', focoInicial: true },
          {
            rotulo: 'Sair',
            fecha: false,
            aoAtivar: () => {
              fecharConfirmacaoSaida();
              aoSair();
              return undefined;
            },
          },
        ]}
      >
        <output className="text-meta text-sistema-erro">{avisoSaida}</output>
      </Dialogo>
    ),
    conta:
      fase !== 'coleta' && !temNotas ? null : (
        <div className="grid basis-full gap-sistema-1" data-anotacoes-conta>
          {fase === 'coleta' ? (
            <Botao peso="discreto" aoAtivar={() => alternar(conta)}>
              {ativa ? 'Desativar anotações de ajustes' : 'Ativar anotações de ajustes'}
            </Botao>
          ) : null}
          {temNotas ? (
            <Botao peso="discreto" aoAtivar={() => definirAvisoConta(exportar(conta) ?? '')}>
              Exportar anotações
            </Botao>
          ) : null}
          {avisoConta ? <output className="px-sistema-2 text-meta">{avisoConta}</output> : null}
        </div>
      ),
    acao: podeAnotar
      ? createPortal(
          <div className="anotar-flutuante">
            <output>{salva ? 'Anotação salva neste navegador.' : ''}</output>
            <Botao
              aria-haspopup="dialog"
              aria-label="Anotar ajuste"
              title="Anotar ajuste"
              aoAtivar={(evento) => {
                if (document.hidden || faseAtual() !== 'coleta') return;
                evento.currentTarget.focus();
                definirSalva(false);
                definirAbertaEm(Date.now());
              }}
            >
              <NotebookPen aria-hidden="true" size={18} /> <span>Anotar ajuste</span>
              {notas.length > 0 ? <b>{notas.length}</b> : null}
            </Botao>
          </div>,
          document.body,
        )
      : null,
    dialogo: podeAnotar ? (
      <Dialogo
        aberto={abertaEm !== null}
        aoFechar={fechar}
        titulo="Anotar ajuste"
        descricao="Use esta nota para registrar ajustes. Não inclua nomes nem dados de pacientes. As anotações ficam só neste navegador. Exporte antes de sair da conta."
        comFechar={false}
        acoes={[
          { rotulo: 'Cancelar', peso: 'discreto' },
          { rotulo: 'Salvar anotação', peso: 'principal', aoAtivar: () => salvar(conta) },
        ]}
      >
        <p className="m-0 mb-sistema-3 text-meta text-sistema-texto-secundario">
          <strong>{tela}</strong>
          {abertaEm === null ? null : ` · ${formatarDataAnotacao(abertaEm)} (Brasília)`}
        </p>
        <AreaTexto
          id="anotacao-ajuste-texto"
          ref={campo}
          rotulo="O que precisa de ajuste?"
          dica="Até 2.000 caracteres."
          erro={erro || undefined}
          maxLength={limiteTextoAnotacao}
          value={texto}
          onChange={(evento) => {
            definirTexto(evento.currentTarget.value);
            definirErro('');
          }}
        />
        {notas.length ? (
          <details className="anotar-revisao">
            <summary>Revisar anotações ({notas.length})</summary>
            <ol>
              {notas.map((nota) => (
                <li key={nota.data + nota.tela}>
                  <strong>{nota.tela}</strong> · {formatarDataAnotacao(nota.data)}
                  <p>{nota.texto}</p>
                </li>
              ))}
            </ol>
            <Botao
              peso="discreto"
              aoAtivar={() => definirAvisoConta(exportar(conta) ?? 'Arquivo de anotações gerado.')}
            >
              Baixar anotações
            </Botao>
            <output className="text-meta">{avisoConta}</output>
          </details>
        ) : null}
      </Dialogo>
    ) : null,
  };
}
