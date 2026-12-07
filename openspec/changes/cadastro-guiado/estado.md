# Estado — cadastro-guiado

**Atualizado em:** 07/12/2026 · **Branch:** `claude/cadastro-guiado` · **Por:** Codex

## Onde está

Base `16afa6a8` em `origin/main`, com #300. PR [#330](https://github.com/Trivia-Growth/Francescapp/pull/330) em rascunho. A parte clínica usa os módulos da ficha e retoma pela Visão. A identificação administrativa grava o repasse do novo caso quando a Administradora confirma o vínculo.

## Última tarefa concluída

Tarefa 2.1. O roteiro conectado da pilha `plano` confirmou o cadastro por Administradora, a recusa de responsável fora da função CM, o rollback após falha induzida na atribuição e a repetição com um único caso, vínculo e tarefa. O CM titular abriu o guia pela sua tarefa no Seu dia. `pnpm run verificar:banco` confirmou as ACLs do cadastro guiado e as provas de atribuição de #300 no esquema descartável restaurado da referência de produção. A prova também preservou a recusa da Administradora ao guia, do CM a outro caso e do CM após perder o vínculo em caso existente.

Vitest de preparação de cadastro (9), progresso (4), integração Visão e acesso (32, incluindo renovação e troca de titular), Anamnese (18) e edição de documentos (13) têm evidência focal. OpenSpec passou na validação estrita. `pnpm run verificar:rapido` passou em lint, tipos, ambiente e migrations.

## Próximo passo

Concluir a prova conectada do upload do termo, verificar as duas capturas e registrar as evidências de ativação. Revisões independentes de padrões e especificação concluídas com correções de identificação sem prova, Anamnese, troca de titular, sessão renovada e destinos de tarefas.

## Bloqueadores

- A ativação ainda depende do roteiro conectado completo, dos gates locais e da CI. O Deploy Preview antigo do Netlify falhou no #330 e também no #318.
- O roteiro usa um dublê local de Google Drive. Uma chamada ao Google real exigiria autorização própria.

## Decisões vigentes nesta mudança

- Item 37 F2 de 07/12. A Administradora identifica e indica o CM que conduz a parte clínica. Ela informa o prazo, com prioridade média. Consentimento usa a categoria institucional Termo, com audiência interna, e só conta com disponibilidade confirmada.
- A coordenação delegou a escolha do vínculo inicial em 07/12. O fluxo guiado exige concessão explícita, auditada e restrita ao novo caso, na mesma transação da tarefa. A indicação administrativa comum continua disponível.
- Continuação em Codex autorizada pelo Lucas. A execução usa somente o checkout isolado.

## Pendente de confirmação do solicitante

Homologação da fatia após os gates. Nenhuma operação em produção está autorizada.
