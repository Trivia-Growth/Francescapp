/* Linha do tempo do caso (FR-007), composta pela ficha em React.
 *
 * 1. VIS-012. A ficha desmonta o painel ao sair da seção. A guarda de geração
 *    (`carga === cargaRef.current`) é conferida logo após o `await`, antes de tocar em
 *    itens, cursor ou mensagem, tanto no sucesso quanto no erro e na paginação: uma
 *    resposta antiga não substitui o resultado nem o estado ocupado de uma consulta mais recente.
 * 2. Os filtros e os registros têm superfícies próprias dentro da seção.
 * 3. O "nada registrado ainda" passa a usar `EstadoVazio`, não mais texto solto no
 *    parágrafo de status.
 *
 * O que NÃO mudou, de propósito (VIS-018):
 *
 * - A tela nunca inventa data de acontecimento: registro sem data simplesmente não mostra
 *   a linha "Aconteceu em", em vez de a data de registro ocupar o lugar dela.
 * - A tela não anuncia o que foi filtrado por audiência: o que a pessoa não pode ver não
 *   chega aqui nem como contagem — isso é feito pelo servidor, antes da resposta.
 * - As áreas do seletor continuam vindo só do que já apareceu no acervo carregado, nunca
 *   de uma lista fixa: o vocabulário é configurado pela equipe.
 * - `exigeNovoAcesso` continua só avisando `acessoPerdido`, sem tocar no conteúdo da
 *   tela — exatamente como na versão imperativa, que também não limpava a lista nesse
 *   caminho.
 * - Trocar um filtro continua reiniciando a paginação (cursor descartado) e refazendo a
 *   consulta do zero.
 *
 * Os controles de filtro são NÃO controlados — o valor mora no `<select>`/`<input>` do
 * navegador, e os manipuladores de `onChange` só leem `evento.currentTarget.value` para
 * decidir o próximo filtro. Isso dispensa os ouvintes nativos que a anamnese precisou:
 * aqui não há prova nenhuma atribuindo `.value` cru e despachando evento à mão, e os
 * filtros não têm texto de rascunho para perder com um "repaint" perdido.
 */
import {
  areaContatoCoordenacao,
  modeloContatoCoordenacao,
} from '../packages/contracts/src/contato-coordenacao.js';
import { History } from 'lucide-react';
import { CabecalhoSecaoFicha } from './cabecalho-secao-ficha.js';
import { LoaderCircle } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type {
  FiltrosLinhaTempo,
  ItemLinhaTempo,
  LinhaTempo,
} from '../packages/contracts/src/linha-tempo.js';
import { exigeNovoAcesso, mensagemFalha } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { CampoData } from './componentes/ui/campo-data.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import { dataDeInstante } from './datas.js';
import './estilos/tema.css';

export type ServicoLinhaTempo = {
  consultar(
    pacienteId: string,
    filtros?: FiltrosLinhaTempo,
    sinal?: AbortSignal,
  ): Promise<LinhaTempo>;
};

const ROTULOS_FONTE: Record<ItemLinhaTempo['fonte'], string> = {
  diario: 'Diário',
  documento: 'Documento',
  anamnese: 'Anamnese',
  saude: 'Saúde',
  contexto: 'Rotina e recursos',
  rede: 'Rede de cuidado',
  situacao: 'Situação do caso',
  objetivo: 'Objetivo',
  tarefa: 'Tarefa',
  encaminhamento: 'Encaminhamento',
  orientacao: 'Orientação',
  pendencia: 'Pendência',
};

/** FR-007 manda distinguir acontecimento, registro e retificação. Rascunho aparece só para
 * o autor e é rotulado como tal para não se confundir com publicação. */
const ROTULOS_EVENTO: Record<ItemLinhaTempo['tipo_evento'], string> = {
  registro: 'Registrado',
  atualizacao: 'Atualizado',
  retificacao: 'Retificado',
  rascunho: 'Rascunho',
};

function dataCivil(valor: string | null): string {
  if (!valor) return '';
  const [ano, mes, dia] = valor.split('-');
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : valor;
}

/** O indicador de ação em curso que `iniciarAcao` acrescentava ao botão. A mensagem
 *  acessível continua no `aria-live` da tela; isto é só a pintura. */
function Indicador() {
  return (
    <LoaderCircle size={16} className="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
  );
}

export function TelaLinhaTempo({
  pacienteId,
  servico,
  acessoPerdido,
}: {
  pacienteId: string;
  servico: ServicoLinhaTempo;
  acessoPerdido: (erro: unknown) => void;
}) {
  const [itens, definirItens] = useState<readonly ItemLinhaTempo[]>([]);
  const [mensagem, definirMensagem] = useState('Carregando a linha do tempo…');
  const [ocupado, definirOcupado] = useState(true);
  const [carregandoMais, definirCarregandoMais] = useState(false);
  const [maisDisponivel, definirMaisDisponivel] = useState(false);
  const [falhou, definirFalhou] = useState(false);
  const [porOcorrencia, ordenarPorOcorrencia] = useState(false);

  /* Fonte da verdade dos itens acumulados, para `carregar(true)` anexar sem depender do
     estado de um render que ainda não aconteceu — o mesmo papel do `acumulado` da versão
     imperativa. */
  const itensRef = useRef<readonly ItemLinhaTempo[]>([]);
  const filtrosRef = useRef<FiltrosLinhaTempo>({});
  const cargaRef = useRef(0);
  const vivoRef = useRef(true);
  const servicoAtual = useRef(servico);
  servicoAtual.current = servico;
  const avisarPerda = useRef(acessoPerdido);
  avisarPerda.current = acessoPerdido;

  useEffect(() => {
    vivoRef.current = true;
    return () => {
      vivoRef.current = false;
    };
  }, []);

  const carregar = useCallback(
    async (continuar: boolean, doEfeito = false): Promise<void> => {
      const carga = ++cargaRef.current;
      if (!continuar) itensRef.current = [];
      const aplicar = () => {
        definirOcupado(true);
        definirMensagem('Carregando a linha do tempo…');
        if (continuar) definirCarregandoMais(true);
        else {
          definirItens([]);
          definirFalhou(false);
        }
      };
      /* Do efeito, o React aplica o lote logo depois dele, e `flushSync` só avisaria. De um
         clique, o lote precisa entrar antes da consulta. */
      if (doEfeito) aplicar();
      else flushSync(aplicar);
      try {
        const resposta = await servicoAtual.current.consultar(pacienteId, filtrosRef.current);
        // Resposta que não é a carga atual não toca em itens nem cursor (VIS-012).
        if (!vivoRef.current || carga !== cargaRef.current) return;
        const novos = continuar ? [...itensRef.current, ...resposta.itens] : [...resposta.itens];
        itensRef.current = novos;
        let proximosFiltros = filtrosRef.current;
        let temMais: boolean;
        if (resposta.proximo_cursor) {
          proximosFiltros = {
            ...proximosFiltros,
            cursor_em: resposta.proximo_cursor.registrado_em,
            cursor_id: resposta.proximo_cursor.id,
          };
          temMais = true;
        } else {
          const { cursor_em: _em, cursor_id: _id, ...resto } = proximosFiltros;
          proximosFiltros = resto;
          temMais = false;
        }
        filtrosRef.current = proximosFiltros;
        flushSync(() => {
          definirItens(novos);
          definirMaisDisponivel(temMais);
          definirFalhou(false);
          definirMensagem(
            novos.length === 0 ? 'Nada registrado neste caso ainda.' : `${novos.length} registros.`,
          );
        });
      } catch (erro) {
        if (!vivoRef.current || carga !== cargaRef.current) return;
        if (exigeNovoAcesso(erro)) {
          avisarPerda.current(erro);
          return;
        }
        itensRef.current = [];
        flushSync(() => {
          definirItens([]);
          definirFalhou(true);
          definirMensagem(mensagemFalha(erro));
        });
      } finally {
        if (vivoRef.current && carga === cargaRef.current) {
          definirOcupado(false);
          definirCarregandoMais(false);
        }
      }
    },
    [pacienteId],
  );

  useEffect(() => {
    void carregar(false, true);
  }, [carregar]);

  function reiniciar(): void {
    const { cursor_em: _em, cursor_id: _id, ...resto } = filtrosRef.current;
    filtrosRef.current = resto;
    void carregar(false);
  }

  function aoTrocarFonte(escolha: string): void {
    const { fontes: _fontes, ...resto } = filtrosRef.current;
    filtrosRef.current = escolha
      ? { ...resto, fontes: [escolha as ItemLinhaTempo['fonte']] }
      : resto;
    reiniciar();
  }

  function aoTrocarArea(escolha: string): void {
    const { areas: _areas, ...resto } = filtrosRef.current;
    filtrosRef.current = escolha ? { ...resto, areas: [escolha] } : resto;
    reiniciar();
  }

  function aoTrocarDe(valor: string): void {
    const { de: _de, ...resto } = filtrosRef.current;
    filtrosRef.current = valor ? { ...resto, de: `${valor}T00:00:00Z` } : resto;
    reiniciar();
  }

  /** As áreas oferecidas saem do acervo já carregado. Enquanto nada apareceu, o campo
   *  fica escondido em vez de oferecer uma lista vazia que parece defeito. */
  const areas = useMemo(
    () =>
      [...new Set(itens.map((item) => item.area).filter((area): area is string => !!area))].sort(
        (a, b) => a.localeCompare(b, 'pt-BR'),
      ),
    [itens],
  );

  // O cursor continua sendo o de lançamento. Reordene só a lista já autorizada.
  const exibidos = porOcorrencia
    ? [...itens].sort((a, b) => (b.aconteceu_em ?? '').localeCompare(a.aconteceu_em ?? ''))
    : itens;
  return (
    <section
      className="grid min-w-0 gap-sistema-4"
      aria-labelledby={`linha-tempo-titulo-${pacienteId}`}
    >
      <CabecalhoSecaoFicha
        icone={History}
        id={`linha-tempo-titulo-${pacienteId}`}
        titulo="Linha do tempo"
      />
      <output
        aria-live="polite"
        className="m-0 block max-w-texto wrap-anywhere text-meta text-sistema-texto-secundario empty:hidden"
      >
        {mensagem}
      </output>

      <div className="grid min-w-0 items-start gap-sistema-3 rounded-superficie bg-sistema-superficie p-sistema-4 shadow-cartao sm:grid-cols-2 lateral:grid-cols-3 lateral:p-sistema-5">
        <SelecaoAprimorada
          id={`linha-tempo-fonte-${pacienteId}`}
          rotulo="Tipo de registro"
          classeEnvelope="mb-0 [&_[role=combobox]]:m-0"
          onChange={(evento) => aoTrocarFonte(evento.currentTarget.value)}
        >
          <option value="">Todos</option>
          {Object.entries(ROTULOS_FONTE).map(([chave, rotulo]) => (
            <option key={chave} value={chave}>
              {rotulo}
            </option>
          ))}
        </SelecaoAprimorada>
        <div className="min-w-0">
          <SelecaoAprimorada
            id={`linha-tempo-area-${pacienteId}`}
            rotulo="Área"
            classeEnvelope="mb-0 [&_[role=combobox]]:m-0"
            onChange={(evento) => aoTrocarArea(evento.currentTarget.value)}
          >
            <option value="">Todas</option>
            <option value={areaContatoCoordenacao}>Contatos</option>
            {areas
              .filter((area) => area !== areaContatoCoordenacao)
              .map((area) => (
                <option key={area} value={area}>
                  {area}
                </option>
              ))}
          </SelecaoAprimorada>
        </div>
        <CampoData
          id={`linha-tempo-de-${pacienteId}`}
          rotulo="Registrado a partir de"
          classeEnvelope="mb-0"
          aoAlterar={aoTrocarDe}
        />
      </div>

      {itens.length > 1 ? (
        <div className="flex min-w-0 flex-wrap items-center gap-sistema-3">
          <SelecaoAprimorada
            id={`ordem-linha-tempo-${pacienteId}`}
            rotulo="Ordenar a linha do tempo por"
            classeEnvelope="mb-0 min-w-0 max-w-full"
            value={porOcorrencia ? 'ocorrencia' : 'registro'}
            onChange={(evento) => ordenarPorOcorrencia(evento.currentTarget.value === 'ocorrencia')}
          >
            <option value="registro">Registro mais recente</option>
            <option value="ocorrencia">Acontecimento mais recente</option>
          </SelecaoAprimorada>
          {porOcorrencia ? (
            <p className="m-0 max-w-texto text-meta text-sistema-texto-secundario">
              {maisDisponivel ? 'A ordem considera os registros carregados. ' : ''}
              Registros sem data de acontecimento ficam no fim.
            </p>
          ) : null}
        </div>
      ) : null}
      <Esqueleto ocupado={ocupado}>
        {itens.length > 0 ? (
          <ol
            aria-label="Registros na linha do tempo"
            className="ficha-secao-regiao ficha-secao-historico"
          >
            {exibidos.map((item) => {
              const registrado = dataDeInstante(item.registrado_em);
              return (
                <li key={item.id}>
                  <div className="grid min-w-0 gap-sistema-1 text-meta">
                    {item.aconteceu_em ? (
                      <time
                        dateTime={item.aconteceu_em}
                        className="font-semibold text-sistema-acao"
                      >
                        {item.fonte === 'diario' &&
                        item.subtipo === 'evolucao_profissional' &&
                        item.area !== areaContatoCoordenacao &&
                        !item.detalhe.responde_registro_id
                          ? 'Atendimento em'
                          : 'Aconteceu em'}{' '}
                        {dataCivil(item.aconteceu_em)}
                      </time>
                    ) : null}
                    <time dateTime={item.registrado_em} className="text-sistema-texto-secundario">
                      {registrado ? `Registrado em ${registrado}` : 'Data de registro indisponível'}
                    </time>
                  </div>
                  <div className="grid min-w-0 gap-sistema-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-sistema-2">
                      <span className="text-item">
                        {item.area === areaContatoCoordenacao
                          ? modeloContatoCoordenacao
                          : ROTULOS_FONTE[item.fonte]}
                      </span>
                      <MarcaEstado tom="contorno">{ROTULOS_EVENTO[item.tipo_evento]}</MarcaEstado>
                    </div>
                    {item.area ? (
                      <p className="m-0 max-w-texto wrap-anywhere text-meta text-sistema-texto-secundario">
                        Área: {item.area}
                      </p>
                    ) : null}
                    {item.detalhe.estado === 'indisponivel' ? (
                      <p className="m-0 text-meta text-sistema-texto-secundario italic">
                        Conteúdo indisponível
                      </p>
                    ) : null}
                    {item.audiencia === 'equipe_e_familia' ? (
                      <MarcaEstado tom="suave" className="justify-self-start">
                        Visível também para a família
                      </MarcaEstado>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        ) : !ocupado && !falhou ? (
          <EstadoVazio titulo="Nada registrado neste caso ainda." />
        ) : null}
      </Esqueleto>

      <Botao
        peso="secundario"
        hidden={!maisDisponivel}
        disabled={ocupado}
        aria-busy={carregandoMais || undefined}
        aoAtivar={() => void carregar(true)}
        className="m-0 justify-self-start"
      >
        Carregar mais
        {carregandoMais ? <Indicador /> : null}
      </Botao>
    </section>
  );
}

/** Linha do tempo do caso (FR-007). Ver cabeçalho do arquivo. */
