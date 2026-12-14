import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { pessoa } from '../paridade-edge/tipos.ts';

// [TESTE] Lote plano. U1 (Administradora) e U2 (CM) vêm da bancada do cadastro
// guiado. Os três casos e os vínculos são criados pelas rotas públicas da pilha.
const casos = [
  { nome: '[TESTE] Repasse 3A', email: 'repasse-3a@example.test', secao: 'tarefas' },
  {
    nome: '[TESTE] Visão 3A com BFF',
    email: 'visao-bff-3a@example.test',
    secao: 'visao',
    bff: true,
  },
  {
    nome: '[TESTE] Visão 3A sem BFF',
    email: 'visao-legado-3a@example.test',
    secao: 'visao',
    bff: false,
  },
];
const versao = { 'X-Avisos-Versao': '2' };
const tipo = 'vinculo_profissional';
const barreiraAcessos = '/api/acessos/barreira';
const motivo = '[TESTE] Prova conectada 3A';
const prazo = () => new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);

function sucesso(resposta, etapa) {
  assert.equal(resposta.status, 200, `${etapa}: ${resposta.erro?.codigo ?? resposta.status}`);
  return resposta.dados;
}

async function abrirSino(pagina) {
  const sino = pagina.locator('#avisos-sino:visible');
  if ((await sino.getAttribute('aria-expanded')) === 'true') await sino.click();
  await sino.click();
}

function esperarLeitura(pagina, caminho, id) {
  return pagina.waitForResponse((resposta) => {
    const url = new URL(resposta.url());
    return url.pathname === caminho && (!id || url.searchParams.get('paciente_id') === id);
  });
}

/** Registra só sinais de exibição, inclusive nos quadros antes do retorno da rede. */
async function vigiarFicha(pagina, nome) {
  await pagina.evaluate((nomeDoCaso) => {
    const painel = document.getElementById('ficha-view');
    const titulo = document.getElementById('crumb-paciente');
    const exposicao = { quadroComFicha: false, quadroComNome: false };
    const amostrar = () => {
      if (painel?.getClientRects().length) exposicao.quadroComFicha = true;
      if (titulo?.getClientRects().length && titulo.textContent?.includes(nomeDoCaso))
        exposicao.quadroComNome = true;
    };
    let quadro;
    const animar = () => {
      amostrar();
      quadro = requestAnimationFrame(animar);
    };
    const observador = new MutationObserver(amostrar);
    observador.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    animar();
    window.provaAvisoVinculo = () => {
      amostrar();
      observador.disconnect();
      cancelAnimationFrame(quadro);
      window.provaAvisoVinculo = undefined;
      return exposicao;
    };
  }, nome);
}

export async function provarAvisoVinculo({ abrir, pedir, acionarBarreira, sql, origem }) {
  sql(`
    insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, exposicao)
    values (gen_random_uuid(),'ffcm.avisos.ativos','true','booleano','[TESTE] 3A','servidor')
    on conflict (chave) do update set valor = excluded.valor;
  `);
  const admin = await abrir(1, 1440);
  try {
    const administracao = await admin.newPage();
    for (const fixture of casos) {
      const guiado = fixture.secao === 'tarefas';
      const reserva = await acionarBarreira(administracao, '/api/cadastro/barreira', {});
      const pedido = {
        ...reserva,
        entrada: {
          nome: fixture.nome,
          nome_preferencia: fixture.nome,
          contatos: [{ tipo: 'email', valor: fixture.email }],
          data_nascimento: '2000-01-31',
          situacao: 'entrada',
          responsavel_id: pessoa(2),
          ...(guiado && { cadastro_guiado: { conceder_acesso: true, prazo: prazo() } }),
        },
      };
      const chave = { 'X-Chave-Idempotencia': crypto.randomUUID() };
      const { id } = sucesso(
        await pedir(administracao, 1, '/api/pacientes', pedido, 'POST', chave),
        'cadastro [TESTE]',
      );
      assert.match(id, /^[0-9a-f-]{36}$/i);
      let acesso;
      if (guiado) {
        const repetido = sucesso(
          await pedir(administracao, 1, '/api/pacientes', pedido, 'POST', chave),
          'replay do repasse',
        );
        assert.equal(repetido.id, id);
        acesso = sql(`select id from cadastro.acesso_paciente
          where paciente_id='${id}' and usuario_id='${pessoa(2)}' and revogada_em is null`);
      } else {
        acesso = crypto.randomUUID();
        const permissao = {
          ...(await acionarBarreira(administracao, barreiraAcessos, {
            acao: 'conceder',
            paciente_id: id,
          })),
          entrada: { usuario_id: pessoa(2), acesso_id: acesso, motivo },
        };
        const rota = `/api/pacientes/${id}/acessos`;
        const idempotencia = { 'X-Chave-Idempotencia': crypto.randomUUID() };
        sucesso(await pedir(administracao, 1, rota, permissao, 'POST', idempotencia), 'concessão');
        sucesso(
          await pedir(administracao, 1, rota, permissao, 'POST', idempotencia),
          'replay da concessão',
        );
      }
      assert.match(acesso, /^[0-9a-f-]{36}$/i);
      const perfis = fixture.bff ? '["profissional"]' : '[]';
      assert.equal(
        sql(`update identidade.configuracao_sistema set valor = '${perfis}'::jsonb
        where chave='ffcm.telas.ficha.perfis' returning chave;`),
        'ffcm.telas.ficha.perfis',
      );

      const profissional = await abrir(2, 1440);
      try {
        const pagina = await profissional.newPage();
        const listar = async () =>
          sucesso(await pedir(pagina, 2, '/api/avisos', undefined, 'GET', versao), 'listar avisos');
        const desteCaso = (lista) =>
          lista.itens.filter((item) => item.tipo === tipo && item.paciente_id === id);
        const itens = desteCaso(await listar());
        assert.equal(itens.length, 1, 'replay produziu um único aviso');
        assert.equal(itens[0].destinatario_usuario_id, pessoa(2));
        assert.equal(itens[0].chave_origem, `vinculo:${acesso}`);
        assert.equal(itens[0].destino_vinculo, fixture.secao);
        assert.equal(itens[0].motivo, null);
        if (guiado) {
          const lido = sucesso(
            await pedir(
              pagina,
              2,
              '/api/avisos/leitura',
              {
                tipo,
                paciente_id: id,
                chave_origem: itens[0].chave_origem,
              },
              'POST',
              versao,
            ),
            'leitura do aviso',
          );
          assert.equal(desteCaso(lido)[0]?.lido, true);
          const tarefas = sucesso(
            await pedir(pagina, 2, '/api/meus-casos/tarefas'),
            'repasse do CM',
          );
          assert.ok(
            tarefas.tarefas.some((tarefa) => tarefa.paciente_id === id && tarefa.tarefa_id === id),
          );
        }

        await pagina.goto(`${origem}/#carteira`);
        const linha = pagina.locator(`#lista-view [data-paciente-id="${id}"]:visible`).first();
        await expect(linha).toBeVisible();
        await abrirSino(pagina);
        const destino = `#paciente/${id}/${fixture.secao}`;
        const aviso = pagina.locator(
          `#avisos-painel:visible [data-tipo="${tipo}"] a[href="${destino}"]`,
        );
        await expect(aviso).toHaveText(guiado ? 'Ver tarefas' : 'Abrir caso');
        const leitura = fixture.bff
          ? esperarLeitura(pagina, `/api/telas/ficha/${id}`)
          : esperarLeitura(pagina, '/api/meus-casos', id);
        const indisponivel =
          !fixture.bff && !guiado ? esperarLeitura(pagina, `/api/telas/ficha/${id}`) : undefined;
        await aviso.press('Enter');
        assert.equal((await leitura).status(), 200, 'leitura autorizada por ID');
        if (indisponivel) assert.equal((await indisponivel).status(), 404, 'BFF desligado');
        await expect(pagina.locator(`#ficha-aba-${fixture.secao}`)).toHaveAttribute(
          'aria-selected',
          'true',
        );
        await expect(pagina.locator('#crumb-paciente')).toHaveText(fixture.nome);

        await pagina.evaluate(() => {
          window.location.hash = '#carteira';
        });
        await expect(linha).toBeVisible();
        await expect(pagina.locator('#ficha-view')).toBeHidden();
        await abrirSino(pagina);
        await expect(aviso).toBeVisible();
        const revogacao = await acionarBarreira(administracao, barreiraAcessos, {
          acao: 'revogar',
          paciente_id: id,
          acesso_id: acesso,
          versao_esperada: 1,
        });
        sucesso(
          await pedir(administracao, 1, `/api/pacientes/${id}/acessos/${acesso}/revogar`, {
            ...revogacao,
            entrada: { versao_esperada: 1, motivo },
          }),
          'revogação',
        );
        await expect(linha).toBeVisible();
        await expect(aviso).toBeVisible();
        await vigiarFicha(pagina, fixture.nome);
        const negar = fixture.bff
          ? esperarLeitura(pagina, `/api/telas/ficha/${id}`)
          : esperarLeitura(pagina, '/api/meus-casos', id);
        await aviso.press('Enter');
        const recusada = await negar;
        const corpo = await recusada.json();
        if (fixture.bff) {
          assert.equal(recusada.status(), 403);
          assert.equal(corpo.erro?.codigo, 'sem_permissao');
          assert.equal(corpo.dados, undefined);
        } else {
          assert.equal(recusada.status(), 200);
          assert.deepEqual(corpo.dados.casos, []);
        }
        await expect(pagina).toHaveURL(/#carteira$/);
        await expect(pagina.locator('#workspace-feedback')).toContainText(
          'Escolha o caso na lista',
        );
        await expect(pagina.locator('#ficha-view')).toBeHidden();
        await expect(linha).toHaveCount(0);
        assert.deepEqual(await pagina.evaluate(() => window.provaAvisoVinculo()), {
          quadroComFicha: false,
          quadroComNome: false,
        });
        assert.equal(desteCaso(await listar()).length, 0);
        await abrirSino(pagina);
        await expect(aviso).toHaveCount(0);
        console.log(`AVISO_VINCULO_CONECTADO_OK ${fixture.secao} BFF=${fixture.bff === true}`);
      } finally {
        await profissional.close();
      }
    }
  } finally {
    await admin.close();
  }
}
