## Por que

O dono pediu (13/12/2026) que as telas da Administração mostrem **o nome da pessoa, não o e-mail**. O front do item 61 (PR #351) já está pronto para o nome, mas em produção as listas de Equipe, Aprovadores, Quem aprova plano de crise e Quem vê o financeiro só recebem o e-mail. O dono autorizou a mudança de banco para: (1) as listas lerem o nome que já existe no cadastro; (2) o convite pedir o nome; (3) a Administradora preencher, uma vez, o nome de quem já foi convidado sem ele. Plano: M1b do plano de menus (revisão visual 2026-12).

## Levantamento (13/12/2026)

- **Onde o nome existe:** só em `identidade.acesso_gerenciado.nome_cifrado` (contas criadas em Configuração › Acessos), com cifra de aplicação e AAD da linha do acesso (`operacao_id`). O convite de Equipe (`identidade.concessao_equipe`) guarda só e-mail e motivo. `public.usuario` não tem nome. Nada lê `auth.users` para isso e assim continua.
- **Quem alimenta cada lista** (todas exigem Administrador no banco):
  - Equipe e Aprovadores: `GET /api/admin/concessoes-equipe` → `api.listar_concessoes_equipe_privado` (dono `ffcmapp_listar_equipe_owner`). Aprovadores usa a mesma lista via `criarCatalogoResponsaveis`.
  - Quem aprova plano de crise: `GET /api/admin/habilitacao-plano-crise` → `api.habilitacao_plano_crise_privado` (`ffcmapp_habilitacao_crise_owner`).
  - Quem vê o financeiro: `GET /api/financeiro/concessoes` → `api.financeiro_concessao_privado` (`ffcmapp_financeiro_concessao_owner`).
- **Convite:** `POST /api/admin/concessoes-equipe` → `api.criar_concessao_equipe_privado`; também usado pelo assistente "Dar acesso a alguém" (conta Financeiro por Google), que já coletava o nome.
- **Quem pode editar o próprio nome hoje:** ninguém da equipe; a conta de Acessos tem o nome dado pela Administradora. Nada muda nisso.

## O que muda

- Migration `20261219200000_nome_equipe.sql`: `nome_cifrado` (nulo) em `identidade.concessao_equipe`; as três listas devolvem o nome cifrado **somente quando pedido** (`com_nome`), da concessão ou, sem ele, da conta de Acessos; o convite grava o nome. A correção pela Administradora (RPC auditada) vem na parte 2, junto com quem a chama.
- Edge: decifra o nome com o AAD da própria linha (campo `nome` admitido só para `identidade.concessao_equipe`); o convite exige nome (2–120 caracteres, espaços limpos, sem caractere de controle).
- Front: campo Nome no convite; "Quem aprova plano de crise" e "Quem vê o financeiro" mostram o nome em cima e o e-mail embaixo; sem nome, só o e-mail. Nunca se deriva nome do e-mail.

## Entrega em duas partes (conflito com #349)

- **Parte 1 (este PR, agora):** banco (sem a correção), reversão, provas, Edge das listas de plano de crise e financeiro, composição da lista de Equipe pronta, convite com nome, as duas telas de permissão e Aprovadores prontos para o nome.
- **Parte 2 (depois do #349, decisão da coordenação de 13/12/2026):** aceitar `com_nome` na entrada HTTP da Equipe (`entrada-concessoes-equipe-nativa.ts`), Equipe e Aprovadores mostrando o nome, migration da correção + rota e tela "Editar nome" da Administradora na Equipe (`web/concessao-equipe.tsx`). Revisar também o `rotulo` do catálogo, que ainda cai em `nomeDeEmail` sem nome cadastrado (herdado do #351).

## Fora do escopo

- Nome do Google no primeiro acesso (precisa conferir se o perfil chega; nada prometido).
- Nome na sessão/menu da conta.
- Sincronizar a correção feita na Equipe com a tela de Acessos (a correção vale nas listas; Acessos continua mostrando o nome dado na criação da conta).
- Qualquer operação em produção: migration remota, deploy de Edge e site exigem autorização.
