# Estado

**Onde está:** fatia 1 integrada à main (#246, squash `1bd34bab`). Fatia 3 (Portal da família e Hoje) na branch `claude/carregamento-progressivo-portal`, base `1bd34bab`, PR em draft. Fatia 2 (Ficha/Visão) depois dela. Sem migration, sem publicação; a medição em produção fica para depois da publicação do lote, pela coordenação.

**Fatia 3, última tarefa concluída:** 4.2 (falta a CI de ativação, que roda fora de draft). Evidência:

- Causa medida: na abertura do Portal a barra da família ia de 64 a 110, 147 e de volta a 64 px (registro quadro a quadro das alturas e dos estados da casca a 390 px). Depois da mudança fica em 64 px do começo ao fim.
- `verificar:rapido` passou (typecheck, lint). `carregamento-progressivo.test.ts` 11 de 11, com dois casos novos: Hoje pede `/api/agenda` com os avisos pendentes para sempre, e a marca de entrada da família existe só enquanto a lista de vínculos está em leitura e sai com a sessão. Navegação, turno próprio, Portal, entrada e sessão da família: 43 de 43.
- Comparação final, antes (`1bd34bab`) × depois (build com as correções da revisão), rodadas alternadas, mediana de 3, CPU 4×, sob a trava `testes`:

| Tela | Útil | FP | LCP | CLS | INP |
|---|---|---|---|---|---|
| Entrada (sem sessão) | — | 268 → 272 | 268 → 272 | 0 → 0 | 64 → 56 |
| Hoje (Profissional) | 1.864 → 1.677 | 240 → 252 | 1.740 → 1.812 | 0 → 0,011 | 112 → 120 |
| Portal (sem acompanhamento) | 2.223 → 2.231 | 244 → 248 | 1.940 → 1.948 | 0,314 → 0,064 | 112 → 112 |
| Portal (acompanhamento publicado) | 2.310 → 2.335 | 248 → 264 | 2.012 → 2.044 | 0,297 → 0,046 | 120 → 128 |

  O ganho da fatia está no CLS: tempos e níveis ficam dentro do ruído (7 GETs em 3 níveis antes e depois; o terceiro nível do Portal depende do id vindo da lista de vínculos, e o do Hoje é módulo e CPU). O CLS restante do Portal (0,046 a 0,064) é a barra inferior da família (8 px) e o bloco de identidade que ganha idade e condição; sem acompanhamento, a faixa de abas volta depois do 404 (decisão 11). O de Hoje é a forma do turno, mais alta que "Nenhum turno previsto".
  A bancada passou a reconhecer "Consultando" e "Preparando" e `<output>` como espera: os números de útil desta tabela não se comparam com os da fatia 1, só entre si.
- Revisão independente (subagente, diff `1bd34bab..cdc53915`): dois achados importantes, tratados. A marca de pendência podia ficar presa (rota direta como `#paciente/…/dados` ou `#regras`, falha da lista, `limparContextoCarteira` religando); agora ela acompanha só a leitura de vínculos em voo (`leituraEntradaFamiliar`), e há testes para 503 e para `#regras` direta. O cenário da spec foi restrito à família com uma pessoa, com o custo da escolha entre pessoas registrado (decisão 8). Também: `data-conta-familia` removido (nada lia), pré-carga do Hoje fora do modo técnico, seletor da bancada. `carregamento-progressivo.test.ts` 13 de 13; família, casca e lista 47 de 47.
- Limitação: jsdom não avalia `:has`; o efeito visual da barra é provado pela bancada (registro de alturas e CLS), não por teste unitário.

- Merge da `origin/main` (`dd2095de`, tour de primeiro acesso) sem conflito. `verificar:pr` em `66ac7514`: Vitest relacionado 301 de 301; Playwright completo 265 passados, 14 skipped (os do repositório), 0 falhas.

**Próximo passo (fatia 3):** PR #254 pronto e CI de ativação verde. Fatia 2 (Ficha/Visão) em `claude/carregamento-progressivo-ficha`.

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

---

## Fatia 2 · Ficha/Visão

**Onde está:** branch `claude/carregamento-progressivo-ficha`, base `origin/main` (com a fatia 1). Última tarefa concluída: 3.1, com revisão.

- `Bloco` da Visão lê sob demanda (design, seção "Fatia 2"). `visao-caso.test.ts` 23 de 23, com dois casos novos: bloco abaixo da dobra só lê quando o observador avisa (falha com o código anterior, conferido) e bloco que nasce na vista lê sem esperar o observador. Com `integracao-visao-acesso` e `ficha-integrada`: 57 de 57.
- Comparação, antes (`origin/main`) × depois, rodadas alternadas, mediana de 5, CPU 4×, Case manager a 390 px:

| | Útil | FP | LCP | CLS | INP | Leituras na abertura |
|---|---|---|---|---|---|---|
| Ficha/Visão | 2.207 → 2.250 | 248 → 232 | 2.260 → 2.288 | 0,006 → 0,006 | 136 → 128 | 17 → 11 |

  As seis leituras que saem do caminho da abertura são plano, rede, documentos, tarefas, anamnese e prévia dos relatos; elas saem quando a pessoa rola. A primeira dobra (etapa, andamento, pendências, linha do tempo) sai no mesmo instante de antes (1.838–1.856 ms contra 1.828–1.846 ms). O ganho em tempo não aparece com dublês de latência fixa: menos leituras em paralelo pesam na Edge e na rede do celular, a medir em produção depois da publicação. "Completa" deixa de existir na abertura, de propósito: os blocos abaixo da dobra ficam em espera até a rolagem.
- Uma primeira versão esperava o observador também para os blocos já visíveis (mediana 2.222 → 2.475 ms); corrigido com a conferência de posição na montagem.

- Revisão independente (subagente, diff `origin/main..c2fb86a5`): nenhum defeito de produto. Tratados: Documentos volta a ler na abertura (`imediato`), porque a recusa dele tira a aba da Ficha e isso não pode depender da rolagem; três provas locais que esperavam conteúdo abaixo da dobra sem rolar agora rolam até o bloco; texto do design. Rolagem: a página rola no documento, então o observador com a raiz padrão vale.
- Provas locais: `detalhe-francescato.mjs … smoke` passou (390 e 1440). `francescato.mjs` falha em `medirFase` (linha 350, espera da marca de ação) também na `origin/main`, sem relação com esta fatia; fica registrado como pré-existente. `vinculo-caso-integrado.mjs` exige a pilha conectada e não foi executado (bloqueio desta verificação, não sucesso).

- Merge da `origin/main` (`8606ca32`) sem conflito; Visão, acesso da Visão e Ficha integrada 57 de 57. Primeiro `verificar:pr` (`d7ea8168`): Vitest relacionado 308 de 308; Playwright com 6 falhas em `ficha-primitivas.pw.ts` ("índice … por teclado"), que esperava nenhum bloco em espera antes de abrir o índice. Ajustada para esperar a rede quieta (a garantia, "abrir o índice não consulta nada", continua); o arquivo passou sozinho, 10 de 10.

**Próximo passo:** `verificar:pr` do HEAD, CI e PR pronto.
