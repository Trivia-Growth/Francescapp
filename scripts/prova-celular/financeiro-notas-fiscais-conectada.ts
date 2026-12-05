import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { statusErroHttp } from '../../packages/contracts/src/erros.ts';
import { caminhoNotasFiscais } from '../../packages/contracts/src/financeiro-notas-fiscais.ts';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const emailDrive = 'fiscal-fixture@example.test';
const raiz = 'drive-fiscal-fixture';
const pdf = Buffer.from('%PDF-1.7\n% arquivo fictício\n%%EOF\n');
const pastaClinica = 'drive-clinico-fixture';
const tipoPasta = 'application/vnd.google-apps.folder';

async function servirDrive() {
  const gravados = new Map<string, { mimeType: string; conteudo: Buffer }>();
  let falharPrimeiraResposta = true;
  const servidor = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const responder = (status: number, dados: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(dados));
    };
    if (url.pathname === '/contagem') return responder(200, gravados.size);
    if (url.pathname === '/google-oauth/token') return responder(200, { access_token: 'ficticio' });
    if (req.headers.authorization !== 'Bearer ficticio') return responder(401, {});
    if (url.pathname.endsWith('/generateIds')) return responder(200, { ids: [randomUUID()] });
    if (req.method === 'POST' && url.pathname === '/google-apis/upload/drive/v3/files') {
      const partes: Buffer[] = [];
      for await (const parte of req) partes.push(parte);
      const [metadado = '', conteudo = ''] = Buffer.concat(partes)
        .toString('latin1')
        .split(/\r\n--ffcm[^\r\n]+\r\n/);
      const ids = JSON.parse(metadado.slice(metadado.indexOf('\r\n\r\n') + 4)) as {
        id: string;
        parents: string[];
      };
      if (ids.parents[0] !== raiz) return responder(400, {});
      if (gravados.has(ids.id)) return responder(409, {});
      const [mime, corpo = ''] = conteudo.split('\r\n\r\n');
      gravados.set(ids.id, {
        mimeType: mime?.replace('content-type: ', '') ?? '',
        conteudo: Buffer.from(corpo, 'latin1'),
      });
      if (falharPrimeiraResposta) {
        falharPrimeiraResposta = false;
        return responder(503, { erro: 'resposta_ficticia_indisponivel' });
      }
      return responder(200, { id: ids.id });
    }
    const m = /^\/google-apis\/drive\/v3\/files\/([^/]+)(\/permissions)?$/.exec(url.pathname);
    const id = m?.[1];
    if (!id) return responder(501, {});
    const arquivo = gravados.get(id);
    if (m?.[2]) {
      if (id !== raiz && !arquivo) return responder(404, {});
      return responder(200, { permissions: [{ type: 'user', emailAddress: emailDrive }] });
    }
    if (id === raiz || id === pastaClinica)
      return responder(200, { id, driveId: id, mimeType: tipoPasta, trashed: false });
    if (!arquivo) return responder(404, {});
    if (url.searchParams.get('alt') === 'media') {
      res.writeHead(200, { 'content-type': arquivo.mimeType });
      res.end(arquivo.conteudo);
      return;
    }
    return responder(200, {
      id,
      driveId: raiz,
      parents: [raiz],
      mimeType: arquivo.mimeType,
      trashed: false,
    });
  });
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
  const endereco = servidor.address();
  assert.ok(endereco && typeof endereco === 'object');
  console.log(`http://127.0.0.1:${endereco.port}`);
}

async function provar() {
  const supabaseUrl = process.env.FFCM_SUPABASE_URL;
  const anon = process.env.FFCM_SUPABASE_ANON_KEY;
  const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
  const saida = process.env.FFCM_J12B_CAPTURAS;
  const projeto = process.env.FFCM_PILHA_PROJETO ?? 'ffcmapp';
  const porta = process.env.FFCM_SERVIDOR_LOCAL_PORTA;
  const drive = process.env.FFCM_PROVA_DRIVE;
  assert.ok(supabaseUrl && anon && segredoJwt && saida && porta && drive);
  assert.equal(new URL(supabaseUrl).hostname, '127.0.0.1');
  assert.equal(new URL(drive).hostname, '127.0.0.1');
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
  const caso = '40000000-0000-4000-8000-000000000031';
  const outroCaso = '40000000-0000-4000-8000-000000000032';
  const dia = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const mes = `${dia.slice(0, 7)}-01`;
  const cobranca = randomUUID();
  const recebimento = randomUUID();
  const turno = randomUUID();
  const tecnico = (
    await Promise.all(
      [1, 2, 4, 5].map(async (n) => {
        const concessao = sql(
          `select id from identidade.concessao_equipe where usuario_id='${pessoa(n)}'`,
        );
        const cifrado = await cifra.cifrar(`pessoa-ficticia-${n}@example.test`, {
          tabela: 'identidade.concessao_equipe',
          registro_id: concessao,
          campo: 'email',
          formato: 1,
        });
        return `update identidade.concessao_equipe set email_cifrado=${literal(JSON.stringify(cifrado))} where id='${concessao}';`;
      }),
    )
  ).join('\n');
  const nomes = (
    await Promise.all(
      [caso, outroCaso].map(async (id, indice) => {
        const cifrado = await cifra.cifrar(indice ? 'Marina Fictícia' : 'Gabriel Fictício', {
          tabela: 'cadastro.paciente',
          registro_id: id,
          campo: 'nome',
          formato: 1,
        });
        return `update cadastro.paciente set nome_cifrado=${literal(JSON.stringify(cifrado))}, nome_preferencia_cifrado=null where id='${id}';`;
      }),
    )
  ).join('\n');
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jsonCredencial = literal(
    JSON.stringify({
      client_email: emailDrive,
      private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    }),
  );
  sql(`
    begin;
    set local session_replication_role=replica;
    ${tecnico}
    ${nomes}
    update identidade.concessao_equipe set habilitado_financeiro=true where usuario_id='${pessoa(2)}';
    update identidade.concessao_equipe set perfil='financeiro', habilitado_financeiro=false where usuario_id='${pessoa(5)}';
    update public.usuario set perfil='financeiro', ativo=true where id='${pessoa(5)}';
    update identidade.sessao set encerrada_em=null where session_id='${sessao(4)}';
    insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
      values(gen_random_uuid(),'${caso}','${pessoa(4)}','${pessoa(1)}',
        '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}');
    with evento as (
      insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
      values(gen_random_uuid(),'${pessoa(1)}','fixture.j12b','acompanhamento_caso','${caso}','permitido',gen_random_uuid())
      returning id
    )
    insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
      select gen_random_uuid(),'${caso}',coalesce((select max(versao) from cadastro.acompanhamento_caso
        where paciente_id='${caso}'),0)+1,'ativo','${pessoa(4)}',evento.id,'${pessoa(1)}' from evento;
    update identidade.configuracao_sistema set valor='true'
      where chave in ('ffcm.financeiro.ativo','ffcm.pacientes.ativo','ffcm.portal_familia.ativo');
    update identidade.configuracao_sistema set valor=to_jsonb('${raiz}'::text) where chave='ffcm.financeiro.drive_pasta_raiz';
    insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,descricao,exposicao)
      values(gen_random_uuid(),'ffcm.documentos.drive_pasta_raiz',to_jsonb('${pastaClinica}'::text),
        'texto','Raiz clínica fictícia','Fixture de isolamento fiscal','servidor')
      on conflict (chave) do update set valor=excluded.valor;
    -- A restauração local é só de esquema. Cadastre a referência junto do valor fictício.
    insert into identidade.referencias_integracao_vault(referencia,formato)
      values('ffcmapp.integracao.google_drive','json') on conflict (referencia) do nothing;
    select vault.create_secret(${jsonCredencial}, 'ffcmapp.integracao.google_drive', 'fixture fiscal');
    insert into financeiro.cobranca (id,cobranca_id,versao,paciente_id,competencia,tipo,valor_centavos,vencimento,autor_usuario_id)
      values(gen_random_uuid(),'${cobranca}',1,'${caso}','${mes}','avulso',45000,'${dia}','${pessoa(5)}');
    insert into financeiro.recebimento(id,recebimento_id,versao,paciente_id,cobranca_id,valor_centavos,data,forma,autor_usuario_id)
      values(gen_random_uuid(),'${recebimento}',1,'${caso}','${cobranca}',45000,'${dia}','pix','${pessoa(5)}');
    insert into cadastro.turno(id,paciente_id,profissional_usuario_id,aberto_em,encerrado_em,situacao,parametros)
      values('${turno}','${caso}','${pessoa(2)}','${dia} 08:00:00+00','${dia} 12:00:00+00','encerrado','{}');
    insert into financeiro.valor_acordado_turno(id,profissional_usuario_id,valor_turno_centavos,vigencia,motivo_cifrado,autor_usuario_id)
      values(gen_random_uuid(),'${pessoa(2)}',28000,daterange('${mes}',null),
        '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}','${pessoa(1)}');
    commit;
  `);
  assert.equal(
    sql(`begin; set local role ffcmapp_segredo_integracao_executor;
    select length(identidade.ler_segredo_integracao_vault('ffcmapp.integracao.google_drive')) > 0;
    rollback;`),
    't',
    'A referência do Drive deve estar acessível ao executor do Vault',
  );
  assert.equal(
    sql(`begin; set local role ffcmapp_configuracao_leitor_executor;
    select identidade.ler_configuracao_sistema_publica()#>>'{ffcm.financeiro.drive_pasta_raiz,valor}';
    rollback;`),
    raiz,
    'A configuração do servidor deve expor a raiz fiscal',
  );
  const navegador = await chromium.launch();
  const corpo = {
    vinculo: { tipo: 'nf_familia', cobranca_id: cobranca, recebimento_id: recebimento },
    numero: 'NF-410',
    emitida_em: dia,
    valor_centavos: 45000,
    anexo: {
      arquivo_base64: pdf.toString('base64'),
      mime_type: 'application/pdf',
      tamanho_bytes: pdf.byteLength,
    },
  };
  let nota = '';
  try {
    for (const perfil of [
      { nome: 'financeiro', n: 5, modo: 'google' },
      { nome: 'administradora', n: 1, modo: 'google' },
      { nome: 'case-manager', n: 4, modo: 'google' },
      { nome: 'profissional', n: 2, modo: 'google' },
      { nome: 'familia', n: 6, modo: 'interno' },
    ]) {
      const conta = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, perfil.n, {
        fluxo,
        ...(perfil.modo === 'interno' ? { metodoAuth: 'password' } : {}),
      });
      for (const largura of [390, 1440]) {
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
        const gravar = (dados: object, chave: string) =>
          contexto.request.post(`${origem}${caminhoNotasFiscais}`, {
            headers: { ...headers, origin: origem, 'x-chave-idempotencia': chave },
            data: dados,
          });
        const listagem = `${caminhoNotasFiscais}?competencia=${mes}`;
        const permitido = perfil.n === 1 || perfil.n === 5;
        const listado = await direto(listagem);
        assert.equal(listado.status(), permitido ? 200 : 403, JSON.stringify(await listado.json()));
        if (!permitido) assert.equal('dados' in (await listado.json()), false);

        if (perfil.n === 5 && !nota) {
          const chave = randomUUID();
          const { anexo: _anexo, ...semAnexo } = corpo;
          assert.equal((await gravar(semAnexo, chave)).status(), statusErroHttp.entrada_invalida);
          const metaInvalida = (sobrepor: object) => ({
            ...corpo,
            anexo: { ...corpo.anexo, ...sobrepor },
          });
          assert.equal(
            (await gravar(metaInvalida({ mime_type: 'image/png' }), chave)).status(),
            statusErroHttp.entrada_invalida,
          );
          assert.equal(
            (await gravar(metaInvalida({ tamanho_bytes: 5_242_881 }), chave)).status(),
            statusErroHttp.entrada_invalida,
          );
          const interrompida = await gravar(corpo, chave);
          const falha = await interrompida.json();
          // O runtime pode reexecutar o envio. Em ambos os casos o arquivo fica único
          // e a repetição do pedido precisa devolver a mesma nota.
          assert.ok(
            [200, statusErroHttp.pendencia_externa].includes(interrompida.status()),
            JSON.stringify(falha),
          );
          if (interrompida.status() !== 200)
            assert.equal(falha.erro?.codigo, 'pendencia_externa', JSON.stringify(falha));
          assert.equal(await (await fetch(`${drive}/contagem`)).json(), 1);
          const segunda = await gravar(corpo, chave);
          assert.equal(segunda.status(), 200, JSON.stringify(await segunda.json()));
          nota = (await segunda.json()).dados.id;
          if (interrompida.status() === 200) assert.equal(falha.dados?.id, nota);
          assert.match(nota, /^[0-9a-f-]{36}$/);
          assert.equal(await (await fetch(`${drive}/contagem`)).json(), 1);
        }
        const anexo = await direto(`${caminhoNotasFiscais}/${nota}/anexo`);
        assert.equal(anexo.status(), permitido ? 200 : 403);
        if (permitido) {
          assert.deepEqual(await anexo.body(), pdf);
          assert.match(anexo.headers()['cache-control'] ?? '', /no-store/);
          assert.match(anexo.headers()['content-disposition'] ?? '', /^attachment/);
        }
        const pagina = await contexto.newPage();
        const erros: string[] = [];
        pagina.on('pageerror', (erro) => erros.push(erro.message));
        if (permitido) {
          await pagina.goto(`${origem}/#administracao/financeiro/notas-fiscais`);
          await expect(
            pagina.getByRole('heading', { name: 'Registrar nota ou recibo' }),
          ).toBeVisible();
          await expect(pagina.getByText('NF emitida à família · NF-410')).toBeVisible();
          if (perfil.n === 5) {
            await pagina.getByLabel('Família acompanhada').selectOption(caso);
            await pagina.getByLabel('Cobrança', { exact: true }).selectOption(cobranca);
            await pagina.getByLabel('Recebimento (opcional)').selectOption(recebimento);
          } else {
            const ultimoDia = new Date(
              Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0),
            ).getUTCDate();
            const consulta = new URLSearchParams({
              profissional_usuario_id: pessoa(2),
              periodo_inicio: mes,
              periodo_fim: `${mes.slice(0, 8)}${ultimoDia}`,
            });
            const apuracao = await direto(`/api/financeiro/apuracoes?${consulta}`);
            const corpoApuracao = await apuracao.json();
            assert.equal(apuracao.status(), 200, JSON.stringify(corpoApuracao));
            assert.ok(
              corpoApuracao.dados.linhas.some(
                (linha: { turno_id: string; situacao: string }) =>
                  linha.turno_id === turno && linha.situacao === 'apurada',
              ),
              'A API de apuração deve retornar o turno encerrado com vigência',
            );
            await pagina.getByLabel('Tipo de documento').selectOption('recibo_profissional');
            await pagina.getByLabel('Profissional', { exact: true }).selectOption(pessoa(2));
            await pagina.getByLabel('Turno apurado').selectOption(turno);
            if (largura === 390) {
              await pagina.getByLabel('Número', { exact: true }).fill('REC-28');
              await pagina.getByLabel('Valor em reais').fill('280,00');
              await pagina.getByLabel('Data de emissão').fill(dia);
              await pagina.getByLabel('Anexo', { exact: true }).setInputFiles({
                name: 'recibo-ficticio.pdf',
                mimeType: 'application/pdf',
                buffer: pdf,
              });
              const [salvamento] = await Promise.all([
                pagina.waitForResponse(
                  (resposta) =>
                    new URL(resposta.url()).pathname === caminhoNotasFiscais &&
                    resposta.request().method() === 'POST',
                ),
                pagina.getByRole('button', { name: 'Salvar registro fiscal' }).click(),
              ]);
              assert.equal(salvamento.status(), 200, JSON.stringify(await salvamento.json()));
              await expect(pagina.getByText('Registro fiscal salvo.')).toBeVisible();
              await expect(
                pagina.getByText('Recibo recebido do profissional · REC-28'),
              ).toBeVisible();
              await pagina.getByLabel('Profissional', { exact: true }).selectOption(pessoa(2));
              await pagina.getByLabel('Turno apurado').selectOption(turno);
            }
          }
        } else {
          await pagina.goto(`${origem}/#administracao/financeiro/notas-fiscais`);
          await pagina.waitForLoadState('networkidle');
          await expect(
            pagina.getByRole('heading', { name: 'Registrar nota ou recibo' }),
          ).toHaveCount(0);
          await expect(pagina.getByRole('link', { name: 'Notas fiscais' })).toHaveCount(0);
        }
        const fontes = await pagina.evaluate(async () => {
          await document.fonts.ready;
          return Array.from(document.fonts)
            .filter((fonte) => fonte.status === 'loaded')
            .map((fonte) => fonte.family.replaceAll('"', ''));
        });
        if (permitido) {
          assert.ok(fontes.includes('DM Sans'));
          assert.ok(fontes.includes('Cormorant Garamond'));
        }
        assert.equal(
          await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
        );
        assert.deepEqual(erros, []);
        await pagina.screenshot({
          path: join(saida, `${perfil.nome}-${largura}.png`),
          fullPage: true,
        });
        await contexto.close();
      }
    }
    const semSessao = await fetch(`${origem}${caminhoNotasFiscais}?competencia=${mes}`);
    assert.equal(semSessao.status, 401);
    assert.equal(
      sql(
        `select count(*) from financeiro.nota_fiscal where sha256='${createHash('sha256').update(pdf).digest('hex')}'`,
      ),
      '2',
    );
    assert.equal(await (await fetch(`${drive}/contagem`)).json(), 2);
    console.log('J12B_CONECTADA_OK');
  } finally {
    await navegador.close();
  }
}

if (process.argv.includes('--drive')) await servirDrive();
else await provar();
