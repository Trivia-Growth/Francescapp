# Modelo de ameaças — convite e primeiro acesso Família

O recorte é local, com usuários fictícios. O navegador de uma Administradora envia comando autenticado à agregadora Edge. O navegador familiar é público até comprovar a identidade e só recebe conteúdo pela barreira de sessão e vínculo. O gate público permanece fechado. A caixa Mailpit de prova não tem relay. SMTP real, dados clínicos, plano e documentos estão fora do ensaio.

```mermaid
flowchart LR
  A["Administradora"] --> B["Agregadora Edge"]
  B --> C["RPC e auditoria"]
  B --> D["Supabase Auth"]
  B --> E["Caixa descartável"]
  E --> F["Navegador familiar"]
  F --> B
  C --> G["Portal por vínculo"]
```

Ativos protegidos são credenciais Auth, endereço, convite, autorização do caso, estado de entrega e dados do portal. Os limites relevantes são navegador/Edge, Edge/Auth, Edge/PostgREST/Vault e Edge/caixa. O email não carrega identidade clínica. O visitante controla URL, cookies próprios e corpo do POST, pode repetir pedidos e obter uma mensagem encaminhada e não tem chave de atestado ou acesso ao Vault.

| Caminho e prioridade | Evidência e mitigação a provar |
| --- | --- |
| Cruzar token com outro convite, probabilidade média e impacto alto | `ativar-convite-familiar.ts` recebe prova e id separadamente. Vincular a prova à tentativa, convite e destinatário. Recusar o cruzamento mesmo com o mesmo e-mail. Validar novamente sob trava antes de registrar a identidade. |
| Usar conta de equipe para ampliar acesso ou redefinir a senha de Família ativa, média/alta | `20261120400000_materializar_acesso_familiar.sql` separa provisionamento e sessão. Conferir identidade Auth, perfil, estado e concessão em vigor. Restringir a criação da primeira senha a usuário novo elegível. |
| Repetir envio após timeout ou cruzar reenvio e cancelamento, alta/média | `20261119250000_convite_familiar.sql` tem reserva por tentativa e bloqueio de concorrência. Registrar certeza separada da entrega. Uma tentativa não envia duas vezes. A substituição invalida a prova antiga e a cancelada permanece inoperante. |
| Ler outro caso ou continuar após revogação, média/alta | `20261120420000_cancelar_preautorizacao_revoga_acesso.sql` fecha pré-autorização e vínculo. Confirmar a leitura no portal e no acesso direto antes e depois da revogação. |
| Vazar link, e-mail ou escopo pelo callback e pelos logs, média/alta | `web/public/convite-familiar/tela.js` já remove dados da URL. Usar fragmento, POST same-origin, sem armazenamento e sem imprimir a credencial, recusa pública uniforme e mensagem neutra. |
| Operar um destino de e-mail fora da bancada, baixa/alta | As rotas de convite têm gate fixo. Exigir origens loopback, caixa explicitamente local, domínio de fixture, guardas existentes e negar antes da rede. Provar que o flag público sozinho não abre a rota. |

A caixa fictícia não comprova entrega em endereço externo. A conta confirmada só é elegível quando Família ativa e sem concessão incompatível. Falha após Auth ou SMTP e antes do commit exige reconciliação. Esses caminhos e os grants demandam revisão independente no candidato antes de ativar o PR.
