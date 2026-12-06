/* Rede de cuidado no Portal da família (item 27, ecomapa).
 *
 * O servidor já entrega só as pessoas que a equipe publicou, com nome, grupo e tipo de
 * serviço. Esta seção não recebe e não mostra natureza do vínculo, contato ou observação
 * (decisão do dono de 05/12/2026). Interruptor desligado (404) some com a seção. */
import { UsersRound } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ROTULOS_SERVICO, type RedeFamilia } from '../packages/contracts/src/rede-cuidado.js';
import { FalhaApi } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import type { PessoaEcomapa } from './ecomapa-rede.js';

const EcomapaRede = lazy(async () => ({
  default: (await import('./ecomapa-rede.js')).EcomapaRede,
}));

export type AcessoRedeFamilia = {
  consultar: (sinal: AbortSignal) => Promise<RedeFamilia>;
  centro: () => string | undefined;
  aoPerderAcesso: (erro: unknown) => void;
};

type Estado = { fase: 'lendo' | 'erro' | 'ausente' } | { fase: 'pronta'; dados: RedeFamilia };

const TIPO_GRUPO = {
  familia: 'Família',
  profissionais: 'Cuidador ou profissional',
  servicos: 'Serviço',
};

export function pessoasEcomapaFamilia(rede: RedeFamilia): PessoaEcomapa[] {
  return rede.pessoas.map((pessoa) => ({
    id: pessoa.id,
    nome: pessoa.nome,
    grupo: pessoa.grupo,
    tipo: pessoa.servico ? ROTULOS_SERVICO[pessoa.servico] : TIPO_GRUPO[pessoa.grupo],
  }));
}

export function SecaoRedeFamilia({ acesso }: { acesso: AcessoRedeFamilia }) {
  const [estado, definirEstado] = useState<Estado>({ fase: 'lendo' });
  const [reler, definirReler] = useState(0);
  const titulo = useRef<HTMLHeadingElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `reler` é o gatilho do novo pedido.
  useEffect(() => {
    const controle = new AbortController();
    definirEstado({ fase: 'lendo' });
    acesso.consultar(controle.signal).then(
      (dados) => {
        if (!controle.signal.aborted) definirEstado({ fase: 'pronta', dados });
      },
      (erro: unknown) => {
        if (controle.signal.aborted) return;
        // 404 (interruptor) e 403 (recusa só desta leitura) somem com a seção sem derrubar
        // o Portal; a perda do caso inteiro é decidida pelas leituras principais.
        if (erro instanceof FalhaApi && (erro.status === 404 || erro.status === 403))
          definirEstado({ fase: 'ausente' });
        else if (erro instanceof FalhaApi && (erro.status === 401 || erro.exigeReautenticacao)) {
          definirEstado({ fase: 'ausente' });
          acesso.aoPerderAcesso(erro);
        } else definirEstado({ fase: 'erro' });
      },
    );
    return () => controle.abort();
  }, [acesso, reler]);

  if (estado.fase === 'ausente') return null;
  return (
    <section
      className="portal-familia-cartao portal-familia-rede"
      aria-labelledby="portal-rede"
      aria-busy={estado.fase === 'lendo' || undefined}
    >
      <h2 id="portal-rede" ref={titulo} tabIndex={-1}>
        <UsersRound size={21} aria-hidden="true" /> Rede de cuidado
      </h2>
      {estado.fase === 'lendo' ? <Esqueleto ocupado className="portal-familia-esqueleto" /> : null}
      {estado.fase === 'erro' ? (
        <>
          <p role="alert">
            Não conseguimos abrir a rede de cuidado agora. Tente de novo em instantes.
          </p>
          <Botao
            peso="secundario"
            className="justify-self-start"
            aoAtivar={() => {
              definirReler((n) => n + 1);
              titulo.current?.focus();
            }}
          >
            Tentar rede novamente
          </Botao>
        </>
      ) : null}
      {estado.fase === 'pronta' && !estado.dados.pessoas.length ? (
        <p>Quando a equipe compartilhar quem faz parte da rede de cuidado, ela aparece aqui.</p>
      ) : null}
      {estado.fase === 'pronta' && estado.dados.pessoas.length ? (
        <>
          <p className="portal-familia-meta">
            Pessoas e serviços que a equipe compartilhou com você. Toque em um nome para ver o
            detalhe.
          </p>
          <Suspense fallback={<Esqueleto ocupado className="portal-familia-esqueleto" />}>
            <EcomapaRede
              centro={acesso.centro()?.trim() || 'Pessoa acompanhada'}
              pessoas={pessoasEcomapaFamilia(estado.dados)}
              mostrarNatureza={false}
            />
          </Suspense>
        </>
      ) : null}
    </section>
  );
}
