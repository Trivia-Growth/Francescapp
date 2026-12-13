## Decisões

**D1 — Onde guardar.** Coluna `nome_cifrado` em `identidade.concessao_equipe`, envelope da cifra de aplicação com AAD `{tabela: identidade.concessao_equipe, registro_id: concessão, campo: nome}`. Mesma cifra e mesma tabela do e-mail que as listas já leem; nenhum papel novo de leitura para pessoas. Alternativas descartadas: `auth.users.raw_user_meta_data` (exporia Auth e não cobre convite pendente); tabela de perfil nova (YAGNI).

**D2 — Origem do nome nas listas.** O da concessão; sem ele, o da conta de Acessos ligada à concessão (`acesso_gerenciado.concessao_id`), devolvido com o `operacao_id` para a Edge abrir com o AAD daquela linha. Sem nenhum, `null` e a tela mostra só o e-mail. Não há cópia nem recifragem em SQL (o banco não tem a chave).

**D3 — Compatibilidade de publicação (opt-in).** A Edge publicada e o site publicado validam respostas com esquemas estritos. Por isso o nome só vem quando pedido: o banco só inclui `nome` com `com_nome: true` na entrada atestada, e a Edge só inclui `nome` com `?com_nome=1` na consulta HTTP. Ordem segura: migration → Edge → site; cada degrau convive com o anterior. O convite: o banco aceita `nome` opcional (Edge antiga continua), a Edge nova exige (site antigo em cache recebe `entrada_invalida` no convite até atualizar; janela curta, só Administradora).

**D4 — Quem lê.** Sem ampliação: as três funções continuam exigindo Administrador (mesmo bloco de autenticação, sem mudança). Grants de coluna `nome_cifrado` só para os três donos dessas listas e o dono da correção; leitura de `acesso_gerenciado(operacao_id, concessao_id, nome_cifrado)` só para os três donos, com policy `concessao_id is not null`. `authenticated`, `anon`, Família e Financeiro não ganham grant, policy nem função. O catálogo do Financeiro (`api.financeiro_catalogo_privado`) não muda.

**D5 — Correção pela Administradora (parte 2, decisão da coordenação de 13/12/2026 após a revisão do #355: nada vai a produção sem chamador).** Desenho aprovado e já provado no ensaio de `d7242a60` (recuperável desse commit): `api.nome_concessao_equipe_privado` (SECURITY DEFINER, `search_path=''`, dono `ffcmapp_nome_equipe_owner` sem login nem BYPASSRLS) chama `operacao.gravar_nome_concessao_equipe_privada`, com a autenticação copiada literalmente de `operacao.habilitacao_plano_crise_privada` (contexto gerenciado, Google Workspace, exceção técnica; só Administrador). Transporte atestado (`api.gravar_nome_concessao_equipe`), idempotência por `operacao.requisicao`, concorrência por `nome_versao`, auditoria em `auditoria.evento` (permitido e negado; sem o nome). Não altera `versao` da concessão (sessões admitidas seguem válidas). A migration própria da correção, a rota HTTP e a tela entram juntas na parte 2.

**D6 — Validação do nome.** Contrato: obrigatório no convite; caractere de controle ou de formatação (`\p{Cc}`/`\p{Cf}`, inclusive tab e quebra de linha) é recusado; só os espaços (`\p{Zs}`) de borda e repetidos são normalizados; 2 a 120 caracteres. Banco: envelope estrito no convite (mesmo laço dos outros envelopes) e CHECK de formato na coluna.

**D8 — Locks.** Migration com `lock_timeout = '2s'`; primeiro as funções (sem lock de tabela), por último um único `ALTER TABLE` em `concessao_equipe` e a policy em `acesso_gerenciado`, para segurar o AccessExclusiveLock o menor tempo possível. Aplicação fora do horário de uso.

**D7 — Reversão.** `supabase/drafts/rollback_20261219200000_nome_equipe.sql` (begin/commit próprio, reexecutável) desfaz os trechos de corpo (âncora conferida, dono e ACL preservados), remove a função de origem, a policy, os grants e a coluna. Aborta se houver nome gravado, salvo decisão explícita do dono (`set ffcm.reversao_nome_equipe = 'descartar_nomes'`). Ordem: site → Edge → migration.

## Quem lê o nome, por perfil

| Perfil | Equipe/Aprovadores | Quem aprova plano de crise | Quem vê o financeiro | Corrigir nome |
|---|---|---|---|---|
| Administrador(a) | sim (parte 2 na tela) | sim | sim | parte 2 |
| Profissional | não (como hoje, sem a lista) | não | não | não |
| Financeiro | não | não | não | não |
| Família | não | não | não | não |
