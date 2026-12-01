# Referência de produção (só esquema)

Esta pasta guarda o esquema real do projeto de produção `ndbzhtraromokxjjmoav`
(PostgreSQL 17.12, sa-east-1). É a base dos ensaios locais de migration:
`scripts/local/base-producao.sh` e `scripts/local/comparar-esquema-producao.sh`.

| Arquivo | Conteúdo |
|---|---|
| `schema.sql` | `supabase db dump` só de esquema, coletado em **01/12/2026** pela coordenação, com leitura autorizada. Traz os esquemas da aplicação e as extensões, sem dados. |
| `complemento.sql` | O que o dump de esquema não traz: buckets do Storage (só configuração), jobs do pg_cron (entram **desligados**) e o papel `ffcmapp_vault_login`. |
| `inventario.sql` | Confere que a base restaurada reproduz versão, extensões, esquemas, papéis, configurações por papel, buckets e cron. |
| `versao-maxima.txt` | Última migration aplicada em produção na coleta (258 aplicadas). As maiores que ela são as novas, ensaiadas por cima. |
| `ordem-ajustada.txt` | As duas migrations aplicadas em produção fora da ordem do nome (`docs/processo/divida-cadeia-migrations.md`). |

## Revisão feita antes de versionar

- Nenhum `INSERT` ou `COPY`: o dump não tem dados.
- Nenhuma senha de papel. "password" aparece só como método `amr` nas funções.
- Nenhum e-mail nem URL. A única referência a projeto é o ref antigo dentro de
  `identidade.preconcessao_google_teste`, que é uma divergência registrada.
- Corpos de função iguais aos das migrations e drafts que já estão no repositório.

## Renovação (manual, só com autorização da coordenação)

A leitura é remota e o `supabase db dump --remote` renova o papel temporário do CLI. Por isso
nada aqui roda sozinho.

1. Com autorização, gerar o dump **fora do repositório**:
   `supabase db dump --remote=<ref> -f <dir>/schema.sql`. Se possível, usar também
   `PROJETO_REF=<ref> scripts/ensaiar-esquema-producao-local.sh preparar <dir>`, que traz papéis,
   memberships, histórico e privilégios externos.
2. Revisar como acima: `grep -cE '^(INSERT|COPY) '` deve dar 0; procurar senha, e-mail e URL.
3. Copiar para cá, atualizar a data neste arquivo e `versao-maxima.txt`, e conferir o
   complemento com os metadados lidos (buckets, cron e papéis).
4. Rodar `scripts/local/base-producao.sh` (deve terminar em `INVENTARIO_DE_PRODUCAO_OK`) e
   `scripts/local/comparar-esquema-producao.sh`, e atualizar a lista de divergências em
   `docs/processo/divida-cadeia-migrations.md`.
