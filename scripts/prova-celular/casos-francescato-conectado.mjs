import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const compartilhado = new URL(
  '../../docs/auditoria-visual-2026-12/evidencias-fatia-1/autorizacao-integrada/prova-conectada.mjs',
  import.meta.url,
).href;

function semearEtapas({ semente, literal, usuario, caso }) {
  const admin = literal(usuario(1));
  for (const [numero, etapa] of [
    [1, 'diagnostico'],
    [3, 'monitoramento'],
  ]) {
    const transicao = crypto.randomUUID();
    const evento = crypto.randomUUID();
    const paciente = literal(caso(numero));
    semente.push(
      `insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id) values (${literal(evento)}, ${admin}, 'api.etapas.registrar', 'paciente', ${paciente}, 'permitido', gen_random_uuid());`,
      `insert into cadastro.etapa_caso_transicao (id, paciente_id, versao, etapa, ator_usuario_id, chave_idempotencia, digest_entrada, auditoria_id) values (${literal(transicao)}, ${paciente}, 1, ${literal(etapa)}, ${admin}, ${literal(transicao)}, repeat('a', 43), ${literal(evento)});`,
    );
  }
  const eventoAcomp = literal(crypto.randomUUID());
  semente.push(
    `insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id) values (${eventoAcomp}, ${admin}, 'api.editar_paciente', 'paciente', ${literal(caso(1))}, 'permitido', gen_random_uuid());`,
    `insert into cadastro.acompanhamento_caso (id, paciente_id, versao, situacao, auditoria_id, ator_usuario_id) values (gen_random_uuid(), ${literal(caso(1))}, 1, 'ativo', ${eventoAcomp}, ${admin});`,
    "update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.etapas_caso.ativo';",
  );
}

async function testarIntegracao({
  assert,
  chromium,
  expect,
  fase,
  emitir,
  origem,
  loginHttp,
  http,
  abrir,
  provarFamilia,
  caso,
  autorizados,
  revogar,
  linha,
  total,
  vinculo,
  respostaDe,
  resumo,
  sql,
  literal,
}) {
  const listaRica = '/api/pacientes/casos';
  const distribuir = '/api/carteira/distribuicao-etapas';

  const auditarRecorte = process.env.FFCM_PROVA_RECORTE_AUDITORIA === '1';
  const provarFlagRpc = process.env.FFCM_PROVA_FLAG_RPC_ETAPAS === '1';
  let permitidasComRecorte = 0;
  let recusasSemRecorte = 0;
  function conferirEvento(requestId, status) {
    const linha = sql(
      `select jsonb_build_object('resultado', e.resultado, 'quantidade', r.quantidade, 'hash_corresponde', r.hash_ids = (select sha256(convert_to(coalesce(string_agg(id::text, ',' order by id), ''), 'UTF8')) from cadastro.paciente)) from auditoria.evento e left join auditoria.etapas_recorte_leitura r on r.evento_id = e.id where e.acao = 'api.etapas.distribuicao' and e.request_id = ${literal(requestId)};`,
    );
    const evento = JSON.parse(linha);
    if (status === 200) {
      assert.deepEqual(evento, { resultado: 'permitido', quantidade: 28, hash_corresponde: true });
      permitidasComRecorte += 1;
    } else {
      assert.deepEqual(evento, { resultado: 'negado', quantidade: null, hash_corresponde: null });
      recusasSemRecorte += 1;
    }
  }

  async function pedir(caminho, cabecalhos, status, consulta) {
    const post = consulta !== undefined;
    const resposta = await fetch(origem + caminho, {
      method: post ? 'POST' : 'GET',
      headers: post
        ? { ...cabecalhos, origin: origem, 'content-type': 'application/json' }
        : cabecalhos,
      ...(post ? { body: JSON.stringify(consulta) } : {}),
      redirect: 'error',
    });
    assert.equal(resposta.status, status);
    const { dados, erro, request_id: requestId } = await resposta.json();
    if (status !== 200) {
      assert.equal(
        erro?.codigo,
        {
          401: 'nao_autenticado',
          403: 'sem_permissao',
          404: 'nao_encontrado',
          422: 'entrada_invalida',
        }[status],
      );
      assert.equal(dados, undefined);
    }
    if (auditarRecorte && caminho === distribuir && [200, 403].includes(status))
      conferirEvento(requestId, status);
    return dados;
  }

  await fase('HTTP | sem sessão, lista e distribuição em 401 sem dados', async () => {
    await pedir(listaRica, {}, 422, {});
    await pedir(distribuir, {}, 401);
    const semCookie = { 'x-sessao': crypto.randomUUID(), 'x-fluxo': 'AAAAAAAAAAAAAAAAAAAAAA' };
    await pedir(listaRica, semCookie, 401, {});
    await pedir(distribuir, semCookie, 401);
  });

  const adminHttp = await loginHttp(1);
  const proHttp = await loginHttp(3);
  const familiaHttp = await loginHttp(6);
  await fase(
    'HTTP | profissional: cursor, busca autorizada, caso alheio ausente e dois 403',
    async () => {
      const primeira = await pedir(listaRica, proHttp, 200, { limite: 20 });
      assert.equal(primeira.itens.length, 20);
      assert.ok(primeira.proximo_cursor);
      const ids = new Set(primeira.itens.map(({ id }) => id));
      const alvo = autorizados.find((n) => !ids.has(caso(n)));
      assert.ok(alvo);
      const proxima = await pedir(listaRica, proHttp, 200, {
        limite: 20,
        cursor: primeira.proximo_cursor,
      });
      assert.equal(proxima.itens.length, 7);
      assert.equal(proxima.proximo_cursor, null);
      assert.ok(proxima.itens.every(({ id }) => !ids.has(id) && id !== caso(3)));
      const busca = await pedir(listaRica, proHttp, 200, { busca: `Caso Ficticio ${alvo}` });
      assert.deepEqual(
        busca.itens.map(({ id }) => id),
        [caso(alvo)],
      );
      assert.ok(/^CASO-[0-9]{4,19}$/.test(busca.itens[0].codigo));
      assert.ok(!Object.hasOwn(busca.itens[0], 'responsavel_nome'));
      assert.ok(!Object.hasOwn(busca.itens[0], 'situacao'));
      const alheio = await pedir(listaRica, proHttp, 200, { busca: 'Caso Ficticio 3' });
      assert.deepEqual(alheio.itens, []);
      await pedir(listaRica, proHttp, 403, { filtros: { situacao: 'ativo' } });
      await pedir(distribuir, proHttp, 403);
    },
  );

  const conferirDist = (distribuicao) => {
    assert.equal(distribuicao.total, 28);
    assert.equal(distribuicao.sem_etapa, 26);
    assert.deepEqual(
      distribuicao.etapas.map(({ quantidade }) => quantidade),
      [1, 0, 0, 0, 1],
    );
  };
  await fase(
    'HTTP | admin: etapa projetada na busca e distribuição integral 28 = 26 + 1 + 1',
    async () => {
      conferirDist(await pedir(distribuir, adminHttp, 200));
      const recorte = await pedir(listaRica, adminHttp, 200, {
        busca: 'Caso Ficticio 1',
        filtros: { situacao: 'ativo' },
      });
      assert.deepEqual(
        recorte.itens.map(({ id, etapa, situacao }) => [id, etapa, situacao]),
        [[caso(1), 'diagnostico', 'ativo']],
      );
      conferirDist(await pedir(distribuir, adminHttp, 200));
    },
  );

  if (provarFlagRpc) {
    await fase(
      'HTTP + SQL | flag real de Etapas fecha distribuição em 404 e omite só etapa na lista',
      async () => {
        const filtrarCasoAtivo = { busca: 'Caso Ficticio 1', filtros: { situacao: 'ativo' } };
        const totalAuditoriaEtapas = () =>
          sql("select count(*) from auditoria.evento where acao like 'api.etapas.%';");
        const definirFlag = (valor) =>
          sql(
            `update identidade.configuracao_sistema set valor = ${literal(String(valor))}::jsonb where chave = 'ffcm.etapas_caso.ativo' returning valor;`,
          );
        const totalAntes = totalAuditoriaEtapas();
        try {
          assert.equal(definirFlag(false), 'false');
          await pedir(distribuir, adminHttp, 404);
          const paginaFechada = await pedir(listaRica, adminHttp, 200, filtrarCasoAtivo);
          assert.equal(paginaFechada.itens.length, 1);
          const [item] = paginaFechada.itens;
          assert.equal(item.id, caso(1));
          assert.equal(item.situacao, 'ativo');
          assert.ok(!Object.hasOwn(item, 'etapa'));
          assert.equal(item.proxima_acao, null);
          assert.ok(!Object.hasOwn(item, 'proxima_acao_estado'));
          assert.equal(totalAuditoriaEtapas(), totalAntes);
        } finally {
          assert.equal(definirFlag(true), 'true');
        }
        const paginaAberta = await pedir(listaRica, adminHttp, 200, filtrarCasoAtivo);
        assert.equal(paginaAberta.itens[0].etapa, 'diagnostico');
      },
    );
  }

  await fase('HTTP | família: 403 na lista rica e na distribuição com sessão válida', async () => {
    assert.equal((await http('/api/familiar/pacientes', familiaHttp, 200)).itens.length, 2);
    await pedir(listaRica, familiaHttp, 403, {});
    await pedir(distribuir, familiaHttp, 403);
  });

  const navegador = await chromium.launch();
  try {
    const irCasos = (pagina) => pagina.locator('#home-view a[href="#carteira"]').first().click();

    await fase(
      'Chromium | admin: distribuição 28, filtro leva a zero linhas e total integral permanece',
      async () => {
        const { pagina, contexto, erros } = await abrir(navegador, 1);
        try {
          const consulta = respostaDe(pagina, distribuir);
          await irCasos(pagina);
          const resposta = await consulta;
          assert.equal(resposta.status(), 200);
          conferirDist((await resposta.json()).dados);
          const area = pagina.locator('#lista-view');
          const painel = area.getByRole('region', { name: /Distribuição por etapa/i });
          await expect(painel.getByText('28', { exact: true })).toBeVisible();
          await expect(
            area.getByRole('columnheader', { name: 'Responsável', exact: true }),
          ).toBeVisible();
          await expect(
            area.locator('tbody').getByText('Situação', { exact: true }).first(),
          ).toBeVisible();
          await expect(pagina.locator(linha)).toHaveCount(20);
          await area.locator('summary:visible').click();
          await area.getByLabel('Pendências', { exact: true }).selectOption('abertas');
          await expect(pagina.locator(linha)).toHaveCount(0);
          await expect(area.getByText(/^Nenhuma pessoa nesta página/)).toBeVisible();
          await expect(painel.getByText('28', { exact: true })).toBeVisible();
          assert.deepEqual(erros, []);
        } finally {
          await contexto.close();
        }
      },
    );

    const pedidos = [];
    const { contexto, pagina, erros } = await abrir(navegador, 3, pedidos);
    let alvo;
    let cookies;
    const area = pagina.locator('#lista-view');
    const busca = area.getByRole('form', { name: 'Busca na carteira' }).getByRole('searchbox');
    await fase(
      'Chromium | profissional: busca real após Enter fora da página 1, sem distribuição',
      async () => {
        await expect(total(pagina, 'home-view')).toHaveText('27');
        assert.ok(!pedidos.includes(listaRica) && !pedidos.includes(distribuir));
        const inicial = respostaDe(pagina, listaRica);
        await irCasos(pagina);
        const resposta = await inicial;
        assert.equal(resposta.request().method(), 'POST');
        assert.equal(resposta.status(), 200);
        const ids = new Set((await resposta.json()).dados.itens.map(({ id }) => id));
        alvo = autorizados.find((n) => !ids.has(caso(n)));
        assert.ok(alvo);
        await expect(pagina.locator(linha)).toHaveCount(20);
        await expect(total(pagina, 'lista-view')).toHaveText('27');
        await expect(area.getByRole('region', { name: /Distribuição por etapa/i })).toHaveCount(0);
        await expect(
          area.getByRole('columnheader', { name: 'Responsável', exact: true }),
        ).toHaveCount(0);
        await expect(area.locator('tbody').getByText('Situação', { exact: true })).toHaveCount(0);
        const antes = pedidos.filter((p) => p === listaRica).length;
        await busca.fill(`Caso Ficticio ${alvo}`);
        await expect(pagina.locator(linha)).toHaveCount(20);
        assert.equal(pedidos.filter((p) => p === listaRica).length, antes);
        const consulta = respostaDe(pagina, listaRica);
        await busca.press('Enter');
        const filtrada = await consulta;
        assert.equal(filtrada.status(), 200);
        assert.equal(filtrada.request().postDataJSON().busca, `Caso Ficticio ${alvo}`);
        assert.equal(new URL(filtrada.url()).search, '');
        await expect(pagina.locator(linha)).toHaveCount(1);
        await expect(pagina.locator(linha).first()).toContainText(`Caso Fictício ${alvo}`);
        await expect(total(pagina, 'lista-view')).toHaveText('27');
      },
    );

    await fase(
      'Chromium | revogação na aba: vínculo 403, Ficha retirada, mesmo cookie e total 26',
      async () => {
        const offset = pedidos.length;
        await pagina.locator(linha).first().click();
        await expect(pagina.locator('#ficha-view')).toBeVisible();
        assert.ok(
          !pedidos.slice(offset).includes(listaRica) && !pedidos.slice(offset).includes(distribuir),
        );
        cookies = await contexto.cookies(origem);
        const sid = await pagina.evaluate(() => sessionStorage.getItem('sessao-interno'));
        revogar(alvo);
        const sessao = respostaDe(pagina, '/api/sessao');
        const vinculoNegado = respostaDe(pagina, vinculo(alvo));
        const neutra = await pagina.evaluate(() => {
          document.dispatchEvent(new Event('visibilitychange'));
          return document.querySelector('#ficha-view').getClientRects().length === 0;
        });
        assert.ok(neutra);
        const [s, v] = await Promise.all([sessao, vinculoNegado]);
        assert.equal(s.status(), 200);
        assert.equal((await s.json()).dados.session_id, sid);
        assert.equal(v.status(), 403);
        const recusa = await v.json();
        assert.equal(recusa.erro.codigo, 'sem_permissao');
        assert.equal(recusa.dados, undefined);
        assert.deepEqual(await contexto.cookies(origem), cookies);
        await pagina.waitForURL('**/#carteira');
        await expect(pagina.locator('#ficha-view')).toBeHidden();
        await expect(area.getByText(`Caso Fictício ${alvo}`, { exact: true })).toHaveCount(0);
        await expect(total(pagina, 'lista-view')).toHaveText('26');
        assert.ok(!pedidos.includes(distribuir));
        assert.deepEqual(erros, []);
      },
    );

    await fase(
      'HTTP após revogar | busca profissional vazia e resumo 26, admin conserva total 28',
      async () => {
        const posterior = await pedir(listaRica, proHttp, 200, { busca: `Caso Ficticio ${alvo}` });
        assert.deepEqual(posterior.itens, []);
        await http(vinculo(alvo), proHttp, 403);
        assert.equal((await http(resumo, proHttp, 200)).total_casos, 26);
        conferirDist(await pedir(distribuir, adminHttp, 200));
      },
    );

    await fase('Chromium | 401 da sessão após retirar cookie oculta a área protegida', async () => {
      await contexto.clearCookies();
      const consulta = respostaDe(pagina, '/api/sessao');
      await pagina.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      const resposta = await consulta;
      assert.equal(resposta.status(), 401);
      await expect(pagina.locator('#login-view')).toBeVisible();
      await expect(area).toBeHidden();
      await contexto.close();
    });

    await fase(
      'Chromium | família dedicada: zero POST de lista rica e zero GET de distribuição',
      () =>
        provarFamilia(navegador, 7, [
          '/api/auth/familiar',
          '/api/familiar/pacientes',
          '/api/familiar/sessao',
        ]),
    );
    await fase(
      'Chromium | família gerenciada: zero POST de lista rica e zero GET de distribuição',
      () =>
        provarFamilia(navegador, 6, [
          '/api/auth/interno',
          '/api/familiar/pacientes',
          '/api/sessao',
        ]),
    );
    if (auditarRecorte) {
      assert.equal(permitidasComRecorte, 3);
      assert.equal(recusasSemRecorte, 2);
      emitir(
        'SQL conectado | três distribuições permitidas têm quantidade 28 e digest do conjunto; duas recusas sem recorte',
      );
    }
    emitir(`Chromium ${navegador.version()}`);
  } finally {
    await navegador.close();
  }
}

const recortes = [
  [
    'try {\n  sql(semente.join',
    `${semearEtapas.toString()}\nsemearEtapas({ semente, literal, usuario, caso });\ntry {\n  sql(semente.join`,
  ],
  [
    "    if (modo === 'http') await provarHttp();\n    else await provarChromium();",
    `${testarIntegracao.toString()}\n    await testarIntegracao({ assert, chromium, expect, fase, emitir, origem, loginHttp, http, abrir, provarFamilia, caso, autorizados, revogar, linha, total, vinculo, respostaDe, resumo, sql, literal });`,
  ],
];
const gancho = registerHooks({
  load(url, contexto, carregar) {
    const resultado = carregar(url, contexto);
    if (url !== compartilhado) return resultado;
    let fonte = Buffer.from(resultado.source).toString('utf8');
    for (const [original, alteracao] of recortes) {
      assert.equal(fonte.split(original).length, 2, 'O roteiro do laboratório mudou.');
      fonte = fonte.replace(original, alteracao);
    }
    return { ...resultado, source: fonte };
  },
});
try {
  await import(compartilhado);
} finally {
  gancho.deregister();
}
