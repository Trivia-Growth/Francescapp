# Tasks

## 1. 2C-1 · nome de preferência (PR próprio, migration 20261219980000)

- [x] 1.1 Migration: histórico imutável, papel dono, RPC `api.cadastro_familia`, chave desligada, aviso `cadastro_familia` na projeção v2 e nota de reversão (rascunho em `supabase/drafts/`).
- [x] 1.2 Contrato e cifra: `packages/contracts/src/cadastro-familia.ts`, domínio AAD do histórico em `rpc.ts` e `cifra-autenticada.ts`; contrato de avisos v3.
- [x] 1.3 Edge: módulo `cadastro-familia`, registro na agregadora e na tabela de encaminhamento, TOML gerado (44 variáveis), retrato de paridade com as quatro entradas novas.
- [x] 1.4 Web: cartão do Portal (passo a passo) e painel "Alterações feitas pela família" em "Gestão do caso"; link do aviso.
- [x] 1.5 Provas escritas: Vitest focal (módulo com AES-GCM, guardas HTTP, avisos v2/v3, telas, cifra) e SQL `supabase/tests/cadastro_familia_producao.sql` para o ensaio sobre produção.
- [x] 1.5.1 Ressalvas da revisão independente do #368 (reversão ensaiada, guarda, regra de texto, testes, operação da chave).
- [ ] 1.6 Confirmação: CI remota (`verificar-ativacao`, `verificar-banco` com o ensaio sobre produção) verde no SHA final; revisão independente em Opus (a coordenação despacha). HTTP e Chromium conectados não executados (regime de 14/12, sem bancada local).

## 2. 2C-2 · contatos da própria conta (PR próprio, migration 20261220100000)

- [x] 2.1 Migration `20261220100000`: coluna `familia_usuario_id` no contato, histórico `cadastro.alteracao_contato_familia`, RPC própria `api.contato_familia` (consultar, incluir, corrigir, historico, desfazer), chave `ffcm.portal_familia.contatos_familia_ativa` desligada (fecha só a família), aviso pelo tipo `cadastro_familia`, reversão completa e guarda de reaplicação.
- [x] 2.2 Edge `contato-familia`, contrato `contato-familia.ts`, domínio AAD do histórico ampliado à tabela nova, tela "Seus contatos para a equipe" e painel "Contatos alterados pela família".
- [x] 2.3 Provas: SQL `contatos_familia_producao.sql` e `contatos_familia_reversao_producao.sql`; Vitest do módulo (AES-GCM, guardas) e das telas.
- [x] 2.4 Revisão independente do #371 (coordenação): achado 1 corrigido (Desfazer restaura o envelope anterior guardado no banco, sem recifrar); achado 2 (origem pelo ID); lacunas fechadas: `corrigir` por P, C, A, F, S e família de outro caso, limite de 10 em 24 h, aviso ao substituto e nenhum aviso a quem não lidera, replay em outro caso, cadeia com envelopes recifrados (SQL), HTTP conectado com cifra real (`scripts/e2e-conectado/contatos-familia.mjs`) e Chromium (`scripts/prova-celular/contatos-familia.pw.ts`).
- [ ] 2.5 Confirmação: CI remota verde no SHA final.
