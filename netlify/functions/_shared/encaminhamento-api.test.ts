import { existsSync, readdirSync, readFileSync } from 'node:fs';
import toml from '@iarna/toml';
import { expect, it } from 'vitest';
import * as edicao from '../edicao-paciente.ts';
import { dominiosDaApi } from '../../../supabase/functions/api/dominios.ts';
import { config as pacientes } from '../pacientes.ts';
import {
  aplicarBlocoNetlifyToml,
  cabecalhosApiDeclarados,
  dominiosExclusivosDaApi,
  gerarBlocoNetlifyToml,
  type RotaEncaminhada,
  regraNetlify,
  regrasNetlify,
  tabelaEncaminhamentoApi,
  variavelAssinaturaDaRegra,
  variavelAssinaturaDoPrefixo,
} from './encaminhamento-api.ts';
import {
  assinadasDoToml,
  planejar,
  tetoVariaveisAssinatura,
} from '../../../scripts/netlify-assinaturas.ts';

/** O encaminhamento é configuração da CDN da Netlify (tarefa 2.1): o comportamento do rewrite
 * em si — assinatura, região, cabeçalhos e precedência sobre a função — é provado contra a
 * plataforma real e registrado em `tasks.md`. Aqui se prova o que o repositório controla: que
 * a tabela, o `netlify.toml` e os `config.path` das funções nunca discordam, para permitir
 * voltar uma rota ao seu runtime de origem com uma única publicação da Netlify. */

const raiz = new URL('../../../', import.meta.url);
const ler = (caminho: string) => readFileSync(new URL(caminho, raiz), 'utf8');

/** Os padrões de `export const config = { path: [...] }` de cada função Netlify. */
function caminhosDasFuncoesNetlify(): Map<string, string[]> {
  const mapa = new Map<string, string[]>();
  for (const arquivo of readdirSync(new URL('netlify/functions/', raiz))) {
    if (!arquivo.endsWith('.ts') || arquivo.endsWith('.test.ts')) continue;
    const fonte = ler(`netlify/functions/${arquivo}`);
    const bloco = /export const config\s*=\s*\{[\s\S]*?\};/.exec(fonte)?.[0] ?? '';
    const caminhos = /\bpath:\s*(\[[^\]]*\]|'[^']*')/.exec(bloco)?.[1] ?? '';
    mapa.set(
      arquivo.replace(/\.ts$/, ''),
      [...caminhos.matchAll(/'(\/api\/[^']*)'/g)].map((casado) => casado[1] ?? ''),
    );
  }
  return mapa;
}

it('o netlify.toml carrega exatamente o bloco gerado da tabela', () => {
  const atual = ler('netlify.toml');
  expect(aplicarBlocoNetlifyToml(atual, gerarBlocoNetlifyToml())).toBe(atual);
  // E continua sendo TOML válido para a Netlify.
  expect(() => toml.parse(atual)).not.toThrow();
});

it.each(['/api/pacientes/resumo', '/api/pacientes/casos'])(
  'reserva %s para pacientes quando a rota por ID também o alcança',
  (caminho) => {
    const indice = tabelaEncaminhamentoApi.findIndex((rota) => rota.padrao === caminho);
    expect(tabelaEncaminhamentoApi[indice]?.funcao).toBe('pacientes');
    const porId = tabelaEncaminhamentoApi.find(
      (rota) => rota.padrao === '/api/pacientes/:paciente_id',
    );
    const edicaoPaciente = (edicao as { config?: { path: string[]; excludedPath: string[] } })
      .config;
    if (porId?.destino === 'netlify') {
      expect(pacientes.path).toContain(caminho);
      expect(edicaoPaciente?.path).toContain('/api/pacientes/:paciente_id');
      expect(edicaoPaciente?.excludedPath).toContain(caminho);
    } else {
      // O rewrite com `force` vence o `config.path` da função (corte do lote 4, 03/12/2026: a
      // rota por ID na Edge capturou `resumo` e `casos`). Só pode sair da Netlify com eles, e a
      // regra deles precisa vir antes no `netlify.toml`, porque vale a primeira que casa.
      expect(edicaoPaciente).toBeUndefined();
      expect(pacientes.path).not.toContain(caminho);
      expect(tabelaEncaminhamentoApi[indice]?.destino).not.toBe('netlify');
    }
    expect(indice).toBeLessThan(
      tabelaEncaminhamentoApi.findIndex((rota) => rota.padrao === '/api/pacientes/:paciente_id'),
    );
  },
);

it('caminho em edge sai do config.path da função Netlify; caminho em netlify continua nele', () => {
  const funcoes = caminhosDasFuncoesNetlify();
  for (const rota of tabelaEncaminhamentoApi) {
    const declarados = funcoes.get(rota.funcao);
    if (dominiosExclusivosDaApi.includes(rota.funcao)) {
      expect(rota.destino).toBe('api');
      expect(declarados).toBeUndefined();
      continue;
    }
    expect(declarados, `netlify/functions/${rota.funcao}.ts`).toBeDefined();
    expect(declarados?.includes(rota.padrao), `${rota.padrao} em ${rota.funcao}.ts`).toBe(
      rota.destino === 'netlify',
    );
  }
});

it('a função legada mantém a consulta familiar individual sem um wildcard', () => {
  expect(pacientes.path).toContain('/api/familiar/pacientes/:paciente_id');
  expect(pacientes.path).not.toContain('/api/familiar/pacientes/*');
});

it('todo caminho encaminhado tem Edge Function publicável que o declara', () => {
  for (const rota of tabelaEncaminhamentoApi) {
    const indice = `supabase/functions/${rota.funcao}/index.ts`;
    if (dominiosExclusivosDaApi.includes(rota.funcao)) {
      expect(rota.destino).toBe('api');
      expect(existsSync(new URL(indice, raiz))).toBe(false);
      expect(Object.hasOwn(dominiosDaApi, rota.funcao)).toBe(true);
      continue;
    }
    expect(existsSync(new URL(indice, raiz)), indice).toBe(true);
    expect(ler(indice).includes(`'${rota.padrao}'`), `${rota.padrao} em ${indice}`).toBe(true);
  }
});

it('caminho em netlify tem um único dono; caminho em edge não tem nenhum', () => {
  const donos = new Map<string, string[]>();
  for (const [funcao, caminhos] of caminhosDasFuncoesNetlify())
    for (const caminho of caminhos) donos.set(caminho, [...(donos.get(caminho) ?? []), funcao]);
  for (const rota of tabelaEncaminhamentoApi) {
    // O dono direto existe só para rotas servidas pela Netlify.
    expect(donos.get(rota.padrao) ?? [], rota.padrao).toEqual(
      rota.destino === 'netlify' ? [rota.funcao] : [],
    );
  }
});

it('a regra é rewrite assinado em sa-east-1, preservando parâmetro e consulta pelo sufixo', () => {
  const rota = {
    padrao: '/api/pacientes/:paciente_id/plano',
    funcao: 'plano',
    destino: 'edge',
  } as const;
  const nomeDoSegredo = variavelAssinaturaDaRegra(rota);
  const regra = toml.parse(regraNetlify(rota)) as { redirects: Array<Record<string, unknown>> };
  expect(regra.redirects).toEqual([
    {
      from: '/api/pacientes/:paciente_id/plano',
      to: 'https://ndbzhtraromokxjjmoav.supabase.co/functions/v1/plano/api/pacientes/:paciente_id/plano',
      status: 200,
      force: true,
      signed: nomeDoSegredo,
      headers: { 'x-region': 'sa-east-1' },
    },
  ]);
  expect(nomeDoSegredo).toMatch(/^NETLIFY_ASSINATURA_PREFIXO_[A-F0-9]{24}$/);
  // A chave é de função + prefixo: outra rota do prefixo usa a mesma; outro prefixo, não.
  expect(variavelAssinaturaDaRegra({ ...rota, padrao: `${rota.padrao}/historico` })).toBe(
    nomeDoSegredo,
  );
  expect(variavelAssinaturaDaRegra({ ...rota, padrao: '/api/plano/:paciente_id' })).not.toBe(
    nomeDoSegredo,
  );
  // Padrão ou função fora do formato não vira regra: o `to` nunca é montado com entrada torta.
  for (const torta of [
    { padrao: '/api/x/../y', funcao: 'plano' },
    { padrao: '/api/x" \n[[redirects]]', funcao: 'plano' },
    { padrao: '/api/x', funcao: 'Plano/../outra' },
  ])
    expect(() => regraNetlify({ ...torta, destino: 'edge' })).toThrow();
});

it('caminho com destino api tem o domínio na agregadora (E11)', () => {
  for (const rota of tabelaEncaminhamentoApi.filter((linha) => linha.destino === 'api'))
    expect(Object.hasOwn(dominiosDaApi, rota.funcao), `${rota.padrao} → ${rota.funcao}`).toBe(true);
});

it('destino api aponta a regra para a agregadora, com o segredo de api + prefixo (E11)', () => {
  const dominio = {
    padrao: '/api/pacientes/:paciente_id/plano',
    funcao: 'plano',
    destino: 'edge',
  } as const;
  const agregada = { ...dominio, destino: 'api' } as const;
  const regra = toml.parse(regraNetlify(agregada)) as { redirects: Array<Record<string, unknown>> };
  expect(regra.redirects[0]?.to).toBe(
    'https://ndbzhtraromokxjjmoav.supabase.co/functions/v1/api/api/pacientes/:paciente_id/plano',
  );
  expect(regra.redirects[0]?.signed).toBe(variavelAssinaturaDaRegra(agregada));
  // A chave do domínio não serve na agregadora, nem a da agregadora no domínio.
  expect(variavelAssinaturaDaRegra(agregada)).not.toBe(variavelAssinaturaDaRegra(dominio));
  expect(gerarBlocoNetlifyToml([agregada])).toContain('/functions/v1/api/');
});

it('reverter um caminho é trocar a linha da tabela: a regra some e nada mais muda', () => {
  const regras: RotaEncaminhada = {
    padrao: '/api/regras-atendimento',
    funcao: 'regras-atendimento',
    destino: 'edge',
  };
  const auditoria: RotaEncaminhada = {
    padrao: '/api/admin/auditoria',
    funcao: 'auditoria',
    destino: 'edge',
  };
  const tabela = [regras, auditoria];
  const cortado = gerarBlocoNetlifyToml(tabela);
  expect(cortado).toContain('from = "/api/regras-atendimento"');
  const revertido = gerarBlocoNetlifyToml([{ ...regras, destino: 'netlify' }, auditoria]);
  expect(revertido).not.toContain('from = "/api/regras-atendimento"');
  expect(revertido).toContain('from = "/api/admin/*"');
  // Reverter uma rota de um prefixo puro desfaz o curinga: as outras ganham regra explícita,
  // e a revertida fica sem regra, com a função Netlify que a declara.
  const concessoes: RotaEncaminhada = {
    padrao: '/api/admin/concessoes',
    funcao: 'concessoes-equipe',
    destino: 'edge',
  };
  const misto = gerarBlocoNetlifyToml([auditoria, { ...concessoes, destino: 'netlify' }]);
  expect(misto).not.toContain('from = "/api/admin/*"');
  expect(misto).toContain('from = "/api/admin/auditoria"');
  expect(misto).not.toContain('from = "/api/admin/concessoes"');
  expect(() => gerarBlocoNetlifyToml([regras, regras])).toThrow();
});

it('preserva os cabeçalhos de /api/* declarados em netlify.toml (2.2)', () => {
  const configuracao = toml.parse(ler('netlify.toml')) as {
    headers?: Array<{ for: string; values: Record<string, string> }>;
  };
  const api = configuracao.headers?.find((bloco) => bloco.for === '/api/*');
  expect(api?.values).toEqual(cabecalhosApiDeclarados);
});

it('aplica no-referrer no formulário sem alterar os cabeçalhos das outras rotas', () => {
  const { headers } = toml.parse(ler('netlify.toml')) as {
    headers: Array<{ for: string; values: Record<string, string> }>;
  };
  const normalizar = (valores: Readonly<Record<string, string>>) =>
    Object.fromEntries(Object.entries(valores).map(([nome, valor]) => [nome.toLowerCase(), valor]));
  // Netlify Dev combina as regras correspondentes na ordem declarada. Em produção, a regra
  // global que vinha depois do formulário venceu o Referrer-Policy específico.
  const cabecalhos = (caminho: string) =>
    Object.assign(
      {},
      ...headers
        .filter(({ for: padrao }) =>
          padrao.endsWith('*') ? caminho.startsWith(padrao.slice(0, -1)) : caminho === padrao,
        )
        .map(({ values }) => normalizar(values)),
    );

  // A página do convite da família também recebe token no fragmento (link copiável).
  for (const caminho of [
    '/pre-anamnese/',
    '/pre-anamnese/index.html',
    '/convite-familiar/',
    '/convite-familiar/index.html',
  ]) {
    expect(cabecalhos(caminho), caminho).toMatchObject({
      'cache-control': 'no-store',
      'content-security-policy': "frame-ancestors 'none'",
      'referrer-policy': 'no-referrer',
      'x-frame-options': 'DENY',
    });
  }
  expect(cabecalhos('/')).toMatchObject({
    'cache-control': 'no-cache',
    'referrer-policy': 'strict-origin-when-cross-origin',
  });
  expect(cabecalhos('/api/anamnese/pre-anamnese')).toMatchObject(
    normalizar(cabecalhosApiDeclarados),
  );
});

it('as variáveis de assinatura exigidas ficam abaixo do teto da produção', () => {
  // 05/12/2026: a criação do deploy de produção falhou com 500 com 356 variáveis de assinatura
  // no site e voltou com 211. Uma variável por função + prefixo, compartilhada pelas regras.
  const regras = regrasNetlify();
  const exigidas = new Set(
    regras.map((regra) => variavelAssinaturaDoPrefixo(regra.funcao, regra.prefixo)),
  );
  expect(assinadasDoToml(ler('netlify.toml'))).toEqual(exigidas);
  expect(exigidas.size).toBeLessThanOrEqual(tetoVariaveisAssinatura);
  // Número medido na virada (06/12/2026): 43 variáveis e 153 regras (com `/api/telas`) para 212 rotas na Edge.
  // Subir muito disto é sinal de prefixo misto novo, não de rota nova.
  expect(exigidas.size).toBeLessThanOrEqual(50);
  expect(regras.length).toBeLessThanOrEqual(170);
});

it('prefixo puro vira curinga; prefixo misto mantém uma regra explícita por rota', () => {
  const tabela: RotaEncaminhada[] = [
    { padrao: '/api/financeiro', funcao: 'financeiro', destino: 'api' },
    { padrao: '/api/financeiro/:id', funcao: 'financeiro', destino: 'api' },
    { padrao: '/api/financeiro/turnos/:id', funcao: 'financeiro', destino: 'api' },
    { padrao: '/api/saude/disponibilidade', funcao: 'saude', destino: 'api' },
    { padrao: '/api/admin/auditoria', funcao: 'auditoria', destino: 'api' },
    { padrao: '/api/admin/regras', funcao: 'regras-atendimento', destino: 'netlify' },
    { padrao: '/api/sessao', funcao: 'auth', destino: 'edge' },
    { padrao: '/api/sessao/turno', funcao: 'turnos', destino: 'api' },
  ];
  expect(regrasNetlify(tabela).map(({ de, funcao }) => `${de} → ${funcao}`)).toEqual([
    // A exata vem antes: não dependemos de `/x/*` casar `/x` na Netlify.
    '/api/financeiro → api',
    '/api/financeiro/* → api',
    '/api/saude/* → api',
    // Rota Netlify no prefixo: um curinga com `force` passaria por cima do `config.path`.
    '/api/admin/auditoria → api',
    // Duas Edge Functions no prefixo: cada rota mantém a sua.
    '/api/sessao → auth',
    '/api/sessao/turno → api',
    '/api/telas/* → api',
  ]);
  const curinga = toml.parse(gerarBlocoNetlifyToml(tabela).replace(/^#.*$/gm, '')) as {
    redirects: Array<Record<string, unknown>>;
  };
  const financeiro = curinga.redirects.filter((r) => String(r.from).startsWith('/api/financeiro'));
  expect(financeiro.map((r) => r.to)).toEqual([
    'https://ndbzhtraromokxjjmoav.supabase.co/functions/v1/api/api/financeiro',
    'https://ndbzhtraromokxjjmoav.supabase.co/functions/v1/api/api/financeiro/:splat',
  ]);
  expect(new Set(financeiro.map((r) => r.signed)).size).toBe(1);
  const sessao = curinga.redirects.filter((r) => String(r.from).startsWith('/api/sessao'));
  expect(sessao[0]?.signed).not.toBe(sessao[1]?.signed);
  expect(() =>
    regrasNetlify([{ padrao: '/api/:grupo/x', funcao: 'financeiro', destino: 'api' }]),
  ).toThrow();
});

it('/api/telas tem curinga na agregadora antes das rotas e recusa outro destino', () => {
  const sem = regrasNetlify([]);
  expect(sem).toEqual([{ de: '/api/telas/*', funcao: 'api', prefixo: '/api/telas' }]);
  // Com a rota do BFF na tabela, a regra e a variável continuam as mesmas.
  const ficha = {
    padrao: '/api/telas/ficha/:paciente_id',
    funcao: 'telas',
    destino: 'api',
  } as const;
  expect(regrasNetlify([ficha])).toEqual(sem);
  expect(() => regrasNetlify([{ ...ficha, destino: 'edge' }])).toThrow();
  expect(() => regrasNetlify([{ ...ficha, funcao: 'api', destino: 'edge' }])).toThrow();
  // Só a rota exata no prefixo: o curinga continua.
  expect(
    regrasNetlify([{ padrao: '/api/telas', funcao: 'telas', destino: 'api' }]).map((r) => r.de),
  ).toEqual(['/api/telas', '/api/telas/*']);
  expect(() => regrasNetlify([{ ...ficha, destino: 'netlify' }])).toThrow();
});

it('lê o signed com aspas duplas ou simples no toml publicado', () => {
  expect(
    assinadasDoToml(
      '  signed = "NETLIFY_ASSINATURA_ROTA_A"\n  signed = \'NETLIFY_ASSINATURA_ROTA_B\'',
    ),
  ).toEqual(new Set(['NETLIFY_ASSINATURA_ROTA_A', 'NETLIFY_ASSINATURA_ROTA_B']));
});

it('órfã é a variável sem regra no checkout nem no deploy publicado', () => {
  const plano = planejar(
    [
      'NETLIFY_ASSINATURA_PREFIXO_A',
      'NETLIFY_ASSINATURA_ROTA_B',
      'NETLIFY_ASSINATURA_ROTA_C',
      'NETLIFY_ASSINATURA_PREFIXO_E',
      'FFCM_X',
    ],
    new Set(['NETLIFY_ASSINATURA_PREFIXO_A', 'NETLIFY_ASSINATURA_PREFIXO_D']),
    new Set(['NETLIFY_ASSINATURA_ROTA_B']),
  );
  // Na virada, a ROTA_B ainda serve o site no ar; a ROTA_C e a PREFIXO_E não servem a ninguém.
  // Outras variáveis nunca entram na conta.
  expect(plano).toEqual({
    atuais: 4,
    faltantes: ['NETLIFY_ASSINATURA_PREFIXO_D'],
    orfas: ['NETLIFY_ASSINATURA_PREFIXO_E', 'NETLIFY_ASSINATURA_ROTA_C'],
  });
});
