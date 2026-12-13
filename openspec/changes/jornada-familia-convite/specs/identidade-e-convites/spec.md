## ADDED Requirements

### Requirement: FR-051 — Autorizar o convite individual na confirmação de Novo caso

A Administradora SHALL poder aprovar explicitamente o endereço do destinatário e o vínculo do convite com o caso confirmado. O sistema SHALL preservar cadastro e repasse ao CM quando o convite não for solicitado, falhar ou ficar com entrega incerta. A repetição da mesma tentativa SHALL manter o mesmo resultado operacional sem duplicar caso, vínculo ou mensagem. O e-mail SHALL conter instrução neutra e link individual, sem nomes, conteúdo do caso ou senha.

#### Scenario: Confirmação e entrega na bancada
- **WHEN** a Administradora confirmar o caso e o e-mail válido do responsável e solicitar envio no ambiente de prova
- **THEN** só depois do cadastro e da pré-autorização confirmados a caixa descartável SHALL receber a mensagem neutra e a administração SHALL mostrar a situação da tentativa

#### Scenario: E-mail inválido, troca de endereço ou falta de alçada
- **WHEN** o destinatário for inválido, a Administradora corrigir o endereço ou outro perfil tentar autorizar o envio
- **THEN** o inválido e o perfil sem alçada SHALL ser recusados antes de enviar e a correção SHALL exigir cancelamento da autorização anterior e aprovação do novo destinatário

#### Scenario: Resposta de envio perdida
- **WHEN** a entrega puder ter ocorrido e a resposta ficar incerta
- **THEN** o estado SHALL indicar a incerteza e repetir a tentativa SHALL evitar nova entrega automática e novos registros

#### Scenario: Resposta da criação do caso perdida
- **WHEN** o recibo da mesma reserva confirmar que Novo caso gravou o caso
- **THEN** o reconhecimento SHALL retomar a autorização pendente na mesma aba apenas para o recibo, reserva, caso e sessão correspondentes. Em outra aba ou após recarregar, a Administradora SHALL poder autorizar o convite pelo caso recuperado

### Requirement: FR-052 — Confirmar o destinatário e entrar no portal do caso autorizado

A confirmação SHALL verificar a titularidade do endereço pelo Supabase Auth, associar a prova à tentativa exata vigente e não criar autorização. O destinatário de conta nova SHALL poder definir sua senha. A conta Família já confirmada e elegível SHALL manter suas credenciais e usar a entrada habitual. A primeira entrada SHALL materializar somente a autorização já aprovada para a identidade e o caso. O portal SHALL conferir a autorização do caso de destino e voltar a verificá-la nas leituras.

#### Scenario: Primeiro acesso e acesso com conta confirmada
- **WHEN** o destinatário confirma a prova vigente e entra pelo caminho de senha aplicável
- **THEN** o caso aprovado SHALL ser aberto e o vínculo SHALL existir uma vez, com a senha anterior preservada na conta confirmada

#### Scenario: Identidade, convite, caso ou perfil divergentes
- **WHEN** a prova for trocada por outra, o usuário for inelegível ou o familiar tentar abrir um caso alheio
- **THEN** o sistema SHALL negar o acesso sem dados ou indicação pública de existência de conta e sem alterar credenciais ou conceder vínculo

#### Scenario: Vínculo manual preexistente
- **WHEN** a admissão familiar encontra uma relação manual para a conta e o caso
- **THEN** SHALL preservar a alçada, a origem e o motivo do vínculo vigente. Uma relação encerrada SHALL permanecer encerrada. Cancelar o convite SHALL preservar uma concessão independente

#### Scenario: Uma pré-autorização perde elegibilidade
- **WHEN** a conta e a sessão ainda são válidas, e uma das pré-autorizações da conta deixa de satisfazer a elegibilidade daquela tentativa
- **THEN** a primeira entrada SHALL deixar esse vínculo indisponível e materializar as outras pré-autorizações elegíveis, com auditoria de cada resultado

### Requirement: FR-054 — Recusar tentativa expirada, substituída, usada ou revogada

O aceite novo SHALL exigir a tentativa vigente e dentro da validade do fluxo Auth. O reenvio explícito SHALL substituir o ticket anterior e manter a mesma autorização vigente. Cancelamento SHALL impedir novos aceites e encerrar o acesso materializado pelo próprio convite. A publicação existente SHALL manter o caminho de convite fechado até decisão e prova externas específicas.

#### Scenario: Reenvio, expiração, reuso e revogação
- **WHEN** a pessoa usar tentativa vencida, usada, substituída ou cancelada, inclusive após revogação com sessão aberta
- **THEN** o caminho SHALL recusar acesso ou ativação nova e SHALL preservar a autorização anterior sem reabri-la

#### Scenario: OTP consumido antes da conclusão
- **WHEN** o Auth confirmar o endereço da conta nova e a tentativa não concluir
- **THEN** a página SHALL orientar novo envio explícito. O reenvio SHALL retomar a mesma conta pendente e criar uma única nova tentativa
- **AND** abrir o link reenviado, em outra aba ou na mesma página já aberta, SHALL remover a prova do endereço e substituir o estado da tentativa anterior na tela

#### Scenario: Caminho publicado fechado
- **WHEN** o convite for solicitado fora da bancada explicitamente habilitada
- **THEN** a rota publicada SHALL manter a recusa e nenhuma entrega SHALL ocorrer
