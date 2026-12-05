import { useEffect, useState } from 'react';
import type { ClienteFFCM } from './api.js';
import { EstadoErro } from './componentes/ui/estado-erro.js';
import { LimiteErroPainel } from './limite-erro-painel.js';

type Modulo = typeof import('./revisao-plano.js');

export function RevisaoPlanoAssincrona({
  api,
  pacienteId,
  aoConsultar,
  familia = false,
  nomeDoUsuario,
}: {
  api: ClienteFFCM;
  pacienteId?: string;
  /** FR-117: no Plano da família, mostra só o progresso publicado. */
  familia?: boolean;
  aoConsultar?: (podeAplicar: boolean) => void;
  nomeDoUsuario?: (usuarioId: string) => string | undefined;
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

  const { RevisaoEProgresso, LembretesDeRevisao, ProgressoFamilia } = modulo;
  return (
    <LimiteErroPainel key={tentativa} aoTentarNovamente={() => tentar((valor) => valor + 1)}>
      {pacienteId && familia ? (
        <ProgressoFamilia api={api} pacienteId={pacienteId} />
      ) : pacienteId ? (
        <RevisaoEProgresso
          api={api}
          pacienteId={pacienteId}
          nomeDoUsuario={nomeDoUsuario}
          aoConsultar={aoConsultar}
        />
      ) : (
        <LembretesDeRevisao api={api} />
      )}
    </LimiteErroPainel>
  );
}
