# Francescapp · Caderno de teste de domingo, 07/12/2026

**Quem testa:** Lucas (dono) e Edilaine (dona e Administradora).
**Onde:** produção, só com dados fictícios marcados **[TESTE]**.
**Base deste caderno:** a main em 05/12/2026 (`65917603`), os PRs abertos nessa data e as decisões do dono de 04/12.
**Versão publicada** __________  **Data** __________  **Quem executou** __________

> Como ler. Cada caso tem **Objetivo**, **Passos**, **Esperado** e **Não pode** (o que a pessoa NÃO pode ver ou fazer). Anote o resultado na planilha do fim do caderno.

---

## 0 · Antes de começar: o que está pronto e o que depende de PR

Cada caso tem uma etiqueta de prontidão. **Confira a etiqueta antes de testar.**

| Etiqueta | Significa |
|---|---|
| **[MAIN]** | O código já está na main em 05/12. Só aparece em produção se a publicação (deploy) e as migrations remotas forem autorizadas e feitas. |
| **[PR #n]** | Só existe se o PR entrar na main até **sábado à noite (06/12)** e for publicado. Se não entrar, o caso fica **"Não testável"**, e isso **não** é falha. |
| **[SE ENTRAR]** | O PR ainda é rascunho. Provável que fique para depois de domingo. |

### 0.1 · O que cada frente entrega e de que PR depende

| Frente | Casos | Situação em 05/12 | Etiqueta |
|---|---|---|---|
| J1 Lateral por perfil e menus honestos | ADM-05, PRO-06, FIN-01 | Na main (#217) | [MAIN] |
| J3 Central, regra de atenção, carga por CM, retorno à família (+B1, B2) | ADM-01 a ADM-04 | Na main (#220) | [MAIN] |
| J2 Agenda da operação (leitura) | ADM-06, CM-09, PRO-05 | Na main (#214) | [MAIN] |
| D5 Leitura do caso inteiro pela Administradora, com auditoria | ADM-07 | Na main (#215) | [MAIN] |
| Financeiro como perfil de conta próprio | ADM-08, FIN-01 a FIN-04, FIN-09 | Na main (#219) | [MAIN] |
| J8 Avisos da família no app | FAM-02, FAM-03, FAM-06 | Na main (#222) | [MAIN] |
| J9 Revisão do plano de cuidado | CM-05, FAM-03 | Na main (#223) | [MAIN] |
| J15 + J16 App instalável e tom por perfil | TRA-01 a TRA-03, FAM-08 | Na main (#227) | [MAIN] |
| J4a Meus casos do CM e Gestão do caso | CM-01, CM-02, ADM-10 | PR #228 aberto, com checagens falhando | [PR #228] |
| J4b Equipe do caso gerida pelo CM | CM-03, ADM-10 | PR #231 aberto | [PR #231] |
| J10 Hoje do Profissional e registro rápido | PRO-01 a PRO-04 | PR #229 aberto, com conflito e checagens falhando | [PR #229] |
| J12a Contrato, cobranças e recebimentos | FIN-05, FIN-06, FIN-08 | PR #230 aberto, com checagens falhando | [PR #230] |
| J5 + J6 Compromissos do caso e remarcação | CM-06, CM-07, PRO-05 (parte), FAM-04, FAM-05 | PR #233 aberto, com conflito e checagens falhando | [PR #233] |
| J14 Busca global | TRA-05 | PR #235 rascunho | [SE ENTRAR] |
| J12b Notas fiscais com anexo | FIN-07 | PR #241 rascunho | [SE ENTRAR] |
| B3 + B5 Contatos e complexidade, B6 Modelos de plano | (sem casos neste caderno) | PRs #236 e #237 rascunho | Fora de domingo |
| UI A, B e C' (confirmação "Salvo", transições, impacto visual) | TRA-04 (só observação) | PRs #238, #239 e #240 rascunho | [SE ENTRAR] |

**Não existe ainda e não deve ser testado:** relatório mensal por IA (J11), tour guiado (J13), repasse por sessão (J12c), transição de cuidado, consentimentos, painel de resultados. Se alguém procurar, registre "não existe", não "falha".

### 0.2 · Pré-requisitos de publicação (só o Lucas, com autorização explícita)

Merge, deploy, migration remota e segredos exigem autorização do Lucas. Este caderno **não** faz nada disso. Antes de domingo, confirme:

1. A main com os PRs acima foi **publicada** e as **migrations remotas** correspondentes foram aplicadas. Anote a versão publicada no topo.
2. Os PRs #220, #222, #223, #219, #214 e #215 trazem migrations próprias. Sem elas, as telas abrem vazias ou com erro. Isso seria falha de publicação, não do produto.
3. O PR #233 (compromissos) exige as variáveis de assinatura das cinco rotas novas no ambiente de produção e o interruptor **Compromissos do caso** ligado em Configuração. Sem isso, os casos CM-06, CM-07 e FAM-04/05 não rodam.
4. O PR #241 (notas fiscais) exige a raiz fiscal em produção.
5. Segundo o estado da fatia, o **convite à família pelo app está desligado** (trava fixa no código). Veja o item 1.3.

---

## 1 · Preparação

### 1.1 · Contas necessárias, uma por perfil

Regra: **uma conta por perfil, nunca a mesma pessoa em dois perfis na mesma sessão.** Para cada perfil, use uma janela anônima ou um navegador diferente.

| Perfil | Quem usa | Como entra | Observação |
|---|---|---|---|
| **Administradora** | Edilaine | Google Workspace (a conta real dela) | É a dona. Já existe. |
| **Case Manager (CM)** | Lucas | Google, conta própria de teste | É um **Profissional** que o caso aponta como responsável. Convite pela Equipe, perfil Profissional. |
| **Profissional** | Lucas | Google, outra conta de teste | Com vínculo ao caso [TESTE] A, sem vínculo ao caso B. |
| **Financeiro** | Lucas | Google, outra conta de teste | Convite pela Equipe com o perfil **Financeiro**. Sem vínculo com caso nenhum. Login por senha não existe para essa conta. |
| **Família** | Lucas | E-mail e senha | Veja o item 1.3. |

Conclusão prática: Lucas precisa de **quatro endereços Google** que ele controle (CM, Profissional, Financeiro e um reserva). Não use o e-mail pessoal de ninguém da equipe real. Se precisar de endereços, crie contas Google de teste do domínio da empresa.

> **A confirmar com o Lucas antes de domingo:** a lista de e-mails de teste e quem controla cada um. Escreva aqui: CM ____ · Profissional ____ · Financeiro ____ · Família ____.

### 1.2 · Dados de teste (todos com [TESTE] no nome)

Crie estes casos em **Novo caso**, com nomes inventados. **Nenhum dado real de paciente**, nem foto, nem documento real, nem áudio de pessoa real.

| Caso | Para que serve | Responsável (CM) | Equipe com vínculo | Família com acesso |
|---|---|---|---|---|
| **[TESTE] Gabriel** | Caso principal: quase tudo é testado nele | CM | Profissional e CM | Sim |
| **[TESTE] Marina** | Caso "de outro": prova que quem não tem vínculo não vê | Ninguém, ou a própria Administradora | Só a Administradora | Não |
| **[TESTE] Otávio** | Caso quieto: prova que caso sem problema **não** aparece em atenção | CM | Só o Profissional (atua, não é responsável pelo caso) | Não |

Se faltar a opção de colocar o Profissional como "atua, não responsável", pule o Otávio e registre como "não testável".

Monte em seguida:

1. **Vínculos:** Gabriel recebe CM (responsável) e Profissional. Marina não recebe nenhum dos dois. O Financeiro não recebe vínculo em caso algum (não deve ser possível).
2. **Plano:** em Gabriel, crie um plano de cuidado com 2 objetivos fictícios.
3. **Escala:** em Gabriel, crie 1 turno para hoje e 1 turno para amanhã para o Profissional.
4. **Diário:** o Profissional registra 1 evolução; a família registra 1 relato (veja FAM-06). Deixe **um relato da família sem resposta** para a Central.
5. **Pendência:** em Marina, crie 1 pendência com prazo vencido, **se a tela aceitar prazo passado**. Se não aceitar, registre "não testável hoje" no ADM-02.
6. **Financeiro:** o Profissional precisa de **valor por turno** cadastrado e **um turno encerrado** (para a apuração e para o avulso sugerido). O Financeiro pode lançar uma despesa de teste com um comprovante fictício (PDF de uma página escrito "TESTE").
7. **Documento:** publique 1 documento fictício à família em Gabriel e deixe 1 documento **interno** sem publicar.

### 1.3 · Conta da família: ponto aberto

O fluxo previsto é: a Administradora (ou o CM) cadastra a família e a pessoa recebe um primeiro link de acesso para criar a senha. **O convite familiar pelo app está desligado no código** (`integracaoComprovada = false`) e a tela de Acesso da família mostra "indisponível". Opções, a decidir pelo Lucas:

- **A.** Criar a conta da família direto no painel do Supabase e vincular a Gabriel. Exige acesso administrativo e autorização do Lucas.
- **B.** Se a família já tiver vínculo gerenciado em produção, usar esse.
- **C.** Sem conta da família, os casos FAM-xx ficam "Bloqueado" e o resto do caderno segue.

Registre aqui a opção escolhida: ______

### 1.4 · Ordem sugerida do domingo (cerca de 3 horas)

1. **Hora 1, Edilaine:** ADM-01 a ADM-09 (Central, atenção, Agenda, leitura do caso).
2. **Hora 1, Lucas ao mesmo tempo:** CM e Profissional (CM-xx, PRO-xx) no celular.
3. **Hora 2, Lucas:** FIN-xx e depois FAM-xx e TRA-xx.
4. **Hora 3:** casos que dependem de PR, revisão da planilha, combinar o que reportar.

### 1.5 · Como limpar depois

**Não existe botão de apagar caso.** Apagar de verdade dado de produção exige consulta privilegiada e autorização explícita do Lucas, e a auditoria **não** pode ser apagada. Por isso:

1. **Só teste em produção enquanto não houver dado real.** Os números da Central (casos ativos, atenção, turnos) contam os casos [TESTE]. Com dado real misturado, a limpeza fica difícil e os indicadores mentem.
2. **Revogue tudo no fim do dia:** acesso da família, vínculos da equipe de cada caso [TESTE], e as contas de teste de CM, Profissional e Financeiro (Equipe → revogar).
3. **Marque como encerrados** os três casos [TESTE], se a tela permitir. O prefixo [TESTE] permite achar todos por busca.
4. **Registre na planilha** o que foi criado (nome, tipo, quem criou). Isso é a lista para a limpeza.
5. **Remoção definitiva (opcional, só com autorização):** o repositório tem um procedimento de lote de teste (`docs/projeto/configurar-lote-teste.md`) para marcar a origem dos registros como teste. Ele precisa ser aplicado **antes** de criar os dados e só roda com autorização do Lucas. Limpeza seletiva por lote tem procedimento próprio, ainda não executado. Se a marcação não estiver ativa, a única identificação dos dados é o [TESTE] no nome.
6. **Nunca** faça reset ou limpeza global do banco.

---

## 2 · Casos de teste

### 2.A · Administradora (Edilaine)

**ADM-01 · Entrar e ver a Central** [MAIN #220]
- **Objetivo:** a primeira tela é a Central, com os casos que pedem atenção no alto.
- **Passos:** 1. Entre com a conta Google da Administradora. 2. Veja a primeira tela, a 1440 px e no celular (390 px).
- **Esperado:** abre a **Central**. Em cima, **Pedem atenção**. Embaixo, **Operação hoje**. Sem nenhum valor em dinheiro.
- **Não pode:** aparecer recebido, repasse, despesas ou qualquer número financeiro. Não pode abrir em "Escolher caso para…".

**ADM-02 · Casos que pedem atenção e seus motivos** [MAIN #220]
- **Objetivo:** a regra de atenção marca o que precisa dela.
- **Regra:** o caso pede atenção por pendência vencida, **família aguardando retorno**, **sem registro da equipe há mais de X dias** (padrão 7) ou plano de revisão vencido. Relato da família **não** zera o "sem registro".
- **Passos:** 1. Confira se [TESTE] Gabriel aparece com o motivo "família aguardando retorno" (por causa do relato sem resposta). 2. Confira [TESTE] Marina com "pendência vencida", se você a criou. 3. Clique no motivo de um caso.
- **Esperado:** cada caso mostra seus motivos e **há quanto tempo**. O clique abre a Ficha **na seção certa** (Pendências, Diário ou Plano). Ordem: mais motivos primeiro. [TESTE] Otávio **não** aparece.
- **Não pode:** caso sem motivo aparecer. Caso com acesso revogado ou sem registro aparecer sem explicação.
- **Limite honesto:** com dado recém-criado, "sem registro há 7 dias" e "plano vencido" **não** se provam no domingo, a não ser pelo ADM-04 (baixar X) e pelo CM-05. Anote "não testável hoje" quando for o caso.

**ADM-03 · Operação hoje, carga por Case Manager, retorno à família** [MAIN #220]
- **Objetivo:** só indicadores de operação, sem financeiro.
- **Passos:** 1. Veja **casos por situação**, **turnos hoje** (previstos, em andamento, encerrados), **turnos não encerrados** (abertos há mais de 24 h), **relatos aguardando retorno** (com o mais antigo e o tempo mediano de retorno em 30 dias) e **casos por etapa**. 2. Na tabela **Carga por Case Manager**, clique na linha do CM. 3. Clique em **Sem responsável**.
- **Esperado:** cada linha mostra casos, quantos em atenção e pendências vencidas. A linha do CM abre a lista de casos **filtrada por ele**. "Sem responsável" abre os casos sem responsável (Marina, se ficou sem CM).
- **Não pode:** mostrar dinheiro. Um bloco com erro **não** pode apagar os outros: cada bloco tem "Tentar novamente".

**ADM-04 · Mudar a regra "dias sem registro"** [MAIN #220]
- **Objetivo:** a Edilaine ajusta o X.
- **Passos:** 1. Administração → Configuração → "Dias sem registro para pedir atenção". 2. Troque para **1** e salve. 3. Volte à Central. 4. Tente salvar **91** e depois **0**. 5. Volte o valor para **7**.
- **Esperado:** com 1 dia, casos sem registro da equipe de ontem passam a pedir atenção. 91 e 0 são **recusados** com mensagem clara. O valor fica com versão e auditoria.
- **Não pode:** aceitar valor fora de 1 a 90. Não pode mudar a regra sem aparecer na auditoria.

**ADM-05 · Lateral honesta da Administradora** [MAIN #217]
- **Objetivo:** cada item da lateral leva a algo diferente.
- **Passos:** 1. Veja a lateral: **Seu dia (ou Central), Agenda, Pessoas acompanhadas, Novo caso, Equipe, Administração, Como funciona.** 2. Clique em cada um. 3. No celular, abra **Mais**.
- **Esperado:** nenhum item abre "Escolher caso para…". No celular, o **Mais** não tem atalhos de caso.
- **Não pode:** sobrar item que abre a mesma lista de pessoas. Clique que "não faz nada".

**ADM-06 · Agenda da operação** [MAIN #214]
- **Objetivo:** ver a agenda de toda a operação.
- **Passos:** 1. Abra **Agenda**. 2. Alterne **Dia, Semana e Lista**. 3. Filtre por pessoa e por profissional. 4. Clique no nome de uma pessoa. 5. Veja uma semana sem turnos. 6. Se houver turno aberto há mais de 24 h, veja o aviso.
- **Esperado:** aparecem os turnos de Gabriel (e Marina, se criou). O filtro funciona. O nome abre a Ficha. Semana vazia mostra o estado vazio. Plantão aberto há 24 h ou mais mostra o tempo aberto e pede verificação.
- **Não pode:** mostrar caso de quem não deveria. Quebrar sem botão de tentar de novo.

**ADM-07 · Ler o caso inteiro, sem vínculo** [MAIN #215]
- **Objetivo:** a Administradora lê Anamnese, escala, ficha de plantão e execução de qualquer caso, **com auditoria**.
- **Passos:** 1. Como Administradora **sem vínculo** em [TESTE] Marina, abra a Ficha. 2. Abra Anamnese, Escala de turnos, Ficha de plantão e Execução. 3. Tente **alterar** algo nessas quatro seções. 4. Peça para o Lucas conferir a auditoria.
- **Esperado:** as quatro seções abrem. Cada leitura fica na auditoria. Escrever é **recusado**.
- **Não pode:** a Administradora escrever nessas seções sem vínculo. Leitura sem registro de auditoria.

**ADM-08 · Perfil Financeiro: convidar e converter** [MAIN #219]
- **Objetivo:** criar a conta do Financeiro.
- **Passos:** 1. Equipe → **Convidar alguém** → perfil **Financeiro** → e-mail de teste. 2. Entre com essa conta (veja FIN-01). 3. Em Administração → **Quem vê o financeiro**, escolha o Profissional **que tem caso vinculado** e clique em **Converter em conta do Financeiro → Confirmar**. 4. Revogue o vínculo na Equipe do caso e repita.
- **Esperado:** o convite funciona. A conversão **com vínculo é recusada com a explicação do vínculo**. Revogado o vínculo, converte. A pessoa precisa entrar de novo e vê a lateral do Financeiro.
- **Não pode:** converter quem ainda tem vínculo com caso. **Não converta a conta de uma pessoa real da equipe**: o dono ainda vai definir qual conta real vira o Financeiro.

**ADM-09 · Novo caso e vínculos** [MAIN]
- **Objetivo:** cadastrar e dar acesso.
- **Passos:** 1. **Novo caso** com nome [TESTE]. 2. Em Equipe com acesso, conceda o vínculo ao Profissional. 3. Entre como Profissional e confirme que vê o caso. 4. **Revogue** o vínculo. 5. Com o Profissional já logado, atualize a tela.
- **Esperado:** o caso aparece para o Profissional após o vínculo e **some** após a revogação, na leitura seguinte.
- **Não pode:** o Profissional continuar abrindo o caso depois de revogado.

**ADM-10 · Gestão do caso** [PR #228 e #231]
- **Objetivo:** a Administradora também tem Cadastro, Equipe com acesso, Acesso da família e Exportação.
- **Passos:** 1. Abra a Ficha de Gabriel. 2. Veja o grupo **Gestão do caso**. 3. Abra cada seção.
- **Esperado:** as quatro seções abrem. **Acesso da família** pode mostrar "indisponível", por causa do item 1.3: isso é esperado, não falha.
- **Não pode:** a seção sumir sem explicação.

**ADM-11 · Notas fiscais da Administradora** [SE ENTRAR #241]
- **Objetivo:** registrar recibo de profissional, com anexo.
- **Passos:** em Financeiro → Notas fiscais, registre um recibo para um turno apurado, com PDF fictício.
- **Esperado:** aparece na lista com data e valor. Sem anexo, é recusado.

### 2.B · Case Manager (CM)

**CM-01 · Meus casos, por atenção** [PR #228]
- **Objetivo:** o CM vê os casos pelos quais responde, do que mais precisa dele para o que menos precisa.
- **Passos:** 1. Entre como CM. 2. No Início, veja **Meus casos**. 3. Compare a ordem com a Central da Edilaine.
- **Esperado:** [TESTE] Gabriel aparece. A ordem segue a mesma regra de atenção. Casos em que só **atua** (Otávio) aparecem como aviso ("Você também atua em N caso de outro responsável"), não na lista.
- **Não pode:** aparecer Marina ou qualquer caso de outro responsável sem vínculo.

**CM-02 · Gerir família e exportação do próprio caso** [PR #228]
- **Objetivo:** D3: o CM responsável gere acesso da família e exportação.
- **Passos:** 1. Abra Gabriel. 2. Vá em **Acesso da família** e em **Exportação**. 3. Abra Otávio (se for só "atua").
- **Esperado:** em Gabriel, as duas seções abrem. Acesso da família pode estar "indisponível" (item 1.3). Em Otávio, **nenhuma das duas**.
- **Não pode:** o CM gerir caso em que não é o responsável vigente. Responsável substituto vencido ainda gerir.
- **Perguntar ao dono:** a exportação deve ficar só com o CM responsável? Hoje, qualquer profissional com vínculo exporta.

**CM-03 · Equipe do caso** [PR #231]
- **Objetivo:** o CM responsável monta a equipe do próprio caso.
- **Passos:** 1. Gabriel → Seções → **Equipe com acesso**. 2. Veja quem está ativo e o seletor de pessoas. 3. Escolha uma pessoa, escreva o **motivo** e conceda. 4. Use **Conferir novamente** (as duas perguntas), selecione para revogação, escreva o motivo e **Revogue**.
- **Esperado:** a pessoa fica **Ativo**, depois **Revogado**. Quem já está na equipe **não** aparece no seletor.
- **Não pode:** o CM ver a Equipe de Otávio ou de Marina. Conceder sem motivo.

**CM-04 · Responder o relato da família** [MAIN]
- **Objetivo:** fechar o "família aguardando retorno".
- **Passos:** 1. Abra o Diário de Gabriel. 2. Responda ao relato da família. 3. Volte à Central (como Edilaine).
- **Esperado:** o motivo "família aguardando retorno" some. A família recebe aviso (FAM-06).
- **Não pode:** a resposta aparecer para outra família.

**CM-05 · Revisão do plano de cuidado** [MAIN #223]
- **Objetivo:** cadência por caso, padrão 30 dias, com lembrete.
- **Passos:** 1. Abra o **Plano** de Gabriel (ou pela linha "Revisões do plano" em Seu dia e Casos). 2. Veja a **próxima revisão** e a cadência. 3. Ajuste a cadência e salve. 4. **Registre a revisão** e confirme. 5. Confira a Central e o aviso da família (FAM-03).
- **Esperado:** o prazo é **recalculado** e o lembrete **some**. A Central tira o motivo "plano vencido". A família vinculada recebe o aviso "plano revisado".
- **Não pode:** o CM de outro caso revisar. A Família ou o Profissional comum registrarem a revisão.
- **Limite honesto:** com plano novo, "vencido" só aparece se a tela aceitar uma data de última revisão antiga. Se não aceitar, registre "não testável hoje".

**CM-06 · Criar compromisso** [PR #233]
- **Objetivo:** a agenda nasce no sistema.
- **Passos:** 1. Agenda → **Novo compromisso**. 2. Gabriel, o Profissional, data da próxima semana, local "Consultório fictício", **Mostrar à família** marcado. Crie. 3. Crie um segundo **sem** marcar "Mostrar à família".
- **Esperado:** os dois aparecem na Agenda do CM, com **Alterar**.
- **Não pode:** criar em caso sem vínculo.

**CM-07 · Pedidos de remarcação** [PR #233]
- **Objetivo:** confirmar o pedido da família.
- **Passos:** depois do FAM-04, em **Pedidos de remarcação**, leia o pedido e o motivo, clique **Remarcar** e confirme o horário.
- **Esperado:** a Agenda da família passa a mostrar "Remarcação aceita" com o novo horário e o mesmo local. A versão anterior fica guardada.
- **Não pode:** pedido de outro caso aparecer na fila.

**CM-08 · Negativos do CM** [MAIN]
- **Passos:** 1. Tente abrir [TESTE] Marina pelo endereço. 2. Tente Administração e Financeiro pelo endereço. 3. Procure valores (repasse, despesas) em qualquer tela.
- **Esperado:** caso e Administração recusados com mensagem ("Você não tem acesso a esta seção"), sem abrir o conteúdo.
- **Não pode:** o CM ver valores, casos fora da carteira ou a Administração do sistema.

**CM-09 · Agenda dos meus casos** [MAIN #214]
- **Passos:** Agenda, Semana. Filtre por Marina.
- **Esperado:** só aparecem casos com vínculo. Marina não aparece.
- **Não pode:** mostrar escala de caso sem vínculo.

### 2.C · Profissional

**PRO-01 · Hoje e abrir turno rápido** [PR #229]
- **Objetivo:** abrir turno em poucos toques, no celular.
- **Passos:** 1. Entre como Profissional (celular, 390 px). 2. No **Hoje**, toque **Abrir turno** e **Confirmar abertura do turno**. 3. Volte ao início e veja **Retomar turno**. 4. Repita só com teclado (Tab e Enter).
- **Esperado:** o turno abre em 2 toques. Ao voltar, aparece **Retomar turno**. O foco fica visível.
- **Não pode:** aparecer caso sem vínculo (Marina) em Hoje.

**PRO-02 · Registro rápido por texto** [PR #229]
- **Passos:** 1. **Registrar atendimento**. 2. Escolha Gabriel e a atividade (ex.: Psicologia). 3. Escreva o texto para a equipe e registre. 4. Confira no Diário. 5. Simule falha de rede e use **Confirmar envio**.
- **Esperado:** o registro entra no Diário. Se o primeiro envio se perde, **Confirmar envio** recupera **a mesma** evolução, sem duplicar.
- **Não pode:** registrar em caso sem vínculo. Duplicar o registro no reenvio.

**PRO-03 · Registro por voz** [PR #229]
- **Passos:** 1. **Ditar registro** (use uma frase fictícia). 2. Pare, **corrija o texto** e confirme. 3. Marque **compartilhar com a família** e registre. 4. Marque a opção e **troque de pessoa** antes de registrar.
- **Esperado:** a voz vira **rascunho revisável**, não registro direto. Ao trocar de pessoa, a opção de compartilhar volta **desmarcada**. Com erro de transcrição, o texto escrito fica no formulário.
- **Não pode:** o áudio publicar sozinho. Compartilhar com a família sem a marcação.
- **Cuidado:** não dite dado de pessoa real.

**PRO-04 · Formulário completo, ficha de plantão e passagem** [MAIN]
- **Passos:** 1. Abra o **formulário completo** pela ação do rodapé. 2. Preencha a ficha de plantão. 3. Encerre o turno e deixe a passagem. 4. Entre como outro profissional ou CM e dê **ciência**.
- **Esperado:** o registro e a passagem aparecem. O Profissional **não** consegue editar o catálogo de modelos (só a Administradora).
- **Não pode:** o Profissional alterar configuração.

**PRO-05 · Compromissos dos colegas** [PR #233]
- **Passos:** 1. Como Profissional, abra a Agenda na semana do CM-06. 2. Compare o compromisso que é seu e o **só do CM**. 3. Tente alterar o do colega.
- **Esperado:** o seu aparece completo, com **Alterar**. O do colega aparece como **"Compromisso de colega do caso"**, **só com horário e tipo**.
- **Não pode:** ver local, modalidade, profissional ou audiência do compromisso alheio. Alterar o do colega. Criar em caso sem vínculo.

**PRO-06 · Lateral do Profissional** [MAIN #217]
- **Passos:** abra cada item da lateral e a gaveta **Mais** no celular.
- **Esperado:** nenhum item abre "Escolher caso para…". O botão de registrar fica à mão no celular, se o PR #229 entrou.
- **Não pode:** aparecer Administração, Financeiro, Equipe.

**PRO-07 · Negativos do Profissional** [MAIN]
- **Passos:** 1. Abra Marina pelo endereço. 2. Abra `#paciente/<id>/cadastro` de Gabriel. 3. Procure valores. 4. A Administradora revoga o vínculo; atualize a tela.
- **Esperado:** caso sem vínculo é recusado. A seção Cadastro volta à Visão, com a mensagem "Você não tem acesso a esta seção". Depois da revogação, o caso some.
- **Não pode:** o Profissional ver valores (nem os próprios), o caso de Marina, Gestão do caso ou Administração.

### 2.D · Financeiro

**FIN-01 · Entrar e lateral** [MAIN #219 e #217]
- **Passos:** 1. Entre com a conta Financeiro. 2. Veja a primeira tela e a lateral. 3. Digite um nome na busca do topo.
- **Esperado:** abre em **Financeiro do cuidado**. A lateral tem só as abas do Financeiro (Valor por turno, Despesas do caso, Apuração; com o PR #230, **Cobranças do mês** e **Extrato da família**) e **Como funciona**. A busca diz "Buscar destinos" e **não encontra pessoas**.
- **Não pode:** aparecer Pessoas acompanhadas, Meu turno, Diário.

**FIN-02 · Valor por turno por nome** [MAIN #219]
- **Passos:** em **Valor por turno**, escolha o profissional **pelo nome** e consulte. Cadastre ou ajuste o valor.
- **Esperado:** a lista mostra nomes, não código. O valor fica salvo.
- **Não pode:** pedir "identificador" digitado à mão.

**FIN-03 · Despesa do caso** [MAIN #219]
- **Passos:** em **Despesas do caso**, escolha [TESTE] Gabriel **pelo nome** (qualquer caso, sem vínculo), consulte e registre uma despesa com comprovante fictício.
- **Esperado:** a despesa aparece na lista com o comprovante.
- **Não pode:** o Financeiro ver Diário, Plano, Saúde ou Anamnese ao escolher o caso. Do caso, só nome, situação e responsável.

**FIN-04 · Apuração do repasse** [MAIN #219]
- **Passos:** em **Apuração**, escolha um período e apure.
- **Esperado:** sai o repasse por profissional, a partir dos turnos **encerrados**.
- **Não pode:** incluir turno não encerrado.

**FIN-05 · Contrato, cobrança e recebimento** [PR #230]
- **Passos:** 1. **Extrato da família** → escolha o caso → **Consultar a família**. 2. Registre o **contrato** (mensalidade R$ 3.000,00, avulso R$ 250,00, início 01/11/2026, dia 10). 3. **Cobranças do mês** → **Lançar mensalidade**. 4. Lance o **avulso sugerido** por turno encerrado. 5. Registre um **recebimento** (R$ 2.000,00, Pix).
- **Esperado:** o extrato mostra **cobrado R$ 3.250,00, pago R$ 2.000,00, saldo R$ 1.250,00**, com o autor de cada lançamento. Cada família aparece pelo nome.
- **Não pode:** CM, Profissional (mesmo marcado) e Família verem o extrato.

**FIN-06 · Corrigir um recebimento** [PR #230]
- **Passos:** corrija o recebimento, **com motivo**.
- **Esperado:** aparece "Corrigido" e "Histórico (2 versões)". O valor antigo não se perde.
- **Não pode:** corrigir sem motivo. Apagar o histórico.

**FIN-07 · Notas fiscais** [SE ENTRAR #241]
- **Passos:** em Financeiro → Notas fiscais, registre uma NF da família (escolha a cobrança e um recebimento) **com PDF**. Tente registrar **sem anexo**.
- **Esperado:** com anexo, aparece na lista e permite baixar. Sem anexo, é **recusado**.
- **Não pode:** Família, Profissional ou CM lerem as NF.

**FIN-08 · Negativos do Financeiro (clínico)** [MAIN #219]
- **Passos:** 1. Com a conta Financeiro, abra `#paciente/<id>/diario`. 2. Tente Anamnese, Plano, Saúde, Tarefas e Meu turno pelo endereço. 3. Um Profissional, sem a marca, tenta entrar no Financeiro.
- **Esperado:** o Financeiro volta ao Financeiro, **sem ler o caso**. O Profissional sem a marca é recusado.
- **Não pode:** o Financeiro ler qualquer conteúdo clínico. O Profissional ou a Família abrirem o Financeiro.

**FIN-09 · Conversão feita pela Edilaine** [MAIN #219]
- Veja ADM-08. Aqui, confira do lado do Financeiro: depois de convertido, **entre de novo** e veja a lateral do Financeiro.

### 2.E · Família e avisos

**FAM-01 · Entrar e ver o Portal** [MAIN]
- **Passos:** 1. Entre com e-mail e senha da família. 2. Veja **Meu acompanhamento** no celular e no computador.
- **Esperado:** nome e identidade da pessoa acompanhada, atalhos (Relatar no Diário, Documentos, Agenda, Falar com a equipe), último turno compartilhado, objetivos do plano publicados. Textos **acolhedores e simples**.
- **Não pode:** aparecer algo que a equipe não publicou.

**FAM-02 · Sino de avisos** [MAIN #222]
- **Passos:** 1. Veja o sino no Portal com o aviso do **documento publicado** (preparado em 1.2). 2. Abra a central pelo teclado. 3. Siga o link do aviso. 4. Marque como **lido**.
- **Esperado:** o contador cai, o item continua na lista como **Lido**. O link abre o documento.
- **Não pode:** o sino mostrar aviso de outro caso. Chegar **e-mail, push ou WhatsApp**: aviso é só no app (decisão 2).

**FAM-03 · Aviso de plano revisado** [MAIN #222 e #223]
- **Passos:** o CM registra a revisão (CM-05). A família abre o sino.
- **Esperado:** aparece "plano revisado".
- **Não pode:** aviso para família de outro caso. Aviso de plano que ainda não foi publicado.

**FAM-04 · Agenda e pedido de remarcação (24 h ou mais)** [PR #233]
- **Passos:** 1. Meu acompanhamento → **Agenda**. 2. Veja o compromisso marcado "Mostrar à família". 3. **Pedir remarcação**, escreva o motivo, sugira um horário e envie.
- **Esperado:** aparece **só** o compromisso visível à família, com local e **sem o nome do profissional**. Aparece "Pedido de remarcação enviado". Depois do CM-07, "Remarcação aceita". A família recebe aviso de compromisso alterado.
- **Não pode:** ver o compromisso que não foi marcado para ela. Ver a agenda da equipe.

**FAM-05 · Remarcação com menos de 24 h** [PR #233]
- **Passos:** crie um compromisso que começa **em menos de 24 horas** e abra pela família.
- **Esperado:** **não** oferece "Pedir remarcação" e mostra "fale com a equipe pelo Diário". Pela API, a recusa é automática.
- **Não pode:** deixar pedir remarcação com 20 h de antecedência.

**FAM-06 · Relatar e receber resposta** [MAIN]
- **Passos:** 1. **Relatar no Diário** com um texto fictício. 2. O CM responde (CM-04). 3. Veja o aviso no sino.
- **Esperado:** o relato chega ao CM. A resposta gera um aviso na família.
- **Não pode:** a família ver relatos internos da equipe ou o autor interno de relatos não publicados.

**FAM-07 · Negativos da família** [MAIN]
- **Passos:** 1. Tente abrir [TESTE] Marina pelo endereço. 2. Tente `#paciente/<id>/visao` de Gabriel. 3. Procure Financeiro, valores ou repasse. 4. A Administradora **revoga** o acesso da família; atualize a tela.
- **Esperado:** outro caso recusado. `visao` volta para **Dados** com "Você não tem acesso a esta seção". Não existe busca no topo nem financeiro na família. Depois de revogado, o Portal não mostra mais nada do caso.
- **Não pode:** a família ver conteúdo interno, valores, repasses, outros pacientes. **Recuperar a senha não pode reativar um acesso revogado.**

**FAM-08 · Tom do texto** [MAIN #227]
- **Passos:** derrube a rede ou abra uma tela vazia e leia as mensagens.
- **Esperado:** textos acolhedores e simples ("Não conseguimos abrir…"). Os da equipe são objetivos.
- **Não pode:** mensagem técnica ("403", "RLS", código de erro) à família.

### 2.F · Todos os perfis: PWA, login, busca, celular

**TRA-01 · Instalar no Android** [MAIN #227]
- **Passos:** abra no Chrome do celular com a conta da família, toque em **Instalar** e abra pelo ícone.
- **Esperado:** o ícone é o da marca. Abre em tela cheia, sem barra do navegador.
- **Não pode:** o ícone ser o genérico.

**TRA-02 · Instalar no iPhone** [MAIN #227]
- **Passos:** Safari → Compartilhar → Adicionar à Tela de Início.
- **Esperado:** mesmo resultado do TRA-01.
- **Aviso:** a instalação em iPhone e Android **reais ainda estava pendente** (tarefas 4.1 e 4.2 da change). Este é o primeiro teste em aparelho. Registre modelo e versão do sistema.

**TRA-03 · Sem rede** [MAIN #227]
- **Passos:** com o app instalado, desligue a rede e reabra.
- **Esperado:** abre a casca da marca com o aviso de falta de conexão. **Nenhum dado de caso aparece.**
- **Não pode:** mostrar conteúdo de paciente guardado no aparelho. Depois de **revogar** o acesso, também não pode aparecer nada guardado.

**TRA-04 · Celular, teclado e estados** [MAIN]
- **Passos:** em cada perfil, a 390 px: navegue só com o teclado (Tab, Enter, Esc). Veja um estado de **carregando**, **vazio**, **erro** e **sucesso**.
- **Esperado:** foco visível. Alternativa por texto a toda ação por voz. Cada tela tem os quatro estados. Confirmação "Salvo" ao salvar [SE ENTRAR #238].
- **Não pode:** botão fora da tela, texto cortado, rolagem horizontal.

**TRA-05 · Busca no topo** [SE ENTRAR #235]
- **Passos:** 1. Ctrl+K ou campo do topo. 2. Procure o nome do caso, uma pessoa da rede e o título de um documento. 3. Como Profissional, procure Marina. 4. Como Família, procure um documento publicado e outro interno. 5. Como Financeiro, abra a busca.
- **Esperado:** resultados em grupos, cada um leva ao destino certo. Profissional **não** acha caso sem vínculo. Família acha **só o publicado**. Financeiro vê a navegação financeira.
- **Não pode:** achar o que o perfil não pode abrir.
- **Se o PR não entrar:** a busca atual é "Buscar pessoas e destinos" (Administradora), conforme ADM-05. Registre "busca global não existe ainda".

**TRA-06 · Login e sessão** [MAIN]
- **Passos:** 1. Equipe entra pelo **Google**. Família, por **e-mail e senha**. 2. Saia (logout) e tente voltar com o botão de voltar do navegador. 3. Use "Esqueci minha senha" na família. 4. Entre com uma conta Google **que não foi convidada**.
- **Esperado:** depois de sair, as telas pedem login. Conta não convidada **não entra**. A recuperação de senha chega por e-mail.
- **Não pode:** conta não convidada ver qualquer coisa.

---

## 3 · Planilha de resultado

**Como marcar:** OK, **Não OK** ou **Não testável** (dependia de PR que não entrou, dado que a tela não permite criar ou conta ausente). Em **Observação**, escreva em uma frase o que você viu. Diferencie sempre:

- **Não OK, falha do produto:** o resultado esperado não aconteceu, ou o "Não pode" aconteceu.
- **Não testável:** não era possível executar. Não é falha.

A planilha completa, com todos os casos e as colunas Quem executou, Resultado, Observação e Evidência, vem no arquivo `resultado.csv`. Abra no Google Planilhas ou no Excel.

| Caso | Etiqueta | Quem | Resultado (OK / Não OK / Não testável) | Observação | Evidência |
|---|---|---|---|---|---|
| ADM-01 | MAIN | Edilaine | | | |
| ADM-02 | MAIN | Edilaine | | | |
| ADM-03 | MAIN | Edilaine | | | |
| ADM-04 | MAIN | Edilaine | | | |
| ADM-05 | MAIN | Edilaine | | | |
| ADM-06 | MAIN | Edilaine | | | |
| ADM-07 | MAIN | Edilaine | | | |
| ADM-08 | MAIN | Edilaine | | | |
| ADM-09 | MAIN | Edilaine | | | |
| ADM-10 | PR #228 e #231 | Edilaine | | | |
| ADM-11 | SE ENTRAR #241 | Edilaine | | | |
| CM-01 | PR #228 | Lucas | | | |
| CM-02 | PR #228 | Lucas | | | |
| CM-03 | PR #231 | Lucas | | | |
| CM-04 | MAIN | Lucas | | | |
| CM-05 | MAIN | Lucas | | | |
| CM-06 | PR #233 | Lucas | | | |
| CM-07 | PR #233 | Lucas | | | |
| CM-08 | MAIN | Lucas | | | |
| CM-09 | MAIN | Lucas | | | |
| PRO-01 | PR #229 | Lucas | | | |
| PRO-02 | PR #229 | Lucas | | | |
| PRO-03 | PR #229 | Lucas | | | |
| PRO-04 | MAIN | Lucas | | | |
| PRO-05 | PR #233 | Lucas | | | |
| PRO-06 | MAIN | Lucas | | | |
| PRO-07 | MAIN | Lucas | | | |
| FIN-01 | MAIN | Lucas | | | |
| FIN-02 | MAIN | Lucas | | | |
| FIN-03 | MAIN | Lucas | | | |
| FIN-04 | MAIN | Lucas | | | |
| FIN-05 | PR #230 | Lucas | | | |
| FIN-06 | PR #230 | Lucas | | | |
| FIN-07 | SE ENTRAR #241 | Lucas | | | |
| FIN-08 | MAIN | Lucas | | | |
| FIN-09 | MAIN | Lucas | | | |
| FAM-01 | MAIN | Lucas | | | |
| FAM-02 | MAIN | Lucas | | | |
| FAM-03 | MAIN | Lucas | | | |
| FAM-04 | PR #233 | Lucas | | | |
| FAM-05 | PR #233 | Lucas | | | |
| FAM-06 | MAIN | Lucas | | | |
| FAM-07 | MAIN | Lucas | | | |
| FAM-08 | MAIN | Lucas | | | |
| TRA-01 | MAIN | Lucas | | | |
| TRA-02 | MAIN | Lucas | | | |
| TRA-03 | MAIN | Lucas | | | |
| TRA-04 | MAIN | Lucas | | | |
| TRA-05 | SE ENTRAR #235 | Lucas | | | |
| TRA-06 | MAIN | Lucas | | | |

### 3.1 · Como reportar um problema

Para cada **Não OK**, mande **uma mensagem** com:

1. **Caso** (ex.: CM-03) e **perfil** usado.
2. **O que você fez**, em passos curtos.
3. **O que esperava** e **o que aconteceu**.
4. **Uma captura de tela** (ou vídeo curto). **Antes de enviar, confira que não aparece nenhum dado real.**
5. **Horário** aproximado e se foi no **celular** ou no **computador**.
6. **Nunca** mande senha, link de convite, token ou conteúdo de paciente real.

**Gravidade (em uma palavra):**

- **Bloqueia:** alguém viu o que não podia ver ou fez o que não podia. Esses casos têm o **"Não pode"** no texto. **Pare e avise o Lucas na hora.**
- **Atrapalha:** a tarefa não termina, ou termina errado.
- **Incomoda:** termina, mas confunde ou está feio.

Não precisa descobrir a causa. Quem recebe confere se é falha do produto, de publicação ou de dado de teste.

### 3.2 · Fechamento do domingo

1. Preencher a planilha e mandar ao Lucas.
2. Executar a limpeza do item 1.5.
3. Contar: casos **OK**, **Não OK** (com gravidade) e **Não testável** (e de qual PR dependiam). Os "Não testável" **não** entram como falha.
4. Decisões para o dono tomar depois (veja o item 4).

---

## 4 · Decisões do dono que o teste pode confirmar

1. **Regra do "sem registro":** só conta registro da **equipe** (relato da família não zera). Foi decisão da coordenação, para o dono confirmar. (ADM-02)
2. **Exportação:** hoje qualquer profissional com vínculo exporta. Restringir ao CM responsável? (CM-02)
3. **Qual conta real vira o Financeiro**, e se essa conta precisa de login por senha (hoje só Google). (ADM-08)
4. **Atribuição de tarefa por conta:** hoje o responsável é texto livre. Proposta: CM responsável e Administradora atribuem. (sem caso neste caderno)
5. **Compromissos** (PR #233): catálogo fixo de tipos (sessão, consulta, visita, reunião) e modalidades (presencial, online, telefone) está bom? A família vê compromisso cancelado, marcado como cancelado? (CM-06, FAM-04)
6. **Pedido de remarcação** que a equipe tira da audiência familiar expira **sem aviso** à família. Isso é aceitável? (FAM-04)
