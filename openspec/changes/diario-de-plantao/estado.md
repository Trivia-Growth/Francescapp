# Estado — Diário da AT (F3)

Worktree isolada a partir de `origin/main` em `16afa6a8`. A sessão Claude anterior foi encerrada pela coordenação. A árvore estava limpa e a guarda local aceitou o ambiente. Documento da Edilaine e análise de lacunas conferidos.

A tarefa 10.1 foi verificada com `FFCM_BANCO_PARALELO=1 pnpm run verificar:banco` (1/1, saída 0). O ensaio aplicou a migração no esquema de produção restaurado em banco descartável sem rede. A prova SQL abriu plantões com e sem escala, recusou abertura por familiar e em outro caso, e publicou cinco respostas cifradas sem gerar eventos estruturados. A suíte reaproveita as provas de vínculo revogado, acesso direto e autoria do rascunho. A autorização usa vínculo vigente. A origem da abertura vem do banco e fica desconhecida nos turnos anteriores.

O PR #331 está em draft. A tarefa 10.2 foi verificada por `pnpm run verificar:rapido` (saída 0), Vitest (12 testes em ficha e consolidado) e Playwright (5 provas da ficha, com alvos de 44 px, foco e largura móvel). O atalho do profissional assistencial abre o diário no turno próprio. O rascunho fica cifrado no servidor e a nova narrativa aparece no consolidado em tela da equipe. A integração de respostas textuais à exportação PDF e à audiência familiar segue fora desta fatia.

## Prova conectada da F3

A prova em Chromium com Auth, PostgREST, Edge Deno, Supavisor e banco descartável passou com `DIARIO_AT_CONECTADO_OK`. O profissional fictício abriu o turno sem escala, recuperou o rascunho após recarregar, publicou cinco respostas cifradas e duas pendências e recebeu 403 na leitura direta por outro caso. `/api/financeiro/audiencia` e `/api/avisos` devolveram 503 na fixture. Essas rotas não participam do diário. As capturas mostram o rascunho recuperado com a opção emocional legível e selecionada em [390 px](capturas/diario-at-390.png) e [1440 px](capturas/diario-at-1440.png).

Para repetir na worktree, com Node e dependências do projeto:

```bash
FFCM_PILHA_SUPAVISOR=1 FFCM_PILHA_COFRE=pooler pnpm run pilha rodar sessao -- bash -euc '
scripts/local/pilha-edge-local.sh migrar
pnpm run -s build:web > "$TMPDIR/diario-build.log" 2>&1
pnpm run -s pilha servir api FFCM_AUTH_ATIVADO=true FFCM_PACIENTES_ATIVADO=true FFCM_FICHA_PLANTAO_ATIVO=true FFCM_ESTADO_EMOCIONAL_ATIVO=true FFCM_PAPEL_DECLARADO_ATIVO=true FFCM_CAMPO_EXTRA_PLANO_ATIVO=true > "$TMPDIR/diario-servidor.log" 2>&1 &
servidor=$!
trap "kill $servidor 2>/dev/null || true" EXIT
for espera in $(seq 1 30); do
  if curl -fsS "http://localhost:$FFCM_SERVIDOR_LOCAL_PORTA/" >/dev/null 2>&1; then break; fi
  if ! kill -0 "$servidor" 2>/dev/null; then tail -25 "$TMPDIR/diario-servidor.log"; exit 1; fi
  sleep 1
done
scripts/local/com-trava.sh testes scripts/local/guarda-local.sh node --experimental-transform-types scripts/e2e-conectado/diario-at.mjs openspec/changes/diario-de-plantao/capturas
'
```

A bancada usa a pessoa fictícia 2 do lote `sessao` e encerra o slot descartável ao sair. A revisão independente, o selo e a ativação seguem pendentes no PR #331. Nenhuma operação em produção.
