import { useId, useState } from 'react';
import type { SecaoAnamnese, RespostaAnamnese } from '../packages/contracts/src/anamnese.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { CampoData } from './componentes/ui/campo-data.js';

export const secaoAutonomia = 'Avaliação de autonomia';
const atividades = [
  'Alimentação',
  'Higiene pessoal',
  'Vestuário',
  'Organização da rotina',
  'Deslocamento',
];
const niveis = ['Independente', 'Apoio pontual', 'Apoio frequente', 'Apoio integral'];
const opcoes = [...niveis, 'Desconhecido', 'Não se aplica'];
const observacao = (atividade: string) => `Observações · ${atividade}`;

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
    if (atividades.includes(r.campo)) return r.estado !== 'informado' || niveis.includes(r.valor);
    return r.estado === 'informado' && atividades.some((a) => observacao(a) === r.campo);
  });
}

export function LeituraAutonomia({ secao }: { secao: SecaoAnamnese }) {
  return (
    <dl className="m-0 leitura-autonomia" aria-label="Autonomia nas atividades diárias">
      {atividades.map((atividade) => {
        const resposta = secao.respostas.find((r) => r.campo === atividade);
        const nota = secao.respostas.find((r) => r.campo === observacao(atividade));
        return (
          <div key={atividade}>
            <dt className="text-controle">{atividade}</dt>
            <dd className="m-0 text-corpo">
              {escolha(resposta) || 'Não avaliado'}
              {nota?.estado === 'informado' ? (
                <p className="m-0 whitespace-pre-wrap text-meta text-sistema-texto-secundario">
                  <strong>Observações</strong> · {nota.valor}
                </p>
              ) : null}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export function lerAutonomia(formulario: HTMLFormElement): SecaoAnamnese | null {
  const ler = (nome: string) =>
    formulario.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${nome}"]`)?.value ??
    '';
  const fonte = ler('autonomia-fonte');
  const data = ler('autonomia-data');
  const respostas: RespostaAnamnese[] = [];
  for (const campo of atividades) {
    const valor = formulario.querySelector<HTMLInputElement>(
      `input[data-atividade="${campo}"]:checked`,
    )?.value;
    if (valor === 'Desconhecido') respostas.push({ campo, estado: 'desconhecido', fonte, data });
    else if (valor === 'Não se aplica')
      respostas.push({ campo, estado: 'nao_se_aplica', fonte, data });
    else if (valor) respostas.push({ campo, estado: 'informado', valor, fonte, data });
    const nota = ler(observacao(campo));
    if (nota.trim())
      respostas.push({ campo: observacao(campo), estado: 'informado', valor: nota, fonte, data });
  }
  // O campo civil mantém o ISO vazio durante a digitação parcial da data.
  const dataVisivel = formulario.querySelector<HTMLInputElement>(
    '.autonomia-origem [data-valor-visivel]',
  )?.value;
  if (!respostas.length && !fonte.trim() && !data && !dataVisivel) return null;
  return { id: secaoAutonomia, camposEsperados: [], respostas };
}

function Linha({ atividade, inicial, nota }: { atividade: string; inicial: string; nota: string }) {
  const [valor, selecionar] = useState(inicial);
  const grupo = useId();
  return (
    <tr>
      <th scope="row">{atividade}</th>
      {opcoes.map((opcao) => (
        <td key={opcao} className="autonomia-opcao">
          <label>
            <input
              type="radio"
              aria-label={`${atividade} · ${opcao}`}
              name={grupo}
              data-atividade={atividade}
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
          value={valor}
          onChange={(e) => selecionar(e.target.value)}
        >
          <option value="">Selecionar apoio</option>
          {opcoes.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
        <textarea
          name={observacao(atividade)}
          aria-label={observacao(atividade)}
          rows={1}
          placeholder="Observações"
          defaultValue={nota}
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
        Escolha uma opção por atividade. Você pode deixar atividades em branco.
      </p>
      <div className="autonomia-origem">
        <Campo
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
      <table aria-label="Autonomia nas atividades diárias">
        <thead>
          <tr>
            <th scope="col">Atividade</th>
            {opcoes.map((o) => (
              <th scope="col" key={o}>
                {o}
              </th>
            ))}
            <th scope="col">Observações</th>
          </tr>
        </thead>
        <tbody>
          {atividades.map((atividade) => {
            const resposta = secao?.respostas.find((r) => r.campo === atividade);
            const nota = secao?.respostas.find((r) => r.campo === observacao(atividade));
            return (
              <Linha
                key={atividade}
                atividade={atividade}
                inicial={escolha(resposta)}
                nota={nota?.estado === 'informado' ? nota.valor : ''}
              />
            );
          })}
        </tbody>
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
