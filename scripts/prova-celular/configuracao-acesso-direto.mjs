import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import { envelope } from '../../web/fixtures/comum.ts';
import { responder } from '../../web/fixtures/despachante.ts';
import { sessaoAdministrador } from '../../web/fixtures/sessao.ts';

/* Prova de navegador, com o build de produção, do acesso DIRETO a `#administracao/configuracao`
 * (link salvo, recarga da página). A área é carregada por importação dinâmica: o módulo da tela
 * e o do serviço HTTP descem sob demanda.
 *
 * Cenário 1: o acesso direto monta a tela.
 * Cenário 2: o chunk do serviço falha ao baixar (rede caiu). A casca não pode travar em
 *   `aria-busy` nem ficar muda: precisa avisar e continuar navegável (outra área abre).
 * Cenário 3: profissional sem alçada não monta a tela nem consulta o catálogo.
 *
 * Dublê HTTP; nada sai para a rede. Dados fictícios. */
const servidor = await preview({ root: 'web', preview: { host: '127.0.0.1', port: 0 } });
try {
  const endereco = servidor.httpServer.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const origem = `http://127.0.0.1:${endereco.port}`;
  const navegador = await chromium.launch();
  try {
    const abrir = async ({ falharChunk = false, profissional = false } = {}) => {
      const pagina = await navegador.newPage({ serviceWorkers: 'block' });
      const consultas = [];
      pagina.setDefaultTimeout(8000);
      await pagina.addInitScript((id) => {
        sessionStorage.setItem('modo-acesso', 'tecnica');
        sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
        sessionStorage.setItem('sessao-tecnica', id);
      }, sessaoAdministrador.session_id);
      await pagina.route('**/*', (rota) => {
        const url = new URL(rota.request().url());
        if (url.origin !== origem) return rota.abort();
        if (falharChunk && /\/assets\/servico-configuracao-sistema-http-/.test(url.pathname))
          return rota.abort();
        if (!url.pathname.startsWith('/api/')) return rota.continue();
        if (profissional && url.pathname === '/api/sessao') {
          return rota.fulfill({
            json: envelope({
              ...sessaoAdministrador,
              usuario: { ...sessaoAdministrador.usuario, perfil: 'profissional' },
              capacidades: [],
            }),
          });
        }
        if (profissional && url.pathname === '/api/financeiro/audiencia')
          return rota.fulfill({ json: envelope({ permitida: false }) });
        if (url.pathname.startsWith('/api/admin/'))
          consultas.push(`${rota.request().method()} ${url.pathname}`);
        if (url.pathname === '/api/admin/configuracao-sistema') {
          return rota.fulfill({ json: envelope([]) });
        }
        const fixture = responder(url.href);
        return fixture
          ? rota.fulfill({ json: fixture })
          : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
      });
      return { pagina, consultas };
    };

    const { pagina: normal, consultas: consultasAdmin } = await abrir();
    await normal.goto(`${origem}/#administracao/configuracao`);
    await expect(normal.getByText('Configuração do sistema', { exact: true })).toBeVisible();
    await expect(normal.locator('#administracao-conteudo')).not.toHaveAttribute(
      'aria-busy',
      'true',
    );
    await expect(normal.getByText('Nenhum ajuste disponível para esta conta.')).toBeVisible();
    assert.equal(
      consultasAdmin.filter((pedido) => pedido === 'GET /api/admin/configuracao-sistema').length,
      1,
    );
    await normal.close();

    const { pagina: comFalha } = await abrir({ falharChunk: true });
    await comFalha.goto(`${origem}/#administracao/configuracao`);
    await expect(comFalha.locator('#workspace-feedback')).toContainText(
      'Tente abrir a área de novo',
    );
    await expect(comFalha.locator('#administracao-conteudo')).not.toHaveAttribute(
      'aria-busy',
      'true',
    );
    // A casca segue viva: outra área da Administração abre normalmente.
    await comFalha.locator('#administracao-abas a[href="#administracao/equipe"]').click();
    await expect(comFalha.locator('#administracao-conteudo')).not.toBeEmpty();
    await comFalha.close();
    const { pagina: semAcesso, consultas: consultasSemAcesso } = await abrir({
      profissional: true,
    });
    for (const destino of ['configuracao', 'equipe']) {
      await semAcesso.goto(`${origem}/#administracao/${destino}`);
      await expect(semAcesso).toHaveURL(/#carteira$/);
      await expect(semAcesso.locator('#administracao-view')).toBeHidden();
    }
    assert.deepEqual(consultasSemAcesso, []);
    await semAcesso.close();
    console.log(
      'Configuração por link direto: acesso autorizado, falha recuperável e acesso inelegível.',
    );
  } finally {
    await navegador.close();
  }
} finally {
  await servidor.close();
}
