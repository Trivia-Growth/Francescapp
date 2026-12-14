## 1. Fotos privadas

- [x] 1.1 Implementar contrato, validação, autorização, ciclo atômico e auditoria. Provar acesso próprio e administrativo, família, outro profissional, caso sem alçada, revogação, concorrência e ausência de acesso direto.
- [x] 1.2 Integrar Conta, Equipe e Cadastro, conservar o fallback e documentar os rótulos no Manual. Provar teclado, toque, imagem inválida, troca, remoção, recarga, sessão pendente e alvo alternado.
- [x] 1.3 Ensaiar as provas focais de banco e da pilha descartável, validar a change e publicar em draft para revisão independente.

## 2. Ajustes da revisão do draft

- [x] 2.1 Decodificar a miniatura na Edge antes da cifra. Provar que conteúdo indecodificável preserva foto e revisão, com entrada legítima perto do teto e artefato Edge local em rede fechada.
- [x] 2.2 Rechecar a foto aberta e retirar a imagem durante a espera. Provar retry com autorização mantida, revogação em aba ativa e descarte de resposta antiga após troca de sessão.
- [x] 2.3 Aplicar a disponibilidade operativa de Equipe à foto administrativa e provar foto própria disponível com listagem desligada. Atualizar o draft para releitura.

## 3. Alinhamento com a main e preparação do corte

- [x] 3.1 Atualizar com a `main` (`fc4e448a`, #347/#357/#358/#359) por merge normal e escrever a reversão da migration como rascunho de release (`supabase/drafts/rollback_20261219600000_fotos_privadas_perfis.sql`). Ensaiar sobre a referência de produção: fotografia do catálogo, migration, prova, reversão recusada com foto vigente, reversão com descarte declarado, repetição, catálogo idêntico, reaplicação e prova de novo.
- [x] 3.2 Aplicar os achados 1 e 2 da revisão independente (`revisao-349-fotos.md`, aprovada com ressalvas): `set local lock_timeout = '2s'` logo após o `begin` da migration, sem outra mudança no corpo, e renumeração para `20261219600000`, acima da `main` e das reservas abertas (maior: `20261219500000`). Atualizar reversão, ensaio e runner. Os achados 3 a 8 ficam como pendências registradas no PR.
- [ ] 3.3 Renovar na nova base o roteiro conectado, `verificar:banco --todos`, o selo `verificar:pr` e `verificar:ativacao`, quando a bancada for liberada. Conferir no Chromium o painel da Conta com a casca do #358.
