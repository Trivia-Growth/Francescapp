/** O formulário de cadastro ficava aberto na lateral da lista o tempo todo, ocupando
 *  a tela mesmo sem ninguém cadastrar. Aqui ele vira diálogo: abre pelo botão e fecha
 *  no "Fechar" ou no Esc. Nada de autorização passa por este arquivo — quem pode
 *  cadastrar continua sendo decidido no servidor e no `hidden` do próprio formulário. */
import { lerCadastro } from './cadastro.js';
import { classesBotao } from './componentes/ui/botao.js';
import { classesCampo } from './componentes/ui/campo.js';
import { SINAL_ROLAGEM_VERTICAL } from './componentes/ui/folha.js';
import { EVENTO_VALOR_NATIVO } from './componentes/ui/valor-nativo.js';
import { prenderFoco } from './ponte/foco-preso.js';

function atualizarEtapas(dialogo: HTMLDialogElement, formulario: HTMLFormElement) {
  const campo = (id: string) =>
    formulario.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`);
  const responsavel = campo('case-manager');
  const repasse = formulario.querySelector<HTMLInputElement>('#cadastro-guia-acesso');
  const contatos = Array.from(formulario.querySelectorAll('[data-contato]')).flatMap((linha) => {
    const valor = linha.querySelector('input')?.value;
    const tipo = linha.querySelector('select')?.value === 'telefone' ? 'telefone' : 'email';
    return valor?.trim() ? [{ tipo, valor } as const] : [];
  });
  const cadastro = lerCadastro({
    nome: campo('patient-name')?.value ?? '',
    nomePreferencia: campo('preferred-name')?.value ?? '',
    nascimento: campo('birth-date')?.value ?? '',
    contatos,
    situacao: campo('case-status')?.value,
    responsavelId: responsavel?.disabled ? undefined : responsavel?.value,
    cadastroGuiado: repasse?.checked
      ? { conceder_acesso: true, prazo: campo('cadastro-guia-prazo')?.value ?? '' }
      : undefined,
  });
  const invalidos = new Set(
    cadastro.success ? [] : cadastro.error.issues.map(({ path }) => path[0]),
  );
  const grupos = [
    ['nome', 'nome_preferencia', 'data_nascimento'],
    ['contatos'],
    ['situacao', 'responsavel_id', 'cadastro_guiado'],
  ];
  const preenchidas = grupos.map((grupo) => grupo.every((campo) => !invalidos.has(campo)));
  const atual = preenchidas.indexOf(false);
  for (const [indice, etapa] of Array.from(
    dialogo.querySelectorAll<HTMLElement>('.novo-caso-etapas li'),
  ).entries()) {
    const estado = preenchidas[indice] ? 'preenchida' : indice === atual ? 'atual' : 'proxima';
    if (estado === etapa.dataset.estado) continue;
    etapa.dataset.estado = estado;
    if (estado === 'atual') etapa.setAttribute('aria-current', 'step');
    else etapa.removeAttribute('aria-current');
    const rotulo = etapa.querySelector('small');
    if (rotulo)
      rotulo.textContent = { preenchida: 'Preenchida', atual: 'Atual', proxima: 'Próxima' }[estado];
  }
}

const dialogo = document.getElementById('cadastro-dialogo');
const abrir = document.getElementById('new-patient-link');
const fechar = document.getElementById('cadastro-fechar');

if (dialogo instanceof HTMLDialogElement && abrir) {
  for (const id of ['patient-name', 'preferred-name']) {
    document.getElementById(id)?.classList.add(...classesCampo().split(' '));
  }
  document
    .getElementById('create-submit')
    ?.classList.add(...classesBotao({ peso: 'principal' }).split(' '));
  document.getElementById('cadastro-corpo')?.classList.add(SINAL_ROLAGEM_VERTICAL);
  fechar?.classList.add(
    ...classesBotao({
      peso: 'discreto',
      className: 'px-0 py-0 text-xl leading-none no-underline',
    }).split(' '),
  );

  abrir.addEventListener('click', (evento) => {
    evento.preventDefault();
    // Sem permissão de cadastro o formulário está oculto; abrir um diálogo vazio confunde.
    if (document.getElementById('cadastro')?.hasAttribute('hidden')) return;
    if (!dialogo.open) dialogo.showModal();
    // Independe da ordem dos ouvintes: o foco termina no título do formulário.
    document.getElementById('create-title')?.focus();
  });
  fechar?.addEventListener('click', () => dialogo.close());
  const formulario = dialogo.querySelector<HTMLFormElement>('#create-form');
  if (formulario) {
    const atualizar = () => atualizarEtapas(dialogo, formulario);
    formulario.addEventListener('input', atualizar);
    formulario.addEventListener('change', atualizar);
    formulario.addEventListener(EVENTO_VALOR_NATIVO, atualizar, true);
    formulario.addEventListener('reset', () => queueMicrotask(atualizar));
    // Os contatos e as opções da equipe são montados por React fora deste painel.
    new MutationObserver(atualizar).observe(formulario, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['disabled'],
    });
    atualizar();
  }
  // O mesmo foco preso do diálogo da camada antiga (`web/ponte/foco-preso.ts`): enquanto
  // o cadastro está aberto, Tab e Shift+Tab circulam dentro dele e não voltam para a lista
  // atrás do fundo escurecido. `showModal` sozinho NÃO basta: no Chromium o Tab sai do
  // último controle para o `body` (medido na contraprova de
  // `scripts/prova-celular/painel-cadastro.pw.ts`), e o jsdom nem tem `showModal`.
  prenderFoco(dialogo);
}
