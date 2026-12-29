import { resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import type { Anamnese } from '../../packages/contracts/src/anamnese.js';
import { criarErroPublicoSemCampos, statusErroHttp } from '../../packages/contracts/src/erros.js';
import type { BlocosFicha, NomeBlocoSobDemanda } from '../../packages/contracts/src/tela-ficha.js';
import type { z } from 'zod';
import type { registroObjetivoPlanoSchema } from '../../packages/contracts/src/plano-http.js';
import type { RegistroTarefaCuidado } from '../../packages/contracts/src/tarefa-cuidado.js';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';
import { abrirAbaDaFicha } from './navegacao-ficha.js';

const [preenchido, novo, outro] = pacientes.itens;
if (!preenchido || !novo || !outro) throw new Error('A prova precisa de três casos fictícios.');

const motivo = 'A família procurou apoio para organizar a rotina após a volta às aulas.';
const foco = 'Combinar com a família e a escola uma rotina para a chegada.';
const motivoLegado = 'O primeiro encontro registrou a necessidade de apoio na chegada à escola.';
const focoPlano = 'Experimentar a sequência de chegada com cartões visuais.';
const privado = 'Observação clínica fictícia reservada à Anamnese.';
const data = '2026-12-10';
const instante = '2026-12-10T12:00:00Z';
const informado = (campo: string, valor: string) => ({
  campo,
  valor,
  estado: 'informado' as const,
  fonte: 'Encontro com a família',
  data,
});
const anamnese: Anamnese = {
  versao: 1,
  criado_em: '2026-12-10T12:00:00Z',
  secoes: [
    {
      id: 'Identificação e contexto',
      camposEsperados: ['Demanda'],
      respostas: [informado('Demanda', motivo)],
    },
    {
      id: 'Síntese e prioridades',
      camposEsperados: ['Objetivos'],
      respostas: [informado('Objetivos', foco)],
    },
    {
      id: 'História clínica',
      camposEsperados: ['Tratamentos'],
      respostas: [informado('Tratamentos', privado)],
    },
  ],
};
const anamneseLegada: Anamnese = {
  ...anamnese,
  secoes: [
    {
      id: 'Identificação e contexto',
      camposEsperados: ['Demanda'],
      respostas: [{ campo: 'Demanda', estado: 'pendente' }],
    },
    {
      id: 'Motivo e expectativa',
      camposEsperados: ['O que trouxe a família'],
      respostas: [informado('O que trouxe a família', motivoLegado)],
    },
  ],
};

type Objetivo = z.output<typeof registroObjetivoPlanoSchema>;
const objetivo = (
  descricao: string,
  estado: Objetivo['objetivo']['estado'],
  ordem: number,
): Objetivo => ({
  objetivo_id: id(72, ordem),
  versao: 1,
  visibilidade: 'interna',
  ator_usuario_id: id(10, 1),
  data: instante,
  objetivo: {
    descricao,
    area: 'Rotina',
    responsavel: 'Equipe fictícia',
    situacaoInicial: 'A família aguarda um roteiro comum.',
    observacaoProgresso: 'Anotar as transições feitas sem ajuda.',
    dataRevisao: '2027-01-12',
    estado,
  },
});
const objetivosVigentes = [
  objetivo('Objetivo já alcançado', 'atingido', 1),
  objetivo(focoPlano, 'em andamento', 2),
];
const tarefa = (ordem: number, descricao: string, prazo: string): RegistroTarefaCuidado => ({
  tarefa_id: id(73, ordem),
  versao: 1,
  ator_usuario_id: id(10, 1),
  data: instante,
  tarefa: { descricao, prazo, prioridade: 'media', estado: 'pendente' },
});
const tarefaProxima = tarefa(1, 'Confirmar retorno da escola', '2026-12-11');
const tarefasAbertas = [tarefa(2, 'Revisar o roteiro da equipe', '2026-12-18'), tarefaProxima];
type Leitura<T> = { estado: 'ok'; dados: T } | { estado: 'sem_permissao' | 'erro' };
const lido = <T>(dados: T) => ({ estado: 'ok' as const, dados });
type SessaoFixture = 'cm' | 'profissional' | 'administrador' | 'familia';
type OpcoesFixture = {
  bff?: boolean;
  anamnese?: () => Leitura<Anamnese | null>;
  plano?: () => Leitura<Objetivo[]>;
  tarefas?: () => Leitura<RegistroTarefaCuidado[]>;
};

let servidor: ViteDevServer;
let origem: string;
test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });
test.beforeAll(async () => {
  servidor = await createServer({
    root: resolve('web'),
    configFile: resolve('web/vite.config.ts'),
    server: { host: '127.0.0.1', port: 0 },
  });
  await servidor.listen();
  const endereco = servidor.httpServer?.address();
  if (!endereco || typeof endereco === 'string') throw new Error('Vite sem porta local.');
  origem = `http://127.0.0.1:${endereco.port}`;
});
test.afterAll(async () => servidor?.close());

async function preparar(
  pagina: Page,
  caso: (typeof pacientes.itens)[number],
  persona: SessaoFixture,
  opcoes: OpcoesFixture = {},
) {
  const perfil = persona === 'cm' ? 'profissional' : persona;
  const familiar = perfil === 'familia';
  const modo = familiar ? 'familiar' : 'tecnica';
  await pagina.addInitScript(
    ({ modo, sessao }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(
        modo === 'tecnica' ? 'fluxo-tecnico' : 'fluxo-familiar',
        'AAAAAAAAAAAAAAAAAAAAAA',
      );
      sessionStorage.setItem(`sessao-${modo}`, sessao);
    },
    { modo, sessao: sessaoAdministrador.session_id },
  );
  const detalhe = `/api/pacientes/${caso.id}`;
  const tela = `/api/telas/ficha/${caso.id}`;
  const consultas: string[] = [];
  const agregados: NomeBlocoSobDemanda[] = [];
  const lerAnamnese = () =>
    opcoes.anamnese?.() ??
    (perfil === 'profissional' && caso !== outro
      ? lido(caso === novo ? null : anamnese)
      : { estado: 'sem_permissao' as const });
  const lerPlano = () =>
    opcoes.plano?.() ??
    lido(perfil === 'profissional' && caso === preenchido ? objetivosVigentes : []);
  const lerTarefas = () => opcoes.tarefas?.() ?? lido([]);
  const pendencias = {
    paciente_id: caso.id,
    estado: opcoes.tarefas ? 'atencao_operacional' : 'informacao_insuficiente',
    acordo: null,
    ultima_atualizacao_em: null,
    pendencias: opcoes.tarefas
      ? [
          {
            tipo: 'encaminhamento_sem_retorno',
            chave_origem: 'retorno-escola',
            motivo: 'A escola ainda não confirmou o retorno.',
            desde: data,
            estado: 'aberta',
            atribuido_usuario_id: null,
            tratada_em: null,
          },
        ]
      : [],
    perfil_escrita_acordo: false,
  };
  const etapa = {
    etapa: caso === novo ? null : 'planejamento',
    versao: caso === novo ? 0 : 1,
    pode_alterar: false,
    motivos_atencao: [],
  };
  const andamento = { andamento: caso === novo ? null : { concluidos: 1, total: 2 } };
  const historico = { paciente_id: caso.id, papel: 'colaborador', itens: [], proximo_cursor: null };
  const basico = {
    id: caso.id,
    nome: caso.nome,
    nome_preferencia: caso.nome_preferencia,
    versao: caso.versao,
  };
  const edicao = {
    ...basico,
    data_nascimento: null,
    contatos: [],
    acompanhamento: [
      {
        versao: caso.versao,
        situacao: caso.situacao,
        responsavel_id: null,
        responsavel_ativo: null,
        ator_id: id(10, 1),
        criado_em: instante,
        motivo: null,
      },
    ],
  };
  await pagina.route('**/*', (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== origem) return rota.abort();
    const caminho = url.pathname;
    if (!caminho.startsWith('/api/')) return rota.continue();
    consultas.push(caminho);
    const ok = (dados: unknown) => rota.fulfill({ json: envelope(dados) });
    const falha = (codigo: 'sem_permissao' | 'servico_indisponivel' | 'nao_encontrado') =>
      rota.fulfill({
        status: statusErroHttp[codigo],
        json: criarErroPublicoSemCampos(codigo, id(99, 2)),
      });
    const negar = () => falha('sem_permissao');
    const ler = <T>(leitura: Leitura<T>, mapear: (dados: T) => unknown = (dados) => dados) =>
      leitura.estado === 'ok'
        ? ok(mapear(leitura.dados))
        : leitura.estado === 'erro'
          ? falha('servico_indisponivel')
          : negar();
    if (caminho === '/api/sessao' || caminho === '/api/familiar/sessao')
      return ok({
        ...sessaoAdministrador,
        usuario: {
          ...sessaoAdministrador.usuario,
          perfil,
          ...(persona === 'cm' ? { funcao: 'case_manager' } : {}),
        },
        capacidades: perfil === 'administrador' ? sessaoAdministrador.capacidades : [],
      });
    if (caminho === '/api/meus-casos')
      return ok({
        motivos_disponiveis: false,
        revisao_disponivel: false,
        casos:
          caso === outro
            ? []
            : [{ paciente_id: caso.id, paciente_nome: caso.nome, papel: 'titular' }],
      });
    if (caminho === '/api/pacientes' && caso === outro)
      return ok({ itens: [preenchido, novo], proximo_cursor: null });
    if (caminho === detalhe || caminho === `/api/familiar/pacientes/${caso.id}`)
      return caso === outro ? negar() : ok(perfil === 'administrador' ? edicao : basico);
    if (caminho === `${detalhe}/vinculo`)
      return caso === outro ? negar() : ok({ paciente_id: caso.id });
    if (caminho === tela)
      return opcoes.bff
        ? ok({
            versao: 1,
            paciente_id: caso.id,
            perfil,
            gere_caso: persona === 'cm',
            cabecalho: { nome: caso.nome, nome_preferencia: caso.nome_preferencia },
            blocos: {
              retrato: lido({ foto: null }),
              documentos: lido([]),
              etapa: lido(etapa),
              andamento: lido(andamento),
              pendencias: lido(pendencias),
              linha_tempo: lido(historico),
              ...(perfil === 'administrador' ? { situacao: lido(edicao) } : {}),
            },
            sob_demanda: ['anamnese', 'plano', 'tarefas', 'rede', 'relatos'],
          })
        : falha('nao_encontrado');
    if (caminho === `${tela}/blocos`) {
      if (!opcoes.bff) return falha('nao_encontrado');
      const nomes = (url.searchParams.get('nomes') ?? '').split(',') as NomeBlocoSobDemanda[];
      agregados.push(...nomes);
      const blocos: BlocosFicha['blocos'] = {};
      for (const nome of nomes) {
        switch (nome) {
          case 'anamnese': {
            const registro = lerAnamnese();
            blocos.anamnese = registro.estado === 'ok' ? registro : { estado: registro.estado };
            break;
          }
          case 'plano': {
            const pagina = lerPlano();
            blocos.plano =
              pagina.estado === 'ok'
                ? { estado: 'ok', dados: { itens: pagina.dados, mais: false } }
                : { estado: pagina.estado };
            break;
          }
          case 'rede':
            blocos.rede = { estado: 'indisponivel' };
            break;
          case 'tarefas': {
            const registro = lerTarefas();
            blocos.tarefas = registro.estado === 'ok' ? registro : { estado: registro.estado };
            break;
          }
          case 'documentos':
            blocos.documentos = { estado: 'ok', dados: [] };
            break;
          case 'relatos':
            blocos.relatos = { estado: 'ok', dados: [] };
            break;
        }
      }
      return ok({ versao: 1, paciente_id: caso.id, blocos });
    }
    if (caminho === `${detalhe}/anamnese`) return ler(lerAnamnese());
    if (caminho === '/api/anamnese/historico/disponibilidade')
      return ok({
        disponivel: false,
        roteiro: ['Identificação e contexto :: Demanda', 'Síntese e prioridades :: Objetivos'],
      });
    if (caminho === `${detalhe}/documentos`) return ok({ documentos: [] });
    if (caminho === `${detalhe}/plano`)
      return ler(lerPlano(), (itens) => ({ itens, proximo_cursor: null }));
    if (caminho === `${detalhe}/tarefas/disponibilidade`) return ok({ escrita_disponivel: false });
    if (caminho === `${detalhe}/tarefas`) return ler(lerTarefas());
    if (caminho === `/api/casos/${caso.id}/etapa`) return ok(etapa);
    if (caminho === `/api/casos/${caso.id}/andamento`) return ok(andamento);
    if (caminho === `${detalhe}/linha-tempo`) return ok(historico);
    if (caminho === `${detalhe}/previa-relatos`) return ok([]);
    if (caminho === `${detalhe}/retrato-equipe`) return ok({ foto: null });
    if (caminho === `${detalhe}/rede-cuidado` && caso === preenchido)
      return ok({
        versao: 1,
        conteudo: [
          {
            id: id(72, 4),
            nome: 'Helena Rede Fictícia',
            vinculos: ['responsavel_legal'],
            contato: null,
            observacao: null,
          },
        ],
      });
    if (
      ['rede-cuidado', 'saude', 'contexto-cuidado'].some(
        (recurso) => caminho === `${detalhe}/${recurso}`,
      )
    )
      return ok(null);
    if (caminho === `${detalhe}/pendencias`) return ok(pendencias);
    if (caminho === '/api/familiar/pacientes') return ok(pacientes);
    const resposta = responder(url.href);
    return resposta ? rota.fulfill({ json: resposta }) : falha('nao_encontrado');
  });
  await pagina.goto(`${origem}/#paciente/${caso.id}/${familiar ? 'anamnese' : 'visao'}`);
  return { consultas, agregados };
}

async function capturar(pagina: Page, nome: string) {
  expect(await pagina.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await pagina.evaluate(() => document.documentElement.clientWidth),
  );
  await pagina.screenshot({ path: test.info().outputPath(`${nome}.png`), animations: 'disabled' });
}

for (const largura of [390, 1440]) {
  test.describe(`Visão do caso a ${largura} px`, () => {
    test.use({ viewport: { width: largura, height: largura === 390 ? 844 : 900 } });

    test('mostra o progresso primeiro e o motivo e o foco gravados na história do cuidado', async ({
      page,
    }) => {
      await preparar(page, preenchido, 'cm', { bff: largura === 1440 });
      await expect(page.locator('#ficha-title')).toHaveText(preenchido.nome);
      const abertura = page.locator('.visao-caso-abertura');
      await expect(page.getByRole('heading', { name: 'Progresso do plano' })).toBeInViewport();
      await abertura.scrollIntoViewIfNeeded();
      await expect(abertura.getByText(motivo)).toBeVisible();
      await abertura.getByText(motivo).evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await expect(abertura.getByText(motivo)).toBeInViewport({ ratio: 1 });
      await expect(abertura.getByText(foco)).toBeInViewport({ ratio: 1 });
      await expect(abertura.getByText('Síntese e prioridades · Objetivos')).toBeVisible();
      await expect(abertura.getByText(focoPlano)).toHaveCount(0);
      await expect(abertura.getByText(privado)).toHaveCount(0);
      await expect(abertura.getByRole('link', { name: 'Ver em Anamnese' })).toBeVisible();
      const blocoMotivo = await abertura.getByText(motivo).boundingBox();
      const blocoFoco = await abertura.getByText(foco).boundingBox();
      if (!blocoMotivo || !blocoFoco) throw new Error('Motivo e foco precisam estar visíveis.');
      if (largura === 1440) {
        expect(blocoFoco.y).toBeCloseTo(blocoMotivo.y, 0);
        expect(blocoFoco.x).toBeGreaterThanOrEqual(blocoMotivo.x + blocoMotivo.width);
      } else {
        expect(blocoFoco.y).toBeGreaterThanOrEqual(blocoMotivo.y + blocoMotivo.height);
      }
      await capturar(page, `visao-preenchido-${largura}`);
    });

    test('mostra por onde continuar um caso novo e retoma no mesmo passo', async ({ page }) => {
      await preparar(page, novo, 'cm', { bff: largura === 1440 });
      await expect(page.locator('#ficha-title')).toHaveText(novo.nome);
      const continuar = page.getByRole('link', { name: 'Continuar cadastro' });
      await continuar.scrollIntoViewIfNeeded();
      await expect(continuar).toBeInViewport({ ratio: 1 });
      await expect(
        page.locator('.visao-caso-abertura').getByRole('link', {
          name: 'Continuar cadastro',
        }),
      ).toBeVisible();
      await page.locator('[data-bloco="anamnese"]').scrollIntoViewIfNeeded();
      await expect(
        page.getByText('A equipe ainda não registrou a história do cuidado.'),
      ).toBeVisible();
      const abertura = page.locator('.visao-caso-abertura');
      await expect(abertura.getByText('Ainda não registrado.')).toBeVisible();
      await expect(
        abertura.getByText('Nenhum objetivo em andamento nesta consulta.'),
      ).toBeVisible();
      await capturar(page, `visao-novo-${largura}`);
      await continuar.click();
      await expect(
        page.getByRole('heading', { name: 'Responsáveis e rede próxima', exact: true }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Sair e continuar depois' }).click();
      await expect(continuar).toHaveAttribute('href', /\/cadastro-guiado\/responsaveis$/);
    });

    test('mantém a ficha administrativa sem os trechos da Anamnese recusada', async ({ page }) => {
      const { consultas } = await preparar(page, preenchido, 'administrador', {
        bff: largura === 1440,
        plano: () => ({ estado: 'sem_permissao' }),
      });
      await expect(page.locator('#ficha-title')).toHaveText(preenchido.nome);
      await expect(
        page.getByRole('heading', { name: 'Pendências e revisão do caso' }),
      ).toBeVisible();
      const abertura = page.locator('.visao-caso-abertura');
      await abertura.scrollIntoViewIfNeeded();
      await expect(abertura.getByText('Operação não permitida.')).toBeVisible();
      await expect(abertura.getByText('Indisponível para este acesso.')).toHaveCount(2);
      expect(consultas).toContain(`/api/pacientes/${preenchido.id}/vinculo`);
      await expect(page.getByText(motivo)).toHaveCount(0);
      await expect(page.getByText(foco)).toHaveCount(0);
      await expect(page.getByText(focoPlano)).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Continuar cadastro' })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Próximos passos' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Ver tarefas' })).toHaveAttribute(
        'href',
        /\/tarefas$/,
      );
      await capturar(page, `visao-admin-${largura}`);

      const tarefas = page.locator('#ficha-aba-tarefas');
      await expect(tarefas).toHaveCount(1);
      if ((await tarefas.getAttribute('role')) !== 'tab') {
        const mais = page.locator('#ficha-mais-secoes');
        await mais.locator(':scope > summary').click();
        await mais.getByRole('button', { name: 'Seções da ficha', exact: true }).click();
      }
      await expect(tarefas).toHaveAccessibleName('Tarefas');
      await tarefas.click();
      await expect(page).toHaveURL(/\/tarefas$/);
      await expect(page.getByRole('heading', { name: 'Tarefas da equipe' })).toBeVisible();
    });

    test('nega ficha de outro caso e mantém a Anamnese fora do portal da família', async ({
      context,
      page,
    }) => {
      const { consultas: consultasOutro } = await preparar(page, outro, 'profissional');
      await expect(
        page.getByText('Este caso não aparece na sua lista de casos.', { exact: false }),
      ).toBeVisible();
      await expect(page.getByText(motivo)).toHaveCount(0);
      expect(consultasOutro).not.toContain(`/api/pacientes/${outro.id}/anamnese`);

      const familiar = await context.newPage();
      const { consultas: consultasFamilia } = await preparar(familiar, preenchido, 'familia');
      await expect(familiar.getByText('Você não tem acesso a esta seção.')).toBeVisible();
      await expect(familiar.getByText(motivo)).toHaveCount(0);
      expect(consultasFamilia).not.toContain(`/api/pacientes/${preenchido.id}/anamnese`);
    });
  });
}

for (const { largura, persona, bff } of [
  { largura: 390, persona: 'profissional', bff: false },
  { largura: 390, persona: 'cm', bff: true },
  { largura: 1440, persona: 'profissional', bff: true },
] as const) {
  test.describe(`Próximos passos para ${persona} a ${largura} px`, () => {
    test.use({
      viewport: { width: largura, height: largura === 390 ? 844 : 900 },
      hasTouch: largura === 390,
    });

    test('aproxima o primeiro prazo das metas e permite ir e voltar', async ({ page }) => {
      const { consultas, agregados } = await preparar(page, preenchido, persona, {
        bff,
        tarefas: () => lido(tarefasAbertas),
      });
      const pendencias = page.locator('[data-bloco="pendencias"]');
      const tarefas = page.locator('[data-bloco="tarefas"]');
      await pendencias.scrollIntoViewIfNeeded();
      await expect(pendencias.getByText(/A escola ainda não confirmou o retorno/)).toBeVisible();
      await expect(
        page.locator('.visao-caso-agora [data-bloco="objetivos"] + [data-bloco="tarefas"]'),
      ).toHaveCount(1);
      await expect(
        page.locator('.visao-caso-contexto [data-bloco="pendencias"] + .visao-caso-etapa'),
      ).toHaveCount(1);
      await expect(page.getByRole('heading', { name: 'Etapa atual' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Andamento do plano' })).toBeVisible();

      const ordem = await page
        .locator(
          '.visao-caso :is([data-bloco="objetivos"], [data-bloco="tarefas"], [data-bloco="anamnese"], [data-bloco="pendencias"], .visao-caso-etapa, [data-bloco="historico"])',
        )
        .evaluateAll((blocos) =>
          blocos.map((bloco) => {
            const { top, left } = bloco.getBoundingClientRect();
            return { top, left, nome: bloco.getAttribute('data-bloco') ?? 'etapa' };
          }),
        );
      expect(ordem.map(({ nome }) => nome)).toEqual([
        'objetivos',
        'tarefas',
        'anamnese',
        'pendencias',
        'etapa',
        'historico',
      ]);
      const visual = [...ordem].sort((a, b) => a.top - b.top || a.left - b.left);
      expect(visual.map(({ nome }) => nome)).toEqual(ordem.map(({ nome }) => nome));
      if (largura === 1440) {
        const sobras = await page.locator('.visao-caso-contexto').evaluate((contexto) => {
          const bordaDireita = contexto.getBoundingClientRect().right;
          const fimDeCadaLinha = new Map<number, number>();
          for (const cartao of contexto.children) {
            const { top, right } = cartao.getBoundingClientRect();
            fimDeCadaLinha.set(top, right);
          }
          return Array.from(fimDeCadaLinha.values(), (direita) => Math.abs(bordaDireita - direita));
        });
        expect(Math.max(...sobras)).toBeLessThan(2);
      }

      await tarefas.scrollIntoViewIfNeeded();
      await expect(tarefas.getByRole('listitem').first()).toContainText(
        tarefaProxima.tarefa.descricao,
      );
      await expect(tarefas.getByRole('listitem').first().locator('time')).toHaveAttribute(
        'datetime',
        tarefaProxima.tarefa.prazo,
      );
      expect(agregados.filter((nome) => nome === 'tarefas')).toHaveLength(bff ? 1 : 0);
      if (persona === 'profissional') {
        expect(
          consultas.filter((caminho) => caminho === `/api/pacientes/${preenchido.id}/tarefas`),
        ).toHaveLength(bff ? 0 : 1);
      }

      const destino = tarefas.getByRole('link', { name: 'Ver tarefas' });
      if (largura === 390) await destino.tap();
      else await destino.click();
      await expect(page).toHaveURL(/\/tarefas$/);
      await expect(
        page.getByRole('heading', { name: tarefaProxima.tarefa.descricao }),
      ).toBeVisible();
      await page.getByRole('tab', { name: 'Visão do caso' }).click();
      await expect(page).toHaveURL(/\/visao$/);
      await expect(destino).toBeVisible();
    });
  });
}

test('mostra nova tentativa para erro e omite a prévia após recusa da seção Tarefas', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let resposta: Leitura<RegistroTarefaCuidado[]> = { estado: 'erro' };
  const { consultas } = await preparar(page, preenchido, 'profissional', {
    tarefas: () => resposta,
  });
  const tarefas = page.locator('[data-bloco="tarefas"]');
  await tarefas.scrollIntoViewIfNeeded();
  await expect(tarefas.getByRole('alert')).toContainText('Este bloco não foi carregado.');
  await expect(tarefas.getByText(/Nenhuma tarefa/)).toHaveCount(0);
  resposta = lido(tarefasAbertas);
  await tarefas.getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(tarefas.getByText(tarefaProxima.tarefa.descricao)).toBeVisible();

  resposta = { estado: 'sem_permissao' };
  const caminho = `/api/pacientes/${preenchido.id}/tarefas`;
  const pedidosAntes = consultas.filter((pedido) => pedido === caminho).length;
  await page.evaluate((hash) => {
    window.location.hash = hash;
  }, `#paciente/${preenchido.id}/tarefas`);
  await expect(page.getByText(/Esta área não está liberada para o seu acesso/)).toBeVisible();
  expect(consultas.filter((pedido) => pedido === caminho)).toHaveLength(pedidosAntes + 1);
  await expect(page.getByRole('heading', { name: tarefaProxima.tarefa.descricao })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Visão do caso' }).click();
  await expect(page.getByRole('heading', { name: 'Pendências e revisão do caso' })).toBeVisible();
  await expect(tarefas).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Ver tarefas' })).toHaveCount(0);
});

for (const bff of [false, true]) {
  test(`usa um Plano por leitura e revalida a prévia com BFF ${bff ? 'ligado' : 'desligado'}`, async ({
    page,
  }) => {
    const largura = bff ? 1440 : 390;
    await page.setViewportSize({ width: largura, height: bff ? 900 : 844 });
    let respostaPlano: Leitura<Objetivo[]> = lido(objetivosVigentes);
    const { consultas, agregados } = await preparar(page, preenchido, 'profissional', {
      bff,
      anamnese: () => lido(anamneseLegada),
      plano: () => respostaPlano,
    });
    const abertura = page.locator('.visao-caso-abertura');
    const blocoPlano = page.locator('[data-bloco="objetivos"]');
    const pedidosPlano = () =>
      consultas.filter((caminho) => caminho === `/api/pacientes/${preenchido.id}/plano`).length;
    await abertura.scrollIntoViewIfNeeded();
    await expect(abertura.getByText(motivoLegado)).toBeVisible();
    await expect(abertura.getByText(focoPlano)).toBeVisible();
    await expect(abertura.getByText('Objetivo já alcançado')).toHaveCount(0);
    await expect(
      abertura.getByRole('link', { name: 'Objetivo em andamento no Plano de cuidado' }),
    ).toBeVisible();
    await capturar(page, `visao-foco-plano-${largura}`);
    await blocoPlano.scrollIntoViewIfNeeded();
    await expect(blocoPlano.getByText(focoPlano)).toBeVisible();
    expect(agregados.filter((nome) => nome === 'plano')).toHaveLength(bff ? 1 : 0);
    expect(pedidosPlano()).toBe(bff ? 0 : 1);

    const voltarAVisao = async () => {
      await abrirAbaDaFicha(page, 'diario');
      await expect(page).toHaveURL(/\/diario$/);
      await abrirAbaDaFicha(page, 'visao');
      await expect(page).toHaveURL(/\/visao$/);
      await abertura.scrollIntoViewIfNeeded();
    };
    respostaPlano = { estado: 'erro' };
    await voltarAVisao();
    await expect(abertura.getByText(focoPlano)).toHaveCount(0);
    const tentar = abertura.getByRole('button', { name: 'Tentar ler o Plano novamente' });
    await expect(tentar).toBeVisible();
    await expect(abertura.getByText('Serviço temporariamente indisponível.')).toBeVisible();

    const atualizado = 'Revisar com a escola a sequência de saída.';
    respostaPlano = lido([objetivo(atualizado, 'em andamento', 3)]);
    await tentar.click();
    await expect(abertura.getByText(atualizado)).toBeVisible();
    await expect(blocoPlano.getByText(atualizado)).toBeVisible();
    expect(pedidosPlano()).toBe(bff ? 2 : 3);

    respostaPlano = { estado: 'sem_permissao' };
    await voltarAVisao();
    await expect(abertura.getByText('Indisponível para este acesso.')).toBeVisible();
    await expect(abertura.getByText(atualizado)).toHaveCount(0);
    await expect(blocoPlano.getByText(atualizado)).toHaveCount(0);
    expect(pedidosPlano()).toBe(bff ? 3 : 4);
  });
}
