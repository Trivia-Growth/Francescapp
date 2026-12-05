import { useEffect, useState } from 'react';
import type { ClienteFFCM } from './api.js';
import { EstadoErro } from './componentes/ui/estado-erro.js';
import { LimiteErroPainel } from './limite-erro-painel.js';

type Modulo = typeof import('./revisao-plano.js');

export function RevisaoPlanoAssincrona({
  api,
  pacienteId,
  aoConsultar,
}: {
  api: ClienteFFCM;
  pacienteId?: string;
  aoConsultar?: (podeAplicar: boolean) => void;
}) {
  const [modulo, definirModulo] = useState<Modulo | 'erro'>();
  const [tentativa, tentar] = useState(0);

  useEffect(() => {
    let vigente = true;
    import('./revisao-plano.js').then(
      (carregado) => {
        if (vigente) definirModulo(carregado);
      },
      () => {
        if (vigente) definirModulo('erro');
      },
    );
    return () => {
      vigente = false;
    };
  }, []);

  if (modulo === 'erro') {
    return (
      <EstadoErro
        titulo="Não foi possível mostrar a revisão do plano"
        texto="Para tentar de novo, recarregue a página."
      />
    );
  }
  if (!modulo) return null;

  const { RevisaoDoPlano, LembretesDeRevisao } = modulo;
  return (
    <LimiteErroPainel key={tentativa} aoTentarNovamente={() => tentar((valor) => valor + 1)}>
      {pacienteId ? (
        <RevisaoDoPlano api={api} pacienteId={pacienteId} aoConsultar={aoConsultar} />
      ) : (
        <LembretesDeRevisao api={api} />
      )}
    </LimiteErroPainel>
  );
}
