import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const adaptador = new URL('./portal-familia-adaptador-local.mjs', import.meta.url).href;
const laboratorio = new URL(
  '../../docs/auditoria-visual-2026-12/evidencias-fatia-1/autorizacao-integrada/prova-conectada.mjs',
  import.meta.url,
).href;

async function semearPortal({ semente, cifra, usuario, caso, literal, envelope }) {
  const paciente = literal(caso(1));
  const admin = literal(usuario(1));
  const familiar = literal(usuario(7));
  const instante = "transaction_timestamp() - interval '1 day'";
  const ids = Object.fromEntries(
    [
      'documentoPublico',
      'documentoInterno',
      'diarioPublico',
      'diarioInterno',
      'relato',
      'devolutiva',
      'outroCaso',
    ].map((nome) => [nome, crypto.randomUUID()]),
  );
  for (const chave of [
    'ffcm.plano.ativo',
    'ffcm.orientacoes.ativo',
    'ffcm.documentos.ativo',
    'ffcm.diario.ativo',
  ]) {
    semente.push(`insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao,versao)
      values (gen_random_uuid(),${literal(chave)},'true','booleano','Fonte fictícia','servidor',1)
      on conflict (chave) do update set valor='true';`);
  }
  for (let i = 0; i < 21; i++) {
    const orientacao = literal(i === 20 ? ids.outroCaso : crypto.randomUUID());
    const alvo = i === 20 ? literal(caso(2)) : paciente;
    semente.push(
      `insert into cadastro.orientacao(id,paciente_id) values (${orientacao},${alvo});`,
      `insert into cadastro.orientacao_versao(id,orientacao_id,versao,situacao,visibilidade,criado_por_usuario_id,conteudo_cifrado,criado_em)
        values (gen_random_uuid(),${orientacao},1,'vigente','publica',${admin},${envelope},${instante});`,
    );
  }
  for (const [registro, audiencia] of [
    [ids.documentoPublico, 'equipe_e_familia'],
    [ids.documentoInterno, 'equipe'],
  ]) {
    const documento = literal(registro);
    semente.push(
      `insert into cadastro.documento_caso(id,paciente_id,criado_por_usuario_id) values (${documento},${paciente},${admin});`,
      `insert into cadastro.documento_caso_versao(id,documento_id,paciente_id,versao,categoria,audiencia,estado,conteudo_cifrado,criado_por_usuario_id,criado_em)
        values (gen_random_uuid(),${documento},${paciente},1,'Documento fictício',${literal(audiencia)},'disponivel',${envelope},${admin},${instante});`,
    );
  }
  for (const [registro, tipo, autor, audiencia, resposta] of [
    [ids.relato, 'relato_familiar', familiar, 'equipe', 'null'],
    [ids.diarioPublico, 'evolucao_profissional', admin, 'equipe_e_familia', 'null'],
    [ids.diarioInterno, 'evolucao_profissional', admin, 'equipe', 'null'],
    [ids.devolutiva, 'evolucao_profissional', admin, 'equipe_e_familia', literal(ids.relato)],
  ]) {
    const diario = literal(registro);
    semente.push(
      `insert into cadastro.diario_registro(id,paciente_id,tipo,autor_usuario_id) values(${diario},${paciente},${literal(tipo)},${autor});`,
      `insert into cadastro.diario_registro_versao(id,diario_registro_id,versao,estado,audiencia,responde_registro_id,conteudo_cifrado,criado_por_usuario_id,criado_em)
        values (gen_random_uuid(),${diario},1,'publicado',${literal(audiencia)},${resposta},${envelope},${autor},${instante});`,
    );
  }
  for (const versoes of [['publica'], ['publica', 'interna']]) {
    const objetivoId = crypto.randomUUID();
    semente.push(
      `insert into cadastro.objetivo_cuidado(id,paciente_id) values (${literal(objetivoId)},${paciente});`,
    );
    for (const [indice, visibilidade] of versoes.entries()) {
      const versao = indice + 1;
      const registroId = crypto.randomUUID();
      const conteudo = {
        objetivo: {
          descricao:
            versoes.length === 1
              ? 'Organizar uma rotina de leitura'
              : visibilidade === 'publica'
                ? 'Objetivo público de versão anterior'
                : 'Objetivo interno de prova',
          area: 'Rotina',
          responsavel: 'Equipe fictícia',
          situacaoInicial: 'Em avaliação',
          observacaoProgresso: 'Progresso fictício',
          dataRevisao: '2026-12-09',
          estado: 'em andamento',
        },
        ator_usuario_id: usuario(1),
        data: '2026-12-01T12:00:00.000Z',
      };
      const cifrado = await cifra.cifrar(JSON.stringify(conteudo), {
        tabela: 'cadastro.objetivo_cuidado_versao',
        paciente_id: caso(1),
        objetivo_id: objetivoId,
        registro_id: registroId,
        versao,
        campo: 'conteudo',
        formato: 1,
      });
      semente.push(
        `insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,versao_esperada,conteudo_cifrado,criado_por_usuario_id,visibilidade)
          values (${literal(registroId)},${literal(objetivoId)},${versao},${indice || 'null'},${literal(JSON.stringify(cifrado))}::jsonb,${admin},${literal(visibilidade)});`,
      );
    }
  }
  return ids;
}

async function provarPortal({
  assert,
  fase,
  emitir,
  origem,
  loginHttp,
  caso,
  usuario,
  sql,
  literal,
  envelope,
  ids,
}) {
  const vinculos = '/api/familiar/pacientes';
  const portal = (n) => `${vinculos}/${caso(n)}/portal`;
  const plano = `/api/pacientes/${caso(1)}/plano`;
  const codigos = {
    401: 'nao_autenticado',
    403: 'sem_permissao',
    404: 'nao_encontrado',
    422: 'entrada_invalida',
  };
  const consultasDoDiario = () => Number(sql('select count(*) from cadastro.diario_consulta;'));
  const marcas = () => Number(sql('select count(*) from cadastro.portal_familia_visto;'));
  const escritasAuditadas = () =>
    Number(
      sql(
        "select count(*) from auditoria.evento where acao='api.marcar_portal_familia_visto' and resultado='permitido';",
      ),
    );
  const ligar = (valor) =>
    sql(
      `update identidade.configuracao_sistema set valor=${literal(String(valor))}::jsonb where chave='ffcm.portal_familia.ativo' returning valor;`,
    );
  const consultasAntes = consultasDoDiario();

  async function pedir(caminho, cabecalhos, status, opcoes = {}) {
    const url = new URL(origem + caminho);
    for (const [nome, valor] of Object.entries(opcoes.params ?? {}))
      url.searchParams.set(nome, valor);
    const resposta = await fetch(url, {
      method: opcoes.metodo ?? 'GET',
      headers:
        opcoes.metodo === 'POST' ? { ...cabecalhos, origin: opcoes.origem ?? origem } : cabecalhos,
      redirect: 'error',
    });
    assert.equal(resposta.status, status, caminho.replace(/[a-f\d-]{36}/gi, ':id'));
    const { dados, erro } = await resposta.json();
    if (status !== 200) {
      assert.equal(erro?.codigo, codigos[status]);
      assert.equal(dados, undefined);
    }
    if (caminho.endsWith('/portal'))
      assert.equal(resposta.headers.get('cache-control'), 'private, no-store');
    return dados;
  }
  const marcar = (n, conta, corte, status = 200, origem = undefined) =>
    pedir(portal(n), conta, status, { metodo: 'POST', params: { corte }, origem });

  const dedicado = await loginHttp(7);
  const gerenciado = await loginHttp(6);
  const vazio = await loginHttp(5);
  const equipe = await loginHttp(3);

  await fase(
    'HTTP | Auth local dedicado e gerenciado, 0/1/2 vínculos e flag fechada em 404',
    async () => {
      assert.equal((await pedir(vinculos, vazio, 200)).itens.length, 0);
      assert.deepEqual(
        (await pedir(vinculos, dedicado, 200)).itens.map(({ id }) => id),
        [caso(1)],
      );
      assert.deepEqual(
        new Set((await pedir(vinculos, gerenciado, 200)).itens.map(({ id }) => id)),
        new Set([caso(1), caso(2)]),
      );
      await pedir(portal(1), gerenciado, 404);
      const dados = await pedir(plano, gerenciado, 200);
      if (process.env.FFCM_PROVA_PORTAL_PLANO_DEDICADO === '1') {
        const leituraDedicada = await pedir(plano, dedicado, 200);
        assert.deepEqual(leituraDedicada.itens, dados.itens);
        emitir('HTTP | Plano público retornou 200 para o familiar dedicado e gerenciado.');
      } else {
        await pedir(plano, dedicado, 401);
        emitir(
          'HTTP | Plano público 200 para o familiar gerenciado e 401 para a sessão dedicada em d6b41199.',
        );
      }
      assert.deepEqual(
        dados.itens.map(({ objetivo }) => objetivo.descricao),
        ['Organizar uma rotina de leitura'],
      );
      assert.equal(ligar(true), 'true');
      await pedir(portal(1), { ...gerenciado, cookie: '' }, 401);
      await pedir(portal(1), equipe, 403);
      await pedir(portal(1), vazio, 403);
      await pedir(portal(2), dedicado, 403);
      assert.equal(marcas(), 0);
    },
  );

  let corte;
  await fase(
    'HTTP + SQL | feed dedicado 20 + 3, cursor opaco e fontes autorizadas sem POST ou leitura auditada do Diário',
    async () => {
      const primeira = await pedir(portal(1), dedicado, 200);
      corte = primeira.corte;
      assert.equal(primeira.itens.length, 20);
      assert.deepEqual(primeira.equipe, []);
      assert.ok(primeira.proximo_cursor);
      const segunda = await pedir(portal(1), dedicado, 200, {
        params: { cursor: primeira.proximo_cursor },
      });
      assert.equal(segunda.itens.length, 3);
      assert.equal(segunda.proximo_cursor, null);
      assert.equal(Date.parse(segunda.corte), Date.parse(corte));
      const itens = [...primeira.itens, ...segunda.itens];
      const selecionados = new Set(itens.map(({ id }) => id));
      assert.equal(selecionados.size, 23);
      assert.ok(
        [ids.documentoPublico, ids.diarioPublico, ids.devolutiva].every((id) =>
          selecionados.has(id),
        ),
      );
      assert.ok(
        [ids.documentoInterno, ids.diarioInterno, ids.relato, ids.outroCaso].every(
          (id) => !selecionados.has(id),
        ),
      );
      assert.ok(
        itens.every(
          (item) => item.novo && Object.keys(item).sort().join(',') === 'id,novo,publicado_em,tipo',
        ),
      );
      await pedir(portal(1), gerenciado, 422, { params: { cursor: primeira.proximo_cursor } });
      await pedir(portal(2), gerenciado, 422, { params: { cursor: primeira.proximo_cursor } });
      assert.equal(marcas(), 0);
      assert.equal(consultasDoDiario(), consultasAntes);
    },
  );

  await fase(
    'HTTP + SQL | marca explícita repetida no mesmo corte, duas famílias e dois vínculos independentes',
    async () => {
      await marcar(1, dedicado, corte, 422, 'http://localhost:56828');
      assert.equal(marcas(), 0);
      const recibo = await marcar(1, dedicado, corte);
      assert.equal(Date.parse(recibo.visto_ate), Date.parse(corte));
      assert.deepEqual(await marcar(1, dedicado, corte), recibo);
      assert.equal(marcas(), 1);
      assert.equal(escritasAuditadas(), 1);
      const lidos = await pedir(portal(1), dedicado, 200);
      assert.ok(lidos.itens.every(({ novo }) => !novo));
      const outra = await pedir(portal(1), gerenciado, 200);
      assert.ok(outra.itens.every(({ novo, id }) => novo && id !== ids.devolutiva));
      await marcar(1, gerenciado, outra.corte);
      const outroVinculo = await pedir(portal(2), gerenciado, 200);
      assert.deepEqual(
        outroVinculo.itens.map(({ id, novo }) => [id, novo]),
        [[ids.outroCaso, true]],
      );
      assert.equal(marcas(), 2);
      assert.equal(escritasAuditadas(), 2);
      assert.equal(consultasDoDiario(), consultasAntes);
    },
  );

  await fase(
    'HTTP + SQL | revogar o vínculo deixa a sessão ativa e impede consultar ou marcar',
    async () => {
      const revogado =
        sql(`update cadastro.acesso_paciente set revogada_em=clock_timestamp(), versao=versao+1,
      revogado_por_usuario_id=${literal(usuario(1))}, motivo_revogacao_cifrado=${envelope}
      where paciente_id=${literal(caso(1))} and usuario_id=${literal(usuario(6))} and revogada_em is null returning 1;`);
      assert.equal(revogado, '1');
      await pedir('/api/sessao', gerenciado, 200);
      await pedir(portal(1), gerenciado, 403);
      await marcar(1, gerenciado, corte, 403);
      const outro = await pedir(portal(2), gerenciado, 200);
      assert.equal(outro.itens[0].novo, true);
      assert.equal(consultasDoDiario(), consultasAntes);
    },
  );

  emitir('SQL conectado | nenhum GET do feed ou POST da marca registrou consulta no Diário');
}

async function provarPortalNoChromium({
  assert,
  chromium,
  expect,
  fase,
  emitir,
  origem,
  abrir,
  loginHttp,
  caso,
  usuario,
  sql,
  literal,
  envelope,
}) {
  const base = '/api/familiar/pacientes';
  const caminho = (n) => `${base}/${caso(n)}/portal`;
  const plano = (n) => `/api/pacientes/${caso(n)}/plano`;
  const marcar = (pagina) =>
    pagina.locator('#ficha-view').getByRole('button', { name: /marcar.+vist/iu });
  const carregarMais = (pagina) =>
    pagina.locator('#ficha-view').getByRole('button', { name: /mostrar mais atualizações/i });
  const titulo = (pagina) => pagina.locator('#ficha-view #ficha-title');
  const verificarSemEquipe = (pedidos) => {
    assert.ok(
      !pedidos.some((p) =>
        /^\/api\/(admin\/|avisos$|financeiro\/|agenda\/|carteira\/|casos\/|pacientes(?:$|\/(?![a-f\d-]{36}\/(?:plano|ultimo-turno-compartilhado)$)))/.test(
          p,
        ),
      ),
    );
    assert.ok(!pedidos.some((p) => p.endsWith('/diario')));
  };
  const definirFlag = (valor) =>
    sql(
      `update identidade.configuracao_sistema set valor=${literal(String(valor))}::jsonb where chave='ffcm.portal_familia.ativo' returning valor;`,
    );
  const marcaTotal = () => Number(sql('select count(*) from cadastro.portal_familia_visto;'));
  const auditoriasMarca = () =>
    Number(
      sql(
        "select count(*) from auditoria.evento where acao='api.marcar_portal_familia_visto' and resultado='permitido';",
      ),
    );
  const diarioAntes = sql('select count(*) from cadastro.diario_consulta;');
  const planoDedicado = process.env.FFCM_PROVA_PORTAL_PLANO_DEDICADO === '1';
  const dedicadoHttp = planoDedicado ? await loginHttp(7) : undefined;
  const pedirPlano = async (cabecalhos, n, status) => {
    const resposta = await fetch(`${origem}${plano(n)}?limite=20`, {
      headers: cabecalhos,
      redirect: 'error',
    });
    assert.equal(resposta.status, status);
    const { dados, erro } = await resposta.json();
    if (status === 401 || status === 403) {
      assert.equal(erro?.codigo, status === 401 ? 'nao_autenticado' : 'sem_permissao');
      assert.equal(dados, undefined);
    }
    return dados;
  };
  if (planoDedicado) {
    await fase(
      'HTTP | servidor #184 lê a versão pública no mesmo vínculo em ambas as audiências e nega outro caso',
      async () => {
        const gerenciadoHttp = await loginHttp(6);
        const fichaDedicada = await pedirPlano(dedicadoHttp, 1, 200);
        const fichaGerenciada = await pedirPlano(gerenciadoHttp, 1, 200);
        assert.deepEqual(
          fichaDedicada.itens.map(({ objetivo, visibilidade, versao }) => [
            objetivo.descricao,
            visibilidade,
            versao,
          ]),
          [['Organizar uma rotina de leitura', 'publica', 1]],
        );
        assert.deepEqual(fichaGerenciada.itens, fichaDedicada.itens);
        await pedirPlano(dedicadoHttp, 2, 403);
        await pedirPlano(await loginHttp(5), 1, 403);
      },
    );
  }
  const navegador = await chromium.launch();
  try {
    assert.equal(definirFlag(true), 'true');

    await fase(
      'Chromium | zero vínculos e escolha neutra com vários, sem rotas de equipe ou GET antes da seleção',
      async () => {
        const pedidosZero = [];
        const zero = await abrir(navegador, 5, pedidosZero);
        try {
          await expect(
            zero.pagina.getByText(/Se você esperava ver um acompanhamento/i),
          ).toBeVisible();
          await expect(zero.pagina.locator('#ficha-view')).toBeHidden();
          assert.ok(!pedidosZero.some((p) => p.endsWith('/portal') || p.endsWith('/plano')));
          verificarSemEquipe(pedidosZero);
        } finally {
          await zero.contexto.close();
        }
        const pedidos = [];
        const { pagina, contexto, erros } = await abrir(navegador, 6, pedidos);
        try {
          await expect(pagina.getByText(/Escolha quem você acompanha/i)).toBeVisible();
          await expect(pagina.locator('#ficha-view')).toBeHidden();
          assert.ok(!pedidos.some((p) => p.endsWith('/portal') || p.endsWith('/plano')));
          const chegada = pagina.waitForResponse((r) => new URL(r.url()).pathname === caminho(1));
          await pagina
            .locator(`#lista-view [data-paciente-id="${caso(1)}"]`)
            .first()
            .click();
          await expect(titulo(pagina)).toHaveText('Caso Fictício 1');
          const feed = await chegada;
          assert.equal(feed.status(), 200);
          assert.equal(feed.request().method(), 'GET');
          await expect(
            pagina.getByText('A equipe ainda não compartilhou informações por aqui.'),
          ).toBeVisible();
          assert.ok((await feed.json()).dados.itens.every(({ novo }) => novo));
          await expect(
            pagina.getByText('Organizar uma rotina de leitura', { exact: false }).first(),
          ).toBeVisible();
          await expect(pagina.getByText('Objetivo interno de prova', { exact: false })).toHaveCount(
            0,
          );
          verificarSemEquipe(pedidos);
          assert.equal(marcaTotal(), 0);
          assert.deepEqual(erros, []);
        } finally {
          await contexto.close();
        }
      },
    );

    await fase(
      'Chromium + HTTP + SQL | familiar dedicado, Plano público, página seguinte e replay explícito com o mesmo corte',
      async () => {
        const pedidos = [];
        const fontes = [];
        const comandos = [];
        const { pagina, contexto, erros } = await abrir(navegador, 7, pedidos, (pagina) => {
          pagina.on('request', (pedido) => {
            const url = new URL(pedido.url());
            if (url.pathname === caminho(1) && pedido.method() === 'POST')
              comandos.push(url.searchParams.has('corte'));
          });
          pagina.on('response', (resposta) => {
            const url = new URL(resposta.url());
            if ([plano(1), '/api/familiar/sessao', `${base}/${caso(1)}`].includes(url.pathname))
              fontes.push({
                rota: url.pathname.replace(/[a-f\d-]{36}/gi, ':id'),
                status: resposta.status(),
              });
          });
        });
        const envios = [];
        try {
          await expect(titulo(pagina)).toHaveText('Caso Fictício 1');
          if (process.env.FFCM_PROVA_PORTAL_PLANO_DEDICADO === '1') {
            await expect(
              pagina.getByText('Organizar uma rotina de leitura', { exact: false }).first(),
            ).toBeVisible();
            await expect(
              pagina.getByText('Objetivo interno de prova', { exact: false }),
            ).toHaveCount(0);
          }
          if (process.env.FFCM_PROVA_PORTAL_PLANO_DEDICADO !== '1') {
            await expect
              .poll(() => fontes.find(({ rota }) => rota.endsWith('/plano'))?.status, {
                timeout: 15_000,
              })
              .not.toBeUndefined();
            const estadoPlano = pagina.getByRole('region', { name: 'Objetivos do Plano' });
            await expect(
              pagina.getByText('Os objetivos não estão disponíveis para o seu acesso.'),
              `Diagnóstico local: ${JSON.stringify(fontes)}; ${await estadoPlano.innerText().catch(() => '')}`,
            ).toBeVisible({ timeout: 15_000 });
            assert.ok(pedidos.includes('/api/familiar/sessao'));
            assert.ok(pedidos.includes(`${base}/${caso(1)}`));
            emitir(
              'Chromium | 401 real do Plano dedicado ficou isolado e o feed continuou acionável após reconfirmar o acesso.',
            );
          }
          await expect(marcar(pagina)).toBeVisible({ timeout: 15_000 });
          assert.equal(marcaTotal(), 0);
          assert.equal(comandos.length, 0);
          await pagina.route(
            (url) => url.pathname === caminho(1) && url.searchParams.has('corte'),
            async (rota) => {
              const req = rota.request();
              if (req.method() !== 'POST') return rota.continue();
              envios.push(new URL(req.url()).searchParams.get('corte'));
              const resposta = await rota.fetch();
              if (envios.length === 1) {
                assert.equal(resposta.status(), 200);
                return rota.abort('failed');
              }
              await rota.fulfill({ response: resposta });
            },
          );
          const novaPagina = pagina.waitForResponse((r) => {
            const url = new URL(r.url());
            return url.pathname === caminho(1) && url.searchParams.has('cursor');
          });
          await carregarMais(pagina).click();
          const paginada = await novaPagina;
          assert.equal(paginada.status(), 200);
          const segunda = (await paginada.json()).dados;
          assert.equal(segunda.itens.length, 3);
          assert.equal(segunda.proximo_cursor, null);
          assert.equal(marcaTotal(), 0);
          await marcar(pagina).click();
          await expect.poll(marcaTotal).toBe(1);
          await expect.poll(() => envios.length).toBe(1);
          const retry = pagina
            .locator('#ficha-view')
            .getByRole('button', { name: 'Tentar marcar como visto', exact: true });
          await expect(retry.first()).toBeEnabled();
          const repeticao = pagina.waitForResponse(
            (r) => new URL(r.url()).pathname === caminho(1) && r.request().method() === 'POST',
          );
          await retry.first().click();
          const retorno = await repeticao;
          assert.equal(retorno.status(), 200);
          assert.equal(envios.length, 2);
          assert.equal(envios[0], envios[1]);
          assert.equal(Date.parse(envios[0]), Date.parse(segunda.corte));
          assert.equal(marcaTotal(), 1);
          assert.equal(auditoriasMarca(), 1);
          assert.deepEqual(comandos, [true, true]);
          await expect(pagina.getByRole('button', { name: 'Atualizações marcadas' })).toBeVisible();
          assert.deepEqual(erros, []);
          verificarSemEquipe(pedidos);
        } catch (erro) {
          if (process.env.PROVA_DEBUG_LOCAL === '1') {
            const regioes = await pagina
              .locator('#ficha-view [data-portal-familia] h2')
              .allTextContents();
            emitir(`Diagnóstico local de fontes ${JSON.stringify({ fontes, regioes })}`);
          }
          throw erro;
        } finally {
          await contexto.close();
        }
      },
    );

    await fase(
      'Chromium + SQL | família gerenciada tem novos próprios e perde somente o vínculo revogado',
      async () => {
        const pedidos = [];
        const { pagina, contexto, erros } = await abrir(navegador, 6, pedidos);
        try {
          await expect(pagina.getByText(/Escolha quem você acompanha/i)).toBeVisible();
          const feed = pagina.waitForResponse((r) => new URL(r.url()).pathname === caminho(1));
          await pagina
            .locator(`#lista-view [data-paciente-id="${caso(1)}"]`)
            .first()
            .click();
          const { dados } = await (await feed).json();
          assert.ok(dados.itens.every(({ novo }) => novo));
          const marca = pagina.waitForResponse(
            (r) => new URL(r.url()).pathname === caminho(1) && r.request().method() === 'POST',
          );
          await marcar(pagina).click();
          assert.equal((await marca).status(), 200);
          assert.equal(marcaTotal(), 2);
          assert.equal(auditoriasMarca(), 2);
          const revogado =
            sql(`update cadastro.acesso_paciente set revogada_em=clock_timestamp(), versao=versao+1,
          revogado_por_usuario_id=${literal(usuario(1))}, motivo_revogacao_cifrado=${envelope}
          where paciente_id=${literal(caso(1))} and usuario_id=${literal(usuario(6))} and revogada_em is null returning 1;`);
          assert.equal(revogado, '1');
          const sessao = pagina.waitForResponse((r) => new URL(r.url()).pathname === '/api/sessao');
          const negado = pagina.waitForResponse(
            (r) => new URL(r.url()).pathname === `${base}/${caso(1)}`,
          );
          await pagina.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
          assert.equal((await sessao).status(), 200);
          assert.equal((await negado).status(), 403);
          await expect(pagina.locator('#ficha-view')).toBeHidden();
          await expect(pagina.getByText('Caso Fictício 1', { exact: true })).toHaveCount(0);
          await expect(pagina.getByText('Caso Fictício 2', { exact: true }).first()).toBeVisible();
          assert.deepEqual(erros, []);
          verificarSemEquipe(pedidos);
        } finally {
          await contexto.close();
        }
      },
    );

    await fase(
      'Chromium | flag real fechada conserva o caminho compatível, sem ação de marcar',
      async () => {
        assert.equal(definirFlag(false), 'false');
        const pedidos = [];
        const { pagina, contexto, erros } = await abrir(navegador, 7, pedidos);
        try {
          await expect(titulo(pagina)).toHaveText('Caso Fictício 1');
          await expect.poll(() => pedidos.includes(caminho(1))).toBe(true);
          await expect(
            pagina.getByRole('heading', { name: 'Dados do paciente', exact: true }).last(),
          ).toBeVisible();
          await expect(marcar(pagina)).toHaveCount(0);
          if (process.env.FFCM_PROVA_PORTAL_PLANO_DEDICADO === '1') {
            const respostaPlano = pagina.waitForResponse(
              (r) => new URL(r.url()).pathname === plano(1),
            );
            await pagina.locator('#ficha-aba-plano').click();
            assert.equal((await respostaPlano).status(), 200);
            await expect(
              pagina.getByText('Organizar uma rotina de leitura', { exact: false }).first(),
            ).toBeVisible();
          }
          assert.deepEqual(erros, []);
          verificarSemEquipe(pedidos);
        } finally {
          await contexto.close();
        }
      },
    );
    if (planoDedicado) {
      const confirmarSessao = async (status) => {
        const resposta = await fetch(`${origem}/api/familiar/sessao`, { headers: dedicadoHttp });
        assert.equal(resposta.status, status);
        const { dados, erro } = await resposta.json();
        if (status === 200) assert.equal(dados.session_id, dedicadoHttp['x-sessao']);
        else {
          assert.equal(erro?.codigo, 'nao_autenticado');
          assert.equal(dados, undefined);
        }
      };
      const revogarDedicado = (n) => {
        const alterados =
          sql(`update cadastro.acesso_paciente set revogada_em=clock_timestamp(), versao=versao+1,
          revogado_por_usuario_id=${literal(usuario(1))}, motivo_revogacao_cifrado=${envelope}
          where paciente_id=${literal(caso(n))} and usuario_id=${literal(usuario(7))} and revogada_em is null returning 1;`);
        assert.equal(alterados, '1');
      };
      await fase(
        'HTTP | família dedicada com vínculo remanescente: mesma sessão 200, Plano revogado 403',
        async () => {
          const concedidos = sql(`insert into cadastro.acesso_paciente
          (id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
          values(gen_random_uuid(),${literal(caso(2))},${literal(usuario(7))},${literal(usuario(1))},${envelope}) returning 1;`);
          assert.equal(concedidos, '1');
          revogarDedicado(1);
          await confirmarSessao(200);
          await pedirPlano(dedicadoHttp, 1, 403);
          await pedirPlano(dedicadoHttp, 2, 200);
        },
      );
      await fase(
        'HTTP | família dedicada após revogar o último vínculo: sessão e Plano 401 sem dados',
        async () => {
          revogarDedicado(2);
          await confirmarSessao(401);
          await pedirPlano(dedicadoHttp, 1, 401);
        },
      );
    }
    assert.equal(sql('select count(*) from cadastro.diario_consulta;'), diarioAntes);
    emitir('SQL | Diário auditado sem novas consultas durante a rodada Chromium');
    emitir(`Chromium ${navegador.version()}`);
  } finally {
    await navegador.close();
  }
}

const adaptacoes = [
  [
    "['--experimental-transform-types', 'scripts/local/servidor-local.ts']",
    `['--experimental-transform-types', '--import', ${JSON.stringify(adaptador)}, 'scripts/local/servidor-local.ts']`,
  ],
  [
    'async function abrir(navegador, n, pedidos = []) {',
    'async function abrir(navegador, n, pedidos = [], monitorar) {',
  ],
  [
    '  const pagina = await contexto.newPage();',
    '  const pagina = await contexto.newPage();\n  monitorar?.(pagina);',
  ],

  ["  [6, 'familia'],", "  [5, 'familia'],\n  [6, 'familia'],"],
  ['[7, 1], [7, 2]', '[7, 1]'],
  ['`${origem}/api/auth/interno`', "`${origem}/api/auth/${n === 7 ? 'familiar' : 'interno'}`"],
  [
    'dados.usuario.funcao, atores.get(n)',
    '(dados.usuario.funcao ?? dados.usuario.perfil), atores.get(n)',
  ],
  [
    'semente.push(\n  "update identidade.configuracao_sistema',
    `${semearPortal.toString()}\nconst idsPortal = await semearPortal({ semente, cifra, usuario, caso, literal, envelope });\nsemente.push(\n  "update identidade.configuracao_sistema`,
  ],
  [
    "    if (modo === 'http') await provarHttp();\n    else await provarChromium();",
    `${provarPortal.toString()}\n${provarPortalNoChromium.toString()}\n
if (process.env.FFCM_PROVA_PORTAL_BROWSER === '1')
  await provarPortalNoChromium({ assert, chromium, expect, fase, emitir, origem, abrir, loginHttp, caso, usuario, sql, literal, envelope });
else
  await provarPortal({ assert, fase, emitir, origem, loginHttp, caso, usuario, sql, literal, envelope, ids: idsPortal });`,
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
