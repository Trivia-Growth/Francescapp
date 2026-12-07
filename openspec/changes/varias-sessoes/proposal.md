## Por que

Decisão do dono de 07/12/2026: permitir várias sessões por conta. Hoje entrar numa segunda aba derruba a primeira (item I5 do caderno v2), o que atrapalha quem trabalha com mais de uma aba ou no celular e no computador ao mesmo tempo.

Levantamento (07/12/2026), onde a "sessão única" estava imposta:
- **Navegador**: `responderSessaoNova` (`netlify/functions/_shared/auth-nativo/cliente.ts`) expirava, a cada entrada, os cookies de sessão de TODAS as outras abas (`ffcm-auth-<fluxo>`). Era a defesa contra o estouro do cabeçalho `Cookie` (HTTP 400 em toda a origem, 22/11/2026). É a causa do I5.
- **Banco**: nada impõe sessão única. `identidade.sessao_nativa`, `contexto_acesso_vigente`, `consultar_sessao_pedido_nativa` e as admissões gravam e conferem só a sessão do próprio token; outras sessões da conta continuam válidas. Revogar a conta, converter para Financeiro e o encerramento de vínculo já valem para a conta inteira.
- **Aba** (`x-sessao`, `x-fluxo`, token local #281, renovação): cada aba endereça a própria sessão e o próprio cookie; a renovação recusa sem apagar quando o token do cookie é de outra sessão. Nada a mudar.
- **Avisos no aparelho (#301)**: a inscrição é por aparelho (endpoint) e acompanha a sessão que consultou por último. Nada a mudar.
- **Auth (GoTrue)**: nenhuma configuração de sessão única no repositório. O painel de produção não foi consultado (ver Bloqueadores em `estado.md`).

## O que muda

- **Navegador**: a entrada nova mantém as sessões das outras abas enquanto o total couber num orçamento de bytes (`ORCAMENTO_SESSOES_NAVEGADOR_BYTES`, 10 KiB, cerca de duas abas com sessões reais). Fora do orçamento sai o cookie da sessão que renovou há mais tempo. Cookies ilegíveis sempre saem. A Edge tenta encerrar as sessões descartadas da mesma conta pela RPC de saída usando a credencial de cada sessão descartada.
- **Banco** (migration `20261215500000_varias_sessoes.sql`): teto de **5 sessões vigentes por conta**. Ao admitir a sexta, a mais antiga é encerrada (como numa saída) e o encerramento é auditado (`encerrar_sessao_excedente`). Gatilho único em `identidade.sessao`, com dono próprio sem BYPASSRLS.
- Nada muda na saída (encerra só a sessão do token), na revogação, na troca de perfil e no encerramento de vínculo (derrubam todas as sessões no pedido seguinte).

## Fora do escopo

- Tela de "sessões ativas" para a pessoa ou para a Administradora (a lista fica no banco e na trilha de auditoria).
- Diminuir o tamanho do cookie de sessão para caber mais abas por navegador.
- Qualquer operação em produção: migration remota e deploy exigem autorização.
