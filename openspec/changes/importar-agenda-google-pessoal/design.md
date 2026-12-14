## Context

Item 42 (e1737/e1798/e1806) fecha origem pessoal primária, audiência exclusiva do titular e ausência de caso. A seção de perguntas do desenho do espelho retrata opções anteriores. A composição de Agenda já separa o OAuth institucional do pessoal legado no callback e guarda state por sessão.

## Goals / Non-Goals

Importar eventos escolhidos para uso privado, atualizar somente por confirmação e sustentar revogação efetiva. Sem sincronização de fundo, vínculo clínico, compartilhamento, reexportação ou mudança no login.

## Decisions

- Reusar PKCE, verificação do ID token, state efêmero e callback de Agenda, com finalidade, cookie, material criptográfico e credencial separados. Verificar subject e escopo de leitura no retorno. Sessão interna elegível autoriza o consentimento sem exigir login Google. O token fica no servidor protegido em cofre.
- Prévia sob demanda com janela limitada e respostas privadas. Guardar no servidor apenas comprovante cifrado e autenticado de seleção com referência e revisão, vinculado à sessão e geração da conexão. Reconsultar a origem no aceite e exigir revisão coincidente. Desconexão invalida a geração e impede o commit concorrente vencido.
- Chave única por titular, subject e ID do evento no primário. Excluir marcas e IDs reconhecidos do espelho e da escrita individual. Persistir somente referência privada, revisão externa, título aprovado cifrado e horários. Banco revalida titular, sessão Auth existente e vigente, concessão e geração na mesma transação do upsert, após o retorno do Google. A perda da sessão limpa a lista e a prévia e segue a saída padrão da Agenda. Cancelamento e reautorização OAuth voltam à Agenda com aviso de importação e state consumido.
- Uma mudança na origem só gera alteração local depois de aceite explícito. Cancelamento explícito do Google permite ação local confirmada. Falha de leitura ou ausência na listagem permanece inconclusiva. Manter os itens escolhidos ao desconectar. Uma retirada explícita pelo titular limpa título e horários e conserva somente o vínculo técnico mínimo contra duplicação. Usar regras de retenção existentes aplicáveis, sem histórico bruto.
- Banco limita execução a papel específico do runtime e impede consulta direta dos registros por outros papéis. O endpoint valida sessão, origem e entradas; não registra títulos, credenciais ou payloads. A UI renderiza título como texto. A primeira entrega abrange eventos temporizados comuns e o perfil interno profissional, incluindo Case Manager com perfil-base profissional. Eventos de dia inteiro e tipos especiais ficam fora da prévia desta entrega.
- Um ajuste exclusivo da Edge vincula o piloto à origem e ao ref do destino. Por padrão, a importação fica fechada. O alvo Supabase de produção ou aposentado, o site oficial e seus previews permanecem inelegíveis. A fixture de loopback exige o dublê e não libera tráfego real. O piloto aproveita o `listar` autorizado para indicar disponibilidade sem expor credenciais nem inventar uma rota. O resultado governa os controles da sessão atual. Compromissos locais autorizados e desconexão independem do piloto. O callback de importação fica no próprio ramo mesmo se a finalidade chegar malformada ou a disponibilidade cessar.

## Risks / Trade-offs

- Vazamento entre titulares por referência ou troca de sessão. Exercitar negativo na Edge, na persistência e em revogação concorrente.
- Confusão de finalidade no callback ou no token. Exercitar state cruzado, escopo extra ou ausente e troca de subject no refresh/reconexão.
- Replay ou corrida no aceite. Conferir a chave única, revisão, geração e aquisição dos bloqueios na mesma transação. Evitar rede sob transação SQL.
- Títulos pessoais chegam à prévia e podem ser sensíveis. Limitar campos solicitados, desabilitar cache e evitar logging de respostas externas.

## Migration Plan

Validar sobre o esquema restaurado localmente e com Google simulado. Publicação e conexão externa seguem autorização separada.

O cliente OAuth da importação usa referências próprias `google_importacao_client_id` e `google_importacao_client_secret` no Vault. A Edge requer grant SET-only ao login D8 de `ffcmapp_agenda_importacao_executor`. Ambas as dependências exigem preparação autorizada antes do teste externo. [Escopos do Calendar](https://developers.google.com/workspace/calendar/api/auth) · [Listagem do calendário primário](https://developers.google.com/workspace/calendar/api/v3/reference/events/list)
