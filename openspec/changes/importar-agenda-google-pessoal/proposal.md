## Why

A fase 1 do item 38 espelha compromissos e escala no Google por calendários institucionais. O item 42 (e1737/e1798/e1806) aprova outra direção de fluxo: selecionar eventos da agenda pessoal primária e trazê-los para a Agenda do titular.

## What Changes

- Consentimento próprio de leitura, importação sob demanda e prévia curta com seleção explícita.
- Compromisso local privado, sem caso, com título aprovado, horários e origem Google.
- Deduplicação transacional, exclusão de exportações e confirmação de alterações ou cancelamentos.
- Desconexão encerra a leitura e invalida prévias. Os compromissos escolhidos continuam sob controle do titular.
- No item 62, restringir o caminho da importação em bancada a uma inscrição fictícia única administrada no servidor. Manter alvos hospedados fechados e exigir revisão independente e prova conectada antes de qualquer mudança de alcance.

## Capabilities

### Modified Capabilities

- `agenda-e-carteira`: acrescenta importação manual privada em evolução de FR-023 e FR-025.

## Impact

Agenda, Edge/OAuth e persistência privada. Login, agenda Google individual existente e espelho institucional conservam seus fluxos. A importação usa somente leitura do calendário. A homologação externa depende de release e autorização próprios.
