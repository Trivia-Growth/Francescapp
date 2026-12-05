import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  gerarBlocoNetlifyToml,
  regraNetlify,
  rotasSemRegraNetlify,
  tabelaEncaminhamentoApi,
} from '../../netlify/functions/_shared/encaminhamento-api.ts';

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

it('cada caminho clínico pode voltar para a Netlify mantendo as outras 16 regras', () => {
  const clinicas = tabelaEncaminhamentoApi.filter(({ funcao }) => funcoesClinicas.includes(funcao));
  expect(clinicas).toHaveLength(17);

  const corte = tabelaEncaminhamentoApi.map((rota) =>
    clinicas.includes(rota) ? { ...rota, destino: 'edge' as const } : rota,
  );
  const gerado = gerarBlocoNetlifyToml(corte);
  for (const clinica of clinicas) {
    const arquivo = new URL(`../../netlify/functions/${clinica.funcao}.ts`, import.meta.url);
    const configAnterior = /export const config\s*=\s*\{[\s\S]*?\};/.exec(
      readFileSync(arquivo, 'utf8'),
    )?.[0];
    // A regra da CDN só recebe o caminho depois que ele sai do config.path.
    expect(configAnterior?.includes(`'${clinica.padrao}'`) ?? false).toBe(
      clinica.destino === 'netlify',
    );

    // Sondagem sem cliente, fora do netlify.toml pelo limite de regras assinadas (05/12/2026).
    if (rotasSemRegraNetlify.has(clinica.padrao)) {
      expect(gerado).not.toContain(regraNetlify({ ...clinica, destino: 'edge' }));
      continue;
    }
    const revertido = gerarBlocoNetlifyToml(
      corte.map((rota) =>
        rota.padrao === clinica.padrao ? { ...rota, destino: 'netlify' } : rota,
      ),
    );
    const regra = regraNetlify({ ...clinica, destino: 'edge' });
    expect(gerado).toContain(regra);
    expect(revertido).toBe(gerado.replace(`\n\n${regra}`, ''));
  }
});
