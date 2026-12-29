import { nomeExibicao, rotuloExibicao } from './rotulo-exibicao.js';
import { FileText, ListChecks, Target } from 'lucide-react';
import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { rotulosTipoPendencia } from '../packages/contracts/src/pendencia.js';
import { exigeNovoAcesso, semPermissao } from './api.js';
import {
  assinarBloqueioDosDialogos,
  dialogosDaSessaoBloqueados,
} from './bloqueio-dialogos-sessao.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { Dialogo } from './componentes/ui/dialogo.js';
import type { ServicoExportacao } from './exportacao.js';
import type { PacienteFicha } from './ficha-paciente.js';
import type { FontesVisaoCaso } from './visao-caso.js';
import { titulosPlano } from './planos-individuais.js';
import { CoberturaIncompleta, sintesePlanoIndividual } from './sintese-plano-individual.js';
import './estilos/relatorios-coordenacao.css';

const marca = new URL('./assets/ffcm-logo-branco.jpg', import.meta.url).href;
const dataHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  dateStyle: 'long',
  timeStyle: 'short',
});
const diaBrasilia = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });
const dataCivil = (iso: string) => iso.split('-').reverse().join('/');
const modelos = {
  reuniao: {
    titulo: 'Reunião e pendências',
    finalidade: 'Organizar a reunião interna e distribuir as pendências do caso.',
    icone: ListChecks,
  },
  objetivos: {
    titulo: 'Evolução dos objetivos',
    finalidade: 'Revisar o andamento dos objetivos com a equipe do caso.',
    icone: Target,
  },
  PTI: {
    titulo: titulosPlano.PTI,
    finalidade: 'Revisar os objetivos terapêuticos e as intervenções com a equipe do caso.',
    icone: FileText,
  },
  PFI: {
    titulo: titulosPlano.PFI,
    finalidade: 'Revisar os objetivos funcionais e as intervenções com a equipe do caso.',
    icone: FileText,
  },
};
type Modelo = keyof typeof modelos;
type Props = {
  paciente: PacienteFicha;
  fontes: FontesVisaoCaso;
  acessoPerdido: (erro: unknown) => boolean;
  confirmarVinculoFonte: (sinal: AbortSignal) => Promise<unknown>;
  registrar: ServicoExportacao['registrar'];
  emitente?: () => string | undefined;
};
type Secao = { titulo: string; linhas: string[] };
type Relatorio = { modelo: Modelo; gerado: string; secoes: Secao[]; cobertura: string };

async function preparar(
  modelo: Modelo,
  id: string,
  fontes: FontesVisaoCaso,
  sinal: AbortSignal,
): Promise<Relatorio> {
  const instante = new Date();
  const gerado = dataHora.format(instante);
  if (modelo === 'reuniao' && fontes.pendencias) {
    const [operacao, tarefas] = await Promise.all([
      fontes.pendencias.consultar(id, sinal),
      fontes.tarefas?.consultarTarefas(id, sinal),
    ]);
    if (operacao.paciente_id !== id) throw new Error('Caso divergente');
    const pendencias = operacao.pendencias.filter((item) => item.estado !== 'resolvida');
    const revisao = operacao.acordo?.proxima_revisao_em;
    const intervalo = operacao.acordo?.dias_entre_atualizacoes;
    const secoes: Secao[] = [
      {
        titulo: 'Revisão do caso',
        linhas: [
          revisao ? `Revisão prevista em ${dataCivil(revisao)}.` : 'Revisão sem data definida.',
          intervalo
            ? intervalo === 1
              ? 'Atualização diária combinada.'
              : `Atualização combinada a cada ${intervalo} dias.`
            : 'Frequência de atualização a combinar.',
        ],
      },
      {
        titulo: 'Pendências em aberto',
        linhas: pendencias.length
          ? pendencias.map(
              (item) =>
                `${rotulosTipoPendencia[item.tipo]} · ${item.estado === 'atribuida' ? 'atribuída' : item.estado}${item.desde ? ` desde ${dataCivil(item.desde)}` : ''}`,
            )
          : ['Nenhuma pendência em aberto na consulta.'],
      },
    ];
    if (tarefas) {
      const abertas = tarefas
        .map(({ tarefa, data, versao }) => ({ ...tarefa, data, versao }))
        .filter((tarefa) => tarefa.estado === 'pendente' || tarefa.estado === 'em_andamento')
        .sort((a, b) => a.prazo.localeCompare(b.prazo));
      secoes.push({
        titulo: 'Tarefas por prazo',
        linhas: abertas.length
          ? abertas.map(
              (tarefa) =>
                `${rotuloExibicao(tarefa.descricao)} · Prazo ${dataCivil(tarefa.prazo)} · Prioridade ${tarefa.prioridade === 'media' ? 'média' : tarefa.prioridade} · ${tarefa.estado === 'pendente' ? 'Pendente' : 'Em andamento'} · Registro de ${dataHora.format(new Date(tarefa.data))} (v${tarefa.versao})`,
            )
          : ['Nenhuma tarefa em aberto na consulta.'],
      });
    }
    return {
      modelo,
      gerado,
      secoes,
      cobertura: tarefas
        ? 'Pendências e Tarefas · Lista completa dos itens em aberto consultados. Uma tarefa atrasada também pode aparecer nas pendências.'
        : 'Pendências do caso · Lista de tarefas fora desta consulta.',
    };
  }
  if (!fontes.objetivos || modelo === 'reuniao') throw new Error('Fonte indisponível');
  if (modelo === 'PTI' || modelo === 'PFI') {
    const { secoes, cobertura } = await sintesePlanoIndividual(modelo, id, fontes.objetivos, sinal);
    return { modelo, gerado, secoes, cobertura };
  }
  const plano = await fontes.objetivos.consultarObjetivos(id, undefined, sinal);
  const objetivos = plano.itens.map(({ objetivo, versao }) => ({ ...objetivo, versao }));
  const ativos = objetivos
    .filter(({ estado }) => estado !== 'atingido' && estado !== 'encerrado')
    .sort((a, b) => a.dataRevisao.localeCompare(b.dataRevisao));
  const hoje = diaBrasilia.format(instante);
  const agenda = [
    {
      titulo: 'Com data de revisão anterior a hoje',
      itens: ativos.filter((o) => o.dataRevisao < hoje),
    },
    { titulo: 'Revisão prevista para hoje', itens: ativos.filter((o) => o.dataRevisao === hoje) },
    { titulo: 'Próximas revisões', itens: ativos.filter((o) => o.dataRevisao > hoje) },
  ];
  const revisoes = agenda
    .filter(({ itens }) => itens.length)
    .map(({ titulo, itens }) => ({
      titulo: `${titulo} (${itens.length})`,
      linhas: itens.map(
        ({ descricao, dataRevisao, estado, versao }) =>
          `${rotuloExibicao(descricao)} · Revisão em ${dataCivil(dataRevisao)} · ${estado} (v${versao})`,
      ),
    }));
  const estados = new Map<string, number>();
  for (const { estado } of objetivos) estados.set(estado, (estados.get(estado) ?? 0) + 1);
  return {
    modelo,
    gerado,
    secoes: [
      {
        titulo: 'Objetivos por situação',
        linhas: objetivos.length
          ? Array.from(
              estados,
              ([estado, total]) => `${estado.charAt(0).toUpperCase()}${estado.slice(1)} · ${total}`,
            )
          : ['Nenhum objetivo nesta consulta.'],
      },
      ...(revisoes.length
        ? revisoes
        : [{ titulo: 'Agenda de revisões', linhas: ['Nenhum objetivo ativo nesta consulta.'] }]),
    ],
    cobertura: plano.proximo_cursor
      ? `Plano de cuidado · Cobertura parcial. A primeira página contém ${objetivos.length} ${objetivos.length === 1 ? 'objetivo' : 'objetivos'}. Há mais itens no plano.`
      : 'Plano de cuidado · Lista completa dos objetivos consultados na versão vigente. Histórico de revisões fora desta síntese.',
  };
}

function Folha({
  nome,
  relatorio,
  emitente,
}: { nome: string; relatorio: Relatorio; emitente: string | undefined }) {
  return (
    <article
      className="relatorio-interno"
      data-individual={relatorio.modelo === 'PTI' || relatorio.modelo === 'PFI' ? 'sim' : undefined}
    >
      <header>
        <img src={marca} width="74" height="74" alt="FFCM, marca Francescato" />
        <div>
          <span>Confidencial · Uso interno</span>
          <h3>{modelos[relatorio.modelo].titulo}</h3>
          <strong>{nome}</strong>
          <p>Gerado em {relatorio.gerado} (Brasília)</p>
          <p>
            {emitente
              ? `Emitido por ${rotuloExibicao(emitente)}`
              : 'Conta emissora identificada no registro de exportação'}{' '}
            · Modelo v1
          </p>
        </div>
      </header>
      {!relatorio.secoes.length ? (
        <p>
          Nenhum objetivo classificado neste plano. Confira a seleção em “Revisar objetivo” no Plano
          de cuidado.
        </p>
      ) : null}
      {relatorio.secoes.map((secao) => (
        <section key={secao.titulo}>
          <h4>{secao.titulo}</h4>
          <ul>
            {secao.linhas.map((linha, indice) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: A síntese é uma fotografia imutável e pode ter linhas iguais.
              <li key={indice}>{linha}</li>
            ))}
          </ul>
        </section>
      ))}
      <footer>
        <strong>Fontes e cobertura</strong>
        <p>{relatorio.cobertura}</p>
        <p>
          Síntese de uso interno. Autoria e histórico das versões ficam nos registros de origem.
        </p>
      </footer>
    </article>
  );
}

export function RelatoriosCoordenacao(props: Props) {
  return <PainelRelatorios key={props.paciente.id} {...props} />;
}

function PainelRelatorios({
  paciente,
  fontes,
  acessoPerdido,
  confirmarVinculoFonte,
  registrar,
  emitente,
}: Props) {
  const [aberto, abrir] = useState(false);
  const [previa, mostrar] = useState<Relatorio>();
  const [ocupado, ocupar] = useState(false);
  const [erro, avisar] = useState('');
  const [destinatario, definirDestino] = useState('');
  const [proposito, definirProposito] = useState('');
  const [imprimindo, imprimir] = useState(false);
  const [autorizaPacote, autorizarPacote] = useState(false);
  const operacao = useRef<AbortController | null>(null);
  const id = useId();
  const fechar = useCallback(() => {
    operacao.current?.abort();
    operacao.current = null;
    abrir(false);
    mostrar(undefined);
    definirDestino('');
    autorizarPacote(false);
    definirProposito('');
    avisar('');
    ocupar(false);
    imprimir(false);
  }, []);
  useLayoutEffect(() => {
    const desfazer = assinarBloqueioDosDialogos(() => {
      if (dialogosDaSessaoBloqueados()) fechar();
    });
    return () => {
      desfazer();
      operacao.current?.abort();
    };
  }, [fechar]);

  useLayoutEffect(() => {
    if (!aberto) return;
    document.body.setAttribute('data-relatorio-interno', '');
    const finalizar = () => imprimir(false);
    window.addEventListener('afterprint', finalizar);
    return () => {
      window.removeEventListener('afterprint', finalizar);
      document.body.removeAttribute('data-relatorio-interno');
    };
  }, [aberto]);

  async function executar(modelo: Modelo, paraImprimir = false) {
    if (operacao.current || dialogosDaSessaoBloqueados() || (paraImprimir && !autorizaPacote))
      return;
    autorizarPacote(false);
    imprimir(false);
    const controle = new AbortController();
    const sinal = controle.signal;
    operacao.current = controle;
    ocupar(true);
    avisar('');
    mostrar(undefined);
    let enviou = false;
    let registrada = false;
    try {
      await confirmarVinculoFonte(sinal);
      sinal.throwIfAborted();
      if (paraImprimir) {
        if (!previa?.secoes.length || !destinatario.trim() || !proposito.trim()) return;
        // A audiência de um item pode mudar mesmo com o vínculo do caso em vigor.
        const atual = await preparar(modelo, paciente.id, fontes, sinal);
        sinal.throwIfAborted();
        if (
          JSON.stringify(atual.secoes) !== JSON.stringify(previa.secoes) ||
          atual.cobertura !== previa.cobertura
        ) {
          avisar('Os dados mudaram. Confira uma nova prévia antes de imprimir.');
          return;
        }
        if (modelo === 'PTI' || modelo === 'PFI') {
          await confirmarVinculoFonte(sinal);
          sinal.throwIfAborted();
        }
        enviou = true;
        const registro = await registrar(paciente.id, {
          finalidade: 'acompanhamento',
          destinatario: destinatario.trim(),
          proposito: `Exportação do caso com síntese interna · ${modelos[modelo].titulo} · ${proposito.trim()}`,
        });
        sinal.throwIfAborted();
        if (registro.paciente_id !== paciente.id) throw new Error('Caso divergente');
        registrada = true;
        await confirmarVinculoFonte(sinal);
        sinal.throwIfAborted();
        const final = await preparar(modelo, paciente.id, fontes, sinal);
        sinal.throwIfAborted();
        if (
          JSON.stringify(final.secoes) !== JSON.stringify(previa.secoes) ||
          final.cobertura !== previa.cobertura
        ) {
          avisar(
            'A exportação foi registrada, mas as fontes mudaram. A impressão foi cancelada. Confira o histórico antes de tentar novamente.',
          );
          return;
        }
        if (modelo === 'PTI' || modelo === 'PFI') {
          await confirmarVinculoFonte(sinal);
          sinal.throwIfAborted();
        }
        flushSync(() => {
          mostrar(final);
          imprimir(true);
        });
        window.print();
      } else {
        const relatorio = await preparar(modelo, paciente.id, fontes, sinal);
        sinal.throwIfAborted();
        await confirmarVinculoFonte(sinal);
        sinal.throwIfAborted();
        definirProposito(modelos[modelo].finalidade);
        mostrar(relatorio);
      }
    } catch (falha) {
      if (sinal.aborted) return;
      imprimir(false);
      mostrar(undefined);
      if (falha instanceof CoberturaIncompleta) {
        avisar(
          enviou
            ? 'A exportação foi registrada, mas a consulta ficou incompleta. Impressão cancelada. Confira o histórico antes de tentar novamente.'
            : 'Não foi possível conferir todas as páginas do plano. Revise os objetivos na ficha e abra uma nova prévia.',
        );
        return;
      }
      if (semPermissao(falha)) {
        try {
          await confirmarVinculoFonte(sinal);
          if (!sinal.aborted)
            avisar(
              registrada
                ? 'A exportação foi registrada, mas o acesso mudou. Impressão cancelada. Confira o histórico antes de tentar novamente.'
                : 'Esta conta não pode concluir a operação. Confira as permissões de acesso às fontes e à exportação do caso.',
            );
        } catch (recusa) {
          if (sinal.aborted) return;
          if (exigeNovoAcesso(recusa)) {
            fechar();
            acessoPerdido(recusa);
          } else
            avisar(
              registrada
                ? 'A exportação foi registrada. Não foi possível reconfirmar o acesso. Confira o histórico antes de tentar novamente.'
                : 'Não foi possível reconfirmar o acesso ao caso. Tente novamente.',
            );
        }
        return;
      }
      if (exigeNovoAcesso(falha) && acessoPerdido(falha)) {
        fechar();
        return;
      }
      avisar(
        enviou
          ? 'A impressão foi interrompida. Confira o histórico de exportações antes de tentar novamente.'
          : 'Não foi possível confirmar os dados do caso. Abra uma nova prévia para tentar novamente.',
      );
    } finally {
      if (!sinal.aborted) {
        operacao.current = null;
        ocupar(false);
      }
    }
  }

  if (!fontes.pendencias && !fontes.objetivos) return null;
  const folha = previa ? (
    <Folha nome={nomeExibicao(paciente.nome)} relatorio={previa} emitente={emitente?.()} />
  ) : null;
  return (
    <>
      <Botao peso="discreto" className="m-0" aoAtivar={() => abrir(true)}>
        <FileText size={16} aria-hidden="true" />
        Relatórios
      </Botao>
      <Dialogo
        aberto={aberto}
        aoFechar={fechar}
        medida="conteudo"
        titulo="Relatórios da coordenação"
        descricao="Escolha uma síntese para uso interno da equipe. A prévia consulta apenas as fontes do modelo selecionado."
      >
        <div className="relatorios-escolha">
          {(['reuniao', 'objetivos', 'PTI', 'PFI'] as const).map((modelo) => {
            if (modelo === 'reuniao' ? !fontes.pendencias : !fontes.objetivos) return null;
            if ((modelo === 'PTI' || modelo === 'PFI') && !fontes.objetivos?.consultarCatalogo)
              return null;
            const { icone: Icone, titulo } = modelos[modelo];
            return (
              <Botao
                key={modelo}
                peso="secundario"
                className="m-0"
                disabled={ocupado}
                aria-pressed={previa?.modelo === modelo}
                aoAtivar={() => void executar(modelo)}
              >
                <Icone size={18} aria-hidden="true" />
                {modelo === 'PTI'
                  ? 'PTI · Terapêutico'
                  : modelo === 'PFI'
                    ? 'PFI · Funcional'
                    : titulo}
              </Botao>
            );
          })}
        </div>
        {!previa && !ocupado && !erro && fontes.objetivos?.consultarCatalogo ? (
          <p className="m-0 mt-sistema-2 text-meta text-sistema-texto-secundario">
            PTI e PFI incluem informações de cuidado e intervenções. Confira o caso antes de abrir a
            prévia interna.
          </p>
        ) : null}
        {ocupado ? <output>Conferindo o acesso e os dados do caso…</output> : null}
        {erro ? <p role="alert">{erro}</p> : null}
        {previa ? (
          <>
            {folha}
            {previa.secoes.length ? (
              <details className="relatorios-exportar">
                <summary>Exportar o caso e imprimir a síntese</summary>
                <div className="relatorios-destino">
                  <p>
                    A impressão exige uma exportação do caso. O histórico permitirá que pessoas
                    autorizadas baixem o pacote completo, incluindo os anexos disponíveis. Só esta
                    síntese vai para a impressora ou o PDF. Nenhum arquivo será enviado.
                  </p>
                  <Campo
                    id={`${id}-destino`}
                    rotulo="Destinatário interno"
                    value={destinatario}
                    required
                    autoComplete="off"
                    maxLength={500}
                    onChange={(e) => {
                      autorizarPacote(false);
                      definirDestino(e.currentTarget.value);
                    }}
                  />
                  <Campo
                    id={`${id}-proposito`}
                    rotulo="Propósito"
                    value={proposito}
                    required
                    autoComplete="off"
                    maxLength={1900}
                    onChange={(e) => {
                      autorizarPacote(false);
                      definirProposito(e.currentTarget.value);
                    }}
                  />
                  <p>
                    O registro fica no histórico mesmo se você cancelar a impressão. A entrega é
                    registrada separadamente.
                  </p>
                  <label className="flex items-start gap-sistema-2 text-controle">
                    <input
                      type="checkbox"
                      className="mt-1 size-4 shrink-0"
                      checked={autorizaPacote}
                      onChange={(e) => autorizarPacote(e.currentTarget.checked)}
                    />
                    Confirmo a exportação do caso completo para o destinatário informado.
                  </label>
                  <Botao
                    peso="principal"
                    className="m-0"
                    disabled={
                      ocupado || !autorizaPacote || !destinatario.trim() || !proposito.trim()
                    }
                    aoAtivar={() => void executar(previa.modelo, true)}
                  >
                    Registrar exportação e imprimir síntese
                  </Botao>
                </div>
              </details>
            ) : null}
          </>
        ) : null}
      </Dialogo>
      {imprimindo &&
        createPortal(<div className="relatorios-impressao">{folha}</div>, document.body)}
    </>
  );
}
