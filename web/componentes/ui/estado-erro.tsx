import { CircleAlert, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { juntar } from './juntar.js';

export type TomAviso = 'informacao' | 'atencao' | 'erro';

/** Faixa de estado com texto e ação de recuperação definida pelo chamador. */
export function EstadoErro({
  tom = 'erro',
  titulo,
  texto,
  acao,
}: {
  tom?: TomAviso;
  titulo: ReactNode;
  /** A causa em linguagem de quem usa, não o código do servidor. */
  texto?: ReactNode;
  /** A recuperação: tentar de novo, voltar, pedir acesso. */
  acao?: ReactNode;
}) {
  const porTom: Record<TomAviso, string> = {
    informacao: 'border-borda bg-superficie-2 text-texto',
    atencao: 'border-borda bg-aviso-superficie text-aviso-texto',
    erro: 'border-[color:color-mix(in_srgb,var(--error)_25%,var(--error-superficie))] bg-erro-superficie text-erro',
  };
  const Icone = tom === 'erro' ? CircleAlert : Info;
  return (
    <div
      role={tom === 'erro' ? 'alert' : 'status'}
      aria-live={tom === 'erro' ? 'assertive' : 'polite'}
      data-tom={tom}
      className={juntar(
        'flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-campo border px-3 py-2 text-sm',
        porTom[tom],
      )}
    >
      <div className="flex min-w-[min(100%,16rem)] flex-1 items-start gap-2">
        <Icone aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
        <div className="min-w-0">
          <p className={juntar('m-0 inline', tom === 'erro' ? 'font-semibold' : 'font-medium')}>
            {titulo}
          </p>
          {texto === undefined ? null : (
            <>
              {' '}
              <p className="m-0 inline">{texto}</p>
            </>
          )}
        </div>
      </div>
      {acao}
    </div>
  );
}
