# Estado · Primeiro compartilhamento do Plano

Base pública `5311347d9ef51fa2e9e3f728a0a60b0df00893bf`, em `codex/jornada-familia-plano-59`. Recorte independente de convite, Nova caso e atlas.

Desenho alinhado com a coordenação. A alçada conservadora combina CM titular vinculado com indicação de aprovador ativa, ou Administradora autorizada. A aprovação válida se refere à versão exata e pode ser de outra pessoa autorizada. A adoção por ação no Plano protege só os casos que aderiram. O aviso novo parte da transação de publicação e preserva a revisão J9.

As tarefas 1.1, 1.2 e 2.1 estão comprovadas. OpenSpec estrito e pre-push rápido passaram. Os três arquivos focais de Vitest somaram 23/23, incluindo consentir e cancelar a publicação na interface. O ensaio local do esquema de produção aplicou a migration e passou a prova de grants, RLS, sessão e ausência de eventos gerados na implantação.

A prova conectada `scripts/e2e-conectado/primeiro-compartilhamento-plano.sh` retornou `PRIMEIRO_PLANO_HTTP_OK`. Auth, Deno, PostgREST e Vault locais confirmaram leitura do objetivo decifrado, separação de aprovador e publicador, rejeição de versão alterada durante a operação, concorrência, repetição, aviso por vínculo, cliente anterior, revisão subsequente, retirada e negativas por caso ou revogação. A fixture passou a inserir a chave de Plano ativo no banco descartável. A evidência de interface é Vitest/jsdom.

Na rodada serial seguinte, `pnpm run verificar:banco` terminou com exit 0. A suíte de cadeia focal passou e a cadeia nominal completa sem superusuário registrou a falha esperada em `20261124160000`, antes de chegar à migration desta change. O ensaio sobre a referência local restaurada passou e exercitou a migration `20261218300000` e sua prova de autorização. A trava foi devolvida ao #57.

O parecer independente em `b1a4d73b` pediu separar a recusa da escrita da perda de leitura, provar a alçada efetiva do CM, explicitar as flags persistidas e abrir o destino do aviso em Chromium. A correção local trata conflito apenas após escopo e alçada, reconfirma uma leitura fresca e aborta respostas de uma sessão ou caso descartado. Em Node 22.23.5, passaram OpenSpec estrito, pre-push rápido e os três Vitest focais (27/27), com reteste da tela atualizada (21/21).

Pendente: banco seletor, HTTP com cifra e Chromium em 390 e 1440, na janela serial depois de #48, #57 e convite #59. O draft aguarda a nova releitura e aceite. Sem ativação, merge, deploy ou migration remota.
