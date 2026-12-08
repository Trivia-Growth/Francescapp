# Proposal

## Why

Item 36, aprovado pelo dono em 06/12/2026: o aviso precisa chegar ao celular mesmo com o app fechado. Hoje só existe o sino dentro do app (FR-072), e quem não abre o app não sabe que a equipe respondeu, que o relatório saiu ou que um caso passou a pedir atenção.

## What Changes

- Nova capacidade `avisos-no-aparelho` (FR-125): Web Push pelo PWA. Nada de e-mail, SMS nem WhatsApp.
- A exclusão de push de FR-072 (`pwa-e-avisos-no-app`) deixa de valer **só** para este canal; e-mail, SMS e WhatsApp continuam fora. O sino e suas regras não mudam.

### Decisões do dono (06/12/2026)

- **Tela bloqueada mostra só o tipo.** Título "Francescato" e um texto fixo por tipo, sem nome nem conteúdo clínico. A mensagem leva só tipo e rota; a tela aberta busca o detalhe autenticada.
- **Sem configurações no app.** O convite discreto “Receber avisos neste aparelho” não reaparece se recusado. Desligar explicitamente continua disponível nos controles do navegador e na RPC. Um comando equivalente no app fica proposto para outra fatia.
- **Eventos fixos por perfil.**
  - Família: a equipe respondeu; relatório do mês publicado; compromisso confirmado ou remarcado.
  - Case Manager: a família relatou algo; um caso passou a pedir atenção; tarefa atribuída a ele.
  - Profissional: tarefa atribuída a ele; turno aberto há muito tempo sem encerrar.
  - Administradora: um resumo por dia dos casos que passaram a pedir atenção.
  - Financeiro: nada.
- **Acesso respeitado.** A saída encerra uma sessão. A assinatura física continua disponível enquanto outra sessão associada ao mesmo aparelho segue admitida para o perfil e a audiência. Conta revogada perde as inscrições.
- **Implementação.** Chaves VAPID novas como secrets da Edge (só acrescentar). Fila no banco disparada pelos mesmos eventos do sino; resumo diário por pg_cron. iPhone só com app instalado (iOS 16.4+), documentado no guia de instalação.

### Decisões complementares do dono (06/12/2026)

- "Turno aberto há muito tempo" usa a regra do turno não encerrado: duração prevista + tolerância gravadas no turno na abertura. Um aviso só por turno.
- Textos: "A equipe respondeu no Diário", "O relatório do mês está disponível", "Um compromisso foi confirmado", "Um compromisso foi remarcado", "A família relatou algo no Diário", "Um caso passou a pedir atenção", "Uma tarefa foi atribuída a você", "Seu turno ainda está aberto", "Resumo do dia: casos que pedem atenção".
- A Administradora que é CM de um caso recebe os avisos de CM daquele caso, além do resumo diário.
- "Tarefa atribuída a ele" é `cadastro.tarefa_atribuicao` (PR #300). O trigger é condicional e o #300 entra antes no lote.

### Escolhas da execução

- "Pedir atenção" é a regra única da Central (J3, `operacao.motivos_atencao`); "passou a pedir" é a transição observada pela varredura a cada 15 min.
- O envio usa um interruptor administrado `ffcm.avisos_aparelho.ativo`, que nasce desligado.

## Capabilities

### New Capabilities

- `avisos-no-aparelho`: inscrição do aparelho, quem recebe cada tipo, conteúdo mínimo e saída.

### Modified Capabilities

Nenhuma alteração de texto em specs principais. FR-072 continua valendo para o sino.

## Impact

Banco (tabelas de inscrição, fila e estado de atenção; triggers nas origens; pg_cron e pg_net), Edge (função de envio e rota `/api/avisos-aparelho` na agregadora), service worker e casca web.

O risco material é de **privacidade**: texto na tela bloqueada, endpoint como requisição forjada a partir do servidor, inscrição que sobrevive à troca de conta ou à revogação. Tratados no design e provados nos testes.

Não autoriza deploy, migração remota nem criação de secrets: o release vai num lote, com os passos em `design.md`.
