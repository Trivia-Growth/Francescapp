/* Rede de cuidado (FR-002), no painel React da ficha.
 *
 * Migrada junto com `contexto-cuidado.tsx` e o hospedeiro `editor-documento-paciente.ts` —
 * ver o comentário de topo de `contexto-cuidado.tsx` para o raciocínio completo da
 * migração do trio.
 *
 * O que NÃO mudou (VIS-018): os sete vínculos do requisito, a recusa de pessoa sem nome ou
 * sem vínculo marcado, o aviso de que vínculo é descritivo e não concede acesso, e a
 * ausência de qualquer campo de permissão na estrutura enviada.
 *
 * Os campos são não controlados: coletar() lê o valor do DOM no envio. */
import { UsersRound } from 'lucide-react';
import { CabecalhoSecaoFicha } from './cabecalho-secao-ficha.js';
import { LoaderCircle } from 'lucide-react';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  VINCULOS_REDE,
  type PessoaRede,
  type VinculoRede,
} from '../packages/contracts/src/rede-cuidado.js';
import { mensagemFalha } from './api.js';
import {
  type ColetaEditorDocumento,
  usarEditorDocumentoPaciente,
} from './editor-documento-paciente.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { EstadoErro } from './componentes/ui/estado-erro.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import type { ServicoDocumentoPaciente } from './servico-documento-paciente-http.js';
import { Formulario } from './telas/formulario.js';
import { iniciais } from './ficha-paciente.js';
import type { RefCorpoDocumento } from './contexto-cuidado.js';

export type ServicoRedeCuidado = ServicoDocumentoPaciente<PessoaRede[]>;

/** FR-002: os sete vínculos do requisito, com os rótulos que a equipe usa. */
const ROTULOS: Record<VinculoRede, string> = {
  paciente: 'Paciente',
  familiar: 'Familiar',
  cuidador: 'Cuidador',
  responsavel_legal: 'Responsável legal',
  contato_emergencia: 'Contato de emergência',
  profissional: 'Profissional',
  responsavel_financeiro: 'Responsável financeiro',
};

function IndicadorAcao() {
  return (
    <LoaderCircle size={16} className="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
  );
}

function idCampo(id: string, sufixo: string): string {
  return `rede-${id}-${sufixo}`;
}

type LinhaLocal = {
  id: string;
  nomeInicial: string;
  contatoInicial: string;
  observacaoInicial: string;
  vinculosIniciais: readonly VinculoRede[];
};

function LinhaRede({ linha, aoRemover }: { linha: LinhaLocal; aoRemover: () => void }) {
  const [nomeAtual, definirNomeAtual] = useState(linha.nomeInicial);
  return (
    <li className="ficha-secao-regiao grid gap-sistema-3">
      <div className="flex min-w-0 items-center gap-sistema-3">
        <span
          aria-hidden="true"
          className="inline-grid size-10 shrink-0 place-items-center rounded-avatar bg-sistema-hoje text-meta font-semibold text-sistema-acao"
        >
          {iniciais(nomeAtual)}
        </span>
        <div className="min-w-0">
          <h3 className="m-0 font-serifada text-secao wrap-anywhere">
            {nomeAtual.trim() || 'Nova pessoa'}
          </h3>
          {linha.vinculosIniciais.length ? (
            <p className="m-0 text-meta text-sistema-texto-secundario">
              {linha.vinculosIniciais.map((vinculo) => ROTULOS[vinculo]).join(' · ')}
            </p>
          ) : null}
        </div>
      </div>
      <Campo
        id={idCampo(linha.id, 'nome')}
        rotulo="Nome"
        classeEnvelope="mb-0 max-w-formulario"
        required
        maxLength={200}
        defaultValue={linha.nomeInicial}
        onInput={(evento) => definirNomeAtual(evento.currentTarget.value)}
      />
      <Campo
        id={idCampo(linha.id, 'contato')}
        rotulo="Contato (opcional)"
        classeEnvelope="mb-0 max-w-formulario"
        maxLength={200}
        defaultValue={linha.contatoInicial}
      />
      <AreaTexto
        id={idCampo(linha.id, 'observacao')}
        rotulo="Observação (opcional)"
        classeEnvelope="mb-0 max-w-formulario"
        linhas={2}
        maxLength={1000}
        defaultValue={linha.observacaoInicial}
      />
      <fieldset className="m-0 grid min-w-0 max-w-formulario gap-sistema-1 border-0 p-0">
        <legend className="sr-only">Vínculos com o paciente</legend>
        <p className="m-0 text-item" aria-hidden="true">
          Vínculos com o paciente
        </p>
        {/* O vínculo descreve a relação; ele não concede acesso ao caso. Quem pode ver a
            ficha continua sendo definido na aba de acesso, nunca aqui. */}
        <p className="m-0 text-meta text-sistema-texto-secundario">
          Vínculo é descritivo: marcar aqui não dá acesso à ficha. O acesso é concedido
          separadamente.
        </p>
        {VINCULOS_REDE.map((vinculo) => (
          <label
            key={vinculo}
            className="m-0 flex min-h-alvo-toque min-w-0 flex-nowrap items-center justify-start gap-sistema-2 text-controle"
          >
            <input
              type="checkbox"
              className="size-5 min-h-5 shrink-0 p-0 accent-sistema-acao"
              data-linha={linha.id}
              value={vinculo}
              defaultChecked={linha.vinculosIniciais.includes(vinculo)}
            />{' '}
            {ROTULOS[vinculo]}
          </label>
        ))}
      </fieldset>
      {/* Sem isto, um leitor de tela anuncia "Remover pessoa" N vezes iguais para uma ação
          destrutiva e sem confirmação. */}
      <Botao
        className="m-0 justify-self-start"
        peso="discreto"
        rotuloLeitura={`Remover pessoa da rede de cuidado: ${nomeAtual.trim() || 'pessoa sem nome'}`}
        aoAtivar={aoRemover}
      >
        Remover pessoa
      </Botao>
    </li>
  );
}

type PropsCorpoRedeCuidado = {
  destacarPessoa?: string | undefined;
  conteudo: PessoaRede[] | null;
  bloqueado: boolean;
  aoAlterar: () => void;
};

const CorpoRedeCuidado = forwardRef<RefCorpoDocumento<PessoaRede[]>, PropsCorpoRedeCuidado>(
  function CorpoRedeCuidado({ conteudo, bloqueado, aoAlterar, destacarPessoa }, ref) {
    const [linhas, definirLinhas] = useState<LinhaLocal[]>(() =>
      (conteudo ?? []).map((pessoa) => ({
        id: pessoa.id,
        nomeInicial: pessoa.nome,
        contatoInicial: pessoa.contato ?? '',
        observacaoInicial: pessoa.observacao ?? '',
        vinculosIniciais: pessoa.vinculos,
      })),
    );
    const envelope = useRef<HTMLDivElement>(null);
    const focoPendenteRef = useRef<string | null>(destacarPessoa ?? null);

    useImperativeHandle(
      ref,
      () => ({
        coletar: (): ColetaEditorDocumento<PessoaRede[]> => {
          const resultado: PessoaRede[] = [];
          for (const linha of linhas) {
            const nome = envelope.current?.querySelector<HTMLInputElement>(
              `[id="${idCampo(linha.id, 'nome')}"]`,
            );
            const nomeLimpo = nome?.value.trim() ?? '';
            if (!nomeLimpo)
              return { aviso: 'Informe o nome de cada pessoa.', foco: nome ?? undefined };
            const caixas = [
              ...(envelope.current?.querySelectorAll<HTMLInputElement>(
                `input[type="checkbox"][data-linha="${linha.id}"]`,
              ) ?? []),
            ];
            const marcadas = caixas.filter((caixa) => caixa.checked);
            if (!marcadas.length)
              return {
                aviso: 'Marque ao menos um vínculo para cada pessoa.',
                foco: caixas[0] ?? undefined,
              };
            const contato = envelope.current?.querySelector<HTMLInputElement>(
              `[id="${idCampo(linha.id, 'contato')}"]`,
            );
            const observacao = envelope.current?.querySelector<HTMLTextAreaElement>(
              `[id="${idCampo(linha.id, 'observacao')}"]`,
            );
            resultado.push({
              id: linha.id,
              nome: nomeLimpo,
              vinculos: marcadas.map((caixa) => caixa.value as VinculoRede),
              contato: contato?.value.trim() || null,
              observacao: observacao?.value.trim() || null,
            });
          }
          return { conteudo: resultado };
        },
      }),
      [linhas],
    );

    // biome-ignore lint/correctness/useExhaustiveDependencies: `linhas` não é lida no corpo — é o GATILHO: depois de cada pintura em que a lista de linhas muda, o foco pendente (se houver) é aplicado ao nó recém-montado.
    useEffect(() => {
      const pendente = focoPendenteRef.current;
      if (!pendente) return;
      focoPendenteRef.current = null;
      envelope.current
        ?.querySelector<HTMLInputElement>(`[id="${idCampo(pendente, 'nome')}"]`)
        ?.focus();
    }, [linhas]);

    const adicionar = () => {
      const id = crypto.randomUUID();
      focoPendenteRef.current = id;
      flushSync(() => {
        definirLinhas((atuais) => [
          ...atuais,
          { id, nomeInicial: '', contatoInicial: '', observacaoInicial: '', vinculosIniciais: [] },
        ]);
      });
      aoAlterar();
    };

    const remover = (id: string) => {
      flushSync(() => {
        definirLinhas((atuais) => atuais.filter((linha) => linha.id !== id));
      });
      aoAlterar();
    };

    return (
      <div
        ref={envelope}
        className="grid min-w-0 gap-sistema-3"
        inert={bloqueado || undefined}
        onInput={aoAlterar}
        onChange={aoAlterar}
      >
        <ul
          aria-label="Pessoas da rede de cuidado"
          className="ficha-secao-cartoes m-0 list-none p-0 empty:hidden"
        >
          {linhas.map((linha) => (
            <LinhaRede key={linha.id} linha={linha} aoRemover={() => remover(linha.id)} />
          ))}
        </ul>
        <Botao
          className="m-0 justify-self-start"
          peso="secundario"
          disabled={bloqueado}
          aoAtivar={adicionar}
        >
          Adicionar pessoa
        </Botao>
      </div>
    );
  },
);

export function TelaRedeCuidado({
  pacienteId,
  destacarPessoa,
  servico,
  acessoPerdido,
  alteracaoPendente,
}: {
  pacienteId: string;
  destacarPessoa?: string | undefined;
  servico: ServicoRedeCuidado;
  acessoPerdido: (erro: unknown) => void;
  alteracaoPendente: (pendente: boolean) => void;
}) {
  const editor = usarEditorDocumentoPaciente<PessoaRede[]>(
    pacienteId,
    servico,
    acessoPerdido,
    alteracaoPendente,
    {
      carregando: 'Carregando rede de cuidado…',
      salvando: 'Salvando rede de cuidado…',
      salvo: 'Rede de cuidado salva.',
      conflito:
        'A rede foi alterada por outra pessoa. Copie seu rascunho antes de recarregar a página para consultar a versão atual; suas alterações ainda não foram salvas.',
    },
  );
  const corpoRef = useRef<RefCorpoDocumento<PessoaRede[]>>(null);

  if (editor.descartada) return null;

  if (editor.consulta.fase === 'carregando')
    return (
      <>
        {/* biome-ignore lint/a11y/useSemanticElements: idem anamnese.tsx. */}
        <p role="status">Carregando rede de cuidado…</p>
        <Esqueleto ocupado />
      </>
    );

  if (editor.consulta.fase === 'erro')
    return (
      <EstadoErro
        titulo={mensagemFalha(editor.consulta.erro)}
        texto="Esta área não foi carregada. Nada foi alterado."
        acao={
          <Botao peso="secundario" aoAtivar={editor.tentarNovamenteConsulta}>
            Tentar novamente
          </Botao>
        }
      />
    );

  const travado = editor.temPendente || editor.enviando;
  const vazio = !(editor.consulta.conteudo ?? []).length;

  return (
    <Formulario
      aoEnviar={(_formulario) => {
        if (editor.temPendente || editor.conflitoVersao) return;
        const coletado = corpoRef.current?.coletar();
        if (coletado) editor.enviarColetado(coletado);
      }}
      noValidate
      className="m-0 grid min-w-0 max-w-none gap-sistema-4"
    >
      <CabecalhoSecaoFicha icone={UsersRound} titulo="Rede de cuidado" />
      {vazio ? (
        <EstadoVazio titulo="Nenhuma pessoa registrada ainda." texto="Use “Adicionar pessoa”." />
      ) : null}
      <CorpoRedeCuidado
        key={editor.geracao}
        ref={corpoRef}
        destacarPessoa={destacarPessoa}
        conteudo={editor.consulta.conteudo}
        bloqueado={travado}
        aoAlterar={() => alteracaoPendente(true)}
      />
      {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
      <p
        role="status"
        aria-live="polite"
        data-tone={editor.conflitoVersao ? 'error' : undefined}
        className="m-0 max-w-texto wrap-anywhere text-meta text-sistema-texto-secundario empty:hidden"
      >
        {editor.aviso}
      </p>
      <div className="flex min-w-0 flex-wrap justify-end gap-sistema-3">
        <Botao
          className="m-0"
          tipo="submit"
          peso="principal"
          disabled={travado || editor.conflitoVersao}
        >
          Salvar rede de cuidado
          {editor.enviando && !editor.retryVisivel ? <IndicadorAcao /> : null}
        </Botao>
        {editor.retryVisivel ? (
          <Botao
            className="m-0"
            peso="secundario"
            disabled={editor.enviando}
            aoAtivar={editor.confirmarRetry}
          >
            Tentar confirmar salvamento
            {editor.enviando ? <IndicadorAcao /> : null}
          </Botao>
        ) : null}
      </div>
    </Formulario>
  );
}

/** Interface isolada; montagem depende da integração segura do servidor. */
