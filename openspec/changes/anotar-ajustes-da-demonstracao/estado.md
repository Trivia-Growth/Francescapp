# Estado — Anotações temporárias da demonstração

Item LittleDev #56. Branch `codex/anotar-ajuste-56`, base `2d2b1f848b8c10cc116c53c21230434d23866d92`.

- Entrega: adesão local no menu Conta, ação Anotar ajuste nas telas autenticadas entre 14 e 20/12/2026 em Brasília e exportação `.txt` da conta confirmada. O relógio do navegador determina a janela. A expiração preserva as notas e o download.
- Vitest focal `web/anotacoes-ajustes.test.ts`: 12 casos, incluindo limites exatos em Brasília, falha por quota, separação por conta e títulos estáveis.
- Chromium local com API fictícia, um worker sob `ffcm-testes`: 3 casos. Em 1440 px, adesão e Escape pelo teclado, foco devolvido, duas notas em Anamnese e Saúde e exportação após recarregar. Em 390 e 320 px, toque, ausência de rolagem horizontal a 320 px, quota, corte em aba aberta e exportação pós-janela. A sessão pendente oculta o editor e a conta seguinte não herda preferências, notas ou rascunho.
- Limites: textos persistem no armazenamento deste navegador até sua limpeza. A tela e a exportação usam títulos mapeados. A prova usa relógio controlado, Vite em loopback e nenhuma API remota. Próximo passo: revisão independente do draft.
