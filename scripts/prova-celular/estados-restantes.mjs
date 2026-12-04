// Captura as superfícies restantes do redesign (tarefa 4.1) em estados distintos.
// Uso: node scripts/prova-celular/estados-restantes.mjs SAIDA [secao,...] [estado,...] [largura,...]
// Dados fictícios; o servidor é o Vite local e toda requisição externa é recusada.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { createServer, preview } from 'vite';
import { envelope, id } from '../../web/fixtures/comum.ts';
import { responder } from '../../web/fixtures/despachante.ts';
import { PACIENTE_IDS, pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.ts';
import { iniciarDetalhe, responderDetalhe } from './detalhe-francescato-fixture.mjs';

const [saida, secoesArg, estadosArg, largurasArg, build] = process.argv.slice(2);
if (!saida) throw new Error('Uso: estados-restantes.mjs SAIDA [secoes] [estados] [larguras]');
const SECOES = [
  'cadastro',
  'saude',
  'contexto',
  'rede',
  'linha-tempo',
  'pendencias',
  'documentos',
  'avisos',
  'regras',
];
const ESTADOS = ['normal', 'carregando', 'vazio', 'erro', 'negado'];
const secoes = secoesArg ? secoesArg.split(',') : SECOES;
const estados = estadosArg ? estadosArg.split(',') : ['normal'];
const larguras = (largurasArg ?? '390,1440').split(',').map(Number);
mkdirSync(saida, { recursive: true });

const caso = PACIENTE_IDS[0];
const detalhe = `/api/pacientes/${caso}`;
const retrato = build
  ? readFileSync(new URL('./fixtures/retrato-familia-ficticio.webp', import.meta.url)).toString(
      'base64',
    )
  : null;
const autor = { id: id(19, 1), nome: 'Marina Ficcional' };
const relatos = [
  {
    diario_registro_id: id(67, 8),
    instante: '2026-12-03T13:00:00Z',
    autor,
    trecho:
      'A rotina de leitura após o almoço ajudou a organizar o descanso. A família pede retorno para combinar os próximos dias.',
  },
];
const descricaoCompleta = `${relatos[0].trecho} A equipe pode ligar no fim da tarde.`;
const diario = [
  {
    diario_registro_id: relatos[0].diario_registro_id,
    registro_id: id(68, 8),
    tipo: 'relato_familiar',
    autor_usuario_id: autor.id,
    versao: 1,
    estado: 'publicado',
    audiencia: 'equipe',
    atencao: false,
    retorno_solicitado: true,
    origem_conteudo: 'texto',
    responde_registro_id: null,
    tarefa_id: null,
    conteudo: { descricao: descricaoCompleta, dataAcontecimento: '2026-12-01' },
    criado_em: relatos[0].instante,
    consultas: 1,
  },
];
const paciente = {
  id: caso,
  nome: pacientes.itens[0].nome,
  nome_preferencia: pacientes.itens[0].nome_preferencia,
  versao: 3,
  data_nascimento: '1958-03-14',
  contatos: [
    { id: id(15, 1), versao: 1, tipo: 'telefone', valor: '(11) 90000-0000' },
    { id: id(15, 2), versao: 1, tipo: 'email', valor: 'marina@exemplo.test' },
  ],
  acompanhamento: [
    {
      versao: 1,
      situacao: 'ativo',
      responsavel_id: id(12, 1),
      responsavel_ativo: true,
      ator_id: id(12, 1),
      criado_em: '2026-10-02T13:00:00.000Z',
      motivo: null,
    },
  ],
};
const registroSaude = (n, tipo, descricao, situacao) => ({
  id: `registro-${n}`,
  tipo,
  descricao,
  origem: 'Conversa de acompanhamento',
  natureza: 'relato_leigo',
  data: '2026-11-18',
  situacao,
});
const pessoa = {
  id: 'pessoa-1',
  nome: 'Marina Ficcional',
  contato: 'marina@exemplo.test',
  observacao: 'Prefere contato à tarde.',
  vinculos: ['familiar', 'cuidador'],
};
const elemento = {
  id: 'rotina-1',
  categoria: 'rotina',
  descricao: 'Leitura em conjunto depois do almoço.',
  objetivos: [],
};
const itemLinha = (n, fonte, tipo) => ({
  id: id(67, n),
  registro_id: id(68, n),
  fonte,
  subtipo: null,
  tipo_evento: tipo,
  registrado_em: `2026-11-${20 + n}T12:00:00Z`,
  aconteceu_em: `2026-11-${20 + n}`,
  autor_usuario_id: null,
  audiencia: 'equipe_e_familia',
  versao: 1,
  objetivo_id: null,
  area: null,
  detalhe: {},
});
const sinal = {
  paciente_id: caso,
  estado: 'atencao_operacional',
  acordo: {
    versao: 1,
    dias_entre_atualizacoes: 14,
    dias_antecedencia_revisao: 7,
    dias_retorno_encaminhamento: 21,
    proxima_revisao_em: '2026-12-08',
  },
  ultima_atualizacao_em: '2026-11-18T12:00:00Z',
  pendencias: [
    {
      tipo: 'revisao_proxima',
      chave_origem: 'revisao-1',
      motivo: 'Revisão do plano prevista para esta semana.',
      desde: '2026-11-28',
      estado: 'aberta',
      atribuido_usuario_id: null,
      tratada_em: null,
    },
  ],
  perfil_escrita_acordo: true,
};
const documento = {
  documento_id: id(18, 1),
  registro_id: id(18, 2),
  versao: 2,
  categoria: 'Laudo',
  origem: 'Clínica fictícia',
  data_documento: '2026-10-15',
  audiencia: 'equipe',
  estado: 'disponivel',
  nome_visivel: 'laudo-ficticio-de-acompanhamento.pdf',
  drive_file_id: 'arquivo-ficticio',
};

function dadosDaSecao(secao, estado) {
  const vazio = estado === 'vazio';
  switch (secao) {
    case 'saude':
      return {
        versao: 2,
        registros: vazio
          ? []
          : [
              registroSaude(1, 'avaliacao', 'Dores nas costas ao levantar pela manhã.', 'hipotese'),
              registroSaude(2, 'diagnostico', 'Hipertensão em acompanhamento.', 'confirmado'),
            ],
      };
    case 'rede':
      return {
        versao: 2,
        conteudo: vazio
          ? []
          : [
              pessoa,
              {
                id: 'pessoa-2',
                nome: 'Renata Martins Ficcional',
                contato: '',
                observacao: '',
                vinculos: ['profissional'],
              },
              {
                id: 'pessoa-3',
                nome: 'Daniel Souza Ficcional',
                contato: '',
                observacao: '',
                vinculos: ['responsavel_legal'],
              },
            ],
      };
    case 'contexto':
      return {
        versao: 2,
        conteudo: vazio
          ? []
          : [
              elemento,
              {
                ...elemento,
                id: 'rotina-2',
                categoria: 'preferencias',
                descricao: 'Prefere conversar em um local tranquilo.',
              },
            ],
      };
    case 'linha-tempo':
      return {
        paciente_id: caso,
        papel: 'colaborador',
        itens: vazio
          ? []
          : [
              itemLinha(1, 'diario', 'registro'),
              itemLinha(2, 'documento', 'retificacao'),
              itemLinha(3, 'diario', 'registro'),
            ],
        proximo_cursor: null,
      };
    case 'pendencias':
      return {
        ...sinal,
        pendencias: vazio ? [] : sinal.pendencias,
        estado: vazio ? 'em_dia' : sinal.estado,
      };
    case 'documentos':
      return {
        documentos: vazio
          ? []
          : [
              documento,
              {
                ...documento,
                documento_id: id(18, 3),
                registro_id: id(18, 4),
                categoria: 'Receita',
                origem: 'Consultório fictício',
                nome_visivel: 'receita-ficticia.pdf',
              },
            ],
      };
    default:
      return undefined;
  }
}
const ROTA = {
  saude: 'saude',
  rede: 'rede-cuidado',
  contexto: 'contexto-cuidado',
  'linha-tempo': 'linha-tempo',
  pendencias: 'pendencias',
  documentos: 'documentos',
};

const servidor = build
  ? await preview({
      root: resolve('web'),
      configFile: false,
      envDir: false,
      build: { outDir: resolve(build) },
      preview: { host: '127.0.0.1', port: 0, cors: false },
    })
  : await createServer({
      root: resolve('web'),
      configFile: resolve('web/vite.config.ts'),
      server: { host: '127.0.0.1', port: 0 },
    });
if (!build) await servidor.listen();
const origem = `http://127.0.0.1:${servidor.httpServer.address().port}`;
const navegador = await chromium.launch();
try {
  for (const largura of larguras) {
    for (const secao of secoes) {
      for (const estado of estados) {
        const contexto = await navegador.newContext({
          viewport: { width: largura, height: largura <= 480 ? 844 : 900 },
          isMobile: largura <= 480,
          hasTouch: largura <= 480,
          serviceWorkers: 'block',
          locale: 'pt-BR',
          timezoneId: 'America/Sao_Paulo',
          reducedMotion: 'reduce',
        });
        const pagina = await contexto.newPage();
        const perfil = build && secao === 'visao' ? 'profissional' : 'administrador';
        const cenario = iniciarDetalhe(perfil);
        const leituras = [];
        const violacoes = [];
        let relatoDisponivelNoDiario = false;
        if (build) {
          await pagina.exposeFunction('anotarCsp', (diretiva) => violacoes.push(diretiva));
          await pagina.addInitScript(() => {
            document.addEventListener('securitypolicyviolation', (evento) =>
              window.anotarCsp(evento.effectiveDirective),
            );
          });
        }
        await pagina.addInitScript(
          ({ sid, r5 }) => {
            const modo = r5 ? 'google' : 'tecnica';
            sessionStorage.setItem('modo-acesso', modo);
            sessionStorage.setItem(r5 ? 'fluxo-google' : 'fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
            sessionStorage.setItem(`sessao-${modo}`, sid);
          },
          { sid: sessaoAdministrador.session_id, r5: Boolean(build) },
        );
        await pagina.route('**/*', async (rota) => {
          const req = rota.request();
          const url = new URL(req.url());
          if (url.origin !== origem) return rota.abort();
          const caminho = url.pathname;
          if (!caminho.startsWith('/api/')) return rota.continue();
          leituras.push(caminho);
          if (caminho === `${detalhe}/retrato-equipe`)
            return rota.fulfill({ json: envelope({ foto: retrato }) });
          if (caminho === `${detalhe}/previa-relatos`)
            return rota.fulfill({ json: envelope(build ? relatos : []) });
          if (build && caminho === `${detalhe}/diario`)
            return rota.fulfill({ json: envelope(relatoDisponivelNoDiario ? diario : []) });
          if (build && caminho === `${detalhe}/vinculo`) {
            return rota.fulfill({ json: envelope({ paciente_id: caso }) });
          }
          if (caminho === '/api/sessao')
            return rota.fulfill({
              json: envelope({
                ...sessaoAdministrador,
                usuario: { ...sessaoAdministrador.usuario, perfil },
                capacidades: perfil === 'administrador' ? sessaoAdministrador.capacidades : [],
              }),
            });
          if (caminho === detalhe) return rota.fulfill({ json: envelope(paciente) });
          if (build && secao === 'cadastro') {
            if (caminho === `${detalhe}/substituicao-case-manager`) {
              return rota.fulfill({
                json: envelope({
                  paciente_id: caso,
                  titular_usuario_id: id(12, 1),
                  case_manager_atual_id: id(12, 1),
                  vigente: null,
                  substituicoes: [],
                }),
              });
            }
            if (caminho === '/api/pacientes/edicao/reserva/encerrar')
              return rota.fulfill({ json: envelope({ estado: 'vazia' }) });
            if (
              ['/api/pacientes/edicao/reserva/consultar', '/api/contatos/barreira'].includes(
                caminho,
              )
            )
              return rota.fulfill({
                json: envelope({ epoca: 1, reserva: null, resultado_pendente: null }),
              });
          }
          const secaoDaRota =
            secao === 'visao'
              ? Object.entries(ROTA).find(([, rota]) => caminho === `${detalhe}/${rota}`)?.[0]
              : secao;
          if (secaoDaRota in ROTA && caminho === `${detalhe}/${ROTA[secaoDaRota]}`) {
            if (estado === 'carregando') return new Promise(() => {});
            if (estado === 'erro')
              return rota.fulfill({
                status: 500,
                json: { codigo: 'erro_interno', mensagem: 'Falha.', request_id: id(99, 2) },
              });
            if (estado === 'negado')
              return rota.fulfill({
                status: 403,
                json: { codigo: 'sem_permissao', mensagem: 'Sem acesso.', request_id: id(99, 3) },
              });
            return rota.fulfill({ json: envelope(dadosDaSecao(secaoDaRota, estado)) });
          }
          if (secao === 'avisos' && caminho === '/api/avisos') {
            if (estado === 'carregando') return new Promise(() => {});
            if (estado === 'erro')
              return rota.fulfill({
                status: 500,
                json: { codigo: 'erro_interno', mensagem: 'Falha.', request_id: id(99, 2) },
              });
            if (estado === 'vazio') return rota.fulfill({ json: envelope({ itens: [] }) });
          }
          if (caminho === `${detalhe}/documentos`)
            return rota.fulfill({ json: envelope({ documentos: [] }) });
          if (caminho === '/api/documentos/disponibilidade')
            return rota.fulfill({
              json: envelope({ disponivel: true, categorias: ['Laudo', 'Receita'] }),
            });
          if (build && caminho === `${detalhe}/tarefas`)
            return rota.fulfill({
              json: envelope([
                {
                  tarefa_id: id(50, 1),
                  ator_usuario_id: id(19, 2),
                  data: '2026-12-02T12:00:00Z',
                  versao: 1,
                  tarefa: {
                    descricao: 'Combinar retorno com a família',
                    responsavel: 'Equipe do caso',
                    prazo: '2026-12-10',
                    prioridade: 'media',
                    estado: 'pendente',
                  },
                },
              ]),
            });
          const resposta = build && responderDetalhe(url, req.method(), cenario);
          if (resposta) return rota.fulfill({ status: resposta.status, json: resposta.corpo });
          if (caminho === `${detalhe}/plano`)
            return rota.fulfill({ json: envelope({ itens: [], proximo_cursor: null }) });
          if (caminho === `${detalhe}/tarefas`) return rota.fulfill({ json: envelope([]) });
          if (caminho === `${detalhe}/anamnese`) return rota.fulfill({ json: envelope(null) });
          if (caminho === `${detalhe}/pendencias`) return rota.fulfill({ json: envelope(sinal) });
          const json = responder(url.href);
          return json
            ? rota.fulfill({ json })
            : rota.fulfill({
                status: 404,
                json: {
                  codigo: 'nao_encontrado',
                  mensagem: 'Não encontrado.',
                  request_id: id(99, 4),
                },
              });
        });
        const hash =
          secao === 'avisos'
            ? '#avisos'
            : secao === 'regras'
              ? '#regras'
              : `#paciente/${caso}/${secao}`;
        await pagina.goto(`${origem}/${hash}`);
        if (secao === 'avisos') await pagina.locator('#avisos-sino').click();
        if (build) {
          await expect(pagina.locator('.ficha-equipe-retrato img')).toBeVisible();
          if (secao === 'cadastro' && estado === 'normal') {
            await pagina
              .getByRole('button', { name: 'Conferir o que foi salvo', exact: true })
              .click();
            await expect(
              pagina.getByRole('heading', { name: 'Situação e responsável do caso' }),
            ).toBeVisible();
            await expect(pagina.getByRole('list', { name: 'Contatos cadastrados' })).toContainText(
              'marina@exemplo.test',
            );
          }
          const fontes = await pagina.evaluate(async () => {
            await document.fonts.ready;
            const img = document.querySelector('.ficha-equipe-retrato img');
            await img.decode();
            window.scrollTo(0, 0);
            return [...document.fonts]
              .filter((fonte) => fonte.status === 'loaded')
              .map((fonte) => fonte.family);
          });
          assert.ok(fontes.some((fonte) => fonte.includes('Cormorant Garamond')));
          assert.ok(fontes.some((fonte) => fonte.includes('DM Sans')));
          await expect(pagina.locator(`[data-secao="${secao}"]`)).toBeVisible();
          if (secao === 'visao') {
            await expect(pagina.getByText(relatos[0].trecho, { exact: true })).toBeVisible();
            await expect(pagina.getByText('Combinar retorno com a família')).toBeVisible();
            assert.ok(!leituras.includes(`${detalhe}/diario`), 'Abrir a Visão não lê o Diário.');
          }
          if (secao !== 'visao') {
            assert.ok(
              !leituras.includes(`${detalhe}/previa-relatos`),
              'A aba consulta apenas suas fontes.',
            );
            await expect(pagina.locator('#ficha-mais-secoes')).not.toHaveAttribute('open');
          }
          assert.equal(await pagina.evaluate(() => document.documentElement.scrollWidth), largura);
          assert.deepEqual(violacoes, []);
        } else {
          await pagina.waitForTimeout(estado === 'carregando' ? 1200 : 900);
          await pagina
            .locator(`[data-secao="${secao}"]`)
            .first()
            .scrollIntoViewIfNeeded({ timeout: 1500 })
            .then(() =>
              pagina.evaluate(
                (s) =>
                  document.querySelector(`[data-secao="${s}"]`)?.scrollIntoView({ block: 'start' }),
                secao,
              ),
            )
            .catch(() => {});
          await pagina.waitForTimeout(150);
        }
        await pagina.screenshot({
          path: join(saida, `${secao}-${estado}-${largura}.png`),
          fullPage: Boolean(build),
        });
        if (build && secao === 'visao') {
          await pagina.getByRole('tab', { name: 'Diário' }).click();
          await expect(
            pagina.getByText('Nenhum registro no diário deste paciente ainda.'),
          ).toBeVisible();
          await pagina.getByRole('tab', { name: 'Visão do caso' }).click();
          relatoDisponivelNoDiario = true;
          await pagina.getByRole('link', { name: 'Abrir relato no Diário' }).click();
          await expect(pagina.getByText(descricaoCompleta, { exact: true })).toBeVisible();
          await expect(
            pagina.getByRole('article', { name: 'Relato destacado no Diário' }),
          ).toBeFocused();
          assert.equal(leituras.filter((caminho) => caminho === `${detalhe}/diario`).length, 2);
          assert.equal(
            leituras.filter((caminho) => caminho === `${detalhe}/retrato-equipe`).length,
            1,
          );
          assert.equal(
            leituras.filter((caminho) => caminho === `${detalhe}/previa-relatos`).length,
            2,
          );
          assert.deepEqual(violacoes, []);
        }
        await contexto.close();
      }
    }
  }
} finally {
  await navegador.close();
  await servidor.close();
}
console.log('ok', saida);
