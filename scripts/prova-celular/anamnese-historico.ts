/**
 * Bancada do histórico da Anamnese: monta a `TelaAnamnese` real com o `ClienteFFCM` real.
 * Só a rede é dublê (rotas do Playwright, em `anamnese-historico.pw.ts`), de modo que a URL
 * que o cliente monta chega ao navegador de verdade. Dados fictícios.
 */
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { ClienteFFCM } from '../../web/api.js';
import { TelaAnamnese } from '../../web/anamnese.js';

const paciente = '70000000-0000-4000-8000-000000000001';

sessionStorage.setItem('modo-acesso', 'tecnica');
sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
sessionStorage.setItem('sessao-tecnica', '20000000-0000-4000-8000-000000000001');

const cliente = new ClienteFFCM();
const raiz = document.getElementById('anamnese');
cliente.consultarSessao().then(() => {
  if (raiz)
    createRoot(raiz).render(
      createElement(TelaAnamnese, {
        pacienteId: paciente,
        servico: cliente,
        acessoPerdido: () => {},
        alteracaoPendente: () => {},
        historicoHabilitado: true,
        roteiroSugerido: [],
      }),
    );
});
