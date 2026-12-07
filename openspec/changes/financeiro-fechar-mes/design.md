# Design — financeiro-fechar-mes

## Decisões

- **D1 — Só leitura pelas rotas existentes, agregação no cliente.** O resumo do mês vem de: extrato da competência (passos 1, 2, 3 e cobrado/recebido), despesas de cada caso do catálogo filtradas pela data no mês (passo 4), apuração de cada profissional do catálogo no período do mês (passo 5) e lista de notas da competência (passo 6). Despesas e apuração custam uma chamada por caso e por profissional; rodam com no máximo 3 em paralelo e só ao abrir o roteiro, ao trocar de mês ou ao sair do passo correspondente. Sem RPC nova (KISS, "meça antes de otimizar"): a medida na pilha local fica registrada no `estado.md`. Se o número de casos/profissionais tornar a abertura lenta, a saída é uma RPC de resumo com prova própria — não antecipada.
- **D2 — Falha não vira número.** Se qualquer chamada de uma fonte falhar, a fonte inteira fica em erro com "Tentar de novo"; nenhum total parcial é apresentado como do mês. `sem_permissao` esquece a retomada, como no resto da área.
- **D3 — Estados derivados, sem regra nova.** "Falta" só onde o dado já diz o que falta: mensalidade com contrato e não lançada (passo 1), saldo do mês maior que zero (passo 2), `turnos_sem_cobranca` (passo 3), pendências da apuração (passo 5). Despesas e notas não têm "falta" definida no negócio: ficam "Para conferir" até a pessoa abrir o passo, e então "Conferido" (memória da sessão, como os filtros retomáveis).
- **D4 — Reaproveitar painéis.** Passo 1 embute `PainelMensal` com o mês fixo (sem seletor e sem "Consultar"); passos 2 e 3 embutem `PainelFamilias` do caso escolhido com consulta ao abrir; passo 4 embute `Despesas`; passo 5 embute `Apuracao` com profissional e período preenchidos e consulta ao abrir; passo 6 embute `PainelNotasFiscais`. A barreira de gravação continua: com gravação em curso não se troca de passo nem de aba.
- **D5 — Competência sugerida.** Mês anterior ao de hoje no fuso de São Paulo; lista dos meses recentes como na aba "Cobranças do mês". A competência e o passo voltam ao reabrir na mesma sessão (retomada existente, por identidade e sessão).

## Ameaças (security-threat-model, recorte)

- **Ativo:** dados financeiros de famílias e repasse de profissionais. **Fronteira:** navegador → proxy Netlify → Edge `api` → banco, inalterada.
- **Abuso: perfil sem audiência financeira abre o roteiro.** A tela só monta dentro da área financeira já protegida; cada leitura usa rota existente que confere sessão e audiência no servidor e no banco. Prova: CM/Profissional/Família recebem 403 nas rotas usadas e não veem o destino.
- **Abuso: Financeiro chega a dado clínico pelo roteiro.** O roteiro não chama rota clínica e mostra só nome do caso (catálogo) e números. Prova: rota clínica com a sessão Financeiro continua 403.
- **Abuso: resposta atrasada de outro mês pinta o atual.** Cada fonte descarta resposta de geração antiga (mesmo padrão `useCiclo`).
- **Volume:** N chamadas por abertura (D1) com limite de paralelismo; sem cache de dado financeiro.
