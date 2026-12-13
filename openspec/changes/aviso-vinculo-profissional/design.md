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
- O banco escolhe a ação mediante vínculo, atribuição mais recente da tarefa ao destinatário e disponibilidade registrada de Tarefas. O contrato aceita somente os destinos da ficha `tarefas` e `visao`. O cliente compõe o fragmento interno via `hashFicha`; o destino revalida a autorização. “Ver tarefas” deixa a própria seção indicar o estado e o próximo passo do repasse.
- A restrição `aviso_leitura_tipo_check` passa a aceitar o novo tipo preservando a expressão vigente e suas políticas de leitura por perfil. O Plano #353 aplica primeiro a migration `20261219230000`; a versão `20261219400000` fica depois da reserva da Agenda. LittleDev confirmou os destinos e a ordem em 13/12/2026.
- Publicação futura coordenada com o contrato da API e o cliente. A reversão da projeção e da operação de leitura preserva registros imutáveis de leitura já gravados.

## Risks / Trade-offs

| Fronteira ou abuso | Controle previsto e evidência |
| --- | --- |
| Conta autenticada tenta adivinhar IDs de outro caso ou pessoa | Atestado na RPC, identidade vinculada à sessão, projeção e RLS limitadas ao próprio vínculo. Prova com outro profissional e acesso direto por família e financeiro. Impacto alto para sigilo. |
| Uso de aviso após revogação ou abertura direta de fragmento copiado | A lista e a primeira tentativa de leitura reconsultam a concessão vigente. A ficha e Tarefas mantêm confirmação de acesso. Provar revogação e recusa ao marcar. Impacto alto. |
| Alçada de substituto ou metadados da tarefa atravessam a fronteira | Origem fora do ramo de substituição. Grants por coluna para metadados de atribuição com RLS por vínculo, sem acesso ao conteúdo cifrado. A resposta traz somente destino enumerado. |
| Concessão repetida ou inserção da tarefa falha | Uma concessão gera uma chave e a projeção só enxerga dados confirmados na mesma transação. Provar reenvio, leitura idempotente e preservação do repasse. |
| Restrição compartilhada diverge no corte | A composição de banco deve provar que a marca do Plano e a do vínculo são aceitas, cada uma por sua audiência. Banco descartável sem rede. |
