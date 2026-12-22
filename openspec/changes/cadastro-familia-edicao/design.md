# Design

## Context

Desenho aprovado pelo dono em 14/12/2026 (relatório `francescapp-2b-2c/desenho.md`, decisões D2C-1 a D2C-5). Base `origin/main` `defdec94`. O cadastro (`cadastro.paciente`) guarda nome, nome de preferência e nascimento cifrados, com `versao`; a edição da equipe (`operacao.editar_paciente_privado`) é só da Administradora, usa a barreira de reserva e **não** guarda o valor anterior. A tela Dados do Portal mostra nome e nome de preferência. Endereço não existe em nenhuma tabela; contatos (`cadastro.contato_paciente`) só têm criação e não têm dono.

## Goals / Non-Goals

- Família corrige o nome de preferência, direto e com trilha completa; equipe é avisada e pode desfazer.
- Fora: nome civil, nascimento, documento, dados clínicos, situação, responsável, vínculos, financeiro, contatos (2C-2), endereço (lacuna), fila de propostas.

## Decisions

1. **Edição direta, não proposta** (D2C-2). Grava no cadastro oficial e no histórico na mesma transação.
2. **Histórico imutável** `cadastro.alteracao_cadastro_familia`: `tipo` (`familia` | `reversao`), autor, vínculo (só da família), `comando_id`, `revertida_id` (só reversão, único), `versao_resultado`, `valor_anterior`/`valor_novo` cifrados (AAD `cadastro.alteracao_cadastro_familia` com caso, linha e campo) e `envelope_cadastro` (cópia exata do envelope gravado no paciente). Gatilho recusa UPDATE/DELETE; RLS forçada; sem grant à aplicação.
3. **RPC única** `api.cadastro_familia(jsonb)`, `SECURITY DEFINER`, dono `ffcmapp_cadastro_familia_owner` (sem login, sem herança, sem BYPASSRLS), atestado da Edge (30 s), lista fechada de chaves por ação, travas Auth → paciente → vínculo (ordem da revogação).
   - `consultar`/`alterar` (família): sessão dedicada ou gerenciada com perfil `familia` e vínculo vigente; `ffcm.portal_familia.ativo` e `ffcm.portal_familia.edicao_cadastro_ativa`.
   - `historico`/`desfazer` (equipe): sessão nativa, perfil profissional (com vínculo) ou administrador, e `cadastro.gere_caso` (D2C-3).
   - Idempotência: `unique (autor_id, comando_id)`, conferida depois da trava do paciente; o replay devolve o recibo e a Edge recusa se o texto decifrado for outro.
   - `alterar` exige `versao_esperada` igual à vigente e que o "anterior" informado (vazio ou envelope) corresponda ao vigente; limite de 10 por conta em 24 h.
   - `desfazer` exige que o vigente ainda seja o `envelope_cadastro` daquela alteração e que ela não tenha sido revertida; o vazio só volta se o anterior era vazio.
4. **Cifra na Edge** (`supabase/functions/api/cadastro-familia.ts`). O valor do paciente usa o AAD já existente (`cadastro.paciente`/`nome_preferencia`), para a equipe ler como hoje. O histórico usa o domínio novo, acrescentado ao contrato comum (`rpc.ts`, `cifra-autenticada.ts`) sem mudar os vetores existentes. O valor anterior é decifrado e recifrado no isolate; o banco nunca vê texto.
5. **Aviso** (D2C-3, só o CM titular): tipo `cadastro_familia` acrescentado, pelo método da 3A, à marca de leitura, à projeção v2 `cadastro.avisos_pessoa(uuid,boolean)` (quem lidera o caso, últimos 30 dias, sem texto) e à lista de tipos marcáveis. O cliente legado (projeção de um argumento) não recebe o tipo. O cabeçalho `x-avisos-versao` ganha a versão `3`; a Edge esconde o tipo novo de clientes da versão 2 e corrige o indicador.
6. **Interruptores** nascem desligados: entrada `FFCM_CADASTRO_FAMILIA_ATIVADO` (404 antes de qualquer I/O) e chave de banco. Sem sondagem extra: o cartão do Portal e o painel da equipe só aparecem se a consulta responder; 404 e 403 (quem não gere o caso) não mostram nada e não derrubam a sessão.
7. **Interface** (princípios do dono): Portal com um passo por vez, exemplo esmaecido "Ex.: Juca", dica de que a equipe será avisada, conferência antes/depois e recibo em `role=status`; conflito devolve o texto ao campo. Equipe: lista "Alterações feitas pela família" em "Gestão do caso", com "Desfazer" e confirmação.
8. **Proxy**: dois rewrites exatos gerados da tabela, com as variáveis de assinatura dos prefixos já existentes (44, igual à main).

## Revisão independente do #368 (14/12/2026)

- **CM substituto pode desfazer** (decisão da coordenação): ele age como CM do caso. `cadastro.gere_caso` já aceita qualquer CM atual com vínculo; o aviso vai para a liderança do caso (titular ou quem o substitui).
- **Operação: nunca desligar a chave depois de ativar.** `ffcm.portal_familia.edicao_cadastro_ativa` fecha também o histórico e o "Desfazer" da equipe. Para parar a família, desligar a entrada da Edge `FFCM_CADASTRO_FAMILIA_ATIVADO`. Ordem de publicação: migration, Edge, site; ligar a chave e depois a entrada, só com autorização do dono.
- **Texto do nome de preferência:** mesma regra do nome da equipe (#355), recusando `\p{Cc}`, `\p{Cf}` (inclusive bidi e largura zero) e separadores de linha e parágrafo (U+2028/U+2029); só espaços são normalizados. Vale na Edge e na tela.
- **Reversão completa e ensaiada:** `supabase/drafts/20261219980000_cadastro_familia_edicao_rollback.sql` preserva os valores atuais do cadastro e os eventos de auditoria e remove tudo o que a migration criou; recusa se houver histórico, salvo descarte explícito (`ffcmapp.cadastro_familia_descartar_historico = 'sim'`). A prova `cadastro_familia_reversao_producao.sql` reverte e reaplica duas vezes na mesma sessão e prova o bloqueio. A migration aborta sem mudar nada se já estiver aplicada.
- **Constraint de `aviso_leitura`** recriada com `not valid` + `validate`.

## 2C-2: contatos da própria conta (14/12/2026)

- **Escopo** (D2C-1, D2C-4): cada conta de família vinculada vê, acrescenta e corrige só os contatos que ela escreveu (`contato_paciente.familia_usuario_id`). Os contatos da equipe e os de outras contas não aparecem nem são alterados. A família não remove. São no máximo 4 contatos próprios e 10 alterações por conta em 24 h.
- **Gravação direta**, com histórico imutável `cadastro.alteracao_contato_familia` (inclusão, correção, reversão; valor anterior e novo cifrados no domínio AAD do histórico, com a tabela própria na ligação). O contato usa o AAD de sempre (`cadastro.contato_paciente`/`valor`), e a equipe lê como hoje.
- **Desfazer** por quem gere o caso (`gere_caso`, inclusive o CM substituto): a correção volta ao anterior e a inclusão retira o contato. Só vale se o contato não mudou de novo. A reversão é nova linha.
- **Desfazer sem recifrar** (revisão do #371, achado 1): a correção guarda `envelope_contato_anterior` (o envelope que o contato tinha antes dela), e o Desfazer da correção restaura esse envelope byte a byte no banco. A Edge cifra só os campos do histórico e não manda envelope do contato. Assim a cadeia inclusão → correção → desfazer correção → desfazer inclusão fecha: o contato volta ao envelope da inclusão, que continua retirável.
- **Origem do Desfazer pelo ID** (achado 2): a Edge busca a alteração de origem com `historico` + `alteracao_id`, sem depender da página das 20 mais recentes.
- **Aviso** pelo mesmo tipo `cadastro_familia` (chave `contato_familia:<id>`), sem conteúdo, só para quem lidera o caso.
- **Chave própria** `ffcm.portal_familia.contatos_familia_ativa`, desligada: fecha **só** a família. A equipe mantém o histórico e o Desfazer, ao contrário da 2C-1. A entrada da Edge é `FFCM_CONTATOS_FAMILIA_ATIVADO`.
- **Reversão completa e ensaiada:** recusa se houver histórico ou contato da família, salvo descarte explícito. A migration aborta sem mudar nada se já estiver aplicada.

## Risks / Trade-offs

| Risco | Mitigação |
| --- | --- |
| Conta da família comprometida altera o nome | Campo de baixo impacto; aviso imediato ao CM; histórico com o anterior; desfazer; limite diário |
| Duas pessoas da família disputam o campo | Versão otimista, autor visível ("outra pessoa da família"), conflito devolve o texto |
| Paciente adulto com nome alterado pela família | Aviso e desfazer (aceito pelo dono em D2C-1) |
| Envelope trocado entre cadastro e histórico | Domínios AAD distintos, com campo na ligação; provado com AES-GCM local |
| Texto em log, aviso ou auditoria | Aviso e evento só com IDs; erros neutros `no-store` |
| Confiança no servidor que recifra | A mesma da 2A e da pré-anamnese: o banco não decifra para comparar |
