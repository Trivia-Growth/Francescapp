// FR-126 · prova conectada do roteiro "Fechar o mês" (financeiro-fechar-mes-conectada.sh).
// Pilha local descartável; dados fictícios gravados no MÊS ANTERIOR, que o roteiro sugere.
//
// Pela TELA, conta Financeiro (pessoa 5), a 390 e a 1440 px:
//   - abre no mês anterior e cada passo mostra o estado sem nenhum clique em "Consultar";
//   - 1440: lança a mensalidade no passo 1 → "Pronto"; vê os turnos de um profissional sem
//     digitar datas; resumo com cobrado, recebido, saldo e a pagar.
// Pela API, com a sessão real de cada perfil (o servidor é o controle):
//   - Profissional, CM e Família: 403 sem dados em todas as rotas que o roteiro lê, e o
//     destino não aparece na tela;
//   - Financeiro: 403 numa rota clínica (ficha do caso).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const supabaseUrl = process.env.FFCM_SUPABASE_URL;
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
const saida = process.env.FFCM_FECHAR_MES_CAPTURAS;
const projeto = process.env.FFCM_PILHA_PROJETO ?? 'ffcmapp';
const porta = process.env.FFCM_SERVIDOR_LOCAL_PORTA;
assert.ok(supabaseUrl && anon && segredoJwt && saida && porta);
assert.equal(new URL(supabaseUrl).hostname, '127.0.0.1', 'Só contra a pilha local.');
const origem = `http://localhost:${porta}`;
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';

const sql = (input: string) =>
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
    { input, encoding: 'utf8' },
  ).trim();
const literal = (valor: string) => `'${valor.replaceAll("'", "''")}'`;
const segredo = (nome: string) =>
  Buffer.from(
    sql(`select decrypted_secret from vault.decrypted_secrets where name = ${literal(nome)}`),
    'base64',
  );
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture-v1',
  chavesDeCifra: { 'fixture-v1': segredo('ffcmapp.cifra.fixture-v1') },
  chaveHmac: segredo('ffcmapp.cifra.fixture-hmac'),
});
const json = async (valor: string, aad: Record<string, unknown>) =>
  literal(JSON.stringify(await cifra.cifrar(valor, { ...aad, formato: 1 } as never)));

// Mês anterior ao de hoje em São Paulo: o que o roteiro sugere.
const hoje = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
}).format(new Date());
const [anoHoje = 0, mesHoje = 1] = hoje.split('-').map(Number);
const totalMeses = anoHoje * 12 + (mesHoje - 1) - 1;
const mes = `${String(Math.floor(totalMeses / 12))}-${String((totalMeses % 12) + 1).padStart(2, '0')}-01`;
const dia = (n: number) => `${mes.slice(0, 8)}${String(n).padStart(2, '0')}`;
const ultimo = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();

const gabriel = '40000000-0000-4000-8000-000000000031';
const marina = '40000000-0000-4000-8000-000000000032';
const contrato = randomUUID();
const avulso = randomUUID();
const recebimento = randomUUID();
const turno = randomUUID();
const despesaLinha = randomUUID();

const tecnico = (
  await Promise.all(
    [1, 2, 4, 5].map(async (n) => {
      const concessao = sql(
        `select id from identidade.concessao_equipe where usuario_id='${pessoa(n)}'`,
      );
      const email = await json(`pessoa-ficticia-${n}@example.test`, {
        tabela: 'identidade.concessao_equipe',
        registro_id: concessao,
        campo: 'email',
      });
      return `update identidade.concessao_equipe set email_cifrado=${email} where id='${concessao}';`;
    }),
  )
).join('\n');
const nomes = (
  await Promise.all(
    [gabriel, marina].map(async (id, indice) => {
      const nome = await json(indice ? 'Marina Fictícia' : 'Gabriel Fictício', {
        tabela: 'cadastro.paciente',
        registro_id: id,
        campo: 'nome',
      });
      return `update cadastro.paciente set nome_cifrado=${nome}, nome_preferencia_cifrado=null where id='${id}';`;
    }),
  )
).join('\n');
const aadDespesa = { tabela: 'financeiro.despesa_lancamento', registro_id: despesaLinha };
const motivoFicticio =
  '\'{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}\'';
sql(`
  begin;
  set local session_replication_role=replica;
  ${tecnico}
  ${nomes}
  update identidade.concessao_equipe set perfil='financeiro', habilitado_financeiro=false where usuario_id='${pessoa(5)}';
  update public.usuario set perfil='financeiro', ativo=true where id='${pessoa(5)}';
  update identidade.sessao set encerrada_em=null where session_id='${sessao(4)}';
  update identidade.configuracao_sistema set valor='true'
    where chave in ('ffcm.financeiro.ativo','ffcm.pacientes.ativo','ffcm.portal_familia.ativo');
  -- Passo 1: Gabriel tem contrato e a mensalidade do mês ainda não foi lançada.
  insert into financeiro.contrato_familia(id,contrato_id,versao,paciente_id,valor_mensal_centavos,valor_turno_avulso_centavos,vigencia_inicio,dia_vencimento,autor_usuario_id)
    values(gen_random_uuid(),'${contrato}',1,'${gabriel}',300000,25000,'${mes}',10,'${pessoa(5)}');
  -- Passo 2: Marina tem um avulso de R$ 450,00 e recebeu R$ 200,00.
  insert into financeiro.cobranca(id,cobranca_id,versao,paciente_id,competencia,tipo,valor_centavos,vencimento,autor_usuario_id)
    values(gen_random_uuid(),'${avulso}',1,'${marina}','${mes}','avulso',45000,'${dia(12)}','${pessoa(5)}');
  insert into financeiro.recebimento(id,recebimento_id,versao,paciente_id,cobranca_id,valor_centavos,data,forma,autor_usuario_id)
    values(gen_random_uuid(),'${recebimento}',1,'${marina}','${avulso}',20000,'${dia(14)}','pix','${pessoa(5)}');
  -- Passos 3 e 5: turno encerrado do Gabriel, sem cobrança, com valor por turno vigente.
  insert into cadastro.turno(id,paciente_id,profissional_usuario_id,aberto_em,encerrado_em,situacao,parametros)
    values('${turno}','${gabriel}','${pessoa(2)}','${dia(15)} 11:00:00+00','${dia(15)} 15:00:00+00','encerrado','{}');
  insert into financeiro.valor_acordado_turno(id,profissional_usuario_id,valor_turno_centavos,vigencia,motivo_cifrado,autor_usuario_id)
    values(gen_random_uuid(),'${pessoa(2)}',28000,daterange('${mes}',null),${motivoFicticio},'${pessoa(1)}');
  -- Passo 4: uma despesa do Gabriel no mês.
  insert into financeiro.despesa_lancamento(id,despesa_id,versao,paciente_id,descricao_cifrada,valor_centavos,data,responsavel_usuario_id,autorizacao_cifrada,comprovante_objeto_nome,comprovante_mime,comprovante_tamanho_bytes,comprovante_digest,autor_usuario_id)
    values('${despesaLinha}','${despesaLinha}',1,'${gabriel}',
      ${await json('Fraldas fictícias', { ...aadDespesa, campo: 'descricao' })},12000,'${dia(16)}','${pessoa(5)}',
      ${await json('Autorizada pela família fictícia', { ...aadDespesa, campo: 'autorizacao' })},
      '${despesaLinha}/comprovante','application/pdf',100,'sha256-ficticio','${pessoa(5)}');
  commit;
`);

// Controle positivo da rota clínica usada na negativa do Financeiro: a Administradora lê a
// ficha do caso nesta pilha. Sem ele, um 403/503 do Financeiro não provaria nada.
const admin = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, 1, { fluxo });
const fichaAdmin = await fetch(`${origem}/api/pacientes/${gabriel}`, {
  headers: {
    'x-sessao': sessao(1),
    'x-fluxo': fluxo,
    cookie: [...admin.cookies].map(([nome, valor]) => `${nome}=${valor}`).join('; '),
  },
});
console.log(`controle: Administradora na ficha do caso → ${fichaAdmin.status}`);

const navegador = await chromium.launch();
const medidas: Record<string, number> = {};
try {
  for (const perfil of [
    { nome: 'financeiro', n: 5, modo: 'google' },
    { nome: 'profissional', n: 2, modo: 'google' },
    { nome: 'case-manager', n: 4, modo: 'google' },
    { nome: 'familia', n: 6, modo: 'interno' },
  ]) {
    const conta = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, perfil.n, {
      fluxo,
      ...(perfil.modo === 'interno' ? { metodoAuth: 'password' } : {}),
    });
    const larguras = perfil.n === 5 ? [390, 1440] : [390];
    for (const largura of larguras) {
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
      const sessaoId = sessao(perfil.n);
      await contexto.addInitScript(
        ({ modo, sid, fluxo }) => {
          sessionStorage.setItem('modo-acesso', modo);
          sessionStorage.setItem(`fluxo-${modo}`, fluxo);
          sessionStorage.setItem(`sessao-${modo}`, sid);
        },
        { modo: perfil.modo, sid: sessaoId, fluxo },
      );
      const headers = { 'x-sessao': sessaoId, 'x-fluxo': fluxo };
      const direto = (rota: string) => contexto.request.get(`${origem}${rota}`, { headers });
      const lidas = [
        `/api/financeiro/extrato?competencia=${mes}`,
        `/api/financeiro/notas-fiscais?competencia=${mes}`,
        '/api/financeiro/catalogo',
        `/api/financeiro/casos/${gabriel}/despesas`,
        `/api/financeiro/apuracoes?${new URLSearchParams({
          profissional_usuario_id: pessoa(2),
          periodo_inicio: mes,
          periodo_fim: dia(ultimo),
        })}`,
        `/api/financeiro/casos/${marina}/receita`,
      ];
      const permitido = perfil.n === 5;
      for (const rota of lidas) {
        const resposta = await direto(rota);
        const corpo = await resposta.json();
        assert.equal(
          resposta.status(),
          permitido ? 200 : 403,
          `${perfil.nome} ${rota}: ${JSON.stringify(corpo)}`,
        );
        if (!permitido) {
          assert.equal('dados' in corpo, false);
          assert.equal(corpo.erro?.codigo, 'sem_permissao', JSON.stringify(corpo));
        }
      }
      if (permitido) {
        const clinico = await direto(`/api/pacientes/${gabriel}`);
        const negado = await clinico.json();
        assert.equal('dados' in negado, false);
        if (fichaAdmin.status === 200)
          assert.equal(
            clinico.status(),
            403,
            `Financeiro na ficha do caso: ${clinico.status()} ${JSON.stringify(negado)}`,
          );
        else
          console.log(
            `LIMITAÇÃO: ficha indisponível nesta pilha (Administradora ${fichaAdmin.status}); Financeiro ${clinico.status()} sem dados`,
          );
        if (fichaAdmin.status === 200)
          assert.equal(negado.erro?.codigo, 'sem_permissao', JSON.stringify(negado));
      }

      const pagina = await contexto.newPage();
      const erros: string[] = [];
      pagina.on('pageerror', (erro) => erros.push(erro.message));
      const consultas: string[] = [];
      pagina.on('request', (pedido) => {
        const caminho = new URL(pedido.url()).pathname;
        if (caminho.startsWith('/api/')) consultas.push(caminho);
      });
      const inicio = Date.now();
      await pagina.goto(`${origem}/#administracao/financeiro/fechar-mes`);
      if (!permitido) {
        await pagina.waitForLoadState('networkidle');
        await expect(pagina.getByRole('heading', { name: 'Fechar o mês' })).toHaveCount(0);
        await expect(pagina.getByRole('link', { name: 'Fechar o mês' })).toHaveCount(0);
        await pagina.screenshot({ path: join(saida, `${perfil.nome}-${largura}.png`) });
        assert.deepEqual(erros, []);
        await contexto.close();
        continue;
      }
      const passo = (id: string) => pagina.locator(`[data-passo="${id}"]`);
      await expect(pagina.getByLabel('Mês a fechar')).toHaveValue(mes);
      for (const id of ['cobrancas', 'recebimentos', 'turnos', 'despesas', 'apuracao', 'notas'])
        await expect(passo(id)).not.toHaveAttribute('data-situacao', 'carregando', {
          timeout: 30_000,
        });
      medidas[`abertura-${largura}`] = Date.now() - inicio;
      await expect(passo('cobrancas')).toContainText('Falta lançar 1 mensalidade');
      await expect(passo('recebimentos')).toContainText(/Falta receber R\$\s250,00 de 1 família/);
      await expect(passo('turnos')).toContainText('1 turno com cobrança a decidir');
      await expect(passo('despesas')).toContainText(/Para conferir · 1 despesa · R\$\s120,00/);
      await expect(passo('apuracao')).toContainText(/Pronto · R\$\s280,00 a pagar/);
      await expect(passo('notas')).toContainText('Nenhuma nota no mês');
      assert.equal(
        await pagina.getByRole('button', { name: /Consultar/ }).count(),
        0,
        'O roteiro não pede "Consultar".',
      );
      await expect(pagina.getByRole('button', { name: 'Lançar mensalidade' })).toBeVisible();
      if (largura === 390) {
        // A barra inferior cabe: nenhum rótulo quebra em duas linhas.
        const alturas = await pagina
          .locator('.casca-barra-movel .casca-rotulo')
          .evaluateAll((nos) =>
            nos.map((no) => [no.textContent, no.getBoundingClientRect().height]),
          );
        assert.equal(alturas.length, 7, JSON.stringify(alturas));
        for (const [rotulo, altura] of alturas)
          assert.ok(Number(altura) < 22, `Rótulo "${rotulo}" quebrou na barra: ${altura}px`);
      }
      assert.equal(
        await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      await pagina.screenshot({
        path: join(saida, `financeiro-${largura}-passo1.png`),
        fullPage: true,
      });

      if (largura === 1440) {
        const [lancamento] = await Promise.all([
          pagina.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === '/api/financeiro/cobrancas' &&
              r.request().method() === 'POST',
          ),
          pagina.getByRole('button', { name: 'Lançar mensalidade' }).click(),
        ]);
        assert.equal(lancamento.status(), 200, JSON.stringify(await lancamento.json()));
        await expect(passo('cobrancas')).toHaveAttribute('data-situacao', 'pronto');
        await expect(passo('cobrancas')).toContainText('Pronto · Mensalidades lançadas');
        assert.equal(
          sql(
            `select count(*) from financeiro.cobranca where paciente_id='${gabriel}' and competencia='${mes}' and tipo='mensalidade'`,
          ),
          '1',
        );
        // Passo 2: abre a família pendente ali mesmo.
        await pagina
          .getByRole('button', { name: /Próximo passo: registrar os recebimentos/ })
          .click();
        await pagina
          .getByRole('button', { name: 'Registrar recebimento: Marina Fictícia' })
          .click();
        await expect(pagina.getByRole('heading', { name: 'Registrar recebimento' })).toBeVisible({
          timeout: 15_000,
        });
        await pagina.screenshot({
          path: join(saida, 'financeiro-1440-passo2.png'),
          fullPage: true,
        });
        // Passo 5: os turnos do profissional sem digitar datas.
        await pagina.getByRole('button', { name: /Passo 5:/ }).click();
        await pagina
          .getByRole('button', { name: /^Ver os turnos:/ })
          .first()
          .click();
        await expect(pagina.getByLabel('Início do período')).toHaveValue(
          new RegExp(`${mes.slice(5, 7)}/${mes.slice(0, 4)}|${mes}`),
        );
        await expect(pagina.getByText(/Total R\$\s280,00/)).toBeVisible({ timeout: 15_000 });
        await pagina.screenshot({
          path: join(saida, 'financeiro-1440-passo5.png'),
          fullPage: true,
        });
        // Passo 7: resumo.
        await pagina.getByRole('button', { name: /Passo 7:/ }).click();
        const resumo = passo('resumo');
        await expect(resumo.getByText('Saldo do mês')).toBeVisible();
        await expect(resumo).toContainText(/Cobrado\s*R\$\s3\.450,00/);
        await expect(resumo).toContainText(/Recebido\s*R\$\s200,00/);
        await expect(resumo).toContainText(/Saldo do mês\??\s*R\$\s3\.250,00/);
        await expect(resumo).toContainText(/A pagar aos profissionais\s*R\$\s280,00/);
        await pagina.screenshot({
          path: join(saida, 'financeiro-1440-resumo.png'),
          fullPage: true,
        });
      } else {
        await pagina.getByRole('button', { name: /Passo 7:/ }).click();
        await expect(passo('resumo').getByText('Saldo do mês')).toBeVisible();
        await pagina.screenshot({ path: join(saida, 'financeiro-390-resumo.png'), fullPage: true });
      }
      assert.deepEqual(
        consultas.filter((c) => c.startsWith('/api/pacientes')),
        [],
        'O roteiro não chama rota clínica.',
      );
      assert.deepEqual(erros, []);
      await contexto.close();
    }
  }
  const semSessao = await fetch(`${origem}/api/financeiro/extrato?competencia=${mes}`);
  assert.equal(semSessao.status, 401);
  console.log(`medidas (ms): ${JSON.stringify(medidas)}`);
  console.log('FECHAR_MES_CONECTADA_OK');
} finally {
  await navegador.close();
}
