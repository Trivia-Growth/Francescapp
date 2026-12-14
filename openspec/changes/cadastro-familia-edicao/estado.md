# Estado — cadastro-familia-edicao

**Atualizado em:** 14/12/2026 · **Branch:** `claude/2c1-cadastro-familia` · **Por:** Claude (worker do Devinho)

## Onde está

2C-1 (família corrige o nome de preferência) escrita de ponta a ponta sobre `origin/main` `defdec94`: migration `20261219980000`, Edge, contrato, Portal, "Gestão do caso" e aviso. Entrada da Edge e chave de banco nascem desligadas. Nada aplicado em ambiente nenhum.

## Última tarefa concluída

- `tasks.md` 1.5 (provas escritas).
- Evidência local (Node 24 da VM, Vitest sob `com-vez-js.sh`): `cadastro-familia.test.ts` 21/21 (AES-GCM local: cadastro e histórico só abrem no próprio domínio; guardas 404/401/403/422 antes de auth, banco e cofre); `aviso-nativo.test.ts` 13/13 (v2 sem o tipo novo e indicador corrigido; só v3 marca); `web/avisos.test.ts` 7/7; `web/cadastro-familia.test.tsx` 4/4; `cifra-autenticada.test.ts` 21/21; encaminhamento 21/21; paridade 2/2 (retrato regenerado: só as quatro entradas novas e o contador). `pnpm run verificar:rapido`: migrations, lint e typecheck verdes; `verificar:ambiente` verde depois do `git add`. `encaminhamento:gerar`: TOML em dia, 44 variáveis `signed` (igual à main).

**CI de `f271b5ee`.** `verificar-banco`: a migration `20261219980000` aplicou sobre o esquema de produção, e a prova `cadastro_familia_producao.sql` parou na primeira asserção por defeito da própria prova (a mensagem `'texto' || r`, com `r` jsonb, virava concatenação jsonb). Corrigido para `r::text`, sem tocar asserção. `verificar-ativacao`: só `web/abertura-antecipada-familia.test.ts` falhou (218 arquivos passaram). O cartão novo lê `GET …/cadastro` ao abrir o Portal: o teste passou a esperar essa leitura da projeção do próprio caso (404, edição desligada) e a conferir que o cartão não aparece desligado. Focal 12/12.

**CI de `71b67319` e ensaio local.** `verificar-banco` parou na parte dos avisos: o alias `i` de `jsonb_array_elements` colidia com a variável de laço `i` (defeito da prova; variável renomeada). `verificar-ativacao`: Vitest 219/219; a prova de celular `portal-familia.pw.ts` lista as leituras da família e passou a incluir `GET …/cadastro` (o dublê responde 404, edição desligada). Ensaio local sobre o esquema de produção (`scripts/local/base-producao.sh` com as 90 migrations acima da referência e só esta suíte), 14/12: a prova chegou ao vínculo revogado, onde a sessão familiar dedicada sem vínculo vigente responde `nao_autenticado` (a prova passou a aceitar as duas recusas e a conferir que nada é devolvido); na segunda rodada, saída 0 e `CADASTRO_FAMILIA_OK`.

**Merge com a main de `d5e3db0a` e revisão independente do #368 (14/12).** Conflitos com a 2A resolvidos preservando os dois lados; TOML gerado de novo (44 variáveis), retrato de paridade com as quatro entradas da 2C-1. Ressalvas aplicadas:
1. reversão completa e ensaiada;
2. migration com guarda que aborta sem mudar nada;
3. regra de texto do #355 mais U+2028/U+2029;
4. CM substituto desfaz (registrado);
5. nunca desligar a chave depois de ativar (OpenSpec, migration e PR);
6. testes novos: alterar por P, C, A, F, S e por família de outro caso; desfazer pela família; conta desativada; sessão encerrada; chave desligada fecha a equipe;
7. constraint com `not valid` + `validate`.

**Evidência local:**
- Ensaio sobre o esquema de produção com as 2 suítes da 2C-1 (e a da 3A como regressão): reversão duas vezes na mesma sessão, guardas `CADASTRO_FAMILIA_JA_APLICADA` e `CADASTRO_FAMILIA_HISTORICO_PRESENTE` disparando sem mudar nada.
- `CADASTRO_FAMILIA_REVERSAO_OK` e `AVISO_VINCULO_PROFISSIONAL_OK`.
- Vitest focal: 109/109 depois do merge, mais 33/33 da regra de texto.

**2C-2 (14/12).** Branch `claude/2c2-contatos-familia` sobre a main `9f2b7e6d`, migration `20261220100000`.

**Evidência local:**
- Ensaio sobre o esquema de produção, saída 0:
  - `CONTATOS_FAMILIA_OK`;
  - `CONTATOS_FAMILIA_REVERSAO_OK`, com as guardas `CONTATOS_FAMILIA_JA_APLICADA` e `CONTATOS_FAMILIA_PRESENTES` disparando sem mudar nada.
- O ensaio achou e corrigiu um defeito real: o replay da inclusão comparava o ID de contato, que nasce a cada tentativa.
- Vitest: módulo e telas, mais abertura antecipada, cifra, 2C-1 e encaminhamento, 104/104 depois da correção do `noValidate`. Paridade regenerada só com as 4 entradas novas. TOML com 44 variáveis.

## Próximo passo

- 1.6: CI remota no PR; revisão independente em Opus.

## Bloqueadores

- `vitest related` dos arquivos alterados (388 arquivos, carga da VM 12–14): 9 e depois 11 arquivos falharam, com conjuntos diferentes entre as rodadas, quase todos por estouro de 5 s (`web/api.test.ts`, telas da ficha, `foto-perfil`, encaminhamento). O reteste só desses arquivos repetiu falhas por tempo. A linha de base na `origin/main` foi interrompida pela pausa de rodadas locais da coordenação (VM em thrash). Não está provado que sejam pré-existentes: a CI `verificar-ativacao` decide.
- HTTP conectado e Chromium não escritos nem executados nesta fatia; o comportamento conectado está coberto só pelas provas SQL e focais.
- Ligar em produção exige decisão do dono (migration remota, Edge e chave).

## Decisões vigentes nesta mudança

- D2C-1 a D2C-5 do dono (14/12/2026), em `design.md`: nome de preferência agora, contatos próprios na 2C-2, sem endereço (lacuna), edição direta com histórico, desfazem CM e Administradora, aviso só ao CM titular.
- Migration `20261219980000`, atribuída pela coordenação em 14/12: a reserva `…920000` ficou abaixo da `20261219950000` já na main, e `…960000/…960100` são do #366 e `…970000` da 2A (#363). A 2B fica com `20261219990000` e a 2C-2 com `20261220100000`.

## Pendente de confirmação do solicitante

- Nenhuma.
