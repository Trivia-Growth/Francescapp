import { useCallback, useEffect, useRef, useState } from 'react';
import { type Relacao, relacaoSchema } from '../packages/contracts/src/circulo-familiar.js';
import { type ClienteFFCM, exigeNovoAcesso, FalhaApi } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { SelecaoSimples } from './componentes/ui/selecao-simples.js';
import { Formulario } from './telas/formulario.js';

const tipos = { escola: 'Escola', familiar: 'Familiar', amigo: 'Amigo' };
type Item = Relacao & { id: string; autor_id?: string };
type Props = {
  pacienteId: string;
  servico: Pick<ClienteFFCM, 'consultarCirculo' | 'consultarCirculoEquipe' | 'registrarRelacao'>;
  equipe?: boolean;
  aoPerderAcesso: (erro: unknown) => void;
};
export function CirculoFamiliar({ pacienteId, servico, equipe = false, aoPerderAcesso }: Props) {
  const [itens, definirItens] = useState<Item[]>([]);
  const [cursor, definirCursor] = useState<string | null>(null);
  const [fase, definirFase] = useState<
    'lendo' | 'mais' | 'pronto' | 'ausente' | 'falha' | 'salvando' | 'salvo'
  >('lendo');
  const [erro, definirErro] = useState('');
  const [tentativa, repetir] = useState(0);
  const controle = useRef<AbortController | null>(null);
  const nome = useRef<HTMLInputElement>(null);

  const falhou = useCallback(
    (falha: unknown) => {
      if (exigeNovoAcesso(falha) || (falha instanceof FalhaApi && falha.status === 404)) {
        definirItens([]);
        definirCursor(null);
        definirFase('ausente');
        if (exigeNovoAcesso(falha)) aoPerderAcesso(falha);
      } else definirFase('falha');
    },
    [aoPerderAcesso],
  );
  const consultar = useCallback(
    async (sinal: AbortSignal, depois?: string) => {
      definirFase(depois ? 'mais' : 'lendo');
      try {
        const dados = await (equipe
          ? servico.consultarCirculoEquipe(pacienteId, sinal, depois)
          : servico.consultarCirculo(pacienteId, sinal, depois));
        if (sinal.aborted) return;
        definirItens((anteriores) => (depois ? [...anteriores, ...dados.itens] : dados.itens));
        definirCursor(dados.proximo_cursor);
        definirFase('pronto');
      } catch (falha) {
        if (!sinal.aborted) falhou(falha);
      }
    },
    [equipe, servico, pacienteId, falhou],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: tentativa solicita outra consulta.
  useEffect(() => {
    const pedido = new AbortController();
    controle.current = pedido;
    void consultar(pedido.signal);
    return () => pedido.abort();
  }, [consultar, tentativa]);

  function enviar(form: HTMLFormElement) {
    const sinal = controle.current?.signal;
    if (!sinal || sinal.aborted || fase === 'salvando' || fase === 'mais') return;
    const entrada = relacaoSchema.safeParse(Object.fromEntries(new FormData(form)));
    if (!entrada.success) {
      definirErro('Informe um nome de até 200 caracteres.');
      nome.current?.focus();
      return;
    }
    definirErro('');
    definirFase('salvando');
    servico.registrarRelacao(pacienteId, entrada.data, sinal).then(
      (dados) => {
        if (sinal.aborted) return;
        definirItens(dados.itens);
        definirCursor(dados.proximo_cursor);
        form.reset();
        definirFase('salvo');
      },
      (falha) => {
        if (sinal.aborted) return;
        falhou(falha);
      },
    );
  }
  if (fase === 'ausente') return null;
  return (
    <section
      className={equipe ? 'grid gap-sistema-2' : 'portal-familia-cartao'}
      aria-labelledby="titulo-circulo"
    >
      <h3 id="titulo-circulo">Círculo de relações</h3>
      {fase === 'lendo' ? (
        <output>Consultando relações…</output>
      ) : fase === 'falha' ? (
        <>
          <p role="alert">
            Não foi possível confirmar os registros. Confira a lista antes de enviar novamente.
          </p>
          <Botao aoAtivar={() => repetir((n) => n + 1)}>Consultar novamente</Botao>
        </>
      ) : (
        <>
          <p>
            {equipe
              ? 'Quem participa do dia a dia? Confira as indicações da família antes de incluí-las no mapa da rede.'
              : 'Quem faz parte da rotina? Indique uma escola, um familiar ou um amigo. Só você e a equipe autorizada veem suas indicações.'}
          </p>
          {!itens.length ? (
            <p>Nenhuma relação registrada ainda.</p>
          ) : (
            <ul>
              {itens.map((item) => (
                <li key={item.id} className="wrap-anywhere">
                  {item.nome} · {tipos[item.tipo]}
                  {equipe && item.autor_id ? (
                    <details className="text-meta text-sistema-texto-secundario">
                      <summary className="cursor-pointer">Identificar conta autora</summary>
                      <span>Identificador da conta · {item.autor_id}</span>
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {cursor ? (
            <Botao
              disabled={fase === 'mais' || fase === 'salvando'}
              aoAtivar={() => {
                const sinal = controle.current?.signal;
                if (sinal && !sinal.aborted) void consultar(sinal, cursor);
              }}
            >
              {fase === 'mais' ? 'Carregando relações…' : 'Ver relações anteriores'}
            </Botao>
          ) : null}
          {!equipe ? (
            <Formulario className="grid gap-sistema-3" aoEnviar={enviar}>
              <Campo
                ref={nome}
                id="circulo-nome"
                name="nome"
                rotulo="Nome"
                placeholder="Ex. Escola Ipê"
                autoComplete="off"
                required
                maxLength={200}
                disabled={fase === 'salvando'}
                erro={erro}
              />
              <SelecaoSimples
                id="circulo-tipo"
                name="tipo"
                rotulo="Tipo de relação"
                required
                defaultValue=""
                disabled={fase === 'salvando'}
              >
                <option value="" disabled>
                  Escolha uma opção
                </option>
                {Object.entries(tipos).map(([valor, rotulo]) => (
                  <option key={valor} value={valor}>
                    {rotulo}
                  </option>
                ))}
              </SelecaoSimples>
              <Botao
                tipo="submit"
                disabled={fase === 'mais'}
                peso="principal"
                salvando={fase === 'salvando'}
              >
                Registrar relação
              </Botao>
              <p className="m-0 text-meta">
                Registrar uma relação não envia convite nem dá acesso ao caso.
              </p>
              <output>{fase === 'salvo' ? 'Relação registrada.' : ''}</output>
            </Formulario>
          ) : null}
        </>
      )}
    </section>
  );
}
