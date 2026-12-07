# Estado — pré-anamnese por link

- Base inicial `16afa6a8` de `origin/main`, worktree isolada com árvore limpa na retomada. A guarda local aceitou o ambiente local e recusou `PGHOST=example.invalid`.
- Recorte textual confirmado em 07/12: família ou responsável autodeclarado, CM responsável com vínculo vigente, entrega manual, sete dias, revogação e envio único. Manter só dados fictícios.
- PR #332 em draft. A tarefa 1.1 passou com `FFCM_BANCO_PARALELO=1 pnpm run verificar:banco scripts/testar-pre-anamnese-producao-local.sh`: 1/1 suíte e ensaio completo contra a referência descartável. A prova confirmou emissão e leitura pelo titular vinculado, recusas de outros perfis e casos, revogação de vínculo e de link, expiração, consumo único, teto de taxa, grants diretos e incorporação atômica com conflito de versão.
- Próximo: prova conectada, captura e integração com o cadastro guiado do PR #330. A coordenação solicita revisão independente após receber o SHA congelado.
- Pendências do item 41: paciente adulto e retenção do original após revisão. Anexos pertencem à segunda fatia do MVP e exigem aprovação da política de upload externo.
