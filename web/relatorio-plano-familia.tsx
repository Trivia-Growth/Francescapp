import { FileText } from 'lucide-react';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { exigeNovoAcesso } from './api.js';
import {
  assinarBloqueioDosDialogos,
  dialogosDaSessaoBloqueados,
} from './bloqueio-dialogos-sessao.js';
import { Botao } from './componentes/ui/botao.js';
import { Dialogo } from './componentes/ui/dialogo.js';
import { campoInformado, indicadorDoPlano } from './panorama-plano.js';
import type { ObjetivoAtual, ServicoPlanoCuidado } from './plano-cuidado.js';
import { rotuloExibicao } from './rotulo-exibicao.js';

const marca = new URL('./assets/ffcm-logo-branco.jpg', import.meta.url).href;
const data = (iso: string) => iso.split('-').reverse().join('/');

type Props = {
  itens: readonly ObjetivoAtual[];
  parcial: boolean;
  familia: boolean;
  pacienteId: string;
  servico: Pick<ServicoPlanoCuidado, 'consultarObjetivos'>;
  perder: (erro: unknown) => void;
};

// Uma abertura sempre relê a versão vigente. Uma página repetida não pode virar um plano parcial.
async function carregar({ pacienteId, servico, familia }: Props, sinal: AbortSignal) {
  const ids = new Set<string>();
  const cursores = new Set<string>();
  const result: ObjetivoAtual[] = [];
  let cursor: string | undefined;
  do {
    const pagina = await servico.consultarObjetivos(pacienteId, cursor, sinal);
    sinal.throwIfAborted();
    for (const item of pagina.itens) {
      if (ids.has(item.objetivo_id)) throw Error('Repetição na consulta do plano');
      ids.add(item.objetivo_id);
      if (!familia || item.visibilidade === 'publica') result.push(item);
    }
    cursor = pagina.proximo_cursor ?? undefined;
    if (cursor) {
      if (cursores.has(cursor) || cursores.size >= 100) throw Error('Consulta incompleta');
      cursores.add(cursor);
    }
  } while (cursor);
  return result.sort((a, b) => a.objetivo.dataRevisao.localeCompare(b.objetivo.dataRevisao));
}

function Meta({ item }: { item: ObjetivoAtual }) {
  const o = item.objetivo;
  const { indicador, observado } = indicadorDoPlano(o.observacaoProgresso);
  const medida = (valor: string | undefined) =>
    valor && observado ? `${valor} ${indicador}` : valor;
  const linhas = [
    ['De onde partimos?', medida(campoInformado(o.situacaoInicial))],
    ['Última medida informada', medida(observado)],
    ['Qual é a meta?', medida(o.medida?.resultadoEsperado)],
    ['Como observar o progresso?', campoInformado(indicador)],
    ['Quem acompanha?', campoInformado(o.responsavel)],
    ['Até quando?', o.medida?.prazo && data(o.medida.prazo)],
    ['Quando vamos revisar?', data(o.dataRevisao)],
  ];
  return (
    <article className="grid min-w-0 gap-sistema-3 rounded-cartao border border-sistema-divisor bg-sistema-fundo/60 p-sistema-4 wrap-anywhere">
      <div className="flex flex-wrap items-baseline justify-between gap-sistema-2">
        <h3 className="m-0 text-item">{rotuloExibicao(o.descricao)}</h3>
        <span className="text-meta text-sistema-acao">
          {o.estado} · versão {item.versao}
        </span>
      </div>
      <dl className="m-0 grid min-w-0 gap-sistema-3 sm:grid-cols-2">
        {linhas.map(([titulo, valor]) =>
          valor ? (
            <div key={titulo} className="min-w-0">
              <dt className="text-meta text-sistema-texto-secundario">{titulo}</dt>
              <dd className="m-0 whitespace-pre-wrap text-corpo">{rotuloExibicao(valor)}</dd>
            </div>
          ) : null,
        )}
      </dl>
    </article>
  );
}

export function RelatorioPlanoFamilia(props: Props) {
  const { familia, pacienteId } = props;
  const [aberto, abrir] = useState(false);
  const [dados, definir] = useState<ObjetivoAtual[] | 'erro'>();
  const [rascunho, simular] = useState(false);
  const controle = useRef<AbortController | null>(null);
  const fechar = useCallback(() => {
    controle.current?.abort();
    controle.current = null;
    abrir(false);
    definir(undefined);
    simular(false);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: invalidar uma leitura ao trocar a ficha ou o perfil.
  useLayoutEffect(() => {
    fechar();
    const remover = assinarBloqueioDosDialogos(() => {
      if (dialogosDaSessaoBloqueados()) fechar();
    });
    return () => {
      remover();
      controle.current?.abort();
    };
  }, [fechar, pacienteId, familia]);
  async function consultar() {
    if (controle.current || dialogosDaSessaoBloqueados()) return;
    const c = new AbortController();
    controle.current = c;
    abrir(true);
    definir(undefined);
    simular(false);
    try {
      const registros = await carregar(props, c.signal);
      if (!c.signal.aborted) definir(registros);
    } catch (e) {
      if (c.signal.aborted) return;
      if (exigeNovoAcesso(e)) {
        fechar();
        props.perder(e);
        return;
      }
      definir('erro');
    } finally {
      if (controle.current === c) controle.current = null;
    }
  }
  const internas = !familia && rascunho;
  const metas = Array.isArray(dados)
    ? dados.filter((i) => internas || i.visibilidade === 'publica')
    : [];
  const proxima = metas.find((i) => !['encerrado', 'atingido'].includes(i.objetivo.estado));
  const titulo = familia ? 'Relatório do plano' : 'Relatório para a família';
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-sistema-2">
        <Botao
          className="m-0"
          peso="secundario"
          aria-haspopup="dialog"
          aoAtivar={() => void consultar()}
        >
          <FileText size={16} aria-hidden="true" />
          {titulo}
        </Botao>
        {!familia && !props.parcial && props.itens.length > 0 ? (
          <span className="text-meta text-sistema-texto-secundario">
            {props.itens.filter((i) => i.visibilidade === 'publica').length} de {props.itens.length}{' '}
            objetivos visíveis no Portal
          </span>
        ) : null}
      </div>
      <Dialogo
        aberto={aberto}
        aoFechar={fechar}
        titulo={titulo}
        descricao={
          familia
            ? 'Consulte os objetivos que a equipe compartilhou com você.'
            : 'Confira o que já está no Portal. Abrir o relatório não envia avisos.'
        }
        acoes={[{ rotulo: 'Fechar', peso: 'discreto' }]}
      >
        {!dados ? (
          <output>Reunindo os objetivos do plano…</output>
        ) : dados === 'erro' ? (
          <div role="alert">
            Não foi possível conferir o plano completo.{' '}
            <Botao aoAtivar={() => void consultar()}>Tentar novamente</Botao>
          </div>
        ) : (
          <div className="grid min-w-0 gap-sistema-3">
            {!familia && dados.some((i) => i.visibilidade !== 'publica') ? (
              <div className="flex flex-wrap gap-sistema-2">
                <Botao peso="secundario" aria-pressed={!internas} aoAtivar={() => simular(false)}>
                  No Portal
                </Botao>
                <Botao peso="secundario" aria-pressed={internas} aoAtivar={() => simular(true)}>
                  Simular com metas internas
                </Botao>
              </div>
            ) : null}
            {internas ? (
              <p className="m-0 rounded-cartao bg-sistema-hoje p-sistema-3 font-semibold">
                Simulação interna · Inclui objetivos que a família não pode ver. Não compartilhe
                esta tela.
              </p>
            ) : null}
            {metas.length ? (
              <>
                <header className="flex min-w-0 items-center gap-sistema-3">
                  <img src={marca} alt="FFCM" width="58" height="58" />
                  <div>
                    <h3 className="m-0 font-serifada text-secao">Nosso plano de cuidado</h3>
                    <p className="m-0 text-meta">
                      {metas.length === 1 ? '1 objetivo' : `${metas.length} objetivos`}
                      {proxima
                        ? ` · Próxima revisão prevista para ${data(proxima.objetivo.dataRevisao)}`
                        : ''}
                    </p>
                  </div>
                </header>
                {metas.map((item) => (
                  <Meta key={item.objetivo_id} item={item} />
                ))}
              </>
            ) : (
              <p className="m-0 rounded-cartao bg-sistema-fundo p-sistema-4">
                {familia
                  ? 'A equipe ainda não compartilhou objetivos neste plano.'
                  : 'Nenhum objetivo está visível para a família. Confira a aprovação da versão e use Compartilhar com a família no objetivo autorizado.'}
              </p>
            )}
          </div>
        )}
      </Dialogo>
    </>
  );
}
