import assert from 'node:assert/strict';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { expect } from '@playwright/test';
import { linhaInvalidaRoteiroAnamnese } from '../../packages/contracts/src/roteiro-anamnese.ts';
import {
  camposProvaAnamnese,
  escolhaLonga,
  exemploProvaAnamnese,
  observacaoProvaAnamnese,
  preencherAnamneseOrientada,
} from '../prova-celular/anamnese-orientada.ts';

const secao = 'Funcionalidade';
const etaria = 'Apoio na transição de rotina';
const controleEtario = 'Outro apoio da fase adulta';
const unica = { versao: 1, tipo: 'unica', opcoes: ['Com apoio', 'Por conta própria'] };
const multipla = { versao: 1, tipo: 'multipla', opcoes: [escolhaLonga, 'Usar lembretes'] };
const texto = { versao: 1, tipo: 'texto', exemplo: exemploProvaAnamnese };
const etarias = [
  `adulto | ${secao} :: ${etaria} :: @unica :: ${unica.opcoes.join(' | ')}`,
  `adulto | ${secao} :: ${controleEtario} :: @unica :: ${unica.opcoes.join(' | ')}`,
];
const comuns = [
  `${secao} :: ${camposProvaAnamnese.unica} :: @unica :: ${unica.opcoes.join(' | ')}`,
  `${secao} :: ${camposProvaAnamnese.multipla} :: @multipla :: ${multipla.opcoes.join(' | ')}`,
  `${secao} :: ${camposProvaAnamnese.texto} :: @texto :: ${texto.exemplo}`,
];
const roteiro = [...comuns, ...etarias];
assert.equal(linhaInvalidaRoteiroAnamnese(roteiro), undefined, 'roteiro fictício válido');

const pendente = (campo, pergunta) => ({ campo, pergunta, estado: 'pendente' });
const preparadas = [
  pendente(camposProvaAnamnese.unica, unica),
  pendente(camposProvaAnamnese.multipla, multipla),
  pendente(camposProvaAnamnese.texto, texto),
];
const nascimentoChave = 'x-ffcm-anamnese-faixa';
const campo = (dados, pergunta) =>
  dados.secoes
    .find(({ id }) => id === secao)
    ?.respostas.find((resposta) => resposta.campo === pergunta);

/** Complemento do roteiro P16 com a API, a sessão e o slot descartável já inicializados. */
export async function provarAnamneseOrientada({
  origem,
  caso,
  contextoCm,
  evidencias,
  requisitar,
  configurarRoteiro,
  sucesso,
}) {
  const caminho = `/api/pacientes/${caso}/anamnese`;
  const ler = async (sufixo = '') =>
    sucesso(await requisitar(`${caminho}${sufixo}`), 'leitura da anamnese');
  const gravar = async (atual, secoes) =>
    sucesso(
      await requisitar(caminho, { versao_esperada: atual.versao, secoes }),
      'gravação da anamnese',
    );

  const configurar = async (linhas) => {
    configurarRoteiro(linhas);
    await expect
      .poll(
        async () => {
          const resposta = await requisitar('/api/anamnese/historico/disponibilidade').catch(
            () => undefined,
          );
          const json = await resposta?.json().catch(() => undefined);
          const roteiroLido = json?.dados?.roteiro;
          return {
            status: resposta?.status ?? null,
            quantidade: Array.isArray(roteiroLido) ? roteiroLido.length : null,
            roteiroConfere: isDeepStrictEqual(roteiroLido, linhas),
          };
        },
        { timeout: 36_000, intervals: [1000, 2000, 4000] },
      )
      .toEqual({ status: 200, quantidade: linhas.length, roteiroConfere: true });
  };
  const trocarCampos = (atual, respostas) => {
    const nomes = respostas.map((resposta) => resposta.campo);
    const existente = atual.secoes.find(({ id }) => id === secao);
    assert.ok(existente);
    return atual.secoes.map((item) =>
      item !== existente
        ? item
        : {
            ...existente,
            camposEsperados: [...new Set([...existente.camposEsperados, ...nomes])],
            respostas: [
              ...existente.respostas.filter((resposta) => !nomes.includes(resposta.campo)),
              ...respostas,
            ],
          },
    );
  };
  assert.equal((await requisitar(caminho)).headers.get(nascimentoChave), 'adulto');
  await configurar(roteiro);
  let atual = await ler();
  const outrasSecoes = atual.secoes.filter(({ id }) => id !== secao);
  atual = await gravar(
    atual,
    trocarCampos(atual, [
      ...preparadas,
      pendente(etaria, unica), // omite sugestao_etaria deliberadamente
      {
        campo: controleEtario,
        pergunta: unica,
        estado: 'nao_se_aplica',
        fonte: 'Equipe [TESTE]',
        data: '2026-02-28',
      },
    ]),
  );
  assert.equal(campo(atual, etaria).sugestao_etaria, true);
  assert.equal(campo(atual, controleEtario).sugestao_etaria, true);

  let antes;
  for (const largura of [390, 1440]) {
    const contexto = await contextoCm(largura);
    try {
      for (const modo of ['ficha', 'guia']) {
        const pagina = await contexto.newPage();
        // Reinicia só os três campos da fixture. Cada modo é salvo e reaberto no servidor real.
        atual = await gravar(atual, trocarCampos(atual, preparadas));
        const url = `${origem}/#paciente/${caso}/${modo === 'ficha' ? 'anamnese' : 'cadastro-guiado/funcionalidade'}`;
        await pagina.goto(url);
        const botao = await preencherAnamneseOrientada(pagina, modo, largura);
        await pagina.screenshot({ path: join(evidencias, `orientada-${modo}-${largura}.png`) });
        const patch = pagina.waitForResponse(
          (resp) => new URL(resp.url()).pathname === caminho && resp.request().method() === 'PATCH',
        );
        await botao.click();
        assert.equal((await patch).status(), 200, `salvamento ${modo} ${largura}`);
        atual = await ler();
        assert.deepEqual(campo(atual, camposProvaAnamnese.unica).escolhas, [0]);
        assert.deepEqual(campo(atual, camposProvaAnamnese.multipla).escolhas, [0, 1]);
        assert.equal(campo(atual, camposProvaAnamnese.texto).valor, observacaoProvaAnamnese);
        assert.deepEqual(
          atual.secoes.filter(({ id }) => id !== secao),
          outrasSecoes,
        );

        // Uma nova aba não disputa a navegação automática do guia após o PATCH.
        const consulta = await contexto.newPage();
        await consulta.goto(`${origem}/#paciente/${caso}/anamnese`);
        await consulta
          .locator('summary')
          .filter({ hasText: /^Funcionalidade$/ })
          .click();
        const reaberta = (campo) =>
          consulta.getByRole('group', {
            name: `${secao} — ${campo}`,
            exact: true,
          });
        await expect(
          reaberta(camposProvaAnamnese.unica).getByRole('radio', {
            name: 'Com apoio',
            exact: true,
          }),
        ).toBeChecked();
        await expect(
          reaberta(camposProvaAnamnese.texto).getByRole('textbox', { name: /Resposta/ }),
        ).toHaveValue(observacaoProvaAnamnese);
        await consulta.close();
        await pagina.close();
      }
      antes = atual;
    } finally {
      await contexto.close();
    }
  }
  assert.ok(antes);
  // Mantém outra linha da faixa. Alterar a ordem do catálogo não altera os índices já gravados.
  const reordenada = comuns.map((linha, i) =>
    i === 0
      ? `${secao} :: ${camposProvaAnamnese.unica} :: @unica :: ${[...unica.opcoes].reverse().join(' | ')}`
      : linha,
  );
  await configurar([...reordenada, etarias[1]]);
  const recarregada = await ler();
  assert.deepEqual(recarregada, antes);
  const contexto = await contextoCm(390);
  try {
    const pagina = await contexto.newPage();
    await pagina.goto(`${origem}/#paciente/${caso}/cadastro-guiado/funcionalidade`);
    await expect(
      pagina.getByText('Nenhuma pendência identificada nos campos informados.'),
    ).toBeVisible();
    await pagina.goto(`${origem}/#paciente/${caso}/anamnese`);
    await pagina.getByRole('button', { name: 'Consultar histórico' }).click();
    await expect(pagina.getByText(/Observações de humor: informado:/)).toContainText(
      observacaoProvaAnamnese,
    );
  } finally {
    await contexto.close();
  }
  const historico = await ler(`/historico?antes_versao=${antes.versao + 1}`);
  assert.equal(historico.versao, antes.versao);
  assert.deepEqual(historico.secoes, antes.secoes);
  assert.ok(historico.criado_por_usuario_id && historico.criado_em);
  assert.equal(campo(historico, etaria).estado, 'pendente');

  // Sem linhas válidas da faixa, o histórico do catálogo volta a sugerir o padrão.
  await configurar(reordenada);
  const provaPadrao = await contextoCm(390);
  try {
    const pagina = await provaPadrao.newPage();
    await pagina.goto(`${origem}/#paciente/${caso}/cadastro-guiado/funcionalidade`);
    await pagina.getByRole('combobox', { name: 'Perguntas sugeridas' }).click();
    await expect(
      pagina.getByRole('option', {
        name: 'Funcionalidade — Trabalho e participação social',
        exact: true,
      }),
    ).toBeVisible();
    assert.deepEqual(await ler(), recarregada);
  } finally {
    await provaPadrao.close();
  }
  const conclusivas = [
    {
      ...pendente(camposProvaAnamnese.unica, unica),
      estado: 'desconhecido',
      fonte: 'Equipe [TESTE]',
      data: '2026-02-28',
    },
    {
      ...pendente(camposProvaAnamnese.multipla, multipla),
      estado: 'nao_se_aplica',
      fonte: 'Equipe [TESTE]',
      data: '2026-02-28',
    },
  ];
  atual = await gravar(atual, trocarCampos(atual, conclusivas));
  for (const resposta of conclusivas) assert.deepEqual(campo(atual, resposta.campo), resposta);
  console.log('ANAMNESE_146_FICHA_GUIA_HISTORICO_OK');
  const avaliacao = await contextoCm(1440);
  try {
    const pagina = await avaliacao.newPage();
    await pagina.goto(`${origem}/#paciente/${caso}/anamnese`);
    await pagina.getByText('Ir à matriz de autonomia', { exact: true }).click();
    await pagina.getByLabel('Alimentação · Apoio pontual', { exact: true }).check();
    await pagina.getByLabel('Vestuário · Desconhecido', { exact: true }).check();
    await pagina.getByLabel('Deslocamento · Não se aplica', { exact: true }).check();
    await pagina.getByLabel('Observações · Vestuário').fill('Confirmar na próxima visita');
    await pagina.getByLabel('Fonte da avaliação').fill('Equipe fictícia');
    await pagina.getByRole('textbox', { name: 'Data da avaliação' }).fill('28/02/2026');
    const patch = pagina.waitForResponse(
      (resp) => new URL(resp.url()).pathname === caminho && resp.request().method() === 'PATCH',
    );
    await pagina.getByRole('button', { name: 'Salvar anamnese', exact: true }).click();
    assert.equal((await patch).status(), 200);
    const gravada = await ler();
    const ehMatriz = (s) => s.id === 'Avaliação de autonomia';
    assert.deepEqual(
      gravada.secoes.filter((s) => !ehMatriz(s)),
      atual.secoes,
    );
    assert.equal(gravada.secoes.find(ehMatriz).respostas.length, 4);
    await pagina.reload();
    await pagina.getByText('Ir à matriz de autonomia', { exact: true }).click();
    await expect(pagina.getByLabel('Alimentação · Apoio pontual', { exact: true })).toBeChecked();
    await expect(pagina.getByLabel('Vestuário · Desconhecido', { exact: true })).toBeChecked();
    await expect(pagina.getByLabel('Deslocamento · Não se aplica', { exact: true })).toBeChecked();
    await expect(pagina.getByLabel('Observações · Vestuário')).toHaveValue(
      'Confirmar na próxima visita',
    );
    await expect(pagina.getByLabel('Fonte da avaliação')).toHaveValue('Equipe fictícia');
    await expect(pagina.getByRole('textbox', { name: 'Data da avaliação' })).toHaveValue(
      '28/02/2026',
    );
    console.log('AUTONOMIA_GRAVADA_E_REABERTA_OK');
    return gravada;
  } finally {
    await avaliacao.close();
  }
}
