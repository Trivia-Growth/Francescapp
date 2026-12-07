import type { EstadoAtualizacao } from './atualizacao-casca.js';
import { Botao } from './componentes/ui/botao.js';

export function AvisoAtualizacao({
  estado,
  atualizar,
}: {
  estado: EstadoAtualizacao;
  atualizar: () => void;
}) {
  return (
    <div aria-live="polite">
      {estado !== 'oculto' ? (
        <aside
          aria-label="Atualização do aplicativo"
          className="mx-auto mb-sistema-4 flex w-[calc(100%_-_2rem)] max-w-3xl flex-wrap items-center justify-between gap-x-sistema-4 gap-y-sistema-1 rounded-superficie border border-sistema-divisor bg-sistema-hoje px-sistema-4 py-sistema-2"
        >
          <div>
            <p className="m-0 font-sans font-semibold">
              {estado === 'preload' ? 'Atualize para continuar' : 'Nova versão disponível'}
            </p>
            {estado === 'aguardar' ? (
              <p className="m-0 text-corpo">Conclua o que está preenchendo antes de atualizar.</p>
            ) : estado === 'falhou' ? (
              <p className="m-0 text-corpo">A atualização demorou. Tente novamente.</p>
            ) : null}
          </div>
          <Botao aoAtivar={atualizar} aria-disabled={estado === 'ativando'}>
            {estado === 'ativando' ? 'Atualizando…' : 'Atualizar'}
          </Botao>
        </aside>
      ) : null}
    </div>
  );
}
