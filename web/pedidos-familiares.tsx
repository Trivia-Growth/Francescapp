import { useCallback, useEffect, useRef, useState } from 'react';
import { type Decisao, pedidoSchema } from '../packages/contracts/src/pedido-familiar.js';
import { type ClienteFFCM, exigeNovoAcesso, FalhaApi } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { Formulario } from './telas/formulario.js';

const estados = {
  pendente: 'Em análise',
  aprovado: 'Pedido aprovado. O acesso depende do convite e do aceite.',
  recusado: 'Pedido recusado',
};

type Props = {
  pacienteId: string;
  equipe?: boolean;
  servico: Pick<ClienteFFCM, 'pedidosFamilia' | 'pedidosEquipe'>;
  aoPerderAcesso: (erro: unknown) => void;
};
type Lista = Awaited<ReturnType<Props['servico']['pedidosFamilia' | 'pedidosEquipe']>>;
export function PedidosFamiliares({ pacienteId, equipe = false, servico, aoPerderAcesso }: Props) {
  const [lista, mostrar] = useState<Lista>({ itens: [] });
  const [fase, mudar] = useState<'carregando' | 'pronto' | 'salvando' | 'erro' | 'ausente'>(
    'carregando',
  );
  const [email, editarEmail] = useState('');
  const [aviso, avisar] = useState('');
  const controle = useRef<AbortController | null>(null);
  const operar = useCallback(
    async (entrada?: string | Decisao) => {
      controle.current?.abort();
      const atual = new AbortController();
      controle.current = atual;
      mudar(entrada ? 'salvando' : 'carregando');
      avisar('');
      try {
        const dados = equipe
          ? await servico.pedidosEquipe(
              pacienteId,
              atual.signal,
              typeof entrada === 'object' ? entrada : undefined,
            )
          : await servico.pedidosFamilia(
              pacienteId,
              atual.signal,
              typeof entrada === 'string' ? entrada : undefined,
            );
        if (atual.signal.aborted) return;
        if (typeof entrada === 'string') editarEmail('');
        mostrar(dados);
        mudar('pronto');
        if (entrada)
          avisar(
            typeof entrada === 'string'
              ? 'Pedido recebido. Só você vê este recibo.'
              : entrada.acao === 'aprovar'
                ? 'Pedido aprovado. A Administradora pode reabrir Acesso da família para copiar o link.'
                : 'Pedido recusado. Nenhum aviso foi enviado.',
          );
      } catch (erro) {
        if (atual.signal.aborted) return;
        mostrar({ itens: [] });
        if (exigeNovoAcesso(erro) || (erro instanceof FalhaApi && erro.status === 404)) {
          editarEmail('');
          mudar('ausente');
          if (exigeNovoAcesso(erro)) aoPerderAcesso(erro);
        } else {
          mudar('erro');
          avisar(
            erro instanceof FalhaApi && erro.codigo === 'limite_excedido' && !equipe
              ? 'Limite de pedidos em análise atingido. Aguarde uma decisão da equipe.'
              : erro instanceof FalhaApi && erro.codigo === 'entrada_invalida' && !equipe
                ? 'Use um e-mail válido de outra pessoa.'
                : erro instanceof FalhaApi && erro.codigo === 'conflito_versao'
                  ? 'Confira se já existe um convite para esse endereço.'
                  : 'Não foi possível confirmar. Consulte a lista antes de tentar de novo.',
          );
        }
      }
    },
    [servico, pacienteId, equipe, aoPerderAcesso],
  );
  useEffect(() => {
    void operar();
    return () => controle.current?.abort();
  }, [operar]);
  if (fase === 'ausente') return null;
  const ocupado = fase === 'salvando';
  return (
    <section
      className={equipe ? 'grid gap-sistema-2' : 'portal-familia-cartao'}
      aria-labelledby="titulo-pedidos"
    >
      <h3 id="titulo-pedidos">
        {equipe ? 'Pedidos de acesso familiar' : 'Pedir acesso para outra pessoa'}
      </h3>
      {fase === 'carregando' ? (
        <output>Consultando pedidos…</output>
      ) : fase === 'erro' ? (
        <>
          <p role="alert">{aviso}</p>
          <Botao aoAtivar={() => void operar()}>Consultar novamente</Botao>
        </>
      ) : (
        <>
          <p>
            {equipe
              ? 'Confira o endereço antes de decidir. A Administradora envia o link e o acesso começa após o aceite.'
              : 'A equipe vai analisar o pedido. A pessoa só terá acesso depois de aceitar o convite individual.'}
          </p>
          {!equipe && (
            <Formulario
              className="grid gap-sistema-2"
              aoEnviar={(form) => {
                const dados = pedidoSchema.safeParse(Object.fromEntries(new FormData(form)));
                if (!dados.success) {
                  avisar('Confira o e-mail da pessoa.');
                  return;
                }
                void operar(dados.data.email);
              }}
            >
              <Campo
                id="email-pedido"
                name="email"
                rotulo="E-mail da pessoa"
                tipo="email"
                value={email}
                onChange={(evento) => editarEmail(evento.currentTarget.value)}
                autoComplete="off"
                required
                maxLength={254}
                disabled={ocupado}
              />
              <Botao tipo="submit" salvando={ocupado}>
                Enviar pedido
              </Botao>
            </Formulario>
          )}
          <output>{ocupado ? 'Salvando…' : aviso}</output>
          {!lista.itens.length ? (
            <p>{equipe ? 'Nenhum pedido pendente.' : 'Você ainda não fez pedidos.'}</p>
          ) : (
            <ul className="grid gap-sistema-2">
              {lista.itens.map((item) =>
                'email' in item ? (
                  <li className="wrap-anywhere" key={item.recibo_id}>
                    <p>{item.email}</p>
                    <div className="flex flex-wrap gap-sistema-2">
                      <Botao
                        disabled={ocupado}
                        aoAtivar={() => void operar({ acao: 'aprovar', recibo_id: item.recibo_id })}
                      >
                        Aprovar
                      </Botao>
                      <Botao
                        disabled={ocupado}
                        peso="discreto"
                        aoAtivar={() => void operar({ acao: 'recusar', recibo_id: item.recibo_id })}
                      >
                        Recusar
                      </Botao>
                    </div>
                  </li>
                ) : (
                  <li key={item.id}>
                    Pedido {item.id.slice(0, 8)} ·{' '}
                    {new Date(item.criado_em).toLocaleString('pt-BR')} · {estados[item.estado]}
                  </li>
                ),
              )}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
