# Estado — redesign-experiencia-francescato

## Revisão de conteúdo e ações · PR #170

Lucas reabriu o aceite de Home e navegação no SHA `efcf365`. Os originais definem o conteúdo de cada painel e o destino de cada ação, além da composição. O recorte autorizado é HN.3–HN.4, com inventário de todas as telas e implementação da Home e da navegação. A apresentação anterior abaixo registra a versão que recebeu esse feedback. Casos, Detalhe, Portal e Turno continuarão em entregas separadas. Qualquer capacidade ausente vai para o backlog do dono.

## Home e navegação após a publicação da fatia 1

A main incorporou o #150 em `6743aee9`, o #149 foi fechado e a coordenação confirmou a publicação. A próxima entrega abrange HN.1 e HN.2 do [plano por tela](https://github.com/Trivia-Growth/Francescapp/pull/150#issuecomment-7345059955). A coordenação reservou a casca e as ligações de navegação a um executor Sol e o roteiro de navegador, medições e comparativos a outro. O alcance proposto da busca é o conjunto de destinos já permitidos. O aceite visual e desse alcance ocorre no PR desta tela.

### Entrega ao dono · Home e navegação

HN.1 e HN.2 estão implementadas no [draft #170](https://github.com/Trivia-Growth/Francescapp/pull/170). No desktop, o campo de destinos e o banner começam no mesmo eixo. No celular, a lupa de 44 px abre a busca sem ocupar a faixa da primeira ação da fila. A lateral e Mais mostram Consultar documentos e a Agenda nos contextos elegíveis. A família mantém a navegação própria.

O [relatório comparável e o roteiro para Lucas](../../../docs/auditoria-visual-2026-12/evidencias-home-navegacao/README.md) trazem R8/R9, R7/R6, perfis fictícios e 78 contextos de navegador em cada um dos builds `6743aee9` e `ebbc8e77`. Em 22 etapas, abrir, filtrar e fechar destinos gerou zero pedidos. Sob 300 ms por chamada, a mediana móvel de Casos frio aumentou 35,8 ms em três amostras e o retorno chegou a 78,4 ms com a mesma contagem de GETs. A primeira pessoa da fila ainda exige rolagem em 320 px, como na base.

Os eixos Spec e Padrões encontraram problemas de contexto e foco. Em `7b2916c`, Pessoas acompanhadas continua como área global da Ficha, o cadastro abre na lista visível, a confirmação de descarte preserva ou transfere o foco, a desconexão de Agenda respeita a rota consumidora e repetir a seção corrente mantém rascunho e histórico. O executor confirmou quatro falhas na base, um controle positivo e 26 Playwright focais aprovados após as correções. As provas locais usam fixtures. A descrição do PR identifica o SHA selado e a execução final de navegador. Próximo passo: Lucas testar a busca de destinos e decidir sobre o cabeçalho e os menus antes da entrega da tabela de Pessoas.

A repetição visual em `7b2916c` confirmou as seis chegadas idênticas às de `ebbc8e77` e zero pedidos durante as 22 etapas da busca. Na última correção de SC-VIS-020-D, mudar efetivamente de seção pela busca ou por Mais foca o título da Ficha. Cinco testes de navegador passaram no recorte de foco, incluindo 390 e 1440 px, cancelamento, preservação da seção corrente e teclado das abas.

## Aceite da fatia 1 em 02/12

Lucas aprovou a direção visual e aceitou a entrada fria próxima de 950 ms para esta entrega. A coordenação confirmou a aplicação em produção da migration `20261202170000` e o merge do #162 em `9fd68ed4`. O #150 passou a apontar para a main, com os commits de especificação do #149 incluídos. O resultado da verificação e o SHA selado de integração constam no [PR #150](https://github.com/Trivia-Growth/Francescapp/pull/150). A coordenação fará o merge e fechará o #149. O passo seguinte é apresentar o plano por tela com os ajustes de cabeçalho, navegação lateral, busca e tabela de pessoas, além da otimização da entrada fria. Cada nova fatia visual depende do aceite do dono.

## Histórico da apresentação da fatia 1 ajustada em 02/12

O [draft #150](https://github.com/Trivia-Growth/Francescapp/pull/150) contempla Home → Casos → Ficha → mesma lista. A main com o #163 desativou o Impeccable, e a branch incorporou a main até `f62fd71` por merge normal. O servidor do [#162](https://github.com/Trivia-Growth/Francescapp/pull/162) foi integrado em `d781cef` após revisão independente. A apresentação aguarda a decisão de Lucas sobre fidelidade visual e latência fria. As próximas telas e a aplicação remota da migration `20261202170000` aguardam autorização.

- **Composição.** Cormorant Garamond e DM Sans locais foram verificadas no Chromium. Os comparativos de R4, R8, R6/R7 e R9/R13 mostram equipe e família nas duas larguras. A última iteração ajustou a quebra de “Meu acompanhamento” a 320 e 390 px e confirmou o foco e os alvos de 44 px. [Painéis lado a lado e roteiro para o dono](../../../docs/auditoria-visual-2026-12/evidencias-fatia-1/revisao-visual/README.md).
- **Consumo e desempenho.** A matriz em `2631bd1` terminou com código 0, com 35 interações e seis jornadas manuais aprovadas. Com agenda lenta foi possível abrir a ficha antes da resposta. O clique aproveitou a leitura em voo, e a volta à página e ao filtro restaurou foco e rolagem. Em 18/18 amostras frias, a linha apareceu em até 17,2 ms depois do fim da resposta da página. Sob 300 ms por chamada, Casos levou 927–990 ms no celular e 924–974 ms no desktop, acima da referência de 720–725 ms. A recarga confirma o perfil antes da primeira consulta protegida. No celular, o retorno quente levou 45–63 ms. O build `5a8a616` repetiu a jornada com as mesmas contagens e oito imagens idênticas. [Amostras e orçamento de chamadas](../../../docs/auditoria-visual-2026-12/evidencias-fatia-1/revisao-visual/README.md).
- **Autorização.** O laboratório conectou a UI a Auth em Deno, aos handlers Netlify em processo e ao PostgreSQL local. Em `2631bd1`, a mesma sessão permaneceu ativa depois da revogação, a ficha saiu, o total passou de 27 para 26 e o GET direto de vínculo retornou 403. Família dedicada e gerenciada fizeram zero tentativas de consultar rotas de equipe. As duas suítes SQL passaram com a mesma árvore de servidor em `d686d0e`. A pilha descartável foi encerrada. [Prova conectada](../../../docs/auditoria-visual-2026-12/evidencias-fatia-1/autorizacao-integrada/README.md).
- **Revisão.** Os dois eixos identificaram e conferiram correções da barra Mais, filtros e fila de atenção, recarga familiar, foco no retry e descarte das leituras da seção e da Visão em 403. As quatro reconfirmações passaram a cancelar o transporte. O retorno pelo painel corrigiu em 390 px o desvio de 106 para 0 px e respeitou a rolagem manual. Em `5a8a616`, 14 testes focais confirmaram prazo pelo horário do servidor e reconciliação sem `Date`. Os três Playwright da Carteira passaram após o ajuste da busca a 44 px. O resultado do gate e o selo do SHA publicado constam no draft quando o comando termina.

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
