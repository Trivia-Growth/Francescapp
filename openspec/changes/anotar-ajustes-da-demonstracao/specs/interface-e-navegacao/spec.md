## ADDED Requirements

### Requirement: Anotações locais da demonstração

A casca autenticada SHALL oferecer adesão por conta e navegador de 14 a 20/12/2026, inclusive, em Brasília. Na janela, a conta que aderiu SHALL poder abrir Anotar ajuste, observar a tela genérica e a data/hora e registrar texto. A nota e o arquivo exportado SHALL conter apenas uma tela genérica mapeada, data/hora e texto digitado. Durante a sessão pendente a ferramenta SHALL ficar suspensa.

#### Scenario: Antes, durante e depois da demonstração
- **WHEN** a janela ainda não começou, termina às 00h00 de 21/12 ou a conta suspende a adesão
- **THEN** nenhuma nota nova pode ser escrita e a exportação continua disponível quando há notas locais da conta

#### Scenario: Conta confirmada e navegação acessível
- **WHEN** a conta adere, abre a ação por teclado ou toque, salva em duas telas e recarrega
- **THEN** as notas permanecem exportáveis para a conta, o diálogo respeita Escape e foco, e outra conta não obtém esse estado

#### Scenario: Armazenamento falha
- **WHEN** o armazenamento está indisponível ou a escrita ultrapassa sua capacidade
- **THEN** a interface informa a falha e não confirma a gravação
