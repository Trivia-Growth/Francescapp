import { resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import type { Anamnese } from '../../packages/contracts/src/anamnese.js';
import { criarErroPublicoSemCampos, statusErroHttp } from '../../packages/contracts/src/erros.js';
import type { BlocosFicha, NomeBlocoSobDemanda } from '../../packages/contracts/src/tela-ficha.js';
import type { z } from 'zod';
import type { registroObjetivoPlanoSchema } from '../../packages/contracts/src/plano-http.js';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';

const [preenchido, novo, outro] = pacientes.itens;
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
type Leitura<T> = { estado: 'ok'; dados: T } | { estado: 'sem_permissao' | 'erro' };
const lido = <T>(dados: T) => ({ estado: 'ok' as const, dados });
type SessaoFixture = 'cm' | 'profissional' | 'administrador' | 'familia';
type OpcoesFixture = {
  bff?: boolean;
  anamnese?: () => Leitura<Anamnese | null>;
  plano?: () => Leitura<Objetivo[]>;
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
  const pendencias = {
    paciente_id: caso.id,
    estado: 'informacao_insuficiente',
    acordo: null,
    ultima_atualizacao_em: null,
    pendencias: [],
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
          case 'tarefas':
            blocos.tarefas = { estado: 'ok', dados: [] };
            break;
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
    if (caminho === `${detalhe}/tarefas`) return ok([]);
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

    test('mostra o motivo e o foco gravados junto da identidade do caso', async ({ page }) => {
      await preparar(page, preenchido, 'cm', { bff: largura === 1440 });
      await expect(page.locator('#ficha-title')).toHaveText(preenchido.nome);
      const abertura = page.locator('.visao-caso-abertura');
      await expect(abertura.getByText(motivo)).toBeInViewport({ ratio: 1 });
      await expect(abertura.getByText(foco)).toBeInViewport({ ratio: 1 });
      await expect(abertura.getByText('Síntese e prioridades · Objetivos')).toBeVisible();
      await expect(abertura.getByText(focoPlano)).toHaveCount(0);
      await expect(abertura.getByText(privado)).toHaveCount(0);
      await expect(abertura.getByRole('link', { name: 'Ver em Anamnese' })).toBeVisible();
      await capturar(page, `visao-preenchido-${largura}`);
    });

    test('mostra por onde continuar um caso novo e retoma no mesmo passo', async ({ page }) => {
      await preparar(page, novo, 'cm', { bff: largura === 1440 });
      await expect(page.locator('#ficha-title')).toHaveText(novo.nome);
      const continuar = page.getByRole('link', { name: 'Continuar cadastro' });
      await expect(continuar).toBeInViewport({ ratio: 1 });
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
        page.getByRole('heading', { name: 'Pendências e próxima revisão' }),
      ).toBeVisible();
      const abertura = page.locator('.visao-caso-abertura');
      await expect(abertura.getByText('Operação não permitida.')).toBeVisible();
      await expect(abertura.getByText('Indisponível para este acesso.')).toHaveCount(2);
      expect(consultas).toContain(`/api/pacientes/${preenchido.id}/vinculo`);
      await expect(page.getByText(motivo)).toHaveCount(0);
      await expect(page.getByText(foco)).toHaveCount(0);
      await expect(page.getByText(focoPlano)).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Continuar cadastro' })).toHaveCount(0);
      await capturar(page, `visao-admin-${largura}`);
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
      await page.getByRole('tab', { name: 'Diário', exact: true }).click();
      await page.getByRole('tab', { name: 'Visão do caso' }).click();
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
