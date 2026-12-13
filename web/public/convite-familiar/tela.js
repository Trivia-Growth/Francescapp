const bancada = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
const fechado = document.getElementById('convite-fechado');
const painel = document.getElementById('convite-bancada');
const formulario = document.getElementById('confirmar-convite');
const campoSenha = document.getElementById('convite-senha-campo');
const senha = document.getElementById('convite-senha');
const confirmar = document.getElementById('convite-confirmar');
const retorno = document.getElementById('convite-retorno');
const entrar = document.getElementById('convite-entrar');
let tentativaAtual = null;

if (bancada) {
  entrar.addEventListener('click', () => {
    // O convite pede nova confirmação por senha só nesta aba.
    sessionStorage.setItem('modo-acesso', 'bloqueada');
  });
  formulario.addEventListener('submit', confirmarConvite);
}
window.addEventListener('hashchange', () => {
  if (location.hash) prepararConvite();
});
prepararConvite();

function prepararConvite() {
  const texto = new URLSearchParams(location.hash.slice(1)).get('prova');
  history.replaceState(null, '', '/convite-familiar/');
  if (!bancada) return;

  // Um reenvio pode chegar nesta mesma página, sem recarregar o módulo.
  tentativaAtual?.controle.abort();
  tentativaAtual = null;
  formulario.reset();
  formulario.hidden = true;
  campoSenha.hidden = true;
  senha.disabled = true;
  senha.required = false;
  confirmar.disabled = false;
  entrar.hidden = true;
  retorno.textContent = '';
  let prova = null;
  try {
    if (texto && texto.length <= 2048) prova = JSON.parse(texto);
  } catch {
    // Um convite ilegível também encerra a tentativa anterior.
  }
  const valido =
    prova?.modo === 'nova' ||
    (prova?.modo === 'existente' && ['interno', 'familiar'].includes(prova.entrada));
  fechado.hidden = valido;
  painel.hidden = !valido;
  try {
    sessionStorage.removeItem('convite-familiar-destino');
    sessionStorage.removeItem('convite-familiar-prova');
    sessionStorage.removeItem('convite-familiar-entrada');
    if (!valido) return;
    if (prova.modo === 'existente') {
      sessionStorage.setItem('convite-familiar-entrada', prova.entrada);
      sessionStorage.setItem('convite-familiar-prova', JSON.stringify(prova));
      retorno.textContent = 'Entre com seu e-mail e sua senha para confirmar o convite.';
      entrar.hidden = false;
      entrar.focus();
      return;
    }
    sessionStorage.setItem('convite-familiar-entrada', 'familiar');
  } catch {
    retorno.textContent = 'Use uma aba que permita guardar a tentativa e abra o convite de novo.';
    return;
  }
  tentativaAtual = { prova, controle: new AbortController() };
  formulario.hidden = false;
  campoSenha.hidden = false;
  senha.disabled = false;
  senha.required = true;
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
      ? 'Senha definida. Entre para abrir o acompanhamento.'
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
