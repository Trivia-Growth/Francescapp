# Estado — Anotações temporárias da demonstração

Item LittleDev #56. Branch `codex/anotar-ajuste-56`, base `2d2b1f848b8c10cc116c53c21230434d23866d92`.

- Entrega: adesão local no menu Conta, ação Anotar ajuste nas telas autenticadas entre 14 e 20/12/2026 em Brasília e exportação `.txt` da conta confirmada. O relógio do navegador determina a janela. A expiração preserva as notas e o download.
- Vitest focal `web/anotacoes-ajustes.test.ts`: 12 casos, incluindo limites exatos em Brasília, falha por quota, separação por conta e títulos estáveis.
- Chromium local com API fictícia, um worker sob `ffcm-testes`: 3 casos. Em 1440 px, adesão e Escape pelo teclado, foco devolvido, duas notas em Anamnese e Saúde e exportação após recarregar. Em 390 e 320 px, toque, ausência de rolagem horizontal a 320 px, quota, corte em aba aberta e exportação pós-janela. A sessão pendente oculta o editor e a conta seguinte não herda preferências, notas ou rascunho.
- Limites: textos persistem no armazenamento deste navegador até sua limpeza. A tela e a exportação usam títulos mapeados. A prova usa relógio controlado, Vite em loopback e nenhuma API remota. Próximo passo: revisão independente do draft.


## Revisão de saída

- Sair com notas da conta abre um aviso de remoção, durante e depois da janela. Exportar mantém o aviso aberto para conferir o arquivo. Voltar mantém a sessão. Sair aciona a saída existente e a confirmação de rascunho da Ficha, quando aplicável.
- A limpeza da origem apaga as notas e a adesão, inclusive para outras abas. A exportação ocorre no navegador enquanto a casca autenticada estiver disponível. Uma saída sem confirmação por falta de rede continua sujeita à tentativa existente.
- Vitest focal com semáforo, 27 casos em anotações, saída e limpeza. Chromium local com um worker sob `ffcm-testes`, cinco cenários aprovados. O caso de desktop foi repetido após esperar a montagem da Ficha antes de acionar Conta.
- Provas da saída: foco inicial seguro, Voltar e devolução do foco, falha explícita na exportação e arquivo exato após nova tentativa, continuidade da confirmação do rascunho, limpeza após saída e nova entrada, toque a 390 px após o prazo e saída normal da segunda conta sem notas.
