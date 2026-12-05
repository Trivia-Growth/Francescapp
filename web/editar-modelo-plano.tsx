import { useEffect, useId, useRef, useState } from 'react';
import {
  conteudoModeloPlanoParaGravarSchema,
  type ComandoModeloPlano,
} from '../packages/contracts/src/modelos-plano.js';
import type { Edicao } from './biblioteca-modelos-plano.js';
import { confirmarDescarte } from './confirmacao.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { Formulario, valorDe } from './telas/formulario.js';

export default function EditorModeloPlano({
  edicao: { id, atual },
  travado,
  cancelar,
  aoAlterar,
  gravar,
}: {
  edicao: Edicao;
  travado: boolean;
  cancelar: () => void;
  aoAlterar: () => void;
  gravar: (comando: ComandoModeloPlano) => Promise<void>;
}) {
  const uid = useId();
  const [aviso, avisar] = useState('');
  const nome = useRef<HTMLInputElement>(null);
  const sujo = useRef(false);
  const [objetivos, definirObjetivos] = useState(() =>
    (atual?.objetivos ?? [undefined]).map((valor) => ({ chave: crypto.randomUUID(), valor })),
  );
  const [tarefas, definirTarefas] = useState(() =>
    (atual?.tarefas ?? [undefined]).map((valor) => ({ chave: crypto.randomUUID(), valor })),
  );

  useEffect(() => nome.current?.focus(), []);

  function marcarAlterado() {
    sujo.current = true;
    aoAlterar();
  }

  function salvar(form: HTMLFormElement) {
    if (travado) return;
    const validado = conteudoModeloPlanoParaGravarSchema.safeParse({
      nome: valorDe(form, 'nome'),
      revisado: new FormData(form).has('revisado'),
      objetivos: objetivos.map(({ chave }) => {
        const indicador = valorDe(form, `${chave}-indicador`).trim();
        const linhaBase = valorDe(form, `${chave}-linha`).trim();
        const resultadoEsperado = valorDe(form, `${chave}-resultado`).trim();
        return {
          descricao: valorDe(form, `${chave}-descricao`),
          area: valorDe(form, `${chave}-area`),
          ...(indicador ? { indicador } : {}),
          ...(linhaBase || resultadoEsperado
            ? {
                medida: {
                  ...(linhaBase ? { linhaBase } : {}),
                  ...(resultadoEsperado ? { resultadoEsperado } : {}),
                },
              }
            : {}),
        };
      }),
      tarefas: tarefas.map(({ chave }) => ({ descricao: valorDe(form, chave) })),
    });
    if (!validado.success) {
      avisar(
        'Confira os campos obrigatórios e reduza os textos se o conjunto exceder o limite do modelo.',
      );
      return;
    }
    avisar('');
    void gravar(
      atual
        ? { acao: 'editar', id, versao: atual.versao, modelo: validado.data }
        : { acao: 'criar', id, modelo: validado.data },
    );
  }

  return (
    <Formulario
      aoEnviar={salvar}
      className="m-0 grid max-w-none min-w-0 gap-sistema-4 rounded-superficie border border-sistema-divisor bg-sistema-superficie p-sistema-4 lateral:p-sistema-5"
    >
      <h4 className="m-0 text-item">{atual ? 'Editar modelo' : 'Novo modelo'}</h4>
      <fieldset
        disabled={travado}
        onInput={() => {
          marcarAlterado();
        }}
        className="grid min-w-0 gap-sistema-3"
      >
        <Campo
          id={`${uid}-nome`}
          ref={nome}
          rotulo="Nome do programa"
          name="nome"
          required
          maxLength={100}
          defaultValue={atual?.nome}
        />
        {objetivos.map(({ chave, valor }, indice) => (
          <fieldset
            key={chave}
            className="grid min-w-0 border-t border-sistema-divisor pt-sistema-3"
          >
            <legend className="px-sistema-2 text-controle">Objetivo {indice + 1}</legend>
            <div className="grid min-w-0 gap-sistema-2 md:grid-cols-2">
              <Campo
                id={`${chave}-descricao`}
                rotulo="Descrição do objetivo"
                name={`${chave}-descricao`}
                required
                maxLength={300}
                defaultValue={valor?.descricao}
              />
              <Campo
                id={`${chave}-area`}
                rotulo="Área"
                name={`${chave}-area`}
                required
                maxLength={100}
                defaultValue={valor?.area}
              />
              <Campo
                id={`${chave}-indicador`}
                rotulo="Como observar o progresso"
                name={`${chave}-indicador`}
                maxLength={500}
                defaultValue={valor?.indicador}
              />
              <Campo
                id={`${chave}-linha`}
                rotulo="Linha de base sugerida"
                name={`${chave}-linha`}
                maxLength={500}
                defaultValue={valor?.medida?.linhaBase}
              />
              <Campo
                id={`${chave}-resultado`}
                rotulo="Resultado esperado"
                name={`${chave}-resultado`}
                maxLength={500}
                defaultValue={valor?.medida?.resultadoEsperado}
              />
            </div>
            {objetivos.length > 1 ? (
              <Botao
                peso="discreto"
                className="justify-self-start"
                aoAtivar={() => {
                  marcarAlterado();
                  definirObjetivos((itens) => itens.filter((item) => item.chave !== chave));
                }}
              >
                Remover objetivo {indice + 1}
              </Botao>
            ) : null}
          </fieldset>
        ))}
        {objetivos.length < 5 ? (
          <Botao
            peso="secundario"
            className="justify-self-start"
            aoAtivar={() =>
              definirObjetivos((itens) => [
                ...itens,
                { chave: crypto.randomUUID(), valor: undefined },
              ])
            }
          >
            Adicionar objetivo sugerido
          </Botao>
        ) : null}
        {tarefas.map(({ chave, valor }, indice) => (
          <div key={chave} className="grid min-w-0">
            <AreaTexto
              id={chave}
              rotulo={`Tarefa sugerida ${indice + 1}`}
              name={chave}
              required
              maxLength={300}
              defaultValue={valor?.descricao}
            />
            {tarefas.length > 1 ? (
              <Botao
                peso="discreto"
                className="justify-self-start"
                aoAtivar={() => {
                  marcarAlterado();
                  definirTarefas((itens) => itens.filter((item) => item.chave !== chave));
                }}
              >
                Remover tarefa {indice + 1}
              </Botao>
            ) : null}
          </div>
        ))}
        {tarefas.length < 5 ? (
          <Botao
            peso="secundario"
            className="justify-self-start"
            aoAtivar={() =>
              definirTarefas((itens) => [
                ...itens,
                { chave: crypto.randomUUID(), valor: undefined },
              ])
            }
          >
            Adicionar tarefa sugerida
          </Botao>
        ) : null}
        <label className="flex flex-nowrap items-center justify-start gap-sistema-2">
          <input
            type="checkbox"
            name="revisado"
            className="size-5! min-h-5! shrink-0 p-0! accent-primaria"
          />
          Revisei o conteúdo e autorizo o uso no Plano
        </label>
        {atual?.revisado ? (
          <p className="m-0 text-corpo text-sistema-texto-secundario">
            Desmarcada, esta opção retira o modelo da seleção do Plano ao salvar a nova versão.
          </p>
        ) : null}
      </fieldset>
      <output className="empty:hidden">{aviso}</output>
      <div className="flex flex-wrap gap-sistema-2">
        <Botao tipo="submit" peso="principal" disabled={travado}>
          Salvar modelo
        </Botao>
        <Botao
          peso="discreto"
          disabled={travado}
          aoAtivar={() => {
            void (async () => {
              if (
                !sujo.current ||
                (await confirmarDescarte('as alterações não salvas deste modelo'))
              )
                cancelar();
            })();
          }}
        >
          Cancelar
        </Botao>
      </div>
    </Formulario>
  );
}
