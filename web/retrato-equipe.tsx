import { useEffect, useRef, useState } from 'react';
import { iniciais, type OpcoesFicha } from './ficha-paciente.js';

export function RetratoEquipe({
  nome,
  consultar,
  aoRecusar,
}: {
  nome: string;
  consultar: NonNullable<OpcoesFicha['consultarRetrato']>;
  aoRecusar: OpcoesFicha['aoRecusarRetrato'];
}) {
  const [origem, definirOrigem] = useState<string>();
  const recusar = useRef(aoRecusar);
  recusar.current = aoRecusar;
  useEffect(() => {
    const controle = new AbortController();
    let url: string | undefined;
    void consultar(controle.signal)
      .then(({ foto }) => {
        if (!foto || controle.signal.aborted) return;
        const bytes = Uint8Array.from(atob(foto), (letra) => letra.charCodeAt(0));
        url = URL.createObjectURL(new Blob([bytes], { type: 'image/webp' }));
        definirOrigem(url);
      })
      .catch((erro: unknown) => {
        if (!controle.signal.aborted) recusar.current?.(erro, controle.signal);
      });
    return () => {
      controle.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [consultar]);

  return (
    <div className="ficha-equipe-retrato" aria-hidden="true">
      {origem ? (
        <img src={origem} alt="" onError={() => definirOrigem(undefined)} />
      ) : (
        iniciais(nome)
      )}
    </div>
  );
}
