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
- Um ajuste exclusivo da Edge vincula o piloto à origem e ao ref do destino. No alvo hospedado, `hostPooler` declara o host aprovado. D8 deve usar esse host, porta de transações, TLS validado pelo conector e o login do mesmo ref. A rota confere o destino efetivo antes da primeira consulta. Por padrão, a importação fica fechada. O alvo Supabase de produção ou aposentado, o site oficial e seus previews permanecem inelegíveis. O piloto aproveita o `listar` autorizado para indicar disponibilidade sem expor credenciais. Compromissos locais e desconexão seguem disponíveis com autorização e D8 compatível. O callback de importação fica no próprio ramo mesmo se a finalidade chegar malformada ou a disponibilidade cessar.
- O piloto de loopback exige o `FFCM_PILHA_SLOT` exportado pelo runner. Conforme a tabela de pilhas locais, a API Auth e a URL interna devem usar a API do mesmo slot no endereço IPv4 de loopback. A origem HTTPS, o D8 efetivo e o dublê devem usar as portas correspondentes. A fixture declara `SUPABASE_URL` explicitamente ao servir a Edge no Deno local. Se o piloto local foi solicitado e falta comprovar algum desses destinos, a rota retorna indisponibilidade antes de consultar Auth, D8 ou Google, inclusive no `listar` e na desconexão.
- O `listar` recaptura a sessão, a autorização do titular, a geração da conexão e os registros cifrados na RPC existente após ler configuração e decifrar. A consulta projeta somente a geração da resposta da operação `credencial`, sem enviar o refresh para a Edge. Se a sessão foi encerrada, responde 401. Se geração ou registros mudaram, descarta a resposta em preparação. A próxima consulta autorizada pode retornar os compromissos privados vigentes, inclusive depois de desconectar.

### Aprovação simulada no Chromium

Em pilha descartável, interceptar no contexto do Playwright o POST local de conexão pessoal e encaminhá-lo à Edge real da pilha. Conferir que a resposta contém a URL do dublê na origem de loopback e no caminho `/google-contas/o/oauth2/v2/auth`. Só na resposta da fixture, trocar essa origem e caminho pelo destino canônico `https://accounts.google.com/o/oauth2/v2/auth`, preservando a query e o `Set-Cookie` original. Isso deixa a aplicação exercer sua validação normal de destino. Interceptar a navegação exata ao Google antes da rede e responder com redirecionamento ao callback HTTPS local, com o `state` original e um código fictício vinculado ao nonce e ao desafio PKCE da fixture. Bloquear outras saídas externas do navegador. A Edge usa o dublê de loopback para token, JWKS e Calendar. Usar o mesmo contexto para preservar a sessão, confirmar o retorno à Agenda e a leitura somente do primário. Repetir com uma URL fora da origem ou do caminho permitido e verificar que a aplicação recusa a navegação.

### Roteiros conectados em janelas separadas

Os comandos pressupõem o repasse da Home, Node 22 e um slot descartável autorizado com Supavisor. `3` é um exemplo de slot. O modo `edge` serve o Deno de domínio `agenda-google` e usa `/api/agenda/google/{conectar,callback,importacao}` com assinatura da fixture. Para revalidar o `listar`, o mesmo roteiro chama o wrapper `agenda-importacao-revalidacao.ts` no processo Node, com a borda assinada e o conector Supavisor reais. O cliente de teste libera a primeira conexão depois do commit, muda o estado da fixture e só então deixa a rota prosseguir para a segunda leitura. Testa SET-only, negação sem `SET LOCAL ROLE`, Administradora, outro titular, lista e retirada local com piloto fechado, geração mudada, retirada concorrente e revogação entre as leituras. O `listar` revogado tenta a segunda leitura e ela não faz commit.

```sh
FFCM_PILHA_SLOT=3 FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/paridade-edge/agenda-importacao-integrada.sh edge
```

Devolver a pilha da prova Edge antes de preparar o build web do SHA exato e reservar Chromium. O modo `chromium` usa a agregadora Deno `api`, o servidor HTTPS local com proxy assinado, a Agenda React de `web/dist` e o mesmo dublê de loopback. Além do consentimento aceito, testa URL recusada pelo frontend, callback com state incorreto ou cookie ausente, PKCE rejeitado pelo dublê, importação e descarte da prévia e do item ao carregar outra sessão fictícia no mesmo contexto. A troca de sessão da fixture substitui os cookies do SDK e restaura a página com a segunda sessão, sem repetir autorização Google.

```sh
pnpm run build:web
FFCM_PILHA_SLOT=3 FFCM_PILHA_SUPAVISOR=1 scripts/local/com-trava.sh testes \
  pnpm run pilha rodar plano -- scripts/paridade-edge/agenda-importacao-integrada.sh chromium
```

## Risks / Trade-offs

- Vazamento entre titulares por referência ou troca de sessão. Exercitar negativo na Edge, na persistência e em revogação concorrente.
- Confusão de finalidade no callback ou no token. Exercitar state cruzado, escopo extra ou ausente e troca de subject no refresh/reconexão.
- Replay ou corrida no aceite. Conferir a chave única, revisão, geração e aquisição dos bloqueios na mesma transação. Evitar rede sob transação SQL.
- Títulos pessoais chegam à prévia e podem ser sensíveis. Limitar campos solicitados, desabilitar cache e evitar logging de respostas externas.

## Migration Plan

Validar sobre o esquema restaurado localmente e com Google simulado. Publicação e conexão externa seguem autorização separada.

O cliente OAuth da importação usa referências próprias `google_importacao_client_id` e `google_importacao_client_secret` no Vault. A Edge requer grant SET-only ao login D8 de `ffcmapp_agenda_importacao_executor`. Ambas as dependências exigem preparação autorizada antes do teste externo. [Escopos do Calendar](https://developers.google.com/workspace/calendar/api/auth) · [Listagem do calendário primário](https://developers.google.com/workspace/calendar/api/v3/reference/events/list)

## Item 62 — política adicional em bancada

A prova é uma decisão interna sem rota, variável nova ou efeito externo. Exige o validador existente de slot, origem HTTPS, Auth, pooler e dublê, adicionalmente limitado ao modo local. A origem exata fixa o slot. O opt-in é uma inscrição única, revogável e imutável por ID, vinculada a usuário fictício, concessão, alvo e subject esperados. Mudança ou reativação exige ID novo. Rótulo, e-mail, corpo HTTP, cabeçalho e campos do navegador não são fontes de autoridade.

A fonte simulada representa uma leitura atual do servidor, sem cache. A ligação futura precisa obter sessão Auth e interna ainda válidas, profissional ativo e concessão da sessão vinculada sem revogação, com o mesmo usuário. Exigir inscrição de fonte administrada e independente da requisição. Para o início e a disponibilidade, derivar os IDs do servidor. Selar a inscrição e a sessão no state e no comprovante da prévia. No retorno usar apenas o subject do ID token após validação de assinatura, emissor, audiência do cliente dedicado, nonce e PKCE. Nas demais operações conferir o subject persistido e a geração da conta, sem expor refresh ou subject ao navegador.

A RPC atual verifica a autorização geral, mas não entrega esse conjunto de evidências à Edge. Não existe cadastro confiável do piloto confirmado. Antes de ligar, revisar o fornecimento transacional desses dados, repetir a decisão antes de chamar o provedor e antes de devolver dados e impor a autorização na mesma transação de conexão e aceite. Uma decisão anterior ao efeito não cobre revogação concorrente. Na lista restringir somente a disponibilidade externa. Manter a leitura local revalidada, retirada e desconexão sob as regras atuais. O protótipo não substitui as guardas existentes nem permite produção.
