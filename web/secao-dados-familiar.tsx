/* Dados da pessoa acompanhada vistos pela conta de família, reconstruído em React sobre a ilha
 * (`web/ponte/ilha.ts`).
 *
 * O contrato exportado não muda: `montarDadosFamiliar(raiz, pacienteId, servico,
 * acessoPerdido) => desmontar`.
 *
 * VIS-012: os dois `if (!ativa) return` da versão imperativa desapareceram — `ilha()`
 * desmonta a raiz React e os efeitos são cancelados por construção. O guardião de
 * `numero !== geracao` virou `valida` dentro do efeito, como nas demais telas migradas:
 * ele impede a resposta de uma consulta anterior sobrescrever a seguinte.
 *
 * O que NÃO mudou (VIS-018): `acessoPerdido` continua com o contrato `(erro) => boolean`
 * — devolve se JÁ tratou a recusa — e esta seção não mostra mensagem de erro nem oferece
 * nova tentativa quando ele devolve `true`; o estado fica exatamente como estava. Só
 * quando `acessoPerdido` devolve `false` é que a seção assume o erro e oferece "Tentar
 * novamente". O paciente devolvido é sempre conferido contra o `pacienteId` pedido antes
 * de ir para a tela.
 */
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { type ClienteFFCM, exigeNovoAcesso, FalhaApi } from './api.js';
import { CadastroRelatoPortal } from './cadastro-relato-portal.js';
import { mensagemFalhaFamilia } from './tom-familia.js';
import { Botao } from './componentes/ui/botao.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import './estilos/tema.css';

type ServicoDadosFamiliar = Pick<ClienteFFCM, 'consultarPacienteFamiliar'>;

/** Dados que a conta de família pode consultar do paciente vinculado. */
type PacienteFamiliar = Awaited<ReturnType<ClienteFFCM['consultarPacienteFamiliar']>>;

export function TelaDadosFamiliar({
  pacienteId,
  servico,
  acessoPerdido,
}: {
  pacienteId: string;
  servico: ServicoDadosFamiliar;
  acessoPerdido: (erro: unknown) => boolean;
}) {
  const [status, definirStatus] = useState('Abrindo os dados…');
  const [erro, definirErro] = useState(false);
  const [paciente, definirPaciente] = useState<PacienteFamiliar | null>(null);
  const [tentativa, definirTentativa] = useState(0);

  const servicoAtual = useRef(servico);
  servicoAtual.current = servico;
  const acessoPerdidoAtual = useRef(acessoPerdido);
  acessoPerdidoAtual.current = acessoPerdido;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tentativa` não é lida no corpo de propósito — é o GATILHO de recarga que o botão "Tentar novamente" incrementa.
  useEffect(() => {
    let valida = true;
    // Dentro do efeito o React já aplica o lote depois dele; `flushSync` aqui só avisaria.
    definirErro(false);
    definirStatus('Abrindo os dados…');
    definirPaciente(null);
    servicoAtual.current
      .consultarPacienteFamiliar(pacienteId)
      .then((recebido) => {
        if (!valida) return;
        if (recebido.id !== pacienteId)
          throw new Error('Paciente retornado não corresponde à consulta.');
        flushSync(() => {
          definirPaciente(recebido);
          definirStatus('');
        });
      })
      .catch((erroRecebido: unknown) => {
        if (!valida || acessoPerdidoAtual.current(erroRecebido)) return;
        flushSync(() => {
          definirErro(true);
          definirStatus(mensagemFalhaFamilia(erroRecebido));
        });
      });
    return () => {
      valida = false;
    };
  }, [pacienteId, tentativa]);

  return (
    <div className="grid min-w-0 gap-sistema-4">
      <h2 className="m-0 font-sans text-secao">Dados da pessoa acompanhada</h2>
      {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o gancho que as telas e as provas já usam. */}
      <p
        role="status"
        aria-live="polite"
        data-tone={erro ? 'error' : undefined}
        className="m-0 max-w-texto text-corpo text-sistema-texto-secundario empty:hidden"
      >
        {status}
      </p>
      <Esqueleto ocupado={!erro && !paciente}>
        {paciente ? (
          <dl className="m-0 grid min-w-0 max-w-texto gap-sistema-3 rounded-superficie bg-sistema-superficie p-sistema-4 text-corpo shadow-cartao lateral:p-sistema-5">
            <div className="grid min-w-0 gap-sistema-1">
              <dt className="text-meta text-sistema-texto-secundario">Nome</dt>
              <dd className="m-0 min-w-0 wrap-anywhere">{paciente.nome}</dd>
            </div>
            <div className="grid min-w-0 gap-sistema-1">
              <dt className="text-meta text-sistema-texto-secundario">Nome de preferência</dt>
              <dd className="m-0 min-w-0 wrap-anywhere">
                {paciente.nome_preferencia ?? 'Não informado'}
              </dd>
            </div>
          </dl>
        ) : null}
      </Esqueleto>
      <Botao
        peso="secundario"
        hidden={!erro}
        className="m-0 justify-self-start"
        aoAtivar={() => definirTentativa((valor) => valor + 1)}
      >
        Tentar novamente
      </Botao>
    </div>
  );
}

type ServicoRelatoFamiliar = Pick<
  ClienteFFCM,
  'consultarCadastroRelatoPortal' | 'operarCadastroRelatoPortal'
>;
type PropsRelatoFamiliar = {
  dados: Pick<PacienteFamiliar, 'id' | 'nome' | 'nome_preferencia'>;
  escopoSessao: string;
  servico: ServicoRelatoFamiliar;
  aoPerderAcesso: (erro: unknown) => void;
};

export function SecaoCadastroRelatoFamiliar(props: PropsRelatoFamiliar) {
  return (
    <CadastroRelatoDisponivel
      key={JSON.stringify([props.escopoSessao, props.dados.id])}
      {...props}
    />
  );
}

function CadastroRelatoDisponivel({
  dados,
  escopoSessao,
  servico,
  aoPerderAcesso,
}: PropsRelatoFamiliar) {
  const [aberto, definirAberto] = useState(false);
  const [indisponivel, definirIndisponivel] = useState(false);

  return (
    <details
      className="portal-familia-cartao"
      onToggle={(evento) => {
        definirAberto(evento.currentTarget.open);
        if (!evento.currentTarget.open) definirIndisponivel(false);
      }}
    >
      <summary className="cursor-pointer text-corpo font-semibold">Cadastro e relato</summary>
      {aberto &&
        (indisponivel ? (
          <p>O cadastro e relato está indisponível neste momento.</p>
        ) : (
          <CadastroRelatoPortal
            dados={dados}
            escopoSessao={escopoSessao}
            acessoPerdido={(erro) => {
              if (erro instanceof FalhaApi && erro.status === 404) {
                definirIndisponivel(true);
                return true;
              }
              if (!exigeNovoAcesso(erro)) return false;
              definirAberto(false);
              aoPerderAcesso(erro);
              return true;
            }}
            consultar={(id, sinal) => servico.consultarCadastroRelatoPortal(id, sinal)}
            executar={(id, comando, sinal) =>
              servico.operarCadastroRelatoPortal(id, comando, sinal)
            }
          />
        ))}
    </details>
  );
}
