## Resumo

O maior risco é revelar o vínculo, a identidade ou a existência de atividade de um caso por código, busca, cursor ou agregado. A coordenação confirmou o recorte de equipe e a preservação das audiências de origem, inclusive em contas técnicas e familiares.

## Escopo e premissas

A leitura interna passa por Netlify ou Edge e pelo Supabase com JWT do usuário. O servidor tem acesso ao material de cifra via Vault. O calendário pessoal pode oferecer datas mediante conexão vigente, por até 30 dias e sob orçamento de dois segundos. A aplicação remota e os volumes representativos dependem de ensaio da coordenação.

## Sistema e fronteiras

- Navegador → rota de Casos. HTTPS e sessão da aplicação. O corpo JSON carrega filtros, termo e cursor. A rota valida a origem e limita o corpo.
- Rota → Supabase. Atestado curto vincula sessão, usuário, operação e entrada. IDs e filtros são parametrizados. A busca em claro permanece no processo de servidor.
- Servidor → Vault e agenda. O mesmo cofre da Carteira abre os envelopes. A agenda usa a conta pessoal e recebe janela temporal, sem receber termos ou nomes da Carteira. Os identificadores de agenda ficam na composição.
- A RPC grava decisão de autorização em auditoria com ator, operação e request ID.

```mermaid
flowchart LR
  A["Navegador"] --> B["Netlify ou Edge"]
  B --> C["Supabase Auth e RPC"]
  C --> D["RLS e auditoria"]
  B --> E["Vault"]
  B --> F["Agenda pessoal"]
```

## Ativos e agentes

Ativos principais são nomes, associação profissional ao caso, existência e datas de atividade, sessão e integridade da auditoria. Um visitante ou uma conta autenticada pode chamar a API diretamente, variar corpo ou cursor e reenviar pedidos. O modelo presume papéis sem acesso ao Vault, às chaves de atestado ou à operação do ambiente.

## Caminhos e prioridade

| Ameaça | Caminho | Controle e evidência | Prioridade |
|---|---|---|---|
| TM-001 | Conta autenticada envia IDs ou atestado adulterado à RPC | Digest com verificação de operação, ator e sessão em `api.enriquecer_lista_casos`, ACL, consumo atômico do request ID em registro com validade curta e lock de vínculo. Prova SQL cobre alteração, expiração, repetição auditada e lote misto. | Alta, pois o caminho é diretamente invocável e o agregado confirma atividade clínica |
| TM-002 | Reuso do cursor após revogação ou com sessão de outro usuário | Cursor cifrado vinculado a usuário/sessão, recorte no SQL da Carteira, revalidação no enriquecimento e antes da publicação. Provas SQL e de rota. | Alta, pois a lista segue navegável após revogação |
| TM-003 | Agregado revela tarefa exclusiva, rascunho ou calendário alheio | Policies de origem e grants de coluna, tarefa com perfil profissional, diário somente publicado, turno próprio, e agenda pessoal com vínculo e versão vigente do registro. | Alta, pois a simples existência de um registro pode ser informação sigilosa |
| TM-004 | Dados sensíveis persistem em logs HTTP ou auditoria | Termo no corpo, sem trânsito no RPC. Envelopes apenas na composição, resposta sem cache e sem referência, eventos de auditoria sem conteúdo pesquisado. | Alta, dado o impacto da divulgação de nomes |
| TM-005 | Busca seletiva ou volume de envelopes satura servidor | Até dez lotes de 50, teto de corpo, prazo da rota, teto de envelopes e janela de agenda adicional. Consulta no limite falha sem fabricar ausência. | Média, pois a rota autenticada permite trabalho proporcional ao recorte autorizado |
| TM-006 | Código global revela lacunas de numeração | Código só em linha autorizada, com o lote existente embaralhado. URL e decisões usam UUID. Lacunas visíveis no próprio conjunto são risco residual registrado no DEFAULT. | Baixa, pois o código isolado não confirma existência nem atividade de outro caso |

Uma exposição entre pacientes ou de material de cifra é crítica. Uma ampliação de audiência de metadados ou trilha permitida indevida é alta. Trabalho excessivo autenticado com teto é risco médio. Inferência de lacuna no conjunto do próprio ator é baixa.

## Foco da revisão independente

- `supabase/migrations/20261202213000_lista_casos_rica.sql` e a prova SQL. Conferir grants, pertencimento, autorizações das origens e a limpeza de memberships temporárias.
- `netlify/functions/_shared/lista-casos.ts` e `compor-pacientes-nativo.ts`. Conferir o limite de busca, publicação permitida e a degradação de fontes opcionais.
- `netlify/functions/_shared/compor-agenda-google.ts`. Conferir reuso do pool, manutenção da autoridade pessoal e descarte da leitura de agenda em timeout.

Referências dos mecanismos utilizados. [Colunas de identidade do PostgreSQL](https://www.postgresql.org/docs/17/ddl-identity-columns.html) · [RLS no Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security)
