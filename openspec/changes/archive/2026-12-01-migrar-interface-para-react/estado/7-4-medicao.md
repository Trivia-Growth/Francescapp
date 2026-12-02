# Tarefa 7.4 — medição final contra D8 e `DESIGN.md`

- **Medição (main `a124b32`, 01/12/2026):** JavaScript inicial de 263,2 KiB (gzip -9, 6
  arquivos, inclusive `modulepreload`), +84,1 KiB contra 179,1 KiB antes do React. Passa do
  limite de +70 KiB da D8, e a decisão volta à coordenação. A composição e as frentes de
  redução estão na D8 de `design.md`. O total por rota é de 373,8 KiB em 44 chunks.
- **`DESIGN.md`:** atualizado para o estado real. O frontmatter traz os tokens do Sistema
  (cores, escala tipográfica, raios pílula/10/24/16, alvo de 46 px, lateral de 240 px, trilho
  de 80 px, componentes). A prosa diz de onde vêm os valores (`tema.css`), que `styles.css`
  não tem seletor de classe, a escala nova, a gaveta abaixo de 1024 px, o botão em pílula e
  a área de texto com raio 10 px e 120 px. `pnpm run verificar:base` passou.
- **Não feito:** sincronizar as specs e arquivar a mudança. Antes disso, a coordenação
  precisa decidir o saldo da D8, e `tasks.md` ainda tem itens abertos: 4.1–4.4, 5.1–5.3 e
  6.1–6.5, sem marcação apesar das fatias entregues (precisam de conferência com evidência,
  não de marcação em lote); A2, A4, A7 e A8; V2, V3 e V4. A 7.4 continua aberta.
