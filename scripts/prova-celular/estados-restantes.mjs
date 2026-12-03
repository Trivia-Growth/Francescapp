// Captura as superfícies restantes do redesign (tarefa 4.1) em estados distintos.
// Uso: node scripts/prova-celular/estados-restantes.mjs SAIDA [secao,...] [estado,...] [largura,...]
// Dados fictícios; o servidor é o Vite local e toda requisição externa é recusada.
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { envelope, id } from '../../web/fixtures/comum.ts';
import { responder } from '../../web/fixtures/despachante.ts';
import { PACIENTE_IDS, pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.ts';

const [saida, secoesArg, estadosArg, largurasArg] = process.argv.slice(2);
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
const paciente = {
  ...pacientes.itens[0],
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
      return { versao: 2, conteudo: vazio ? [] : [pessoa] };
    case 'contexto':
      return { versao: 2, conteudo: vazio ? [] : [elemento] };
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

const servidor = await createServer({
  root: resolve('web'),
  configFile: resolve('web/vite.config.ts'),
  server: { host: '127.0.0.1', port: 0 },
});
await servidor.listen();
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
        await pagina.addInitScript((sid) => {
          sessionStorage.setItem('modo-acesso', 'tecnica');
          sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
          sessionStorage.setItem('sessao-tecnica', sid);
        }, sessaoAdministrador.session_id);
        await pagina.route('**/*', async (rota) => {
          const req = rota.request();
          const url = new URL(req.url());
          if (url.origin !== origem) return rota.abort();
          const caminho = url.pathname;
          if (!caminho.startsWith('/api/')) return rota.continue();
          if (caminho === '/api/sessao')
            return rota.fulfill({
              json: envelope({
                ...sessaoAdministrador,
                usuario: { ...sessaoAdministrador.usuario, perfil: 'administrador' },
              }),
            });
          if (caminho === detalhe) return rota.fulfill({ json: envelope(paciente) });
          if (secao in ROTA && caminho === `${detalhe}/${ROTA[secao]}`) {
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
            return rota.fulfill({ json: envelope(dadosDaSecao(secao, estado)) });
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
        await pagina.screenshot({
          path: join(saida, `${secao}-${estado}-${largura}.png`),
          fullPage: false,
        });
        await contexto.close();
      }
    }
  }
} finally {
  await navegador.close();
  await servidor.close();
}
console.log('ok', saida);
