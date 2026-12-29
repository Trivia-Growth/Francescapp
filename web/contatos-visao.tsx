import { rotuloExibicao } from './rotulo-exibicao.js';
import { ContactRound } from 'lucide-react';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { rotuloTipoPessoa } from '../packages/contracts/src/rede-cuidado.js';
import { exigeNovoAcesso, semPermissao } from './api.js';
import {
  assinarBloqueioDosDialogos,
  dialogosDaSessaoBloqueados,
} from './bloqueio-dialogos-sessao.js';
import { Botao } from './componentes/ui/botao.js';
import { Dialogo } from './componentes/ui/dialogo.js';
import { EsperaComForma } from './componentes/ui/espera-com-forma.js';
import { hashFicha } from './ficha-paciente.js';
import type { FontesVisaoCaso } from './visao-caso.js';

type Linha = { id: string; nome: string; papel: string; contato: string | null };

export function ContatosVisao({
  pacienteId,
  rede,
  confirmar,
  perder,
}: {
  pacienteId: string;
  rede: NonNullable<FontesVisaoCaso['rede']>;
  confirmar: (sinal: AbortSignal) => Promise<unknown>;
  perder: (erro: unknown) => void;
}) {
  const [aberto, abrir] = useState(false);
  const [pessoas, mostrar] = useState<Linha[] | 'erro' | 'negada'>();
  const atual = useRef<AbortController | null>(null);
  const fechar = useCallback(() => {
    atual.current?.abort();
    mostrar(undefined);
    abrir(false);
  }, []);
  useLayoutEffect(() => {
    const remover = assinarBloqueioDosDialogos(() => {
      if (dialogosDaSessaoBloqueados()) fechar();
    });
    return () => {
      remover();
      atual.current?.abort();
    };
  }, [fechar]);
  async function consultar() {
    if (dialogosDaSessaoBloqueados()) return;
    atual.current?.abort();
    const controle = new AbortController();
    atual.current = controle;
    const sinal = controle.signal;
    mostrar(undefined);
    abrir(true);
    let consultandoRede = false;
    try {
      await confirmar(sinal);
      if (sinal.aborted) return;
      consultandoRede = true;
      const resposta = await rede.consultar(pacienteId, sinal);
      if (sinal.aborted) return;
      mostrar(
        (resposta?.conteudo ?? [])
          .map((p) => ({
            nome: rotuloExibicao(p.nome),
            id: p.id,
            papel: rotuloTipoPessoa(p),
            contato: p.contato,
          }))
          .sort((a, b) => Number(Boolean(b.contato)) - Number(Boolean(a.contato))),
      );
    } catch (erro) {
      if (sinal.aborted) return;
      if (consultandoRede && semPermissao(erro)) {
        try {
          await confirmar(sinal);
          if (!sinal.aborted) mostrar('negada');
          return;
        } catch (falha) {
          if (sinal.aborted) return;
          if (exigeNovoAcesso(falha)) {
            fechar();
            perder(falha);
          } else mostrar('erro');
          return;
        }
      }
      if (exigeNovoAcesso(erro)) {
        fechar();
        perder(erro);
        return;
      }
      mostrar('erro');
    }
  }
  return (
    <>
      <Botao peso="discreto" aoAtivar={() => void consultar()}>
        <ContactRound size={17} aria-hidden="true" />
        Contatos
      </Botao>
      <Dialogo
        aberto={aberto}
        aoFechar={fechar}
        titulo="Contatos do caso"
        descricao="Confira quem participa do cuidado e o canal registrado antes de compartilhar informações."
        acoes={[{ rotulo: 'Fechar', peso: 'discreto' }]}
      >
        {!pessoas ? (
          <EsperaComForma forma="linhas" rotulo="Consultando a rede de cuidado…" />
        ) : pessoas === 'negada' ? (
          <p role="alert">Sua conta não pode consultar os contatos da rede.</p>
        ) : pessoas === 'erro' ? (
          <div role="alert">
            Não foi possível consultar a rede.{' '}
            <Botao peso="secundario" aoAtivar={() => void consultar()}>
              Tentar novamente
            </Botao>
          </div>
        ) : pessoas.length ? (
          <ul className="m-0 grid min-w-0 list-none gap-sistema-2 p-0">
            {pessoas.map((p) => (
              <li
                key={p.id}
                className="grid min-w-0 gap-sistema-1 rounded-cartao border border-sistema-divisor/70 bg-sistema-fundo/60 p-sistema-3 wrap-anywhere"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-sistema-2">
                  <strong>{p.nome}</strong>
                  <span className="text-meta text-sistema-texto-secundario">{p.papel}</span>
                </div>
                <span className="select-text">{p.contato || 'Contato não informado'}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p>A rede de cuidado ainda não tem pessoas registradas.</p>
        )}
        {pessoas !== 'negada' ? (
          <a
            className="mt-sistema-3 inline-block underline"
            href={hashFicha(pacienteId, 'rede')}
            data-atalho-da-visao
            onClick={fechar}
          >
            Abrir rede de cuidado
          </a>
        ) : null}
      </Dialogo>
    </>
  );
}
