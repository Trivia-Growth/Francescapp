# Spec Delta

## ADDED Requirements

### Requirement: FR-125 — Assistente único para dar acesso a alguém

**Fase de origem**: Inicial.

A Administradora SHALL poder dar acesso a uma pessoa num assistente único de quatro passos: quem é (nome e e-mail), o que vai fazer (Profissional, Financeiro ou Família, com explicação simples), a quais casos e como entra (Google da empresa ou e-mail e senha), e revisar e confirmar com o motivo guardado no histórico. O CM responsável SHALL poder usar o mesmo assistente para dar a pessoas da equipe e a contas Família já existentes acesso aos casos que ele gere (decisão D3). O assistente SHALL usar as rotas existentes, sem afrouxar nenhuma regra de servidor ou banco, e a mensagem final SHALL dizer o que a pessoa recebe e o que ainda falta.

#### Scenario: Profissional novo com e-mail e senha
- **WHEN** a Administradora informa nome e e-mail, escolhe Profissional, dois casos, e-mail e senha, um motivo e confirma
- **THEN** a conta é criada, os dois casos ficam ligados à pessoa, e a mensagem final explica como ela entra pela primeira vez (senha entregue pessoalmente, código no e-mail)

#### Scenario: O que o servidor ainda não permite fica explicado
- **WHEN** a pessoa nova entra por Google, ou é Família, e ainda não fez a primeira entrada ou não confirmou o código
- **THEN** a conta é criada, nenhum caso é ligado, e a mensagem final diz que os casos são ligados abrindo o assistente de novo com o mesmo e-mail depois dessa etapa

#### Scenario: Quem já tem conta
- **WHEN** a Administradora informa o e-mail de uma conta existente
- **THEN** o assistente mostra o perfil dela, não cria outra conta e só liga os casos escolhidos, ou explica por que ainda não dá

#### Scenario: CM responsável
- **WHEN** o CM responsável abre o assistente em "Meus casos"
- **THEN** ele escolhe alguém da equipe ou informa o e-mail de uma conta Família, e só os casos que ele gere aparecem para escolha

#### Scenario: Sem alçada
- **WHEN** um profissional sem caso gerido, o Financeiro ou a Família tentam o assistente pela tela ou pelas rotas que ele usa
- **THEN** a tela não o oferece e cada rota recusa no servidor, sem efeito

#### Scenario: Conferência sem passo técnico
- **WHEN** não há envio anterior pendente
- **THEN** nenhum passo "Conferir e liberar" aparece; havendo envio anterior sem conferência, a pergunta diz concretamente o que ficou pendente
