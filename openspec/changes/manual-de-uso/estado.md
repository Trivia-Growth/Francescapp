# Estado — manual-de-uso

**Atualizado em:** 12/12/2026 · **Branch:** `codex/manual-uso-53` · **Por:** Codex

## Onde está

O manual do item LittleDev #53 está em Como funciona, na base `ab752b773a880cf1823f14c61d69e9278f449265`. O catálogo tem 44 tarefas e nove categorias. A mudança é candidata ao corte único de frontend #55.

## Última tarefa concluída

- `tasks.md` 1.4. Corrigida a aderência do catálogo à base revisada em `ab752b773a880cf1823f14c61d69e9278f449265`. Os 44 IDs de tarefas e nove IDs de categorias conferem com `8d2ddd41`.
- Confirmados no código e em testes da base o vínculo depois do código da conta Família, o repasse com CM ativo e prazo, a Identificação administrativa, Saúde facultativa, o Termo interno, a capacidade para Cadastro, a atribuição separada das tarefas e a conexão institucional de agenda.
- Passaram três testes em `scripts/local/com-vez-js.sh scripts/local/guarda-local.sh pnpm exec vitest run web/manual-uso.test.tsx --maxWorkers=1`, incluindo abrir e voltar pelo teclado e a orientação do vínculo familiar. O delta de conteúdo foi registrado para a sincronização do Word.
- Revisão residual de `consentimentos`: caminho, passos 2 e 4 e conferência distinguem Documentos do envio pelo guia do CM titular. Os quatro textos coincidem com as notas para o Word e os demais campos e os 44 IDs conferem com `e9c984dc`. O Vitest focal passou com três testes.
- As provas de Chromium em 1440 e 390 px aprovadas na rodada anterior estão em `test-results/slot-1/celular/`. O roteiro de teclado nos dois tamanhos está preparado para a composição.

## Próximo passo

- Releitura independente do delta no draft #344. Na composição #55, executar `tasks.md` 1.5 e conferir editorialmente os itens #339, #341 e #343 conforme o candidato integrado.

## Bloqueadores

- A nova prova Chromium aguarda a rodada integrada. A publicação do corte segue seus próprios gates e autorização.

## Decisões vigentes nesta mudança

- Catálogo estático com texto editorial, sem dados de casos. Regras e canais continuam em seu catálogo de origem. O filtro por perfil é uma ajuda editorial e a autorização continua nos destinos.
- Caminhos conferidos na base para CM titular, agenda individual e global, pré-anamnese textual, histórico condicional e áreas administrativas. O PDF da Anamnese permanece em demonstração e a Visão segue suas seções publicadas.

## Pendente de confirmação do solicitante

- Nenhuma na preparação da fatia. A decisão de publicação pertence ao corte #55.
