/** Capturas e prova de navegador da conta do Financeiro (fatia 7) e da conversão vista pelo
 * Administrador, no build real com a API toda em dublê (dados fictícios, nenhum serviço remoto).
 *
 * Uso: node scripts/prova-celular/financeiro-perfil-capturas.mjs web/dist SAIDA
 *
 * Confere, a 390 e 1440 px: lateral só com a área financeira; endereço clínico desviado para o
 * Financeiro; nenhuma leitura de caso, Diário, Agenda ou Seu dia pela conta do Financeiro;
 * listas por nome; fontes carregadas e sem rolagem horizontal. */
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import { criarErroPublicoSemCampos } from '../../packages/contracts/src/erros.ts';
import { envelope, id } from '../../web/fixtures/comum.ts';
import { cookieFixture, fluxoFixture } from './francescato-fixture.mjs';
import { obterRespostaConteudo } from './home-conteudo-fixture.mjs';

const [build, saida] = process.argv.slice(2);
if (!build || !saida) throw new Error('Uso: financeiro-perfil-capturas.mjs BUILD SAIDA');
await mkdir(saida, { recursive: true });

const ana = id(61, 1);
const bruno = id(61, 2);
const bia = id(61, 3);
const casoA = id(62, 1);
const casoB = id(62, 2);
const sessaoFinanceiro = {
  session_id: id(63, 1),
  usuario: { id: bia, perfil: 'financeiro', ativo: true, versao: 1 },
  capacidades: ['consultar_pacientes_vinculados'],
};
const catalogo = {
  equipe: [
    { usuario_id: ana, nome: 'Ana Ficticia', perfil: 'profissional', ativo: true },
    { usuario_id: bruno, nome: 'Bruno Ficticio', perfil: 'profissional', ativo: true },
    { usuario_id: bia, nome: 'Bia Ficticia', perfil: 'financeiro', ativo: true },
  ],
  casos: [
    { paciente_id: casoA, nome: 'Gabriel Ficticio' },
    { paciente_id: casoB, nome: 'Marina Ficticia' },
  ],
};
const valores = [
  {
    valor_id: id(64, 1),
    profissional_usuario_id: ana,
    valor_turno_centavos: 22000,
    vigencia: { inicio: '2026-12-01', fim: null },
    motivo: 'Reajuste fictício de dezembro.',
    autor_usuario_id: bia,
    registrado_em: '2026-12-01T13:00:00.000Z',
  },
  {
    valor_id: id(64, 2),
    profissional_usuario_id: ana,
    valor_turno_centavos: 20000,
    vigencia: { inicio: '2026-10-01', fim: '2026-11-30' },
    motivo: 'Combinado fictício inicial.',
    autor_usuario_id: bia,
    registrado_em: '2026-10-01T13:00:00.000Z',
  },
];
const despesas = [
  {
    despesa_id: id(65, 1),
    paciente_id: casoB,
    descricao: 'Transporte fictício para consulta',
    valor_centavos: 4850,
    data: '2026-12-02',
    responsavel_usuario_id: ana,
    autorizacao: 'Combinado com a família (fictício)',
    autor_usuario_id: bia,
    registrado_em: '2026-12-02T15:00:00.000Z',
    versao: 1,
    retificacao_de_versao: null,
    motivo_retificacao: null,
    tem_comprovante: true,
  },
];
const apuracao = {
  origem: 'consulta_aberta',
  consultado_em: '2026-12-04T18:00:00.000Z',
  profissional_usuario_id: ana,
  periodo_inicio: '2026-11-01',
  periodo_fim: '2026-11-30',
  linhas: [
    {
      turno_id: id(66, 1),
      data: '2026-11-03T12:00:00.000Z',
      situacao: 'apurada',
      profissional_usuario_id: ana,
      valor_centavos: 20000,
      vigencia_id: id(64, 2),
    },
    {
      turno_id: id(66, 2),
      data: '2026-11-10T12:00:00.000Z',
      situacao: 'apurada',
      profissional_usuario_id: ana,
      valor_centavos: 20000,
      vigencia_id: id(64, 2),
    },
  ],
  total_centavos: 40000,
  pendentes: 0,
};
const concessoes = [
  {
    concessao_id: id(67, 1),
    usuario_id: id(10, 1),
    email: 'edilaine.ficticia@exemplo.test',
    perfil: 'administrador',
    estado: 'vinculada',
    habilitado: false,
    versao: 0,
  },
  {
    concessao_id: id(67, 2),
    usuario_id: bia,
    email: 'bia.ficticia@exemplo.test',
    perfil: 'financeiro',
    estado: 'vinculada',
    habilitado: false,
    versao: 2,
  },
  {
    concessao_id: id(67, 3),
    usuario_id: id(61, 4),
    email: 'fabiana.ficticia@exemplo.test',
    perfil: 'profissional',
    estado: 'vinculada',
    habilitado: true,
    versao: 1,
  },
];

const negada = { status: 403, corpo: criarErroPublicoSemCampos('sem_permissao', id(99, 1)) };
const ok = (dados) => ({ status: 200, corpo: envelope(dados) });
const servidor = await preview({
  configFile: false,
  build: { outDir: resolve(build) },
  preview: { host: '127.0.0.1', port: 0 },
});
const origem = servidor.resolvedUrls.local[0].replace(/\/$/, '');
const navegador = await chromium.launch();
const relatorio = [];

function respostaFinanceira(caminho, metodo, perfil) {
  if (caminho === '/api/financeiro/disponibilidade') return ok({ disponivel: true });
  if (caminho === '/api/financeiro/audiencia') return ok({ permitida: true });
  if (caminho === '/api/financeiro/catalogo') return ok(catalogo);
  if (caminho === '/api/financeiro/profissionais/:id/valores-acordados') return ok(valores);
  if (caminho === '/api/financeiro/casos/:id/despesas') return ok(despesas);
  if (caminho === '/api/financeiro/apuracoes') return ok(apuracao);
  if (caminho === '/api/financeiro/concessoes' && metodo === 'GET')
    return perfil === 'administrador' ? ok(concessoes) : negada;
  return null;
}

async function jornada(perfil, largura, executar) {
  const isMobile = largura < 600;
  const contexto = await navegador.newContext({
    viewport: { width: largura, height: isMobile ? 844 : 900 },
    isMobile,
    hasTouch: isMobile,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  const pagina = await contexto.newPage();
  const rede = [];
  const erros = [];
  const modo = perfil === 'administrador' ? 'tecnica' : 'google';
  await contexto.addCookies([{ ...cookieFixture, url: origem, httpOnly: true }]);
  await pagina.addInitScript(
    ({ modo, chave, sessao, fluxo }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(chave, fluxo);
      sessionStorage.setItem(`sessao-${modo}`, sessao);
    },
    {
      modo,
      chave: modo === 'tecnica' ? 'fluxo-tecnico' : 'fluxo-google',
      sessao: perfil === 'administrador' ? id(20, 1) : sessaoFinanceiro.session_id,
      fluxo: fluxoFixture,
    },
  );
  pagina.on('pageerror', (erro) => erros.push(String(erro)));
  await pagina.route('**/*', async (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== origem) return rota.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    const metodo = rota.request().method();
    const caminho = url.pathname.replace(/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}/gi, ':id');
    rede.push(`${metodo} ${caminho}`);
    let resposta = respostaFinanceira(caminho, metodo, perfil);
    if (!resposta && perfil === 'financeiro')
      resposta = caminho === '/api/sessao' ? ok(sessaoFinanceiro) : negada;
    resposta ??= obterRespostaConteudo(url, metodo, { perfil }) ?? negada;
    await rota.fulfill({ status: resposta.status, json: resposta.corpo });
  });
  const capturar = async (nome) => {
    const medicao = await pagina.evaluate(async () => {
      await document.fonts.ready;
      return {
        fontes: Array.from(document.fonts)
          .filter((fonte) => fonte.status === 'loaded')
          .map((fonte) => fonte.family.replaceAll('"', '')),
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect(medicao.fontes).toEqual(expect.arrayContaining(['Cormorant Garamond', 'DM Sans']));
    expect(medicao.overflow).toBeLessThanOrEqual(0);
    await pagina.evaluate(() => window.scrollTo(0, 0));
    await pagina.screenshot({ path: resolve(saida, `${nome}-${largura}.png`), fullPage: true });
  };
  try {
    await executar({ pagina, rede, capturar, isMobile });
    expect(erros).toEqual([]);
    relatorio.push({ perfil, largura, pedidos: rede });
  } finally {
    await contexto.close();
  }
}

const clinico =
  /^(GET|POST) \/api\/(pacientes|diario|agenda|documentos|anamnese|saude|turnos|tarefas|avisos|plano)/;

try {
  for (const largura of [390, 1440]) {
    await jornada('financeiro', largura, async ({ pagina, rede, capturar, isMobile }) => {
      // Endereço clínico pedido de propósito: volta para o Financeiro sem ler o caso.
      await pagina.goto(`${origem}/#paciente/${casoA}/diario`);
      await expect(pagina).toHaveURL(/#administracao\/financeiro$/);
      await expect(pagina.getByRole('heading', { name: 'Financeiro do cuidado' })).toBeVisible();
      const profissional = pagina.getByRole('combobox', { name: 'Profissional' });
      await expect(profissional).toBeEnabled();
      await profissional.selectOption({ label: 'Ana Ficticia' });
      await pagina.getByRole('button', { name: 'Consultar valores' }).click();
      await expect(pagina.getByText('Reajuste fictício de dezembro.')).toBeVisible();
      await pagina.waitForLoadState('networkidle');
      await capturar('financeiro-valores');

      if (isMobile) {
        await pagina.getByRole('button', { name: 'Mais' }).first().click();
        const gaveta = pagina.getByRole('dialog', { name: 'Mais' });
        await expect(gaveta).toBeVisible();
        await capturar('financeiro-menu');
        await gaveta.getByRole('button', { name: 'Fechar menu' }).click();
        // No celular os destinos ficam na barra; a gaveta só tem Como funciona e a conta.
        const barra = pagina.getByRole('navigation', { name: 'Área de trabalho' });
        expect(await barra.getByRole('link').allTextContents()).toEqual([
          'Mês',
          'Família',
          'Turno',
          'Gastos',
          'Repasse',
        ]);
        await pagina.screenshot({ path: resolve(saida, `financeiro-barra-${largura}.png`) });
        await barra.getByRole('link', { name: 'Despesas do caso' }).click();
      } else {
        const lateral = pagina.getByRole('list', { name: 'Financeiro' });
        expect(await lateral.getByRole('link').allTextContents()).toEqual([
          'Cobranças do mês',
          'Extrato da família',
          'Valor por turno',
          'Despesas do caso',
          'Apuração',
        ]);
        await lateral.getByRole('link', { name: 'Despesas do caso' }).click();
      }
      await expect(pagina).toHaveURL(/#administracao\/financeiro\/despesas$/);
      const caso = pagina.getByRole('combobox', { name: 'Caso' });
      await caso.selectOption({ label: 'Marina Ficticia' });
      await pagina.getByRole('button', { name: 'Consultar despesas' }).click();
      await expect(pagina.getByText('Responsável: Ana Ficticia')).toBeVisible();
      await capturar('financeiro-despesas');

      await pagina.goto(`${origem}/#administracao/financeiro/apuracao`);
      await pagina.getByRole('combobox', { name: 'Profissional' }).selectOption({
        label: 'Ana Ficticia',
      });
      await pagina.getByLabel('Início do período').fill('01/11/2026');
      await pagina.getByLabel('Fim do período').fill('30/11/2026');
      await pagina.getByRole('button', { name: 'Apurar período' }).click();
      await expect(pagina.getByText(/Total R\$\s400,00/)).toBeVisible();
      await capturar('financeiro-repasses');

      for (const nome of ['Seu dia', 'Pessoas acompanhadas', 'Meu turno', 'Abrir Diário'])
        await expect(pagina.getByRole('link', { name: nome, exact: true })).toHaveCount(0);
      expect(rede.filter((pedido) => clinico.test(pedido))).toEqual([]);
    });

    await jornada('administrador', largura, async ({ pagina, capturar }) => {
      await pagina.goto(`${origem}/#administracao/financeiro-concessao`);
      await expect(pagina.getByText('Conta do Financeiro: vê o financeiro')).toBeVisible();
      await pagina.getByRole('button', { name: 'Converter em conta do Financeiro' }).click();
      await expect(pagina.getByRole('button', { name: 'Confirmar conversão' })).toBeVisible();
      await capturar('administrador-quem-ve-o-financeiro');
    });
  }
  await writeFile(resolve(saida, 'pedidos.json'), `${JSON.stringify(relatorio, null, 2)}\n`);
  console.log(`CAPTURAS_FINANCEIRO_PERFIL_OK ${saida}`);
} finally {
  await navegador.close();
  await servidor.close();
}
