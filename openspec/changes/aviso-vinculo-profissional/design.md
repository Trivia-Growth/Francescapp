# Design

## Context

A caixa de FR-072 projeta eventos existentes em `cadastro.avisos_pessoa` e grava somente a marca de leitura. Tanto o cadastro guiado quanto a concessão direta materializam o vínculo em `cadastro.acesso_paciente`. O cadastro guiado insere a tarefa e atribuição na mesma transação. A versão da tarefa guarda o estado e o teor cifrados.

## Goals / Non-Goals

- Reutilizar sessão, autorização, auditoria, leitura e rotas atuais da equipe.
- Preservar a concessão e a tarefa de repasse com seus próprios controles.
- Manter o recorte interno à equipe. A composição familiar, dispositivos, integrações e novas alçadas ficam fora da fatia.

## Decisions

- Cada concessão nova nasce elegível à projeção. A migration acrescenta uma coluna booleana com valor inicial falso para vínculos anteriores e muda o padrão para verdadeiro para as novas inserções. A projeção usa o UUID da concessão como chave na mesma lista e no mesmo cálculo de não lidos. A restrição de vínculo vigente único e a idempotência da origem permanecem as existentes.
- A projeção acrescenta uma única origem e restringe a leitura ao próprio profissional ativo com vínculo vigente. A RPC continua responsável por sessão e admissão. O aviso pessoal do novo vínculo fica fora da projeção que repassa avisos por substituição.
- O banco escolhe a ação mediante vínculo, atribuição mais recente e disponibilidade efetiva de Tarefas atestada pelo servidor. A API usa o mesmo `servicoAtivo` da rota de tarefas, inclusive o padrão `FFCM_TAREFAS_ATIVADAS` quando o catálogo não fornece um booleano. O navegador leva apenas o identificador e a seção. Uma nova abertura profissional em Visão ou Tarefas exige a leitura por ID, mesmo quando a Home ou Carteira tem o caso retido. A Visão usa o cabeçalho do BFF quando disponível e o Meus Casos por ID cobre a abertura sem BFF. Recusa e ausência descartam os dados retidos no retorno. Cancelamento e troca de sessão invalidam a resposta antes de montar a ficha.
- A restrição `aviso_leitura_tipo_check` passa a aceitar o novo tipo preservando a expressão vigente e suas políticas de leitura por perfil. O Plano #353 aplica primeiro a migration `20261219230000`; a versão `20261219400000` fica depois da reserva da Agenda. LittleDev confirmou os destinos e a ordem em 13/12/2026.
- O leitor v2 pede `x-avisos-versao: 2` na listagem e na marcação. A API atesta `tarefas_disponiveis` apenas para esse leitor. Pedidos sem a versão reconhecida mantêm a projeção legada antes da contagem e do limite. O cliente v2 aceita respostas da API legada. A ordem do corte é SQL Plano → SQL 3A → API e cliente. Na reversão, voltar primeiro à API legada, remover a projeção nova e restaurar o CHECK original. Se houver marcas 3A imutáveis, o CHECK restaurado restringe novas gravações e preserva o histórico.

## Risks / Trade-offs

| Fronteira ou abuso | Controle previsto e evidência |
| --- | --- |
| Conta autenticada tenta adivinhar IDs de outro caso ou pessoa | Atestado na RPC, identidade vinculada à sessão, projeção e RLS limitadas ao próprio vínculo. Prova com outro profissional e acesso direto por família e financeiro. Impacto alto para sigilo. |
| Uso de aviso após revogação ou abertura direta de fragmento copiado | A lista e a primeira tentativa de leitura reconsultam a concessão vigente. A ficha e Tarefas mantêm confirmação de acesso. Provar revogação e recusa ao marcar. Impacto alto. |
| Alçada de substituto ou metadados da tarefa atravessam a fronteira | Origem fora do ramo de substituição. Grants por coluna para metadados de atribuição com RLS por vínculo, sem acesso ao conteúdo cifrado. A resposta traz somente destino enumerado. |
| Concessão repetida ou inserção da tarefa falha | Uma concessão gera uma chave e a projeção só enxerga dados confirmados na mesma transação. Provar reenvio, leitura idempotente e preservação do repasse. |
| Restrição compartilhada diverge no corte | A composição de banco deve provar que a marca do Plano e a do vínculo são aceitas, cada uma por sua audiência. Banco descartável sem rede. |
