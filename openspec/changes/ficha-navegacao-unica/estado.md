# Estado da mudança

Fatia do item 34, problema 8, iniciada de `origin/main` em `3c763186`. Esboço aprovado pela coordenação em 07/12/2026: Tarefas fica como aba fixa logo depois de Pendências, "Relatório à família" vira o nome único e a família não muda. PR #310 em draft.

## Onde está

As tarefas 1.1 a 1.4 estão concluídas e o PR #310 foi ativado com `scripts/pr-pronto.sh`. Próximo passo: o teste do solicitante e o merge por squash, que depende de autorização. Nada foi para produção.

## Evidências

- **Vitest:** `scripts/local/com-vez-js.sh pnpm exec vitest run` em `web/ficha-paciente.test.ts`, `web/ficha-integrada.test.ts`, `web/navegacao-casca.test.tsx`, `web/integracao-anamnese.test.ts` e `web/ficha-familia-diario.test.ts`. Tudo passou. Os testes novos cobrem:
  - caminho único, com cada seção num só controle;
  - grupos com dica;
  - Esc, toque fora e o rótulo "Mais · seção";
  - toque em diálogo sem fechar "Mais";
  - nova escolha da seção aberta e foco saindo do menu, que fecham "Mais";
  - a busca do topo ainda acha seções do caso.
- **Playwright** sob `ffcm-testes`, em `ficha-primitivas`, `preenchimento-controles`, `meu-turno`, `ficha-casca` e `roteamento-casca`: 89 testes passaram. A variante que navegava pela gaveta do app foi retirada, porque essa gaveta não lista mais seções do caso. A verificação de que ela não lista ficou em `roteamento-casca`.
- **`pnpm run verificar:rapido`:** verde.
- **Prova conectada** na pilha local descartável (slot 1, semente de jornadas, dados fictícios). Comando:

  ```
  FFCM_JORNADAS_ROTEIRO=scripts/prova-celular/ficha-navegacao-conectada.ts scripts/prova-celular/jornadas-lateral-conectada.sh SAIDA DIST_ANTES DIST_DEPOIS
  ```

  As duas fases terminaram com `ok` e a fase "depois" registrou `falhas: []`. O resultado está em [prova-depois.json](./prova-depois.json).
  - **Administradora, case manager e profissional, a 390 e 1440 px:**
    - não há link do caso na lateral nem na gaveta;
    - não há o seletor "Seções";
    - nenhuma seção se repete entre as abas e "Mais";
    - a página não rola de lado;
    - "Mais" → Rede de cuidado leva a `/rede`, e o botão mostra "Mais · Rede de cuidado";
    - o link profundo antigo `/anamnese` abre com "Mais · Anamnese".
  - **Negativos:**
    - o profissional que só atua no caso não tem Cadastro, Equipe com acesso nem Relatório à família;
    - `#paciente/<P31>/cadastro` volta à Visão com "Você não tem acesso a esta seção.";
    - Cadastro só aparece para a administradora.
  - **Família:** abas e lateral idênticas antes e depois.
- **Capturas** antes e depois por perfil, a 390 e 1440 px, ficam em [capturas](./capturas/).
- **Revisão independente** do diff `3c763186..` apontou quatro defeitos de foco e largura, todos corrigidos com teste:
  - toque no diálogo de descarte fechava "Mais" e o foco se perdia;
  - nova escolha da seção aberta deixava "Mais" aberto;
  - Tab saindo de "Mais" aberto deixava o foco encoberto;
  - "Mais · seção" longo espremia as abas no celular, e agora corta com reticências.

## Decisões e pendências

- A bancada `jornadas-lateral-conectada.sh` estava desatualizada em relação à assinatura do proxy em `servidor-local.ts`. Foi corrigida e passou a aceitar `FFCM_JORNADAS_ROTEIRO`.
- **Ajustes da coordenação (tarefa 1.3):** a família lê "Relatório do mês" na lateral e na ficha (teste em `navegacao-casca.test.tsx`). As abas fixas por perfil foram para `destinosPrimarios` em `web/ficha-paciente.ts`, com teste por perfil: profissional; Administradora com e sem Tarefas; família sem abas fixas.
- **#300 integrado:** a `main` em `51b9c551` foi mesclada sem conflito. A Administradora agora tem a aba Tarefas logo depois de Pendências, e `web/ficha-integrada.test.ts` foi atualizado (17 testes passaram). A prova conectada repetida na fase "depois" sobre a `main` com o #300, com a migration `20261215200000` aplicada na pilha descartável, registrou `falhas: []`. Nela, a aba Tarefas é exigida da Administradora, do case manager e do profissional, e a lateral da família mostra "Relatório do mês". As capturas "depois" e `prova-depois.json` foram atualizadas.
- **Limitação observada:** a 390 px cabem cerca de três abas antes do esmaecido. As demais aparecem pela rolagem lateral.

## Ativação (tarefa 1.4), 07/12/2026, sobre a `main` com o #300

- **`pnpm run verificar:ativacao`** no HEAD `3e0240f2`: saída 0, com 293 aprovados e 14 pulados na prova de celular. Os pulados já são pulados na suíte e não estão ligados a esta mudança.
- **`pnpm run verificar:pr`**: saída 0, nenhuma suíte de banco afetada pelo diff e selo gravado.
- **`pnpm run verificar:banco --todos`**: saída 0. Três suítes aparecem como PULADAS porque exigem a pilha Supabase ou o Deno: `testar-conexao-supavisor-local.sh`, `testar-conexao-supavisor-pooler-local.sh` e `testar-regras-atendimento-supabase-local.sh`. Ficam registradas como bloqueio, não como aprovação. Nenhuma toca esta mudança, que não tem migration nem altera banco. A falha esperada da cadeia de migrations segue a dívida já registrada em `docs/processo/divida-cadeia-migrations.md`.
- **Autorização pela interface:** os casos positivos e negativos estão na prova conectada acima. O profissional não vê Cadastro, Equipe com acesso nem Relatório à família, e o Cadastro aberto pelo endereço é recusado.


## Item 174 do LittleDev

A v2 de “Mais” está na branch local `codex/menu-mais-174`, sobre `d3ed5e98`. Configuração do caso abre a seção de configuração atual ou a primeira disponível. Suas seções ficam na lateral e, no celular, em um seletor recolhível. As abas que não cabem ficam no grupo “Seções da ficha” e os demais grupos abrem um de cada vez. O ajuste de foco interno do WebKit vem de `40d579ad`.

A primeira revisão de `d8a1b985` apontou perda de foco ao recolher a aba e aceitação de painel ainda em carregamento ou falha na matriz. A correção devolve o foco a Mais, e as provas exigem conteúdo pronto de cada seção. A regressão focal passou após reproduzir foco no corpo da página. A fixture de Execução e relatórios passou a responder ao POST de reconciliação, com 66 focais aprovados. A nova revisão e os cliques em navegador aguardam a janela da coordenação, que já verificou a inicialização da cópia isolada do WebKit. [Relatório](../../../reports/francescapp-menu-mais/relatorio.md)

A janela única do slot 3 testou a composição `34e7501d`. Tarefas → Rede passou na base WebKit e na composição em ambos os motores, sem reproduzir a falha original neste host. Cada motor aprovou 11 de 15 casos no candidato. Os quatro casos de cada matriz pararam no marcador de Pendências incompatível com o estado fictício, deixando os passos seguintes sem prova. A cópia isolada do WebKit foi removida. [Resultado e evidências](../../../reports/francescapp-menu-mais/relatorio.md#resultado-da-janela-de-navegador-no-slot-3)

A preparação da nova janela corrige somente a expectativa da fixture de Pendências, conserva os resultados de todos os passos da matriz e acrescenta um controle de foco durante um clique real para comparar o mecanismo na base e no candidato. Os 66 focais passaram. Após a revisão, as etapas agora aguardam os timeouts próprios e fecham a página antes da seguinte. A execução agrupada inclui o controle de falha com Mais aberto e aguarda nova revisão e liberação da vaga. A cópia isolada do WebKit está preparada.

A janela de `76499caf` terminou com 13/17 em Chromium e 13/17 em WebKit. Os gestos naturais passaram também na base. No controle de foco durante o clique, a base fechou o menu sem entregar o clique a Rede e o candidato preservou o clique nos dois motores. O isolamento e a Visão passaram. A matriz percorreu todos os destinos e agregou duas divergências de expectativa, em Orientações e no hash de uma recusa com Tarefas já aberta. A cópia isolada utilizada foi removida. [Resultado e comandos](../../../reports/francescapp-menu-mais/relatorio.md#resultado-da-janela-da-matriz-isolada)

A revisão dos traces confirmou que as recusas com a ficha aberta preservam Tarefas. A única sem aviso era Complexidade e responsável, pois `gestao-caso` faltava na lista de seções conhecidas. O ID foi registrado e uma regressão da ficha cobre o aviso e a preservação do painel. A matriz também foi ajustada ao texto observado em Orientações. A validação em navegador aguarda nova liberação.

O gate amplo de `f15aacc7` expôs seletores desatualizados para Cadastro no Vitest e para Anamnese, Plano e Diário no Playwright. Os dois casos de Cadastro passaram na base isolada e os três casos do arquivo passaram após a adaptação na composição. Os três Playwright foram ajustados ao caminho responsivo e aguardam comparação focal, selação do SHA e revisão nas condições descritas no [relatório](../../../reports/francescapp-menu-mais/relatorio.md#classificação-do-gate-amplo-e-adaptação-dos-testes).
