import { ArrowUpRight, ChevronRight } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { hashFicha } from './ficha-paciente.js';

export type NavegacaoPessoas = {
  ler: () => readonly string[] | undefined;
  assinar: (ouvinte: () => void) => () => void;
  administracao: boolean;
  coordenadorId?: string;
};

export function PessoasCaso({
  pacienteId,
  navegacao,
}: { pacienteId: string; navegacao: NavegacaoPessoas }) {
  const secoes = useSyncExternalStore(navegacao.assinar, navegacao.ler);
  if (!secoes?.includes('equipe')) return null;
  const destinos = [
    {
      secao: 'acesso-familia',
      titulo: 'Acesso da família',
      detalhe: 'Vincule um familiar ao Portal e confira quem já pode entrar.',
    },
    {
      secao: 'rede',
      titulo: 'Rede de cuidado',
      detalhe:
        'Identifique o responsável financeiro e os contatos. Estar na rede não dá acesso à ficha.',
    },
    {
      secao: 'cadastro',
      titulo: 'Coordenação do caso',
      detalhe: 'Confira quem é o case manager responsável no cadastro.',
    },
    {
      secao: 'crise',
      titulo: 'Plano de crise',
      detalhe: 'Consulte o plano e a situação da aprovação.',
    },
  ];
  const permitidos = destinos.filter(({ secao }) => secoes.includes(secao));
  if (!permitidos.length && !navegacao.administracao) return null;
  return (
    <nav className="pessoas-caso" aria-label="Pessoas e acessos do caso">
      {permitidos.map(({ secao, titulo, detalhe }) => (
        <a key={secao} href={hashFicha(pacienteId, secao)}>
          <strong>
            {titulo} <ChevronRight size={16} aria-hidden="true" />
          </strong>
          <span>{detalhe}</span>
        </a>
      ))}
      {navegacao.administracao ? (
        <>
          <a href="#administracao/convidar-equipe">
            <strong>
              Convidar profissional <ArrowUpRight size={16} aria-hidden="true" />
            </strong>
            <span>Convide para a equipe. Depois, conceda acesso ao caso nesta ficha.</span>
          </a>
          <a href="#administracao/plano-de-crise">
            <strong>
              Quem aprova plano de crise <ArrowUpRight size={16} aria-hidden="true" />
            </strong>
            <span>Confira quem está habilitado a aprovar nos casos que coordena.</span>
          </a>
        </>
      ) : null}
    </nav>
  );
}
