import { useId, useState } from 'react';
import type { SecaoAnamnese, RespostaAnamnese } from '../packages/contracts/src/anamnese.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { CampoData } from './componentes/ui/campo-data.js';
import { doIso, paraVisivel } from './componentes/ui/data-civil.js';

export const secaoAutonomia = 'Avaliação de autonomia';
const atividades = [
  'Alimentação',
  'Higiene pessoal',
  'Vestuário',
  'Organização da rotina',
  'Deslocamento',
];
const niveis = ['Independente', 'Parcial', 'Intensivo', 'Não avaliado'];
const anteriores = ['Apoio pontual', 'Apoio frequente', 'Apoio integral'];
const outrosEstados = ['Desconhecido', 'Não se aplica'];
const opcoes = [...niveis, ...outrosEstados];
// Manter o nome já salvo para a descrição permite reabrir as notas anteriores.
const textos = ['Contexto', 'Responsável', 'Meta'];
const datas = ['Prazo da meta', 'Data de reavaliação'];
const complementos = [...textos, ...datas];
const detalhes = ['Observações', ...complementos];
const nomeCampo = (rotulo: string, atividade: string) => `${rotulo} · ${atividade}`;
function respostaSalva(secao: SecaoAnamnese | undefined, nome: string) {
  return secao?.respostas.find((item) => item.campo === nome);
}

function escolha(resposta?: RespostaAnamnese) {
  switch (resposta?.estado) {
    case 'informado':
      return resposta.valor;
    case 'desconhecido':
      return 'Desconhecido';
    case 'nao_se_aplica':
      return 'Não se aplica';
    default:
      return '';
  }
}

// A seção livre pode ter sido criada antes da matriz. Só assumir dados que
// podem fazer a ida e volta completa sem alterar conteúdo ou procedência.
export function reconheceAutonomia(secao: SecaoAnamnese) {
  if (secao.id !== secaoAutonomia || secao.camposEsperados.length || !secao.respostas.length)
    return false;
  const primeira = secao.respostas[0];
  if (!primeira || primeira.estado === 'pendente') return false;
  return secao.respostas.every((r) => {
    if (
      r.estado === 'pendente' ||
      r.sugestao_etaria ||
      r.pergunta ||
      (r.estado === 'informado' && (r.origem_portal || r.origem_pre_anamnese || r.escolhas)) ||
      r.fonte !== primeira.fonte ||
      r.data !== primeira.data
    )
      return false;
    if (atividades.includes(r.campo))
      return r.estado !== 'informado' || niveis.includes(r.valor) || anteriores.includes(r.valor);
    if (r.estado !== 'informado') return false;
    return detalhes.some(
      (rotulo) =>
        atividades.some((atividade) => nomeCampo(rotulo, atividade) === r.campo) &&
        (!datas.includes(rotulo) || doIso(r.valor) !== null),
    );
  });
}

export function LeituraAutonomia({ secao }: { secao: SecaoAnamnese }) {
  return (
    <dl className="m-0 leitura-autonomia" aria-label="Autonomia nas atividades diárias">
      {atividades.map((atividade) => {
        const resposta = respostaSalva(secao, atividade);
        return (
          <div key={atividade}>
            <dt className="text-controle">{atividade}</dt>
            <dd className="m-0 text-corpo">
              {escolha(resposta) || 'Sem resposta'}
              {detalhes.map((rotulo) => {
                const item = respostaSalva(secao, nomeCampo(rotulo, atividade));
                if (item?.estado !== 'informado') return null;
                return (
                  <p
                    key={rotulo}
                    className="m-0 whitespace-pre-wrap text-meta text-sistema-texto-secundario"
                  >
                    <strong>{rotulo === 'Observações' ? 'Descrição observável' : rotulo}</strong> ·{' '}
                    {datas.includes(rotulo) ? paraVisivel(item.valor) : item.valor}
                  </p>
                );
              })}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export function lerAutonomia(formulario: HTMLFormElement): SecaoAnamnese | null {
  const ler = (nome: string) =>
    formulario.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      `[name="${nome}"]`,
    )?.value ?? '';
  const fonte = ler('autonomia-fonte');
  const data = ler('autonomia-data');
  const respostas: RespostaAnamnese[] = [];
  for (const campo of atividades) {
    const valor = ler(`autonomia-nivel-${campo}`);
    if (valor === 'Desconhecido') respostas.push({ campo, estado: 'desconhecido', fonte, data });
    else if (valor === 'Não se aplica')
      respostas.push({ campo, estado: 'nao_se_aplica', fonte, data });
    else if (valor) respostas.push({ campo, estado: 'informado', valor, fonte, data });
    for (const rotulo of detalhes) {
      const nome = nomeCampo(rotulo, campo);
      const texto = ler(nome);
      if (texto.trim())
        respostas.push({ campo: nome, estado: 'informado', valor: texto, fonte, data });
    }
  }
  // O campo civil mantém o ISO vazio durante a digitação parcial da data.
  const dataVisivel = formulario.querySelector<HTMLInputElement>(
    '.autonomia-origem [data-valor-visivel]',
  )?.value;
  if (!respostas.length && !fonte.trim() && !data && !dataVisivel) return null;
  return { id: secaoAutonomia, camposEsperados: [], respostas };
}

// O campo civil mantém o ISO vazio enquanto a edição está incompleta.
export function dataIncompletaAutonomia(formulario: HTMLFormElement) {
  for (const grupo of formulario.querySelectorAll('.autonomia-datas > div')) {
    const visivel = grupo.querySelector<HTMLInputElement>('[data-valor-visivel]');
    if (visivel?.value && !grupo.querySelector<HTMLInputElement>('input[type="date"]')?.value)
      return visivel;
  }
  return null;
}

function Linha({ atividade, secao }: { atividade: string; secao?: SecaoAnamnese }) {
  const inicial = escolha(respostaSalva(secao, atividade));
  const [valor, selecionar] = useState(inicial);
  const grupo = useId();
  const anterior = anteriores.includes(inicial);
  function salvo(rotulo: string) {
    const item = respostaSalva(secao, nomeCampo(rotulo, atividade));
    return item?.estado === 'informado' ? item.valor : '';
  }
  const preenchidos = complementos.filter((rotulo) => salvo(rotulo)).length;
  return (
    <tbody>
      <tr>
        <th scope="row">{atividade}</th>
        {opcoes.map((opcao) => (
          <td key={opcao} className="autonomia-opcao">
            <label>
              <input
                type="radio"
                aria-label={`${atividade} · ${opcao}`}
                name={grupo}
                checked={valor === opcao}
                value={opcao}
                onChange={() => selecionar(opcao)}
              />
            </label>
          </td>
        ))}
        <td className="autonomia-detalhe">
          <select
            aria-label={`Autonomia em ${atividade}`}
            name={`autonomia-nivel-${atividade}`}
            className={anterior ? 'autonomia-anterior' : undefined}
            value={valor}
            onChange={(e) => selecionar(e.target.value)}
          >
            <option value="">Sem resposta</option>
            <optgroup label="Nível de apoio">
              {niveis.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </optgroup>
            <optgroup label="Outros estados">
              {outrosEstados.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </optgroup>
            {anterior ? (
              <optgroup label="Opções anteriores">
                {anteriores.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </optgroup>
            ) : null}
          </select>
          <textarea
            name={nomeCampo('Observações', atividade)}
            aria-label={nomeCampo('Observações', atividade)}
            rows={2}
            placeholder="O que observou?"
            defaultValue={salvo('Observações')}
          />
          <button
            type="button"
            aria-label={`Limpar escolha de ${atividade}`}
            disabled={!valor}
            onClick={(e) => {
              selecionar('');
              e.currentTarget.dispatchEvent(new Event('change', { bubbles: true }));
            }}
          >
            Limpar escolha
          </button>
        </td>
      </tr>
      <tr className="autonomia-complemento">
        <td colSpan={opcoes.length + 2}>
          <details>
            <summary>
              <span className="sr-only">{atividade} · </span>
              Contexto, responsável, meta e datas
              {preenchidos ? ` · ${preenchidos} de ${complementos.length} salvos` : null}
            </summary>
            <div className="autonomia-campos">
              {textos.map((rotulo) => (
                <AreaTexto
                  linhas={2}
                  key={rotulo}
                  id={`${grupo}-${rotulo}`}
                  name={nomeCampo(rotulo, atividade)}
                  rotulo={rotulo}
                  aria-label={nomeCampo(rotulo, atividade)}
                  classeEnvelope="mb-0"
                  defaultValue={salvo(rotulo)}
                />
              ))}
              <div className="autonomia-datas">
                {datas.map((rotulo, indice) => (
                  <CampoData
                    key={rotulo}
                    id={`${grupo}-data-${indice}`}
                    name={nomeCampo(rotulo, atividade)}
                    rotulo={rotulo}
                    classeEnvelope="mb-0"
                    defaultValue={salvo(rotulo)}
                  />
                ))}
              </div>
            </div>
          </details>
        </td>
      </tr>
    </tbody>
  );
}

export function MatrizAutonomia({ secao }: { secao?: SecaoAnamnese } = {}) {
  const id = useId();
  const [revisao, restaurar] = useState(0);
  const origem = secao?.respostas[0];
  const fonte = origem && origem.estado !== 'pendente' ? origem : undefined;
  return (
    <div className="autonomia-matriz" key={revisao}>
      <p className="m-0 text-corpo">
        Escolha o nível de apoio em cada atividade. Marque “Não avaliado” para registrar que a
        atividade ficou sem avaliação. Deixe em branco para manter a atividade sem resposta.
      </p>
      <div className="autonomia-origem">
        <AreaTexto
          linhas={2}
          id={`${id}-fonte`}
          name="autonomia-fonte"
          rotulo="Fonte da avaliação"
          defaultValue={fonte?.fonte}
          classeEnvelope="mb-0"
        />
        <CampoData
          id={`${id}-data`}
          name="autonomia-data"
          rotulo="Data da avaliação"
          defaultValue={fonte?.data}
          classeEnvelope="mb-0"
        />
      </div>
      <p className="m-0 text-meta">
        A fonte e a data valem para todas as respostas desta avaliação. Descreva o que a pessoa fez
        e em que condições. As metas desta entrevista ficam na anamnese.
      </p>
      {secao?.respostas.some((r) => anteriores.includes(escolha(r))) ? (
        <p className="m-0 text-meta">
          As escolhas anteriores aparecem na lista da atividade. Selecione outro nível apenas ao
          revisar essa resposta.
        </p>
      ) : null}
      <table aria-label="Autonomia nas atividades diárias">
        <thead>
          <tr>
            <th scope="col" rowSpan={2}>
              Atividade
            </th>
            <th scope="colgroup" colSpan={niveis.length}>
              Nível de apoio
            </th>
            <th scope="colgroup" colSpan={outrosEstados.length}>
              Outros estados
            </th>
            <th scope="col" rowSpan={2}>
              Descrição observável
            </th>
          </tr>
          <tr>
            {opcoes.map((o) => (
              <th scope="col" key={o}>
                {o}
              </th>
            ))}
          </tr>
        </thead>
        {atividades.map((atividade) => (
          <Linha key={atividade} atividade={atividade} secao={secao} />
        ))}
      </table>
      {secao ? (
        <Botao
          peso="secundario"
          className="m-0 justify-self-start"
          aoAtivar={() => restaurar((atual) => atual + 1)}
        >
          Restaurar avaliação salva
        </Botao>
      ) : null}
    </div>
  );
}
