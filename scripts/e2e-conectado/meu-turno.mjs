import assert from 'node:assert/strict';
import { readFileSync, readlinkSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as esperar } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';

export async function semearTurno({
  semente,
  usuario,
  caso,
  literal,
  envelope,
  operacao,
  email,
  cifra,
}) {
  // A fixture comum usa envelopes sem material decifrável nos cadastros de equipe.
  // Execução e Passagem leem esses rótulos, portanto semeamos texto fictício com a
  // chave de teste e o mesmo vínculo autenticado a cada campo que o serviço exige.
  for (const ator of [3, 4]) {
    const id = operacao(ator);
    const nome = await cifra.cifrar(`Profissional fictício ${ator}`, {
      tabela: 'identidade.acesso_gerenciado',
      registro_id: id,
      campo: 'nome',
      formato: 1,
    });
    const endereco = await cifra.cifrar(email(ator), {
      tabela: 'identidade.concessao_equipe',
      registro_id: id,
      campo: 'email',
      formato: 1,
    });
    semente.push(
      `update identidade.acesso_gerenciado set nome_cifrado=${literal(JSON.stringify(nome))}::jsonb
        where operacao_id=${literal(id)};`,
      `update identidade.concessao_equipe set email_cifrado=${literal(JSON.stringify(endereco))}::jsonb
        where id=${literal(id)};`,
    );
  }
  semente.push(
    `insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
      values(gen_random_uuid(),${literal(caso(1))},${literal(usuario(4))},${literal(usuario(1))},${envelope});`,
    // A restauração oficial traz o esquema, não o conteúdo da tabela de configuração.
    `insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
      select gen_random_uuid(), chave, valor::jsonb, tipo, 'Prova fictícia de turno', 'servidor'
      from (values
        ('ffcm.turno.ativo','true','booleano'),
        ('ffcm.diario.ativo','true','booleano'),
        ('ffcm.turno.duracao_padrao_minutos','"480"','texto'),
        ('ffcm.turno.tolerancia_atraso_minutos','"15"','texto'),
        ('ffcm.turno.tratamento_nao_encerrado','"sinalizar_pendencia"','texto'),
        ('ffcm.diario.areas_sintese','["Área fictícia"]','lista'),
        ('ffcm.turno.area_passagem','"Área fictícia"','texto')
      ) v(chave,valor,tipo)
      on conflict (chave) do update set valor=excluded.valor;`,
  );
}

export async function demonstrarTurno({ origem, sql, email, senha, caso }) {
  await aguardarApi();
  const acesso = join(process.env.TMPDIR, 'acessos-ficticios.txt');
  const papeis = new Map([
    [3, 'Profissional remetente'],
    [4, 'Profissional seguinte'],
    [1, 'Administração'],
    [6, 'Família gerenciada'],
  ]);
  writeFileSync(
    acesso,
    `${[...papeis].map(([id, papel]) => `${papel}\t${email(id)}\t${senha}`).join('\n')}
Caso1: ${origem}/#paciente/${caso(1)}/meu-turno
Caso3 sem vínculo profissional: ${origem}/#paciente/${caso(3)}/meu-turno
`,
    { mode: 0o600, flag: 'wx' },
  );
  const entrada = createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log(`Abra ${origem} · acessos fictícios em ${acesso}`);
    console.log(
      `Hora inicial no banco do laboratório: ${sql("select to_char(clock_timestamp() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS');")} America/Sao_Paulo`,
    );
    for await (const comando of entrada) {
      if (comando.trim() === 'sair') break;
    }
  } finally {
    entrada.close();
    unlinkSync(acesso);
  }
}

async function aguardarApi() {
  const url = 'http://127.0.0.1:56821/rest/v1/';
  for (let tentativa = 0; tentativa < 30; tentativa++) {
    const resposta = await fetch(url, {
      headers: {
        apikey: process.env.FFCM_SUPABASE_ANON_KEY,
        'Accept-Profile': 'api',
      },
      redirect: 'error',
    });
    if (resposta.ok) return;
    await esperar(1_000);
  }
  throw new Error('A API do laboratório não publicou o schema api em 30 s.');
}

function pesoJs(build, pedidos) {
  const html = readFileSync(join(build, 'index.html'), 'utf8');
  const iniciais = new Set(html.match(/\/assets\/[\w.-]+\.js/g) ?? []);
  assert.ok(iniciais.size > 0);
  const rota = new Set(
    pedidos.filter((p) => /^\/assets\/[\w.-]+\.js$/.test(p) && !iniciais.has(p)),
  );
  const bytes = (arquivos) =>
    [...arquivos].reduce(
      (total, arquivo) => total + gzipSync(readFileSync(join(build, arquivo)), { level: 9 }).length,
      0,
    );
  return { inicial: bytes(iniciais), adicionalAteAcao: bytes(rota) };
}

const turno = (pagina) => pagina.locator('[data-turno-proprio]');
const mutacao = (resposta, caminho) =>
  resposta.request().method() === 'POST' && new URL(resposta.url()).pathname === caminho;
const rotaDeEquipe = (caminho) => /\/turnos(?:\/|$)|\/execucao-turno(?:\/|$)/.test(caminho);
const ocultar = (pagina, hidden) =>
  pagina.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

const observarCsp = (pagina, etapa) =>
  pagina.evaluate((nome) => {
    globalThis.violacoesDaProvaTurno = [];
    globalThis.estiloTravaDaProvaTurno = false;
    globalThis.etapaDaProvaTurno = nome;
    new MutationObserver((mudancas) => {
      for (const mudanca of mudancas) {
        for (const no of mudanca.addedNodes) {
          if (no.nodeName === 'STYLE' && no.textContent.includes('data-scroll-locked')) {
            globalThis.estiloTravaDaProvaTurno = true;
          }
        }
      }
    }).observe(document.head, { childList: true });
    document.addEventListener('securitypolicyviolation', (evento) => {
      globalThis.violacoesDaProvaTurno.push({
        etapa: globalThis.etapaDaProvaTurno,
        diretiva: evento.effectiveDirective,
        recursoInline: evento.blockedURI === 'inline',
        linha: evento.lineNumber,
        fonteJs: evento.sourceFile.split('/').at(-1),
      });
    });
  }, etapa);

export async function provarTurno({
  chromium,
  expect,
  origem,
  fase,
  emitir,
  sql,
  literal,
  caso,
  usuario,
  loginHttp,
  abrir,
  revogar,
}) {
  const caminho = (n = 1) => `/api/pacientes/${caso(n)}/turnos`;
  const passagemAutomatica = process.env.FFCM_PROVA_TURNO_PASSAGEM_AUTOMATICA === '1';
  const rota = (n = 1) => `${origem}/#paciente/${caso(n)}/meu-turno`;
  const abrirTurno = (pagina) =>
    turno(pagina).getByRole('button', { name: /^(Abrir meu turno|Abrir plantão)$/ });
  const confirmar = (pagina) =>
    turno(pagina).getByRole('checkbox', { name: /Confirmo que desejo abrir/ });
  const passagem = (pagina) =>
    turno(pagina).getByRole('button', { name: 'Passagem e encerramento', exact: true });
  const post = (pagina, sufixo) => {
    const resposta = pagina.waitForResponse((resposta) =>
      mutacao(resposta, `${caminho()}/${sufixo}`),
    );
    // A espera precisa estar instalada antes do clique, que também pode falhar.
    void resposta.catch(() => {});
    return resposta;
  };
  const estadoBanco = (ator) =>
    JSON.parse(
      sql(`
      select jsonb_build_object(
        'linhas', (select count(*) from cadastro.turno where paciente_id=${literal(caso(1))}
          and profissional_usuario_id=${literal(usuario(ator))}),
        'aberturas', (select count(*) from operacao.requisicao where ator_usuario_id=${literal(usuario(ator))}
          and operacao='api.abrir_turno' and estado='concluida'),
        'encerramentos', (select count(*) from operacao.requisicao where ator_usuario_id=${literal(usuario(ator))}
          and operacao='api.encerrar_turno' and estado='concluida')
      );
    `),
    );
  async function obter(endpoint, headers, status) {
    const resposta = await fetch(origem + endpoint, { headers, redirect: 'error' });
    const { dados, erro } = await resposta.json();
    assert.equal(
      resposta.status,
      status,
      `${endpoint.replace(/[a-f\d-]{36}/gi, ':id')} · ${erro?.codigo ?? 'sem código'}`,
    );
    if (status >= 400) assert.equal(dados, undefined);
    return dados;
  }

  async function abrirPelaCarteira(pagina) {
    await pagina.goto(`${origem}/#carteira`);
    const linha = pagina.locator(`#lista-view [data-paciente-id="${caso(1)}"]`).first();
    await linha.press('Enter');
    const ficha = pagina.locator('#ficha-view');
    await expect(ficha.locator('#ficha-title')).toHaveText('Caso Fictício 1');
    await ficha.locator('#ficha-mais-secoes summary').press('Enter');
    await ficha
      .locator('#ficha-mais-secoes')
      .getByRole('button', { name: 'Meu turno', exact: true })
      .press('Enter');
    await expect(pagina).toHaveURL(rota());
    return linha;
  }

  await aguardarApi();
  const pro = await loginHttp(3);
  const familia = await loginHttp(6);
  const administrador = await loginHttp(1);
  await fase(
    'HTTP | turno vazio, caso alheio, sessão ausente e perfis sem turno próprio',
    async () => {
      assert.ok(await obter('/api/turnos/barreira', pro, 200));
      assert.equal(await obter(`${caminho()}/atual`, pro, 200), null);
      await obter(`${caminho(3)}/atual`, pro, 403);
      await obter(`${caminho()}/atual`, familia, 403);
      await obter(`${caminho()}/atual`, administrador, 403);
      await obter(
        `${caminho()}/atual`,
        { 'x-fluxo': pro['x-fluxo'], 'x-sessao': pro['x-sessao'] },
        401,
      );
    },
  );

  const navegador = await chromium.launch();
  const medidas = {};
  const falhasDeMedicao = [];
  let violacoesDeEscrita = [];
  let falhaDeRegistro;
  try {
    const candidato = readlinkSync('web/dist');
    const base = process.env.FFCM_PROVA_TURNO_BASE;
    for (const [versao, build] of [
      ['base', base],
      ['candidato', candidato],
    ]) {
      if (build !== candidato) {
        unlinkSync('web/dist');
        symlinkSync(build, 'web/dist');
      }
      try {
        medidas[versao] = [];
        for (const largura of [390, 1440]) {
          for (let indice = 0; indice < 3; indice++) {
            const pedidos = [];
            const { pagina, contexto, erros } = await abrir(navegador, 3, pedidos);
            try {
              await pagina.setViewportSize({ width: largura, height: 900 });
              await expect(pagina.locator('#login-view')).toBeHidden();
              await pagina.waitForLoadState('networkidle');
              const get = [];
              await pagina.route(`${origem}/api/**`, async (interceptada) => {
                const req = interceptada.request();
                if (req.method() === 'GET') get.push(new URL(req.url()).pathname);
                try {
                  const resposta = await interceptada.fetch({ maxRedirects: 0 });
                  const corpo = await resposta.body();
                  await esperar(300);
                  if (!pagina.isClosed()) {
                    await interceptada.fulfill({
                      status: resposta.status(),
                      headers: resposta.headers(),
                      body: corpo,
                    });
                  }
                } catch {
                  // A navegação ou o encerramento da página pode cancelar o pedido em voo.
                  await interceptada.abort().catch(() => {});
                }
              });
              const inicioDosPedidos = pedidos.length;
              const antes = performance.now();
              await pagina.goto(rota());
              await expect(confirmar(pagina)).toBeEnabled({ timeout: 15_000 });
              const primeiraAcaoMs = Math.round(performance.now() - antes);
              await pagina.waitForLoadState('networkidle');
              const porRota = get.map((p) => p.replace(/[a-f\d-]{36}/gi, ':id'));
              const peso = pesoJs(build, pedidos.slice(inicioDosPedidos));
              medidas[versao].push({ largura, primeiraAcaoMs, get: get.length, porRota, ...peso });
              assert.deepEqual(erros, []);
            } catch (erro) {
              if (process.env.PROVA_DEBUG_LOCAL === '1') {
                writeFileSync(
                  join(process.env.TMPDIR, `medicao-${versao}-${largura}.log`),
                  String(erro.stack),
                  { mode: 0o600 },
                );
              }
              throw new Error(`A medição ${versao} a ${largura} px não confirmou ação.`);
            } finally {
              await contexto.close();
            }
          }
        }
        emitir(`Chromium | ${versao}: seis visitas a 300 ms por resposta`);
      } catch (erro) {
        falhasDeMedicao.push(erro.message);
        emitir(erro.message);
      } finally {
        if (build !== candidato) {
          unlinkSync('web/dist');
          symlinkSync(candidato, 'web/dist');
        }
      }
    }
    writeFileSync(
      join(process.env.TMPDIR, 'medidas-turno.json'),
      `${JSON.stringify(medidas, null, 2)}\n`,
    );

    await fase('Chromium | 320 px, alcance e confirmação explícita', async () => {
      const { pagina, contexto } = await abrir(navegador, 3);
      try {
        await pagina.setViewportSize({ width: 320, height: 844 });
        await pagina.goto(rota());
        await expect(confirmar(pagina)).toBeEnabled();
        await expect(abrirTurno(pagina)).toBeDisabled();
        await confirmar(pagina).focus();
        await confirmar(pagina).press('Space');
        await confirmar(pagina).press('Tab');
        await expect(abrirTurno(pagina)).toBeFocused();
        assert.ok(
          await turno(pagina).evaluate(
            (no) =>
              no.scrollWidth === no.clientWidth &&
              document.documentElement.scrollWidth === document.documentElement.clientWidth,
          ),
        );
      } finally {
        await contexto.close();
      }
    });

    const pedidos = [];
    const { pagina, contexto, erros } = await abrir(navegador, 3, pedidos);
    let aberto;
    let encerrado;
    try {
      await pagina.setViewportSize({ width: 390, height: 844 });
      const linha = await abrirPelaCarteira(pagina);
      await observarCsp(pagina, 'abertura e recuperação');
      await fase(
        'Chromium + HTTP + SQL | abrir, perder resposta após commit e recuperar sem nova escrita',
        async () => {
          await expect(confirmar(pagina)).toBeEnabled();
          await expect(abrirTurno(pagina)).toBeDisabled();
          const operacoes = [];
          let repetirAbertura;
          await pagina.route(`${origem}${caminho()}/abrir`, async (interceptada) => {
            const resposta = await interceptada.fetch({ maxRedirects: 0 });
            operacoes.push(resposta.status());
            if (resposta.ok()) {
              aberto = (await resposta.json()).dados;
              const original = interceptada.request();
              const headers = await original.allHeaders();
              const data = original.postDataBuffer();
              repetirAbertura = () =>
                contexto.request.post(original.url(), { headers, data, maxRedirects: 0 });
            }
            return interceptada.abort('failed');
          });
          await confirmar(pagina).check();
          await abrirTurno(pagina).press('Enter');
          const recuperar = turno(pagina).getByRole('button', {
            name: 'Recuperar operação pendente',
          });
          await expect(recuperar).toBeFocused();
          await expect(turno(pagina).locator('time:visible')).toHaveCount(0);
          assert.deepEqual(operacoes, [200]);
          assert.equal(aberto.situacao, 'aberto');
          assert.equal(aberto.versao, 1);
          assert.deepEqual(estadoBanco(3), { linhas: 1, aberturas: 1, encerramentos: 0 });
          emitir(`Banco | abertura ${aberto.aberto_em}, uma linha e uma requisição concluída`);
          await turno(pagina).getByRole('button', { name: 'Atualizar turno' }).click();
          await expect(recuperar).toBeEnabled();
          await ocultar(pagina, true);
          await expect(recuperar).toBeHidden();
          await ocultar(pagina, false);
          await expect(recuperar).toBeEnabled();
          // Reenvio explícito na camada HTTP, com a reserva, a chave e a sessão do clique.
          // O navegador permanece sem recibo e ainda precisa usar a recuperação da interface.
          const repetida = await repetirAbertura();
          assert.equal(repetida.status(), 200, 'Reenvio da mesma abertura com reserva confirmada');
          assert.deepEqual((await repetida.json()).dados, aberto);
          assert.deepEqual(estadoBanco(3), { linhas: 1, aberturas: 1, encerramentos: 0 });
          emitir(
            'HTTP + SQL | reenvio explícito da abertura devolveu o mesmo turno e manteve um commit',
          );
          const antes = pedidos.length;
          await recuperar.press('Enter');
          await expect(
            turno(pagina).getByText('Resultado recuperado e consulta atualizada.'),
          ).toBeVisible();
          await expect(turno(pagina).locator('time').first()).toHaveAttribute(
            'datetime',
            aberto.aberto_em,
          );
          assert.deepEqual(operacoes, [200]);
          const trilha = pedidos.slice(antes);
          const consulta = trilha.indexOf(`${caminho()}/${aberto.turno_id}`);
          assert.ok(consulta >= 0 && trilha.indexOf('/api/turnos/barreira/reconhecer') > consulta);
          assert.deepEqual(estadoBanco(3), { linhas: 1, aberturas: 1, encerramentos: 0 });
        },
      );
      await pagina.getByRole('button', { name: 'Voltar aos casos' }).click();
      await expect(linha).toBeFocused();
      await abrirPelaCarteira(pagina);
      emitir('Chromium | retorno à mesma linha da Carteira com foco');

      try {
        await pagina.evaluate(() => {
          globalThis.etapaDaProvaTurno = 'execução do cuidado';
        });
        await fase(
          'Chromium | reconciliação e ocorrência registradas pela execução real',
          async () => {
            const execucao = `/api/pacientes/${caso(1)}/execucao-turno`;
            const atividade = turno(pagina).getByRole('button', { name: 'Registrar atividade' });
            const reconciliacao = pagina.waitForResponse((resposta) =>
              mutacao(resposta, `${execucao}/reconciliar`),
            );
            const catalogo = pagina.waitForResponse(
              (resposta) => new URL(resposta.url()).pathname === `${execucao}/catalogo`,
            );
            // As duas esperas já estão instaladas quando o navegador aciona a execução.
            const leituras = Promise.allSettled([reconciliacao, catalogo]);
            await atividade.press('Enter');
            for (const [nome, leitura] of ['reconciliação', 'catálogo'].entries()) {
              const resultado = (await leituras)[nome];
              if (resultado.status === 'rejected')
                throw new Error(`${leitura}: resposta não observada`);
              const resposta = resultado.value;
              const { erro } = await resposta.json();
              assert.equal(
                resposta.status(),
                200,
                `${leitura}: ${erro?.codigo ?? 'sem erro público'}`,
              );
            }
            await expect(
              turno(pagina).getByRole('region', { name: 'Execução do cuidado' }),
            ).toBeFocused();
            await expect(
              turno(pagina).getByRole('button', { name: 'Registrar ocorrência' }),
            ).toBeEnabled();
            await turno(pagina).getByRole('button', { name: 'Registrar ocorrência' }).click();
            const registro = turno(pagina).locator('[data-editor-turno]');
            await registro
              .getByLabel('Descrição da ocorrência')
              .fill('Ocorrência fictícia de validação.');
            await registro.getByLabel('Providência tomada').fill('Registro textual fictício.');
            // O campo nativo tem precisão de minuto. Use o primeiro minuto inteiro
            // após a abertura confirmada e aguarde o relógio do banco chegar nele.
            const minuto = Math.ceil(Date.parse(aberto.aberto_em) / 60_000) * 60_000;
            const agora = Number(
              sql('select floor(extract(epoch from clock_timestamp()) * 1000);'),
            );
            await esperar(Math.max(0, minuto - agora + 250));
            const local = new Intl.DateTimeFormat('sv-SE', {
              timeZone: 'America/Sao_Paulo',
              dateStyle: 'short',
              timeStyle: 'short',
            })
              .format(new Date(minuto))
              .replace(' ', 'T');
            await registro.getByLabel('Data e horário da ocorrência').fill(local);
            const gravacao = pagina.waitForResponse((resposta) => mutacao(resposta, execucao));
            await registro.getByRole('button', { name: 'Registrar', exact: true }).click();
            assert.equal((await gravacao).status(), 200);
            const ocorrencias = Number(
              sql(`select count(*) from cadastro.turno_execucao_registro
          where turno_id=${literal(aberto.turno_id)} and classe='ocorrencia';`),
            );
            assert.equal(ocorrencias, 1);
          },
        );
      } catch (erro) {
        falhaDeRegistro = erro;
        emitir(`Pendente | ${erro.message}`);
      }
      await fase('Chromium | guarda de rascunho, publicação e encerramento real', async () => {
        await passagem(pagina).press('Enter');
        const editor = turno(pagina).getByRole('textbox', { name: /Atividade \(obrigatória/ });
        await editor.fill('Registro e passagem fictícios da prova local.');
        await expect(turno(pagina).getByRole('button', { name: 'Encerrar meu turno' })).toHaveCount(
          0,
        );
        await pagina.evaluate(() => {
          globalThis.etapaDaProvaTurno = 'guarda de saída com síntese em edição';
        });
        await pagina.getByRole('button', { name: 'Voltar aos casos' }).click();
        const dialogo = pagina.getByRole('dialog');
        await expect(dialogo).toBeVisible();
        await dialogo.getByRole('button', { name: /continuar|ficar/i }).click();
        await pagina.evaluate(() => {
          globalThis.etapaDaProvaTurno = 'publicação e encerramento';
        });
        await expect(editor).toHaveValue('Registro e passagem fictícios da prova local.');
        const data = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(
          new Date(aberto.aberto_em),
        );
        await turno(pagina)
          .getByRole('textbox', { name: /Data do atendimento/ })
          .fill(data);
        const caminhoPassagem = `${caminho()}/${aberto.turno_id}/passagem`;
        const botaoPublicar = turno(pagina).getByRole('button', {
          name: 'Publicar resumo para o próximo turno',
        });
        const publicacao = post(pagina, `${aberto.turno_id}/passagem`);
        const releitura = pagina.waitForResponse(
          (resposta) =>
            resposta.request().method() === 'GET' &&
            new URL(resposta.url()).pathname === caminhoPassagem,
        );
        void releitura.catch(() => {});
        await botaoPublicar.click();
        const gravada = await publicacao;
        assert.equal(gravada.status(), 200);
        const consultada = await releitura;
        assert.equal(consultada.status(), 200);
        const { conteudo, versao_esperada: versaoEsperada } = gravada.request().postDataJSON();
        const { propria } = (await consultada.json()).dados;
        assert.ok(propria, 'O GET após publicar não retornou a síntese própria.');
        assert.equal(propria.versao_passagem, versaoEsperada + 1);
        emitir(
          `Passagem | versão esperada ${versaoEsperada}, lida ${propria.versao_passagem}; campos enviados ${Object.keys(conteudo).join(', ')}, lidos ${Object.keys(propria.conteudo).join(', ')}`,
        );
        assert.deepEqual(propria.conteudo, conteudo);
        emitir('Passagem | conteúdo enviado e lido estruturalmente igual');
        assert.equal(
          Number(
            sql(`select count(*) from cadastro.diario_turno_passagem
            where turno_id=${literal(aberto.turno_id)};`),
          ),
          1,
        );
        emitir('HTTP + SQL | síntese publicada e relida na versão 1');
        const fim = turno(pagina).getByRole('button', { name: 'Encerrar meu turno' });
        try {
          await expect(fim).toBeDisabled();
        } catch (erro) {
          if (JSON.stringify(propria.conteudo) === JSON.stringify(conteudo)) throw erro;
          emitir(
            'Interface | conteúdo equivalente com ordem de chaves distinta; reabrindo o turno para ler a síntese já publicada',
          );
          await pagina.getByRole('button', { name: 'Voltar aos casos' }).click();
          await pagina
            .getByRole('dialog')
            .getByRole('button', { name: 'Descartar', exact: true })
            .click();
          await abrirPelaCarteira(pagina);
          await passagem(pagina).click();
          await expect(fim).toBeDisabled();
        }
        await turno(pagina)
          .getByRole('checkbox', { name: /Confirmo o encerramento/ })
          .check();
        const fechamento = post(pagina, 'encerrar');
        await fim.click();
        const confirmacao = await fechamento;
        assert.equal(confirmacao.status(), 200);
        encerrado = (await confirmacao.json()).dados;
        assert.equal(encerrado.situacao, 'encerrado');
        assert.equal(encerrado.versao, 2);
        assert.equal(encerrado.aberto_em, aberto.aberto_em);
        assert.ok(Date.parse(encerrado.encerrado_em) >= Date.parse(aberto.aberto_em));
        await expect(
          turno(pagina).locator(`time[datetime="${encerrado.encerrado_em}"]`),
        ).toBeVisible();
        assert.deepEqual(estadoBanco(3), { linhas: 1, aberturas: 1, encerramentos: 1 });
        emitir(`Banco | encerramento ${encerrado.encerrado_em}, mesma linha e versão 2`);
      });
      violacoesDeEscrita = await pagina.evaluate(() => globalThis.violacoesDaProvaTurno ?? []);
      emitir(`CSP | ${JSON.stringify(violacoesDeEscrita)}`);
      assert.deepEqual(erros, []);
    } finally {
      await contexto.close();
    }

    await fase(
      'Chromium | profissional seguinte consulta a passagem e só a ação explícita grava ciência',
      async () => {
        const seguinte = await abrir(navegador, 4);
        try {
          const visitasPassagem = [];
          seguinte.pagina.on('request', (pedido) => {
            if (/\/passagem(?:\/ciencia)?$/.test(new URL(pedido.url()).pathname))
              visitasPassagem.push(pedido.method());
          });
          await seguinte.pagina.goto(rota());
          await confirmar(seguinte.pagina).check();
          const resposta = post(seguinte.pagina, 'abrir');
          await abrirTurno(seguinte.pagina).click();
          const confirmada = await resposta;
          assert.equal(confirmada.status(), 200);
          const { turno_id: id } = (await confirmada.json()).dados;
          if (passagemAutomatica) {
            await expect(
              turno(seguinte.pagina).getByText('Passagem anterior pendente de ciência'),
            ).toBeVisible();
            assert.deepEqual(visitasPassagem, ['GET']);
          }
          await passagem(seguinte.pagina).click();
          const ciencia = turno(seguinte.pagina).getByRole('button', {
            name: 'Registrar minha ciência',
          });
          await expect(ciencia).toBeEnabled();
          const totalCiencia = () =>
            Number(
              sql(
                `select count(*) from cadastro.diario_ciencia_turno where turno_destinatario_id=${literal(id)};`,
              ),
            );
          assert.equal(totalCiencia(), 0);
          assert.deepEqual(visitasPassagem, ['GET']);
          const confirmacao = post(seguinte.pagina, `${id}/passagem/ciencia`);
          await ciencia.click();
          assert.equal((await confirmacao).status(), 200);
          assert.equal(totalCiencia(), 1);
          if (passagemAutomatica) {
            await expect(
              turno(seguinte.pagina).getByText('Passagem anterior pendente de ciência'),
            ).toHaveCount(0);
          }
          if (process.env.FFCM_PROVA_TURNO_REVALIDAR_PASSAGEM === '1') {
            const { pagina } = seguinte;
            const { promise: retida, resolve: liberar } = Promise.withResolvers();
            const leituras = [];
            await pagina.route(`${origem}${caminho()}/${id}/passagem`, async (interceptada) => {
              if (interceptada.request().method() !== 'GET') return interceptada.continue();
              const resposta = await interceptada.fetch({ maxRedirects: 0 });
              leituras.push(resposta.status());
              if (leituras.length === 1) await retida;
              return interceptada.fulfill({ response: resposta });
            });
            try {
              await pagina.reload();
              await expect.poll(() => leituras.length).toBe(1);
              await passagem(pagina).click();
              const atualizar = turno(pagina).getByRole('button', { name: 'Atualizar turno' });
              await atualizar.click();
              await expect(atualizar).toBeEnabled();
              assert.deepEqual(leituras, [200]);
              const voltar = pagina.getByRole('button', { name: 'Voltar aos casos' });
              await voltar.focus();
              liberar();
              await expect.poll(() => leituras.length).toBe(2);
              await expect(turno(pagina).getByText(/Ciência registrada por/)).toBeVisible();
              await expect(voltar).toBeFocused();
              assert.deepEqual(leituras, [200, 200]);
              assert.equal(totalCiencia(), 1);
              emitir('HTTP + Chromium | atualização em curso fez novo GET e preservou o foco');
            } finally {
              liberar();
            }
          }
        } finally {
          await seguinte.contexto.close();
        }
      },
    );

    if (violacoesDeEscrita.some(({ diretiva }) => diretiva === 'style-src-elem')) {
      const isolamento = {};
      for (const [versao, build] of [
        ['base', base],
        ['candidato', candidato],
      ]) {
        if (build !== candidato) {
          unlinkSync('web/dist');
          symlinkSync(build, 'web/dist');
        }
        try {
          const isolada = await abrir(navegador, 4);
          try {
            const { pagina } = isolada;
            await pagina.setViewportSize({ width: 390, height: 844 });
            await abrirPelaCarteira(pagina);
            const editor = turno(pagina).getByRole('textbox', { name: /Atividade \(obrigatória/ });
            if (versao === 'candidato') await passagem(pagina).click();
            await editor.fill('Rascunho fictício para isolar a guarda.');
            await observarCsp(pagina, 'guarda de saída isolada');
            await pagina.getByRole('button', { name: 'Voltar aos casos' }).click();
            const dialogo = pagina.getByRole('dialog');
            await expect(dialogo).toBeVisible();
            await dialogo.getByRole('button', { name: /continuar|ficar/i }).click();
            await expect(editor).toHaveValue('Rascunho fictício para isolar a guarda.');
            isolamento[versao] = await pagina.evaluate(() => ({
              violacoes: globalThis.violacoesDaProvaTurno,
              estiloTrava: globalThis.estiloTravaDaProvaTurno,
            }));
          } finally {
            await isolada.contexto.close();
          }
        } catch (erro) {
          if (process.env.PROVA_DEBUG_LOCAL === '1') {
            writeFileSync(join(process.env.TMPDIR, `csp-${versao}.log`), String(erro.stack), {
              mode: 0o600,
            });
          }
          isolamento[versao] = { erro: 'A guarda isolada não chegou à confirmação.' };
        } finally {
          if (build !== candidato) {
            unlinkSync('web/dist');
            symlinkSync(candidato, 'web/dist');
          }
        }
      }
      emitir(`CSP | isolamento da guarda: ${JSON.stringify(isolamento)}`);
    }

    await fase(
      'HTTP + Chromium | módulo indisponível, retorno, revogação de vínculo e sessão',
      async () => {
        const revogada = await abrir(navegador, 3);
        try {
          sql(
            "update identidade.configuracao_sistema set valor='false' where chave='ffcm.turno.ativo';",
          );
          const statusAtual = async () =>
            (await fetch(`${origem}${caminho()}/atual`, { headers: pro, redirect: 'error' }))
              .status;
          await expect.poll(statusAtual, { timeout: 38_000, intervals: [3_000] }).toBe(503);
          await obter(`${caminho()}/atual`, pro, 503);
          await revogada.pagina.goto(rota());
          await expect(
            turno(revogada.pagina).getByText(/Não foi possível consultar seu turno/),
          ).toBeVisible();
          await expect(abrirTurno(revogada.pagina)).toHaveCount(0);
          sql(
            "update identidade.configuracao_sistema set valor='true' where chave='ffcm.turno.ativo';",
          );
          await expect.poll(statusAtual, { timeout: 38_000, intervals: [3_000] }).toBe(200);
          await turno(revogada.pagina).getByRole('button', { name: 'Atualizar turno' }).click();
          await expect(
            turno(revogada.pagina).getByText('Encerrado', { exact: true }),
          ).toBeVisible();
          emitir('HTTP + Chromium | turno indisponível (503) e retorno (200)');
          revogar(1);
          await obter(`${caminho()}/atual`, pro, 403);
          await obter('/api/sessao', pro, 200);
          await ocultar(revogada.pagina, true);
          await ocultar(revogada.pagina, false);
          await expect(turno(revogada.pagina)).toHaveCount(0);
          emitir('HTTP + Chromium | vínculo revogado (403) com sessão ainda válida (200)');
          sql(`update identidade.sessao s set revogada_em=clock_timestamp(),
          revogada_por_usuario_id=${literal(usuario(1))},
          motivo_revogacao_cifrado=(select motivo_cifrado from identidade.concessao_equipe c
            where c.id=s.concessao_id)
          where s.usuario_id=${literal(usuario(3))} and s.revogada_em is null;`);
          await obter('/api/sessao', pro, 401);
          await obter(`${caminho()}/atual`, pro, 401);
          await ocultar(revogada.pagina, true);
          await ocultar(revogada.pagina, false);
          await expect(revogada.pagina.locator('#login-view')).toBeVisible();
        } finally {
          await revogada.contexto.close();
        }
      },
    );

    await fase(
      'Chromium | Administração e Família vinculada sem leituras de turno próprio',
      async () => {
        for (const perfil of [1, 6, 7]) {
          const rede = [];
          const { pagina: ficha, contexto: familiaContexto } = await abrir(navegador, perfil, rede);
          try {
            await ficha.goto(rota());
            await expect(ficha.locator('#ficha-view')).toBeVisible();
            await expect(turno(ficha)).toHaveCount(0);
            assert.deepEqual(rede.filter(rotaDeEquipe), []);
          } finally {
            await familiaContexto.close();
          }
        }
      },
    );
    writeFileSync(
      join(process.env.TMPDIR, 'meu-turno.json'),
      `${JSON.stringify(
        {
          chromium: navegador.version(),
          medidas,
          horarioOficial: { inicio: aberto.aberto_em, fim: encerrado.encerrado_em },
        },
        null,
        2,
      )}\n`,
    );
    assert.deepEqual(falhasDeMedicao, []);
    assert.deepEqual(violacoesDeEscrita, []);
    if (falhaDeRegistro) throw falhaDeRegistro;
  } finally {
    await navegador.close();
  }
}
