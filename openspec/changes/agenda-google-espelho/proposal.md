# Espelho da Agenda no Google

## Why

O item 38 do caderno de 07/12 mostrou que a Agenda operacional registra compromissos e escala, mas esses eventos ficam no sistema. A integração individual existente exige entrada pelo Google Workspace e não envia esses registros.

## What Changes

- A Administradora autoriza a conta institucional agenda@ uma vez. O sistema mantém uma agenda secundária exclusiva por profissional, compartilhada para leitura com o e-mail verificado do profissional, inclusive para entrada por senha.
- Compromissos do caso e escala vigentes ou futuros entram na primeira sincronização. Alterações, cancelamentos e substituições são reconciliados em fila com retentativa.
- O título leva o nome da pessoa acompanhada por decisão do dono de 07/12. A descrição contém tipo, horário, modalidade ou local e link para o sistema. O envio fica sujeito ao vínculo vigente.
- A revogação de caso suspende o compartilhamento até a limpeza confirmada. A revogação da conta da equipe remove o compartilhamento e impede recuperá-lo enquanto vigorar.
- A importação pertence ao segundo PR. O item 42 decide a fonte antes da implementação.

## Capabilities

### New Capabilities

- `agenda-google-espelho` cobre a distribuição de compromissos do caso e da escala do sistema para calendários institucionais por profissional. Rastreia FR-023/025, FR-104 e FR-056, sem substituir a integração individual existente.

## Impact

Consentimento OAuth institucional, área da Administradora, Postgres e Vault, Supabase Cron e Edge Functions, Google Calendar API e provas locais. Revisão independente pela coordenação antes da ativação do PR. Prova com Google real e dados fictícios depois do merge, mediante autorização específica.
