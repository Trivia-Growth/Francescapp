# Estado — relato-portal-incorporacao

**Atualizado em:** 14/12/2026 · **Branch:** `claude/2b-relato-incorporacao` · **Por:** Claude (worker do Devinho)

## Onde está

2B escrita de ponta a ponta sobre `origin/main` `d5e3db0a` (com a 2A e o item 113): migration `20261219990000`, RPC `api.relato_portal_cm`, Edge `relato-portal-cm`, `origem_portal` na Anamnese, painel "Relatos enviados pela família" (lista → ler → confirmar → resultado) e data do comprovante para a família. Entrada da 2A desligada; nada aplicado em ambiente nenhum.

## Última tarefa concluída

- `tasks.md` 1.6 (provas).
- Evidência local, 14/12:
  - Ensaio sobre o esquema de produção (`scripts/local/base-producao.sh` com as migrations acima da referência e só `relato_portal_incorporacao_producao.sql`): saída 0, `RELATO_PORTAL_CM_OK`. Cobre: Anamnese desligada; lista sem conteúdo; leitura; relato de outro caso; P, S, F e família recusados em listar e ler; profissional não titular recusado em incorporar; transporte da Anamnese de outro caso recusado; chave a mais recusada; titular incorpora (marca, versão 1 e auditoria sem conteúdo); retry não duplica; versão superada não deixa marca; Administradora sem vínculo incorpora com `acesso_administrativo`; lista marca o incorporado; ex-CM perde e novo titular ganha; UPDATE/DELETE do original e da marca recusados; grants mínimos.
  - Vitest sob o semáforo: `relato-portal-cm.test.ts` 9/9 (AES-GCM local do original), `anamnese-nativa.test.ts` 15/15 (4 novos), `relatos-portal-cm.test.tsx` e `cadastro-relato-portal.test.tsx` 13/13, `cadastro-relato-portal-integracao.test.tsx` passou sem os três casos do painel antigo (as mesmas garantias foram para o teste do painel novo), paridade e encaminhamento 23/23 (retrato com as três entradas novas; 44 variáveis `signed`, igual à main, pelo curinga `/api/anamnese/*`).

**Revisão independente do #370 (14/12).** Ressalvas aplicadas:
1. Administradora vê o painel (`web/relatos-portal-acesso.ts`);
2. 403/404 na lista explica quem incorpora, sem "Tentar novamente";
3. `anamnese_cheia` (422) próprio e recusas definitivas separadas do conflito;
4. reversão completa e ensaiada, mais guarda de reaplicação;
5. testes da Edge (teto sem tocar no banco, conflito com e sem recibo, recusa definitiva sem reler) e do front (Administradora, 403/404, Anamnese cheia).

Também o D2B-2 na prova SQL (autora com vínculo revogado e relato incorporável).

**Evidência local:**
- Ensaio sobre produção: `RELATO_PORTAL_CM_OK` e `RELATO_PORTAL_REVERSAO_OK`, com as guardas `RELATO_PORTAL_INCORPORACAO_JA_APLICADA` e `RELATO_PORTAL_INCORPORACAO_PRESENTE` disparando sem mudar nada, saída 0.
- Vitest `relato-portal-cm.test.ts` 13/13 e `relatos-portal-cm.test.tsx` 12/12.

## Próximo passo

- 1.7: CI remota no PR; revisão independente em Opus.

## Bloqueadores

- HTTP conectado e Chromium não executados (regime de 14/12).
- Ligar em produção exige decisão do dono (migration remota e entrada da 2A).

## Decisões vigentes nesta mudança

- D2B-1 a D2B-4 do dono (14/12/2026), em `design.md`.
- Migration `20261219990000`, atribuída pela coordenação (acima de `…970000` da 2A e de `…980000` da 2C-1).

## Pendente de confirmação do solicitante

- Nenhuma. Sugestão registrada: mostrar à família um recibo curto além da data.

## Item 146 — revisão e incorporação locais (28/12)

- 2.1 implementada no despacho `ctx_c2e34644b90c`, diff `e365ba7283c491403c5ed4eaf7017bcda7991735...HEAD`. O painel e a incorporação usam o mesmo conteúdo derivado da definição do original. A cópia conserva fonte, data e `origem_portal`. A rota da equipe conserva as alçadas de CM titular vinculado e Administradora ativa. A RPC e seu acesso direto não foram alterados.
- Focais sob semáforo na rodada das 11:15 BRT aprovaram os arquivos `supabase/functions/api/relato-portal-cm.test.ts` e `web/relatos-portal-cm.test.tsx`. A regressão do servidor confere perguntas e rótulos históricos, observação e referência da cópia. O focal da pré-anamnese por link também passou na mesma execução.
- Próximo passo: 2.2, conforme a [matriz de autorização e o roteiro responsivo](../cadastro-relato-portal/design.md#roteiro-conectado-para-390-e-1440-px), e revisão independente. A execução real de banco e navegador depende de janela autorizada. Nenhuma operação remota nesta rodada.

## Integração de 29/12

Passaram a revisão independente e o roteiro conectado do Portal autenticado. O ensaio verificou titular e Administradora, recusa de acesso ao original pela rota exclusiva do titular e o legado narrativo. A incorporação preservou versão, fonte, data e referência, inclusive na repetição. Próxima etapa é conferir o conjunto publicado.
