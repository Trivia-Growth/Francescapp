# Estado — Fotos privadas de perfis

LittleDev #48, worktree `/home/lucas/worktrees/fotos-perfis-48`, branch `codex/fotos-perfis-48`, base `5311347d9ef51fa2e9e3f728a0a60b0df00893bf`.

- Ações disponíveis em Conta › Minha foto, Administração › Equipe › Gerenciar foto e Ficha › Cadastro › Foto do paciente. A identificação usa `administrar_cadastro`, a gestão de Equipe usa `administrar_concessoes`. O retrato publicado à família segue pelo fluxo existente.
- Miniatura cifrada em tabela privada, com auditoria de leitura e alteração, bloqueio por sessão e alçada e revisão atômica para substituir ou remover. Sem consulta de imagem nas listas nem inclusão em busca ou exportação.
- Em trivia-dev, 65 testes Vitest focais, typecheck Deno e OpenSpec estrito passaram. A pilha descartável confirmou por HTTP acesso próprio e administrativo, sessão dedicada de Família recusada na rota de foto, outro funcionário, caso sem vínculo, formato inválido, retry, conflito e revogação para leitura e escrita.
- Chromium com Vite e fixtures passou em três cenários. Desktop a 1440 px cobriu teclado, foco, Escape, envio, troca, falha, retry, recarga e remoção. Celular a 390 px cobriu toque em Equipe e Cadastro, e a prova de nova sessão confirmou que o retrato pendente desmonta e não passa à outra conta.
- A prova SQL sobre a referência de produção restaurada localmente terminou com `FOTOS_PRIVADAS_PERFIS_OK`. Conferiu grants diretos, atestado, atualização concorrente, retry, remoção, revogação e auditoria. As tentativas iniciais identificaram o lote de origem obrigatório da fixture e o formato do marcador exigido pelo ensaio.
- O draft aguarda revisão independente de padrões e aderência e os gates de ativação. O uso de fotos reais ainda depende de finalidade e fundamento (FR-038), retenção e backups. As provas usam somente contas, casos e imagens fictícios.
