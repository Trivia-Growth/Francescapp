import { usarLista } from './escolha-anamnese.js';
import { useState } from 'react';
import { Eye, Plus, Trash2 } from 'lucide-react';
import { linhaInvalidaRoteiroAnamnese } from '../packages/contracts/src/roteiro-anamnese.js';
import { Botao } from './componentes/ui/botao.js';
import { classesAreaTexto } from './componentes/ui/campo.js';
import {
  escreverPergunta,
  interpretarPergunta,
  perguntaNova,
  propostaEntrevista,
  validarPergunta,
  type PerguntaModelo,
} from './modelo-entrevista.js';
import { MatrizAutonomia } from './autonomia-anamnese.js';

const faixas = { infantil: 'Infantil', adolescente: 'Adolescente', adulto: 'Adulto' };
const secoes = [...new Set(propostaEntrevista.map((p) => p.secao))];
const linhas = (texto: string) =>
  texto
    .split('\n')
    .map((t) => t.trim())
    .filter(Boolean);

function Previa({ pergunta: p }: { pergunta: PerguntaModelo }) {
  return (
    <aside className="roteiro-previa" aria-label="Prévia para o profissional">
      <h4>
        <Eye size={17} aria-hidden="true" /> Prévia para o profissional
      </h4>
      <small>
        {p.secao} · {p.faixa ? faixas[p.faixa] : 'Todas as idades'}
      </small>
      {!p.ativa ? (
        <p>Esta pergunta ficará fora da entrevista.</p>
      ) : (
        <fieldset>
          <legend>{p.campo || 'Digite a pergunta'}</legend>
          {p.tipo === 'texto' ? (
            <textarea
              aria-label="Resposta de exemplo"
              rows={3}
              placeholder={p.exemplo || 'Resposta livre'}
            />
          ) : (
            <>
              <small>
                {p.tipo === 'unica' ? 'Escolha uma opção.' : 'Marque todas que se aplicam.'}
              </small>
              {usarLista(p) ? (
                <select aria-label="Resposta de exemplo" defaultValue="">
                  <option value="">Escolha uma opção</option>
                  {p.opcoes.map((o, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: a prévia aceita opções repetidas durante a edição.
                    <option key={i} value={i}>
                      {o || 'Nova opção'}
                    </option>
                  ))}
                </select>
              ) : (
                p.opcoes.map((o, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a prévia admite opções ainda vazias ou repetidas durante a edição.
                  <label className="roteiro-escolha" key={`${o}-${i}`}>
                    <input
                      type={p.tipo === 'unica' ? 'radio' : 'checkbox'}
                      name="previa-resposta"
                    />
                    {o || 'Nova opção'}
                  </label>
                ))
              )}
              {p.complemento ? (
                <label>
                  Observação adicional
                  <textarea rows={2} />
                </label>
              ) : null}
            </>
          )}
        </fieldset>
      )}
    </aside>
  );
}

type Props = {
  id: string;
  original: string;
  descritores: string;
  bloqueado: boolean;
  erro: boolean;
  aoEditar: (texto: string, incompleta: boolean, simulacao?: boolean) => void;
};

export function EditorRoteiroAnamnese({
  id,
  original,
  descritores,
  bloqueado,
  erro,
  aoEditar,
}: Props) {
  const [texto, definirTexto] = useState(original);
  const [proposta, definirProposta] = useState(false);
  const [modelo, definirModelo] = useState(propostaEntrevista);
  const [indice, selecionar] = useState(0);
  const [alterada, editar] = useState<PerguntaModelo | null>(null);
  const [mensagem, avisar] = useState('');
  const [personalizar, definirPersonalizar] = useState(false);
  const atuais = linhas(texto);
  const itens = proposta ? modelo : atuais.map(interpretarPergunta);
  const base = itens[indice];
  const p = alterada ?? base;
  const opcoes = [...new Set([...secoes, ...itens.flatMap((i) => (i ? [i.secao] : []))])];
  const invalida = p && validarPergunta(p);
  const mudar = (dados: Partial<PerguntaModelo>) => {
    if (!p) return;
    editar({ ...p, ...dados });
    avisar('');
    aoEditar(texto, true, proposta);
  };
  function cancelar() {
    editar(null);
    definirPersonalizar(false);
    avisar('');
    aoEditar(texto, proposta, proposta);
    if (!base) selecionar(0);
  }
  function trocarModelo(usarProposta: boolean) {
    definirProposta(usarProposta);
    selecionar(0);
    editar(null);
    avisar('');
    definirPersonalizar(false);
    aoEditar(texto, usarProposta, usarProposta);
  }
  function aplicar() {
    if (!p || invalida) return;
    if (proposta) {
      const novas = modelo.slice();
      novas[indice] = p;
      definirModelo(novas);
      aoEditar(texto, true, proposta);
      avisar('Alteração na prévia desta tela. O roteiro em uso continua igual.');
    } else {
      const novas = atuais.slice();
      novas[indice] = escreverPergunta(p);
      const posicao = linhaInvalidaRoteiroAnamnese(novas);
      if (posicao) {
        avisar(`Confira a pergunta ${posicao}. Verifique se está repetida para a mesma idade.`);
        return;
      }
      const atualizado = novas.join('\n');
      definirTexto(atualizado);
      aoEditar(atualizado, false);
      avisar('Alteração preparada. Confira o resultado e use Salvar para atualizar as sugestões.');
    }
    editar(null);
    definirPersonalizar(false);
  }
  function retirar() {
    if (!base || atuais.length < 2 || proposta) return;
    const atual = atuais.filter((_, i) => i !== indice).join('\n');
    definirTexto(atual);
    selecionar(0);
    aoEditar(atual, false);
    avisar('Pergunta retirada do rascunho. As respostas já registradas permanecem na ficha.');
  }
  const adicionando = indice === itens.length && Boolean(alterada);
  const restauraFaixa =
    !proposta && base?.faixa && itens.filter((i) => i?.faixa === base.faixa).length === 1
      ? base.faixa
      : undefined;
  const mudancaDeFaixa = p?.faixa && !itens.some((i) => i?.faixa === p.faixa);
  return (
    <fieldset disabled={bloqueado} className="editor-roteiro">
      <div className="roteiro-modelo">
        <label>
          Modelo
          <select
            id={id}
            value={proposta ? 'proposta' : 'vigente'}
            disabled={!!alterada}
            aria-describedby={descritores}
            onChange={(e) => trocarModelo(e.currentTarget.value === 'proposta')}
          >
            <option value="vigente">Roteiro em uso</option>
            <option value="proposta">Proposta para Edilaine</option>
          </select>
        </label>
        <label>
          Pergunta do roteiro
          <select
            value={indice}
            disabled={!!alterada}
            onChange={(e) => {
              selecionar(Number(e.currentTarget.value));
              avisar('');
              definirPersonalizar(false);
            }}
          >
            {itens.map((i, n) => (
              <option key={`${n}-${i?.campo}`} value={n}>
                {n + 1}. {i?.campo || 'Revisar no formato avançado'}
                {i?.faixa ? ` · ${faixas[i.faixa]}` : ''}
              </option>
            ))}
            {adicionando ? <option value={indice}>Nova pergunta</option> : null}
          </select>
        </label>
        <Botao
          disabled={!!alterada || itens.length >= 50}
          aoAtivar={() => {
            selecionar(itens.length);
            editar(perguntaNova);
            aoEditar(texto, true, proposta);
            avisar('');
          }}
        >
          <Plus size={16} aria-hidden="true" />
          Nova pergunta
        </Botao>
      </div>
      {proposta ? (
        <p className="roteiro-escopo">
          Em validação · Simule as perguntas e baixe o modelo para revisão. As mudanças desta prévia
          duram até sair da tela e não alteram o roteiro em uso.
        </p>
      ) : null}
      {p ? (
        <div className="roteiro-layout">
          <div className="roteiro-campos">
            <label>
              Seção
              <select
                value={personalizar ? 'outra' : p.secao}
                onChange={(e) => {
                  const valor = e.currentTarget.value;
                  definirPersonalizar(valor === 'outra');
                  mudar({ secao: valor === 'outra' ? '' : valor });
                }}
              >
                {opcoes.map((o) => (
                  <option key={o}>{o}</option>
                ))}
                <option value="outra">Outra seção…</option>
              </select>
            </label>
            {personalizar ? (
              <label>
                Nova seção
                <input value={p.secao} onChange={(e) => mudar({ secao: e.currentTarget.value })} />
              </label>
            ) : null}
            <label>
              Pergunta
              <input value={p.campo} onChange={(e) => mudar({ campo: e.currentTarget.value })} />
            </label>
            <label>
              Tipo de resposta
              <select
                value={p.tipo}
                onChange={(e) => {
                  const tipo = e.currentTarget.value as PerguntaModelo['tipo'];
                  mudar({
                    tipo,
                    opcoes: tipo === 'texto' ? [] : p.opcoes.length ? p.opcoes : ['', ''],
                    exemplo: '',
                    complemento: tipo !== 'texto' && p.complemento,
                  });
                }}
              >
                <option value="texto">Texto livre</option>
                <option value="unica">Escolha única</option>
                <option value="multipla">Múltipla escolha</option>
              </select>
            </label>
            <label>
              Aplicável a
              <select
                value={p.faixa}
                onChange={(e) => mudar({ faixa: e.currentTarget.value as PerguntaModelo['faixa'] })}
              >
                <option value="">Todas as idades</option>
                {Object.entries(faixas).map(([v, r]) => (
                  <option key={v} value={v}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
            {p.tipo === 'texto' ? (
              <label>
                Exemplo de resposta
                <input
                  value={p.exemplo}
                  maxLength={160}
                  onChange={(e) => mudar({ exemplo: e.currentTarget.value })}
                />
              </label>
            ) : (
              <div className="roteiro-opcoes">
                <strong>Opções</strong>
                {p.opcoes.map((o, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: o campo editável é identificado pela posição, não pelo conteúdo digitado.
                  <div key={i}>
                    <input
                      aria-label={`Opção ${i + 1}`}
                      value={o}
                      maxLength={80}
                      onChange={(e) =>
                        mudar({
                          opcoes: p.opcoes.map((a, n) => (n === i ? e.currentTarget.value : a)),
                        })
                      }
                    />
                    <Botao
                      peso="discreto"
                      tamanho="linha"
                      rotuloLeitura={`Remover opção ${i + 1}`}
                      disabled={p.opcoes.length <= 2}
                      aoAtivar={() => mudar({ opcoes: p.opcoes.filter((_, n) => n !== i) })}
                    >
                      <Trash2 aria-hidden="true" size={15} />
                    </Botao>
                  </div>
                ))}
                <Botao
                  peso="discreto"
                  tamanho="linha"
                  disabled={p.opcoes.length >= 8}
                  aoAtivar={() => mudar({ opcoes: [...p.opcoes, ''] })}
                >
                  Adicionar opção
                </Botao>
              </div>
            )}
            {proposta ? (
              <>
                {p.tipo !== 'texto' ? (
                  <label className="roteiro-escolha">
                    <input
                      type="checkbox"
                      checked={p.complemento}
                      onChange={(e) => mudar({ complemento: e.currentTarget.checked })}
                    />
                    Permitir complemento
                  </label>
                ) : null}
                <label>
                  Obrigatoriedade
                  <select
                    value={p.obrigatoria ? 'sim' : 'nao'}
                    onChange={(e) => mudar({ obrigatoria: e.currentTarget.value === 'sim' })}
                  >
                    <option value="nao">Opcional</option>
                    <option value="sim">Obrigatória</option>
                  </select>
                </label>
                <label>
                  Situação
                  <select
                    value={p.ativa ? 'sim' : 'nao'}
                    onChange={(e) => mudar({ ativa: e.currentTarget.value === 'sim' })}
                  >
                    <option value="sim">Ativa</option>
                    <option value="nao">Inativa</option>
                  </select>
                </label>
              </>
            ) : null}
          </div>
          <div className="roteiro-amostra">
            <Previa key={`${proposta}-${indice}-${p.tipo}`} pergunta={p} />
            {proposta ? (
              <small>
                {p.obrigatoria ? 'Obrigatória' : 'Opcional'} · {p.ativa ? 'Ativa' : 'Inativa'}
              </small>
            ) : (
              <p>
                O cadastro guiado verifica as perguntas do roteiro. Respostas anteriores mantêm a
                versão registrada.
              </p>
            )}
            {restauraFaixa && (!alterada || p.faixa !== restauraFaixa) ? (
              <p>
                Ao retirar ou mudar a idade desta última pergunta da faixa{' '}
                {faixas[restauraFaixa].toLowerCase()}, voltam as sugestões padrão dessa idade.
              </p>
            ) : null}
            {mudancaDeFaixa ? (
              <p>
                Ao personalizar esta idade, as sugestões específicas de fábrica são substituídas. As
                perguntas comuns continuam.
              </p>
            ) : null}
            {base && base.campo !== p.campo ? (
              <p>A pergunta anterior continua no histórico. A nova começa sem resposta.</p>
            ) : null}
            {base?.opcoes.some((o) => !p.opcoes.includes(o)) ? (
              <p>As opções removidas deixam de aparecer nas novas perguntas.</p>
            ) : null}
          </div>
        </div>
      ) : (
        <p>Confira o roteiro no formato avançado antes de editar.</p>
      )}
      <div className="roteiro-acoes">
        {alterada ? (
          <>
            <Botao disabled={!!invalida} aoAtivar={aplicar}>
              {proposta ? 'Atualizar prévia' : 'Preparar alteração'}
            </Botao>
            <Botao peso="discreto" aoAtivar={cancelar}>
              Cancelar edição
            </Botao>
          </>
        ) : proposta ? (
          <a
            download="proposta-de-entrevista.json"
            href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify({ situacao: 'Em validação', perguntas: modelo }, null, 2))}`}
          >
            Baixar proposta para revisão
          </a>
        ) : (
          <Botao
            peso="discreto"
            tamanho="linha"
            disabled={!base || atuais.length < 2}
            aoAtivar={retirar}
          >
            Retirar do roteiro
          </Botao>
        )}
        <output>{(alterada && invalida) || mensagem}</output>
      </div>
      {proposta ? (
        <details>
          <summary>Experimentar a matriz de autonomia</summary>
          <MatrizAutonomia />
        </details>
      ) : null}
      <details hidden={proposta}>
        <summary>Formato avançado</summary>
        <p>Uma pergunta por linha. Exemplo de escolha única com duas opções</p>
        <code>Rotina :: Prefere ajuda? :: @unica :: Sim | Não</code>
        <textarea
          aria-label="Roteiro em formato avançado"
          name="valor"
          rows={5}
          readOnly={!!alterada}
          aria-invalid={erro}
          aria-describedby={descritores}
          value={texto}
          className={classesAreaTexto(erro)}
          onChange={(e) => {
            definirTexto(e.currentTarget.value);
            selecionar(0);
            aoEditar(e.currentTarget.value, false);
            avisar('');
          }}
        />
      </details>
    </fieldset>
  );
}
