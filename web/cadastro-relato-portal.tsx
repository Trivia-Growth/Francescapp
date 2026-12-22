import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import type { PacienteBasico } from '../packages/contracts/src/cadastro.js';
import {
  type AndamentoCadastroRelatoPortal,
  type ComandoCadastroRelatoPortal,
  andamentoCadastroRelatoPortalSchema,
  limiteTextoCadastroPortal,
  textoRelatoPortalSchema,
} from '../packages/contracts/src/cadastro-relato-portal.js';
import { FalhaApi } from './api.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { mensagemFalhaFamilia } from './tom-familia.js';

type Props = {
  // Usar a assinatura de sessão da composição do Portal, sem transportar credenciais.
  escopoSessao: string;
  dados: Pick<PacienteBasico, 'id' | 'nome' | 'nome_preferencia'>;
  consultar: (pacienteId: string, sinal: AbortSignal) => Promise<AndamentoCadastroRelatoPortal>;
  executar: (
    pacienteId: string,
    comando: ComandoCadastroRelatoPortal,
    sinal: AbortSignal,
  ) => Promise<AndamentoCadastroRelatoPortal>;
  acessoPerdido: (erro: unknown) => boolean;
};

const recebimento = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function CadastroRelatoPortal({ escopoSessao, ...props }: Props) {
  return <EtapasCadastro key={JSON.stringify([escopoSessao, props.dados.id])} {...props} />;
}

type Gravacao = Extract<ComandoCadastroRelatoPortal, { acao: 'salvar' }>;

function EtapasCadastro({
  dados: { id: pacienteId, nome, nome_preferencia: nomePreferencia },
  consultar,
  executar,
  acessoPerdido,
}: Omit<Props, 'escopoSessao'>) {
  const tituloId = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const ciclo = useRef<AbortController>(null);
  const emCurso = useRef(false);
  const pendente = useRef<Gravacao>(null);
  const [andamento, definirAndamento] = useState<AndamentoCadastroRelatoPortal | null>(null);
  const [texto, definirTexto] = useState('');
  const [erro, definirErro] = useState('');
  const [aviso, definirAviso] = useState('');
  const [conflito, definirConflito] = useState(false);
  const [ocupado, definirOcupado] = useState(true);
  const [tentativa, definirTentativa] = useState(0);
  const etapa = andamento?.estado;
  const etapaAnterior = useRef(etapa);

  useEffect(() => {
    if (etapaAnterior.current && etapaAnterior.current !== etapa) titulo.current?.focus();
    etapaAnterior.current = etapa;
  }, [etapa]);

  const carregar = useEffectEvent(async (sinal: AbortSignal) => {
    try {
      const retorno = await consultar(pacienteId, sinal);
      if (sinal.aborted) return;
      const lido = validarAndamento(retorno, pacienteId);
      definirAndamento(lido);
      definirTexto(lido.estado === 'rascunho' ? lido.texto : '');
    } catch (falha: unknown) {
      if (!sinal.aborted && !acessoPerdido(falha)) definirErro(mensagemFalhaFamilia(falha));
    } finally {
      if (!sinal.aborted) definirOcupado(false);
    }
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: tentativa é o gatilho de recarga.
  useEffect(() => {
    const pedido = new AbortController();
    ciclo.current = pedido;
    void carregar(pedido.signal);
    return () => pedido.abort();
  }, [tentativa]);

  function tratarFalha(falha: unknown) {
    if (
      acessoPerdido(falha) ||
      (falha instanceof FalhaApi && ['sem_permissao', 'nao_autenticado'].includes(falha.codigo))
    ) {
      pendente.current = null;
      definirAndamento(null);
      definirTexto('');
      definirConflito(false);
    } else if (falha instanceof FalhaApi && falha.codigo === 'conflito_versao') {
      definirConflito(true);
      definirErro('O rascunho mudou. Consulte a revisão atual antes de continuar.');
    } else {
      definirErro(mensagemFalhaFamilia(falha));
    }
  }

  async function atualizarRevisao() {
    const sinal = ciclo.current?.signal;
    if (!sinal || sinal.aborted || emCurso.current) return;
    emCurso.current = true;
    definirOcupado(true);
    definirErro('');
    try {
      const lido = validarAndamento(await consultar(pacienteId, sinal), pacienteId);
      if (sinal.aborted) return;
      const anterior = andamento?.estado === 'rascunho' ? andamento.revisao.id : null;
      const atual =
        lido.estado === 'rascunho'
          ? lido.revisao.id
          : lido.estado === 'enviado'
            ? lido.recibo.id
            : null;
      if (!anterior || anterior !== atual) {
        definirTexto(lido.estado === 'rascunho' ? lido.texto : '');
      } else if (lido.estado === 'rascunho' && andamento?.estado === 'rascunho') {
        if (texto === andamento.texto) definirTexto(lido.texto);
        else definirAviso('Mantivemos seu texto aqui. Confira antes de salvar ou enviar.');
      } else if (
        lido.estado === 'enviado' &&
        andamento?.estado === 'rascunho' &&
        texto === andamento.texto
      ) {
        definirTexto('');
      }
      pendente.current = null;
      definirAndamento(lido);
      definirConflito(false);
    } catch (falha) {
      if (!sinal.aborted) tratarFalha(falha);
    } finally {
      emCurso.current = false;
      if (!sinal.aborted) definirOcupado(false);
    }
  }

  async function agir(acao: 'salvar' | 'enviar') {
    const sinal = ciclo.current?.signal;
    if (
      !andamento ||
      andamento.estado === 'enviado' ||
      conflito ||
      !sinal ||
      sinal.aborted ||
      emCurso.current
    )
      return;

    emCurso.current = true;
    definirOcupado(true);
    definirErro('');
    definirAviso('');
    try {
      let rascunho = andamento;
      if (rascunho.estado === 'inicial' || rascunho.texto !== texto) {
        const revisao = rascunho.estado === 'rascunho' ? rascunho.revisao : null;
        const anterior = pendente.current;
        const comando =
          anterior?.texto === texto &&
          anterior.revisao?.id === revisao?.id &&
          anterior.revisao?.versao === revisao?.versao
            ? anterior
            : { acao: 'salvar' as const, comando_id: crypto.randomUUID(), revisao, texto };
        pendente.current = comando;
        const salvo = validarAndamento(await executar(pacienteId, comando, sinal), pacienteId);
        if (sinal.aborted) return;
        if (salvo.estado !== 'rascunho') throw new Error('Rascunho esperado.');
        pendente.current = null;
        rascunho = salvo;
        definirAndamento(salvo);
      }
      if (acao === 'enviar') {
        const enviado = validarAndamento(
          await executar(pacienteId, { acao: 'enviar', revisao: rascunho.revisao }, sinal),
          pacienteId,
        );
        if (sinal.aborted) return;
        if (enviado.estado !== 'enviado') throw new Error('Comprovante esperado.');
        definirAndamento(enviado);
        definirTexto('');
      } else if (andamento.estado === 'rascunho') {
        definirAviso('Rascunho salvo.');
      }
    } catch (falha: unknown) {
      if (sinal.aborted) return;
      tratarFalha(falha);
    } finally {
      emCurso.current = false;
      if (!sinal.aborted) definirOcupado(false);
    }
  }

  return (
    <section aria-labelledby={tituloId} className="grid min-w-0 max-w-texto gap-sistema-4">
      <h2 ref={titulo} tabIndex={-1} id={tituloId} className="m-0 text-secao">
        {etapa === 'inicial'
          ? 'Confira os dados'
          : etapa === 'rascunho'
            ? 'Escreva seu relato'
            : etapa === 'enviado'
              ? 'Relato recebido'
              : 'Cadastro e relato'}
      </h2>

      {!etapa && ocupado && <output>Abrindo seu cadastro…</output>}
      {erro && <p role="alert">{erro}</p>}
      {aviso && <output>{aviso}</output>}
      {conflito && (
        <Botao aria-disabled={ocupado} aoAtivar={() => void atualizarRevisao()}>
          Consultar revisão atual
        </Botao>
      )}
      {!etapa && erro && (
        <Botao
          aoAtivar={() => {
            definirErro('');
            definirOcupado(true);
            definirTentativa((valor) => valor + 1);
          }}
        >
          Tentar novamente
        </Botao>
      )}

      {etapa === 'inicial' && (
        <>
          <dl className="m-0 grid gap-sistema-2 wrap-anywhere">
            <div>
              <dt>Nome</dt>
              <dd className="m-0">{nome}</dd>
            </div>
            <div>
              <dt>Nome de preferência</dt>
              <dd className="m-0">{nomePreferencia ?? 'Não informado'}</dd>
            </div>
          </dl>
          <Botao
            peso="principal"
            salvando={ocupado}
            aria-disabled={conflito}
            aoAtivar={() => void agir('salvar')}
          >
            Conferi os dados e quero continuar
          </Botao>
        </>
      )}

      {etapa === 'rascunho' && (
        <>
          <AreaTexto
            id={`${tituloId}-texto`}
            rotulo="Seu relato"
            dica="Conte o que você gostaria que a coordenação soubesse neste momento."
            placeholder="Por exemplo, o que tem ajudado no dia a dia e o que ainda precisa de atenção."
            value={texto}
            autoComplete="off"
            readOnly={ocupado}
            maxLength={limiteTextoCadastroPortal}
            onChange={(evento) => {
              definirAviso('');
              definirTexto(evento.currentTarget.value);
            }}
          />
          <Botao
            peso="principal"
            salvando={ocupado}
            aria-disabled={conflito || !textoRelatoPortalSchema.safeParse(texto).success}
            aoAtivar={() => void agir('enviar')}
          >
            Enviar à coordenação
          </Botao>
          <Botao aria-disabled={ocupado || conflito} aoAtivar={() => void agir('salvar')}>
            Salvar rascunho
          </Botao>
        </>
      )}

      {etapa === 'enviado' && (
        <>
          <output>Seu relato foi enviado à coordenação para revisão.</output>
          {andamento?.estado === 'enviado' && (
            <p className="m-0 text-meta text-sistema-texto-secundario">
              Recebido em{' '}
              <time dateTime={andamento.recibo.recebido_em}>
                {recebimento.format(new Date(andamento.recibo.recebido_em)).replace(', ', ' às ')}
              </time>
              .
            </p>
          )}
          {texto && (
            <AreaTexto
              id={`${tituloId}-local`}
              rotulo="Seu texto desta sessão"
              value={texto}
              autoComplete="off"
              readOnly
            />
          )}
        </>
      )}
    </section>
  );
}

function validarAndamento(retorno: AndamentoCadastroRelatoPortal, pacienteId: string) {
  const valido = andamentoCadastroRelatoPortalSchema.safeParse(retorno);
  if (!valido.success || valido.data.paciente_id !== pacienteId) {
    throw new Error('Resposta do cadastro indisponível.');
  }
  return valido.data;
}
