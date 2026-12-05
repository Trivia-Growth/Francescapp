import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join, relative, isAbsolute } from 'node:path';
import { test } from 'node:test';
import { createLocalFeedbackServer, defaultFeedbackDirectory } from './local-feedback-server.mjs';

test('servidor de feedback aceita somente o Host e a Origin do proxy da sua prova', async () => {
  const server = createLocalFeedbackServer({
    password: 'senha-ficticia-segura',
    directory: defaultFeedbackDirectory,
    vitePort: 27001,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    for (const [host, origin, status] of [
      ['localhost:27001', 'http://localhost:27001', 200],
      ['localhost:27002', 'http://localhost:27001', 403],
      ['localhost:27001', 'http://localhost:27002', 403],
    ]) {
      const recebido = await new Promise((resolve, reject) => {
        const req = httpRequest(
          {
            hostname: '127.0.0.1',
            port: server.address().port,
            path: '/api/local-feedback/session',
            headers: { host, origin },
          },
          (res) => {
            res.resume();
            resolve(res.statusCode);
          },
        );
        req.on('error', reject);
        req.end();
      });
      assert.equal(recebido, status);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('sessão local, proteção de origem e persistência de pacientes fictícios', async () => {
  const fromWorkspace = relative(process.cwd(), defaultFeedbackDirectory);
  assert.ok(fromWorkspace.startsWith('..') || isAbsolute(fromWorkspace));
  const directory = await mkdtemp(join(tmpdir(), 'feedback-test-'));
  let server;
  const start = async () => {
    server = createLocalFeedbackServer({ password: 'senha-ficticia-segura', directory });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  };
  const close = () =>
    new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  const request = (path, options = {}) =>
    new Promise((resolve, reject) => {
      const req = httpRequest(
        {
          hostname: '127.0.0.1',
          port: server.address().port,
          path: `/api/local-feedback${path}`,
          method: options.method || 'GET',
          headers: { host: 'localhost:5173', ...options.headers },
        },
        (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () =>
            resolve({
              status: res.statusCode,
              headers: new Headers(res.headers),
              json: async () => JSON.parse(Buffer.concat(chunks).toString()),
            }),
          );
        },
      );
      req.on('error', reject);
      req.end(options.body);
    });
  try {
    await start();
    assert.equal((await request('/patients')).status, 401);
    assert.equal(
      (
        await request('/login', {
          method: 'POST',
          headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
          body: '{}',
        })
      ).status,
      403,
    );
    const headers = { origin: 'http://localhost:5173', 'content-type': 'application/json' };
    assert.equal(
      (
        await request('/login', {
          method: 'POST',
          headers,
          body: JSON.stringify({ password: 'incorreta' }),
        })
      ).status,
      401,
    );
    const login = await request('/login', {
      method: 'POST',
      headers,
      body: JSON.stringify({ password: 'senha-ficticia-segura' }),
    });
    assert.match(login.headers.get('set-cookie'), /Path=\/api\/local-feedback(?:;|$)/);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const { csrfToken } = await login.json();
    assert.equal(
      (
        await request('/patients', {
          method: 'POST',
          headers: { ...headers, cookie },
          body: JSON.stringify({ name: 'Pessoa fictícia' }),
        })
      ).status,
      403,
    );
    const auth = { ...headers, cookie, 'x-csrf-token': csrfToken };
    assert.equal(
      (
        await request('/patients', {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ name: ' ' }),
        })
      ).status,
      400,
    );
    const created = await request('/patients', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        name: 'Pessoa fictícia',
        preferredName: 'Pessoa',
        birthDate: '2000-02-29',
        phone: '(11) 99999-9999',
        email: 'pessoa@example.test',
      }),
    });
    assert.equal(created.status, 201);
    const patient = (await created.json()).patient;
    assert.equal(patient.preferredName, 'Pessoa');
    assert.equal(patient.birthDate, '2000-02-29');
    assert.equal(patient.phone, '(11) 99999-9999');
    assert.equal(patient.email, 'pessoa@example.test');
    assert.equal(
      (
        await request('/patients', {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ name: 'Inválido', birthDate: '2001-02-29' }),
        })
      ).status,
      400,
    );
    // Transições preservam histórico e cadastros antigos não ganham situação presumida.
    assert.equal(patient.situacao, undefined);
    const transitionPatient = (
      await (
        await request('/patients', {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({
            name: 'Pessoa para transição',
            situacao: 'entrada',
            motivoSituacao: 'Início fictício',
          }),
        })
      ).json()
    ).patient;
    const transition = (revision, situacao, motivoSituacao) =>
      request(`/patients/${transitionPatient.id}`, {
        method: 'PUT',
        headers: auth,
        body: JSON.stringify({
          name: transitionPatient.name,
          preferredName: '',
          revision,
          situacao,
          motivoSituacao,
        }),
      });
    assert.equal((await transition(0, 'pausado', '')).status, 400);
    const paused = await transition(0, 'pausado', 'Pausa fictícia');
    assert.equal(paused.status, 200);
    assert.equal((await transition(0, 'ativo', 'Retorno')).status, 409);
    const resumed = (await (await transition(1, 'ativo', 'Retorno fictício')).json()).patient;
    assert.deepEqual(
      resumed.historicoSituacao.map((item) => item.situacao),
      ['entrada', 'pausado', 'ativo'],
    );
    assert.ok(resumed.historicoSituacao.every((item) => item.data && item.motivo));
    const oldClient = await request(`/patients/${transitionPatient.id}`, {
      method: 'PUT',
      headers: auth,
      body: JSON.stringify({ name: transitionPatient.name, preferredName: '', revision: 2 }),
    });
    assert.equal((await oldClient.json()).patient.historicoSituacao.length, 3);
    const attachmentPath = `/patients/${patient.id}/attachments`;
    assert.equal((await request(attachmentPath)).status, 401);
    const upload = {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        name: 'exemplo.txt',
        content: Buffer.from('fictício').toString('base64'),
      }),
    };
    assert.equal(
      (await request(attachmentPath, { ...upload, headers: { ...headers, cookie } })).status,
      403,
    );
    assert.equal(
      (
        await request(attachmentPath, {
          ...upload,
          body: JSON.stringify({ name: '../exemplo.txt', content: 'YWJj' }),
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request(attachmentPath, {
          ...upload,
          body: JSON.stringify({ name: 'exemplo.pdf', content: 'YWJj' }),
        })
      ).status,
      400,
    );
    const attachment = await request(attachmentPath, upload);
    assert.equal(attachment.status, 201);
    const { id: attachmentId } = (await attachment.json()).attachment;
    assert.equal(
      (await (await request(attachmentPath, { headers: { cookie } })).json()).attachments[0].name,
      'exemplo.txt',
    );
    assert.equal(
      (await request(`${attachmentPath}/${attachmentId}`, { headers: { cookie } })).status,
      200,
    );
    assert.equal(
      (
        await request(
          `/patients/00000000-0000-4000-8000-000000000000/attachments/${attachmentId}`,
          { headers: { cookie } },
        )
      ).status,
      404,
    );

    const second = await request('/patients', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ name: 'Outra pessoa fictícia' }),
    });
    const secondId = (await second.json()).patient.id;
    assert.equal(
      (await request(`/patients/${secondId}/attachments/${attachmentId}`, { headers: { cookie } }))
        .status,
      404,
    );
    assert.deepEqual(
      (await (await request(`/patients/${secondId}/attachments`, { headers: { cookie } })).json())
        .attachments,
      [],
    );

    const editPath = `/patients/${patient.id}`;
    const edit = {
      method: 'PUT',
      headers: auth,
      body: JSON.stringify({ name: 'Pessoa editada', preferredName: '', revision: 0 }),
    };
    assert.equal(
      (await request(editPath, { ...edit, headers: { ...headers, cookie } })).status,
      403,
    );
    assert.equal(
      (
        await request(editPath, {
          ...edit,
          body: JSON.stringify({ name: ' ', preferredName: '', revision: 0 }),
        })
      ).status,
      400,
    );
    const edits = await Promise.all([request(editPath, edit), request(editPath, edit)]);
    assert.deepEqual(edits.map((response) => response.status).sort(), [200, 409]);
    const savedPatients = (await (await request('/patients', { headers: { cookie } })).json())
      .patients;
    assert.equal(savedPatients.find((item) => item.id === patient.id).email, 'pessoa@example.test');
    assert.equal(savedPatients.find((item) => item.id === secondId).email, undefined);
    const changed = await request(editPath, {
      method: 'PUT',
      headers: auth,
      body: JSON.stringify({
        name: 'Pessoa editada',
        preferredName: '',
        revision: 1,
        birthDate: '',
        phone: '11988887777',
        email: 'nova@example.test',
      }),
    });
    assert.equal(changed.status, 200);
    const changedPatient = (await changed.json()).patient;
    assert.equal(changedPatient.birthDate, '');
    assert.equal(changedPatient.phone, '11988887777');
    assert.equal(changedPatient.email, 'nova@example.test');

    const previewPath = `/patients/${patient.id}/preview`;
    const anamnese = [
      {
        secao: 'Seção um',
        campo: 'Campo um',
        estado: 'informado',
        valor: 'Fictício',
        fonte: 'Teste',
        data: '2026-11-04',
      },
      {
        secao: 'Seção dois',
        campo: 'Campo dois',
        estado: 'desconhecido',
        valor: '',
        fonte: 'Teste',
        data: '2026-11-04',
      },
    ];
    const save = {
      method: 'PUT',
      headers: auth,
      body: JSON.stringify({ type: 'anamnese', value: anamnese, revision: 0 }),
    };
    assert.equal((await request(previewPath)).status, 401);
    assert.equal((await request(previewPath, save)).status, 200);
    assert.equal((await request(previewPath, save)).status, 409);
    const tarefa = {
      descricao: 'Exemplo',
      responsavel: 'Pessoa fictícia',
      prazo: '2026-12-01',
      prioridade: 'Alta',
      estado: 'pendente',
      acaoOuJustificativa: '',
    };
    assert.equal(
      (
        await request(previewPath, {
          method: 'PUT',
          headers: auth,
          body: JSON.stringify({ type: 'tarefas', value: [tarefa], revision: 1 }),
        })
      ).status,
      200,
    );
    const objetivo = {
      id: '11111111-1111-4111-8111-111111111111',
      descricao: 'Objetivo fictício',
      area: 'Rotina',
      responsavel: 'Equipe fictícia',
      situacaoInicial: 'Exemplo',
      observacaoProgresso: 'Relato',
      dataRevisao: '2026-12-01',
      estado: 'proposto',
    };
    const salvarObjetivo = (value, revision) =>
      request(previewPath, {
        method: 'PUT',
        headers: auth,
        body: JSON.stringify({ type: 'objetivos', value, revision }),
      });
    assert.equal(
      (await salvarObjetivo([{ ...objetivo, dataRevisao: '2026-02-30' }], 2)).status,
      400,
    );
    assert.equal(
      (await salvarObjetivo([{ ...objetivo, historico: [{ objetivo, motivo: '' }] }], 2)).status,
      400,
    );
    assert.equal((await salvarObjetivo([objetivo], 2)).status, 200);
    const salvarTarefaVinculada = (id) =>
      request(previewPath, {
        method: 'PUT',
        headers: auth,
        body: JSON.stringify({
          type: 'tarefas',
          value: [{ ...tarefa, objetivoId: id }],
          revision: 3,
        }),
      });
    assert.equal((await salvarTarefaVinculada('22222222-2222-4222-8222-222222222222')).status, 400);
    assert.equal((await salvarTarefaVinculada(objetivo.id)).status, 200);
    assert.equal((await salvarObjetivo([], 4)).status, 400);
    const outroObjetivo = {
      ...objetivo,
      id: '22222222-2222-4222-8222-222222222222',
      descricao: 'Outro objetivo',
    };
    assert.equal((await salvarObjetivo([outroObjetivo, objetivo], 4)).status, 200);
    const reordenada = await (await request(previewPath, { headers: { cookie } })).json();
    assert.equal(reordenada.tarefas[0].objetivoId, objetivo.id);
    assert.equal(
      reordenada.objetivos.find((item) => item.id === reordenada.tarefas[0].objetivoId).descricao,
      objetivo.descricao,
    );
    assert.equal((await salvarObjetivo([objetivo], 5)).status, 200);
    const restaurar = await request(previewPath, {
      method: 'PUT',
      headers: auth,
      body: JSON.stringify({ type: 'tarefas', value: [tarefa], revision: 6 }),
    });
    assert.equal(restaurar.status, 200);
    assert.equal((await salvarObjetivo([objetivo], 2)).status, 409);
    const relato = {
      dataAcontecimento: '2026-11-04',
      descricao: 'Relato fictício',
      categoria: '',
      contexto: '',
      acaoTomada: '',
      solicitacaoRetorno: false,
    };
    const salvarRelato = (value, revision) =>
      request(previewPath, {
        method: 'PUT',
        headers: auth,
        body: JSON.stringify({ type: 'relatos', value, revision }),
      });
    assert.equal((await salvarRelato([{ ...relato, descricao: ' ' }], 7)).status, 400);
    assert.equal((await salvarRelato([relato], 7)).status, 200);
    assert.equal((await salvarRelato([relato], 7)).status, 409);
    const operationId = '11234567-1234-4234-8234-123456789abc';
    const salvarOperacao = () =>
      request(previewPath, {
        method: 'PUT',
        headers: auth,
        body: JSON.stringify({ type: 'relatos', value: [relato], revision: 8, operationId }),
      });
    assert.equal((await salvarOperacao()).status, 200);
    assert.equal((await salvarOperacao()).status, 200);
    const reconciliada = await (await request(previewPath, { headers: { cookie } })).json();
    assert.deepEqual(reconciliada.relatos, [relato, relato]);
    assert.deepEqual(reconciliada.operacoesRelato, [operationId]);
    assert.equal(
      (
        await request(previewPath, {
          method: 'PUT',
          headers: auth,
          body: JSON.stringify({
            type: 'relatos',
            value: [{ ...relato, descricao: 'Outro' }],
            revision: 8,
            operationId,
          }),
        })
      ).status,
      409,
    );
    assert.equal((await salvarRelato([], reconciliada.revision)).status, 409);
    const cancelada = '21234567-1234-4234-8234-123456789abc';
    const reconciliar = (id) =>
      request(previewPath, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ operationId: id }),
      });
    assert.equal((await reconciliar(operationId)).status, 200);
    const cancelamento = await (await reconciliar(cancelada)).json();
    assert.ok(cancelamento.operacoesRelatoCanceladas.includes(cancelada));
    assert.equal((await reconciliar(cancelada)).status, 200);
    assert.equal(
      (
        await request(previewPath, {
          method: 'PUT',
          headers: auth,
          body: JSON.stringify({
            type: 'relatos',
            value: [relato],
            revision: cancelamento.revision,
            operationId: cancelada,
          }),
        })
      ).status,
      409,
    );
    const depois = await (await request(previewPath, { headers: { cookie } })).json();
    assert.deepEqual(depois.relatos, [relato, relato]);
    const concorrente = '31234567-1234-4234-8234-123456789abc';
    const [salvaConcorrente, reconciliacaoConcorrente] = await Promise.all([
      request(previewPath, {
        method: 'PUT',
        headers: auth,
        body: JSON.stringify({
          type: 'relatos',
          value: [relato],
          revision: depois.revision,
          operationId: concorrente,
        }),
      }),
      reconciliar(concorrente),
    ]);
    assert.equal(reconciliacaoConcorrente.status, 200);
    const final = await (await request(previewPath, { headers: { cookie } })).json();
    const foiSalvo = final.operacoesRelato.includes(concorrente);
    assert.equal(salvaConcorrente.status, foiSalvo ? 200 : 409);
    assert.equal(final.operacoesRelatoCanceladas.includes(concorrente), !foiSalvo);
    assert.equal(final.relatos.length, foiSalvo ? 3 : 2);
    const relatosEsperados = final.relatos;
    const objetivoRevisado = {
      ...objetivo,
      descricao: 'Objetivo revisado',
      historico: [{ objetivo, motivo: 'Nova observação' }],
    };
    assert.equal((await salvarObjetivo([objetivoRevisado], final.revision)).status, 200);
    const compromisso = {
      descricao: 'Encontro fictício',
      profissional: 'Equipe fictícia',
      data: '2026-12-01',
      hora: '10:00',
      duracao: 60,
      local: 'Online',
      participantes: 'Pessoa fictícia',
      estado: 'agendado',
    };
    const salvarAgenda = (value, revision) =>
      request(previewPath, {
        method: 'PUT',
        headers: auth,
        body: JSON.stringify({ type: 'agenda', value, revision }),
      });
    assert.equal(
      (await salvarAgenda([{ ...compromisso, data: '2026-02-30' }], final.revision + 1)).status,
      400,
    );
    assert.equal((await salvarAgenda([compromisso], final.revision + 1)).status, 200);
    assert.equal((await salvarAgenda([compromisso], final.revision + 1)).status, 409);
    const cancelado = { ...compromisso, estado: 'cancelado' };
    assert.equal((await salvarAgenda([cancelado], final.revision + 2)).status, 200);
    assert.equal((await request('/agenda')).status, 401);
    assert.equal((await request('/pending-tasks')).status, 401);
    const agendaGeral = await (await request('/agenda', { headers: { cookie } })).json();
    assert.deepEqual(agendaGeral.appointments, [
      {
        patientId: patient.id,
        patientName: 'Pessoa editada',
        data: cancelado.data,
        hora: cancelado.hora,
        descricao: cancelado.descricao,
        estado: 'cancelado',
      },
    ]);
    const painel = await (await request('/pending-tasks', { headers: { cookie } })).json();
    assert.equal(painel.patients[0].id, patient.id);
    assert.equal(painel.patients[0].tarefas[0].descricao, tarefa.descricao);
    assert.equal('anamnese' in painel.patients[0], false);

    assert.equal(
      (await request(previewPath, { ...save, headers: { ...headers, cookie } })).status,
      403,
    );
    assert.equal(JSON.parse(await readFile(join(directory, 'patients.json'), 'utf8')).length, 3);
    const documentos = [
      { nome: 'Exame fictício', categoria: 'Exame', metadados: 'Referência fictícia' },
    ];
    const currentPreview = await (await request(previewPath, { headers: auth })).json();
    assert.equal(
      (
        await request(previewPath, {
          method: 'PUT',
          headers: auth,
          body: JSON.stringify({
            type: 'documentos',
            value: documentos,
            revision: currentPreview.revision,
          }),
        })
      ).status,
      200,
    );
    const encaminhamentos = [
      {
        id: '12345678-1234-4123-8123-123456789abc',
        destino: 'Serviço fictício',
        motivo: 'Avaliação',
        responsavel: 'Pessoa fictícia',
        estado: 'sugerido',
      },
    ];
    const revisaoEncaminhamento = (await (await request(previewPath, { headers: auth })).json())
      .revision;
    const salvarEncaminhamento = (value) =>
      request(previewPath, {
        method: 'PUT',
        headers: auth,
        body: JSON.stringify({ type: 'encaminhamentos', value, revision: revisaoEncaminhamento }),
      });
    assert.equal(
      (await salvarEncaminhamento([{ ...encaminhamentos[0], estado: 'inválido' }])).status,
      400,
    );
    assert.equal((await salvarEncaminhamento(encaminhamentos)).status, 200);
    assert.equal((await salvarEncaminhamento(encaminhamentos)).status, 409);
    const pessoasReferencia = [
      {
        id: '12345678-1234-4123-8123-123456789abc',
        nome: 'Pessoa fictícia',
        relacao: 'Familiar',
        contato: '',
      },
    ];
    const revisaoRelacoes = (await (await request(previewPath, { headers: auth })).json()).revision;
    const salvarRelacoes = (value, revision = revisaoRelacoes) =>
      request(previewPath, {
        method: 'PUT',
        headers: auth,
        body: JSON.stringify({ type: 'relacoes', value, revision }),
      });
    assert.equal((await salvarRelacoes([{ ...pessoasReferencia[0], nome: ' ' }])).status, 400);
    assert.equal((await salvarRelacoes([...pessoasReferencia, ...pessoasReferencia])).status, 400);
    assert.equal((await salvarRelacoes(pessoasReferencia)).status, 200);
    assert.equal((await salvarRelacoes(pessoasReferencia)).status, 409);
    const previaComRelacoes = await (await request(previewPath, { headers: auth })).json();
    assert.deepEqual(previaComRelacoes.relacoes, pessoasReferencia);
    assert.deepEqual(previaComRelacoes.documentos, documentos);
    assert.deepEqual(previaComRelacoes.encaminhamentos, encaminhamentos);
    const guidancePatient = (
      await (
        await request('/patients', {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ name: 'Pessoa orientação' }),
        })
      ).json()
    ).patient;
    const guidancePath = `/patients/${guidancePatient.id}/preview`;
    const guidance = {
      id: '12345678-1234-4234-8234-123456789abc',
      texto: 'Exemplo',
      autor: 'Profissional fictício',
      data: '2026-11-04',
      destinatarios: 'Família fictícia',
      validade: null,
      anterior: false,
    };
    const saveGuidance = (value, revision) =>
      request(guidancePath, {
        method: 'PUT',
        headers: auth,
        body: JSON.stringify({ type: 'orientacoes', value, revision }),
      });
    assert.equal((await saveGuidance([{ ...guidance, texto: '' }], 0)).status, 400);
    assert.equal((await saveGuidance([guidance], 0)).status, 200);
    assert.equal((await saveGuidance([], 0)).status, 409);
    assert.deepEqual(
      (await (await request(guidancePath, { headers: { cookie } })).json()).orientacoes,
      [guidance],
    );
    const evolution = {
      id: '12345678-1234-4234-8234-123456789abc',
      texto: 'Evolução fictícia',
      data: '2026-11-04',
      autor: 'Profissional fictício',
      area: 'Área fictícia',
      estado: 'rascunho',
    };
    const saveEvolution = (value, revision) =>
      request(guidancePath, {
        method: 'PUT',
        headers: auth,
        body: JSON.stringify({ type: 'evolucoes', value, revision }),
      });
    assert.equal((await saveEvolution([{ ...evolution, data: '2026-02-30' }], 1)).status, 400);
    assert.equal((await saveEvolution([evolution], 1)).status, 200);
    assert.equal((await saveEvolution([], 1)).status, 409);
    assert.equal(
      (await (await request(previewPath, { headers: { cookie } })).json()).evolucoes,
      undefined,
    );
    assert.deepEqual(
      (await (await request(guidancePath, { headers: { cookie } })).json()).orientacoes,
      [guidance],
    );
    const logout = await request('/logout', { method: 'POST', headers: auth, body: '{}' });
    assert.equal(logout.status, 204);
    assert.match(logout.headers.get('set-cookie'), /Path=\/api\/local-feedback(?:;|$)/);
    assert.equal((await request('/patients', { headers: { cookie } })).status, 401);
    await close();
    await start();
    const nextLogin = await request('/login', {
      method: 'POST',
      headers,
      body: JSON.stringify({ password: 'senha-ficticia-segura' }),
    });
    const nextCookie = nextLogin.headers.get('set-cookie').split(';')[0];
    assert.equal(
      (await (await request('/patients', { headers: { cookie: nextCookie } })).json()).patients[0]
        .name,
      'Pessoa editada',
    );
    assert.deepEqual(
      (await (await request(previewPath, { headers: { cookie: nextCookie } })).json()).anamnese,
      anamnese,
    );
    assert.deepEqual(
      (await (await request(previewPath, { headers: { cookie: nextCookie } })).json()).tarefas,
      [tarefa],
    );
    assert.deepEqual(
      (await (await request(previewPath, { headers: { cookie: nextCookie } })).json()).objetivos,
      [objetivoRevisado],
    );
    assert.deepEqual(
      (await (await request(previewPath, { headers: { cookie: nextCookie } })).json()).relatos,
      relatosEsperados,
    );
    assert.deepEqual(
      (await (await request(previewPath, { headers: { cookie: nextCookie } })).json()).agenda,
      [cancelado],
    );
    assert.deepEqual(
      (await (await request(previewPath, { headers: { cookie: nextCookie } })).json()).documentos,
      documentos,
    );
    assert.deepEqual(
      (await (await request(previewPath, { headers: { cookie: nextCookie } })).json())
        .encaminhamentos,
      encaminhamentos,
    );
    assert.deepEqual(
      (await (await request(previewPath, { headers: { cookie: nextCookie } })).json()).relacoes,
      pessoasReferencia,
    );
    assert.deepEqual(
      (await (await request(guidancePath, { headers: { cookie: nextCookie } })).json()).evolucoes,
      [evolution],
    );
    await close();
    const invalidDirectory = join(directory, 'arquivo');
    await writeFile(invalidDirectory, 'não é diretório');
    server = createLocalFeedbackServer({
      password: 'senha-ficticia-segura',
      directory: invalidDirectory,
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const failureLogin = await request('/login', {
      method: 'POST',
      headers,
      body: JSON.stringify({ password: 'senha-ficticia-segura' }),
    });
    const failureCookie = failureLogin.headers.get('set-cookie').split(';')[0];
    const failureToken = (await failureLogin.json()).csrfToken;
    const failure = await request('/patients', {
      method: 'POST',
      headers: { ...headers, cookie: failureCookie, 'x-csrf-token': failureToken },
      body: JSON.stringify({ name: 'Pessoa fictícia' }),
    });
    assert.equal(failure.status, 500);
  } finally {
    if (server?.listening) await close();
    await rm(directory, { recursive: true, force: true });
  }
});
