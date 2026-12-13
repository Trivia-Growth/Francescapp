import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createServer, preview, type PreviewServer, type ViteDevServer } from 'vite';
import { criarErroPublicoSemCampos, statusErroHttp } from '../../packages/contracts/src/erros.js';
import { caminhoTelaLista } from '../../packages/contracts/src/tela-lista-caminhos.js';
import type { Turno } from '../../packages/contracts/src/turno.js';
import type {
  PassagemTurno,
  PublicarPassagem,
} from '../../packages/contracts/src/turno-passagem.js';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { conferirAxe } from './axe.js';

const caso = pacientes.itens[0];
const usuario = sessaoAdministrador.usuario.id;
const base = `/api/pacientes/${caso.id}`;
const turnos = `${base}/turnos`;
const execucao = `${base}/execucao-turno`;
const barreira = '/api/turnos/barreira';
const rotaTurno = `#paciente/${caso.id}/meu-turno`;
const inicio = '2026-12-01T12:00:00Z';
const fim = '2026-12-01T14:30:00Z';
const textoPassagem = 'Visita de acompanhamento fictícia. Orientações e revisão da rotina.';
const turnoAberto: Turno = {
  paciente_id: caso.id,
  turno_id: id(76, 1),
  profissional_usuario_id: usuario,
  situacao: 'aberto',
  aberto_em: inicio,
  encerrado_em: null,
  versao: 1,
  parametros: {
    duracao_padrao_minutos: 180,
    tolerancia_atraso_minutos: 10,
    tratamento_nao_encerrado: 'sinalizar_pendencia',
  },
};
const turnoEncerrado: Turno = {
  ...turnoAberto,
  situacao: 'encerrado',
  encerrado_em: fim,
  versao: 2,
};
const propriedade = (turno: Turno): NonNullable<PassagemTurno['propria']> => ({
  turno_aberto_em: turno.aberto_em,
  turno_encerrado_em: turno.encerrado_em,
  turno_id: turno.turno_id,
  registro_id: id(76, 2),
  diario_registro_id: id(76, 3),
  autor_usuario_id: usuario,
  publicado_em: fim,
  versao_passagem: 1,
  conteudo: { area: 'Acompanhamento', data: '2026-12-01', atividade: textoPassagem },
});

let servidor: ViteDevServer | PreviewServer;
let origem: string;
const capturas = process.env.CAPTURAS_MEU_TURNO;

test.use({
  viewport: { width: 390, height: 844 },
  locale: 'pt-BR',
  timezoneId: 'America/Sao_Paulo',
  serviceWorkers: 'block',
  reducedMotion: 'reduce',
});

test.beforeAll(async () => {
  const config = { root: resolve('web'), configFile: resolve('web/vite.config.ts') };
  const endereco = { host: '127.0.0.1', port: 0 };
  const dist = process.env.DIST_MEU_TURNO;
  if (dist) servidor = await preview({ ...config, build: { outDir: dist }, preview: endereco });
  else {
    servidor = await createServer({ ...config, server: endereco });
    await servidor.listen();
  }
  const local = servidor.httpServer?.address();
  if (!local || typeof local === 'string') throw new Error('Vite sem porta local.');
  origem = `http://127.0.0.1:${local.port}`;
});

test.afterAll(async () => {
  if ('close' in servidor) await servidor.close();
  else await new Promise<void>((ok) => servidor.httpServer?.close(() => ok()));
});

type Opcoes = {
  perfil?: 'administrador' | 'profissional';
  turno?: Turno;
  sintesePublicada?: boolean;
  semPassagemAnterior?: boolean;
  perderResposta?: 'abrir' | 'encerrar';
  falharAtual?: () => Promise<void>;
  falharPassagem?: () => Promise<void>;
  esperarPassagem?: (numero: number) => Promise<void> | undefined;
  esperarAbertura?: () => Promise<void>;
};
type Reserva = {
  epoca: number;
  reserva_id: string;
  paciente_id: string;
  turno_id: string;
  versao_esperada: number;
};
type Pedido = { metodo: string; caminho: string; entrada: unknown; chave: string | null };

async function preparar(page: Page, opcoes: Opcoes = {}) {
  const perfil = opcoes.perfil ?? 'profissional';
  await page.addInitScript((sessao) => {
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', sessao);
  }, sessaoAdministrador.session_id);
  const pedidos: Pedido[] = [];
  let vinculoRevogado = false;
  let turno = opcoes.turno;
  let propria = turno && opcoes.sintesePublicada ? propriedade(turno) : null;
  let reserva: Reserva | null = null;
  let recibo: (Omit<Reserva, 'epoca'> & { recibo_id: string; resultado: 'confirmada' }) | null =
    null;
  let ciencia = false;
  let falharAtual = opcoes.falharAtual;
  let falharPassagem = opcoes.falharPassagem;
  let consultasPassagem = 0;
  await page.route('**/*', async (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== origem) return rota.abort();
    const caminho = url.pathname;
    if (!caminho.startsWith('/api/')) return rota.continue();
    const metodo = rota.request().method();
    const entrada = metodo === 'GET' ? null : rota.request().postDataJSON();
    const chave = rota.request().headers()['x-chave-idempotencia'] ?? null;
    pedidos.push({ metodo, caminho, entrada, chave });
    const dados = (valor: unknown) => rota.fulfill({ json: envelope(valor) });
    const falha = (codigo: 'servico_indisponivel' | 'sem_permissao') =>
      rota.fulfill({
        status: statusErroHttp[codigo],
        json: criarErroPublicoSemCampos(codigo, id(76, 9)),
      });
    switch (caminho) {
      case '/api/sessao':
        return dados({
          ...sessaoAdministrador,
          usuario: {
            ...sessaoAdministrador.usuario,
            perfil,
            funcao: perfil === 'profissional' ? 'case_manager' : perfil,
          },
          capacidades: [],
        });
      case `${base}/vinculo`:
        return vinculoRevogado ? falha('sem_permissao') : dados({ paciente_id: caso.id });
      case base:
        return dados({ ...caso, data_nascimento: null, contatos: [] });
      case barreira:
        return dados({
          epoca: 7,
          reserva: reserva ? { id: reserva.reserva_id, estado: 'confirmada' } : null,
          resultado_pendente: recibo,
        });
      case `${barreira}/reservar`:
        reserva = entrada;
        return dados({ estado: 'aberta' });
      case `${barreira}/encerrar`: {
        if (!reserva) throw new Error('Reconciliação sem reserva na prova.');
        const { epoca: _epoca, ...contexto } = reserva;
        recibo = { ...contexto, recibo_id: id(76, 4), resultado: 'confirmada' };
        reserva = null;
        return dados({ estado: 'confirmada' });
      }
      case `${barreira}/reconhecer`:
        recibo = null;
        return dados({ estado: 'reconhecido' });
      case `${turnos}/atual`:
        if (falharAtual) {
          const espera = falharAtual;
          falharAtual = undefined;
          await espera();
          return falha('servico_indisponivel');
        }
        return dados(turno?.situacao === 'aberto' ? turno : null);
      case `${turnos}/ultimo`:
        return dados(turno ?? null);
      case `${turnos}/abrir`:
        turno = { ...turnoAberto, turno_id: entrada.turno_id };
        await opcoes.esperarAbertura?.();
        return opcoes.perderResposta === 'abrir' ? rota.abort() : dados(turno);
      case `${turnos}/encerrar`:
        turno = { ...turnoEncerrado, turno_id: entrada.turno_id };
        return opcoes.perderResposta === 'encerrar' ? rota.abort() : dados(turno);
      case `${turnos}/${turno?.turno_id}`:
        return dados(turno);
      case `${turnos}/${turno?.turno_id}/passagem`: {
        if (!turno) throw new Error('Passagem sem turno na prova.');
        if (metodo === 'POST') {
          const publicacao = entrada as PublicarPassagem;
          propria = { ...propriedade(turno), conteudo: publicacao.conteudo };
          return dados(propria);
        }
        if (falharPassagem) {
          const espera = falharPassagem;
          falharPassagem = undefined;
          await espera();
          return falha('servico_indisponivel');
        }
        const passagem = {
          propria,
          area_passagem: 'Acompanhamento',
          recebimento: null,
          identidades: [{ usuario_id: usuario, rotulo: 'Profissional fictício' }],
          anterior: opcoes.semPassagemAnterior
            ? null
            : {
                referencia: propriedade({ ...turnoEncerrado, turno_id: id(76, 5) }),
                turno_destinatario_id: turno.turno_id,
                ciencia: ciencia ? { usuario_id: usuario, registrada_em: fim } : null,
              },
        } satisfies PassagemTurno;
        await opcoes.esperarPassagem?.(++consultasPassagem);
        return dados(passagem);
      }
      case `${turnos}/${turno?.turno_id}/passagem/ciencia`:
        ciencia = true;
        return dados({ usuario_id: usuario, registrada_em: fim });
      case `${execucao}/reconciliar`:
        return dados({ epoca: 7, resultado_pendente: null });
      case `${execucao}/catalogo`:
        return dados([]);
      case `${execucao}/consentimento`:
        return dados(null);
    }
    const resposta = responder(url.href);
    return resposta
      ? rota.fulfill({ json: resposta })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  return {
    pedidos,
    confirmarCienciaFora() {
      ciencia = true;
    },
    encerrarFora() {
      turno = turnoEncerrado;
      propria = propriedade(turnoEncerrado);
    },
    revogar() {
      vinculoRevogado = true;
    },
  };
}

const painel = (page: Page) => page.locator('[data-turno-proprio]');
const turnosConsultados = (pedidos: Pedido[]) =>
  pedidos.filter(({ caminho }) => caminho.startsWith(turnos) || caminho.startsWith(barreira));

async function abrirPelaCarteira(page: Page) {
  await page.goto(`${origem}/#carteira`);
  await page.locator(`[data-paciente-id="${caso.id}"]`).click();
  const ficha = page.locator('#ficha-view');
  await expect(ficha.locator('#ficha-title')).toHaveText(caso.nome);
  await ficha
    .getByRole('tablist', { name: 'Seções da ficha' })
    .getByRole('tab', { name: 'Meu turno', exact: true })
    .press('Enter');
  await expect(page).toHaveURL(new RegExp(`${rotaTurno}$`));
}

async function alternarVisibilidade(page: Page, oculto: boolean) {
  await page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
    document.dispatchEvent(new Event('visibilitychange'));
  }, oculto);
}

test('carteira, turno confirmado, passagem anterior, ciência e rascunho', async ({ page }) => {
  const { pedidos } = await preparar(page, { turno: turnoAberto });
  await abrirPelaCarteira(page);
  const tela = painel(page);
  const horarios = tela.getByText('09:00', { exact: true });
  await expect(horarios).toBeVisible();
  await expect(tela.getByText('Em aberto', { exact: true })).toBeVisible();
  await expect(tela.getByText('Duração confirmada', { exact: true })).toHaveCount(0);
  await expect(
    tela.getByText('Passagem anterior pendente de ciência', { exact: true }),
  ).toBeVisible();
  expect(turnosConsultados(pedidos).map(({ caminho }) => caminho)).toEqual([
    barreira,
    `${turnos}/atual`,
    `${turnos}/${turnoAberto.turno_id}/passagem`,
  ]);
  expect(pedidos.filter(({ caminho }) => caminho.startsWith(execucao))).toEqual([]);
  const registrar = tela.getByRole('button', { name: 'Registrar atividade', exact: true });
  await expect(registrar).toBeInViewport({ ratio: 1 });
  await registrar.focus();
  await expect(registrar).toBeFocused();
  await registrar.press('Enter');
  await expect(tela.getByRole('region', { name: 'Execução do cuidado' })).toBeFocused();
  await expect(
    tela.getByRole('button', { name: 'Registrar ocorrência', exact: true }),
  ).toBeEnabled();
  const prepararPassagem = tela.getByRole('button', {
    name: 'Passagem e encerramento',
    exact: true,
  });
  await prepararPassagem.press('Enter');
  await expect(tela.getByRole('region', { name: 'Passagem de cuidado' })).toBeFocused();
  const registrarCiencia = tela.getByRole('button', { name: 'Registrar minha ciência' });
  await expect(registrarCiencia).toBeEnabled();
  expect(pedidos.some(({ caminho }) => caminho.endsWith('/ciencia'))).toBe(false);
  await registrarCiencia.click();
  await expect(tela.getByText(/Ciência registrada por Profissional fictício/)).toBeVisible();
  const atividade = tela.getByRole('textbox', { name: /Atividade \(obrigatória/ });
  await atividade.fill(textoPassagem);
  await tela.getByRole('button', { name: 'Atualizar turno' }).click();
  await expect(tela.getByText('Em aberto', { exact: true })).toBeVisible();
  await expect(atividade).toHaveValue(textoPassagem);
  await page.getByRole('button', { name: 'Voltar aos casos' }).click();
  const aviso = page.getByRole('dialog');
  await expect(aviso).toBeVisible();
  await aviso.getByRole('button', { name: /continuar|ficar/i }).click();
  await expect(page).toHaveURL(new RegExp(`${rotaTurno}$`));
  await expect(atividade).toHaveValue(textoPassagem);
  expect(
    pedidos.filter(({ metodo, caminho }) => metodo === 'POST' && caminho.endsWith('/passagem')),
  ).toEqual([]);
  await alternarVisibilidade(page, true);
  await expect(atividade).toBeHidden();
  await alternarVisibilidade(page, false);
  await expect(atividade).toBeVisible();
  await expect(atividade).toHaveValue(textoPassagem);
  const data = tela.getByRole('textbox', { name: /Data do atendimento/ });
  await data.fill('01/12/2026');
  await tela.getByRole('button', { name: 'Publicar resumo para o próximo turno' }).click();
  await expect(tela.getByRole('button', { name: 'Encerrar meu turno' })).toBeDisabled();
  expect(
    pedidos.filter(({ metodo, caminho }) => metodo === 'POST' && caminho.endsWith('/passagem')),
  ).toHaveLength(1);
});

test('a guarda de saída com síntese em edição respeita a CSP e preserva a decisão', async ({
  page,
}) => {
  const { pedidos } = await preparar(page, { turno: turnoAberto });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  await tela.getByRole('button', { name: 'Passagem e encerramento', exact: true }).press('Enter');
  const atividade = tela.getByRole('textbox', { name: /Atividade \(obrigatória/ });
  await atividade.fill(textoPassagem);
  if (process.env.DIST_MEU_TURNO) {
    await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
      'content',
      /style-src 'self';/,
    );
  }

  const violacoes = await page.evaluateHandle(() => {
    const registradas: string[] = [];
    document.addEventListener('securitypolicyviolation', (evento) => {
      registradas.push(`${evento.effectiveDirective} ${evento.blockedURI}`);
    });
    return registradas;
  });
  const corpo = page.locator('body');
  const rolagemAnterior = await corpo.evaluate((elemento) => getComputedStyle(elemento).overflow);
  const voltar = page.getByRole('button', { name: 'Voltar aos casos' });
  const aviso = page.getByRole('dialog', {
    name: 'Sair e descartar o que ainda não foi confirmado?',
  });
  const continuar = aviso.getByRole('button', { name: 'Continuar nesta seção' });
  const descartar = aviso.getByRole('button', { name: 'Sair e descartar' });

  await voltar.click();
  await expect(continuar).toBeFocused();
  await expect(corpo).toHaveCSS('overflow', 'hidden');
  await page.keyboard.press('Tab');
  await expect(descartar).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(continuar).toBeFocused();
  // A folha encosta no rodapé. O ponto acima dela atinge o fundo, com a página bloqueada.
  await aviso.locator('..').click({ position: { x: 12, y: 32 } });
  await expect(aviso).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(aviso).toBeHidden();
  await expect(voltar).toBeFocused();
  await expect(corpo).toHaveCSS('overflow', rolagemAnterior);
  await expect(page).toHaveURL(new RegExp(`${rotaTurno}$`));
  await expect(atividade).toHaveValue(textoPassagem);

  await voltar.press('Enter');
  await descartar.click();
  await expect(page).toHaveURL(/#carteira$/);
  await expect(corpo).toHaveCSS('overflow', rolagemAnterior);
  expect(
    pedidos.filter(({ metodo, caminho }) => metodo === 'POST' && caminho !== caminhoTelaLista),
  ).toEqual([]);
  expect(await violacoes.jsonValue()).toEqual([]);
});

test('revisão FR-057 consulta e apresenta a passagem sem bloquear o registro permitido', async ({
  page,
}) => {
  let liberar = () => {};
  const espera = new Promise<void>((resolver) => {
    liberar = resolver;
  });
  const { pedidos } = await preparar(page, { turno: turnoAberto, falharPassagem: () => espera });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  const registrar = tela.getByRole('button', { name: 'Registrar atividade' });
  try {
    await expect(tela.getByText('Consultando a passagem anterior…', { exact: true })).toBeVisible();
    await expect(registrar).toBeEnabled();
    expect(
      pedidos.filter(({ metodo, caminho }) => metodo === 'GET' && caminho.endsWith('/passagem')),
    ).toHaveLength(1);
    expect(pedidos.filter(({ metodo }) => metodo === 'POST')).toEqual([]);
    await registrar.click();
    await expect(
      tela.getByRole('button', { name: 'Registrar ocorrência', exact: true }),
    ).toBeEnabled();
  } finally {
    liberar();
  }
  await expect(tela.getByText('Passagem anterior indisponível', { exact: true })).toBeVisible();
  await expect(registrar).toBeEnabled();
  await tela.getByRole('button', { name: 'Atualizar turno' }).click();
  await expect(
    tela.getByText('Passagem anterior pendente de ciência', { exact: true }),
  ).toBeVisible();
  await expect(
    tela.getByText(/^Profissional fictício · Turno iniciado em 01\/12\/2026/),
  ).toBeVisible();
  await expect(
    tela.locator('#meu-turno-passagem').getByText(`Atividade: ${textoPassagem}`, { exact: true }),
  ).toBeVisible();
  await expect(tela.getByRole('button', { name: 'Registrar minha ciência' })).toBeEnabled();
  expect(
    pedidos.filter(({ metodo, caminho }) => metodo === 'POST' && caminho.endsWith('/ciencia')),
  ).toEqual([]);
});

test('revisão Atualizar turno reflete a ciência confirmada fora da tela', async ({ page }) => {
  const { pedidos, confirmarCienciaFora } = await preparar(page, { turno: turnoAberto });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  await tela.getByRole('button', { name: 'Passagem e encerramento', exact: true }).click();
  const registrar = tela.getByRole('button', { name: 'Registrar minha ciência' });
  await expect(registrar).toBeEnabled();
  confirmarCienciaFora();
  await tela.getByRole('button', { name: 'Atualizar turno' }).click();
  await expect(
    tela.locator('#meu-turno-passagem').getByText(/Ciência registrada por Profissional fictício/),
  ).toBeVisible();
  await expect(registrar).toHaveCount(0);
  expect(
    pedidos.filter(({ metodo, caminho }) => metodo === 'POST' && caminho.endsWith('/ciencia')),
  ).toEqual([]);
});

test('P3 Atualizar turno confirma a ciência com uma leitura fresca após a passagem retida', async ({
  page,
}) => {
  let primeiraIniciada!: () => void;
  let liberarPrimeira!: () => void;
  let segundaIniciada!: () => void;
  let liberarSegunda!: () => void;
  const primeira = new Promise<void>((resolver) => {
    primeiraIniciada = resolver;
  });
  const liberar = new Promise<void>((resolver) => {
    liberarPrimeira = resolver;
  });
  const segunda = new Promise<void>((resolver) => {
    segundaIniciada = resolver;
  });
  const liberarFresca = new Promise<void>((resolver) => {
    liberarSegunda = resolver;
  });
  const { pedidos, confirmarCienciaFora } = await preparar(page, {
    turno: turnoAberto,
    esperarPassagem(numero) {
      if (numero === 1) {
        primeiraIniciada();
        return liberar;
      }
      if (numero === 2) {
        segundaIniciada();
        return liberarFresca;
      }
    },
  });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  const focado = page.getByRole('button', { name: 'Voltar aos casos' });
  const consultas = () =>
    pedidos.filter(({ metodo, caminho }) => metodo === 'GET' && caminho.endsWith('/passagem'));
  const pendencia = tela.getByText('Passagem anterior pendente de ciência', { exact: true });
  try {
    await primeira;
    await tela.getByRole('button', { name: 'Passagem e encerramento', exact: true }).click();
    confirmarCienciaFora();
    const atualizar = tela.getByRole('button', { name: 'Atualizar turno' });
    await atualizar.click();
    await expect(atualizar).toBeEnabled();
    expect(consultas()).toHaveLength(1);
    await focado.focus();
    liberarPrimeira();
    // A primeira projeção foi fotografada antes da confirmação. Enquanto a segunda
    // estiver retida, a interface não deve voltar a oferecer a ciência antiga.
    await expect.poll(() => consultas().length).toBe(2);
    await segunda;
    await expect(pendencia).toHaveCount(0);
    await expect(tela.getByRole('button', { name: 'Registrar minha ciência' })).toHaveCount(0);
    liberarSegunda();
    await expect(tela.getByText(/Ciência registrada por Profissional fictício/)).toBeVisible();
    await expect(focado).toBeFocused();
    expect(consultas()).toHaveLength(2);
    expect(pedidos.filter(({ metodo }) => metodo === 'POST')).toEqual([]);
  } finally {
    liberarPrimeira();
    liberarSegunda();
  }
});

test('P3 sair de Meu turno cancela a passagem e sua atualização pendente', async ({ page }) => {
  let iniciar!: () => void;
  let liberar!: () => void;
  const iniciou = new Promise<void>((resolver) => {
    iniciar = resolver;
  });
  const retida = new Promise<void>((resolver) => {
    liberar = resolver;
  });
  const { pedidos } = await preparar(page, {
    turno: turnoAberto,
    esperarPassagem() {
      iniciar();
      return retida;
    },
  });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  const atualizar = tela.getByRole('button', { name: 'Atualizar turno' });
  const caminhoPassagem = `${turnos}/${turnoAberto.turno_id}/passagem`;
  try {
    await iniciou;
    await atualizar.click();
    await expect(atualizar).toBeEnabled();
    const cancelou = page.waitForEvent(
      'requestfailed',
      (req) => new URL(req.url()).pathname === caminhoPassagem,
    );
    await page.getByRole('button', { name: 'Voltar aos casos' }).click();
    await cancelou;
    liberar();
    await expect(page).toHaveURL(/#carteira$/);
    await expect(tela).toHaveCount(0);
    expect(pedidos.filter(({ caminho }) => caminho === caminhoPassagem)).toHaveLength(1);
    expect(
      pedidos.filter(({ metodo, caminho }) => metodo === 'POST' && caminho !== caminhoTelaLista),
    ).toEqual([]);
  } finally {
    liberar();
  }
});

test('revisão encerramento externo preserva o rascunho e permite resolver antes de abrir outro turno', async ({
  page,
}) => {
  const { pedidos, encerrarFora } = await preparar(page, { turno: turnoAberto });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  await tela.getByRole('button', { name: 'Passagem e encerramento', exact: true }).click();
  const rascunho = 'Rascunho fictício local que não foi enviado.';
  await tela.getByRole('textbox', { name: /Atividade \(obrigatória/ }).fill(rascunho);
  encerrarFora();
  await tela.getByRole('button', { name: 'Atualizar turno' }).click();
  await expect(tela.getByText('Encerrado', { exact: true })).toBeVisible();
  await expect(
    tela.getByText('Há um rascunho da passagem do turno encerrado.', { exact: true }),
  ).toBeVisible();
  await expect(tela.getByRole('button', { name: 'Abrir meu turno' })).toBeDisabled();
  await expect(tela.getByRole('checkbox', { name: /Confirmo que desejo abrir/ })).toBeDisabled();
  await tela.getByRole('button', { name: 'Resolver rascunho da passagem' }).click();
  await expect(tela.getByText(rascunho, { exact: true })).toBeVisible();
  await tela.getByRole('button', { name: 'Descartar rascunho da síntese' }).click();
  const dialogo = page.getByRole('dialog');
  await dialogo.getByRole('button', { name: 'Descartar', exact: true }).click();
  await tela.getByRole('checkbox', { name: /Confirmo que desejo abrir/ }).check();
  await tela.getByRole('button', { name: 'Abrir meu turno' }).click();
  await expect(tela.getByText('Aberto', { exact: true })).toBeVisible();
  expect(
    pedidos.filter(({ metodo, caminho }) => metodo === 'POST' && caminho.endsWith('/passagem')),
  ).toEqual([]);
  expect(pedidos.filter(({ caminho }) => caminho === `${turnos}/abrir`)).toHaveLength(1);
});

test('revisão abertura cabe acima da barra fixa sem diminuir o alvo de toque', async ({ page }) => {
  await preparar(page, { turno: turnoEncerrado, sintesePublicada: true });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  const abrir = tela.getByRole('button', { name: 'Abrir meu turno' });
  await expect(abrir).toBeVisible();
  const medidas = [];
  for (const largura of [390, 320]) {
    await page.setViewportSize({ width: largura, height: 844 });
    const medida = await tela.evaluate((no) => {
      const medicao = (alvo: Element | null) => {
        if (!alvo) throw new Error('Região ausente na prova de abertura.');
        const { top, bottom, width, height } = alvo.getBoundingClientRect();
        return { top, bottom, width, height };
      };
      return {
        largura: innerWidth,
        documento: document.documentElement.scrollWidth,
        confirmacao: medicao(no.querySelector('label[for="turno-proprio-confirmar"]')),
        botao: medicao(no.querySelector('.meu-turno-abertura button')),
        barra: medicao(document.querySelector('.casca-barra-movel')),
      };
    });
    medidas.push(medida);
    if (capturas)
      await page.screenshot({ path: resolve(capturas, `revisao-abertura-${largura}.png`) });
  }
  if (capturas)
    await writeFile(resolve(capturas, 'revisao-abertura.json'), JSON.stringify(medidas, null, 2));
  for (const { largura, documento, confirmacao, botao, barra } of medidas) {
    expect.soft(documento, `${largura} px`).toBe(largura);
    expect.soft(confirmacao.bottom, `confirmação em ${largura} px`).toBeLessThanOrEqual(barra.top);
    expect.soft(botao.bottom, `ação em ${largura} px`).toBeLessThanOrEqual(barra.top);
    expect.soft(confirmacao.height).toBeGreaterThanOrEqual(44);
    expect.soft(botao.height).toBeGreaterThanOrEqual(44);
  }
});

test('padrões preserva a ocorrência local e impede envio ao turno encerrado fora da tela', async ({
  page,
}) => {
  const { pedidos, encerrarFora } = await preparar(page, {
    turno: turnoAberto,
    semPassagemAnterior: true,
  });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  await tela.getByRole('button', { name: 'Registrar atividade' }).click();
  await tela.getByRole('button', { name: 'Registrar ocorrência' }).click();
  const formulario = tela.locator('form[data-editor-turno]');
  const descricao = formulario.getByRole('textbox', { name: 'Descrição da ocorrência' });
  const texto = 'Ocorrência fictícia mantida em edição.';
  await descricao.fill(texto);
  await formulario.getByLabel('Data e horário da ocorrência').fill('2026-12-01T09:30');
  await formulario
    .getByRole('textbox', { name: 'Providência tomada' })
    .fill('Providência fictícia.');
  const registrar = formulario.getByRole('button', { name: 'Registrar', exact: true });
  await expect(registrar).toBeEnabled();
  encerrarFora();
  await tela.getByRole('button', { name: 'Atualizar turno' }).click();
  await expect(tela.getByText('Encerrado', { exact: true })).toBeVisible();
  const pedidoProibido = page
    .waitForRequest((req) => req.method() === 'POST' && new URL(req.url()).pathname === execucao, {
      timeout: 800,
    })
    .then(
      (req) => req.postDataJSON(),
      (erro) => {
        if (erro.name !== 'TimeoutError') throw erro;
        return null;
      },
    );
  await formulario.dispatchEvent('submit', { cancelable: true });
  expect(await pedidoProibido).toBeNull();
  await expect(registrar).toBeDisabled();
  await expect(descricao).toHaveValue(texto);
  await expect(
    tela.getByText('O turno deste registro foi encerrado.', { exact: true }),
  ).toBeVisible();
  await expect(tela.getByRole('checkbox', { name: /Confirmo que desejo abrir/ })).toBeDisabled();
  await tela.getByRole('button', { name: 'Descartar rascunho não enviado' }).click();
  const dialogo = page.getByRole('dialog');
  await dialogo.getByRole('button', { name: 'Continuar editando' }).click();
  await expect(descricao).toHaveValue(texto);
  await tela.getByRole('button', { name: 'Descartar rascunho não enviado' }).click();
  await dialogo.getByRole('button', { name: 'Descartar', exact: true }).click();
  await expect(formulario).toHaveCount(0);
  await expect(tela.getByRole('checkbox', { name: /Confirmo que desejo abrir/ })).toBeEnabled();
  expect(
    pedidos.filter(({ metodo, caminho }) => metodo === 'POST' && caminho === execucao),
  ).toEqual([]);
});

test('padrões abertura confirmada preserva o foco movido para fora de Meu turno', async ({
  page,
}) => {
  let liberar = () => {};
  const espera = new Promise<void>((resolver) => {
    liberar = resolver;
  });
  const { pedidos } = await preparar(page, { esperarAbertura: () => espera });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  const fora = page.getByRole('button', { name: 'Voltar aos casos' });
  const aberturaEmVoo = page.waitForRequest(
    (req) => req.method() === 'POST' && new URL(req.url()).pathname === `${turnos}/abrir`,
  );
  try {
    await tela.getByRole('checkbox', { name: /Confirmo que desejo abrir/ }).press('Space');
    await tela.getByRole('button', { name: 'Abrir meu turno' }).press('Enter');
    await aberturaEmVoo;
    await fora.focus();
    await expect(fora).toBeFocused();
  } finally {
    liberar();
  }
  await expect(tela.getByText('Aberto', { exact: true })).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((resolver) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolver())),
      ),
  );
  await expect(fora).toBeFocused();
  expect(pedidos.filter(({ caminho }) => caminho === `${turnos}/abrir`)).toHaveLength(1);
});

test('503 mantém estrutura neutra, Atualizar confirma ausência sem antecipar escrita', async ({
  page,
}) => {
  let liberar!: () => void;
  const espera = new Promise<void>((resolve) => {
    liberar = resolve;
  });
  const { pedidos } = await preparar(page, { falharAtual: () => espera });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  try {
    await expect(tela.locator('[data-forma=vazio]')).toBeVisible();
    await expect(tela.getByRole('button', { name: 'Abrir meu turno' })).toHaveCount(0);
    await expect(tela.locator('time')).toHaveCount(0);
  } finally {
    liberar();
  }
  await expect(tela.getByRole('alert')).toContainText('Turno indisponível');
  await expect(tela.getByText('Sem turno aberto', { exact: true })).toHaveCount(0);
  await tela.getByRole('button', { name: 'Atualizar turno' }).press('Enter');
  await expect(tela.getByText('Sem turno aberto', { exact: true })).toBeVisible();
  await expect(tela.getByRole('button', { name: 'Abrir meu turno' })).toBeDisabled();
  expect(turnosConsultados(pedidos).map(({ caminho }) => caminho)).toEqual([
    barreira,
    `${turnos}/atual`,
    barreira,
    `${turnos}/atual`,
    `${turnos}/ultimo`,
  ]);
  expect(pedidos.filter(({ metodo }) => metodo === 'POST')).toEqual([]);
});

for (const comando of ['abrir', 'encerrar'] as const) {
  test(`resposta perdida ao ${comando} mantém a intenção e exige recuperação explícita`, async ({
    page,
  }) => {
    const { pedidos } = await preparar(
      page,
      comando === 'abrir'
        ? { perderResposta: comando }
        : {
            perderResposta: comando,
            turno: turnoAberto,
            sintesePublicada: true,
          },
    );
    await page.goto(`${origem}/${rotaTurno}`);
    const tela = painel(page);
    if (comando === 'abrir') {
      await tela.getByRole('checkbox', { name: /Confirmo que desejo abrir/ }).press('Space');
      await tela.getByRole('button', { name: 'Abrir meu turno' }).press('Enter');
    } else {
      await tela.getByRole('button', { name: 'Passagem e encerramento', exact: true }).click();
      await tela.getByRole('checkbox', { name: /Confirmo o encerramento/ }).press('Space');
      await tela.getByRole('button', { name: 'Encerrar meu turno' }).press('Enter');
    }
    const recuperar = tela.getByRole('button', { name: 'Recuperar operação pendente' });
    await expect(recuperar).toBeFocused();
    await expect(tela.getByText('Confirmação pendente', { exact: true })).toBeVisible();
    await expect(tela.locator('time:visible')).toHaveCount(0);
    const op = `${turnos}/${comando}`;
    const fechamentoDaBarreira = `${barreira}/encerrar`;
    await tela.getByRole('button', { name: 'Atualizar turno' }).click();
    await expect(recuperar).toBeEnabled();
    await alternarVisibilidade(page, true);
    await expect(recuperar).toBeHidden();
    await alternarVisibilidade(page, false);
    await expect(recuperar).toBeEnabled();
    expect(pedidos.filter(({ caminho }) => caminho === fechamentoDaBarreira)).toHaveLength(0);
    const enviado = pedidos.filter(({ caminho }) => caminho === op);
    expect(enviado).toHaveLength(1);
    expect(enviado[0].chave).toMatch(/^[0-9a-f-]{36}$/i);
    const reserva = pedidos.find(({ caminho }) => caminho === `${barreira}/reservar`)
      ?.entrada as Reserva;
    expect(enviado[0].entrada).toMatchObject({
      turno_id: reserva.turno_id,
      reserva_id: reserva.reserva_id,
      geracao_reserva: reserva.epoca,
      ...(comando === 'encerrar' ? { sintese_registro_id: id(76, 2), versao_esperada: 1 } : {}),
    });
    await recuperar.press('Enter');
    await expect(tela.getByText('Resultado recuperado e consulta atualizada.')).toBeVisible();
    await expect(
      tela.getByText(comando === 'abrir' ? 'Aberto' : 'Encerrado', { exact: true }),
    ).toBeVisible();
    if (comando === 'encerrar')
      await expect(tela.getByText('2 h 30 min', { exact: true })).toBeVisible();
    expect(pedidos.filter(({ caminho }) => caminho === op)).toEqual(enviado);
    expect(pedidos.find(({ caminho }) => caminho === fechamentoDaBarreira)?.entrada).toMatchObject({
      reserva_id: reserva.reserva_id,
      epoca: reserva.epoca,
    });
    const consulta = pedidos.findIndex(
      ({ caminho }) => caminho === `${turnos}/${reserva.turno_id}`,
    );
    expect(consulta).toBeGreaterThan(-1);
    expect(
      pedidos.findIndex(({ caminho }) => caminho === `${barreira}/reconhecer`),
    ).toBeGreaterThan(consulta);
  });
}

test('revalidar perda de vínculo retira o turno antes de mostrar a Carteira', async ({ page }) => {
  const { pedidos, revogar } = await preparar(page, { turno: turnoAberto });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  await expect(tela.getByText('09:00', { exact: true })).toBeVisible();
  await expect(
    tela.getByText('Passagem anterior pendente de ciência', { exact: true }),
  ).toBeVisible();
  await alternarVisibilidade(page, true);
  await expect(tela.getByText('09:00', { exact: true })).toBeHidden();
  revogar();
  await alternarVisibilidade(page, false);
  await expect(page).toHaveURL(/#carteira$/);
  await expect(tela).toHaveCount(0);
  expect(turnosConsultados(pedidos).map(({ caminho }) => caminho)).toEqual([
    barreira,
    `${turnos}/atual`,
    `${turnos}/${turnoAberto.turno_id}/passagem`,
  ]);
});

test('Administrador não abre turno próprio pelo link direto', async ({ page }) => {
  const { pedidos } = await preparar(page, { perfil: 'administrador' });
  await page.goto(`${origem}/${rotaTurno}`);
  await expect(page.locator('#ficha-title')).toHaveText(caso.nome);
  await expect(page).not.toHaveURL(new RegExp(`${rotaTurno}$`));
  await expect(painel(page)).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Meu turno' })).toHaveCount(0);
  expect(turnosConsultados(pedidos)).toEqual([]);
});

test('horários e ações cabem a 320, 390, 820 e 1440 px', async ({ page }) => {
  await preparar(page, { turno: turnoEncerrado, sintesePublicada: true });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  await expect(tela.getByText('2 h 30 min', { exact: true })).toBeVisible();
  const larguras = [];
  for (const largura of [320, 390, 820, 1440]) {
    await page.setViewportSize({ width: largura, height: largura < 1000 ? 844 : 900 });
    const medidas = await tela.evaluate((no) => {
      const limites = (seletor: string) => {
        const alvo = no.querySelector(seletor)?.getBoundingClientRect();
        return alvo ? [alvo.x, alvo.y, alvo.width, alvo.height].map(Math.round) : null;
      };
      const barra = document.querySelector('.casca-barra-movel');
      return {
        documento: document.documentElement.scrollWidth,
        viewport: document.documentElement.clientWidth,
        turno: no.scrollWidth,
        painel: no.clientWidth,
        resumo: limites('.meu-turno-resumo'),
        horarios: limites('.meu-turno-horas'),
        acao: limites('.meu-turno-abertura button'),
        barraMovel: barra?.getBoundingClientRect().top ?? null,
      };
    });
    expect(medidas.documento).toBe(medidas.viewport);
    expect(medidas.turno).toBe(medidas.painel);
    larguras.push(medidas);
    if (capturas)
      await page.screenshot({ path: resolve(capturas, `turno-encerrado-${largura}.png`) });
  }
  if (capturas)
    await writeFile(resolve(capturas, 'medidas.json'), JSON.stringify(larguras, null, 2));
  const axe = await conferirAxe(page, 'Meu turno com horários confirmados');
  expect(axe.toleradas).toEqual([]);
});

test('composição de turno em andamento com editor textual', async ({ page }) => {
  await preparar(page, { turno: turnoAberto, semPassagemAnterior: true });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  const passagem = tela.getByRole('button', { name: 'Passagem e encerramento', exact: true });
  await expect(passagem).toBeEnabled();
  for (const largura of [390, 1440]) {
    await page.setViewportSize({ width: largura, height: largura === 390 ? 844 : 900 });
    if (capturas) await page.screenshot({ path: resolve(capturas, `turno-aberto-${largura}.png`) });
  }
  await passagem.click();
  await tela.getByRole('textbox', { name: /Data do atendimento/ }).fill('01/12/2026');
  await tela.getByRole('textbox', { name: /Atividade \(obrigatória/ }).fill(textoPassagem);
  await expect(
    tela.getByRole('button', { name: 'Publicar resumo para o próximo turno' }),
  ).toBeEnabled();
  if (capturas) {
    for (const largura of [390, 1440]) {
      await page.setViewportSize({ width: largura, height: largura === 390 ? 844 : 900 });
      await tela.getByRole('heading', { name: 'Minha síntese de passagem' }).evaluate((no) => {
        no.scrollIntoView();
        window.scrollBy(0, -84);
      });
      await page.screenshot({ path: resolve(capturas, `turno-passagem-${largura}.png`) });
    }
  }
});

test('registro de turno confirma o opt-in e recupera o salvamento incerto', async ({ page }) => {
  await preparar(page, { turno: turnoAberto, semPassagemAnterior: true });
  const caminho = `${turnos}/${turnoAberto.turno_id}/registro`;
  const comandos: unknown[] = [];
  let salvo: Record<string, unknown> | null = null;
  await page.route(`**${caminho}`, async (rota) => {
    if (rota.request().method() === 'GET') return rota.fulfill({ json: envelope(salvo) });
    expect(rota.request().method()).toBe('PUT');
    const { comando_id, versao_esperada, ...campos } = rota.request().postDataJSON();
    comandos.push({ comando_id, versao_esperada, ...campos });
    salvo = { ...campos, versao: versao_esperada + 1 };
    if (comandos.length === 1)
      return rota.fulfill({
        status: 503,
        json: criarErroPublicoSemCampos('servico_indisponivel', id(76, 9)),
      });
    return rota.fulfill({ json: envelope(salvo) });
  });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  const abrirRegistro = tela.getByRole('button', { name: 'Registrar turno', exact: true });
  await abrirRegistro.focus();
  await abrirRegistro.press('Enter');
  const editor = tela.getByRole('region', { name: 'Registro de turno' });
  const opcao = editor.getByRole('checkbox', { name: 'Compartilhar com a família' });
  await expect(opcao).toBeEnabled();
  await expect(opcao).not.toBeChecked();
  const atividade = editor.getByLabel('Tipo de atividade');
  await expect(atividade.locator('option')).toHaveText([
    'Selecione uma atividade',
    'Reunião com o cliente',
    'Atendimento',
    'Acompanhamento domiciliar',
    'Atendimento individual',
    'Análise de documentos e minuta',
    'Reunião interna',
  ]);
  await atividade.selectOption('acompanhamento_domiciliar');
  const descricao = 'Visita fictícia de acompanhamento. Conversamos sobre a rotina de hoje.';
  await editor.getByLabel('Descrição').fill(descricao);
  if (capturas) {
    const medidas = [];
    for (const largura of [390, 1440]) {
      await page.setViewportSize({ width: largura, height: largura === 390 ? 844 : 900 });
      const salvar = editor.getByRole('button', { name: 'Salvar registro' });
      await opcao.focus();
      await opcao.press('Tab');
      await expect(salvar).toBeFocused();
      await expect(salvar).toBeInViewport({ ratio: 1 });
      const contexto = editor.getByText(caso.nome_preferencia ?? caso.nome, { exact: true });
      await expect(contexto).toBeInViewport({ ratio: 1 });
      await expect(editor.getByText('Em aberto', { exact: false })).toBeInViewport({ ratio: 1 });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBe(largura);
      if (largura === 390) {
        const barra = await page.locator('.casca-barra-movel').boundingBox();
        const botao = await salvar.boundingBox();
        expect(barra && botao && botao.y + botao.height <= barra.y).toBeTruthy();
        if (!barra || !botao) throw new Error('Barra ou ação de registro ausente.');
        medidas.push({
          largura,
          inicioBotao: botao.y,
          fimBotao: botao.y + botao.height,
          inicioBarra: barra.y,
        });
      }
      await page.screenshot({ path: resolve(capturas, `registro-turno-viewport-${largura}.png`) });
      await page.screenshot({
        fullPage: true,
        path: resolve(capturas, `registro-turno-${largura}.png`),
      });
    }
    await writeFile(
      resolve(capturas, 'registro-turno-medidas.json'),
      JSON.stringify(medidas, null, 2),
    );
  }
  await opcao.focus();
  await opcao.press('Space');
  await expect(opcao).toBeChecked();
  await editor.getByRole('button', { name: 'Salvar registro' }).click();
  await expect(
    editor.getByText('O salvamento ficou sem confirmação.', { exact: false }),
  ).toBeVisible();
  await expect(opcao).toBeDisabled();
  await editor.getByRole('button', { name: 'Reenviar registro' }).click();
  await expect(editor.getByText('Registro salvo e compartilhado com a família.')).toBeVisible();
  expect(comandos).toHaveLength(2);
  expect(comandos[0]).toEqual(comandos[1]);
  expect(comandos[0]).toMatchObject({ descricao, compartilhar_com_familia: true });
  await page.reload();
  await painel(page).getByRole('button', { name: 'Registrar turno', exact: true }).click();
  await expect(painel(page).getByLabel('Descrição')).toHaveValue(descricao);
  await expect(
    painel(page).getByRole('checkbox', { name: 'Compartilhar com a família' }),
  ).toBeChecked();
});

test('registro revalida versão e audiência sem perder rascunho', async ({ page }) => {
  await preparar(page, { turno: turnoAberto, semPassagemAnterior: true });
  const caminho = `${turnos}/${turnoAberto.turno_id}/registro`;
  let salvo = {
    tipo_atividade: 'atendimento',
    descricao: 'Primeira descrição fictícia publicada.',
    compartilhar_com_familia: true,
    versao: 1,
  };
  let acesso = true;
  const escritas: unknown[] = [];
  await page.route(`**${caminho}`, async (rota) => {
    if (!acesso)
      return rota.fulfill({
        status: 403,
        json: criarErroPublicoSemCampos('sem_permissao', id(76, 9)),
      });
    if (rota.request().method() === 'PUT') {
      const { comando_id, versao_esperada, ...campos } = rota.request().postDataJSON();
      escritas.push({ comando_id, versao_esperada, ...campos });
      salvo = { ...campos, versao: versao_esperada + 1 };
    }
    return rota.fulfill({ json: envelope(salvo) });
  });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  await tela.getByRole('button', { name: 'Registrar turno', exact: true }).click();
  const editor = tela.getByRole('region', { name: 'Registro de turno' });
  const descricao = editor.getByLabel('Descrição');
  const chave = editor.getByRole('checkbox', { name: 'Compartilhar com a família' });
  await expect(chave).toBeChecked();
  const remota = 'Outra descrição fictícia publicada enquanto o formulário estava aberto.';
  salvo = { ...salvo, descricao: remota, versao: 2 };
  await tela.getByRole('button', { name: 'Atualizar turno' }).click();
  await expect(descricao).toHaveValue(remota);
  await expect(chave).toBeChecked();

  const local = 'Rascunho local fictício.';
  await descricao.fill(local);
  await expect(chave).not.toBeChecked();
  expect(salvo.descricao).toBe(remota);
  expect(escritas).toEqual([]);

  const privada = 'Descrição fictícia retirada da família por outra sessão.';
  salvo = { ...salvo, descricao: privada, compartilhar_com_familia: false, versao: 3 };
  await alternarVisibilidade(page, true);
  await alternarVisibilidade(page, false);
  await expect(editor.getByText(privada)).toBeVisible();
  await expect(editor.getByText('Versão salva · Privada')).toBeVisible();
  await expect(descricao).toHaveValue(local);
  await expect(editor.getByRole('button', { name: 'Salvar registro' })).toBeDisabled();
  await editor.getByRole('button', { name: 'Revisar minha edição' }).click();
  await expect(chave).not.toBeChecked();
  await chave.check();
  await editor.getByRole('button', { name: 'Salvar registro' }).click();
  await expect(editor.getByText('Registro salvo e compartilhado com a família.')).toBeVisible();
  expect(escritas[0]).toMatchObject({
    versao_esperada: 3,
    descricao: local,
    compartilhar_com_familia: true,
  });

  acesso = false;
  await tela.getByRole('button', { name: 'Atualizar turno' }).click();
  await expect(descricao).toHaveCount(0);
});

test('registro revalida sem reter turno e execução durante GET secundário', async ({ page }) => {
  const { pedidos } = await preparar(page, { turno: turnoAberto, semPassagemAnterior: true });
  const caminho = `${turnos}/${turnoAberto.turno_id}/registro`;
  const liberar = Promise.withResolvers<void>();
  const iniciada = Promise.withResolvers<void>();
  let leituras = 0;
  await page.route(`**${caminho}`, async (rota) => {
    leituras += 1;
    if (leituras === 2) {
      iniciada.resolve();
      await liberar.promise;
    }
    return rota.fulfill({
      json: envelope({
        tipo_atividade: 'atendimento',
        descricao: `Versão fictícia ${leituras}`,
        compartilhar_com_familia: false,
        versao: leituras,
      }),
    });
  });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  await tela.getByRole('button', { name: 'Registrar turno', exact: true }).click();
  const editor = tela.getByRole('region', { name: 'Registro de turno' });
  await expect(editor.getByLabel('Descrição')).toHaveValue('Versão fictícia 1');
  await tela.getByRole('button', { name: 'Registrar atividade', exact: true }).click();
  const consultasExecucao = () =>
    pedidos.filter(({ caminho: alvo }) => alvo === `${execucao}/catalogo`).length;
  await expect.poll(consultasExecucao).toBeGreaterThan(0);
  const antes = consultasExecucao();
  try {
    await alternarVisibilidade(page, true);
    await alternarVisibilidade(page, false);
    await iniciada.promise;
    await expect(tela.getByRole('button', { name: 'Atualizar turno' })).toBeEnabled();
    await expect.poll(consultasExecucao).toBeGreaterThan(antes);
    await expect(editor.getByText('Consultando o registro…')).toBeVisible();
    await expect(editor.getByLabel('Descrição')).toHaveCount(0);
    const cancelou = page.waitForEvent(
      'requestfailed',
      (req) => new URL(req.url()).pathname === caminho,
    );
    await page.getByRole('button', { name: 'Voltar aos casos' }).click();
    await cancelou;
    await expect(tela).toHaveCount(0);
  } finally {
    liberar.resolve();
  }
});

test('registro revalida turno encerrado após 409 e impede outro PUT', async ({ page }) => {
  const { encerrarFora } = await preparar(page, { turno: turnoAberto, semPassagemAnterior: true });
  const caminho = `${turnos}/${turnoAberto.turno_id}/registro`;
  let escritas = 0;
  let consultasTurno = 0;
  await page.route(`**${turnos}/${turnoAberto.turno_id}`, (rota) => {
    consultasTurno += 1;
    return rota.fallback();
  });
  await page.route(`**${caminho}`, (rota) => {
    if (rota.request().method() === 'GET') return rota.fulfill({ json: envelope(null) });
    escritas += 1;
    encerrarFora();
    return rota.fulfill({
      status: 409,
      json: criarErroPublicoSemCampos('conflito_versao', id(76, 9)),
    });
  });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  await tela.getByRole('button', { name: 'Registrar turno', exact: true }).click();
  const editor = tela.getByRole('region', { name: 'Registro de turno' });
  await editor.getByLabel('Tipo de atividade').selectOption('atendimento');
  await editor.getByLabel('Descrição').fill('Rascunho fictício preservado após encerramento.');
  await editor.getByRole('button', { name: 'Salvar registro' }).click();
  await expect(editor.getByText('O turno foi encerrado.', { exact: false })).toBeVisible();
  expect(consultasTurno).toBe(1);
  await expect(editor.getByLabel('Descrição')).toHaveValue(
    'Rascunho fictício preservado após encerramento.',
  );
  await expect(editor.getByRole('button', { name: 'Salvar registro' })).toHaveCount(0);
  await editor.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit());
  expect(escritas).toBe(1);
  await editor.getByRole('button', { name: 'Descartar edição e consultar' }).click();
  await expect(editor.getByText('Não há registro de atividade neste turno.')).toBeVisible();
  expect(escritas).toBe(1);
});

test('registro revalida sem reabrir o mesmo turno por resposta atrasada', async ({ page }) => {
  const { encerrarFora } = await preparar(page, { turno: turnoAberto, semPassagemAnterior: true });
  const caminho = `${turnos}/${turnoAberto.turno_id}/registro`;
  const escritaIniciada = Promise.withResolvers<void>();
  const responder409 = Promise.withResolvers<void>();
  const leituraIniciada = Promise.withResolvers<void>();
  const responderAberto = Promise.withResolvers<void>();
  let consultas = 0;
  let escritas = 0;
  await page.route(`**${turnos}/atual`, async (rota) => {
    consultas += 1;
    if (consultas !== 2) return rota.fallback();
    leituraIniciada.resolve();
    await responderAberto.promise;
    return rota.fulfill({ json: envelope(turnoAberto) });
  });
  await page.route(`**${caminho}`, async (rota) => {
    if (rota.request().method() === 'GET') return rota.fulfill({ json: envelope(null) });
    escritas += 1;
    escritaIniciada.resolve();
    await responder409.promise;
    return rota.fulfill({
      status: 409,
      json: criarErroPublicoSemCampos('conflito_versao', id(76, 9)),
    });
  });
  await page.goto(`${origem}/${rotaTurno}`);
  const tela = painel(page);
  const editor = tela.getByRole('region', { name: 'Registro de turno' });
  const atualizar = tela.getByRole('button', { name: 'Atualizar turno' });
  const salvar = editor.getByRole('button', { name: 'Salvar registro' });
  try {
    await tela.getByRole('button', { name: 'Registrar turno', exact: true }).click();
    await editor.getByLabel('Tipo de atividade').selectOption('atendimento');
    await editor.getByLabel('Descrição').fill('Rascunho fictício durante a corrida.');
    await salvar.click();
    await escritaIniciada.promise;
    await atualizar.click();
    await leituraIniciada.promise;
    encerrarFora();
    responder409.resolve();
    await expect(editor.getByText('O turno foi encerrado.', { exact: false })).toBeVisible();
    await expect(salvar).toHaveCount(0);
    responderAberto.resolve();
    await expect(atualizar).toBeEnabled();
    await expect(tela.getByText('Encerrado', { exact: true })).toBeVisible();
    await expect(salvar).toHaveCount(0);
    await expect(editor.getByLabel('Descrição')).toHaveValue(
      'Rascunho fictício durante a corrida.',
    );
    await editor.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit());
    await editor.getByRole('button', { name: 'Descartar edição e consultar' }).click();
    await expect(editor.getByText('Não há registro de atividade neste turno.')).toBeVisible();
    expect(escritas).toBe(1);
    await tela.locator('#turno-proprio-confirmar').check();
    await tela.getByRole('button', { name: 'Abrir meu turno' }).click();
    await expect(tela.getByRole('button', { name: 'Registrar turno', exact: true })).toBeVisible();
    expect(escritas).toBe(1);
  } finally {
    responder409.resolve();
    responderAberto.resolve();
  }
});
