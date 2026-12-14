# Estado — cadastro e relato no Portal

**Base e despacho:** `8511a4c2`, LittleDev #59/2A. Primeiro recorte em `e89e7dd6` e `73bc99bb`, backend em `ddde1c0f`, correções A1–A8 em `033e838e` e preparação do ensaio em `585f9b3e`.

**Ensaio de `585f9b3e6be3a0ec71d686482f38a0c66b6de5da` — 14/12/2026.** O despacho `ctx_3500a34d3b33` rodou o runner uma vez no PostgreSQL 17.12 descartável, das 00:51:16 às 00:52:09 (UTC−03). Saiu com código `1`. O clone positivo sem rede foi removido e a trava `ffcm-banco` foi devolvida.

| Prova | Resultado nessa revisão |
| --- | --- |
| CATALOGO | Marca observada após aplicação da migration com o migrador `postgres` sem SUPERUSER e conferência dos privilégios de saída. |
| AUTORIZACAO | Parou na fixture `cadastro_relato_portal_producao.sql`. Na função `crp_pedir`, a referência `perfil` era ambígua entre o parâmetro e a coluna de `tf_ator`. |
| CONCORRENCIA | Não executada. A autorização interrompeu a fase positiva. |
| ROLLBACK | Não executada. O runner não iniciou o segundo clone. |

Evidências no relatório local da Home LittleDev, `francescapp-item-59/2a-ensaio-ctx_3500a34d3b33/resultado.md`, com stdout, stderr, código de saída, marcas e limpeza separados.

**Última entrega — correção da fixture.** O despacho `ctx_0f487e454cb2` qualifica a referência como `crp_pedir.perfil` somente na consulta ambígua. As asserções e o runner conservam o mesmo conteúdo. A revisão estática das fixtures próprias e do runner não encontrou outra ambiguidade equivalente. OpenSpec estrito, sintaxe shell do runner e do comando embarcado de rollback, comparação da fixture com a base e `git diff --check` passaram. Nenhum SQL foi executado nesta correção.

**Próximo passo.** Após nova confirmação da Home LittleDev, rodar `FFCM_TRAVA_ESPERA=20 scripts/local/com-trava.sh banco scripts/testar-cadastro-relato-portal-producao-local.sh` na worktree da 2A. O comando usa dois clones descartáveis em série sob a trava `ffcm-banco`. Exigir as quatro marcas nesta nova revisão. A aceitação de catálogo da rodada anterior vale para `585f9b3e`.

**Pendências.** Autorização, concorrência e rollback em bancada, A9 e integração comum, provas de cifra e HTTP e retenção física de produção. A migration de produto permanece idêntica à de `033e838e`, e a entrada segue desligada. Evidência focal anterior em Node 22.23.5: Vitest 11/11, repetição web 5/5, typecheck e Biome.
