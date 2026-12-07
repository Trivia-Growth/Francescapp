import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const laboratorio = new URL(
  '../../docs/auditoria-visual-2026-12/evidencias-fatia-1/autorizacao-integrada/prova-conectada.mjs',
  import.meta.url,
).href;

async function semearDetalhe({ semente, cifra, usuario, caso, literal, envelope }) {
  const evento = literal(crypto.randomUUID());
  const admin = literal(usuario(1));
  const cm = literal(usuario(4));
  const paciente = literal(caso(1));
  semente.push(
    `insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado) values(gen_random_uuid(),${paciente},${cm},${admin},${envelope});`,
    `insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id) values(${evento},${admin},'api.editar_paciente','paciente',${paciente},'permitido',gen_random_uuid());`,
    `insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id) values(gen_random_uuid(),${paciente},1,'ativo',${cm},${evento},${admin});`,
    `insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao,versao)
    values (gen_random_uuid(),'ffcm.plano.ativo','true','booleano','Plano fictício','servidor',1)
    on conflict (chave) do update set valor='true';`,
    "update identidade.configuracao_sistema set valor='true' where chave='ffcm.etapas_caso.ativo';",
  );
  for (const [estado, visibilidade] of [
    ['atingido', 'publica'],
    ['em andamento', 'interna'],
  ]) {
    const objetivoId = crypto.randomUUID();
    const registroId = crypto.randomUUID();
    const conteudo = {
      objetivo: {
        descricao: `Objetivo fictício ${visibilidade}`,
        area: 'Rotina',
        responsavel: 'Equipe fictícia',
        situacaoInicial: 'Em avaliação',
        observacaoProgresso: 'Acompanhamento fictício',
        dataRevisao: '2026-12-09',
        estado,
      },
      ator_usuario_id: usuario(1),
      data: '2026-12-01T12:00:00.000Z',
    };
    const cifrado = await cifra.cifrar(JSON.stringify(conteudo), {
      tabela: 'cadastro.objetivo_cuidado_versao',
      paciente_id: caso(1),
      objetivo_id: objetivoId,
      registro_id: registroId,
      versao: 1,
      campo: 'conteudo',
      formato: 1,
    });
    semente.push(
      `insert into cadastro.objetivo_cuidado(id,paciente_id) values(${literal(objetivoId)},${paciente});`,
      `insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,conteudo_cifrado,criado_por_usuario_id,visibilidade) values(${literal(registroId)},${literal(objetivoId)},1,${literal(JSON.stringify(cifrado))}::jsonb,${admin},${literal(visibilidade)});`,
    );
  }
}

async function provarDetalhe({
  assert,
  chromium,
  expect,
  origem,
  fase,
  emitir,
  sql,
  literal,
  caso,
  usuario,
  envelope,
  loginHttp,
  abrir,
}) {
  const etapa = (n) => `/api/casos/${caso(n)}/etapa`;
  const historico = (n) => `${etapa(n)}/historico`;
  const andamento = (n) => `/api/casos/${caso(n)}/andamento`;
  const erros = {
    401: 'nao_autenticado',
    403: 'sem_permissao',
    404: 'nao_encontrado',
    409: 'conflito_versao',
  };
  const provarCiclo = process.env.FFCM_PROVA_DETALHE_CICLO === '1';
  const motivo = 'Mudança fictícia com confirmação interrompida.';
  const comando = (valor, versao_esperada) => ({ etapa: valor, versao_esperada, motivo });

  async function pedir(rota, cabecalhos, status, corpo, chave = crypto.randomUUID()) {
    const resposta = await fetch(origem + rota, {
      method: corpo ? 'POST' : 'GET',
      headers: corpo
        ? {
            ...cabecalhos,
            origin: origem,
            'content-type': 'application/json',
            'x-chave-idempotencia': chave,
          }
        : cabecalhos,
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
      redirect: 'error',
    });
    assert.equal(resposta.status, status, rota.replace(/[a-f\d-]{36}/gi, ':id'));
    const { dados, erro } = await resposta.json();
    if (status !== 200) {
      assert.equal(erro?.codigo, erros[status]);
      assert.equal(dados, undefined);
    }
    return dados;
  }

  const definirFlag = (valor) =>
    sql(
      `update identidade.configuracao_sistema set valor=${literal(String(valor))}::jsonb where chave='ffcm.etapas_caso.ativo' returning valor;`,
    );
  const transicoes = (n) =>
    JSON.parse(
      sql(`
    select jsonb_build_object(
      'transicoes', count(*),
      'auditoria_permitida', count(*) filter (where e.acao='api.etapas.registrar' and e.resultado='permitido')
    ) from cadastro.etapa_caso_transicao t join auditoria.evento e on e.id=t.auditoria_id
    where t.paciente_id=${literal(caso(n))};
  `),
    );
  const auditoriasDoCm = () =>
    Number(
      sql(`select count(*) from auditoria.evento where ator_usuario_id=${literal(usuario(4))}
        and objeto_id=${literal(caso(1))} and acao='api.etapas.registrar' and resultado='permitido';`),
    );
  async function mudarVisibilidade(pagina, ocultar) {
    await pagina.evaluate((oculta) => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: oculta });
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: oculta ? 'hidden' : 'visible',
      });
      document.dispatchEvent(new Event('visibilitychange'));
    }, ocultar);
  }

  const admin = await loginHttp(1);
  const profissional = await loginHttp(3);
  const cm = await loginHttp(4);
  const familia = await loginHttp(6);

  await fase(
    'HTTP | etapa legada v0, andamento real 1/2, 401 sem sessão e flag fechada em 404',
    async () => {
      await pedir(etapa(1), {}, 401);
      await pedir(andamento(1), {}, 401);
      const legado = await pedir(etapa(1), admin, 200);
      assert.equal(legado.etapa, null);
      assert.equal(legado.versao, 0);
      assert.equal(legado.pode_alterar, true);
      assert.ok(Array.isArray(legado.motivos_atencao));
      assert.deepEqual(await pedir(andamento(1), profissional, 200), {
        andamento: { concluidos: 1, total: 2 },
      });
      assert.deepEqual(await pedir(andamento(2), admin, 200), { andamento: null });
      try {
        assert.equal(definirFlag(false), 'false');
        await pedir(etapa(1), admin, 404);
        await pedir(andamento(1), admin, 404);
        await pedir(historico(1), admin, 404);
        await pedir(etapa(1), admin, 404, comando('diagnostico', 0));
      } finally {
        assert.equal(definirFlag(true), 'true');
      }
      assert.deepEqual(transicoes(1), { transicoes: 0, auditoria_permitida: 0 });
    },
  );

  await fase(
    'HTTP | profissional lê sem editar, CM vinculado pode editar, outro caso e família têm limite de audiência',
    async () => {
      assert.equal((await pedir(etapa(1), profissional, 200)).pode_alterar, false);
      assert.equal((await pedir(etapa(1), cm, 200)).pode_alterar, true);
      await pedir(etapa(1), profissional, 403, comando('diagnostico', 0));
      await pedir(etapa(3), profissional, 403);
      await pedir(andamento(3), profissional, 403);
      await pedir(etapa(2), cm, 403, comando('diagnostico', 0));
      await pedir(historico(2), cm, 403);
      assert.deepEqual(await pedir(etapa(1), familia, 200), { etapa: null });
      await pedir(andamento(1), familia, 403);
      await pedir(historico(1), familia, 403);
      await pedir(etapa(1), familia, 403, comando('diagnostico', 0));
      assert.deepEqual(transicoes(1), { transicoes: 0, auditoria_permitida: 0 });
    },
  );

  await fase(
    'HTTP + SQL | administrador grava uma transição autorizada em outro caso',
    async () => {
      assert.deepEqual(await pedir(etapa(2), admin, 200, comando('planejamento', 0)), {
        etapa: 'planejamento',
        versao: 1,
      });
      assert.deepEqual(transicoes(2), { transicoes: 1, auditoria_permitida: 1 });
    },
  );

  const navegador = await chromium.launch();
  try {
    await fase(
      'Chromium + HTTP + SQL | CM salva, resposta é descartada após o commit e replay preserva chave, corpo, versão e auditoria',
      async () => {
        const pedidos = [];
        const { pagina, contexto, erros: errosPagina } = await abrir(navegador, 4, pedidos);
        const intencoes = [];
        const liberarVinculoDaFonte = Promise.withResolvers();
        try {
          await pagina.goto(`${origem}/#paciente/${caso(1)}/visao`);
          const secao = pagina.getByRole('region', { name: 'Etapa atual' });
          const alterar = secao.getByRole('button', { name: 'Alterar etapa', exact: true });
          await expect(alterar).toBeVisible();
          await expect(secao.getByText('Sem etapa registrada.')).toBeVisible();
          assert.ok(!pedidos.includes(historico(1)));
          const blocoAndamento = pagina.getByRole('region', { name: 'Andamento do plano' });
          const progressoAnterior = '1 de 2 objetivos vigentes atingidos';
          const blocoHistorico = pagina.getByRole('region', { name: 'Histórico de etapas' });
          if (provarCiclo) {
            await expect(blocoAndamento.getByText(progressoAnterior)).toBeVisible();
            await pagina.getByRole('button', { name: 'Ver histórico de etapas' }).click();
            await expect(
              blocoHistorico.getByText('Nenhuma mudança de etapa registrada.'),
            ).toBeVisible();
          }
          await pagina.route(`**${etapa(1)}`, async (rota) => {
            const req = rota.request();
            if (req.method() !== 'POST') return rota.continue();
            const headers = await req.allHeaders();
            intencoes.push({ chave: headers['x-chave-idempotencia'], corpo: req.postDataJSON() });
            const resposta = await rota.fetch();
            if (intencoes.length === 1) {
              intencoes[0].statusReal = resposta.status();
              intencoes[0].dadosReais = (await resposta.json()).dados;
              return rota.abort('failed');
            }
            await rota.fulfill({ response: resposta });
          });
          await alterar.click();
          await secao.getByLabel('Nova etapa').selectOption('diagnostico');
          await secao.getByLabel('Motivo (opcional)').fill(motivo);
          await secao.getByRole('button', { name: 'Salvar etapa' }).click();
          const repetir = secao.getByRole('button', { name: 'Conferir a mesma solicitação' });
          await expect(repetir).toBeVisible();
          assert.equal(intencoes[0].statusReal, 200);
          assert.deepEqual(intencoes[0].dadosReais, { etapa: 'diagnostico', versao: 1 });
          assert.deepEqual(transicoes(1), { transicoes: 1, auditoria_permitida: 1 });
          if (provarCiclo) {
            assert.equal(auditoriasDoCm(), 1);
            await mudarVisibilidade(pagina, true);
            await expect(repetir).toHaveCount(0);
            await expect(blocoAndamento.getByText(progressoAnterior)).toHaveCount(0);
            await expect(blocoHistorico).toHaveCount(0);

            const endpointVinculo = `${origem}/api/pacientes/${caso(1)}/vinculo`;
            let consultasVinculo = 0;
            let statusVinculoDaFonte;
            await pagina.route(endpointVinculo, async (rota) => {
              consultasVinculo++;
              if (consultasVinculo === 1) return rota.continue();
              const resposta = await rota.fetch();
              statusVinculoDaFonte = resposta.status();
              await liberarVinculoDaFonte.promise;
              await rota.fulfill({ response: resposta });
            });
            await pagina.route(origem + andamento(1), (rota) =>
              rota.fulfill({
                status: 403,
                json: {
                  erro: { codigo: 'sem_permissao', mensagem: 'Acesso não permitido.' },
                  request_id: crypto.randomUUID(),
                },
              }),
            );
            const observarGet = (url) =>
              pagina.waitForResponse((r) => r.url() === url && r.request().method() === 'GET');
            const confirmacoes = [
              observarGet(`${origem}/api/sessao`),
              observarGet(endpointVinculo),
              observarGet(origem + etapa(1)),
            ];
            const cookies = await contexto.cookies(origem);
            await mudarVisibilidade(pagina, false);
            const [sessaoConfirmada, vinculoConfirmado, etapaConfirmada] =
              await Promise.all(confirmacoes);
            assert.deepEqual(
              [sessaoConfirmada, vinculoConfirmado, etapaConfirmada].map((r) => r.status()),
              [200, 200, 200],
            );
            const { dados: etapaAtual } = await etapaConfirmada.json();
            assert.equal(etapaAtual.versao, 1);
            assert.equal(etapaAtual.pode_alterar, true);
            assert.deepEqual(await contexto.cookies(origem), cookies);
            await expect.poll(() => statusVinculoDaFonte).toBe(200);
            await expect(repetir).toBeEnabled();
            await expect(secao.getByLabel('Motivo (opcional)')).toHaveValue(motivo);
            await expect(blocoAndamento.getByText(progressoAnterior)).toHaveCount(0);
            await expect(blocoHistorico).toHaveCount(0);
            assert.equal(intencoes.length, 1);
            emitir(
              'Chromium + HTTP | aba oculta e reexibida por evento de visibilidade, sessão/vínculo/Etapa 200 e nenhuma tentativa automática',
            );
            emitir(
              'Chromium | Andamento recebeu 403 simulado, vínculo real da fonte ficou retido e editor voltou sem o andamento antigo ou histórico aberto',
            );
            liberarVinculoDaFonte.resolve();
            await expect(
              blocoAndamento.getByText('Esta área não está disponível para o seu acesso.'),
            ).toBeVisible();
          }
          const depois = pagina.waitForResponse(
            (r) => r.url() === origem + etapa(1) && r.request().method() === 'POST',
          );
          await repetir.click();
          const replay = await depois;
          assert.equal(replay.status(), 200);
          assert.deepEqual((await replay.json()).dados, intencoes[0].dadosReais);
          assert.equal(intencoes.length, 2);
          assert.ok(intencoes[0].chave);
          assert.equal(intencoes[0].chave, intencoes[1].chave);
          assert.deepEqual(intencoes[1].corpo, intencoes[0].corpo);
          assert.deepEqual(transicoes(1), { transicoes: 1, auditoria_permitida: 1 });
          if (provarCiclo) {
            assert.equal(auditoriasDoCm(), 2);
            emitir(
              'SQL | uma transição ligada à auditoria original e dois eventos permitidos de solicitação conforme contrato de replay',
            );
          }
          await expect(secao.getByText('Diagnóstico', { exact: true })).toBeVisible();
          await pagina.getByRole('button', { name: 'Ver histórico de etapas' }).click();
          await expect(
            pagina.getByRole('region', { name: 'Histórico de etapas' }).getByText(motivo),
          ).toBeVisible();
          assert.deepEqual(errosPagina, []);
        } finally {
          liberarVinculoDaFonte.resolve();
          await contexto.close();
        }
      },
    );

    await fase(
      'HTTP + SQL | nova intenção em versão antiga retorna 409 e revogar o CM retira leitura e escrita',
      async () => {
        await pedir(etapa(1), cm, 409, comando('coordenacao', 0));
        assert.deepEqual(transicoes(1), { transicoes: 1, auditoria_permitida: 1 });
        const dados = await pedir(historico(1), admin, 200);
        assert.equal(dados.itens.length, 1);
        assert.equal(dados.itens[0].versao, 1);
        assert.equal(dados.itens[0].motivo, motivo);
        assert.deepEqual(await pedir(etapa(1), familia, 200), { etapa: 'diagnostico' });
        assert.equal(
          sql(`
        update cadastro.acesso_paciente set revogada_em=clock_timestamp(),
          revogado_por_usuario_id=${literal(usuario(1))}, motivo_revogacao_cifrado=${envelope}, versao=versao+1
        where paciente_id=${literal(caso(1))} and usuario_id=${literal(usuario(4))} and revogada_em is null
        returning 1;`),
          '1',
        );
        await pedir('/api/sessao', cm, 200);
        await pedir(etapa(1), cm, 403);
        await pedir(etapa(1), cm, 403, comando('coordenacao', 1));
        await pedir(historico(1), cm, 403);
        await pedir(andamento(1), cm, 403);
        assert.deepEqual(transicoes(1), { transicoes: 1, auditoria_permitida: 1 });
      },
    );
    emitir(`Chromium ${navegador.version()}`);
  } finally {
    await navegador.close();
  }
}

async function provarNavegacao({
  assert,
  chromium,
  expect,
  fase,
  emitir,
  abrir,
  caso,
  numeros,
  revogar,
  respostaDe,
  vinculo,
  linha,
}) {
  const navegador = await chromium.launch();
  try {
    await fase(
      'Chromium | Carteira, Ficha do vínculo, Voltar com foco e revogação na mesma sessão',
      async () => {
        const { pagina, contexto, erros } = await abrir(navegador, 3);
        try {
          const ficha = pagina.locator('#ficha-view');
          const consultaRica =
            process.env.FFCM_LISTA_CASOS_RICA === 'true'
              ? respostaDe(pagina, '/api/pacientes/casos')
              : undefined;
          await pagina.locator('#home-view a[href="#carteira"]').first().click();
          if (consultaRica) {
            const resposta = await consultaRica;
            assert.equal(resposta.request().method(), 'POST');
            assert.equal(resposta.status(), 200);
            await expect(pagina.getByText('Busca em toda a carteira autorizada.')).toBeVisible();
            emitir('HTTP + Chromium | Carteira rica ON abriu com POST autorizado 200');
          }
          const primeira = pagina.locator(linha).first();
          await expect(primeira).toBeVisible();
          const id = await primeira.getAttribute('data-paciente-id');
          const alvo = numeros.find((n) => caso(n) === id);
          assert.ok(alvo && alvo !== 3);
          const pessoa = pagina.locator(linha).and(pagina.locator(`[data-paciente-id="${id}"]`));
          const etapa = `/api/casos/${id}/etapa`;
          const leuEtapa = respostaDe(pagina, etapa);
          await pessoa.press('Enter');
          await pagina.waitForURL('**/visao');
          assert.equal((await leuEtapa).status(), 200);
          await expect(ficha.getByRole('region', { name: 'Etapa atual' })).toBeVisible();
          await pagina.locator('#ficha-voltar').press('Enter');
          await expect(pessoa).toBeFocused();
          await pessoa.press('Enter');
          await expect(ficha).toBeVisible();
          const cookies = await contexto.cookies();
          const sessao = respostaDe(pagina, '/api/sessao');
          const acesso = respostaDe(pagina, vinculo(alvo));
          revogar(alvo);
          await pagina.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
          assert.equal((await sessao).status(), 200);
          assert.equal((await acesso).status(), 403);
          assert.deepEqual(await contexto.cookies(), cookies);
          await expect(ficha).toBeHidden();
          await pagina.waitForURL('**/#carteira');
          await pagina.evaluate(
            (destino) => {
              location.hash = destino;
            },
            `#paciente/${caso(3)}/visao`,
          );
          await pagina.waitForURL('**/#carteira');
          await expect(ficha).toBeHidden();
          assert.deepEqual(erros, []);
        } finally {
          await contexto.close();
        }
      },
    );
    await fase(
      'Chromium | Ficha da família sem editor, histórico ou pedidos aos recursos internos de Etapas',
      async () => {
        const pedidos = [];
        const { pagina, contexto, erros } = await abrir(navegador, 6, pedidos);
        try {
          const ficha = pagina.locator('#ficha-view');
          if (!(await ficha.isVisible())) {
            await pagina.getByText('Caso Fictício 1', { exact: true }).first().click();
          }
          await expect(ficha).toBeVisible();
          await expect(
            ficha.getByRole('button', { name: 'Alterar etapa', exact: true }),
          ).toHaveCount(0);
          await expect(ficha.getByRole('button', { name: 'Ver histórico de etapas' })).toHaveCount(
            0,
          );
          assert.ok(
            !pedidos.some((p) => p.startsWith('/api/casos/') && /\/(etapa|andamento)/.test(p)),
          );
          assert.deepEqual(erros, []);
        } finally {
          await contexto.close();
        }
      },
    );
    emitir(`Chromium ${navegador.version()}`);
  } finally {
    await navegador.close();
  }
}

const adaptacoes = [
  ["  [3, 'profissional'],", "  [3, 'profissional'],\n  [4, 'case_manager'],"],
  [
    'const perfil = literal(funcao);',
    "const perfil = literal(funcao === 'case_manager' ? 'profissional' : funcao);",
  ],
  [
    'semente.push(\n  "update identidade.configuracao_sistema',
    `${semearDetalhe.toString()}\nawait semearDetalhe({ semente, cifra, usuario, caso, literal, envelope });\nsemente.push(\n  "update identidade.configuracao_sistema`,
  ],
  [
    "    if (modo === 'http') await provarHttp();\n    else await provarChromium();",
    `${provarDetalhe.toString()}\n${provarNavegacao.toString()}\n
if (process.env.FFCM_PROVA_DETALHE_NAVEGACAO !== '1')
  await provarDetalhe({ assert, chromium, expect, origem, fase, emitir, sql, literal, caso, usuario, envelope, loginHttp, abrir });
if (process.env.FFCM_PROVA_DETALHE_NAVEGACAO === '1' || process.env.FFCM_PROVA_DETALHE_CICLO === '1')
  await provarNavegacao({ assert, chromium, expect, fase, emitir, abrir, caso, numeros, revogar, respostaDe, vinculo, linha });`,
  ],
];

const gancho = registerHooks({
  load(url, contexto, carregar) {
    const resultado = carregar(url, contexto);
    if (url !== laboratorio) return resultado;
    let fonte = Buffer.from(resultado.source).toString('utf8');
    for (const [original, alteracao] of adaptacoes) {
      assert.equal(
        fonte.split(original).length,
        2,
        'O roteiro compartilhado do laboratório mudou.',
      );
      fonte = fonte.replace(original, alteracao);
    }
    return { ...resultado, source: fonte };
  },
});
try {
  await import(laboratorio);
} finally {
  gancho.deregister();
}
