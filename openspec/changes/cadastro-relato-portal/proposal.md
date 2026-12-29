# Proposal

## Why

A área Dados do Portal permite à família vinculada consultar nome e nome de preferência. O item #59, fatia 2A, acrescenta uma forma de conferir esses dados e enviar à coordenação um primeiro relato que a família consegue retomar entre sessões.

## What Changes

- Guiar a conferência de nome e nome de preferência, que já constam da projeção familiar, seguida de um campo de relato textual. A conferência registra que a família passou pelo passo, sem mudar o cadastro oficial.
- Salvar rascunho por conta e caso no servidor e receber o envio definitivo de forma idempotente. O original cifrado permanece disponível ao CM titular vinculado, com autoria da sessão, origem Portal e data de recebimento.
- Manter independentes o Diário e a pré-anamnese de uso único. A autorização expressa do CM para o paciente adulto vale no link existente, conforme item #41.
- Deixar sugestões estruturadas de correção, campos novos, retenção em produção do rascunho, anexos, pedidos de acesso e avisos externos fora da primeira prova.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `caso-e-anamnese` — desdobrar FR-001 e FR-003 (Inicial) para conferência e recebimento autenticado pelo Portal, respeitando FR-036 a FR-040.

## Impact

Change e recorte web próprios com fixtures [TESTE]. Persistência, registro das rotas, composição do Portal, revisão clínica compartilhada com 3B e ordem da migration dependem da integração única do LittleDev. Prova conectada em bancada exige janela.

## Decisão do item 146

Aprovação e3718. Depois da conferência em Dados do caso, a família pode fazer um relato opcional para revisão. O recorte local acrescenta duas perguntas de escolha e uma observação livre. Cada novo rascunho guarda a definição que recebeu. Permanecem o vínculo da família, o comprovante privado e a alçada de revisão já definidos.
