const bancada = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
const fechado = document.getElementById('convite-fechado');
const abrindo = document.getElementById('convite-abrindo');
const indisponivel = document.getElementById('convite-indisponivel');
const indisponivelTexto = document.getElementById('convite-indisponivel-texto');
const painel = document.getElementById('convite-bancada');
const orientacao = document.getElementById('convite-orientacao');
const formulario = document.getElementById('confirmar-convite');
const campoSenha = document.getElementById('convite-senha-campo');
const senha = document.getElementById('convite-senha');
const confirmar = document.getElementById('convite-confirmar');
const retorno = document.getElementById('convite-retorno');
const entrar = document.getElementById('convite-entrar');
const textoIndisponivel = indisponivelTexto.textContent;
let tentativaAtual = null;
let resgateAtual = null;

entrar.addEventListener('click', () => {
  // O convite pede nova confirmação por senha só nesta aba.
  sessionStorage.setItem('modo-acesso', 'bloqueada');
});
// O servidor decide se o convite está aberto; a página só encaminha.
formulario.addEventListener('submit', confirmarConvite);
window.addEventListener('hashchange', () => {
  if (location.hash) prepararConvite();
});
prepararConvite();

function mostrar(secao) {
  for (const item of [fechado, abrindo, indisponivel, painel]) item.hidden = item !== secao;
}

function limparTentativa() {
  // Um reenvio pode chegar nesta mesma página, sem recarregar o módulo.
  tentativaAtual?.controle.abort();
  tentativaAtual = null;
  resgateAtual?.abort();
  resgateAtual = null;
  formulario.reset();
  formulario.hidden = true;
  campoSenha.hidden = true;
  senha.disabled = true;
  senha.required = false;
  confirmar.disabled = false;
  entrar.hidden = true;
  retorno.textContent = '';
  try {
    sessionStorage.removeItem('convite-familiar-destino');
    sessionStorage.removeItem('convite-familiar-prova');
    sessionStorage.removeItem('convite-familiar-entrada');
  } catch {
    // Sem armazenamento da aba, o convite segue fechado abaixo.
  }
}

function prepararConvite() {
  const parametros = new URLSearchParams(location.hash.slice(1));
  const token = parametros.get('c');
  const texto = parametros.get('prova');
  // O link sai da barra de endereço, do histórico e de qualquer Referer na hora.
  history.replaceState(null, '', '/convite-familiar/');
  limparTentativa();
  if (token !== null) {
    void resgatarLink(token);
    return;
  }
  if (!bancada) {
    mostrar(fechado);
    return;
  }
  let prova = null;
  try {
    if (texto && texto.length <= 2048) prova = JSON.parse(texto);
  } catch {
    // Um convite ilegível também encerra a tentativa anterior.
  }
  mostrarProva(prova);
}

async function resgatarLink(token) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    mostrarIndisponivel(textoIndisponivel);
    return;
  }
  const controle = new AbortController();
  resgateAtual = controle;
  mostrar(abrindo);
  const prazo = setTimeout(() => controle.abort(), 20_000);
  try {
    const resposta = await fetch('/api/auth/familiar/convite-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      body: JSON.stringify({ token }),
      signal: controle.signal,
    });
    const corpo = await resposta.json().catch(() => null);
    if (resgateAtual !== controle) return;
    resgateAtual = null;
    if (resposta.status === 429) {
      mostrarIndisponivel(
        'Muitas pessoas abriram convites agora. Espere um minuto e abra o link de novo.',
      );
      return;
    }
    if (!resposta.ok || !mostrarProva(corpo?.dados?.prova)) mostrarIndisponivel(textoIndisponivel);
  } catch {
    if (resgateAtual !== controle) return;
    resgateAtual = null;
    mostrarIndisponivel(
      'Não conseguimos conferir o link agora. Confira a conexão e abra o link de novo.',
    );
  } finally {
    clearTimeout(prazo);
  }
}

function mostrarIndisponivel(texto) {
  indisponivelTexto.textContent = texto;
  mostrar(indisponivel);
  indisponivel.querySelector('h1').focus?.();
}

function mostrarProva(prova) {
  const valido =
    prova?.modo === 'nova' ||
    (prova?.modo === 'existente' && ['interno', 'familiar'].includes(prova.entrada));
  if (!valido) {
    mostrar(fechado);
    return false;
  }
  mostrar(painel);
  try {
    if (prova.modo === 'existente') {
      sessionStorage.setItem('convite-familiar-entrada', prova.entrada);
      sessionStorage.setItem('convite-familiar-prova', JSON.stringify(prova));
      orientacao.textContent = 'Você já tem uma conta no FFCMApp.';
      retorno.textContent = 'Entre com seu e-mail e sua senha de sempre para confirmar o convite.';
      entrar.hidden = false;
      entrar.focus();
      return true;
    }
    sessionStorage.setItem('convite-familiar-entrada', 'familiar');
  } catch {
    retorno.textContent = 'Use uma aba que permita guardar a tentativa e abra o convite de novo.';
    return true;
  }
  tentativaAtual = { prova, controle: new AbortController() };
  formulario.hidden = false;
  campoSenha.hidden = false;
  senha.disabled = false;
  senha.required = true;
  senha.focus();
  return true;
}

async function confirmarConvite(evento) {
  evento.preventDefault();
  const tentativa = tentativaAtual;
  if (!tentativa || confirmar.disabled || location.hash) return;
  const entrada = { prova: tentativa.prova, senha: senha.value };
  senha.value = '';
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const fluxo = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
  confirmar.disabled = true;
  retorno.textContent = 'Confirmando o convite…';
  const vigente = () => tentativaAtual === tentativa && !location.hash;
  const prazo = setTimeout(() => tentativa.controle.abort(), 20_000);
  try {
    const resposta = await fetch('/api/auth/familiar/ativar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-fluxo': fluxo },
      credentials: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      body: JSON.stringify(entrada),
      signal: tentativa.controle.signal,
    });
    const confirmado = await resposta.json();
    if (!vigente()) return;
    const paciente = confirmado?.dados?.paciente_id;
    const metodo = confirmado?.dados?.entrada;
    if (
      !resposta.ok ||
      typeof paciente !== 'string' ||
      !uuid.test(paciente) ||
      (metodo !== 'familiar' && metodo !== 'interno')
    )
      throw new Error();
    sessionStorage.setItem(
      'convite-familiar-destino',
      JSON.stringify({ paciente_id: paciente, entrada: metodo }),
    );
    retorno.textContent = confirmado.dados.senha_definida
      ? 'Senha definida. Agora abra a entrada da família e use o e-mail que você informou à equipe e a senha que acabou de criar.'
      : 'Convite confirmado. Entre com sua senha de sempre.';
  } catch {
    if (!vigente()) return;
    retorno.textContent =
      'Não foi possível concluir o convite. Se já definiu a senha, tente entrar. Caso contrário, peça um novo convite à equipe.';
  } finally {
    clearTimeout(prazo);
    entrada.senha = undefined;
    if (vigente()) {
      tentativaAtual = null;
      formulario.hidden = true;
      entrar.hidden = false;
      entrar.focus();
    }
  }
}
