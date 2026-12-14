# Estado — cadastro e relato no Portal

**Base e despacho:** `8511a4c2`, LittleDev #59/2A. Primeiro recorte local em `e89e7dd6` e `73bc99bb`, backend em `ddde1c0f`, correções A1–A8 em `033e838e`. O despacho `ctx_ecf0b3800f5f` partiu de `033e838e` limpo na branch `codex/59-2a-cadastro-relato-portal`.

**Última entrega — 2.0.2.** Ajustes só nas provas após a reconferência. R1/R2 usam TCP loopback e sentinela da 2A em referência restaurada sem contas nem casos. R3 isola a trava da RPC na revogação familiar e exige a negativa exata. R5 inclui um segundo clone para a recusa da migration com filiação preexistente sem SET. A prova de catálogo também confere ACLs efetivos de saída. A migration de produto continua byte a byte igual a `033e838e`. Qualquer alteração da pós-condição de ACL de R4 depende da coordenação.

**Evidência executada neste despacho.** `sh -n` passou no runner e no comando embarcado de rollback. Três substituições sintéticas do resultado de `psql` conferiram que o comando requer código 3 e a mensagem esperada, rejeitando outro erro ou saída 0. OpenSpec estrito passou e o diff ficou sem erros de whitespace. O runner e o SQL continuam sem execução. Evidência anterior em Node 22.23.5: Vitest focal 11/11, repetição web 5/5, typecheck focal e Biome.

**Próximo passo.** Após confirmação da Home LittleDev, rodar `FFCM_TRAVA_ESPERA=20 scripts/local/com-trava.sh banco scripts/testar-cadastro-relato-portal-producao-local.sh` na worktree da 2A. Estimativa de janela de cinco minutos, ainda sem medição. Usa apenas um PostgreSQL 17.12 descartável por vez, em duas fases seriais, imagem local e trava `ffcm-banco`, sem slots de pilha ou navegador. Exigir as marcas `CADASTRO_RELATO_PORTAL_{CATALOGO,AUTORIZACAO,CONCORRENCIA,ROLLBACK}_OK`. O relatório de revisão fica na Home do Devinho, seção “Reconferência 033e838e”.

**Pendências.** SQL de bancada, decisão sobre R4 após o ensaio, A9 e integração comum, cifra e HTTP conectados, e retenção física de produção continuam pendentes. A entrada permanece desligada e sem rotas registradas.
