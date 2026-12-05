# Estado

**Onde está:** fatia 1 (abertura e telas da equipe e do Financeiro) implementada na branch `claude/carregamento-progressivo`, base `origin/main` @ `65917603`. PR em draft. Sem migration, sem publicação.

**Última tarefa concluída:** 2.3. Evidência:

- `pnpm run verificar:rapido`: typecheck passou; lint passou depois de um ajuste (chave por índice justificada em `espera-com-forma.tsx`).
- `pnpm run test:web` (182 arquivos) antes dos ajustes: 2 falhas, ambas tratadas. `integracao-resumo-audiencia` codificava a espera de avisos da Central (removida de propósito; o teste agora prova que os avisos da audiência anterior não liberam os recortes dela). `integracao-lista-casos-rica` quebrava com a pré-carga de `#carteira` (retirada: Casos já tem a sua intenção). Os dois arquivos passaram sozinhos depois.
- `web/carregamento-progressivo.test.ts`: 7 de 7 (adoção única, sessão expirada, outra conta, outro fluxo, aba sem acesso, retorno Google divergente, falha isolada dos indicadores da Central). Com `main.ts` revertido, 2 falham — o teste detecta a regressão.
- Bancada `scripts/prova-celular/carregamento-progressivo.mjs` (build de produção, dublês, 250 ms por leitura, 230 ms na sessão, CPU 4×). Rodada exploratória (1 amostra) com o build final: CLS de Casos 0,026→0,001 (antes do ajuste, a lista sem reserva chegava a 0,38), Seu dia 0,159→0,028, Central 0,070→0,033, Ficha 0,150→0,010, Agenda 0,144→0, Financeiro 0,081→0; Portal 1,32→0,61 (fica para a fatia 3). Comparação final alternada (3 rodadas) em andamento.
- Produção anônima (CPU 4×, sem login): com modo de acesso guardado e sem cookie, `/api/sessao` sai entre 1.013 e 1.288 ms hoje; a tela de entrada pinta entre 268 e 1.012 ms. Depois do deploy, a sessão deve sair junto com o HTML; não medido em produção (sem publicação).

**Próximo passo:** registrar a comparação final, revisão independente, `verificar:pr`, CI e PR pronto (tarefa 2.4). Depois, fatias 2 (Ficha/Visão) e 3 (Portal da família).

**Bloqueadores:** nenhum. Pendente: prova conectada (pilha local) não executada nesta fatia; os tempos são de dublês.

**Decisões vigentes:** design.md, decisões 1 a 7. Nenhuma pendência de confirmação nova.
