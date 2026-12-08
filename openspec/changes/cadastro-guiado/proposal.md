## Why

Depois de “Caso cadastrado”, quem coordena o cuidado precisa localizar o caso e descobrir em quais áreas começar. A proposta da Edilaine e o item 37 F2 definem a sequência para a Administradora identificar o caso e o Case Manager (CM) indicado conduzir a parte clínica.

## What Changes

- Passo 1 no cadastro atual, com indicação do CM e prazo informado pela Administradora.
- Tarefa “Completar o cadastro do caso”, pendente, de prioridade média e atribuída por conta pelo mecanismo do #300. A atribuição exige vínculo vigente. A Administradora confirma expressamente a concessão ao CM ativo indicado, limitada ao novo caso. Cadastro, vínculo e tarefa são gravados na mesma transação. O cadastro administrativo existente continua disponível para casos sem repasse.
- Guia na ficha, com uma etapa de cada vez, retomada pela Visão, dicas e exemplos fictícios, além de pular e sair. O progresso é calculado pelos registros confirmados.
- Envio do termo assinado na categoria institucional Termo, com audiência interna. Assinatura eletrônica e gestão estruturada de consentimentos estão fora desta fatia.
- O roteiro configurável da Anamnese continua sob a responsabilidade da frente de sete seções. A pré-anamnese externa, o diário das ATs e a agenda Google têm entregas próprias.

## Capabilities

### Modified Capabilities

- `caso-e-anamnese`: sequência e retomada do cadastro, com base em FR-001 a FR-006.
- `plano-e-coordenacao`: tarefa de repasse para o CM conforme FR-017 e #300.
- `sigilo-e-governanca`: concessão expressa e auditada do vínculo inicial, conforme FR-037.
- `documentos-institucionais`: termo interno no passo de consentimentos, conforme FR-029 e FR-038.

## Impact

Cadastro de caso, Visão, ficha profissional e Hoje do CM. As gravações clínicas e o envio do termo reaproveitam autorização por caso, validação, histórico e auditoria dos módulos existentes. A prova conectada usa somente dados fictícios em pilha local.
