# Spec Delta

## Purpose

Levar ao aparelho da pessoa, fora do app, um aviso curto de que algo do seu perfil aconteceu, sem expor nome nem conteúdo, e sem dar a quem perdeu o acesso nenhum aviso novo.

## ADDED Requirements

### Requirement: FR-125 — Avisar no aparelho por Web Push, só com o tipo, só a quem ainda tem acesso

**Fase de origem**: Evolução.

O produto SHALL oferecer, a quem tem perfil Família, Profissional ou Administradora, um convite discreto para receber avisos no aparelho. O convite SHALL usar só o pedido de permissão do navegador e NÃO SHALL reaparecer neste navegador depois de recusado ou dispensado. O produto NÃO SHALL oferecer configuração de tipos nem de horários. A saída de uma sessão SHALL interromper a entrega ligada àquela sessão. A inscrição SHALL continuar disponível para sessões independentes vigentes associadas ao mesmo aparelho. Desligar os avisos pelo aparelho SHALL continuar possível.

Os eventos SHALL ser fixos por perfil: Família — resposta da equipe a um relato seu, relatório do mês publicado, compromisso confirmado ou remarcado; Case Manager (inclusive a Administradora que é CM do caso, para aquele caso) — relato da família, caso que passou a pedir atenção, tarefa atribuída a ele; Profissional — tarefa atribuída a ele, turno aberto além da duração prevista e da tolerância gravadas no turno (um aviso por turno); Administradora — um resumo por dia dos casos que passaram a pedir atenção. O perfil Financeiro NÃO SHALL receber avisos.

O aviso mostrado SHALL ter o título "Francescato" e um texto fixo do tipo, sem nome, sem teor e sem dado clínico. A mensagem enviada SHALL conter só o tipo e a rota interna do app. O clique SHALL abrir a tela correspondente, que busca o detalhe com a autenticação de sempre.

Só SHALL receber quem, no momento do envio, tem a conta ativa, o perfil do tipo e, quando o aviso é de um caso, vínculo vigente com ele. Conta desativada SHALL perder as inscrições. Inscrição recusada pelo serviço de push (404/410) SHALL ser removida. O servidor SHALL enviar apenas a serviços de push conhecidos.

#### Scenario: Convite aceito
- **WHEN** a pessoa toca em "Ativar" e permite no navegador
- **THEN** o aparelho é inscrito, e só a própria pessoa consegue consultar ou remover essa inscrição

#### Scenario: Convite recusado não volta
- **WHEN** a pessoa toca em "Agora não" ou nega a permissão
- **THEN** o convite não reaparece neste navegador, nem depois de sair e entrar de novo

#### Scenario: Tela bloqueada sem conteúdo
- **WHEN** a equipe responde ao relato de um familiar inscrito
- **THEN** o aparelho mostra "Francescato — A equipe respondeu no Diário", sem nome nem trecho, e o clique abre o Diário do caso

#### Scenario: Vínculo revogado antes do envio
- **WHEN** o vínculo da pessoa com o caso é revogado depois do evento e antes do envio
- **THEN** o aviso não é entregue

#### Scenario: Conta desativada
- **WHEN** a conta é desativada
- **THEN** todas as inscrições dela são removidas e a fila dela é descartada

#### Scenario: Saída em uma de duas sessões associadas ao aparelho
- **WHEN** duas sessões vigentes da mesma conta apresentaram o endpoint do aparelho e uma é encerrada
- **THEN** a sessão encerrada deixa de autorizar entrega ou mudanças na inscrição, e o aparelho continua recebendo pela sessão que permanece vigente, inclusive após a varredura

#### Scenario: Financeiro
- **WHEN** a pessoa tem perfil Financeiro
- **THEN** não há convite e não há aviso

#### Scenario: Endereço fora de serviço de push
- **WHEN** a inscrição informa um endereço que não é de serviço de push conhecido
- **THEN** a inscrição é recusada e o servidor nunca faz requisição a esse endereço
