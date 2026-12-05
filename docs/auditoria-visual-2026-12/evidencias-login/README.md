# Redesign do login · evidências para aceite

O pedido mais recente resultou na [entrada em tela inteira](tela-inteira/README.md). Abaixo estão as evidências da versão anterior do PR.

[PR #213](https://github.com/Trivia-Growth/Francescapp/pull/213) · OpenSpec `redesign-experiencia-francescato`, tarefa L1 · base `c90a3448`

| Evidência | Celular · 390 × 844 | Desktop · 1440 × 900 |
|---|---|---|
| Referência aprovada, login anterior e login implementado | [R9 e builds](comparativo-390.webp) | [R8 e builds](comparativo-1440.webp) |
| Variações de composição | [Poltrona e skyline](variantes-390.webp) | [Poltrona e skyline](variantes-1440.webp) |

R8 e o recorte da Central em R9 vêm de `21.png` e `22.png`, respectivamente. Orientam assinatura, proporções, calor da imagem, tipografia e acabamento dos controles. As duas referências retratam a Central e orientam a adaptação para a jornada de entrada.

A **poltrona** foi escolhida porque dá continuidade ao acolhimento da Central. O vaso, os ramos e a luz da fotografia fornecida trazem a presença botânica ao quadro. Na alternativa São Paulo, o skyline já usado em Casos funcionou como uma faixa de contexto institucional. A poltrona ocupou melhor a coluna larga e continuou identificável no recorte mais raso do celular.

O desktop distribui acolhimento e entrada em dois eixos. No celular o formulário vem logo após a imagem e o Google é a primeira ação. A marca oficial vem de `web/public/convite-familiar/assets/francescato-assinatura.jpg`, recortada para preservar o traço branco sobre oliva. A fotografia vem de `web/assets/poltrona.webp`, em variantes WebP de 640 e 1120 px. As fontes locais são as do Design System.

[Sequência de movimento do cartão](movimento.webp) aos 0, 70 e 240 ms. A entrada desloca o cartão 8 px e usa opacidade inicial de 92%. Com preferência de redução, os controles aparecem na posição final. No Chromium, o atalho de conteúdo precedeu Google e as áreas de e-mail e de acesso técnico abriram por teclado. Os retornos 401 fictícios apareceram nas regiões de feedback. Axe com zero violações WCAG A/AA nas áreas examinadas em 390 e 1440 px. Contrastes calculados pelos tokens: título sobre marfim 13,36:1, texto auxiliar no cartão 5,57:1, botão Google 13,81:1 e foco no cartão 6,80:1. A fotografia é decorativa e o texto fica em superfície sólida. A prova cobre semântica, foco e anúncios declarados no DOM. A leitura com tecnologia assistiva em aparelho depende do aceite manual.

## Como conferir

Abra o build local (`pnpm run build:web` e preview do Vite em loopback), sem sessão. Confira a assinatura, o Google na primeira ação e os dois avisos em 390 × 844 e 1440 × 900. Tab deve alcançar o atalho e o Google. Enter ou Espaço deve revelar as alternativas e seus campos. Repita com movimento reduzido. Em ambiente fictício, preencha `equipe@example.test` com senha incorreta e confira que o acesso é negado e que a mensagem fica visível. Use a prova Playwright `acesso-casca-sistema.pw.ts` para o POST e retorno Google simulado, inclusive fluxo divergente. O provedor Google real depende de conta e origem autorizadas.

## Desempenho observado

Builds de produção servidos em loopback pelo preview do Vite, com Chromium 159.0.8154.6 e Node 24.22.3. Sete navegações frias por build e largura, contexto novo por navegação, DPR 1, sem limitação artificial, service worker bloqueado, API fictícia e movimento padrão. LCP e CLS observados desde a navegação com `PerformanceObserver`. O candidato de LCP passou do título à fotografia.

| Viewport | LCP antes · mín / mediana / máx | LCP depois · mín / mediana / máx | CLS máximo antes → depois |
|---|---:|---:|---:|
| 390 × 844 | 436 / 444 / 484 ms | 84 / 88 / 140 ms | 0 → 0 |
| 1440 × 900 | 428 / 436 / 452 ms | 84 / 92 / 108 ms | 0 → 0,00008 |

Amostras na ordem de execução, em ms.

- 390, antes: 484, 444, 440, 440, 456, 444, 436. Depois: 140, 88, 84, 88, 92, 88, 84.
- 1440, antes: 436, 436, 428, 428, 452, 436, 428. Depois: 84, 92, 108, 104, 92, 88, 88.

A mídia inicial medida a DPR 1 soma 29.316 bytes encodados, com assinatura de 10.308 e fotografia de 19.008. Antes, o JPEG da assinatura tinha 79.582 bytes. Em DPR 2 no desktop, a seleção confirmou a variante de 1120 px com 46.172 bytes. Proporções reservadas no HTML e CSS. O CLS residual no desktop registrou um ajuste de três pixels em um nó reportado sem identificador. Zero violações inesperadas da CSP nas amostras.

## Revisão e regressão

Revisão independente de Padrões e Spec no diff `c90a3448...79e34070`, com dois achados de baixa severidade. Padrões pediu retirar a dependência do filtro de marca da casca. Spec pediu rastrear L1 pelo FR-035 e pelos cenários de retorno de login Google. As duas correções foram aplicadas. Comparação estrutural confirmou os mesmos atributos em 20 elementos de autenticação, feedback e CSP. O build local manteve Trusted Types ativo e passou pela prova da origem em loopback. Os oito cenários de `acesso-casca-sistema.pw.ts` passaram, incluindo retorno Google autorizado e divergente.

A primeira execução do gate de ativação passou lint, typecheck, Deno, 2.760 testes Vitest, build e CSP. No Chromium, 254 passaram, 14 cenários opcionais ficaram pulados e um cenário da Ficha atingiu 30 s ao esperar a requisição do módulo Diário. Reprovação registrada. O resultado do selo, a investigação do cenário e as provas adicionais de autorização ficam no [PR #213](https://github.com/Trivia-Growth/Francescapp/pull/213).
