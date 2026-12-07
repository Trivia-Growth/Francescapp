# Spec Delta

## ADDED Requirements

### Requirement: FR-126 — Roteiro "Fechar o mês" no Financeiro

**Fase de origem**: Inicial.

O perfil Financeiro e a Administradora com a área financeira SHALL ter um roteiro "Fechar o mês" que sugere a competência do mês anterior e segue, em ordem, sete passos com estado visível: cobranças do mês, recebimentos pendentes, turnos encerrados com cobrança a decidir, despesas do mês, apuração por profissional no período do mês já preenchido, notas fiscais da competência e resumo do mês (cobrado, recebido, saldo do mês, a pagar aos profissionais e despesas). Cada passo SHALL carregar sozinho, sem botão "Consultar", mostrar "Pronto" ou o que falta quando o dado existente define a falta, e permitir voltar a qualquer passo. O roteiro SHALL usar somente as rotas e regras existentes, sem afrouxar acesso: o Financeiro continua sem acesso clínico e os demais perfis continuam negados no servidor.

#### Scenario: Mês anterior sugerido e passos carregados
- **WHEN** a conta Financeiro abre "Fechar o mês"
- **THEN** a competência do mês anterior vem escolhida e cada passo mostra seu estado sem nenhum clique em "Consultar"

#### Scenario: O que falta fica visível e some ao resolver
- **WHEN** há uma família com contrato sem mensalidade lançada e o Financeiro lança a mensalidade no passo 1
- **THEN** o passo 1 passa de "Falta lançar 1 mensalidade" para "Pronto"

#### Scenario: Turno que não será cobrado (caderno v2, FIN-04)
- **WHEN** o Financeiro abre um turno encerrado "a decidir" no passo 3 e toca "Não cobrar"
- **THEN** o turno é registrado pelas rotas existentes como avulso cancelado com o motivo "Turno não cobrado da família.", não soma no extrato e o passo deixa de contá-lo; se só a primeira gravação passar, a tela diz o que ficou e repetir reaproveita as mesmas chaves

#### Scenario: Apuração sem digitar datas
- **WHEN** o Financeiro abre o passo de apuração
- **THEN** cada profissional com turno no mês aparece com total e pendências, e ver os turnos dele não pede datas

#### Scenario: Falha não vira total
- **WHEN** uma das leituras de despesas ou de apuração falha
- **THEN** o passo mostra que não carregou, oferece tentar de novo, e o resumo não apresenta total parcial

#### Scenario: Sem alçada
- **WHEN** CM, Profissional ou Família tentam o roteiro pela tela ou pelas rotas que ele usa
- **THEN** a tela não o oferece e cada rota recusa no servidor, sem dados
