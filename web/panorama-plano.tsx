import { useEffect, useState } from 'react';
import type { ClienteFFCM } from './api.js';
import { exigeNovoAcesso, semPermissao } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { classesCampo } from './componentes/ui/campo.js';
import { hashFicha } from './ficha-paciente.js';
import type { CampoExtraCatalogo } from '../packages/contracts/src/plano-cuidado.js';
import { titulosPlano, type VisaoPlano } from './planos-individuais.js';
import type { ObjetivoAtual } from './plano-cuidado.js';
import { rotuloExibicao } from './rotulo-exibicao.js';
import { rotulosEtapa } from './rotulos-etapa.js';

type Etapa = Awaited<ReturnType<ClienteFFCM['consultarEtapaDaEquipe']>>;
const data = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export function campoInformado(valor: string) {
  const texto = rotuloExibicao(valor).trim();
  return /^não informad[oa]( na fonte)?\.?$/iu.test(texto) ? '' : texto;
}

/** A anotação de importação indica um valor observado, não uma avaliação na escala de progresso. */
export function indicadorDoPlano(observacao: string) {
  const partes = /^(.+) · Valor atual (?:na fonte|informado): (.+)$/su.exec(observacao);
  return { indicador: partes?.[1] ?? observacao, observado: partes?.[2] };
}

/** Traduz somente a escala explícita de assinatura. Mantém os dados originais na edição. */
export function unidadeDoPlano(indicador: string) {
  const nome = campoInformado(indicador);
  return /^plano assinado \(0 ou 1\)$/iu.test(nome) ? 'Assinatura do plano' : nome;
}
export function valorDoPlano(indicador: string, valor: string) {
  const texto = rotuloExibicao(valor).trim();
  if (/^plano assinado \(0 ou 1\)$/iu.test(indicador.trim())) {
    if (texto === '0') return 'Aguardando assinatura';
    if (texto === '1') return 'Assinado';
  }
  return /^-?\d+\.\d+$/u.test(texto) ? texto.replace('.', ',') : texto;
}
export function PanoramaPlano({
  api,
  pacienteId,
  itens,
  parcial,
  mostrarEquipe,
  visao = 'todos',
  catalogo = [],
  abrirMontagem,
  revisar,
  ocupado,
  perder,
}: {
  api: Pick<ClienteFFCM, 'consultarEtapaDaEquipe'>;
  pacienteId: string;
  itens: readonly ObjetivoAtual[];
  parcial: boolean;
  mostrarEquipe?: boolean;
  visao?: VisaoPlano;
  catalogo?: readonly CampoExtraCatalogo[];
  abrirMontagem?: () => void;
  revisar?: (item: ObjetivoAtual) => void;
  ocupado?: boolean;
  perder: (erro: unknown) => void;
}) {
  const [etapa, definir] = useState<Etapa | 'erro'>();
  useEffect(() => {
    const pedido = new AbortController();
    if (typeof api.consultarEtapaDaEquipe !== 'function') {
      definir('erro');
      return;
    }
    api.consultarEtapaDaEquipe(pacienteId, pedido.signal).then(
      (atual) => {
        if (!pedido.signal.aborted) definir(atual);
      },
      (erro: unknown) => {
        if (pedido.signal.aborted) return;
        if (exigeNovoAcesso(erro) && !semPermissao(erro)) perder(erro);
        else definir('erro');
      },
    );
    return () => pedido.abort();
  }, [api, pacienteId, perder]);
  const abertos = itens
    .filter(({ objetivo: o }) => o.estado !== 'encerrado')
    .sort((a, b) => a.objetivo.dataRevisao.localeCompare(b.objetivo.dataRevisao));
  const pessoas = abertos.map(({ objetivo: o }) => campoInformado(o.responsavel)).filter(Boolean);
  const faltam = abertos.length - pessoas.length;
  const emCurso = abertos.filter(({ objetivo: o }) => o.estado === 'em andamento').length;
  const ativos = catalogo.filter(
    (campo) =>
      campo.ativo &&
      (campo.nome === 'Qual intervenção foi combinada?' || campo.nome === 'Com que frequência?'),
  );
  const campos = [...new Set(ativos.map((campo) => campo.nome))].map((nome) => ({
    nome,
    ids: ativos.filter((campo) => campo.nome === nome).map((campo) => campo.campo_id),
  }));
  return (
    <section className="panorama-plano" aria-label="Resumo do plano">
      <div className="panorama-topo">
        <h2 className="m-0 font-serifada text-secao">{titulosPlano[visao]}</h2>
        <span>
          {parcial ? 'Nesta página · ' : ''}
          {itens.length === 1 ? '1 objetivo' : `${itens.length} objetivos`} · {emCurso} em andamento
        </span>
      </div>
      {abrirMontagem ? (
        <div>
          <Botao peso="principal" disabled={ocupado} aoAtivar={abrirMontagem}>
            {itens.length || parcial || visao !== 'todos'
              ? 'Montar ou ajustar o plano'
              : 'Montar o primeiro objetivo'}
          </Botao>
          <p className="m-0 mt-sistema-2 text-meta text-sistema-texto-secundario">
            Crie um objetivo ou escolha “Revisar” na lista para atualizar uma meta já combinada.
          </p>
        </div>
      ) : null}
      <dl className="panorama-decisoes">
        <div>
          <dt>Em que etapa está o caso?</dt>
          <dd>
            {!etapa
              ? 'Consultando etapa…'
              : etapa === 'erro'
                ? 'Etapa indisponível'
                : etapa.etapa
                  ? rotulosEtapa[etapa.etapa]
                  : 'Etapa a definir'}
          </dd>
          <dd>
            <details>
              <summary className="cursor-pointer py-sistema-2 text-meta text-sistema-acao">
                Quais são as etapas do caso?
              </summary>
              <ul className="m-0 pl-sistema-4 text-meta">
                <li>
                  <strong>{rotulosEtapa.diagnostico}</strong> · O que precisamos entender?
                </li>
                <li>
                  <strong>{rotulosEtapa.planejamento}</strong> · O que combinar e com quem?
                </li>
                <li>
                  <strong>{rotulosEtapa.implementacao}</strong> · Que ações vão começar?
                </li>
                <li>
                  <strong>{rotulosEtapa.coordenacao}</strong> · Como alinhar equipe e família?
                </li>
                <li>
                  <strong>{rotulosEtapa.monitoramento}</strong> · O que mudou e o que precisa de
                  ajuste?
                </li>
              </ul>
            </details>
          </dd>
          {etapa && etapa !== 'erro' && etapa.pode_alterar ? (
            <dd>
              <a href={hashFicha(pacienteId, 'visao')}>Gerenciar na Visão do caso</a>
            </dd>
          ) : null}
        </div>
        <div>
          <dt>Quem responde pelos objetivos do plano?</dt>
          {pessoas.length ? <dd>{[...new Set(pessoas)].join(' · ')}</dd> : null}
          {faltam ? (
            <dd>
              {faltam === 1
                ? '1 objetivo sem responsável definido'
                : `${faltam} objetivos sem responsável definido`}
            </dd>
          ) : null}
          {!abertos.length ? <dd>Sem objetivos vigentes nesta consulta.</dd> : null}
          {mostrarEquipe ? (
            <dd>
              <a href={hashFicha(pacienteId, 'equipe')}>Ver equipe com acesso ao caso</a>
            </dd>
          ) : null}
        </div>
      </dl>
      {abertos.length ? (
        <RevisoesPorArea
          key={JSON.stringify(abertos.map((item) => [item.objetivo_id, item.versao]))}
          abertos={abertos}
          revisar={revisar}
          ocupado={ocupado}
          campos={visao === 'PTI' || visao === 'PFI' ? campos : []}
          parcial={parcial}
        />
      ) : null}
    </section>
  );
}

function RevisoesPorArea({
  revisar,
  ocupado,
  abertos,
  parcial,
  campos,
}: {
  revisar?: (item: ObjetivoAtual) => void;
  ocupado?: boolean;
  abertos: ObjetivoAtual[];
  parcial: boolean;
  campos: readonly { nome: string; ids: string[] }[];
}) {
  const [filtro, filtrar] = useState('');
  const marcos = abertos.map((registro) => ({
    registro,
    objetivo: registro.objetivo,
    id: registro.objetivo_id,
    area: campoInformado(registro.objetivo.area),
  }));
  const areas = [...new Set(marcos.map(({ area }) => area))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR'),
  );
  const visiveis = marcos.filter(({ area }) => !filtro || filtro === `area:${area}`);
  return (
    <div>
      <div className="panorama-topo">
        <h3 className="m-0 text-item">Quando revisar cada objetivo?</h3>
        {areas.length > 1 ? (
          <label className="flex min-w-0 flex-wrap items-center gap-sistema-2 text-meta">
            {parcial ? 'Área nesta página' : 'Área do plano'}
            <select
              className={classesCampo(false, 'w-auto max-w-full')}
              value={filtro}
              onChange={(evento) => filtrar(evento.currentTarget.value)}
            >
              <option value="">Todas as áreas</option>
              {areas.map((area) => (
                <option key={area} value={`area:${area}`}>
                  {area || 'Sem área informada'}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      <p className="m-0 text-meta text-sistema-texto-secundario">
        Selecione o objetivo para ver os marcos, o responsável e as ações disponíveis.
      </p>
      <ol>
        {visiveis.map(({ registro, objetivo: o, id, area }) => (
          <li key={id} className={revisar ? 'marco-editavel' : undefined}>
            <button
              type="button"
              onClick={() => {
                const alvo = document.getElementById(`objetivo-plano-${id}`);
                alvo?.focus({ preventScroll: true });
                alvo?.scrollIntoView({ block: 'start' });
              }}
            >
              <time dateTime={o.dataRevisao}>
                {data.format(new Date(`${o.dataRevisao}T00:00:00Z`))}
              </time>
              <span className="grid min-w-0">
                <strong>{rotuloExibicao(o.descricao)}</strong>
                <small className="text-meta text-sistema-texto-secundario">
                  {area || 'Sem área informada'} ·{' '}
                  {campoInformado(o.responsavel) || 'Responsável a definir'}
                </small>
                {o.medida?.resultadoEsperado ? (
                  <small className="text-meta">
                    Meta ·{' '}
                    {valorDoPlano(
                      indicadorDoPlano(o.observacaoProgresso).indicador,
                      o.medida.resultadoEsperado,
                    )}
                  </small>
                ) : null}
                {campos.map((campo) => (
                  <small className="text-meta" key={campo.nome}>
                    {campo.nome === 'Com que frequência?' ? 'Frequência' : 'Intervenção'} ·{' '}
                    {campo.ids
                      .map((id) => campoInformado(o.camposExtras?.[id] ?? ''))
                      .filter(Boolean)
                      .join(' · ') || 'A definir'}
                  </small>
                ))}
              </span>
              <span>
                {o.estado} <span aria-hidden="true">›</span>
              </span>
            </button>
            {revisar ? (
              <Botao
                peso="secundario"
                tamanho="linha"
                rotuloLeitura={`Revisar · ${rotuloExibicao(o.descricao)}`}
                disabled={ocupado}
                aoAtivar={() => revisar(registro)}
              >
                Revisar
              </Botao>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
