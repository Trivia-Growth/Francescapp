## Por que

Diagnóstico de 05/12/2026 (lentidão e 503 depois do lote 3). A Nano de produção entra em swap, e cada RPC em série custa de centenas de milissegundos a segundos. `POST /api/pacientes/casos` (lista rica) faz as RPCs em série dentro da Edge:

- sessão → página da carteira → `enriquecer_lista_casos` → (agenda Google e novo `enriquecer`, quando houver vínculo) → `etapas_caso` → revalidar.

Mediu 5,5 s com o banco saudável e até 12 s sob swap.

## O que muda

- **Etapas continua depois da projeção**, na mesma fronteira de antes. Ela é a última conferência de vínculo por caso. O que muda é que a **revalidação da sessão** passa a correr em paralelo com Etapas, em vez de vir depois dela.
- No caso comum, a rota sai de 5 RPCs em série para 4. Etapas segue sendo chamada só quando algum item tem código clínico, sem chamada especulativa.
- **Etapas indisponível passa a ser erro.** Antes, uma falha técnica de Etapas (prazo do banco, 5xx do PostgREST) virava `null`, e a lista respondia 200 com "Sem etapa definida" no lugar da etapa real.
  - Só `nao_encontrado` (interruptor de Etapas desligado) mantém a lista sem a coluna.
  - Outra recusa ou resposta ilegível vira `servico_indisponivel` (503).
  - `sem_permissao` e `nao_autenticado` seguem como antes.
  - A tradução do cliente RPC fica em `leituraEtapasDoRpc`, com teste próprio.
- **Revisão independente de 05/12/2026.** A primeira versão punha Etapas em paralelo ao enriquecimento. Isso antecipava a última conferência de vínculo e acrescentava uma chamada especulativa, então foi trocada por esta.

## Fora do escopo

- Juntar Etapas ao `enriquecer_lista_casos` numa RPC só: muda migration, contrato e auditoria, e fica para outra mudança.
- A agenda Google, que já tem prazo de 2 s, e o `revalidar` final, que precisa vir depois das leituras.

## Requisitos

VIS-036 (lista rica) e FR de Etapas sem mudança de comportamento observável. `etapas_caso` autoriza por conta própria no banco (sessão, perfil e vínculo), e por isso pode correr junto com o enriquecimento.
