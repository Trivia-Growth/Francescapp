import type { z } from 'zod';
import type { CampoCifrado, nomeEquipeCifradoSchema } from '../../../packages/contracts/src/rpc.ts';

type NomeCifrado = z.infer<typeof nomeEquipeCifradoSchema>;
export type AadNomeEquipe = {
  tabela: 'identidade.concessao_equipe' | 'identidade.acesso_gerenciado';
  registro_id: string;
  campo: 'nome';
  formato: 1;
};

/** Pedido do nome numa lista da Administração pela consulta HTTP (M1b). Só duas formas valem:
 * nenhuma consulta (`false`, resposta de antes) ou exatamente `?com_nome=1` (`true`). Qualquer
 * outra coisa é entrada inválida (`undefined`). Não autoriza nada: quem pode ver a lista continua
 * decidido pelo banco, só Administrador. */
export function pedidoDeNome(busca: string): boolean | undefined {
  if (busca === '') return false;
  return busca === '?com_nome=1' ? true : undefined;
}

/** Nome da pessoa da equipe nas listas da Administração (M1b). O banco só manda o nome quando a
 * Edge pede (`com_nome`), e cada envelope abre apenas com o AAD da própria linha: o da concessão,
 * ou o da conta de Acessos que lhe deu origem. Pedido feito e chave ausente é banco fora do
 * contrato: falha fechada, como o e-mail. Sem nome cadastrado, `null`; nunca se deriva do e-mail. */
export async function abrirNomeEquipe(
  nome: NomeCifrado | undefined,
  concessaoId: string,
  decifrar: (valor: CampoCifrado, aad: AadNomeEquipe) => Promise<string>,
): Promise<string | null> {
  if (nome === undefined) throw new Error('Nome pedido e ausente na resposta.');
  if (nome === null) return null;
  if (nome.origem === 'concessao')
    return decifrar(nome.cifra, {
      tabela: 'identidade.concessao_equipe',
      registro_id: concessaoId.toLowerCase(),
      campo: 'nome',
      formato: 1,
    });
  return decifrar(nome.cifra, {
    tabela: 'identidade.acesso_gerenciado',
    registro_id: nome.operacao_id.toLowerCase(),
    campo: 'nome',
    formato: 1,
  });
}
