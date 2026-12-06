import { useEffect, useMemo, useState } from 'react';
import type { ClienteFFCM } from './api.js';
import { LimiteErroPainel } from './limite-erro-painel.js';

type Modulo = typeof import('./relatorio-mensal.js');

/** Carga sob demanda dos lembretes do relatório mensal (J11) em Seu dia e Meus casos. Falha do
 * chunk não derruba a tela que o hospeda: o painel simplesmente não aparece. */
export function LembretesRelatorioAssincronos({ api }: { api: ClienteFFCM }) {
  const [modulo, definirModulo] = useState<Modulo>();
  const [tentativa, tentar] = useState(0);

  useEffect(() => {
    let vigente = true;
    import('./relatorio-mensal.js').then(
      (carregado) => {
        if (vigente) definirModulo(carregado);
      },
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, []);

  const servico = useMemo<import('./relatorio-mensal.js').ServicoLembretesRelatorio>(
    () => ({
      lembretes: (sinal) => api.lembretesRelatorioMensal(sinal),
      gravar: (id, comando, sinal) => api.gravarRelatorioMensal(id, comando, sinal),
    }),
    [api],
  );

  if (!modulo) return null;
  const { LembretesRelatorioMensal } = modulo;
  return (
    <LimiteErroPainel key={tentativa} aoTentarNovamente={() => tentar((valor) => valor + 1)}>
      <LembretesRelatorioMensal servico={servico} />
    </LimiteErroPainel>
  );
}
