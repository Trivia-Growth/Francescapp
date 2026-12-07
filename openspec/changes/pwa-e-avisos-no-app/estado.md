# Estado — guia de instalação

Fatia do guia solicitada em 06/12/2026, base `8160a179` de `origin/main`. Entrega observável: abrir Instalar o app em Como funciona e pelo aviso dispensável no celular. O guia segue FR-071 e usa instruções por aparelho, com confirmação do navegador quando disponível.

**Tarefa 1.7 entregue.** Guia em `#regras/instalar`, com link em Como funciona, aviso dispensável no iPhone/iPad e Android, seleção manual e botão nativo quando o Chrome Android sinaliza disponibilidade. Uma chave local sem dados da sessão lembra a dispensa mesmo após sair.

**Evidência local.** 37 Vitest focais passaram, incluindo a limpeza que preserva somente o marcador exato da dispensa. Sete cenários Chromium passaram entre a primeira execução e a repetição do iPad emulado com a fixture corrigida. Cobrem aviso, recarga, evento simulado de instalação, foco, Chrome/Edge no computador, seleção manual, standalone e link sem sessão. Axe passou a 390 e 1440 px. Capturas antes/depois em `test-results/guia-instalacao/` no worktree do PR #294.

`pnpm run build:web` e `pnpm run verificar:pwa` passaram. O Chromium carregou o manifesto existente com `FFCMApp`, `start_url: /`, `display: standalone` e ícones PNG nas dimensões declaradas. O worker controlou a página sob CSP/Trusted Types e guardou 22 arquivos estáticos após a consulta autenticada, sem cache de `/api/`. A casca abriu sem rede. Manifesto e worker dispensaram alterações.

**Próximo passo.** Tarefa 1.8 de atualização em andamento em `codex/atualizacao-pwa`, base `ba220f2a`. Cabeçalho de versão mínima confirmado pela coordenação em 06/12/2026. As provas em iPhone e Android físicos da mudança PWA continuam pendentes.
