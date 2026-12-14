import assert from 'node:assert/strict';
import {
  andamentoCadastroRelatoPortalSchema,
  caminhoCadastroRelatoPortal,
} from '../../packages/contracts/src/cadastro-relato-portal.ts';
import { sucessoRespostaSchema } from '../../packages/contracts/src/comum.ts';
import { sessaoNativaSchema } from '../../packages/contracts/src/identidade.ts';

function gravarSessao({ modo, fluxo, sid, inicial }) {
  if (inicial && sessionStorage.getItem('modo-acesso')) return;
  sessionStorage.setItem('modo-acesso', modo);
  sessionStorage.setItem(`fluxo-${modo}`, fluxo);
  sessionStorage.setItem(`sessao-${modo}`, sid);
}

export async function criarContexto(navegador, origem, largura, credencial) {
  const conexao = await navegador.newContext({
    locale: 'pt-BR',
    viewport: { width: largura, height: largura === 390 ? 844 : 900 },
    serviceWorkers: 'block',
  });
  // A UI só usa o proxy local de mesma origem. Nenhum trace/HAR/cookie fica em disco.
  await conexao.route('**/*', (rota) =>
    new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
  );
  if (credencial) {
    const { cookies, modo, fluxo, sid } = credencial;
    await conexao.addCookies(cookies);
    await conexao.addInitScript(gravarSessao, { modo, fluxo, sid, inicial: true });
  }
  conexao.setDefaultTimeout(15_000);
  return conexao;
}

export async function trocarSessao(conexao, pagina, { cookies, modo, fluxo, sid }) {
  await conexao.clearCookies();
  await conexao.addCookies(cookies);
  await pagina.evaluate(gravarSessao, { modo, fluxo, sid });
  await pagina.reload({ waitUntil: 'domcontentloaded' });
}

async function aguardarPrimeiroGet(pagina, url) {
  let primeiro;
  const observar = (pedido) => {
    if (!primeiro && pedido.url() === url && pedido.method() === 'GET') primeiro = pedido;
  };
  pagina.on('request', observar);
  try {
    return await pagina.waitForResponse((resposta) => resposta.request() === primeiro);
  } finally {
    pagina.off('request', observar);
  }
}

export async function confirmarAbaDaDisputa(
  pagina,
  { origem, idCaso, titular, credencial, abrirFicha, abrirRelato, registrar },
) {
  const resumo = {
    status_sessao: null,
    status_ficha: null,
    perfil_confere: false,
    titular_confere: false,
    sessao_confere: false,
    ficha_visivel: false,
  };
  const sessao = aguardarPrimeiroGet(pagina, `${origem}/api/familiar/sessao`);
  const ficha = aguardarPrimeiroGet(
    pagina,
    `${origem}${caminhoCadastroRelatoPortal.replace(':paciente_id', idCaso)}`,
  );
  const [sessaoLida, fichaLida, telaAberta] = await Promise.allSettled([
    sessao.then(async (resposta) => {
      resumo.status_sessao = resposta.status();
      if (resumo.status_sessao !== 200) return false;
      const resultado = sucessoRespostaSchema(sessaoNativaSchema).safeParse(await resposta.json());
      if (!resultado.success) return false;
      const { session_id, usuario } = resultado.data.dados;
      resumo.perfil_confere = usuario.perfil === 'familia' && usuario.ativo;
      resumo.titular_confere = usuario.id === titular;
      // A abertura envia o fluxo; o ID vem da sessão confirmada pelo servidor.
      return (
        session_id === credencial.sid &&
        resposta.request().headers()['x-fluxo'] === credencial.fluxo
      );
    }),
    ficha.then(async (resposta) => {
      resumo.status_ficha = resposta.status();
      if (resumo.status_ficha !== 200) return false;
      const resultado = sucessoRespostaSchema(andamentoCadastroRelatoPortalSchema).safeParse(
        await resposta.json(),
      );
      const cabecalhos = resposta.request().headers();
      return (
        resultado.success &&
        resultado.data.dados.paciente_id === idCaso &&
        cabecalhos['x-sessao'] === credencial.sid &&
        cabecalhos['x-fluxo'] === credencial.fluxo
      );
    }),
    (async () => {
      await abrirFicha();
      resumo.ficha_visivel = true;
      await abrirRelato();
    })(),
  ]);
  resumo.sessao_confere =
    sessaoLida.status === 'fulfilled' &&
    sessaoLida.value &&
    fichaLida.status === 'fulfilled' &&
    fichaLida.value;
  const aprovada =
    resumo.perfil_confere &&
    resumo.titular_confere &&
    resumo.sessao_confere &&
    resumo.ficha_visivel &&
    telaAberta.status === 'fulfilled';
  registrar(aprovada ? 'OK' : 'FALHOU', resumo);
  assert.ok(aprovada, '[TESTE] A aba não confirmou a sessão e a ficha antes da disputa.');
}
