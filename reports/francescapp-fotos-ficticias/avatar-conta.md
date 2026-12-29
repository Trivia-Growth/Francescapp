# Avatar da conta no cabeçalho (#48)

Worktree `/home/lucas/worktrees/avatar-conta-48`, branch `codex/avatar-conta-48`. A base `d3ed5e982f941ffa949b842279273999b958f4c6` foi confirmada no `origin/main`. O diff está disponível com `git diff d3ed5e98..codex/avatar-conta-48`.

O botão **Conta** exibe a própria foto interna usando a GET autorizada de `/api/perfil/foto` e a renderização WebP já usadas pelo projeto. Salvar, substituir ou remover pela própria conta atualiza o cabeçalho, inclusive quando a alteração é feita em Equipe sobre a própria linha. Ausência de foto, falha de leitura ou erro de imagem deixam o ícone visível. A navegação mantém o nome acessível **Conta** e o foco durante atualizações da mesma sessão.

A mesma sessão preserva o serviço do avatar e evita nova leitura ou troca da imagem. O cabeçalho consulta novamente após 60 segundos enquanto houver foto e a aba estiver visível. A casca desmonta o avatar na aba oculta e só o remonta após confirmar o acesso na volta. Troca de conta, perda de sessão e rechecagem removem a imagem anterior, liberam a URL e descartam respostas atrasadas. Família e entrada anônima ficam fora da consulta de foto.

## Evidências locais

- `pnpm exec biome check web/api.ts web/foto-perfil.tsx web/foto-publicada.tsx web/navegacao-casca.test.tsx web/navegacao-casca.tsx` passou.
- `scripts/local/com-vez-js.sh pnpm run typecheck:web` passou no Node 22.23.5.
- `scripts/local/com-vez-js.sh pnpm exec vitest run web/navegacao-casca.test.tsx` passou com 31 testes no Node 22.23.5. Os cenários do avatar cobrem GET próprio, salvar, trocar e remover, alteração de outro membro ignorada, foco e ausência de releitura na mesma sessão, resposta tardia, descarte de URL, revogação percebida pela rechecagem, erro de imagem, família, entrada anônima e retorno à aba. O cliente HTTP usa respostas simuladas, com duas miniaturas WebP sintéticas de cor sólida.
- `git diff --check` passou.

A conferência visual em Chromium e a prova conectada estão pendentes de liberação do coordenador. A execução ficou restrita às verificações leves na worktree exclusiva.

## Correção da revisão de `51a0133d`

Antes da correção, os dois casos focais novos falharam porque a imagem ainda estava presente após o 401 definitivo. Depois da correção, tanto a recusa ao abrir **Minha foto** quanto a recusa na renovação em segundo plano retiram o avatar e chamam `revokeObjectURL` antes do timer do cabeçalho. O teste confirma que avançar o relógio depois da recusa não dispara outro GET.

Diff da primeira correção com `git diff 51a0133d..068c9ca9`.

## Correção da revisão de `068c9ca9`

O focal reproduziu a imagem ainda visível após o 401 em Equipe e Cadastro, além de um GET extra ao remontar o cabeçalho após a recusa em Minha foto. A recusa agora fica no cliente da sessão e vale para leitura inicial, rechecagem e gravação em todos os escopos. A renovação em segundo plano usa o mesmo estado. A remoção da imagem e a revogação da URL ocorrem antes do timer. Um 403 de alçada em Equipe preserva o avatar. A sequência de 1440 para 390 e de volta a 1440 px desmonta e remonta o botão Conta sem novo GET. O teste só observa outra leitura de foto quando o servidor simulado volta a confirmar a sessão.

A revisão do encadeamento do código conferiu o editor de Conta, o diálogo de Equipe para a própria linha ou a de outro membro e o editor de Cadastro do paciente. Os três passam pela mesma guarda de leitura e gravação no cliente. Os focais montam o editor compartilhado de Equipe e Cadastro com o serviço real de cada escopo e respostas HTTP simuladas.

Diff desta correção com `git diff 068c9ca9..codex/avatar-conta-48`.
