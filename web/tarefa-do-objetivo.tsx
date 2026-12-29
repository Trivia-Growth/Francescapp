import { ClipboardPlus } from 'lucide-react';
import { type ReactElement, useLayoutEffect, useRef, useState } from 'react';
import type { CampoExtraCatalogo } from '../packages/contracts/src/plano-cuidado.js';
import { Botao } from './componentes/ui/botao.js';
import { campoInformado } from './panorama-plano.js';
import type { ObjetivoAtual } from './plano-cuidado.js';
import { rotuloExibicao } from './rotulo-exibicao.js';

export function TarefaDoObjetivo({
  registro,
  catalogo,
  compor,
  aoAlterar,
  bloqueado,
}: {
  registro: ObjetivoAtual;
  catalogo: readonly CampoExtraCatalogo[];
  compor: (
    descricao: string,
    id: string,
    confirmar: () => void,
    cancelar: () => void,
    titulo?: string,
    objetivoId?: string,
  ) => Promise<ReactElement>;
  aoAlterar: (aberta: boolean) => void;
  bloqueado: boolean;
}) {
  const [editor, exibir] = useState<ReactElement>();
  const [aviso, avisar] = useState('');
  const [preparando, preparar] = useState(false);
  const tentativa = useRef<string | null>(null);
  const inicio = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  useLayoutEffect(
    () => () => {
      tentativa.current = null;
    },
    [],
  );
  useLayoutEffect(() => {
    if (editor) {
      inicio.current?.focus({ preventScroll: true });
      inicio.current?.scrollIntoView?.({ block: 'start' });
    }
  }, [editor]);
  if (registro.objetivo.estado === 'encerrado') return null;
  async function abrir() {
    if (bloqueado || tentativa.current) return;
    const id = crypto.randomUUID();
    tentativa.current = id;
    aoAlterar(true);
    preparar(true);
    avisar('');
    const concluir = (mensagem: string) => {
      if (tentativa.current !== id) return;
      tentativa.current = null;
      exibir(undefined);
      aoAlterar(false);
      preparar(false);
      avisar(mensagem);
      requestAnimationFrame(() => botao.current?.focus());
    };
    const campos = catalogo.filter((c) => c.ativo && c.nome === 'Qual intervenção foi combinada?');
    const acao =
      campos.length === 1 && campos[0]
        ? campoInformado(registro.objetivo.camposExtras?.[campos[0].campo_id] ?? '')
        : '';
    const meta = rotuloExibicao(registro.objetivo.descricao);
    const contexto = `Objetivo do plano · ${meta}`;
    const combinado = acao ? `${acao}\n${contexto}` : contexto;
    const descricao = combinado.length > 4000 ? acao || meta : combinado;
    try {
      const formulario = await compor(
        descricao,
        id,
        () => concluir('Tarefa criada. Confira o responsável e acompanhe o andamento em Tarefas.'),
        () => concluir(''),
        'Tarefa do plano',
        registro.objetivo_id,
      );
      if (tentativa.current === id) {
        exibir(formulario);
        preparar(false);
      }
    } catch {
      concluir('Não foi possível abrir a tarefa. Tente novamente.');
    }
  }
  return (
    <div className="grid min-w-0 gap-sistema-2">
      {editor ? (
        <div
          ref={inicio}
          tabIndex={-1}
          className="grid min-w-0 scroll-mt-24 gap-sistema-2 rounded-cartao border border-sistema-divisor bg-sistema-fundo/60 p-sistema-3"
        >
          {editor}
        </div>
      ) : (
        <Botao
          ref={botao}
          peso="secundario"
          className="m-0 justify-self-start"
          disabled={bloqueado || preparando}
          aoAtivar={() => void abrir()}
        >
          <ClipboardPlus size={16} aria-hidden="true" />
          {preparando ? 'Abrindo tarefa…' : 'Criar tarefa deste objetivo'}
        </Botao>
      )}
      <output className="text-meta empty:hidden">{aviso}</output>
    </div>
  );
}
