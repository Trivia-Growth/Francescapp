## Por que

Decisão do dono de 06/12/2026 (revisão das jornadas): o responsável da tarefa passa a ser uma **conta da equipe**, atribuída pelo CM responsável ou pela Administradora, e quem recebe vê as suas tarefas. Até aqui o responsável era texto livre dentro do conteúdo cifrado da tarefa (FR-017).

## Decisões (coordenação, 06/12/2026)

1. A profissional do caso que não é CM continua criando e editando tarefas (descrição, prazo, prioridade, estado, conclusão), mas **não escolhe nem troca o responsável**. A tarefa criada por ela nasce sem responsável-conta até o CM ou a Administradora atribuir. O banco recusa atribuição de quem não é CM responsável vigente (titular ou substituto, com vínculo) nem Administradora (`cadastro.gere_caso`).
2. Pode ser responsável só uma conta ativa com vínculo vigente ao caso: profissional (o próprio CM incluído), ou a Administradora se tiver vínculo. Família e Financeiro, nunca.
3. Responsável que perde o vínculo: a atribuição fica como histórico, a tela marca "sem acesso ao caso" para o CM reatribuir, e a tarefa sai de "Minhas tarefas" dessa pessoa.
4. Quem recebe vê as suas tarefas no bloco **"Minhas tarefas"** do Hoje do profissional (pendentes e em andamento, em todos os casos com vínculo, por prazo, com link para a seção Tarefas do caso). Sem push nem e-mail (decisão 2 do dono).
5. Tarefas antigas: o responsável em texto é exibido como está. CM ou Administradora pode atribuir uma conta, e o texto continua no conteúdo e no histórico de versões, sem migração de dado.
6. A Administradora passa a **ler** a seção Tarefas de qualquer caso e atribuir o responsável, sem criar nem editar conteúdo, com a leitura auditada como na D5.
   - **Revogada em 14/12/2026** (decisão do dono, D1 de `administrador-edita-sem-vinculo`): a Administradora também cria e edita tarefas de qualquer caso, sem vínculo, com auditoria marcada como acesso administrativo. A regra do responsável (item 2) não muda.
7. Conversão de registro em tarefa (Diário e Meu turno): **nenhum responsável em texto nas tarefas novas**. Quem gere o caso (CM responsável ou Administradora) recebe, na própria conversão, um seletor de conta opcional. A atribuição acontece logo depois da conversão atômica, numa chamada separada; se falhar, a tarefa fica sem responsável e a tela avisa. Para os demais, a tarefa nasce sem responsável.

## O que muda

- Migration `20261215200000_tarefa_atribuicao.sql`:
  - tabela `cadastro.tarefa_atribuicao`, append-only e versionada por tarefa, com FK para tarefa, caso, conta responsável, autor e evento de auditoria;
  - RPC `api.tarefa_atribuicao` (consultar, atribuir, minhas), com admissão por `operacao.central_admitir` e auditoria do aceite e da recusa;
  - leitura das tarefas pela Administradora, por âncora única em `api.tarefa_cuidado_operacao_privada`, mais uma policy permissiva nova. Gravar conteúdo continua só da profissional com vínculo.
- Por que não é coluna na versão da tarefa: o conteúdo é cifrado com AAD amarrado ao registro e à versão. Trocar o responsável não pode exigir recifrar o conteúdo.
- Edge: `GET|POST /api/pacientes/:paciente_id/tarefas/responsaveis` no domínio `tarefas-cuidado` e `GET /api/meus-casos/tarefas` no domínio `meus-casos`. Ficam nas mesmas funções e prefixos, sem variável de assinatura nova na Netlify. Os nomes das contas são decifrados na borda, depois de a RPC aceitar.
- Contrato: `responsavel` em texto vira opcional no conteúdo da tarefa, e as tarefas novas não o gravam.
- Front: a seção Tarefas mostra a conta (ou o texto antigo, ou "Sem responsável") e, para quem gere o caso, o seletor de responsável. A Administradora vê a seção. O Hoje do profissional ganha o bloco "Minhas tarefas".

## Efeitos declarados (revisão independente de 06/12/2026)

- A prova de autorização da leitura (`autorizacao_somente`) e a leitura de versão para exportação de tarefas passam a admitir a Administradora em qualquer caso. Com isso:
  - ela lê o recibo da conversão de ocorrência do turno;
  - a tentativa dela de converter continua recusada pela gravação, mas o código de erro passa a ser `conflito`;
  - na exportação de um caso, as versões de tarefa entram para ela.
  - Tudo isso é coerente com a D5. A prova de `autorizacao_somente` está na fase D.
- O gerador cria a regra Netlify `/api/meus-casos/*` como curinga do prefixo. A função `meus-casos` só atende `/api/meus-casos` e `/api/meus-casos/tarefas`; qualquer outro caminho cai em 404 na própria função.

## Fora do escopo

- Nada em produção: o release vai no lote.
- Contagem de tarefas por caso em "Meus casos": não entrou. O bloco "Minhas tarefas" já agrupa por caso.
