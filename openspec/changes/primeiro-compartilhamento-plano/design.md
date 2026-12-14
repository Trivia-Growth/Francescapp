# Design

## Context

O Plano guarda versões imutáveis com audiência `interna` ou `publica`. Os leitores familiares selecionam primeiro a versão vigente. A aprovação existente identifica pessoa e registro. A J9 grava um marco temporal de revisão, usado pelo aviso `plano_revisado`.

## Goals / Non-Goals

Uma ação do Plano publica o primeiro objetivo vigente aprovado e cria o aviso na mesma transação. As Orientações e a revisão periódica continuam com seus fluxos. Convite, outros canais de aviso e dados reais estão fora da fatia.

## Decisions

1. A tela aciona o comando após confirmação explícita, em ato distinto da aprovação e da edição. O navegador envia identificadores e versão esperada. A Edge usa a leitura exata do domínio para obter conteúdo aprovado, cifra a cópia para a nova versão e assina a proposta de escrita com a origem. O banco confere caso, objetivo, versão vigente interna, aprovação da versão, vínculo e alçada do publicador. O carimbo original permanece no histórico e o evento o referencia, com o publicador identificado separadamente. A nova versão contém o mesmo objetivo clínico, com audiência familiar.
2. Administradora ativa com alçada reconhecida pelo servidor pode publicar. Para o profissional, a condição é a interseção entre CM titular vigente, vínculo atual e indicação ativa como aprovador. A aprovação atual de outros profissionais indicados mantém a guarda. As duas operações auditam com os identificadores mínimos do domínio.
3. A coordenação adere por caso via ação explícita no Plano. O comando nativo de preparação usa a trava do caso e recusa a adoção com objetivo público histórico. Nas fichas preparadas, a escrita ordinária recusa versões públicas. A publicação usa a mesma trava, revalida a alçada, identifica os vínculos familiares atuais e grava versão pública, origem por caso e destinatários por vínculo. O identificador original participa da idempotência. Casos fora da adoção mantêm a escrita ordinária. O fato do convite pode orientar a integração futura, e a prova local usa preparação independente.
4. A origem `plano_compartilhado` existe só para a versão pública escrita pelo comando. O sino atual lista e marca leitura por vínculo, sob Portal e Plano ativos, com a mesma sessão, caso, destinatário e versão ainda vigente. Ao trocar a versão por interna ou revogar vínculo, a leitura e a marca recusam a origem. A abertura usa a rota familiar ordinária sob autorização atual. Clientes que conhecem o novo tipo optam por ele antes da paginação. Os demais continuam recebendo as origens históricas.
5. Uma publicação com zero vínculos familiares elegíveis pode registrar a primeira versão compartilhada com zero avisos. Vínculos posteriores leem a versão vigente autorizada sem receber aviso histórico. O evento não depende dos arquivos ou flags de convite.
6. A preparação, a publicação e a origem do aviso exigem `ffcm.plano.ativo=true` persistida no banco. O fallback `FFCM_PLANO_ATIVADO` da Edge mantém a disponibilidade da rota e do Plano legado quando a chave está ausente, mas não concede a ação no banco. Desligar `ffcm.portal_familia.ativo` recolhe o Portal e impede consultar ou marcar avisos. O destino já conhecido do Plano continua sujeito à sua flag, à audiência da versão vigente e ao vínculo atual.
7. O conflito de versão só sai como `conflito_versao` depois que a transação confere a alçada vigente e a origem exata no caso preparado. A tela revalida a leitura do Plano antes de restaurar conteúdo após recusa ambígua da preparação ou de publicar. A perda apenas da alçada conserva a leitura autorizada e desabilita a publicação. Uma negativa da leitura ou perda de sessão retira o conteúdo. A troca de caso ou sessão cancela a releitura em voo.

## Risks / Trade-offs

- UUID ou caso adulterado na fronteira navegador–Edge–PostgreSQL pode vazar conteúdo clínico. Validar o corpo, autenticar e conferir origem/sessão na Edge, assinar os dados derivados do servidor, exigir as guardas no banco e devolver recusa sem revelar conteúdo.
- Mutação concorrente, replay ou versão obsoleta podem produzir aviso duplicado ou publicar texto errado. Usar a trava comum, origem única por caso, vínculos registrados no evento e verificação de versão e aprovação sob a mesma transação. Provar concorrência com duas conexões.
- Prévia ou link antigo após retirada ou revogação pode revelar que houve publicação. Projeção e leitura do Plano revalidam a sessão, o vínculo e a audiência. As tabelas de origem e recepção têm RLS forçada, privilégios específicos e nenhuma leitura direta por contas de aplicação.
- Clientes já instalados usam um enum estrito. Negociar o tipo antes da paginação e aceitar o formato antigo. Para reversão, retirar o comando e a projeção do aviso mantendo a versão publicada e o evento auditável.
