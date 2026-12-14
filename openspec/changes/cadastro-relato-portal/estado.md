# Estado — cadastro e relato no Portal

**Base e despacho:** `8511a4c2`, LittleDev #59/2A. Backend local em `ddde1c0f`, correções A1–A8 em `033e838e`, preparação do ensaio em `585f9b3e` e correção da fixture em `0461a75d`. O despacho `ctx_923d1787d335` partiu de `0461a75d` limpo.

**Bancada da revisão `0461a75d82fe7ef77b6c9cd6309040f1458b9067`.** O despacho `ctx_c0ccd39a7227` executou o runner serial uma vez e saiu 0 em 106 s, com `CATALOGO_OK`, `AUTORIZACAO_OK`, `CONCORRENCIA_OK` e `ROLLBACK_OK`. Os dois clones PostgreSQL 17.12 descartáveis foram removidos. Evidência na Home LittleDev, `francescapp-item-59/2a-ensaio-ctx_c0ccd39a7227/resultado.md`. O ensaio anterior de `585f9b3e` tinha passado apenas o catálogo antes de parar por ambiguidade na fixture.

**Última entrega — A9, tarefa 2.0.3.** O contrato comum aceita os dois domínios estritos. O canonicalizador autentica caso, autor, vínculo, ID, versão, campo e formato, além da revisão do rascunho no original. O módulo usa a cifra do cofre. Os pontos de composição de #335, #348 e #349 estão registrados em `rpc.ts`, sem integrar alterações das branches.

**Evidências locais.** Vitest focal sob semáforo em Node 22.23.5, 30/30 nos dois arquivos. AES-GCM local com chave fictícia efêmera provou separação por domínio e campo, validação estrita e ida e volta do texto de 1.000 unidades UTF-16 até o original. Os vetores antigos de e-mail, motivo, nome da concessão (#355) e pré-anamnese por link abriram com os AAD existentes. Typecheck focal sob semáforo, Biome, OpenSpec estrito e `git diff --check` passaram. A migration continua idêntica à de `033e838e`.

**N1/N2 do parecer A9.** Apenas os dois domínios do Portal normalizam os quatro UUIDs para minúsculas antes da serialização. Fixados dois vetores com a chave fictícia da fixture, gerados após essa decisão. Vitest focal em Node 22.23.5 sob semáforo passou 31/31, com os seis vetores fixos (quatro legados e dois novos), cifra/abertura cruzando caixa, campos e UTF-16. Biome dos dois arquivos alterados passou.

**Integração local — tarefa 2.0.5.** Após `fba464d9` (N1/N2), foram registrados os dois caminhos na agregadora e no proxy. O gerador acrescentou somente o rewrite exato da família, com a assinatura existente. O Portal abre a consulta sob demanda, usando a sessão do cliente e o `comando_id` do componente. Na Anamnese, o painel abre original por referência, com autor identificado pelo UUID do DTO. O módulo conserva a flag desligada por padrão. SQL, permissões e corpo da rota permaneceram intactos.

**Evidência da composição local.** Vitest focal sob semáforo em Node 22.23.5 passou em sete arquivos (49/49), incluindo paridade do proxy, área Dados, transporte familiar, abertura clínica por referência, limpeza e testes da pré-anamnese. O gerador confirmou paridade do TOML e o diff mostrou um único rewrite familiar novo. Typecheck focal, Biome, OpenSpec estrito e `git diff --check` passaram.

**Próxima janela.** Seguir o roteiro de Deno, HTTP, Vault e Chromium no `design.md`. A integração local não executou banco, pilha, Deno conectado, Chromium ou deploy. A leitura clínica recebe o ID disponível no recibo da bancada, sem lista de originais nem resolução de nome por outra alçada.
