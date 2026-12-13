import { UserRound } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import {
  limiteFotoPerfil,
  type FotoPerfil,
  type GravarFotoPerfil,
} from '../packages/contracts/src/foto-perfil.ts';
import { FalhaApi, mensagemFalha } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { Dialogo } from './componentes/ui/dialogo.js';
import { FotoPublicada } from './foto-publicada.js';
import { prepararRetrato } from './preparar-retrato.js';

export type ServicoFotoPerfil = {
  ler(sinal: AbortSignal): Promise<FotoPerfil>;
  gravar(comando: GravarFotoPerfil, sinal: AbortSignal): Promise<FotoPerfil>;
};

type OpcoesFoto = {
  servico: ServicoFotoPerfil;
  iniciais?: string;
  aviso: string;
};

export const SessaoFotoPerfil = createContext<string | undefined>(undefined);

export function EditorFotoPerfil(opcoes: OpcoesFoto) {
  const sessao = useContext(SessaoFotoPerfil);
  return sessao ? <CamposFotoPerfil key={sessao} {...opcoes} /> : null;
}

function CamposFotoPerfil({ servico, iniciais, aviso }: OpcoesFoto) {
  const id = useId();
  const [retrato, definirRetrato] = useState<FotoPerfil>();
  const [selecionada, selecionar] = useState<string>();
  const [erro, definirErro] = useState('');
  const [status, definirStatus] = useState('');
  const [ocupado, definirOcupado] = useState(true);
  const [pendente, definirPendente] = useState<GravarFotoPerfil>();
  const ciclo = useRef<AbortController>(null);
  const operando = useRef(false);

  const carregar = useCallback(() => {
    ciclo.current?.abort();
    const controle = new AbortController();
    ciclo.current = controle;
    definirOcupado(true);
    definirRetrato(undefined);
    definirErro('');
    definirPendente(undefined);
    selecionar(undefined);
    operando.current = true;
    void servico
      .ler(controle.signal)
      .then((resposta) => {
        if (!controle.signal.aborted) definirRetrato(resposta);
      })
      .catch((falha: unknown) => {
        if (!controle.signal.aborted) definirErro(mensagemFalha(falha));
      })
      .finally(() => {
        if (!controle.signal.aborted) {
          definirOcupado(false);
          operando.current = false;
        }
      });
  }, [servico]);

  useEffect(() => {
    carregar();
    return () => ciclo.current?.abort();
  }, [carregar]);

  async function escolher(arquivo: File) {
    const sinal = ciclo.current?.signal;
    if (!sinal || sinal.aborted || operando.current) return;
    operando.current = true;
    definirOcupado(true);
    definirErro('');
    definirStatus('');
    selecionar(undefined);
    try {
      const foto = await prepararRetrato(arquivo, limiteFotoPerfil);
      if (!sinal.aborted) selecionar(foto);
    } catch {
      if (!sinal.aborted) definirErro('Escolha uma foto JPEG, PNG ou WebP válida, de até 5 MB.');
    } finally {
      if (!sinal.aborted) {
        definirOcupado(false);
        operando.current = false;
      }
    }
  }

  async function enviar(foto: string | null) {
    const sinal = ciclo.current?.signal;
    if (!sinal || sinal.aborted || operando.current || !retrato) return;
    operando.current = true;
    definirOcupado(true);
    definirErro('');
    definirStatus('');
    const comando = pendente ?? {
      operacao_id: crypto.randomUUID(),
      revisao_esperada: retrato.revisao,
      foto,
    };
    definirPendente(comando);
    try {
      const resultado = await servico.gravar(comando, sinal);
      if (sinal.aborted) return;
      definirRetrato(resultado);
      definirPendente(undefined);
      selecionar(undefined);
      definirStatus(foto === null ? 'Foto removida.' : 'Foto salva.');
    } catch (falha) {
      if (sinal.aborted) return;
      if (falha instanceof FalhaApi && falha.codigo === 'conflito_versao') {
        definirRetrato(undefined);
        definirPendente(undefined);
        selecionar(undefined);
        definirErro('A foto mudou. Atualize para conferir a foto vigente.');
      } else if (falha instanceof FalhaApi && (falha.status === 401 || falha.status === 403)) {
        definirRetrato(undefined);
        definirPendente(undefined);
        selecionar(undefined);
        definirErro(mensagemFalha(falha));
      } else {
        definirErro('Não foi possível confirmar a alteração. Tente novamente ou atualize a foto.');
      }
    } finally {
      if (!sinal.aborted) {
        definirOcupado(false);
        operando.current = false;
      }
    }
  }

  const exibida = selecionada ?? retrato?.foto;
  return (
    <div className="grid min-w-0 gap-sistema-3" aria-busy={ocupado}>
      <p className="m-0 text-corpo text-sistema-texto-secundario">{aviso}</p>
      <div className="flex min-w-0 items-center gap-sistema-3">
        <span
          aria-hidden="true"
          className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-francescato-areia text-francescato-oliva"
        >
          {iniciais || <UserRound size={23} />}
          {exibida ? (
            <FotoPublicada
              key={exibida}
              base64={exibida}
              tamanho={64}
              classe="absolute inset-0 size-full object-cover"
            />
          ) : null}
        </span>
        <p className="m-0 text-corpo">
          {selecionada
            ? 'Nova foto selecionada.'
            : retrato?.foto
              ? 'Foto atual.'
              : retrato
                ? 'Sem foto.'
                : ocupado
                  ? 'Carregando foto…'
                  : 'Foto indisponível.'}
        </p>
      </div>
      {retrato && !pendente ? (
        <Campo
          id={id}
          rotulo={retrato.foto ? 'Escolher outra foto' : 'Escolher foto'}
          tipo="file"
          accept="image/jpeg,image/png,image/webp"
          dica="JPEG, PNG ou WebP de até 5 MB."
          disabled={ocupado}
          onChange={(evento) => {
            const arquivo = evento.currentTarget.files?.[0];
            evento.currentTarget.value = '';
            if (arquivo) void escolher(arquivo);
          }}
        />
      ) : null}
      <output className="text-corpo text-sistema-erro">{erro}</output>
      <output className="text-corpo">{ocupado ? 'Aguarde…' : status}</output>
      <div className="flex flex-wrap gap-sistema-2">
        {pendente ? (
          <Botao peso="principal" disabled={ocupado} aoAtivar={() => void enviar(pendente.foto)}>
            Tentar novamente
          </Botao>
        ) : selecionada ? (
          <Botao peso="principal" disabled={ocupado} aoAtivar={() => void enviar(selecionada)}>
            Salvar foto
          </Botao>
        ) : null}
        {retrato?.foto && !pendente ? (
          <Botao peso="secundario" disabled={ocupado} aoAtivar={() => void enviar(null)}>
            Remover foto
          </Botao>
        ) : null}
        {pendente || (!retrato && !ocupado) ? (
          <Botao peso="discreto" disabled={ocupado} aoAtivar={carregar}>
            Atualizar foto
          </Botao>
        ) : null}
      </div>
    </div>
  );
}

export function DialogoFotoPerfil({
  titulo,
  aoFechar,
  ...opcoes
}: OpcoesFoto & {
  titulo: string;
  aoFechar: () => void;
}) {
  const sessao = useContext(SessaoFotoPerfil);
  useEffect(() => {
    if (!sessao) aoFechar();
  }, [sessao, aoFechar]);

  return sessao ? (
    <Dialogo aberto titulo={titulo} aoFechar={aoFechar}>
      <EditorFotoPerfil {...opcoes} />
    </Dialogo>
  ) : null;
}

export function MinhaFoto({ servico }: { servico: ServicoFotoPerfil }) {
  const [aberta, abrir] = useState(false);
  return (
    <>
      <Botao
        peso="discreto"
        className="basis-full"
        aria-haspopup="dialog"
        aoAtivar={(evento) => {
          evento.currentTarget.focus();
          abrir(true);
        }}
      >
        Minha foto
      </Botao>
      {aberta ? (
        <DialogoFotoPerfil
          titulo="Minha foto"
          aviso="Foto opcional do seu perfil interno. Você pode trocá-la ou removê-la quando quiser."
          servico={servico}
          aoFechar={() => abrir(false)}
        />
      ) : null}
    </>
  );
}
