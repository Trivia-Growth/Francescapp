# Design

## D1 — Fila no banco, alimentada pelas mesmas origens do sino

O sino é projeção (sem tabela de mensagens). O push precisa de "aconteceu agora", então cada origem ganha um trigger `after insert` que enfileira em `operacao.aviso_aparelho_fila` (usuário, tipo, rota, caso, chave única):

| Tipo | Origem | Quem |
| --- | --- | --- |
| `equipe_respondeu` | `diario_registro_versao` publicada, evolução com audiência familiar respondendo a relato | autor do relato |
| `familia_relatou` | `diario_registro_versao` publicada de relato familiar | `case_manager_atual` (titular e substituto, inclusive Administradora) |
| `relatorio_mes` | `relatorio_mensal_familia_versao` publicada | Família com vínculo |
| `compromisso_confirmado` / `_remarcado` | `compromisso_caso_versao` prevista e visível à família, nova ou com horário mudado | Família com vínculo |
| `tarefa_atribuida` | `tarefa_atribuicao` (PR #300), se a tabela existir | responsável, se não for quem atribuiu (Administradora só se for CM do caso) |
| `turno_aberto` | varredura: turno aberto além da duração e da tolerância gravadas em `turno.parametros` na abertura (mesma regra do turno não encerrado) | profissional do turno, uma vez por turno |
| `caso_atencao` | varredura: caso entra em `operacao.motivos_atencao_casos` | `case_manager_atual` (inclusive Administradora) |
| `resumo_atencao` | pg_cron 8h (SP), se algum caso passou a pedir atenção nas 24 h | Administradoras ativas |

A chave única (registro, relatório, compromisso:versão, tarefa:versão, turno, caso:instante, data) impede repetição por retificação ou varredura. Enfileirar e enviar usam a mesma regra (`operacao.avisos_aparelho_pode_receber`): perfil do tipo com vínculo vigente, ou Administradora que é CM do caso para os tipos de CM. Enfileirar exige também interruptor e ao menos um aparelho inscrito. Os triggers capturam qualquer erro e só registram o SQLSTATE: um aviso nunca desfaz um registro clínico.

A regra de atenção da Central é separada do alcance (`operacao.motivos_atencao_casos` + envoltório `motivos_atencao` com o mesmo alcance de antes), para a varredura sem pessoa autenticada não duplicar a regra.

## D2 — Privacidade da mensagem

- A fila guarda tipo e rota (`#paciente/<uuid>/<seção>` ou `#home`). O caso fica numa coluna que nunca sai do banco.
- A mensagem é cifrada ponta a ponta (`aes128gcm`, RFC 8291) e leva só `{t, r}`. O texto vem do service worker, por tipo. Tipo desconhecido vira "Há um aviso novo." e rota fora do formato vira `#home`.
- O owner da fatia não tem SELECT em nenhuma coluna de conteúdo (`conteudo_cifrado`, `local_cifrado`, `nome_cifrado`), provado no teste SQL.

## D3 — Inscrição

`identidade.inscricao_aparelho` (usuário, endpoint único, p256dh, segredo). Só pela RPC `api.avisos_aparelho` (consultar, inscrever, remover), com a sessão provada como no tour (J13); cada pessoa só alcança as próprias linhas. Endpoint só de serviço de push conhecido (FCM, Mozilla, Apple, WNS), conferido no banco, na rota e antes de cada POST, sem seguir redirecionamento. O mesmo endpoint apresentado por outra conta sai da anterior (troca de conta no aparelho). Até 10 aparelhos por pessoa. Conta desativada perde as inscrições (trigger em `public.usuario.ativo`). A saída só encerra a sessão local. A inscrição física permanece se outra sessão associada e elegível segue vigente. A remoção explícita está nos controles do navegador e na RPC, e um comando equivalente no app fica proposto para outra fatia. A varredura conserva inscrições legadas com sessão no Auth para permitir reassociação ao mesmo endpoint por uma sessão admitida. Legado sem admissão fica fora da reserva.

## D4 — Envio

pg_cron a cada minuto chama `operacao.avisos_aparelho_disparar()`, que só age com fila pendente e com `ffcmapp.push.despacho_url` e `ffcmapp.push.despacho_chave` no Vault, e faz `net.http_post` para a Edge `avisos-aparelho-envio` com a chave em `x-ffcm-despacho`. A Edge compara a chave em tempo constante, assume `ffcmapp_avisos_aparelho_executor` e chama `operacao.avisos_aparelho_reservar(100)`, que exige sessão local admitida, confere a concessão para o perfil e, para Google Workspace, o subject, o domínio e a verificação de e-mail. Em contas Google gerenciadas, confere ainda o HMAC do endereço com o cadastro. A reserva refaz a audiência atual e o interruptor e marca o lote como enviado (no máximo uma entrega). Assina VAPID (ES256) e cifra com WebCrypto, sem dependência nova. 404/410 removem a inscrição. A resposta e o log só têm contagens.

## D5 — Service worker

`web/public/avisos-aparelho-sw.js`, importado por `sw.js` ao lado de `casca-regras.js`. Não toca na lógica de cache. Clique foca a janela do app e navega para a rota; sem janela, abre uma.

## Release (fora deste PR, no lote)

0. **Ordem no lote:** o PR #300 (`20261215200000_tarefa_atribuicao`) entra antes deste. O trigger de `tarefa_atribuida` só é criado se `cadastro.tarefa_atribuicao` já existir.

1. Gerar o par VAPID (`node scripts/gerar-chaves-vapid.mjs`) e acrescentar à Edge `FFCM_PUSH_VAPID_PUBLICA`, `FFCM_PUSH_VAPID_PRIVADA`, `FFCM_PUSH_DESPACHO_CHAVE` (e opcional `FFCM_PUSH_VAPID_CONTATO`). Só acrescentar.
2. Criar no Vault `ffcmapp.push.despacho_url` (`https://<projeto>.supabase.co/functions/v1/avisos-aparelho-envio`) e `ffcmapp.push.despacho_chave` (a mesma chave).
3. `grant ffcmapp_avisos_aparelho_executor to ffcmapp_vault_login with inherit false, set true`.
4. Variável de assinatura nova da Netlify para `/api/avisos-aparelho` (`pnpm run netlify:assinaturas`).
5. Aplicar as migrations `20261215300000` e `20261215300100` (pg_net habilitado), publicar a Edge `avisos-aparelho-envio` e a agregadora.
6. Ligar `ffcm.avisos_aparelho.ativo` em Configuração quando o dono decidir.
