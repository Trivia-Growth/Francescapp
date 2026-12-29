import { DicaContextual } from './componentes/ui/dica-contextual.js';
/* Pendências do caso (FR-027) e sinal operacional (FR-028) na ficha.
 *
 * O efeito de carregamento invalida a leitura anterior quando muda o caso.
 * Sinais e tratativas ficam na aba Pendências. A periodicidade é editada em Preferências.
 *
 * O que NÃO mudou, de propósito (VIS-018):
 *
 * - O sinal nunca é lido como avaliação clínica: `avisoSinalOperacional` aparece junto do
 *   estado, nunca escondido.
 * - Resolver nunca apaga a origem: o registro resolvido continua listado, com "Reabrir".
 * - O editor de periodicidade só é montado quando `sinal.perfil_escrita_acordo` autoriza;
 *   esconder o formulário é conveniência de interface, a recusa real continua no banco.
 * - "Escritas no plantão" distingue três leituras: sem fonte (`listarPendenciasEscritas`
 *   não passada) não aparece nada; fonte que falhou (`null`) avisa que a leitura falhou
 *   sem dizer que não há pendência; fonte vazia (`[]`) também não desenha a seção — só
 *   quando há pelo menos um item escrito a seção aparece com conteúdo.
 *
 * **O DOM continua dono do valor dos campos do acordo.** Os campos são NÃO controlados,
 * como na versão imperativa, e a leitura é por `name` via `valorDe` de
 * `web/telas/formulario.tsx`. O `<select>` de "Atribuir a" ouve `change` NATIVO, ligado
 * direto ao próprio nó — não pela delegação do React —, pela mesma razão documentada em
 * `web/telas/formulario.tsx`: as provas de tela despacham `new Event('change')` sem
 * `bubbles`, que não alcança a raiz onde o React escuta. O `<form>` do acordo usa o
 * próprio `Formulario`, que já resolve o mesmo problema para `submit`.
 *
 * Por que o formulário do acordo carrega `key={versão do acordo}`: a versão imperativa
 * reconstruía o `<form>` inteiro a cada desenho, e um acordo salvo com sucesso aparecia
 * com os valores que o servidor confirmou. Os campos aqui são não controlados — sem
 * remontar, o React preservaria o que a pessoa digitou por cima da confirmação do
 * servidor. A troca de `key` força a remontagem só quando a versão do acordo muda. Pela
 * mesma razão, cada item de pendência carrega `chave_origem` e `estado` na própria chave:
 * o `<select>` de atribuição é ação, não leitura, e deve voltar a "Escolha uma pessoa"
 * depois que o servidor confirma a mudança de estado.
 */
import { CalendarDays, ListChecks } from 'lucide-react';
import { CabecalhoSecaoFicha } from './cabecalho-secao-ficha.js';
import { LoaderCircle } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { PendenciaPlantaoHttp } from '../packages/contracts/src/ficha-plantao-http.js';
import {
  avisoSinalOperacional,
  rotulosEstadoPendencia,
  rotulosEstadoSinal,
  rotulosTipoPendencia,
  type AcaoPendencia,
  type Pendencia,
  type SalvarAcordo,
  type SinalOperacional,
  type TratarPendencia,
} from '../packages/contracts/src/pendencia.js';
import type { ResponsavelOpcao } from './acompanhamento-caso.js';
import { exigeNovoAcesso, FalhaApi, mensagemFalha } from './api.js';
import { Botao, classesBotao } from './componentes/ui/botao.js';
import { CampoData } from './componentes/ui/campo-data.js';
import { Campo } from './componentes/ui/campo.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { EstadoErro } from './componentes/ui/estado-erro.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { dataDeInstante } from './datas.js';
import { hashFicha } from './ficha-paciente.js';
import './estilos/tema.css';
import { Formulario, valorDe } from './telas/formulario.js';
import type { LeiturasGuardadas } from './visao-caso.js';

export type ServicoPendencias = {
  consultar(pacienteId: string): Promise<SinalOperacional>;
  acordar(pacienteId: string, acordo: SalvarAcordo): Promise<SinalOperacional>;
  tratar(pacienteId: string, tratativa: TratarPendencia): Promise<SinalOperacional>;
};

function dataCivil(valor: string | null | undefined): string {
  if (!valor) return '';
  const [ano, mes, dia] = valor.split('-');
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : valor;
}

/** Ações oferecidas por estado. Nenhuma delas apaga a origem: todas gravam um evento
 *  novo contra a mesma chave de origem (FR-027). "Reabrir" existe para desfazer uma
 *  resolução sem apagar o registro de que ela aconteceu. */
function acoesDisponiveis(estado: Pendencia['estado']): { acao: AcaoPendencia; rotulo: string }[] {
  if (estado === 'resolvida') return [{ acao: 'reaberta', rotulo: 'Reabrir' }];
  return [
    ...(estado === 'aberta' ? [{ acao: 'reconhecida' as const, rotulo: 'Reconhecer' }] : []),
    { acao: 'atribuida' as const, rotulo: 'Atribuir' },
    { acao: 'resolvida' as const, rotulo: 'Resolver' },
  ];
}

const classeCartao =
  'min-w-0 rounded-superficie bg-sistema-superficie p-sistema-4 shadow-cartao lateral:p-sistema-5';
const classeLista = `m-0 grid list-none ${classeCartao}`;
const classeItem =
  'grid min-w-0 gap-sistema-2 border-b border-sistema-divisor py-sistema-3 first:pt-0 last:border-0 last:pb-0';

/** O indicador de ação em curso. A mensagem acessível continua no `role="status"` da
 *  tela; isto é só a pintura. */
function Indicador() {
  return (
    <LoaderCircle size={16} className="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
  );
}

/** O `<select>` de "Atribuir a" ouve `change` DIRETO no próprio nó — não pela delegação
 *  do React — pela razão documentada no cabeçalho do arquivo. */
function SelecaoAtribuir({
  equipe,
  disabled,
  aoEscolher,
}: {
  equipe: readonly ResponsavelOpcao[];
  disabled: boolean;
  aoEscolher: (usuarioId: string) => void;
}) {
  const id = useId();
  const referencia = useRef<HTMLSelectElement>(null);
  const escolher = useRef(aoEscolher);
  escolher.current = aoEscolher;
  useEffect(() => {
    const no = referencia.current;
    if (!no) return;
    const ouvir = () => {
      if (!no.value) return;
      escolher.current(no.value);
    };
    no.addEventListener('change', ouvir);
    return () => no.removeEventListener('change', ouvir);
  }, []);
  return (
    <SelecaoAprimorada
      id={id}
      rotulo="Atribuir a"
      classeEnvelope="mb-0 min-w-0 max-w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-sistema-2 [&>label]:mb-0 [&_[role=combobox]]:m-0"
      ref={referencia}
      disabled={disabled}
      defaultValue=""
    >
      <option value="">Escolha uma pessoa</option>
      {equipe
        .filter((opcao) => opcao.ativo)
        .map((opcao) => (
          <option key={opcao.usuario_id} value={opcao.usuario_id}>
            {opcao.rotulo}
          </option>
        ))}
    </SelecaoAprimorada>
  );
}

function PendenciaItem({
  pendencia,
  equipe,
  gravando,
  aoAplicar,
}: {
  pendencia: Pendencia;
  equipe: readonly ResponsavelOpcao[];
  gravando: boolean;
  aoAplicar: (tratativa: TratarPendencia) => void;
}) {
  const marcas: string[] = [];
  if (pendencia.desde) marcas.push(`Desde ${dataCivil(pendencia.desde)}`);
  if (pendencia.atribuido_usuario_id)
    marcas.push(
      `Atribuída a ${
        equipe.find((opcao) => opcao.usuario_id === pendencia.atribuido_usuario_id)?.rotulo ??
        'pessoa da equipe'
      }`,
    );
  if (pendencia.tratada_em && dataDeInstante(pendencia.tratada_em))
    marcas.push(`Última tratativa em ${dataDeInstante(pendencia.tratada_em)}`);

  const acoes = acoesDisponiveis(pendencia.estado).filter(
    ({ acao }) => acao !== 'atribuida' || equipe.some((opcao) => opcao.ativo),
  );

  return (
    <li data-tipo={pendencia.tipo} data-estado={pendencia.estado} className={classeItem}>
      <p className="m-0 wrap-anywhere text-item">{rotulosTipoPendencia[pendencia.tipo]}</p>
      <p className="m-0 max-w-texto wrap-anywhere whitespace-pre-wrap text-corpo">
        {pendencia.motivo}
      </p>
      <div className="flex min-w-0 flex-wrap items-center gap-sistema-2">
        <MarcaEstado tom={pendencia.estado === 'resolvida' ? 'contorno' : 'padrao'}>
          {`Situação: ${rotulosEstadoPendencia[pendencia.estado]}`}
        </MarcaEstado>
        {marcas.length ? (
          <p className="m-0 wrap-anywhere text-meta text-sistema-texto-secundario">
            {marcas.join(' · ')}
          </p>
        ) : null}
      </div>
      {acoes.length ? (
        <div className="flex min-w-0 flex-wrap items-center gap-sistema-3">
          {acoes.map(({ acao, rotulo }) =>
            acao === 'atribuida' ? (
              <SelecaoAtribuir
                key="atribuida"
                equipe={equipe}
                disabled={gravando}
                aoEscolher={(usuarioId) =>
                  aoAplicar({
                    tipo: pendencia.tipo,
                    chave_origem: pendencia.chave_origem,
                    acao: 'atribuida',
                    atribuido_usuario_id: usuarioId,
                  })
                }
              />
            ) : (
              <Botao
                key={acao}
                className="m-0"
                peso="discreto"
                disabled={gravando}
                aoAtivar={() =>
                  aoAplicar({
                    tipo: pendencia.tipo,
                    chave_origem: pendencia.chave_origem,
                    acao,
                    atribuido_usuario_id: null,
                  })
                }
              >
                {rotulo}
              </Botao>
            ),
          )}
        </div>
      ) : null}
    </li>
  );
}

type Lidas = {
  sinal: SinalOperacional;
  equipe: readonly ResponsavelOpcao[];
  escritas: PendenciaPlantaoHttp[] | null;
};
type Fase = { fase: 'carregando' } | ({ fase: 'pronta' } & Lidas) | { fase: 'erro'; erro: unknown };

/** Interface das pendências do caso (FR-027) e do sinal operacional (FR-028).
 *
 * Duas coisas que a tela nunca faz, porque o requisito proíbe:
 * - não apresenta o sinal como leitura clínica. O aviso de FR-028 aparece junto do estado,
 *   não escondido num rodapé, e "em dia" sempre vem com o motivo que o sustenta;
 * - não esconde a origem de uma pendência resolvida. Resolver muda o estado; a origem
 *   continua listada com o motivo que a gerou e pode ser reaberta.
 *
 * O editor de periodicidade só aparece para quem o servidor autoriza a gravá-lo; esconder
 * o formulário é conveniência, a recusa real continua no banco. */
export function TelaPendenciasCaso({
  pacienteId,
  servico,
  acessoPerdido,
  listarResponsaveis,
  listarPendenciasEscritas,
  guardadas,
  preferencias = false,
}: {
  pacienteId: string;
  preferencias?: boolean;
  servico: ServicoPendencias;
  acessoPerdido: (erro: unknown) => void;
  listarResponsaveis?: () => Promise<ResponsavelOpcao[]>;
  listarPendenciasEscritas?: () => Promise<PendenciaPlantaoHttp[]>;
  /** Leituras da sessão (até 60 s, `lerGuardado` em `main.ts`). A volta à aba mostra o que
   *  já foi lido, recuado pelo Esqueleto, enquanto relê; falha descarta o guardado. */
  guardadas?: LeiturasGuardadas;
}) {
  const [descartada, definirDescartada] = useState(false);
  const [estado, definirEstado] = useState<Fase>(() => {
    const lidas = guardadas?.lido<Lidas>(['pendencias', pacienteId]);
    return lidas ? { fase: 'pronta', ...lidas } : { fase: 'carregando' };
  });
  const [atualizando, definirAtualizando] = useState(false);
  const [tentativa, definirTentativa] = useState(0);
  const guardadasAgora = useRef(guardadas);
  guardadasAgora.current = guardadas;
  const [aviso, definirAviso] = useState('');
  const [avisoTom, definirAvisoTom] = useState<'error' | undefined>(undefined);
  const [erroAcordo, definirErroAcordo] = useState('');

  /* Decisão SÍNCRONA lida no meio de fluxo assíncrono — reentrância de clique ou de
     "change" — mora em ref e é espelhada para a renderização, como nas demais telas
     migradas: ler o `useState` nessas posições devolveria o valor do render anterior. */
  const emCursoRef = useRef(false);
  const [emCurso, marcarEmCurso] = useState(false);
  const definirEmCurso = useCallback((valor: boolean) => {
    emCursoRef.current = valor;
    marcarEmCurso(valor);
  }, []);

  const servicoAtual = useRef(servico);
  servicoAtual.current = servico;
  const listarResponsaveisAtual = useRef(listarResponsaveis);
  listarResponsaveisAtual.current = listarResponsaveis;
  const listarPendenciasEscritasAtual = useRef(listarPendenciasEscritas);
  listarPendenciasEscritasAtual.current = listarPendenciasEscritas;
  const avisarPerda = useRef(acessoPerdido);
  avisarPerda.current = acessoPerdido;
  const visitaAtiva = useRef(false);
  // A recusa só pode limpar a seção que fez o pedido. Invalide a visita ao trocar o painel.
  useLayoutEffect(() => {
    visitaAtiva.current = true;
    return () => {
      visitaAtiva.current = false;
    };
  }, []);

  /** Revalidação de acesso: a raiz é esvaziada ANTES de avisar. */
  const descartarAcesso = useCallback((erro: unknown): boolean => {
    if (!exigeNovoAcesso(erro)) return false;
    flushSync(() => definirDescartada(true));
    avisarPerda.current(erro);
    return true;
  }, []);

  /* As duas consultas saem juntas, e a lista da equipe nunca atrasa a pendência: ela só
     enriquece a atribuição. Em série, uma equipe lenta deixava a tela no esqueleto de
     carregamento sem nada para mostrar (smoke de 13/11/2026). */
  // biome-ignore lint/correctness/useExhaustiveDependencies: a tentativa só existe para repetir a leitura após o erro.
  useEffect(() => {
    let valida = true;
    definirAtualizando(true);
    const ler = async (): Promise<Lidas> => {
      const equipePedida = listarResponsaveisAtual.current
        ? listarResponsaveisAtual.current().catch((erro: unknown) => {
            // Sem a lista da equipe a atribuição fica indisponível, mas a pendência não se perde.
            if (exigeNovoAcesso(erro)) throw erro;
            return [] as ResponsavelOpcao[];
          })
        : Promise.resolve([] as ResponsavelOpcao[]);
      // A ficha de plantão tem interruptor próprio e pode estar desligada: a falha dela
      // não pode derrubar a carteira nem alterar as quatro derivadas. Falha de leitura
      // NÃO pode virar "ninguém escreveu pendência": `null` distingue "não deu para ler"
      // de "leu e não há nenhuma".
      const escritasPedidas: Promise<PendenciaPlantaoHttp[] | null> =
        listarPendenciasEscritasAtual.current
          ? listarPendenciasEscritasAtual.current().catch((erro: unknown) => {
              if (exigeNovoAcesso(erro)) throw erro;
              return null;
            })
          : Promise.resolve([] as PendenciaPlantaoHttp[]);
      const [sinal, equipe, escritas] = await Promise.all([
        servicoAtual.current.consultar(pacienteId),
        equipePedida,
        escritasPedidas,
      ]);
      return { sinal, equipe, escritas };
    };
    const guardar = guardadasAgora.current;
    (async () => {
      try {
        const lidas = await (guardar ? guardar.ler(['pendencias', pacienteId], ler) : ler());
        if (!valida || !visitaAtiva.current) return;
        flushSync(() => {
          definirEstado({ fase: 'pronta', ...lidas });
          definirAtualizando(false);
        });
      } catch (erro) {
        if (!valida || !visitaAtiva.current || descartarAcesso(erro)) return;
        flushSync(() => {
          definirEstado({ fase: 'erro', erro });
          definirAtualizando(false);
        });
      }
    })();
    return () => {
      valida = false;
    };
  }, [pacienteId, descartarAcesso, tentativa]);

  const aplicar = useCallback(
    (tratativa: TratarPendencia) => {
      if (emCursoRef.current) return;
      flushSync(() => {
        definirEmCurso(true);
        definirAviso('Registrando…');
        definirAvisoTom(undefined);
      });
      servicoAtual.current
        .tratar(pacienteId, tratativa)
        .then(
          (atualizado) => {
            if (!visitaAtiva.current) return;
            flushSync(() => {
              definirEstado((atual) =>
                atual.fase === 'pronta' ? { ...atual, sinal: atualizado } : atual,
              );
              definirAviso('');
            });
          },
          (erro: unknown) => {
            if (!visitaAtiva.current || descartarAcesso(erro)) return;
            flushSync(() => {
              definirAviso(mensagemFalha(erro));
              definirAvisoTom('error');
            });
          },
        )
        .finally(() => {
          if (visitaAtiva.current) definirEmCurso(false);
        });
    },
    [pacienteId, descartarAcesso, definirEmCurso],
  );

  const gravarAcordo = useCallback(
    (acordo: SalvarAcordo) => {
      if (emCursoRef.current) return;
      flushSync(() => {
        definirEmCurso(true);
        definirAviso('Salvando periodicidade…');
        definirAvisoTom(undefined);
      });
      servicoAtual.current
        .acordar(pacienteId, acordo)
        .then(
          (atualizado) => {
            if (!visitaAtiva.current) return;
            flushSync(() => {
              definirEstado((atual) =>
                atual.fase === 'pronta' ? { ...atual, sinal: atualizado } : atual,
              );
              definirAviso('Periodicidade atualizada.');
            });
          },
          (erro: unknown) => {
            if (!visitaAtiva.current || descartarAcesso(erro)) return;
            flushSync(() => {
              if (erro instanceof FalhaApi && erro.status === 409) {
                definirAviso(
                  'A periodicidade mudou em outra sessão. Confira os valores atualizados.',
                );
                definirEstado({ fase: 'carregando' });
                definirTentativa((valor) => valor + 1);
              } else definirAviso(mensagemFalha(erro));
              definirAvisoTom('error');
            });
          },
        )
        .finally(() => {
          if (visitaAtiva.current) definirEmCurso(false);
        });
    },
    [pacienteId, descartarAcesso, definirEmCurso],
  );

  function enviarAcordo(formulario: HTMLFormElement, sinalAtual: SinalOperacional) {
    const opcional = valorDe(formulario, 'dias_entre_atualizacoes').trim();
    const entre = opcional === '' ? null : Number(opcional);
    if (entre !== null && (!Number.isInteger(entre) || entre < 1 || entre > 365)) {
      definirErroAcordo('Informe de 1 a 365 dias, ou deixe em branco.');
      (
        formulario.elements.namedItem('dias_entre_atualizacoes') as HTMLInputElement | null
      )?.focus();
      return;
    }
    definirErroAcordo('');
    gravarAcordo({
      versao_esperada: sinalAtual.acordo?.versao ?? 0,
      dias_entre_atualizacoes: entre,
      dias_antecedencia_revisao: Number(valorDe(formulario, 'dias_antecedencia_revisao')),
      dias_retorno_encaminhamento: Number(valorDe(formulario, 'dias_retorno_encaminhamento')),
      proxima_revisao_em:
        valorDe(formulario, 'proxima_revisao_em') === ''
          ? null
          : valorDe(formulario, 'proxima_revisao_em'),
    });
  }

  if (descartada) return null;

  if (estado.fase === 'carregando')
    return (
      <div className="grid min-w-0 gap-4">
        <Esqueleto ocupado />
        {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o gancho que as provas procuram. */}
        <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave">
          {preferencias ? 'Consultando periodicidade…' : 'Carregando pendências…'}
        </p>
      </div>
    );

  if (estado.fase === 'erro')
    return (
      <EstadoErro
        titulo={mensagemFalha(estado.erro)}
        texto={
          preferencias
            ? 'Não foi possível consultar a periodicidade do caso.'
            : 'As pendências não foram carregadas. Isto não quer dizer que não existam.'
        }
        acao={
          <Botao
            peso="secundario"
            aoAtivar={() => {
              definirEstado({ fase: 'carregando' });
              definirTentativa((valor) => valor + 1);
            }}
          >
            Tentar novamente
          </Botao>
        }
      />
    );

  const { sinal, equipe, escritas } = estado;
  const { acordo } = sinal;
  const dias = (valor: number) => `${valor} ${valor === 1 ? 'dia' : 'dias'}`;
  const resumoAcordo = acordo ? (
    <dl className="m-0 grid min-w-0 gap-sistema-2 text-corpo">
      {[
        [
          'Atualizar o caso',
          acordo.dias_entre_atualizacoes
            ? `A cada ${dias(acordo.dias_entre_atualizacoes)}`
            : 'A combinar',
        ],
        ['Avisar sobre a revisão', `${dias(acordo.dias_antecedencia_revisao)} antes`],
        ['Cobrar retorno do encaminhamento', `Em ${dias(acordo.dias_retorno_encaminhamento)}`],
        [
          'Revisão do caso',
          acordo.proxima_revisao_em ? dataCivil(acordo.proxima_revisao_em) : 'Sem data',
        ],
      ].map(([rotulo, valor]) => (
        <div
          key={rotulo}
          className="flex flex-wrap items-baseline justify-between gap-x-sistema-3 gap-y-1 border-b border-sistema-divisor/60 pb-sistema-2 last:border-none last:pb-0"
        >
          <dt className="text-meta text-sistema-texto-secundario">{rotulo}</dt>
          <dd className="m-0 font-medium">{valor}</dd>
        </div>
      ))}
    </dl>
  ) : (
    <p className="m-0 wrap-anywhere text-corpo">
      Periodicidade ainda não acordada. A coordenação define esses prazos.
    </p>
  );
  const mensagem = (
    // biome-ignore lint/a11y/useSemanticElements: usado pelos leitores de tela e pelas provas de tratativa.
    <p
      role="status"
      aria-live="polite"
      data-tone={avisoTom}
      className="m-0 max-w-texto wrap-anywhere text-meta text-sistema-texto-secundario empty:hidden"
    >
      {aviso}
    </p>
  );

  if (preferencias) {
    return (
      <section
        className="francescato-painel grid min-w-0 gap-sistema-3 [--francescato-recuo:var(--espaco-4)] lateral:[--francescato-recuo:var(--espaco-5)]"
        aria-label="Periodicidade do acompanhamento"
      >
        <header className="francescato-painel-cabecalho">
          <h3 className="m-0">
            <CalendarDays size={18} aria-hidden="true" />
            Periodicidade do acompanhamento
          </h3>
        </header>
        {sinal.perfil_escrita_acordo ? (
          <Formulario
            key={sinal.acordo?.versao ?? 'sem-acordo'}
            aoEnviar={(formulario) => enviarAcordo(formulario, sinal)}
            noValidate
            className="m-0 grid min-w-0 max-w-none gap-sistema-3"
          >
            <Campo
              id="pendencia-dias-entre-atualizacoes"
              classeEnvelope="mb-0 max-w-formulario"
              name="dias_entre_atualizacoes"
              rotulo="Frequência de atualização (dias)"
              placeholder="ex.: 7"
              dicaContextual="diasEntreAtualizacoes"
              tipo="number"
              inputMode="numeric"
              min={1}
              max={365}
              defaultValue={sinal.acordo?.dias_entre_atualizacoes ?? ''}
              erro={erroAcordo}
            />
            <Campo
              id="pendencia-dias-antecedencia-revisao"
              classeEnvelope="mb-0 max-w-formulario"
              name="dias_antecedencia_revisao"
              rotulo="Antecedência do aviso de revisão (dias)"
              dicaContextual="antecedenciaAvisoRevisao"
              placeholder="ex.: 14"
              tipo="number"
              inputMode="numeric"
              min={1}
              max={180}
              required
              defaultValue={sinal.acordo?.dias_antecedencia_revisao ?? 14}
            />
            <Campo
              id="pendencia-dias-retorno-encaminhamento"
              classeEnvelope="mb-0 max-w-formulario"
              name="dias_retorno_encaminhamento"
              rotulo="Prazo de retorno de encaminhamentos (dias)"
              placeholder="ex.: 21"
              dicaContextual="diasRetornoEncaminhamento"
              tipo="number"
              inputMode="numeric"
              min={1}
              max={365}
              required
              defaultValue={sinal.acordo?.dias_retorno_encaminhamento ?? 21}
            />
            <CampoData
              id="pendencia-proxima-revisao"
              classeEnvelope="mb-0 max-w-formulario"
              name="proxima_revisao_em"
              rotulo="Revisão do caso acordada"
              placeholder="ex.: dd/mm/aaaa"
              defaultValue={sinal.acordo?.proxima_revisao_em ?? ''}
            />
            <div className="flex flex-wrap justify-end">
              <Botao
                className="m-0"
                peso="principal"
                tipo="submit"
                disabled={emCurso}
                aria-busy={emCurso || undefined}
              >
                Salvar periodicidade
                {emCurso ? <Indicador /> : null}
              </Botao>
            </div>
          </Formulario>
        ) : (
          resumoAcordo
        )}
        {mensagem}
      </section>
    );
  }

  const abertas = sinal.pendencias.filter((item) => item.estado !== 'resolvida');
  const resolvidas = sinal.pendencias.filter((item) => item.estado === 'resolvida');
  const mostrarEscritas = escritas === null || escritas.length > 0;

  return (
    <Esqueleto ocupado={atualizando} className="grid min-w-0 gap-sistema-6">
      <CabecalhoSecaoFicha icone={ListChecks} titulo="Pendências do caso" />

      <div className="ficha-secao-colunas">
        <div className="grid min-w-0 gap-sistema-4">
          <div data-estado={sinal.estado} className={`grid gap-sistema-2 ${classeCartao}`}>
            <div className="flex flex-wrap items-center">
              <MarcaEstado className="justify-self-start">
                {sinal.estado === 'informacao_insuficiente'
                  ? 'Frequência a combinar'
                  : rotulosEstadoSinal[sinal.estado]}
              </MarcaEstado>
              {sinal.estado === 'informacao_insuficiente' ? (
                <DicaContextual dica="periodicidade" rotulo="Frequência de atualização" />
              ) : null}
            </div>
            <p className="m-0 max-w-texto wrap-anywhere text-meta text-sistema-texto-secundario">
              {avisoSinalOperacional}
            </p>
            <p className="m-0 text-(length:--texto-1) text-texto-suave">
              {sinal.ultima_atualizacao_em && dataDeInstante(sinal.ultima_atualizacao_em)
                ? `Última atualização registrada no caso: ${dataDeInstante(sinal.ultima_atualizacao_em)}.`
                : 'Nenhuma atualização registrada neste caso até agora.'}
            </p>
          </div>

          {sinal.pendencias.length ? null : (
            <EstadoVazio
              titulo={
                sinal.estado === 'informacao_insuficiente'
                  ? 'Falta combinar a frequência de atualização do caso.'
                  : 'Nenhuma pendência neste caso.'
              }
            />
          )}

          {abertas.length ? (
            <div className="grid min-w-0 gap-3">
              <h3 className="m-0 font-sans text-item">Em aberto</h3>
              <ul className={classeLista}>
                {abertas.map((pendencia) => (
                  <PendenciaItem
                    key={`${pendencia.chave_origem}:${pendencia.estado}`}
                    pendencia={pendencia}
                    equipe={equipe}
                    gravando={emCurso}
                    aoAplicar={aplicar}
                  />
                ))}
              </ul>
            </div>
          ) : null}

          {resolvidas.length ? (
            <div className="grid min-w-0 gap-3">
              <h3 className="m-0 font-sans text-item">Resolvidas</h3>
              <p className="m-0 max-w-texto wrap-anywhere text-meta text-sistema-texto-secundario">
                Resolver não apaga a origem: o registro continua aqui e pode ser reaberto.
              </p>
              <ul className={classeLista}>
                {resolvidas.map((pendencia) => (
                  <PendenciaItem
                    key={`${pendencia.chave_origem}:${pendencia.estado}`}
                    pendencia={pendencia}
                    equipe={equipe}
                    gravando={emCurso}
                    aoAplicar={aplicar}
                  />
                ))}
              </ul>
            </div>
          ) : null}

          {mostrarEscritas ? (
            <div className="grid min-w-0 gap-3">
              <h3 className="m-0 font-sans text-item">Escritas no plantão</h3>
              {escritas === null ? (
                <p className="m-0 max-w-texto wrap-anywhere text-meta text-sistema-texto-secundario">
                  Não foi possível ler as pendências escritas no plantão agora. Isto não quer dizer
                  que não existam — quer dizer que a leitura falhou. As pendências calculadas acima
                  não dependem dessa consulta.
                </p>
              ) : (
                <>
                  <p className="m-0 max-w-texto wrap-anywhere text-meta text-sistema-texto-secundario">
                    Origem: escrita por pessoa, não deduzida pelo sistema. Resolver é ato explícito,
                    na ficha do plantão.
                  </p>
                  <ul className={classeLista}>
                    {escritas.map((item) => {
                      const marcasEscrita = [
                        `Situação: ${item.situacao === 'aberta' ? 'Aberta' : 'Resolvida'}`,
                        `Declarada por ${
                          equipe.find((opcao) => opcao.usuario_id === item.declarado_por_usuario_id)
                            ?.rotulo ?? 'profissional do plantão'
                        }`,
                        `Plantão ${item.turno_id}`,
                      ];
                      if (dataDeInstante(item.registrado_em))
                        marcasEscrita.push(`Registrada em ${dataDeInstante(item.registrado_em)}`);
                      if (item.resolvido_em && dataDeInstante(item.resolvido_em))
                        marcasEscrita.push(`Resolvida em ${dataDeInstante(item.resolvido_em)}`);
                      return (
                        <li
                          key={`${item.turno_id}:${item.origem}`}
                          data-origem={item.origem}
                          data-estado={item.situacao}
                          className={classeItem}
                        >
                          <p className="m-0 wrap-anywhere text-item">
                            Pendência escrita no plantão
                          </p>
                          <p className="m-0 max-w-texto wrap-anywhere whitespace-pre-wrap text-corpo">
                            {item.texto}
                          </p>
                          <p className="m-0 wrap-anywhere text-meta text-sistema-texto-secundario">
                            {marcasEscrita.join(' · ')}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </div>
          ) : null}
        </div>
        <div className="grid min-w-0 content-start gap-sistema-3">
          <h3 className="m-0 font-sans text-item">Periodicidade acordada para este caso</h3>
          <div className={`grid gap-sistema-2 ${classeCartao}`}>
            {resumoAcordo}
            {sinal.perfil_escrita_acordo ? (
              <a
                className={classesBotao({ peso: 'discreto', className: 'justify-self-start' })}
                href={hashFicha(pacienteId, 'preferencias')}
              >
                Editar periodicidade
              </a>
            ) : null}
          </div>
        </div>
        {mensagem}
      </div>
    </Esqueleto>
  );
}
