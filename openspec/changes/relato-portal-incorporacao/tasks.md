# Tasks

## 1. 2B · incorporar o relato à Anamnese (PR próprio, migration 20261219990000)

- [x] 1.1 Migration: incorporação com chave primária no relato, gatilhos de imutabilidade, papel dono e RPC `api.relato_portal_cm` (listar, ler, incorporar) com nota de reversão.
- [x] 1.2 Contratos: `origem_portal` na Anamnese; seção, caminhos e esquemas do lado do CM no contrato da 2A.
- [x] 1.3 Composição da Anamnese: operação interna `incorporar_relato_portal` e preservação da origem só com a entrada intacta.
- [x] 1.4 Edge: domínio `relato-portal-cm` (lista, leitura, incorporação) e registro na agregadora; retrato de paridade.
- [x] 1.5 Web: painel "Relatos enviados pela família" no lugar do painel por identificador; Anamnese remontada após incorporar.
- [x] 1.6 Provas: Vitest (incorporação pura, AES-GCM do original, guardas HTTP, composição da Anamnese, tela) e SQL `relato_portal_incorporacao_producao.sql`.
- [x] 1.6.1 Ressalvas da revisão independente do #370 (Administradora, 403, teto, recusas, reversão ensaiada, testes).
- [ ] 1.7 Confirmação: CI remota verde no SHA final; revisão independente em Opus (a coordenação despacha).

## 2. Relato orientado (item 146)

- [x] 2.1 Ler e incorporar explicitamente os enunciados e rótulos selecionados do original versionado e a observação, preservando a proveniência, com regressões focais.
- [x] 2.2 Executar a prova conectada com CM titular, Administradora ativa e negativas, incluindo ausência de leitura pela família. Obter revisão independente antes da ativação.
