import { useEffect, useRef, useState } from 'react';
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
  const [fase, definirFase] = useState<
    'lendo' | 'pronto' | 'ausente' | 'falha' | 'salvando' | 'salvo'
  >('lendo');
  const [erro, definirErro] = useState('');
  const [tentativa, repetir] = useState(0);
  const controle = useRef<AbortController | null>(null);
  const nome = useRef<HTMLInputElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: tentativa solicita outra consulta.
  useEffect(() => {
    const pedido = new AbortController();
    controle.current = pedido;
    definirFase('lendo');
    const consulta = equipe
      ? servico.consultarCirculoEquipe(pacienteId, pedido.signal)
      : servico.consultarCirculo(pacienteId, pedido.signal);
    consulta.then(
      (dados) => {
        if (pedido.signal.aborted) return;
        definirItens(dados);
        definirFase('pronto');
      },
      (falha) => {
        if (pedido.signal.aborted) return;
        if (exigeNovoAcesso(falha) || (falha instanceof FalhaApi && falha.status === 404)) {
          definirItens([]);
          definirFase('ausente');
          if (exigeNovoAcesso(falha)) aoPerderAcesso(falha);
        } else definirFase('falha');
      },
    );
    return () => pedido.abort();
  }, [pacienteId, servico, equipe, aoPerderAcesso, tentativa]);

  function enviar(form: HTMLFormElement) {
    const sinal = controle.current?.signal;
    if (!sinal || sinal.aborted || fase === 'salvando') return;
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
        definirItens(dados);
        form.reset();
        definirFase('salvo');
      },
      (falha) => {
        if (sinal.aborted) return;
        if (exigeNovoAcesso(falha) || (falha instanceof FalhaApi && falha.status === 404)) {
          definirItens([]);
          definirFase('ausente');
          if (exigeNovoAcesso(falha)) aoPerderAcesso(falha);
        } else definirFase('falha');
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
              ? 'Registros da família. Eles não aparecem no mapa automaticamente.'
              : 'Só você e a equipe com acesso à rede podem ver o que você registrar aqui.'}
          </p>
          {!itens.length ? (
            <p>Nenhuma relação registrada ainda.</p>
          ) : (
            <ul>
              {itens.map((item) => (
                <li key={item.id} className="wrap-anywhere">
                  {item.nome} · {tipos[item.tipo]}
                  {equipe && item.autor_id ? (
                    <small className="block">Conta autora · {item.autor_id}</small>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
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
              <Botao tipo="submit" peso="principal" salvando={fase === 'salvando'}>
                Registrar relação
              </Botao>
              <output>{fase === 'salvo' ? 'Relação registrada.' : ''}</output>
            </Formulario>
          ) : null}
        </>
      )}
    </section>
  );
}
