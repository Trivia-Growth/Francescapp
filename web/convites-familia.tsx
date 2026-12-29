import { type FormEvent, useEffect, useRef, useState } from 'react';
import { exigeNovoAcesso } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { classesCampo } from './componentes/ui/campo.js';
import { DialogoLinkConvite, descreverValidadeLink } from './link-convite-familia.js';
import {
  type CanalConvite,
  criarPedidoConviteFamiliar,
  type criarServicoConviteFamiliaHttp,
  mensagemEnvioConvite,
  mensagemFalhaConvite,
  mensagemLinkConvite,
} from './servico-convite-familia-http.js';

type Servico = ReturnType<typeof criarServicoConviteFamiliaHttp>;
type Convites = Awaited<ReturnType<Servico['listar']>>;
type Link = { url: string; expira_em: string };

export function TelaConvitesFamilia({
  pacienteId,
  servico,
  acessoPerdido,
}: {
  pacienteId: string;
  servico: Servico;
  acessoPerdido: (erro: unknown) => boolean;
}) {
  const [itens, definirItens] = useState<Convites | null>(null);
  const [canal, definirCanal] = useState<CanalConvite>('caixa');
  const [ocupado, definirOcupado] = useState(false);
  const [aviso, definirAviso] = useState('');
  // O link só existe nesta variável enquanto o diálogo está aberto: aparece uma vez.
  const [link, definirLink] = useState<Link | null>(null);
  const trava = useRef(false);
  const ativa = useRef(false);
  const formulario = useRef<HTMLFormElement>(null);
  const porLink = canal === 'link';

  useEffect(() => {
    ativa.current = true;
    void servico
      .disponivel()
      .then(async (canais) => {
        // O servidor só oferece o link quando os interruptores estão ligados.
        const escolhido: CanalConvite = canais.includes('link') ? 'link' : 'caixa';
        const lista = await servico.listar(pacienteId);
        if (!ativa.current) return;
        definirCanal(escolhido);
        definirItens(lista);
      })
      .catch((erro: unknown) => {
        if (ativa.current && exigeNovoAcesso(erro)) acessoPerdido(erro);
      });
    return () => {
      ativa.current = false;
    };
  }, [pacienteId, servico, acessoPerdido]);

  async function executar(operacao: () => Promise<string>) {
    if (trava.current) return;
    trava.current = true;
    definirOcupado(true);
    definirAviso('Aguardando confirmação…');
    try {
      const mensagem = await operacao();
      if (!ativa.current) return;
      definirAviso(mensagem);
      try {
        const atualizados = await servico.listar(pacienteId);
        if (ativa.current) definirItens(atualizados);
      } catch (erro) {
        if (ativa.current && !acessoPerdido(erro))
          definirAviso(`${mensagem} Reabra Acesso da família para atualizar a lista.`);
      }
    } catch (erro) {
      if (ativa.current && !acessoPerdido(erro))
        definirAviso('Operação sem confirmação. Reabra Acesso da família e confira a situação.');
    } finally {
      trava.current = false;
      if (ativa.current) definirOcupado(false);
    }
  }

  function receber(resultado: { envio: Parameters<typeof mensagemLinkConvite>[0]; link?: Link }) {
    if (!porLink) return mensagemEnvioConvite(resultado.envio);
    if (resultado.link && ativa.current) definirLink(resultado.link);
    return mensagemLinkConvite(resultado.envio);
  }

  function autorizar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dados = new FormData(evento.currentTarget);
    if (dados.get('autorizar') !== 'on') return;
    const pedido = criarPedidoConviteFamiliar(String(dados.get('email')), pacienteId, canal);
    void executar(async () => {
      const resultado = await servico.autorizar(pedido).catch((erro: unknown) => {
        if (exigeNovoAcesso(erro)) throw erro;
        return mensagemFalhaConvite(erro, canal);
      });
      if (typeof resultado === 'string') return resultado;
      formulario.current?.reset();
      return receber(resultado);
    });
  }

  if (!itens) return null;
  return (
    <section className="grid gap-sistema-3" aria-labelledby="convites-familia-titulo">
      <h3 id="convites-familia-titulo">Convites da família</h3>
      {porLink && (
        <p className="m-0 max-w-texto text-meta text-sistema-texto-secundario">
          Esta lista também pode incluir pedidos aprovados da família. Antes de copiar o link,
          confirme o destinatário e se o acesso ainda é adequado. Envie o link diretamente à pessoa.
        </p>
      )}
      <form ref={formulario} onSubmit={autorizar} className="grid gap-sistema-2">
        <fieldset disabled={ocupado} className="grid gap-sistema-2">
          <label className="grid gap-sistema-1">
            {porLink ? 'E-mail da pessoa da família' : 'E-mail do responsável'}
            <input
              name="email"
              type="email"
              required
              maxLength={254}
              autoComplete="off"
              className={classesCampo()}
              {...(porLink
                ? {
                    placeholder: 'exemplo: maria.silva@email.com',
                    'aria-describedby': 'convites-familia-email-dica',
                  }
                : {})}
            />
          </label>
          {porLink && (
            <span
              id="convites-familia-email-dica"
              className="text-meta text-sistema-texto-secundario"
            >
              É com este e-mail e a senha que ela criar que a pessoa vai entrar depois.
            </span>
          )}
          <label>
            <input name="autorizar" type="checkbox" required /> Autorizar este responsável a
            acompanhar o caso
          </label>
          <div>
            <Botao tipo="submit" peso={porLink ? 'principal' : 'secundario'}>
              {porLink ? 'Autorizar e criar link de convite' : 'Autorizar e enviar convite'}
            </Botao>
          </div>
        </fieldset>
      </form>
      <output aria-live="polite">{aviso}</output>
      {itens.length > 0 && (
        <ul className="grid gap-sistema-3">
          {itens.map((item) => {
            const acesso = item.acesso_preautorizado_id;
            const encerrado = item.acesso_revogado_em !== null;
            const linkVigente = porLink && item.link_expira_em ? item.link_expira_em : null;
            return (
              <li
                key={item.convite_id}
                className="grid gap-sistema-1 border-t border-sistema-divisor py-sistema-2"
              >
                <p className="m-0 wrap-anywhere">{item.email}</p>
                <p className="m-0 text-meta text-sistema-texto-secundario">
                  {encerrado
                    ? 'Acesso encerrado'
                    : item.estado === 'ativado'
                      ? 'Convite aceito'
                      : item.envio_em_andamento
                        ? porLink
                          ? 'Link sem confirmação'
                          : 'Envio sem confirmação'
                        : linkVigente
                          ? `Link ativo, vale ${descreverValidadeLink(linkVigente)}`
                          : porLink
                            ? 'Sem link ativo'
                            : item.estado === 'enviado'
                              ? 'Convite enviado'
                              : 'Convite não enviado'}
                </p>
                {!encerrado && acesso && (
                  <>
                    {item.estado !== 'ativado' && (
                      <div className="flex flex-wrap gap-sistema-2">
                        <Botao
                          disabled={ocupado || (!porLink && !item.reenvio_disponivel)}
                          peso={porLink ? 'secundario' : 'discreto'}
                          marca={porLink ? 'gerar-link-convite' : undefined}
                          aoAtivar={() => {
                            const tentativa = crypto.randomUUID();
                            void executar(async () => {
                              // Uma geração interrompida não prende o convite: o link antigo
                              // sai antes de reservar a tentativa nova.
                              if (porLink && (linkVigente || !item.reenvio_disponivel))
                                await servico.revogarLink(item.convite_id);
                              return receber(
                                await servico.reenviar(item.convite_id, tentativa, canal),
                              );
                            });
                          }}
                        >
                          {porLink
                            ? linkVigente
                              ? 'Gerar novo link de convite'
                              : 'Copiar link de convite'
                            : 'Reenviar convite'}
                        </Botao>
                        {linkVigente && (
                          <Botao
                            disabled={ocupado}
                            peso="discreto"
                            marca="invalidar-link-convite"
                            aoAtivar={() =>
                              void executar(async () => {
                                await servico.revogarLink(item.convite_id);
                                return 'Link desativado. Ele não abre mais.';
                              })
                            }
                          >
                            Desativar link
                          </Botao>
                        )}
                      </div>
                    )}
                    {linkVigente && item.estado !== 'ativado' && (
                      <p className="m-0 text-meta text-sistema-texto-secundario">
                        O link só aparece quando é criado. Gerar um novo desativa o anterior.
                      </p>
                    )}
                    <form
                      onSubmit={(evento) => {
                        evento.preventDefault();
                        const dados = new FormData(evento.currentTarget);
                        const motivo = String(dados.get('motivo')).trim();
                        if (!motivo) return;
                        const chave = crypto.randomUUID();
                        void executar(async () => {
                          await servico.cancelar(
                            { convite_id: item.convite_id, acesso_id: acesso, motivo },
                            chave,
                          );
                          return item.estado === 'ativado'
                            ? 'Acesso encerrado.'
                            : 'Convite cancelado.';
                        });
                      }}
                      className="grid gap-sistema-1"
                    >
                      <label className="grid gap-sistema-1">
                        Motivo
                        <input
                          name="motivo"
                          required
                          maxLength={500}
                          disabled={ocupado}
                          className={classesCampo()}
                        />
                      </label>
                      <div>
                        <Botao tipo="submit" peso="discreto" disabled={ocupado}>
                          {item.estado === 'ativado'
                            ? 'Revogar acesso do convite'
                            : 'Cancelar convite'}
                        </Botao>
                      </div>
                    </form>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <DialogoLinkConvite link={link} aoFechar={() => definirLink(null)} />
    </section>
  );
}
