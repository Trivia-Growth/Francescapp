# Modelo de ameaças da etapa e do andamento

## Resumo executivo

A etapa é metadado de cuidado com acesso por caso. Histórico e motivo têm audiência mais restrita. Os riscos prioritários são leitura cruzada, escrita depois de revogação e confusão entre etapa pública à família e histórico interno.

## Escopo e hipóteses

As hipóteses vêm do despacho do Backlog C e do [ADR de defaults](adr.md). Equipe significa profissional vinculado ou administrador. A família vinculada lê a etapa; quem está vinculado como profissional só altera se for case manager vigente. A coordenação revisará os defaults antes de abrir a flag. Integração visual e operação remota pertencem à coordenação.

## Modelo do sistema

- Navegador → Netlify ou Edge. O cookie existente autentica, `x-sessao` vincula o pedido à sessão e a escrita exige origem first-party. Os handlers validam UUID, método, paginação e corpo.
- Servidor → Supabase Auth e PostgREST, com a credencial do usuário. A RPC verifica flag, SID do JWT, perfil, vínculo, versão e auditoria. A sessão familiar dedicada tem verificação própria.
- Servidor → Vault existente. O motivo passa ao banco em envelope cifrado com AAD por registro. O andamento reutiliza a autorização do plano e transforma conteúdo decifrado em totais no servidor.
- RPC → PostgreSQL. O papel dedicado, sem login ou bypass de RLS, tem apenas colunas e funções necessárias. A transição e sua auditoria gravam na mesma transação.

```mermaid
flowchart LR
    Navegador --> Servidor
    Servidor --> Auth
    Servidor --> API
    Servidor --> Vault
    API --> Banco
```

## Ativos e objetivos

| Ativo | Objetivo |
|---|---|
| Etapa do caso | Confidencialidade no recorte vinculado e integridade da versão |
| Autor, histórico, motivo e totais do plano | Confidencialidade da audiência de equipe |
| Transição, chave de idempotência e auditoria | Integridade e rastreabilidade |
| Distribuição administrativa | Confidencialidade do retrato institucional e conciliação com a carteira |

## Atacante

Uma pessoa com sessão válida pode alterar caminhos, payload, cursor, chaves e IDs da página, ou repetir um pedido depois de perder acesso. O modelo considera o SDK acessível via PostgREST e supõe a integridade da infraestrutura Auth, do Vault, da conexão TLS e da chave HMAC de atestado.

## Entradas

| Entrada | Verificação |
|---|---|
| Rotas em `etapas-caso.ts` e integração `rota-pacientes.ts` | Sessão verificada pelo SDK, envelope estrito, flag fechada |
| `api.etapas_caso` | Sessão, RLS, vínculo, operação, auditoria e atestado de escrita |
| Leitura autenticada do plano | A mesma composição de plano, com prazo único e audiência reavaliada por página |

## Caminhos de abuso

1. Família chama o histórico diretamente para obter autores e motivos. A RPC restringe todas as operações internas antes da leitura.
2. Profissional mistura caso próprio e alheio no lote. A RPC só retorna entrada para vínculo vigente ou administrador.
3. Case manager perde vínculo ou responsabilidade durante uma mudança. A RPC verifica ambos e serializa a alteração com a trava já usada pela revogação e troca de responsável.
4. Um cliente reapresenta escrita depois de a resposta se perder ou reutiliza sua chave com outra intenção. Chave por ator, digest estável e versão esperada resolvem reenvio e conflito.
5. Cliente tenta inserir motivo em claro ou enviar envelope adulterado. O banco exige atestado de operação com entrada assinada e o servidor valida AAD na leitura.
6. Acesso é revogado ou uma página de objetivos falha durante a contagem. Cada página continua sob autorização de plano e uma falha descarta a contagem inteira.

## Prioridades de revisão

| ID | Ameaça | Controle | Evidência para a revisão | Prioridade |
|---|---|---|---|---|
| TM-001 | Vazamento de outro caso ou histórico à família | Projeção estrita e checagem RLS/vínculo no RPC | SQL com perfis, caso alheio, lote misto e histórico negado | Alta |
| TM-002 | Mutação indevida com acesso revogado ou sem responsabilidade | Versão, vínculo no banco, case manager vigente e trava do caso | SQL com os mesmos SIDs antes e depois da revogação e reenvio | Alta |
| TM-003 | Alteração sem auditoria ou retry duplicado | FK para evento, transação e chave por ator | Conferir o evento vinculado e a contagem de transições | Alta |
| TM-004 | Exposição de motivo ou troca de envelope | Cifra, AAD e atestado | Teste HTTP das duas tentativas e envelope transplantado | Alta |
| TM-005 | Agregado parcial confundido com progresso real | Paginação existente e falha fechada | Testes de contagem, plano vazio e falha entre páginas | Média |
| TM-006 | Ativação antes de aceite | Flag existente de servidor sem fallback permissivo e checagem no banco | HTTP fechado e RPC direta fechada | Média |

Divulgação indevida de conteúdo do cuidado ou escrita indevida em histórico são os riscos mais graves. Erros de disponibilidade restritos ao próprio caso e erros de exibição sem dados protegidos têm impacto menor. A revisão independente verificará o predicado de escrita e os grants no diff da migration e o contrato de audiência no handler. O exercício é local, com sessões e chaves fictícias.
