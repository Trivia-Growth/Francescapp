import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  type RotaEncaminhada,
  regrasNetlify,
  tabelaEncaminhamentoApi,
} from '../../netlify/functions/_shared/encaminhamento-api.ts';

/** A primeira regra que casa o padrão (como caminho de exemplo), na ordem do bloco gerado. */
function regraQueAtende(regras: ReturnType<typeof regrasNetlify>, padrao: string) {
  const caminho = padrao.split('/');
  return regras.find(({ de }) => {
    const esperado = de.split('/');
    const curinga = esperado.at(-1) === '*';
    if (curinga ? caminho.length < esperado.length : caminho.length !== esperado.length)
      return false;
    return esperado
      .slice(0, curinga ? -1 : undefined)
      .every((parte, i) => parte === caminho[i] || (parte.startsWith(':') && caminho[i]));
  });
}

const funcoesClinicas = [
  'anamnese',
  'contexto-cuidado',
  'diario',
  'documentos',
  'linha-tempo',
  'pendencias',
  'rede-cuidado',
  'saude',
];

it('cada caminho clínico pode voltar para a Netlify sem mudar o destino das outras rotas', () => {
  const clinicas = tabelaEncaminhamentoApi.filter(({ funcao }) => funcoesClinicas.includes(funcao));
  expect(clinicas).toHaveLength(17);

  const corte = tabelaEncaminhamentoApi.map((rota) =>
    clinicas.includes(rota) ? { ...rota, destino: 'edge' as const } : rota,
  );
  const regrasDoCorte = regrasNetlify(corte);
  for (const clinica of clinicas) {
    const arquivo = new URL(`../../netlify/functions/${clinica.funcao}.ts`, import.meta.url);
    const configAnterior = /export const config\s*=\s*\{[\s\S]*?\};/.exec(
      readFileSync(arquivo, 'utf8'),
    )?.[0];
    // A regra da CDN só recebe o caminho depois que ele sai do config.path.
    expect(configAnterior?.includes(`'${clinica.padrao}'`) ?? false).toBe(
      clinica.destino === 'netlify',
    );
    expect(regraQueAtende(regrasDoCorte, clinica.padrao)?.funcao).toBe(clinica.funcao);

    // Revertida, nenhuma regra (explícita ou curinga) alcança o caminho; as outras continuam
    // indo à mesma Edge Function de antes.
    const revertido = corte.map((rota) =>
      rota.padrao === clinica.padrao ? { ...rota, destino: 'netlify' as const } : rota,
    );
    const regrasRevertidas = regrasNetlify(revertido);
    expect(regraQueAtende(regrasRevertidas, clinica.padrao), clinica.padrao).toBeUndefined();
    for (const outra of revertido.filter((rota) => rota.destino !== 'netlify'))
      expect(regraQueAtende(regrasRevertidas, outra.padrao)?.funcao, outra.padrao).toBe(
        regraQueAtende(regrasDoCorte, outra.padrao)?.funcao,
      );
  }
});
