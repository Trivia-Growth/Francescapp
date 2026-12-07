# Proposta — Roteiro "Fechar o mês" no Financeiro (item 34, problema 11 da avaliação de usabilidade)

## Por quê

A avaliação de usabilidade de 06/12/2026 mostrou que o Financeiro consegue consultar o mês, mas não tem caminho para fechá-lo: são seis abas sem ordem, cada uma pede "Consultar", e a apuração não sugere período. Princípio do dono: sequência lógica, um passo de cada vez, com dicas e exemplos esmaecidos.

## O que muda

- **FR-126 (novo, Inicial):** destino "Fechar o mês" na área financeira (primeiro da lateral da conta Financeiro e aba para a Administradora com receita). A pessoa escolhe a competência, com o **mês anterior sugerido**, e segue sete passos em ordem, cada um com estado visível ("Pronto", "Falta …", "Para conferir", "Conferido"):
  1. Cobranças do mês: mensalidades a lançar (o painel "Cobranças do mês" embutido, no mês escolhido, sem botão "Consultar").
  2. Recebimentos pendentes: famílias com saldo do mês; abre o extrato da família ali mesmo para registrar o recebimento.
  3. Turnos encerrados com cobrança a decidir: as famílias com turnos sem cobrança; abre o extrato com as sugestões de avulso.
  4. Despesas do mês: as despesas de todos os casos com data no mês e o total, mais o painel de despesas para lançar ou corrigir.
  5. Apuração por profissional: o período do mês já preenchido, total e pendências por profissional; abre os turnos do profissional sem digitar datas.
  6. Notas fiscais da competência: contagem por tipo e o painel de notas.
  7. Resumo do mês: cobrado, recebido, saldo a receber, a pagar aos profissionais (repasse apurado) e despesas, com o que ainda falta.
- Cada passo carrega sozinho ao abrir o roteiro, deixa voltar a qualquer passo e se atualiza ao terminar um lançamento ou ao sair do passo.

## Fora do escopo

- Nenhuma regra de negócio, rota, RPC, migration ou permissão nova. O roteiro só lê pelas rotas existentes (`extrato`, `catalogo`, `casos/:id/despesas`, `apuracoes`, `notas-fiscais`) e embute os painéis existentes. O Financeiro continua sem acesso clínico.
- "Fechar" não trava nada: não existe ciclo de fechamento gravado (`origem: consulta_aberta` da apuração). O roteiro confere; um fechamento gravado seria outra decisão do dono.
- As abas existentes continuam como estão.
- Produção: nada é publicado por esta fatia.
