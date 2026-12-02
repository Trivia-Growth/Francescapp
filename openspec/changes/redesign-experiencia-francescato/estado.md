# Estado — redesign-experiencia-francescato

## Ajustes solicitados em 02/12

O draft #150 incorporou a desativação do Impeccable do #163 e a main até `f62fd71` por merges normais. Em 02/12 a coordenação confirmou a revisão independente do #162 em `d781cef` e autorizou seu consumo na fatia 1. O build integrado em `d7ba4ee` consulta o servidor revisado para o resumo da Home/Casos e a revalidação do vínculo da equipe. A revisão dos componentes, a matriz de navegador e o gate do conjunto estão em andamento. A migration `20261202170000` e o merge aguardam autorização do dono. [Backend, perfis, revogação, provas locais e revisão](https://github.com/Trivia-Growth/Francescapp/pull/162).

A tarefa 1.8 já tem a casca e os painéis refinados em Chromium. Com dados fictícios no build anterior à integração das rotas novas, em 390 px a assinatura ficou centrada em x=195, a primeira linha de Casos em y=269 e a primeira ação da fila em y=568. A prova de produção da gaveta registrou zero violações inesperadas de CSP, confirmou contenção e retorno de foco e exercitou 19 seções e 13 áreas. A aprovação visual vai usar as capturas e medidas com os novos indicadores já integrados.

A suíte SQL `scripts/testar-leituras-carteira-redesign-local.sh` passou no checkout integrado em PostgreSQL descartável (1/1, 17 s). O ensaio restaurou o snapshot local, confirmou o inventário e aplicou as migrations na ordem da main, inclusive `20261202170000`. Com os dois consumidores ligados, 77 testes focais de integração e 19 de componentes passaram nos checkouts de execução. Na composição da UI com fixture, a linha profissional a 390 px saiu aos 384 ms com Agenda e resumo retidos até 1.549 e 1.567 ms. O navegador encontrou a primeira linha a 255 px no perfil profissional e a 269 px no administrativo.

A revisão de especificação de `2ada47c...d7ba4ee` identificou a falta de Mais na barra móvel, do recorte ativo visível e da fila de atenção no painel de R4. Estes três ajustes seguem em execução. Em `08255a9`, o período válido do resumo passou a prevalecer quando relógio do aparelho e servidor indicam semanas diferentes. O atalho familiar passou a apresentar “Ver plano” para a seção de leitura. Três testes focais passaram para esses dois ajustes.

No laboratório conectado em `d7ba4ee`, o Chromium acessou a Ficha da equipe e a mesma sessão permaneceu válida após revogar o caso. A Ficha saiu da tela, o total caiu de 27 para 26 e a consulta direta de vínculo retornou 403. A Família de acesso dedicado consultou somente rotas familiares. Na recarga de uma sessão familiar gerenciada, o navegador iniciou duas leituras de equipe antes de confirmar o perfil e a asserção de zero chamadas falhou. A correção e a repetição da prova seguem pendentes. [Prova conectada](../../../docs/auditoria-visual-2026-12/evidencias-fatia-1/autorizacao-integrada/README.md).

A matriz preliminar no mesmo SHA registrou 78 contextos e 154 fases. As 33 interações e seis jornadas manuais passaram. O processo da matriz saiu com 143 após gravar a última medição. O roteiro de aprovação será repetido no build corrigido. [Amostras e comparação com a base](../../../docs/auditoria-visual-2026-12/evidencias-fatia-1/revisao-visual/d7ba4ee/README.md).

A restauração em `57d681e` passou a esperar a confirmação do perfil da sessão antes dos GETs da rota. Passaram 47 Vitest focais, incluindo famílias em acesso dedicado, interno e Google nas três rotas. A repetição do laboratório conectado foi solicitada no build `d686d0e`.

Em `53ef2b3`, a barra inferior de equipe e Família recuperou Mais, o recorte da busca ficou visível a 390 px, a Carteira passou a mostrar os motivos de atenção presentes na página e o foco da repetição do resumo passou ao título do painel. Na volta por esse novo atalho sob agenda lenta, o foco foi restaurado, mas o scroll da amostra profissional diferiu em 106 px. A correção e a amostra de retorno estão em andamento.

A revisão de Padrões identificou retenção de conteúdo de seção recusada e quatro reconfirmações sem cancelamento do transporte. Em `ba9e2e6`, 19 testes focais passaram com cancelamento, descarte da consulta da seção e de sua projeção na Visão após 403, retorno com GET retido e resposta tardia. A semana do servidor com relógio de aparelho adiantado segue em revisão.

A repetição conectada em `d686d0e` passou no SQL (2/2), no HTTP e no Chromium. A sessão da equipe usou a rota de sessão via rewrite assinado para Auth em Deno. Após a revogação, a mesma sessão permaneceu 200, a ficha saiu, o resumo foi de 27 para 26 e o vínculo passou a 403. Nas duas entradas de Família, inclusive na recarga da conta gerenciada, o navegador registrou zero tentativas de consultar a Carteira de equipe, resumo ou vínculo. A pilha foi encerrada. [Método, contas e resultados](../../../docs/auditoria-visual-2026-12/evidencias-fatia-1/autorizacao-integrada/README.md).

O retorno pelo painel de atenção em `2631bd1` preservou a posição da página e do atalho em 390 px depois que a Agenda terminou. Na amostra profissional o scroll voltou a 783 px e o atalho a y=392, com zero leitura adicional. A rolagem manual cancela o ajuste. A revisão de Spec confirmou Mais, recorte ativo e painel R4.

Em `5a8a616`, o horário HTTP do servidor define a expiração do intervalo semanal. A estimativa do aparelho apenas solicita uma nova leitura. Quando faltam cabeçalho e referência compatível, o painel ativo reconcilia o resumo a cada cinco minutos até poder agendar a virada. Os 14 testes focais passaram, inclusive para o servidor ainda no domingo quando o aparelho cruza a segunda-feira, retorno com cache, 503 e resposta antiga. A matriz e o gate da apresentação seguem pendentes.

## Evidência da primeira apresentação

O [draft #150](https://github.com/Trivia-Growth/Francescapp/pull/150) entregou o percurso Home → Casos → Ficha → mesma lista em `6d431fb`. O gate daquele SHA aprovou 807 Vitest e 168 Playwright, com quatro cenários opcionais pulados. O desvio residual de publicação da tarefa 1.7 segue sob medição. O aceite visual foi reaberto pelo dono.

- [Roteiro manual, capturas, medições e limites da primeira apresentação](../../../docs/auditoria-visual-2026-12/evidencias-fatia-1/integrada-final/README.md).
- [Negativas e revogação no servidor e no banco locais](../../../docs/auditoria-visual-2026-12/evidencias-fatia-1/autorizacao/README.md).

## Entrega de planejamento

Branch de specs `codex/specs-redesign-francescato`, criada diretamente de `origin/main` em `904498ba45aff3cdde73c0c97c81c4552dee71ef`. Esta versão consolida o estudo do [draft #143](https://github.com/Trivia-Growth/Francescapp/pull/143), preserva os IDs VIS-019 a VIS-033 e acrescenta VIS-034 e VIS-035. O executor usa a presente branch como fonte única para as specs do redesign até sua integração à main.

O solicitante aprovou a composição da [Home](../../../docs/auditoria-visual-2026-12/home.html), com a poltrona e a marca oficial, e a composição de [Casos](../../../docs/auditoria-visual-2026-12/casos.html) com os ajustes de conteúdo no [inventário](inventario-de-informacoes.md). Os 13 originais estão disponíveis offline no [gabarito](../../../docs/auditoria-visual-2026-12/gabarito-visual.html). As telas de estudo usam dados fictícios.

## Evidência disponível

- A [auditoria](../../../docs/auditoria-visual-2026-12/INSPECAO-UX-FRONTEND.md) mediu a aplicação local em `bea442a`. Sob atraso seletivo em 390 px, a Carteira aguardou cerca de 653 ms após receber a página e a Home aguardou cerca de 844 ms após receber a fila. A inspeção de código da nova base confirmou as dependências de publicação. O [contrato por rota](consumo-e-desempenho.md) pede repetição sob o transporte da base de implementação.
- Matrizes e cenários revisados contra contratos de cadastro, tarefas, agenda, encaminhamentos e sinais. A antecipação do destino deve respeitar a autorização e aproveitar pedidos em voo. A leitura agregada proposta ainda precisa de implementação e prova no servidor e no banco.
- Conferência documental desta entrega: `openspec validate redesign-experiencia-francescato --strict` passou. OpenSpec indica planejamento completo. Foram verificados 17 requisitos, 48 cenários únicos com menção nas 18 tarefas abertas, todos os destinos Markdown locais e 13 referências por SHA-256. Os tempos históricos e os ensaios de protótipo não comprovam desempenho, conexão ou permissões da futura interface.

## Passagem original do planejamento

Executar **somente a fatia 1** pelo [prompt do executor](prompt-de-execucao.md) e [tasks.md](tasks.md). Demonstrar Home, Casos, abertura da ficha existente e retorno à lista, com comparativo visual, medição fria/quente, falha auxiliar e negativa de acesso. Atualizar este estado a cada tarefa concluída.

Produto e implementação ainda precisam validar as telas seguintes em suas próprias fatias. Permanecem condicionais as fontes por audiência, os materiais finais de marketing e qualquer ampliação de contrato fora da leitura agregada descrita. O teste em aparelho e a validação operacional em ambiente autorizado pertencem à implementação.

## Fatia 1 em implementação

Base das specs e do build medido em e58d260. O ensaio de 1.1 registrou 70 execuções locais com transporte fictício e oito capturas. Com agenda lenta a lista profissional ficou disponível antes da agenda. O resumo da Home e as sondagens administrativas seguraram a primeira ação por cerca de 1,01 s. O retorno quente conservou busca, foco e rolagem em 18 amostras, com zero chamadas HTTP. [Matriz, comandos e limites](../../../docs/auditoria-visual-2026-12/evidencias-fatia-1/base/README.md).

Próximo passo após confirmação do #146 na main: integrar a base aprovada e iniciar casca, Home e Casos. Rótulos, implementação integrada, comparação posterior e provas de autorização e revogação seguem pendentes.

A main com o #146 (407d641) foi integrada em 278ea19. Casca, Home/Casos e carregamento estão em implementação. A coordenação adiou a tarefa 1.6 para uma frente própria de backend. Totais integrais, cadastros na semana civil, distribuição administrativa e casos distintos com retorno pendente exigem uma nova leitura agregada HTTP e SQL com revisão de autorização. Nesta fatia, a tabela apresenta Pessoa acompanhada, Motivo de atenção e agenda elegível conforme a audiência. Os indicadores integrais ficam pendentes, sem cálculo no cliente sobre a página.

Componentes de 1.3 e 1.4 integrados a partir de aa0a054. O executor rodou verificar:rapido e 14 testes de componente. Na montagem isolada de 390 × 844, a linha de Casos começou a 274 px e a primeira ação da fila da Home a 570 px. A integração em main.ts e as medidas na casca final permanecem abertas. Foi solicitada uma segunda linha de base sobre a main 407d641, com #136 e #146.

Casca de 1.2 integrada a partir de 4c9ed1c. Verificação rápida e 31 casos de componente confirmados pelo executor, incluindo orientação familiar por vínculos e navegação com teclado. Em Chromium com fixtures, 320–1672 px sem estouro horizontal nas seis larguras exercitadas. A reprodução visual isolada usou Vite em desenvolvimento com CSP contornada e service worker bloqueado. A prova no build integrado e a ligação de entradaFamiliar/caso seguem pendentes.

Navegação integrada a partir de af683ae e 7e1d021. Nos testes de integração locais com transporte fictício, o executor confirmou fila e lista independentes de fontes auxiliares, uma leitura de agenda entre Home e Casos, reaproveitamento no toque e foco, descarte de resposta tardia, retorno ao recorte e entrada familiar com zero, um e vários vínculos. Verificação rápida passou em Node 22.23.5. A medição no navegador, as provas no servidor/banco e a revisão independente seguem em execução ou pendentes.

Linha de base substituída para comparação pela [medição após #146](../../../docs/auditoria-visual-2026-12/evidencias-fatia-1/base-407d641/README.md): 74 contextos e oito capturas sobre 278ea19. Com 300 ms e 390 px, a lista fria da base foi acionável em 641–651 ms. A base já publicou a lista antes das sondagens e restaurou o recorte com zero HTTP; houve desvio de 8 px no retorno móvel filtrado. A primeira verificação do código integrado apontou falhas em jornadas existentes (incluindo Ficha, Plano e Anamnese); diagnóstico e correção em andamento, sem selo de aprovação.

[Autorização local](../../../docs/auditoria-visual-2026-12/evidencias-fatia-1/autorizacao/README.md): 32 respostas HTTP com handlers reais em loopback, Auth local e banco descartável, sete suítes oficiais SQL/RLS e 16 testes com fixture. O mesmo cookie recebeu negativa no caso revogado e a Carteira familiar com dois vínculos conservou o outro. Nessa prova, a revogação foi aplicada no banco; navegador e OAuth externo ficaram fora da execução.

[Medição da primeira integração](../../../docs/auditoria-visual-2026-12/evidencias-fatia-1/integrada/README.md): 74 contextos e 148 fases. Casos abriu a Ficha antes de a agenda responder e o toque direto compartilhou o GET em voo. Na volta à página 2, foco, filtro, busca e rolagem foram preservados a 390 e 1440 px. No entanto, o toque após abandonar uma pré-carga disparou dois GETs no celular. A asserção permaneceu ativa e o modo de interações saiu com código 1. Correções da sequência móvel, cabeçalho e achados dos dois eixos de revisão pendentes. As negativas desse roteiro usaram transporte fictício; as provas locais de HTTP e RLS constam em evidência separada.

Correções dos componentes para SC-VIS-034-C e para o cabeçalho móvel recebidas em 2177c52. Os 15 testes focais passaram para projeção administrativa, link de Pendências e foco, cabeçalho e busca única. A medida de primeira dobra e a ligação final em main.ts serão verificadas depois das correções de navegação. A primeira rodada de verificar:pr encerrou com falhas em Vitest e Playwright; não gerou selo.

A prova Playwright de Cadastro familiar passou isoladamente após a fixture fornecer a lista com um vínculo. O cenário verificou a URL da seção Dados e preservou as negativas para Cadastro, Acesso da família e consultas de equipe. A mudança do teste não altera a autorização.

Correções pós-revisão integradas até e3eebc5 da frente de navegação. A revalidação usa prova autorizada independente do filtro, preserva rascunho e mantém moldura neutra quando falta confirmação. O painel da Agenda acompanha desconexão e descarte. O retorno recupera a origem na Home ou em Casos, incluindo motivo de atenção. O executor confirmou verificar:rapido, 88 testes Vitest e 81 Playwright afetados com fixtures e trava local. A verificação sobre o HEAD integrado e a reexecução da interação móvel são os próximos passos.

A revisão de ad6440a identificou dependência de módulos opcionais na revalidação. A coordenação aprovou usar apenas a Carteira ou a seção em uso, preservando o rascunho oculto enquanto o resultado for inconclusivo. Decisão registrada em 1.5; correção e prova pendentes.

Banco completo do seletor oficial em ceca06d: 147 executadas, 146 aprovadas, uma falha esperada na cadeia cronológica de migrations, três excluídas pelo seletor; restauração do snapshot de esquema aprovada. Nenhuma mudança de backend ou banco nesta fatia. Comando e limites registrados na evidência de autorização.

[Matriz sobre ad6440a](../../../docs/auditoria-visual-2026-12/evidencias-fatia-1/integrada-final/README.md): 74 contextos, 148 fases e 13 ensaios de interação passaram. Em 390 px, linha em y=279–281, acionável antes da agenda; toque após abandono fez somente um GET de sucesso. Volta paginada conservou foco e rolagem com diferença zero. Com 300 ms por chamada, Casos frio levou 680–883 ms no celular e 625–645 ms no desktop. A publicação móvel após a resposta chegou a 119 ms em algumas amostras. A prova posterior ao ajuste de revalidação permanece pendente.

Modo manual em loopback integrado: profissional e administrador fictícios, com passos para abrir a Ficha e voltar à busca, negativa e opção de túnel SSH. O executor verificou os dois percursos no Chromium e smoke de 390/1440 px. O primeiro verificar:ativacao passou pelo build e parou na prova Trusted Types: a espera procurou uma mensagem do controle legado oculto. Correção e repetição da prova de segurança pendentes.

A prova Trusted Types passou no build em loopback após apontar para o alerta de Casos e seu comando Tentar novamente. O navegador bloqueou a sonda, recusou uma resposta inválida, recuperou pela ação visível e percorreu 19 seções e 13 áreas sem violações inesperadas de CSP.

Decisão de revalidação implementada até 0ac7d67: sem consulta lateral para provar vínculo, espera neutra recuperável e rascunho oculto enquanto a evidência é insuficiente. Um profissional fora da página consultada, em seção cuja leitura não comprova vínculo (como Plano), pode usar Tentar novamente ou Voltar. Documentos abre a seleção de caso; o catálogo administrativo é independente dos filtros e escritas confirmadas nas fontes do sinal invalidam a Carteira. A frente confirmou verificar:rapido, 57 Vitest e seis Playwright focais com fixtures. Revisão final, medição deste build e selo pendentes.

Ajustes restantes da revisão integrados de f792881 e 729a2cc. O executor confirmou 17 Vitest, três Playwright e verificar:rapido. Em Administração, a revalidação confirmou a Carteira sem GET individual de Edição mesmo com o módulo desligado. Falhas transitórias de sessão ou vínculo familiar preservaram rascunhos ocultos; revogação familiar confirmada os descartou. O seletor de Documentos fez zero chamadas de Agenda ao abrir e na volta. Fora da página consultada, sem uma seção que prove acesso, Administração e Profissional mantêm espera recuperável. Prova integrada do HEAD pendente.

Matriz em f0418e7 atualizada com Documentos e roteiro manual. Em 300 ms de latência por chamada, o retorno quente ocorreu em 45–63 ms no celular e 30–56 ms no desktop. Quatro amostras excederam 100 ms desde o fim da resposta até a primeira linha: duas de nove por largura, chegando a 138,2 ms. Todas as amostras originais preservadas; diagnóstico específico em andamento. A supressão de Agenda no seletor veio em commit posterior e tem prova focal própria.

O diagnóstico encontrou um segundo render da Carteira no finally, com custo medido de 1,4–2,0 ms. Sua remoção preservou autorização, retorno e acionamento com agenda lenta. Na prova comparável com três amostras por latência e largura, o intervalo do fim do corpo à primeira linha móvel passou de 53,7/76,5/122,2 ms para 58,9/75,9/116,6 ms (mínima/mediana/máxima). Uma das nove amostras móveis excedeu a meta de 100 ms; em desktop, nenhuma das nove excedeu. Na cauda móvel medida, leitor/JSON tomou 63,4 ms e o intervalo do commit à observação da linha tomou 40,5 ms. As medições não isolam uma causa única para esses intervalos. A comprovação da meta em todas as amostras continua aberta em 1.7.

No build 8a5694e, 13 interações, quatro jornadas manuais e 15 comparações de captura passaram. A primeira rodada do gate teve 806 Vitest aprovados e uma falha na fixture de revogação familiar; 168 Playwright passaram e quatro cenários foram pulados. O teste corrigido passou isoladamente: a Carteira deixou de devolver o caso revogado, a Ficha e seu rascunho foram removidos e a sessão continuou na Carteira. O ajuste é restrito ao teste.

Primeira iteração de Home/Casos (f4554c6): a comparação R8/R4 e os recortes móveis apontaram desalinhamento da busca e contraste de 4,15:1 nas iniciais e horários. Após correção, o axe não apontou violações de contraste nas duas regiões. A linha móvel começou em 267 px no roteiro, com a fila na primeira dobra; passaram seis testes de Home e 13 interações Chromium. A sessão não oferece nome confirmado e a saudação usa “Que bom ver você!”. As capturas desta etapa ainda usaram a casca e fontes anteriores.
