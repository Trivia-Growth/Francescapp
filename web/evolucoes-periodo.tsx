import { tituloObjetivoDiario } from './evolucao-objetivo.js';
import { useId, useState } from 'react';
import {
  conteudoEvolucaoDiarioSchema,
  limiteDataAcontecimentoDiario,
  type RegistroDiario,
} from '../packages/contracts/src/diario.ts';
import { Botao } from './componentes/ui/botao.js';
import { CampoData } from './componentes/ui/campo-data.js';
import { diasNoMes, doIso, paraIso, paraVisivel } from './componentes/ui/data-civil.js';
import { rotuloExibicao } from './rotulo-exibicao.js';

type Periodo = 'Semana' | 'Mês';

function intervalo(referencia: string, periodo: Periodo) {
  const partes = doIso(referencia);
  if (!partes || partes.ano < 1000) return null;
  const { ano, mes } = partes;
  if (periodo === 'Mês') {
    return {
      inicio: paraIso({ ano, mes, dia: 1 }),
      fim: paraIso({ ano, mes, dia: diasNoMes(ano, mes) }),
    };
  }
  // A data do atendimento já é civil. Usar UTC apenas na aritmética evita deslocá-la pelo fuso do aparelho.
  const dia = new Date(referencia);
  dia.setUTCDate(dia.getUTCDate() - ((dia.getUTCDay() + 6) % 7));
  const inicio = dia.toISOString().slice(0, 10);
  dia.setUTCDate(dia.getUTCDate() + 6);
  return { inicio, fim: dia.toISOString().slice(0, 10) };
}

function evolucoesVigentes(registros: readonly RegistroDiario[]) {
  const vigentes = new Map<string, RegistroDiario>();
  for (const registro of registros) {
    const anterior = vigentes.get(registro.diario_registro_id);
    if (!anterior || anterior.versao < registro.versao)
      vigentes.set(registro.diario_registro_id, registro);
  }
  const hoje = limiteDataAcontecimentoDiario();
  return [...vigentes.values()]
    .flatMap((registro) => {
      if (
        registro.tipo !== 'evolucao_profissional' ||
        (registro.estado !== 'publicado' && registro.estado !== 'retificado')
      )
        return [];
      const resultado = conteudoEvolucaoDiarioSchema.safeParse(registro.conteudo);
      if (
        !resultado.success ||
        resultado.data.contatoCoordenacao ||
        !resultado.data.atividade ||
        resultado.data.data > hoje
      )
        return [];
      return [{ registro, dados: resultado.data }];
    })
    .sort(
      (a, b) =>
        a.dados.data.localeCompare(b.dados.data) ||
        a.registro.criado_em.localeCompare(b.registro.criado_em),
    );
}

type Props = {
  registros: readonly RegistroDiario[];
  abrirRegistro: (id: string) => void;
};

export function EvolucoesPeriodo({ registros, abrirRegistro }: Props) {
  const [aberta, abrir] = useState(false);
  return (
    <details
      className="min-w-0 rounded-superficie border border-sistema-divisor bg-sistema-superficie px-sistema-4 print:hidden"
      onToggle={(evento) => abrir(evento.currentTarget.open)}
    >
      <summary className="cursor-pointer py-sistema-3 text-controle">Evoluções por período</summary>
      {aberta ? <Consulta registros={registros} abrirRegistro={abrirRegistro} /> : null}
    </details>
  );
}

function Consulta({ registros, abrirRegistro }: Props) {
  const id = useId();
  const [periodo, selecionar] = useState<Periodo>('Semana');
  const evolucoes = evolucoesVigentes(registros);
  const [referencia, definirReferencia] = useState(
    () => evolucoes.at(-1)?.dados.data ?? limiteDataAcontecimentoDiario(),
  );
  const faixa = intervalo(referencia, periodo);
  const itens = faixa
    ? evolucoes.filter(({ dados }) => dados.data >= faixa.inicio && dados.data <= faixa.fim)
    : [];
  return (
    <section
      aria-label="Síntese interna das evoluções"
      className="grid min-w-0 gap-sistema-3 pb-sistema-4"
    >
      <p className="m-0 max-w-texto text-meta text-sistema-texto-secundario">
        Uso interno da equipe. A consulta reúne as evoluções profissionais deste Diário pela data do
        atendimento. A semana vai de segunda a domingo, no horário de Brasília.
      </p>
      <div className="flex min-w-0 flex-wrap items-end gap-sistema-3">
        <div className="flex gap-sistema-1">
          {(['Semana', 'Mês'] as const).map((opcao) => (
            <Botao
              key={opcao}
              peso={periodo === opcao ? 'principal' : 'secundario'}
              aria-pressed={periodo === opcao}
              aoAtivar={() => selecionar(opcao)}
            >
              {opcao}
            </Botao>
          ))}
        </div>
        <CampoData
          id={id}
          rotulo="Data de referência"
          defaultValue={referencia}
          aoAlterar={definirReferencia}
          classeEnvelope="m-0 min-w-0 max-w-full"
        />
      </div>
      <output className="text-item">
        {faixa
          ? `${paraVisivel(faixa.inicio)} a ${paraVisivel(faixa.fim)} · ${itens.length === 1 ? '1 evolução' : `${itens.length} evoluções`}`
          : 'Informe uma data válida para consultar o período.'}
      </output>
      {faixa && !itens.length ? (
        <p className="m-0 text-corpo">Nenhuma evolução publicada ou retificada neste período.</p>
      ) : null}
      {itens.length ? (
        <ol className="m-0 grid min-w-0 list-none gap-sistema-3 p-0">
          {itens.map(({ registro, dados }) => (
            <li
              key={registro.diario_registro_id}
              className="min-w-0 rounded-cartao bg-sistema-fundo/80 p-sistema-3 wrap-anywhere"
            >
              <h3 className="m-0 text-item">
                {paraVisivel(dados.data)} · {rotuloExibicao(dados.area)}
              </h3>
              <p className="m-0 text-meta text-sistema-texto-secundario">
                {registro.estado === 'retificado' ? 'Retificada' : 'Publicada'} · Versão{' '}
                {registro.versao}
                {registro.origem_conteudo === 'audio_transcrito' ? ' · Áudio transcrito' : ''}
                {registro.atencao ? ' · Atenção sinalizada pela equipe' : ''}
              </p>
              <dl className="my-sistema-2 grid min-w-0 gap-sistema-2">
                {[
                  ['Objetivo relacionado', tituloObjetivoDiario(dados.objetivoRelacionado)],
                  ['Atividade', dados.atividade],
                  ['Progresso registrado', dados.progresso],
                  ['Observações compartilháveis', dados.observacoesCompartilhaveis],
                  ['Orientação', dados.orientacao],
                  ['Próximo passo', dados.proximoPasso],
                ].map(([rotulo, valor]) =>
                  valor ? (
                    <div
                      key={rotulo}
                      className="grid min-w-0 gap-sistema-1 lateral:grid-cols-[12rem_1fr]"
                    >
                      <dt className="text-meta text-sistema-texto-secundario">{rotulo}</dt>
                      <dd className="m-0 whitespace-pre-wrap text-corpo">
                        {rotuloExibicao(valor)}
                      </dd>
                    </div>
                  ) : null,
                )}
              </dl>
              <Botao
                peso="discreto"
                tamanho="linha"
                aoAtivar={() => abrirRegistro(registro.diario_registro_id)}
              >
                Ver registro no Diário
              </Botao>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
