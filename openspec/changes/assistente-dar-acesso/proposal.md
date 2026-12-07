# Proposta — Assistente "Dar acesso a alguém" (item 34, problema 2 da avaliação de usabilidade)

## Por quê

A avaliação de usabilidade de 06/12/2026 (problema 2, gravidade Alta) mostrou que dar acesso a uma pessoa nova exige três telas com vocabulário de sistema (Equipe › "Convidar alguém" com "Pré-conceder acesso", Acessos › "Novo acesso" e Ficha › "Equipe com acesso"/"Acesso da família"), e que nenhuma delas diz qual é o próximo passo. A Administradora não consegue fazer isso sozinha.

## O que muda

- **FR-125 (novo, Inicial):** um assistente único "Dar acesso a alguém", em quatro passos — quem é, o que vai fazer (Profissional, Financeiro, Família, com explicação simples), a quais casos e como entra (Google da empresa ou e-mail e senha), revisar e confirmar com o motivo guardado no histórico — e uma mensagem final que diz o que a pessoa recebe e o que ainda falta.
- **Administradora:** área "Dar acesso a alguém" no topo de Administração › Pessoas e acessos. Cria a conta (rota de Acessos; Financeiro por Google pela concessão de equipe) e liga os casos (vínculo de equipe; acesso da família) quando o servidor já permite. Reconhece pelo e-mail quem já tem conta e só liga os casos.
- **CM responsável (decisão D3):** o mesmo assistente, aberto em "Meus casos", só para equipe e família dos casos que ele gere, com contas que já existem. Não cria conta.
- **Problema 1, versão G, dentro do assistente:** a conferência das barreiras roda sozinha na hora de confirmar; o resultado do próprio envio é reconhecido sem perguntar; só aparece uma pergunta concreta quando há de fato um envio anterior sem conferência.

## Fora do escopo

- Nenhuma regra de servidor ou banco muda. Os passos que o servidor ainda não permite na criação (ligar casos a quem entra por Google antes da primeira entrada; ligar a família antes de confirmar o código) ficam para depois, com a mensagem final dizendo isso e o assistente reconhecendo a pessoa quando ela voltar.
- As telas Equipe, Convidar alguém, Acessos, Equipe com acesso e Acesso da família continuam como estão (textos são de outra frente).
- Perfil Administrador fica fora do assistente (continua em Acessos).
- Produção: nada é publicado por esta fatia.
