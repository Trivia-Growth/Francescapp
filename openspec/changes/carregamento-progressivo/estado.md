# Estado

**Onde está:** fatia 1 integrada à main (#246, squash `1bd34bab`). Fatia 3 (Portal da família e Hoje) na branch `claude/carregamento-progressivo-portal`, base `1bd34bab`, PR em draft. Fatia 2 (Ficha/Visão) depois dela. Sem migration, sem publicação; a medição em produção fica para depois da publicação do lote, pela coordenação.

**Fatia 3, última tarefa concluída:** 4.1. Evidência:

- Causa medida: na abertura do Portal a barra da família ia de 64 a 110, 147 e de volta a 64 px (registro quadro a quadro das alturas e dos estados da casca a 390 px). Depois da mudança fica em 64 px do começo ao fim.
- `verificar:rapido` passou (typecheck, lint). `carregamento-progressivo.test.ts` 11 de 11, com dois casos novos: Hoje pede `/api/agenda` com os avisos pendentes para sempre, e a marca de entrada da família existe só enquanto a lista de vínculos está em leitura e sai com a sessão. Navegação, turno próprio, Portal, entrada e sessão da família: 43 de 43.
- Rodada exploratória (1 amostra, VM carregada): Portal sem acompanhamento CLS 0,517 → 0,085; Portal com acompanhamento publicado 0,297 → 0,046. Comparação final (3 rodadas alternadas) abaixo, quando terminar.

**Próximo passo (fatia 3):** medição final, revisão independente, `verificar:pr`, CI e PR pronto. Depois, fatia 2.

---

Histórico da fatia 1:

**Onde está:** fatia 1 (abertura e telas da equipe e do Financeiro) implementada na branch `claude/carregamento-progressivo`, base `origin/main` @ `65917603`. PR em draft. Sem migration, sem publicação.

**Última tarefa concluída:** 2.4 (falta só a CI de ativação, que roda ao sair de draft). Evidência:

- `pnpm run verificar:rapido`: typecheck passou; lint passou depois de um ajuste (chave por índice justificada em `espera-com-forma.tsx`).
- `pnpm run test:web` (182 arquivos) antes dos ajustes: 2 falhas, ambas tratadas. `integracao-resumo-audiencia` codificava a espera de avisos da Central (removida de propósito; o teste agora prova que os avisos da audiência anterior não liberam os recortes dela). `integracao-lista-casos-rica` quebrava com a pré-carga de `#carteira` (retirada: Casos já tem a sua intenção). Os dois arquivos passaram sozinhos depois.
- `web/carregamento-progressivo.test.ts`: 7 de 7 (adoção única, sessão expirada, outra conta, outro fluxo, aba sem acesso, retorno Google divergente, falha isolada dos indicadores da Central). Com `main.ts` revertido, 2 falham — o teste detecta a regressão.
- Bancada `scripts/prova-celular/carregamento-progressivo.mjs` (build de produção, dublês, 250 ms por leitura, 230 ms na sessão, CPU 4×). Rodada exploratória (1 amostra) com o build final: CLS de Casos 0,026→0,001 (antes do ajuste, a lista sem reserva chegava a 0,38), Seu dia 0,159→0,028, Central 0,070→0,033, Ficha 0,150→0,010, Agenda 0,144→0, Financeiro 0,081→0; Portal 1,32→0,61 (fica para a fatia 3).
- Comparação final, antes (`65917603`) × depois (`13f071ed`), rodadas alternadas, mediana de 3, sob a trava `testes`. "Útil" = primeira pintura útil (ms); FP = primeira pintura; leituras em série contam a sessão.

| Tela (perfil) | Útil | FP | LCP | CLS | INP | GETs / níveis |
|---|---|---|---|---|---|---|
| Entrada (sem sessão) | — | 268 → 272 | 268 → 272 | 0 → 0 | 56 → 48 | 0 |
| Central (Administradora) | 1.543 → 1.229 | 264 → 224 | 1.876 → 1.548 | 0,070 → 0 | 144 → 144 | 6 / 3 → 6 / 2 |
| Seu dia (Case manager) | 1.572 → 1.333 | 260 → 232 | 1.908 → 1.648 | 0,159 → 0,028 | 112 → 120 | 9 / 3 → 9 / 3 |
| Casos (Profissional) | 1.951 → 1.284 | 264 → 236 | 280* → 1.788 | 0,026 → 0,001 | 264 → 264 | 8 / 3 → 8 / 3 |
| Ficha/Visão (Case manager) | 2.349 → 2.199 | 256 → 220 | 2.392 → 2.248 | 0,150 → 0,006 | 128 → 136 | 15 / 3 → 15 / 3 |
| Agenda (Administradora) | 1.852 → 1.583 | 268 → 240 | 268* → 1.320 | 0,144 → 0 | 152 → 152 | 5 / 2 → 5 / 2 |
| Portal da família | 1.465 → 1.199 | 264 → 212 | 2.028 → 1.804 | 1,318 → 0,613 | 120 → 120 | 7 / 3 → 7 / 3 |
| Financeiro | 1.393 → 1.183 | 252 → 224 | 1.872 → 1.672 | 0,081 → 0 | 104 → 104 | 3 / 3 → 3 / 3 |

  \* Antes, o LCP de Casos e Agenda era a tela de entrada piscando (assinatura e imagem); depois ele mede o conteúdo. A FCP "depois" é tardia porque a forma da casca não tem texto: a primeira pintura (FP) é a que conta para ela. Os níveis quase não caem porque a sessão agora termina antes de o pacote acabar de avaliar: o ganho aparece no tempo, não na contagem.
- Revisão independente (subagente, eixo padrões e spec, diff `65917603..13f071ed`): nenhum caminho de adoção indevida. Achados tratados em seguida: barras da espera de Casos sumiam (`::before` com `height: 100%`); teste de audiência enfraquecido (agora Central → Seu dia, e falha se a trava de avisos for retirada — conferido); cenário da spec impreciso sobre antecipações existentes; marca da abertura presa durante a saída (agora sai ao mostrar a casca e em `sair()`); casca recolhida (a forma reserva o trilho); script inserido antes da CSP (agora logo depois do meta da CSP); testes de outra conta, prazo de 15 s e `limpar()` reforçados. 10 de 10 nos dois arquivos.
- Produção anônima (CPU 4×, sem login): com modo de acesso guardado e sem cookie, `/api/sessao` sai entre 1.013 e 1.288 ms hoje; a tela de entrada pinta entre 268 e 1.012 ms. Depois do deploy, a sessão deve sair junto com o HTML; não medido em produção (sem publicação).

- `verificar:pr` em `a8574617`: Vitest relacionado 954 de 954; Playwright completo 265 passados, 14 skipped (os do próprio repositório), 0 falhas. A execução anterior (`91149691`) achou 12 falhas em páginas de bancada sem CSP, que o plugin recusava no servidor de desenvolvimento; corrigido restringindo-o a `web/index.html`.
- CI: o deploy preview `ffcmapp-old` da Netlify falha em todos os PRs recentes (#244 a #248), independente desta mudança.

**Próximo passo:** PR pronto (pr-pronto) e CI de ativação verde. Depois, fatias 2 (Ficha/Visão: dez leituras de terceiro nível, quase todas abaixo da dobra, sob demanda) e 3 (Portal da família: casca familiar com altura variável, CLS 0,61).

**Bloqueadores:** nenhum. Pendente: prova conectada (pilha local) não executada nesta fatia; os tempos são de dublês.

**Decisões vigentes:** design.md, decisões 1 a 7. Nenhuma pendência de confirmação nova.
