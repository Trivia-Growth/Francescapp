# Estado — guia de instalação

Fatia do guia solicitada em 06/12/2026, base `8160a179` de `origin/main`. Entrega observável: abrir Instalar o app em Como funciona e pelo aviso dispensável no celular. O guia segue FR-071 e usa instruções por aparelho, com confirmação do navegador quando disponível.

**Tarefa 1.7 entregue.** Guia em `#regras/instalar`, com link em Como funciona, aviso dispensável no iPhone/iPad e Android, seleção manual e botão nativo quando o Chrome Android sinaliza disponibilidade. Uma chave local sem dados da sessão lembra a dispensa mesmo após sair.

**Evidência local.** 37 Vitest focais passaram, incluindo a limpeza que preserva somente o marcador exato da dispensa. Sete cenários Chromium passaram entre a primeira execução e a repetição do iPad emulado com a fixture corrigida. Cobrem aviso, recarga, evento simulado de instalação, foco, Chrome/Edge no computador, seleção manual, standalone e link sem sessão. Axe passou a 390 e 1440 px. Capturas antes/depois em `test-results/guia-instalacao/` no worktree do PR #294.

`pnpm run build:web` e `pnpm run verificar:pwa` passaram. O Chromium carregou o manifesto existente com `FFCMApp`, `start_url: /`, `display: standalone` e ícones PNG nas dimensões declaradas. O worker controlou a página sob CSP/Trusted Types e guardou 22 arquivos estáticos após a consulta autenticada, sem cache de `/api/`. A casca abriu sem rede. Manifesto e worker dispensaram alterações.

**Tarefa 1.8 entregue no PR #299, base `ba220f2a`.** O HTML usa rede primeiro, os assets com hash podem usar cache primeiro e a ativação descarta caches anteriores da casca. A publicação gera um worker próprio. A nova versão espera o comando de uma aba, que só recarrega quando o trabalho local estiver protegido. Uma aba diferente recebe o aviso sem recarregar de imediato.

O cabeçalho `x-ffcm-versao-minima-front`, confirmado pela coordenação, acompanha as respostas da agregadora e do Auth. O cliente lê o mínimo nas respostas existentes e limita a recarga na próxima navegação segura a uma tentativa por par de versões na aba. O [roteiro de release](../../../docs/processo/roteiro-release-pwa.md) cobre a ordem de publicação. O worker continua como ponto de extensão para push futuro.

**Evidência.** Passaram 22 Vitest focais de casca e Edge, incluindo permissão, recusa e cookies no redirecionamento do Auth. Cinco cenários Chromium com dois builds reais passaram, incluindo rascunho em outra aba, recarga por incompatibilidade e limite contra laço. Os dois cenários de navegação passaram novamente após cobrir as mudanças de endereço da casca. `verificar:pwa` confirmou o worker sob CSP/Trusted Types e a casca offline com 23 recursos públicos e nenhum `/api/` em cache. Capturas 390/1440 em `test-results/atualizacao-pwa/` no worktree.

**Próximo passo.** Gates de ativação e CI do PR #299. Continuam abertas as provas da mudança maior em iPhone e Android físicos.

A revisão do fluxo de edição incluiu diálogos sem elemento `form`, como o pedido de remarcação familiar. Esses campos também entram na proteção da recarga.

**Tarefa 1.9, revisão do PR #299.** A branch incorporou `origin/main` em `17892b21` (#303). O build com `VITE_FFCM_SEM_SW=1` publica a reversão em `/sw.js` e a página desregistra o worker existente. O worker de reversão deixa as abas no lugar. A falha de chunk tenta uma recarga por build e preserva a edição quando a recarga seria insegura. O cenário de sessão expirada confirmou 401 com mínimo superior, recarga única e tela de entrada.

`atualizacao-pwa.pw.ts` reproduziu quatro falhas antes do ajuste. Após a correção, passaram os 11 cenários Chromium, incluindo o deploy com remoção real do chunk antigo. `web/casca-offline.test.ts` passou 14 cenários. A prova da página de reversão também foi ampliada para o caso em que o navegador ainda busca o script antigo. Próximo passo: acompanhar o CI do HEAD publicado do PR.

Os workflows da `main` em `17892b21` e do PR em `3382f814` falharam nos mesmos dois testes da Agenda. O início fictício avançava para a segunda-feira enquanto a Agenda ainda mostrava a semana anterior no fuso de São Paulo. A execução local reproduziu as duas falhas. Após fixar apenas a data dos testes, os nove casos de `web/compromissos-caso.test.tsx` passaram. O workflow Qualidade em `269a662a` passou com 1.384 Vitest de web e 291 casos Chromium, incluindo as 11 provas da atualização.

A branch incorporou também `224e3161` (#295), que acrescentou a mesma correção de relógio à `main`. A integração preserva o arquivo de testes da `main`. O CI verifica novamente o conjunto após a integração.
