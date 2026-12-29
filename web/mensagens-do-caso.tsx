import { MessageCircle } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { Dialogo } from './componentes/ui/dialogo.js';
import { SelecaoSimples } from './componentes/ui/selecao-simples.js';

const modelos = {
  Família: {
    'Combinar horário':
      'Olá! Aqui é a equipe da FFCM. Que dia e horário seriam melhores para conversarmos? Se puder, envie duas opções.',
    'Pedir retorno':
      'Olá! É a equipe da FFCM. Quando puder, avise qual é o melhor horário para ligarmos para você.',
    'Preparar reunião':
      'Olá! Vamos preparar nossa próxima reunião com a FFCM. Há algum assunto que vocês gostariam de incluir na conversa?',
    'Resumo da semana':
      'Olá, família! Aqui vai o resumo da semana com a FFCM.\n\nO que fizemos: [atividade combinada]\nO que avançou: [avanço observado]\nPróximo passo: [próximo combinado]\n\nVocês podem acompanhar os detalhes na plataforma, pelo Portal da família. Se tiverem alguma dúvida, estamos à disposição!',
    'Avisar sobre o Portal':
      'Olá! A equipe da FFCM compartilhou uma atualização no Portal da família. Quando puder, entre com sua conta e confira a novidade.',
  },
  Profissional: {
    'Combinar horário':
      'Olá! Aqui é a equipe da FFCM. Podemos alinhar a agenda da semana? Quais horários você tem disponíveis?',
    'Pedir retorno':
      'Olá! A equipe da FFCM precisa combinar os próximos passos com você. Pode nos avisar quando tiver alguns minutos para conversar?',
    'Preparar reunião':
      'Olá! Estamos organizando a próxima reunião da FFCM. Pode revisar suas pendências no aplicativo e separar os pontos que precisam de decisão da equipe?',
  },
};

type Publico = keyof typeof modelos;

export function MensagensDoCaso() {
  const [aberto, definirAberto] = useState(false);
  return (
    <>
      <Botao
        peso="discreto"
        tamanho="linha"
        aria-haspopup="dialog"
        aoAtivar={() => definirAberto(true)}
      >
        <MessageCircle aria-hidden="true" size={16} />
        Mensagem para WhatsApp
      </Botao>
      {aberto && <ComporMensagem aoFechar={() => definirAberto(false)} />}
    </>
  );
}

export function ComporMensagem({
  aoFechar,
  resumo = false,
}: { aoFechar: () => void; resumo?: boolean }) {
  const id = useId();
  const campo = useRef<HTMLTextAreaElement>(null);
  const [publico, definirPublico] = useState<Publico>('Família');
  const [motivo, definirMotivo] = useState(resumo ? 'Resumo da semana' : 'Combinar horário');
  const [rascunhos, definirRascunhos] = useState<Record<string, string>>({});
  const [aviso, definirAviso] = useState('');
  const [copiando, definirCopiando] = useState(false);
  const opcoes: Record<string, string> = modelos[publico];
  const chave = `${publico}:${motivo}`;
  const texto = rascunhos[chave] ?? opcoes[motivo] ?? '';

  const incompleto = motivo === 'Resumo da semana' && /\[[^\]]*\]/u.test(texto);
  async function copiar() {
    const origem = campo.current;
    if (copiando || incompleto || !origem || !texto.trim()) return;
    definirCopiando(true);
    definirAviso('');
    try {
      await navigator.clipboard.writeText(texto);
      if (campo.current === origem && origem.value === texto) {
        definirAviso('Mensagem copiada. Confira o destinatário antes de colar no WhatsApp.');
      }
    } catch {
      if (campo.current !== origem || origem.value !== texto) return;
      origem.focus();
      origem.select();
      definirAviso('Texto selecionado. Use Copiar no aparelho ou Ctrl+C no teclado.');
    } finally {
      definirCopiando(false);
    }
  }

  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      titulo="Mensagem para WhatsApp"
      descricao="Escolha um modelo e edite o texto. Você pode voltar a cada versão até fechar esta janela."
      acoes={[
        { rotulo: 'Fechar e descartar', peso: 'discreto' },
        {
          rotulo: 'Copiar mensagem',
          peso: 'principal',
          desligada: incompleto || !texto.trim() || copiando,
          fecha: false,
          aoAtivar: () => {
            void copiar();
            return undefined;
          },
        },
      ]}
    >
      <div className="grid min-w-0 gap-sistema-3">
        <div className="grid min-w-0 gap-sistema-2 sm:grid-cols-2">
          <SelecaoSimples
            id={`${id}-publico`}
            rotulo="Para quem"
            classeEnvelope="mb-0! min-w-0"
            value={publico}
            onChange={(evento) => {
              const proximo = evento.currentTarget.value === 'Família' ? 'Família' : 'Profissional';
              definirPublico(proximo);
              if (!Object.hasOwn(modelos[proximo], motivo)) definirMotivo('Combinar horário');
              definirAviso('');
            }}
          >
            {Object.keys(modelos).map((nome) => (
              <option key={nome}>{nome}</option>
            ))}
          </SelecaoSimples>
          <SelecaoSimples
            id={`${id}-motivo`}
            rotulo="Motivo"
            classeEnvelope="mb-0! min-w-0"
            value={motivo}
            onChange={(evento) => {
              definirMotivo(evento.currentTarget.value);
              definirAviso('');
            }}
          >
            {Object.keys(opcoes).map((opcao) => (
              <option key={opcao}>{opcao}</option>
            ))}
          </SelecaoSimples>
        </div>
        {incompleto ? (
          <p className="m-0 rounded-cartao bg-sistema-hoje p-sistema-3 text-meta">
            Substitua os trechos entre colchetes pelo que a família pode receber. Confira se os
            detalhes já estão no Portal antes de copiar.
          </p>
        ) : null}
        <AreaTexto
          key={chave}
          id={`${id}-texto`}
          ref={campo}
          rotulo="Prévia da mensagem"
          dica="Evite nomes e informações de saúde. Ao fechar, você descarta todas as edições."
          linhas={motivo === 'Resumo da semana' ? 10 : 5}
          classeEnvelope="mb-0! min-w-0"
          autoComplete="off"
          spellCheck={false}
          value={texto}
          onChange={(evento) => {
            definirRascunhos({ ...rascunhos, [chave]: evento.currentTarget.value });
            definirAviso('');
          }}
        />
        <output className="text-meta text-sistema-acao">{copiando ? 'Copiando…' : aviso}</output>
      </div>
    </Dialogo>
  );
}
