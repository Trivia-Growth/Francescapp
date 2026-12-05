## Por que

Diagnóstico de 05/12/2026 (lentidão e 503 depois do lote 3). A Nano de produção entra em swap, e cada RPC em série custa de centenas de milissegundos a segundos. `POST /api/pacientes/casos` (lista rica) faz as RPCs em série dentro da Edge:

- sessão → página da carteira → `enriquecer_lista_casos` → (agenda Google e novo `enriquecer`, quando houver vínculo) → `etapas_caso` → revalidar.

Mediu 5,5 s com o banco saudável e até 12 s sob swap.

## O que muda

- `etapas_caso` passa a ser chamada logo que os IDs da página são conhecidos, **em paralelo** ao enriquecimento. Antes ela vinha depois do enriquecimento, da agenda e da projeção.
- O resultado continua sendo usado só depois que o enriquecimento confirmou o acesso a cada caso.
- A recusa de Etapas (`sem_permissao`, `nao_autenticado`) continua derrubando a resposta, e uma falha de Etapas continua resultando em `servico_indisponivel`.
- No caso comum, a rota sai de 5 RPCs em série para 4.

## Fora do escopo

- Juntar Etapas ao `enriquecer_lista_casos` numa RPC só: muda migration, contrato e auditoria, e fica para outra mudança.
- A agenda Google, que já tem prazo de 2 s, e o `revalidar` final, que precisa vir depois das leituras.

## Requisitos

VIS-036 (lista rica) e FR de Etapas sem mudança de comportamento observável. `etapas_caso` autoriza por conta própria no banco (sessão, perfil e vínculo), e por isso pode correr junto com o enriquecimento.
