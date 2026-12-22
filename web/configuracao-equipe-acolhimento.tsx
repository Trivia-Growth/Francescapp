import { useRef, useState } from 'react';
import {
  dadosMembroAcolhimento,
  limiteRetratoAcolhimento,
  membroAcolhimentoPublicadoSchema,
} from '../packages/contracts/src/acolhimento.ts';
import type { ConfiguracaoSistema } from '../packages/contracts/src/configuracao-sistema.ts';
import { classesCampo } from './componentes/ui/campo.js';
import { FotoPublicada } from './foto-publicada.tsx';
import { prepararRetrato } from './preparar-retrato.js';

export function lerMembroAcolhimento(formulario: HTMLFormElement) {
  const dados = new FormData(formulario);
  const partes = String(dados.get('retrato') ?? '').match(/.{1,200}/g) ?? [];
  const valor = membroAcolhimentoPublicadoSchema.safeParse([
    dados.has('autorizacao') ? 'autorizacao_externa_confirmada' : '',
    dados.get('valor'),
    dados.get('funcao'),
    dados.get('ordem'),
    ...partes,
  ]);
  return valor.success ? valor.data : undefined;
}

export function CamposEquipeAcolhimento({
  item,
  id,
  descritores,
  invalido,
  bloqueado,
  aoAlterar,
}: {
  item: ConfiguracaoSistema;
  id: string;
  descritores: string;
  invalido: boolean;
  bloqueado: boolean;
  aoAlterar: () => void;
}) {
  const anterior = membroAcolhimentoPublicadoSchema.safeParse(item.valor);
  const dados = anterior.success ? dadosMembroAcolhimento(anterior.data) : null;
  const [foto, definirFoto] = useState(dados?.foto ?? '');
  const [autorizacao, definirAutorizacao] = useState(false);
  const [nome, definirNome] = useState(dados?.nome ?? '');
  const [fotoDoCadastro, definirFotoDoCadastro] = useState(Boolean(dados));
  const campoArquivo = useRef<HTMLInputElement>(null);
  const [processando, definirProcessando] = useState(false);
  const [falhou, definirFalhou] = useState(false);
  const selecao = useRef(0);

  function editar() {
    definirAutorizacao(false);
    aoAlterar();
  }

  async function escolher(arquivo: File | undefined) {
    if (!arquivo) return;
    const pedido = ++selecao.current;
    editar();
    definirFotoDoCadastro(false);
    definirFoto('');
    definirFalhou(false);
    definirProcessando(true);
    try {
      const retrato = await prepararRetrato(arquivo, limiteRetratoAcolhimento);
      if (pedido === selecao.current) definirFoto(retrato);
    } catch {
      if (pedido === selecao.current) definirFalhou(true);
    } finally {
      if (pedido === selecao.current) definirProcessando(false);
    }
  }

  return (
    <fieldset className="grid min-w-0 gap-3" disabled={bloqueado}>
      <legend className="sr-only">Publicação de integrante</legend>
      {dados ? null : <p>A preencher</p>}
      <label htmlFor={id}>Nome de apresentação</label>
      <input
        id={id}
        name="valor"
        className={classesCampo(invalido)}
        maxLength={100}
        value={nome}
        aria-describedby={descritores}
        aria-invalid={invalido || undefined}
        onChange={(evento) => {
          definirNome(evento.currentTarget.value);
          // Uma foto selecionada para um nome não passa silenciosamente para outro integrante.
          selecao.current++;
          definirFoto('');
          definirFotoDoCadastro(false);
          definirProcessando(false);
          definirFalhou(false);
          if (campoArquivo.current) campoArquivo.current.value = '';
          editar();
        }}
      />
      <label htmlFor={`${id}-funcao`}>Função</label>
      <input
        id={`${id}-funcao`}
        name="funcao"
        className={classesCampo()}
        maxLength={100}
        defaultValue={dados?.funcao}
        onChange={editar}
      />
      <label htmlFor={`${id}-ordem`}>Ordem na galeria</label>
      <select
        id={`${id}-ordem`}
        name="ordem"
        className={classesCampo()}
        defaultValue={dados ? String(dados.ordem) : item.chave.at(-1)}
        onChange={editar}
      >
        {[1, 2, 3, 4].map((ordem) => (
          <option key={ordem} value={ordem}>
            {ordem}
          </option>
        ))}
      </select>
      <label htmlFor={`${id}-arquivo`}>Foto institucional</label>
      <input
        id={`${id}-arquivo`}
        ref={campoArquivo}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(evento) => void escolher(evento.currentTarget.files?.[0])}
      />
      <input type="hidden" name="retrato" value={foto} />
      {foto ? <FotoPublicada key={foto} base64={foto} /> : null}
      {fotoDoCadastro ? <p>A publicação usará a foto atual. Se preferir, envie outra.</p> : null}
      <output>
        {processando
          ? 'Preparando retrato…'
          : falhou
            ? 'Use uma imagem JPEG, PNG ou WebP de até 5 MB. A foto não foi preparada.'
            : ''}
      </output>
      <label className="flex min-h-11 items-start gap-2">
        <input
          type="checkbox"
          name="autorizacao"
          className="mt-1 size-5 flex-none accent-primaria"
          checked={autorizacao}
          onChange={(evento) => {
            definirAutorizacao(evento.currentTarget.checked);
            aoAlterar();
          }}
        />
        Confirmo que obtive fora do aplicativo a autorização voluntária deste integrante para exibir
        seu nome, função e foto aos usuários autenticados.
      </label>
    </fieldset>
  );
}
