import { caminhosRevisaoPlano } from '../../../packages/contracts/src/revisao-plano.ts';
import {
  caminhoAcompanhamentoFamilia,
  caminhoPublicacoesFamilia,
} from '../../../packages/contracts/src/portal-familia.ts';
import { caminhosFichaEquipe } from '../../../packages/contracts/src/ficha-equipe.ts';
import { caminhosEtapasCaso } from '../../../packages/contracts/src/etapas-caso.ts';
export const dominiosExclusivosDaApi: readonly string[] = ['agenda', 'meus-casos'];
