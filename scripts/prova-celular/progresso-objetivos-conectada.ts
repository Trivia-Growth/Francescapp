// B4 · FR-117 em Auth, Deno, PostgREST e Vault locais, com dados fictícios. Prova a medida
// do objetivo, o nível registrado na revisão, a leitura familiar só do publicado e as recusas.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { type Browser, chromium, expect, type Page } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const supabaseUrl = process.env.FFCM_SUPABASE_URL;
const porta = process.env.FFCM_SERVIDOR_LOCAL_PORTA;
const projeto = process.env.FFCM_PILHA_PROJETO;
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
const saida = process.env.FFCM_B4_CAPTURAS;
assert.ok(supabaseUrl && porta && projeto && anon && segredoJwt && saida);
assert.match(projeto, /^ffcmapp(?:-[a-z0-9-]+)?$/);
const origem = `http://localhost:${porta}`;
const ambiente = { supabaseUrl, anon, segredoJwt };
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const caso = '40000000-0000-4000-8000-000000000031';
const outroCaso = '40000000-0000-4000-8000-000000000032';
const apiEquipe = `/api/progresso-objetivos/${caso}`;
const apiFamilia = `/api/familiar/pacientes/${caso}/progresso-objetivos`;
const publico = 'Sair de casa com mais autonomia';
const interno = 'Ajustar a rotina de medicação';
const situacaoUnida =
  'Não sai de casa sem a família. · Linha de base: Sai de casa 0 vezes por semana';
const observacaoInterna = 'Saiu duas vezes com a cuidadora; observação só da equipe.';

const sql = (entrada: string) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      `supabase_db_${projeto}`,
      'psql',
      '-XAtq',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input: entrada, encoding: 'utf8' },
  ).trim();
const literal = (valor: string) => `'${valor.replaceAll("'", "''")}'`;
const chave = (referencia: string) =>
  new Uint8Array(
    Buffer.from(
      sql(
        `select decrypted_secret from vault.decrypted_secrets where name = ${literal(referencia)}`,
      ),
      'base64',
    ),
  );
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture-v1',
  chavesDeCifra: { 'fixture-v1': chave('ffcmapp.cifra.fixture-v1') },
  chaveHmac: chave('ffcmapp.cifra.fixture-hmac'),
});
const nome = literal(
  JSON.stringify(
    await cifra.cifrar('Gabriel Fictício', {
      tabela: 'cadastro.paciente',
      registro_id: caso,
      campo: 'nome',
      formato: 1,
    }),
  ),
);
const objetivos = [
  {
    id: '60000000-0000-4000-8000-000000000041',
    registro: '61000000-0000-4000-8000-000000000041',
    visibilidade: 'publica',
    objetivo: {
      descricao: publico,
      area: 'Autonomia',
      responsavel: 'Equipe fictícia',
      situacaoInicial: 'Não sai de casa sem a família.',
      observacaoProgresso: 'Saídas registradas pela cuidadora.',
      dataRevisao: '2026-12-20',
      estado: 'em andamento',
      medida: {
        linhaBase: 'Sai de casa 0 vezes por semana',
        resultadoEsperado: 'Sair 2 vezes por semana',
        prazo: '2027-03-31',
      },
    },
  },
  {
    id: '60000000-0000-4000-8000-000000000042',
    registro: '61000000-0000-4000-8000-000000000042',
    visibilidade: 'interna',
    objetivo: {
      descricao: interno,
      area: 'Saúde',
      responsavel: 'Equipe fictícia',
      situacaoInicial: 'Esquece doses à noite.',
      observacaoProgresso: 'Conferência semanal da caixa de medicação.',
      dataRevisao: '2026-12-20',
      estado: 'em andamento',
    },
  },
] as const;
const linhas = await Promise.all(
  objetivos.map(async (item) => {
    const envelope = await cifra.cifrar(
      JSON.stringify({
        objetivo: item.objetivo,
        ator_usuario_id: pessoa(2),
        data: '2026-11-20T12:00:00.000Z',
      }),
      {
        tabela: 'cadastro.objetivo_cuidado_versao',
        paciente_id: caso,
        objetivo_id: item.id,
        registro_id: item.registro,
        versao: 1,
        campo: 'conteudo',
        formato: 1,
      },
    );
    return `insert into cadastro.objetivo_cuidado(id,paciente_id) values ('${item.id}','${caso}');
insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,conteudo_cifrado,criado_por_usuario_id,visibilidade)
 values ('${item.registro}','${item.id}',1,${literal(JSON.stringify(envelope))},'${pessoa(2)}','${item.visibilidade}');`;
  }),
);
sql(`
begin;
set local session_replication_role = replica;
update cadastro.paciente set nome_cifrado=${nome} where id='${caso}';
delete from cadastro.objetivo_cuidado_versao where objetivo_id in (select id from cadastro.objetivo_cuidado where paciente_id='${caso}');
delete from cadastro.objetivo_cuidado where paciente_id='${caso}';
set local session_replication_role = origin;
insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
 values ('45000000-0000-4000-8000-000000000041','${pessoa(1)}','fixture.b4','paciente','${caso}','permitido',gen_random_uuid());
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id,criado_em)
 values (gen_random_uuid(),'${caso}',1,'ativo','${pessoa(2)}','45000000-0000-4000-8000-000000000041','${pessoa(1)}',
   ((now() at time zone 'America/Sao_Paulo')::date - 32 + time '12:00') at time zone 'America/Sao_Paulo');
insert into identidade.configuracao_sistema (id,chave,valor,tipo,rotulo,exposicao)
 values (gen_random_uuid(),'ffcm.plano.ativo','true','booleano','Plano fictício','servidor')
 on conflict (chave) do update set valor = excluded.valor;
${linhas.join('\n')}
update identidade.configuracao_sistema set valor='true' where chave in ('ffcm.pacientes.ativo','ffcm.campo_extra_plano.ativo','ffcm.portal_familia.ativo');
commit;
`);

async function capturar(pagina: Page, nome: string) {
  // A captura de página inteira parte do topo; senão a casca fixa sobrepõe o conteúdo.
  await pagina.evaluate(() => scrollTo(0, 0));
  const fontes = await pagina.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts]
      .filter((fonte) => fonte.status === 'loaded')
      .map((fonte) => fonte.family);
  });
  assert.match(fontes.join(', '), /Cormorant Garamond/);
  assert.match(fontes.join(', '), /DM Sans/);
  assert.equal(
    await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
  );
  await pagina.screenshot({
    path: join(saida, `${nome}.png`),
    fullPage: true,
    animations: 'disabled',
  });
}

async function contextoDaPessoa(
  navegador: Browser,
  n: number,
  largura: number,
  modo: 'google' | 'interno',
) {
  const conta = await criarSessaoFicticia(ambiente, n, {
    fluxo,
    ...(modo === 'interno' ? { metodoAuth: 'password' } : {}),
  });
  const contexto = await navegador.newContext({
    viewport: { width: largura, height: largura === 390 ? 844 : 900 },
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    serviceWorkers: 'block',
  });
  await contexto.route('**/*', (rota) =>
    new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
  );
  await contexto.addCookies(
    [...conta.cookies].map(([name, value]) => ({ name, value, url: origem })),
  );
  await contexto.addInitScript(
    ({ sid, fluxo, modo }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(`fluxo-${modo}`, fluxo);
      sessionStorage.setItem(`sessao-${modo}`, sid);
    },
    { sid: sessao(n), fluxo, modo },
  );
  return { contexto, headers: { 'x-sessao': sessao(n), 'x-fluxo': fluxo } };
}

type Leitura = {
  objetivos: {
    descricao: string;
    situacaoInicial: string;
    medida: unknown;
    niveis: { nivel: number; observacao?: string | null; autor_usuario_id?: string }[];
  }[];
};

const navegador = await chromium.launch();
try {
  // Equipe (CM vigente): antes da revisão, medida visível e nenhum nível.
  for (const largura of [390, 1440]) {
    const { contexto, headers } = await contextoDaPessoa(navegador, 2, largura, 'google');
    const pagina = await contexto.newPage();
    await pagina.goto(`${origem}/#paciente/${caso}/plano`);
    const painel = pagina.getByRole('region', { name: 'Progresso dos objetivos' });
    // Primeira carga da ficha com a VM sob carga passa de 5 s (07/12/2026).
    await expect(painel.getByText(publico)).toBeVisible({ timeout: 30_000 });
    // Versão gravada com a antiga linha de base (envelope cifrado, sem reescrita): a leitura
    // junta o texto na situação inicial e o rótulo "Linha de base" sai da tela.
    await expect(painel.getByText(situacaoUnida)).toBeVisible();
    await expect(pagina.locator('dt', { hasText: 'Linha de base' })).toHaveCount(0);
    await expect(painel.getByText('Ainda sem nível registrado').first()).toBeVisible();
    await capturar(pagina, `build-plano-progresso-antes-${largura}`);

    if (largura === 1440) {
      // Negativas pela API.
      const outro = await contexto.request.get(`${origem}/api/progresso-objetivos/${outroCaso}`, {
        headers,
      });
      assert.equal(outro.status(), 403, await outro.text());
      const familiar = await contexto.request.get(origem + apiFamilia, { headers });
      assert.ok([401, 403, 503].includes(familiar.status()), `${familiar.status()}`);
      const semOrigem = await contexto.request.post(origem + apiEquipe, {
        headers,
        data: { versao: 0, niveis: [{ objetivo_id: objetivos[0].id, nivel: 1 }] },
      });
      assert.equal(semOrigem.status(), 422);
      const foraDaFaixa = await contexto.request.post(origem + apiEquipe, {
        headers: { ...headers, origin: origem },
        data: { versao: 0, niveis: [{ objetivo_id: objetivos[0].id, nivel: 3 }] },
      });
      assert.equal(foraDaFaixa.status(), 422);

      // Registro pela tela, só com teclado no seletor.
      const revisao = pagina.getByRole('region', { name: 'Revisão do plano', exact: true });
      await revisao.getByRole('button', { name: 'Registrar revisão' }).click();
      const grupoPublico = revisao.getByRole('group', { name: publico });
      await grupoPublico.getByRole('radio', { name: /Acima do esperado/ }).check();
      await grupoPublico.getByLabel('Observação (opcional)').fill(observacaoInterna);
      await revisao
        .getByRole('group', { name: interno })
        .getByRole('radio', { name: /No esperado/ })
        .check();
      await capturar(pagina, 'build-revisao-com-escala-1440');
      const [registro] = await Promise.all([
        pagina.waitForResponse(
          (r) => new URL(r.url()).pathname === apiEquipe && r.request().method() === 'POST',
        ),
        revisao.getByRole('button', { name: 'Confirmar revisão' }).click(),
      ]);
      assert.equal(registro.status(), 200, await registro.text());
      await expect(revisao.getByText('Revisão registrada com 2 níveis de alcance.')).toBeVisible();
      await expect(
        painel.locator('.progresso-selo', { hasText: 'Acima do esperado' }),
      ).toBeVisible();
      await painel
        .getByText(/Histórico das revisões/)
        .first()
        .click();
      await expect(painel.getByText(observacaoInterna)).toBeVisible();
      await capturar(pagina, 'build-plano-progresso-depois-1440');

      // Repetir a mesma versão não sobrescreve.
      const repetido = await contexto.request.post(origem + apiEquipe, {
        headers: { ...headers, origin: origem },
        data: { versao: 0, niveis: [{ objetivo_id: objetivos[0].id, nivel: 2 }] },
      });
      assert.equal(repetido.status(), 409, await repetido.text());
    } else {
      await contexto.close();
      continue;
    }
    await contexto.close();
  }

  // Equipe a 390 depois do registro.
  {
    const { contexto } = await contextoDaPessoa(navegador, 2, 390, 'google');
    const pagina = await contexto.newPage();
    await pagina.goto(`${origem}/#paciente/${caso}/plano`);
    const painel = pagina.getByRole('region', { name: 'Progresso dos objetivos' });
    await expect(painel.locator('.progresso-selo', { hasText: 'Acima do esperado' })).toBeVisible();
    await capturar(pagina, 'build-plano-progresso-depois-390');
    await contexto.close();
  }

  // Formulário do objetivo: sem campo "Linha de base"; a situação inicial já vem unida.
  for (const largura of [390, 1440]) {
    const { contexto } = await contextoDaPessoa(navegador, 2, largura, 'google');
    const pagina = await contexto.newPage();
    await pagina.goto(`${origem}/#paciente/${caso}/plano`);
    // O primeiro objetivo do plano é o público (ordem de criação).
    await pagina
      .getByRole('button', { name: 'Revisar objetivo' })
      .first()
      .click({ timeout: 30_000 });
    const situacao = pagina.getByLabel('Situação inicial', { exact: true });
    await expect(situacao).toHaveValue(situacaoUnida);
    await expect(pagina.getByLabel('Linha de base')).toHaveCount(0);
    await situacao.scrollIntoViewIfNeeded();
    await pagina.screenshot({
      path: join(saida, `build-formulario-situacao-inicial-${largura}.png`),
    });
    await contexto.close();
  }

  // Administradora lê, sem registrar.
  {
    const { contexto, headers } = await contextoDaPessoa(navegador, 1, 1440, 'google');
    const leitura = await contexto.request.get(origem + apiEquipe, { headers });
    assert.equal(leitura.status(), 200, await leitura.text());
    const negado = await contexto.request.post(origem + apiEquipe, {
      headers: { ...headers, origin: origem },
      data: { versao: 1, niveis: [{ objetivo_id: objetivos[0].id, nivel: 2 }] },
    });
    assert.equal(negado.status(), 403, await negado.text());
    // A ficha de um caso sem vínculo não abre para a Administradora; a leitura fica provada na API.
    assert.equal((await leitura.json()).dados.objetivos.length, 2);
    await contexto.close();
  }

  // Família vinculada: só o objetivo publicado, sem observação nem autor.
  for (const largura of [390, 1440]) {
    const { contexto, headers } = await contextoDaPessoa(navegador, 6, largura, 'interno');
    const resposta = await contexto.request.get(origem + apiFamilia, { headers });
    assert.equal(resposta.status(), 200, await resposta.text());
    const dados = (await resposta.json()).dados as Leitura;
    assert.deepEqual(
      dados.objetivos.map((o) => o.descricao),
      [publico],
    );
    assert.deepEqual(
      dados.objetivos[0]?.niveis.map((n) => n.nivel),
      [1],
    );
    assert.equal(dados.objetivos[0]?.situacaoInicial, situacaoUnida);
    assert.ok(!JSON.stringify(dados).includes('linhaBase'));
    assert.ok(!JSON.stringify(dados).includes('observacao'));
    assert.ok(!JSON.stringify(dados).includes('autor_usuario_id'));
    const equipe = await contexto.request.get(origem + apiEquipe, { headers });
    assert.ok([401, 403, 503].includes(equipe.status()), `${equipe.status()}`);
    const gravar = await contexto.request.post(origem + apiEquipe, {
      headers: { ...headers, origin: origem },
      data: { versao: 1, niveis: [{ objetivo_id: objetivos[0].id, nivel: 2 }] },
    });
    assert.ok([401, 403, 503].includes(gravar.status()), `${gravar.status()}`);

    const pagina = await contexto.newPage();
    await pagina.goto(`${origem}/#paciente/${caso}/plano`);
    const painel = pagina.getByRole('region', { name: 'Progresso dos objetivos' });
    await expect(painel.locator('.progresso-selo', { hasText: 'Acima do esperado' })).toBeVisible();
    await expect(painel.getByText('Aonde queremos chegar')).toBeVisible();
    await expect(painel.getByText(situacaoUnida)).toBeVisible();
    await expect(pagina.getByText(interno)).toHaveCount(0);
    await expect(pagina.getByText(observacaoInterna)).toHaveCount(0);
    await capturar(pagina, `build-familia-progresso-${largura}`);
    await contexto.close();
  }

  // Família de outro caso é recusada.
  {
    const { contexto, headers } = await contextoDaPessoa(navegador, 7, 390, 'interno');
    const indevido = await contexto.request.get(origem + apiFamilia, { headers });
    assert.equal(indevido.status(), 403, await indevido.text());
    await contexto.close();
  }
} finally {
  await navegador.close();
}
console.log(
  'B4: medida, nível na revisão, histórico, família só com o publicado e recusas a 390/1440 px.',
);
