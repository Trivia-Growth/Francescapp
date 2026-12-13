const fragmento = new URLSearchParams(location.hash.slice(1));
history.replaceState(null, '', '/convite-familiar/');

if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
  prepararConvite();
}

function prepararConvite() {
  const texto = fragmento.get('prova');
  fragmento.delete('prova');
  if (!texto || texto.length > 2048) return;
  let prova;
  try {
    prova = JSON.parse(texto);
  } catch {
    return;
  }
  if (!prova || !['nova', 'existente'].includes(prova.modo)) return;

  const fechado = document.getElementById('convite-fechado');
  const painel = document.getElementById('convite-bancada');
  const formulario = document.getElementById('confirmar-convite');
  const campoSenha = document.getElementById('convite-senha-campo');
  const senha = document.getElementById('convite-senha');
  const confirmar = document.getElementById('convite-confirmar');
  const retorno = document.getElementById('convite-retorno');
  const entrar = document.getElementById('convite-entrar');
  entrar.addEventListener('click', () => {
    // O convite pede nova confirmação por senha só nesta aba.
    sessionStorage.setItem('modo-acesso', 'bloqueada');
  });
  fechado.hidden = true;
  painel.hidden = false;
  try {
    sessionStorage.removeItem('convite-familiar-destino');
    sessionStorage.removeItem('convite-familiar-prova');
    if (prova.modo === 'existente') {
      if (!['interno', 'familiar'].includes(prova.entrada)) return;
      sessionStorage.setItem('convite-familiar-entrada', prova.entrada);
      sessionStorage.setItem('convite-familiar-prova', JSON.stringify(prova));
      formulario.hidden = true;
      retorno.textContent = 'Entre com seu e-mail e sua senha para confirmar o convite.';
      entrar.hidden = false;
      entrar.focus();
      return;
    }
    sessionStorage.setItem('convite-familiar-entrada', 'familiar');
  } catch {
    retorno.textContent = 'Use uma aba que permita guardar a tentativa e abra o convite de novo.';
    formulario.hidden = true;
    return;
  }
  campoSenha.hidden = false;
  senha.disabled = false;
  senha.required = true;

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (!prova || confirmar.disabled) return;
    const entrada = { prova, ...(senha.disabled ? {} : { senha: senha.value }) };
    senha.value = '';
    const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
    const fluxo = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replaceAll('=', '');
    confirmar.disabled = true;
    retorno.textContent = 'Confirmando o convite…';
    try {
      const resposta = await fetch('/api/auth/familiar/ativar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-fluxo': fluxo },
        credentials: 'same-origin',
        redirect: 'error',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify(entrada),
        signal: AbortSignal.timeout(20_000),
      });
      const confirmado = await resposta.json();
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
      formulario.hidden = true;
      retorno.textContent = confirmado.dados.senha_definida
        ? 'Senha definida. Entre para abrir o acompanhamento.'
        : 'Convite confirmado. Entre com sua senha de sempre.';
      entrar.hidden = false;
      entrar.focus();
    } catch {
      retorno.textContent =
        'Não foi possível concluir o convite. Se já definiu a senha, tente entrar. Caso contrário, peça um novo convite à equipe.';
      formulario.hidden = true;
      entrar.hidden = false;
      entrar.focus();
    } finally {
      prova = null;
      entrada.senha = undefined;
    }
  });
}
