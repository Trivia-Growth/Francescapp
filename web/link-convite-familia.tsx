import { useId, useRef, useState } from 'react';
import { Botao } from './componentes/ui/botao.js';
import { classesCampo } from './componentes/ui/campo.js';
import { DicaContextual } from './componentes/ui/dica-contextual.js';
import { Dialogo } from './componentes/ui/dialogo.js';

const formatoValidade = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
});

/** "até sexta-feira, 18 de dezembro, às 14:30 (daqui a 24 horas)". */
export function descreverValidadeLink(expiraEm: string, agora = Date.now()): string {
  const fim = new Date(expiraEm);
  const horas = Math.max(0, Math.round((fim.getTime() - agora) / 3_600_000));
  const partes = formatoValidade.formatToParts(fim);
  const valor = (tipo: Intl.DateTimeFormatPartTypes) =>
    partes.find((parte) => parte.type === tipo)?.value ?? '';
  const quando = `${valor('weekday')}, ${valor('day')} de ${valor('month')}, às ${valor('hour')}:${valor('minute')}`;
  const restante =
    horas < 1 ? 'menos de 1 hora' : horas === 1 ? 'cerca de 1 hora' : `cerca de ${horas} horas`;
  return `até ${quando} (daqui a ${restante})`;
}

/**
 * Mostra UMA vez o link de convite recém-gerado. Ao fechar, o link some da tela e da memória do
 * componente: o banco guarda só o resumo do token, então não há como mostrá-lo de novo.
 */
export function DialogoLinkConvite({
  link,
  aoFechar,
}: {
  link: { url: string; expira_em: string } | null;
  aoFechar: () => void;
}) {
  const campo = useRef<HTMLInputElement>(null);
  const mensagem = useRef<HTMLTextAreaElement>(null);
  const [copiado, definirCopiado] = useState('');
  const idValidade = useId();
  const idAviso = useId();

  async function copiarMensagem() {
    const campoMensagem = mensagem.current;
    if (!campoMensagem) return;
    try {
      await navigator.clipboard.writeText(campoMensagem.value);
      if (mensagem.current === campoMensagem)
        definirCopiado('Mensagem copiada. Confira o destinatário antes de enviar.');
    } catch {
      if (mensagem.current !== campoMensagem) return;
      campoMensagem.focus();
      campoMensagem.select();
      definirCopiado('Mensagem selecionada. Use a opção Copiar do aparelho.');
    }
  }

  async function copiar() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      definirCopiado('Link copiado. Agora cole na conversa com a família.');
    } catch {
      // Sem acesso à área de transferência: o link fica selecionado para copiar à mão.
      campo.current?.focus();
      campo.current?.select();
      definirCopiado('Não deu para copiar sozinho. O link está selecionado: copie com o teclado.');
    }
  }

  return (
    <Dialogo
      aberto={link !== null}
      aoFechar={() => {
        definirCopiado('');
        aoFechar();
      }}
      titulo="Link de convite pronto"
      descricao="Revise a mensagem e envie em uma conversa privada com a pessoa da família."
      medida="formulario"
      acoes={[{ rotulo: 'Pronto', peso: 'principal', marca: 'fechar-link-convite' }]}
    >
      {link && (
        <div className="grid gap-sistema-3">
          <label className="grid gap-sistema-1">
            <span className="font-semibold">Mensagem para a família</span>
            <textarea
              ref={mensagem}
              rows={6}
              spellCheck={false}
              autoComplete="off"
              className={classesCampo()}
              defaultValue={`Olá! A equipe convida você a acompanhar o cuidado pelo aplicativo. Abra o link e crie sua senha com o e-mail combinado. Este convite é pessoal e vale ${descreverValidadeLink(link.expira_em)}. Guarde o link só para você.

${link.url}`}
            />
          </label>
          <Botao peso="principal" aoAtivar={() => void copiarMensagem()}>
            Copiar mensagem
          </Botao>

          <div className="grid gap-sistema-1">
            <span className="flex items-center gap-sistema-1 font-semibold">
              <label htmlFor={`${idValidade}-link`}>Link de convite</label>
              <DicaContextual dica="linkConvite" rotulo="link de convite" />
            </span>
            <div className="flex flex-col gap-sistema-2 sm:flex-row">
              <input
                ref={campo}
                id={`${idValidade}-link`}
                readOnly
                value={link.url}
                aria-describedby={`${idValidade} ${idAviso}`}
                className={classesCampo(false, 'font-mono text-meta')}
                onFocus={(evento) => evento.currentTarget.select()}
                data-campo="link-convite"
              />
              <Botao peso="secundario" marca="copiar-link-convite" aoAtivar={() => void copiar()}>
                Copiar link
              </Botao>
            </div>
            <output aria-live="polite" className="text-meta text-sistema-sucesso empty:hidden">
              {copiado}
            </output>
          </div>
          <p id={idValidade} className="m-0">
            O link vale {descreverValidadeLink(link.expira_em)}. Depois disso, ou depois de usado,
            ele deixa de abrir.
          </p>
          <p
            id={idAviso}
            className="m-0 rounded-sistema-controle border border-sistema-contorno bg-sistema-fundo-aviso p-sistema-3"
          >
            Quem tiver este link entra como a família deste caso. Envie só para a pessoa certa e
            evite grupos. Este link aparece só agora; se ele se perder, gere um novo e o anterior
            deixa de funcionar.
          </p>
        </div>
      )}
    </Dialogo>
  );
}
