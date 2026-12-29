# Design

## Context

Desenho aprovado pelo dono em 14/12/2026 (relatório `francescapp-2b-2c/desenho.md`, D2B-1 a D2B-4). Base `origin/main` `d5e3db0a`, com a 2A (#363, `…970000`) e o "administrador edita tudo" (#366, `…960000/…960100`). A Anamnese é um documento cifrado inteiro por versão; a pré-anamnese já tinha o padrão de incorporação (`incorporar_pre_anamnese`).

## Decisions

1. **O campo é código, não configuração.** Seção `secaoRelatoPortal = 'Relato da família durante o caso'` no contrato da 2A; não entra no roteiro configurável (que é sugestão e renomeável). Cada incorporação é uma entrada `Relato enviado em DD/MM/AAAA às HH:MM` (America/Sao_Paulo; sufixo ` · 2` no mesmo minuto), `estado: informado`, `valor` íntegro, `fonte: Portal da família`, `data` do envio e `origem_portal: {relato_id, versao: 1}`.
2. **Origem só pelo servidor.** `salvarAnamneseSchema` já remove origens do navegador; só a operação interna `incorporar_relato_portal` (executor da rota dona) grava `origem_portal`. Numa gravação comum, `confirmarOrigens` mantém a referência apenas se a entrada continua intacta na seção do Portal.
3. **RPC nova do lado do CM** `api.relato_portal_cm(jsonb)`: `listar` (sem conteúdo, até 50), `ler` (envelope do original e estado da incorporação), `incorporar`. Dono próprio `ffcmapp_relato_portal_cm_owner`. Alçada: sessão nativa; Auth → paciente (`for update` ao incorporar) → vínculo via `cadastro.alcance_edicao_caso`; profissional exige vínculo e titularidade; Administradora ativa basta. Não remenda a RPC da 2A (que exige vínculo em todas as ações).
4. **Atomicidade e idempotência.** `cadastro.relato_portal_incorporacao (relato_id pk)`; um relato já marcado responde `conflito_versao` e a Edge devolve o recibo existente. A marca e `api.anamnese_privada` rodam num subbloco: se a Anamnese recusar (versão superada, alçada), as duas saem juntas.
5. **Imutabilidade.** Gatilhos recusam UPDATE/DELETE no original da 2A e na marca.
6. **Cifra.** A Edge decifra o original no domínio AAD da 2A e cifra a Anamnese no domínio da Anamnese, pela composição existente, com chave de idempotência derivada do relato. Texto só na memória do isolate.
7. **Interface.** Painel "Relatos enviados pela família" (`details`, carrega só ao abrir) acima da Anamnese: lista → ler (com ajuda) → confirmar → recibo; conflito e tamanho máximo com mensagem própria; 403/404 com mensagem única sem derrubar a sessão; a Anamnese é remontada após incorporar. O painel antigo por identificador sai.
8. **Entrada.** A mesma da 2A (`FFCM_CADASTRO_RELATO_PORTAL_ATIVADO`, desligada) e `ffcm.anamnese.ativa`; rotas sob o curinga `/api/anamnese/*`.

## Revisão independente do #370 (14/12/2026)

- **A Administradora vê o painel** (D2B-3): a regra `mostraRelatosPortal` (case manager ou Administradora) decide a montagem; o servidor continua exigindo a titularidade do CM.
- **CM que não é o titular:** a lista recusada (403/404) vira a explicação "Quem incorpora relatos da família é o case manager titular do caso ou a Administradora", sem "Tentar novamente".
- **Anamnese cheia:** código próprio `anamnese_cheia` (422), decidido na Edge antes de qualquer gravação; a tela diz "A Anamnese está cheia. Remova texto dela antes de incorporar."
- **Recusas no banco:** só a disputa de versão vira `conflito_versao` (relê e tenta de novo); `sem_permissao`, `conflito_idempotencia` e entrada malformada (`entrada_invalida`) são definitivas.
- **Reversão completa e ensaiada:** `supabase/drafts/20261219990000_relato_portal_incorporacao_rollback.sql` preserva os originais, as versões da Anamnese e a auditoria, remove tudo o que a migration criou e recusa se houver incorporação, salvo descarte explícito (`ffcmapp.relato_portal_descartar_incorporacoes = 'sim'`). A prova `relato_portal_incorporacao_reversao_producao.sql` reverte e reaplica duas vezes na mesma sessão. A migration aborta sem mudar nada se já aplicada.
- **Decisões da coordenação:** o interruptor compartilhado com a 2A (já ligado em produção) é aceito, então publicar a Edge ativa a 2B; ordem de publicação: migration, Edge, site. Incorporar o relato de teste do CASO-0009 é irreversível (marca e original imutáveis, versão no Histórico) e aceito por ser fictício [TESTE].
- **Limites registrados:** a lista mostra os 50 relatos mais recentes; o gatilho de imutabilidade do original exigirá migration própria quando houver retenção ou exclusão por FR-040.

## Risks / Trade-offs

| Risco | Mitigação |
| --- | --- |
| Falsa proveniência | Origem só montada no servidor; gravação comum não a cria |
| Teto de 24.000 bytes da Anamnese | Pré-checagem na Edge e mensagem "tamanho máximo" |
| Corrida com edição comum | Versão esperada; recusa sem marca; repetir |
| Lista revela atividade da família | Só para quem tem a alçada; sem texto; auditada |
| Remontar a Anamnese após incorporar descarta edição local não salva | Mesmo efeito da recusa por versão superada que a gravação teria; registrado para revisão de UX |
| Confiança no servidor que recifra | A mesma da pré-anamnese e da 2A |

## Revisão do relato orientado (item 146)

A revisão e a incorporação usam a mesma projeção do conteúdo do original cifrado. Perguntas respondidas e rótulos selecionados vêm da definição persistida, e a observação não vazia mantém espaços e quebras de linha. A entrada datada e sua referência continuam na seção existente. As opções não escolhidas continuam no catálogo do original. Relatos narrativos são lidos e copiados como antes. As RPCs continuam decidindo alçada, idempotência e gravação atômica da Anamnese com a marca.
