## Executive summary

Os principais riscos são compartilhamento do link com outra pessoa, incorporação de um relato falso e leitura por equipe sem alçada. O link é uma capacidade de envio. A alçada do CM e a versão da Anamnese são verificadas antes de incorporar cada resposta.

## Scope and assumptions

- Item 37, fatia textual em bancada local. A coordenação confirmou as regras de alçada, informante familiar autodeclarado, sete dias, uso único e compartilhamento manual.
- A entrega depende de o CM escolher o destinatário pelo canal acordado. Quem obtém o link pode entregar um relato enquanto ele estiver válido.
- O item 41 confirmou o envio autodeclarado pelo paciente adulto com autorização expressa e entrega direta pelo CM. A autoria permanece autodeclarada. A decisão preserva o original cifrado, com acesso restrito e tratamento das solicitações do titular pelo FR-040. Upload externo ficou na proposta de segunda fatia, com avaliação própria de arquivos e fornecedores.

## System model

### Primary components

Navegador público, proxy Netlify, Edge agregadora, Supabase Auth/PostgREST, PostgreSQL privado e Vault. O mecanismo de atestado existente autentica a origem do comando para o banco.

### Data flows and trust boundaries

- Navegador público → proxy/Edge, HTTPS na publicação. Token em POST, formulário com esquema estrito, tamanho limitado e sem credenciais de sessão.
- Navegador do CM → Edge, sessão nativa e origem da aplicação. Dados chegam ao PostgreSQL por RPC atestada, com autorização por caso.
- Edge → Vault/PostgREST. Credencial restrita para obter chaves no cofre, cifra autenticada antes de persistir, operação e conteúdo cifrado cobertos pelo atestado. A resposta pública contém somente o estado do pedido.
- RPC → armazenamento privado e auditoria. Mesmo compromisso para consumo e relato ou para revisão e versão de Anamnese. A trilha guarda identificadores e resultado, sem texto nem token.

#### Diagram

```mermaid
flowchart TD
  Familia --> Proxy
  CM --> Proxy
  Proxy --> Edge
  Edge --> Vault
  Edge --> PostgREST
  PostgREST --> BancoPrivado
  BancoPrivado --> Auditoria
```

## Assets and security objectives

| Ativo | Motivo | Objetivo |
|---|---|---|
| Token | Habilita um envio de texto ao caso | Confidencialidade e consumo único |
| Relato e dados clínicos | Podem conter informações de menores e de saúde | Confidencialidade e integridade |
| Proveniência e revisão | Sustentam decisão clínica posterior | Integridade e trilha |
| Função e banco | Recebem tráfego público | Disponibilidade |

## Attacker model

### Capabilities

Um visitante pode variar parâmetros, enviar conteúdo arbitrário ou repetir requisições. Um usuário interno pode tentar abrir outro caso ou continuar após revogação. Um destinatário pode encaminhar o link.

### Non-capabilities

A análise assume chaves do Vault e assinatura do proxy protegidas, criptografia do navegador e servidor funcionando e ausência de domínio do dispositivo institucional por terceiro.

## Entry points and attack surfaces

| Superfície | Acesso | Fronteira | Evidência |
|---|---|---|---|
| Formulário e envio | Posse do token | Internet → Edge | `web`, `supabase/functions/api` |
| Gestão e revisão | Sessão do CM | Aplicativo → Edge → RPC | `supabase/functions/api`, `supabase/migrations` |
| RPC e tabela diretas | PostgREST ou conexão restrita | Transporte → banco | Grants das migrations de pré-anamnese |
| Reuso da Anamnese | RPC atestada | Domínio de revisão → histórico | `netlify/functions/_shared/anamnese-nativa.ts` |

## Top abuse paths

1. Um destinatário encaminha o link e outra pessoa o usa primeiro. O relato chega como autodeclaração e depende de revisão.
2. Um visitante envia tentativas concorrentes para duplicar o relato ou reaproveitar o link. O banco serializa consumo e revogação.
3. Um profissional vinculado abre outro caso, ou abre o próprio caso após perder responsabilidade. A RPC reavalia vínculo e CM.
4. Um cliente envia nome, texto ou formato inesperado para virar comando ou HTML. O esquema limita campos e a interface renderiza texto.
5. Um visitante satura a rota para bloquear a entrega. Limites por IP na borda e teto compartilhado no banco contêm o impacto esperado.
6. Alguém procura tokens ou conteúdo nos logs do gateway. O token não entra na URL de transporte, os resultados são genéricos e logs não registram corpo.
7. Um profissional usa o PATCH comum para atribuir um texto a um relato sem passar pela revisão. O servidor descarta a origem fornecida pelo cliente e restaura a referência somente quando a resposta continua intacta na versão esperada. A origem criada na revisão permanece no histórico.
8. Alguém tenta transformar um link familiar em autodeclaração ou obter autorização com nascimento alterado. A autorização auditada exige a alçada do CM e usa o nascimento cifrado do mesmo caso. A emissão confere a atualidade desse envelope sob trava. A autorização do tipo de relato fica vinculada ao token no banco.

## Threat model table

| ID | Fonte | Pré-requisito | Ação | Impacto | Ativo | Controle existente | Lacuna | Mitigação e detecção | Prob. | Gravidade | Prioridade |
|---|---|---|---|---|---|---|---|---|---|---|---|
| TM-001 | Destinatário | Link recebido | Encaminhar | Relato falso | Integridade | Histórico da Anamnese | Identidade autodeclarada | Revisão explícita, revogação, trilha por envio | Média | Alta | Alta |
| TM-002 | Internet | Atingir rota | Repetir, enumerar | Duplicação ou vínculo indevido | Relato | Proxy assinado | Acesso sem login | Token de 256 bits, digest, validade, atualização atômica e erros uniformes | Média | Alta | Alta |
| TM-003 | Equipe | Sessão de outro perfil/caso | Acessar ou revisar sem alçada | Divulgação ou alteração clínica | Relato, Anamnese | Auth e vínculo de caso | Alçada própria desta fatia | Atestado, RLS, CM atual, teste após revogação | Média | Alta | Alta |
| TM-004 | Internet | Token ou requisição | Enviar texto ou corpo grande | Execução de script ou consumo | Integridade, disponibilidade | CSP e React | Formulário novo | Esquemas estritos, teto de bytes, texto sem HTML | Baixa | Alta | Média |
| TM-005 | Internet | Tráfego automatizado | Saturar | Indisponibilidade | Rota | Proxy assinado | Superfície pública | Limite no proxy e teto no banco, observar respostas 429 | Média | Média | Média |
| TM-006 | Logs ou cliente | Acesso a metadados | Obter link/texto | Envio indevido ou exposição | Token, relato | Vault e auditoria | Capacidade em link | Fragmento removido, no-store/no-referrer, logs sem corpo | Baixa | Alta | Média |
| TM-007 | Equipe | Permissão de editar a Anamnese | Forjar referência de incorporação pelo PATCH | Texto atribuído ao relato errado | Proveniência | Revisão atestada e versões no banco | O PATCH aceita edição de texto e fonte livre | Ler a versão esperada sob a sessão, preservar só respostas intactas e descartar origens declaradas | Média | Média | Média |
| TM-008 | Destinatário ou equipe | Token familiar ou emissão em curso | Trocar o modo do relato ou usar um nascimento já alterado | Relato adulto atribuído sem autorização vigente na emissão | Autorização e proveniência | Token escopado e atestado do servidor | A emissão consulta um dado cifrado | Exigir autorização auditada, comparar o envelope verificado sob trava e conferir o modo no envio | Média | Alta | Alta |

## Criticality calibration

Leitura pública de registros existentes ou incorporação em caso alheio seria crítica. Acesso clínico sem alçada e consumo indevido têm impacto alto. Um período curto de limitação sem alteração dos relatos tem impacto médio.

## Focus paths for security review

| Caminho | Revisão | Ameaças |
|---|---|---|
| `supabase/migrations` | Grants, RLS, atomicidade, gate de CM | TM-002, TM-003 |
| `supabase/functions/api` | Projeção pública, atestação e cifra | TM-001 a TM-006 |
| `netlify/functions/_shared/anamnese-nativa.ts` | Origem carregada da versão esperada e persistência atestada | TM-007 |
| `web` | Transporte do token, foco, saída de texto | TM-004, TM-006 |
| `netlify.toml` | Assinatura, limite, cache e referrer | TM-005, TM-006 |

## Notes on use

Os controles da fatia acima são desenho a validar por SQL por perfil, prova conectada local, revisão independente do SHA e CI. A eficácia da regra de taxa na borda publicada depende da validação do destino autorizado.
