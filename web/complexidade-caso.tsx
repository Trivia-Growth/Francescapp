import { Layers3 } from 'lucide-react';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import {
  type ComplexidadeCaso,
  nivelComplexidadeSchema,
  rotulosComplexidade,
} from '../packages/contracts/src/complexidade-caso.js';
import { type ClienteFFCM, FalhaApi } from './api.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { classesCampo, EnvelopeCampo } from './componentes/ui/campo.js';

export function PainelComplexidadeCaso({
  api,
  pacienteId,
  alteracaoPendente,
}: {
  api: ClienteFFCM;
  pacienteId: string;
  alteracaoPendente: (pendente: boolean) => void;
}) {
  const id = useId();
  const [tentativa, tentar] = useState(0);
  const [dados, definirDados] = useState<ComplexidadeCaso | null>(null);
  const [nivel, definirNivel] = useState('');
  const [justificativa, definirJustificativa] = useState('');
  const [erro, definirErro] = useState('');
  const [salvando, definirSalvando] = useState(false);
  const [salva, definirSalva] = useState(false);
  // Defesa: se a rota ficar sem regra na Netlify (404), o painel se omite em vez de mostrar
  // erro. Aconteceu em 05/12/2026, no limite de variáveis de assinatura da produção.
  const [semRota, definirSemRota] = useState(false);
  const gravacao = useRef<AbortController | null>(null);
  const mudou =
    dados !== null &&
    (nivel !== (dados.nivel ?? '') || justificativa !== (dados.justificativa ?? ''));

  // biome-ignore lint/correctness/useExhaustiveDependencies: A contagem aciona uma nova consulta.
  useEffect(() => {
    const controle = new AbortController();
    void api.consultarComplexidadeCaso(pacienteId, controle.signal).then(
      (atual) => {
        if (controle.signal.aborted) return;
        definirDados(atual);
        definirNivel(atual.nivel ?? '');
        definirJustificativa(atual.justificativa ?? '');
      },
      (falha: unknown) => {
        if (controle.signal.aborted) return;
        if (falha instanceof FalhaApi && falha.status === 404) {
          definirSemRota(true);
          return;
        }
        definirErro(
          falha instanceof FalhaApi && falha.status === 403
            ? 'Você não tem acesso à complexidade deste caso.'
            : 'Não foi possível consultar a complexidade.',
        );
      },
    );
    return () => {
      controle.abort();
      gravacao.current?.abort();
    };
  }, [api, pacienteId, tentativa]);

  useEffect(() => {
    alteracaoPendente(mudou || salvando);
    return () => alteracaoPendente(false);
  }, [alteracaoPendente, mudou, salvando]);

  function recarregar() {
    definirErro('');
    definirDados(null);
    definirSalva(false);
    tentar((valor) => valor + 1);
  }

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (gravacao.current || !dados?.editavel || !mudou) return;
    const escolhido = nivelComplexidadeSchema.safeParse(nivel);
    if (!escolhido.success || !justificativa.trim()) {
      definirErro('Informe o nível e a justificativa para salvar.');
      return;
    }
    const controle = new AbortController();
    gravacao.current = controle;
    definirErro('');
    definirSalva(false);
    definirSalvando(true);
    try {
      const atual = await api.classificarComplexidadeCaso(
        pacienteId,
        { versao: dados.versao, nivel: escolhido.data, justificativa },
        controle.signal,
      );
      if (controle.signal.aborted) return;
      definirDados(atual);
      definirNivel(atual.nivel ?? '');
      definirJustificativa(atual.justificativa ?? '');
      definirSalva(true);
    } catch (falha) {
      if (controle.signal.aborted) return;
      if (falha instanceof FalhaApi && falha.status === 403) {
        definirDados(null);
        definirNivel('');
        definirJustificativa('');
        definirErro('Você não pode mais classificar este caso.');
      } else if (falha instanceof FalhaApi && falha.codigo === 'conflito_versao') {
        definirErro('A classificação mudou. Atualize antes de tentar novamente.');
      } else {
        definirErro(
          'Não foi possível confirmar a classificação. Consulte a versão atual antes de tentar novamente.',
        );
      }
    } finally {
      gravacao.current = null;
      if (!controle.signal.aborted) definirSalvando(false);
    }
  }

  if (semRota) return null;

  return (
    <section
      className="francescato-painel grid gap-sistema-3 [--francescato-recuo:var(--espaco-4)] lateral:[--francescato-recuo:var(--espaco-5)]"
      aria-labelledby={id}
    >
      <header className="francescato-painel-cabecalho">
        <h3 id={id}>
          <Layers3 size={18} aria-hidden="true" /> Complexidade operacional
        </h3>
      </header>
      <p className="m-0 text-sistema-texto-secundario">
        Nível de coordenação usado para distribuir a carga de trabalho.
      </p>
      {dados ? (
        <>
          <p className="m-0 text-meta text-sistema-texto-secundario">
            {dados.nivel ? `Nível atual: ${rotulosComplexidade[dados.nivel]}` : 'Sem classificação'}
          </p>
          {dados.editavel ? (
            <form
              className="grid gap-sistema-2 max-w-texto"
              onSubmit={(evento) => void salvar(evento)}
            >
              <fieldset disabled={salvando}>
                <EnvelopeCampo id={`${id}-nivel`} rotulo="Complexidade">
                  <select
                    id={`${id}-nivel`}
                    className={classesCampo(false, 'rounded-sistema-controle')}
                    value={nivel}
                    onChange={(evento) => {
                      definirNivel(evento.target.value);
                      definirSalva(false);
                    }}
                    required
                  >
                    <option value="" disabled>
                      Selecione o nível
                    </option>
                    {Object.entries(rotulosComplexidade).map(([valor, rotulo]) => (
                      <option key={valor} value={valor}>
                        {rotulo}
                      </option>
                    ))}
                  </select>
                </EnvelopeCampo>
                <AreaTexto
                  id={`${id}-justificativa`}
                  rotulo="Justificativa"
                  maxLength={800}
                  value={justificativa}
                  onChange={(evento) => {
                    definirJustificativa(evento.target.value);
                    definirSalva(false);
                  }}
                  required
                />
              </fieldset>
              <div>
                <Botao peso="principal" tipo="submit" disabled={!mudou || salvando}>
                  {salvando ? 'Salvando…' : 'Salvar classificação'}
                </Botao>
              </div>
            </form>
          ) : dados.justificativa ? (
            <p className="m-0 whitespace-pre-wrap">{dados.justificativa}</p>
          ) : null}
        </>
      ) : !erro ? (
        <output>Consultando complexidade…</output>
      ) : null}
      {salva ? <output>Classificação salva.</output> : null}
      {erro ? (
        <div className="grid justify-items-start gap-sistema-2">
          <p role="alert" className="m-0">
            {erro}
          </p>
          <Botao aoAtivar={recarregar} disabled={salvando}>
            Consultar classificação atual
          </Botao>
        </div>
      ) : null}
    </section>
  );
}
