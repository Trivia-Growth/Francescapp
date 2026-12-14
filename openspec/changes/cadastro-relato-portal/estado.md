# Estado — cadastro e relato no Portal

**Base e despacho:** `8511a4c2`, LittleDev #59/2A. Backend local em `ddde1c0f`, correções A1–A8 em `033e838e`, preparação do ensaio em `585f9b3e` e correção da fixture em `0461a75d`. O despacho `ctx_923d1787d335` partiu de `0461a75d` limpo.

**Bancada da revisão `0461a75d82fe7ef77b6c9cd6309040f1458b9067`.** O despacho `ctx_c0ccd39a7227` executou o runner serial uma vez e saiu 0 em 106 s, com `CATALOGO_OK`, `AUTORIZACAO_OK`, `CONCORRENCIA_OK` e `ROLLBACK_OK`. Os dois clones PostgreSQL 17.12 descartáveis foram removidos. Evidência na Home LittleDev, `francescapp-item-59/2a-ensaio-ctx_c0ccd39a7227/resultado.md`. O ensaio anterior de `585f9b3e` tinha passado apenas o catálogo antes de parar por ambiguidade na fixture.

**Última entrega — A9, tarefa 2.0.3.** O contrato comum aceita os dois domínios estritos. O canonicalizador autentica caso, autor, vínculo, ID, versão, campo e formato, além da revisão do rascunho no original. O módulo usa a cifra do cofre. Os pontos de composição de #335, #348 e #349 estão registrados em `rpc.ts`, sem integrar alterações das branches.

**Evidências locais.** Vitest focal sob semáforo em Node 22.23.5, 30/30 nos dois arquivos. AES-GCM local com chave fictícia efêmera provou separação por domínio e campo, validação estrita e ida e volta do texto de 1.000 unidades UTF-16 até o original. Os vetores antigos de e-mail, motivo, nome da concessão (#355) e pré-anamnese por link abriram com os AAD existentes. Typecheck focal sob semáforo, Biome, OpenSpec estrito e `git diff --check` passaram. A migration continua idêntica à de `033e838e`.

**N1/N2 do parecer A9.** Apenas os dois domínios do Portal normalizam os quatro UUIDs para minúsculas antes da serialização. Fixados dois vetores com a chave fictícia da fixture, gerados após essa decisão. Vitest focal em Node 22.23.5 sob semáforo passou 31/31, com os seis vetores fixos (quatro legados e dois novos), cifra/abertura cruzando caixa, campos e UTF-16. Biome dos dois arquivos alterados passou.

**Próximo passo.** Compor roteamento local, Portal e leitura clínica por referência com a entrada inativa. Ainda faltam a prova conectada da cifra com o cofre da bancada, HTTP, política de retenção de produção e revisão da integração.
