## ADDED Requirements

### Requirement: Importar compromissos privados da agenda pessoal

Na evolução de FR-023 e FR-025, o sistema SHALL oferecer ao titular importação sob demanda do calendário pessoal primário com consentimento separado de leitura. O compromisso SHALL ser privado, sem caso, com origem Google e data de atualização. O fluxo SHALL limitar persistência ao título aprovado, horários e metadados privados necessários à identificação, confirmação e controle.

#### Scenario: Seleção explícita e deduplicação

- **WHEN** o titular confirmar itens de uma prévia válida, inclusive em concorrência
- **THEN** o sistema SHALL registrar uma única vez cada item selecionado, excluir exportações reconhecidas e realizar somente leitura no Google.

#### Scenario: Mudança ou cancelamento na origem

- **WHEN** uma leitura estabelecer revisão atualizada ou cancelamento explícito de um compromisso importado
- **THEN** o sistema SHALL requerer confirmação específica para alterar a versão local e SHALL preservar a versão anterior se a leitura for inconclusiva.

#### Scenario: Isolamento por titular

- **WHEN** outra conta, inclusive administrativa, consultar ou confirmar item ou prévia de um titular diretamente
- **THEN** servidor e banco SHALL negar acesso aos dados e à escrita.

#### Scenario: Desconexão ou revogação

- **WHEN** a conexão for encerrada ou a sessão perder autorização
- **THEN** o sistema SHALL bloquear novas leituras e aceites de prévias anteriores. Em desconexão, os compromissos já escolhidos SHALL continuar sob controles normais do titular.

#### Scenario: Importação indisponível

- **WHEN** o alvo piloto estiver ausente, incompatível ou sem a configuração necessária
- **THEN** o servidor SHALL sinalizar indisponibilidade sem chamar o Google nem encaminhar ao OAuth de outra finalidade, e a Agenda SHALL limpar a prévia e ocultar os controles de importação até obter disponibilidade positiva da sessão vigente. A leitura dos compromissos já aceitos e a desconexão local SHALL continuar sob autorização do titular quando houver D8 disponível e compatível.

#### Scenario: Autorização muda durante o listar

- **WHEN** a sessão do titular, a geração da conexão ou os compromissos mudarem enquanto o servidor consulta a configuração ou decifra os títulos
- **THEN** o servidor SHALL revalidar a leitura ao final e descartar o resultado anterior em caso de perda de autorização ou divergência.

#### Scenario: Destino de outro slot na fixture local

- **WHEN** um piloto local explícito aponta uma API, o D8, a origem ou o dublê para um destino fora do slot do runner, ou falta informação para confirmar esse slot
- **THEN** o servidor SHALL recusar a operação antes de consultar Auth, PostgreSQL ou Google, inclusive em pedidos de lista privada ou desconexão.

#### Scenario: Restrição adicional do piloto pessoal na bancada

- **WHEN** o servidor avalia início, retorno, disponibilidade na lista, prévia, conferência ou aceite
- **THEN** o piloto SHALL exigir uma única inscrição ativa de fonte confiável que fixe origem da bancada, profissional fictício, concessão e subject Google de teste. A autorização SHALL ser relida a cada decisão, com a sessão de origem, a concessão vigente e a mesma inscrição. No início sem conexão a identidade Google é a esperada, ainda sem autorização para ler eventos. O retorno SHALL exigir o subject verificado pelo OAuth e as leituras e o aceite SHALL exigir a conta vinculada na geração autorizada.

#### Scenario: Inscrição revogada ou identidade divergente

- **WHEN** faltar evidência, mudar a sessão, inscrição, conta, geração ou concessão, ou o alvo não corresponder à bancada com dublê
- **THEN** a política SHALL negar a operação de piloto, inclusive quando um rótulo ou e-mail sugerir que se trata de teste. A negativa de disponibilidade SHALL preservar a autorização normal e independente de listar itens privados locais, retirar e desconectar. A origem produtiva SHALL continuar bloqueada.

#### Scenario: Inscrição administrada e troca durante a operação

- **WHEN** o operador autorizado registrar a identidade previamente verificada do dublê na bancada
- **THEN** o banco SHALL admitir no máximo uma inscrição ativa, vedar gestão pelo Portal e acesso direto por papéis comuns ou executor da rota. A revogação SHALL ser definitiva para aquele ID. O servidor SHALL preservar o bloqueio de alvos hospedados.

- **WHEN** houver retorno OAuth ou aceite com inscrição substituída, concessão inválida ou conta incompatível
- **THEN** a gravação SHALL ser recusada na própria transação. O estado OAuth e o comprovante de seleção SHALL vincular a inscrição original. A perda de inscrição não deverá conceder nem retirar direitos independentes de manutenção local.

#### Scenario: Preparação do alvo existente sem abertura implícita

- **WHEN** o ambiente existente for indicado para o piloto ou apenas a persistência, o cliente OAuth ou a Edge forem atualizados
- **THEN** a oferta hospedada SHALL permanecer fechada. Uma futura exceção revisada SHALL exigir controle próprio explícito, par exato de origem e ref atestado pelo runtime, uma inscrição administrada do profissional fictício com concessão vigente e subject previamente verificado e isolamento demonstrado do espelho. Nenhuma versão em trânsito SHALL poder usar a RPC original pelo login de runtime.
- **WHEN** outro profissional solicitar a oferta ou tentar aceitar o comprovante alheio
- **THEN** a oferta SHALL ser falsa e o aceite SHALL ser negado antes de qualquer consulta Calendar, sem alterar itens privados. A autorização da importação SHALL recusar qualquer operação institucional e preservar a manutenção privada independente do titular.

#### Scenario: Revisões independentes durante o corte

- **WHEN** a inscrição exigir uma revisão de implantação e a seleção trouxer outra revisão de evento
- **THEN** o servidor SHALL comparar apenas `revisaoDeploy` ao alvo e recusar a versão ausente ou divergente. Na criação e atualização autorizadas SHALL persistir a revisão do evento intacta e preservar a comparação de `revisaoLocal` na atualização.

#### Scenario: Exclusão institucional durante o teste e a limpeza (e3477)

- **WHEN** o operador confirmar a conta profissional fictícia dedicada, a concessão vigente e a inscrição administrada exata, sem histórico de casos ou trabalho material a reconciliar
- **THEN** o espelho SHALL retirar somente esse titular da seleção e da fila, inclusive após gatilhos, cron, retomada, troca de concessão ou revogação do piloto. A exclusão SHALL sobreviver à limpeza sem apagar a conta ou abrir a oferta hospedada.
- **WHEN** houver despacho concorrente, suspensão, limpeza ou mutação incerta
- **THEN** a exclusão SHALL aguardar a decisão em curso e recusar qualquer resíduo, preservando suspensão e limpeza. Os demais profissionais SHALL conservar a elegibilidade normal.
