import { type ReactNode, useRef, useState } from 'react';
import { Botao, classesBotao } from './componentes/ui/botao.js';
import { type Aparelho, ROTA_INSTALACAO } from './instalacao.js';

export function AvisoInstalacao({ dispensar }: { dispensar: () => void }) {
  return (
    <aside
      aria-label="Convite para instalar o app"
      className="mb-sistema-5 flex flex-wrap items-center justify-between gap-x-sistema-4 gap-y-sistema-1 rounded-superficie border border-sistema-divisor bg-sistema-hoje px-sistema-4 py-sistema-2"
    >
      <p className="m-0 text-corpo text-sistema-texto">Abra o FFCMApp direto da tela inicial.</p>
      <div className="flex flex-wrap gap-x-sistema-1">
        <a className={classesBotao({ peso: 'discreto' })} href={ROTA_INSTALACAO}>
          Instalar o app
        </a>
        <Botao peso="discreto" aoAtivar={dispensar}>
          Agora não
        </Botao>
      </div>
    </aside>
  );
}

/** Desenho esquemático. O texto ao lado também nomeia todos os controles. */
function BarraDoNavegador({ aparelho }: { aparelho: Aparelho }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 232 124"
      className="w-full max-w-64 text-sistema-acao"
      fill="none"
    >
      <rect
        x="8"
        y="18"
        width="216"
        height="88"
        rx="16"
        className="fill-sistema-superficie"
        stroke="currentColor"
      />
      <rect x="20" y="43" width="127" height="38" rx="10" className="fill-sistema-hoje" />
      <text x="35" y="68" fill="currentColor" fontSize="16" fontWeight="600">
        FFCMApp
      </text>
      <circle cx="183" cy="62" r="24" className="fill-sistema-hoje" stroke="currentColor" />
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {aparelho === 'ios' ? (
          <path d="M183 64V50m-5 5 5-5 5 5m2 6h4v14h-22V61h4" />
        ) : aparelho === 'android' ? (
          <path d="M183 54h.01m0 8h.01m0 8h.01" strokeWidth="4" />
        ) : (
          <path d="M183 50v13m-5-5 5 5 5-5m6 5v8h-22v-8" />
        )}
      </g>
    </svg>
  );
}

const instrucoes = {
  ios: (
    <>
      <li>
        Abra o FFCMApp no <strong>Safari</strong>. O botão Instalar agora não aparece no Chrome do
        iPhone ou iPad.
      </li>
      <li>
        Toque em <strong>Compartilhar</strong> (o quadrado com uma seta para cima). Se precisar,
        abra o menu do Safari primeiro.
      </li>
      <li>
        Toque em <strong>Adicionar à Tela de Início</strong>. Se aparecer{' '}
        <strong>Abrir como App da Web</strong>, deixe essa opção ligada. Depois, toque em{' '}
        <strong>Adicionar</strong>.
      </li>
      <li>
        Para receber avisos no iPhone ou iPad, abra o FFCMApp pelo ícone da Tela de Início e toque
        em <strong>Ativar</strong> no convite. Os avisos só funcionam com o app instalado, no iOS
        16.4 ou mais recente.
      </li>
    </>
  ),
  android: (
    <>
      <li>
        Abra o FFCMApp no <strong>Chrome</strong>.
      </li>
      <li>
        Toque no menu <strong>⋮</strong> ao lado da barra de endereço. Escolha{' '}
        <strong>Instalar app</strong> ou <strong>Instalar e criar atalho</strong>.
      </li>
      <li>
        Confirme em <strong>Instalar</strong>. Depois, procure o ícone FFCMApp no aparelho.
      </li>
    </>
  ),
  computador: (
    <>
      <li>
        Abra o FFCMApp no <strong>Chrome</strong> ou no <strong>Edge</strong>.
      </li>
      <li>
        Clique no ícone de <strong>instalar</strong> à direita da barra de endereço e confirme.
      </li>
      <li>Se o ícone não aparecer, procure a opção de instalar no menu do navegador.</li>
    </>
  ),
} satisfies Record<Aparelho, ReactNode>;

export function GuiaInstalacao({
  aparelho,
  instalado,
  podeInstalar,
  instalar,
}: {
  aparelho: Aparelho;
  instalado: boolean;
  podeInstalar: boolean;
  instalar: () => Promise<void>;
}) {
  const [selecao, selecionar] = useState(aparelho);
  const passos = useRef<HTMLHeadingElement>(null);
  return (
    <section aria-labelledby="instalacao-titulo" className="grid gap-sistema-4">
      <header className="grid gap-sistema-2">
        <a
          className={classesBotao({ peso: 'discreto', className: 'justify-self-start px-0' })}
          href="#regras"
        >
          Voltar para Como funciona
        </a>
        <h2
          id="instalacao-titulo"
          tabIndex={-1}
          className="m-0 font-serifada text-(length:--texto-5) font-semibold leading-tight"
        >
          Instalar o app
        </h2>
      </header>
      <div aria-live="polite" className="empty:hidden">
        {instalado ? (
          <p className="m-0 rounded-superficie bg-sistema-hoje p-sistema-4 text-corpo">
            O FFCMApp já está instalado neste aparelho.
          </p>
        ) : null}
      </div>
      {!instalado ? (
        <>
          <p className="m-0 text-corpo text-sistema-texto-secundario">
            Instale o FFCMApp para abrir pelo ícone do app.
          </p>
          <label className="grid w-full max-w-72 gap-sistema-2 text-controle">
            Aparelho
            <select
              className="min-h-alvo-toque rounded-controle border border-sistema-contorno bg-sistema-superficie px-sistema-3 text-corpo"
              value={selecao}
              onChange={(evento) => selecionar(evento.target.value as Aparelho)}
            >
              <option value="ios">iPhone ou iPad</option>
              <option value="android">Android</option>
              <option value="computador">Computador</option>
            </select>
          </label>
          {podeInstalar && aparelho === 'android' && selecao === 'android' ? (
            <Botao
              peso="principal"
              className="justify-self-start"
              aoAtivar={() => {
                passos.current?.focus();
                void instalar();
              }}
            >
              Instalar agora
            </Botao>
          ) : null}
          <div className="grid items-center gap-sistema-3 rounded-superficie border border-sistema-divisor bg-sistema-superficie p-sistema-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
            <div className="grid gap-sistema-3">
              <h3 ref={passos} tabIndex={-1} className="m-0 font-serifada text-2xl font-semibold">
                Pelo navegador
              </h3>
              <ol className="m-0 grid list-decimal gap-sistema-3 ps-sistema-5 text-corpo">
                {instrucoes[selecao]}
              </ol>
            </div>
            <div className="mx-auto w-full max-w-52">
              <BarraDoNavegador aparelho={selecao} />
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
