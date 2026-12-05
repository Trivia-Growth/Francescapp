import { useRef, useState } from 'react';
import {
  limiteRetratoAcolhimento,
  membroAcolhimentoPublicadoSchema,
} from '../packages/contracts/src/acolhimento.ts';
import { webpValido } from '../packages/contracts/src/retrato-webp.ts';
import type { ConfiguracaoSistema } from '../packages/contracts/src/configuracao-sistema.ts';
import { FotoPublicada } from './foto-publicada.tsx';

async function prepararRetrato(arquivo: File) {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(arquivo.type) ||
    arquivo.size > 5 * 1024 * 1024
  )
    throw new Error();
  const imagem = await createImageBitmap(arquivo);
  try {
    // A decodificação seguida de nova codificação deixa de fora metadados do arquivo.
    const lado = Math.min(imagem.width, imagem.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 144;
    const contexto = canvas.getContext('2d', { alpha: false });
    if (!contexto) throw new Error();
    contexto.fillStyle = '#f5f0e7';
    contexto.fillRect(0, 0, 144, 144);
    contexto.drawImage(
      imagem,
      (imagem.width - lado) / 2,
      (imagem.height - lado) / 2,
      lado,
      lado,
      0,
      0,
      144,
      144,
    );
    for (const qualidade of [0.8, 0.65, 0.5, 0.35]) {
      const url = canvas.toDataURL('image/webp', qualidade);
      const foto = url.slice('data:image/webp;base64,'.length);
      if (foto.length <= limiteRetratoAcolhimento && webpValido(foto)) return foto;
    }
    throw new Error();
  } finally {
    imagem.close();
  }
}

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
  bloqueado,
  aoAlterar,
}: {
  item: ConfiguracaoSistema;
  id: string;
  descritores: string;
  bloqueado: boolean;
  aoAlterar: () => void;
}) {
  const anterior = membroAcolhimentoPublicadoSchema.safeParse(item.valor);
  const dados = anterior.success ? anterior.data : null;
  const [foto, definirFoto] = useState(dados?.slice(4).join('') ?? '');
  const [processando, definirProcessando] = useState(false);
  const [falhou, definirFalhou] = useState(false);
  const selecao = useRef(0);

  async function escolher(arquivo: File | undefined) {
    if (!arquivo) return;
    const pedido = ++selecao.current;
    aoAlterar();
    definirFoto('');
    definirFalhou(false);
    definirProcessando(true);
    try {
      const retrato = await prepararRetrato(arquivo);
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
        className="campo"
        maxLength={100}
        defaultValue={dados?.[1]}
        aria-describedby={descritores}
        onChange={aoAlterar}
      />
      <label htmlFor={`${id}-funcao`}>Função</label>
      <input
        id={`${id}-funcao`}
        name="funcao"
        className="campo"
        maxLength={100}
        defaultValue={dados?.[2]}
        onChange={aoAlterar}
      />
      <label htmlFor={`${id}-ordem`}>Ordem na galeria</label>
      <select
        id={`${id}-ordem`}
        name="ordem"
        className="campo"
        defaultValue={dados?.[3] ?? item.chave.at(-1)}
        onChange={aoAlterar}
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
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(evento) => void escolher(evento.currentTarget.files?.[0])}
      />
      <input type="hidden" name="retrato" value={foto} />
      {foto ? <FotoPublicada key={foto} base64={foto} /> : null}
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
          onChange={aoAlterar}
        />
        Confirmo que obtive fora do aplicativo a autorização voluntária deste integrante para exibir
        seu nome, função e foto aos usuários autenticados.
      </label>
    </fieldset>
  );
}
