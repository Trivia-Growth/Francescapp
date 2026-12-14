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
| Cruzar ou repetir uma prova, probabilidade média e impacto alto | O ticket cifrado vincula tentativa, convite e destinatário. O banco cruza a identidade Auth e o endereço com o caso sob trava. Só a sessão que concluiu pode repetir internamente a mesma confirmação. |
| Usar conta de equipe para ampliar acesso ou redefinir a senha de Família ativa, média/alta | Provisionamento e sessão ficam separados. A conta confirmada prova identidade no login habitual por senha, sem emissão de credencial de recuperação. Conta nova com OTP consumido exige reenvio explícito e Auth ID já vinculado à tentativa daquele convite no banco. |
| Repetir envio após timeout ou cruzar reenvio e cancelamento, alta/média | `20261119250000_convite_familiar.sql` tem reserva por tentativa e bloqueio de concorrência. Registrar certeza separada da entrega. Uma tentativa não envia duas vezes. A substituição invalida a prova antiga e a cancelada permanece inoperante. |
| Reconhecer outro cadastro e enviar o convite anterior, média/alta | O ciclo reconhece o recibo exibido e devolve a identificação que foi de fato reconhecida. A casca só usa a intenção correspondente à sessão, ao ciclo, à reserva, ao recibo e ao caso. Troca de resultado ou de sessão descarta a autorização em memória. |
| Cruzar materialização com concessão manual ou perder elegibilidade de um convite, média/alta | Travar os casos em ordem antes da conta, do convite e do vínculo. Usar a mesma elegibilidade da política RLS na instrução que abre o vínculo. A prova local exige ausência de deadlock, preservação da concessão manual, negativa auditada e outro caso materializado. |
| Ler outro caso ou continuar após revogação, média/alta | A leitura exige vínculo vigente no servidor. Ao cancelar, resolver o acesso reservado antes de cifrar o motivo e repetir a comparação sob trava. A admissão e o cancelamento preservam o vínculo manual independente, inclusive a revogação que já sofreu. |
| Vazar link, e-mail ou escopo pelo retorno e pelos logs, média/alta | A página remove o fragmento e envia a prova por POST same-origin. Para a conta existente, só o ticket cifrado fica em `sessionStorage` da aba até o login ou descarte. A senha, a sessão OTP e os tokens nativos ficam fora de URL e logs. A mensagem e a recusa pública são neutras. |
| Operar um destino de e-mail fora da bancada, baixa/alta | As rotas de convite têm gate fixo. Exigir origens loopback, caixa explicitamente local, domínio de fixture, guardas existentes e negar antes da rede. Provar que o flag público sozinho não abre a rota. |

A caixa fictícia não comprova entrega em endereço externo. A conta confirmada só é elegível quando Família ativa e sem concessão incompatível. Falha após Auth ou SMTP e antes do commit exige reconciliação. Esses caminhos e os grants demandam revisão independente no candidato antes de ativar o PR.
