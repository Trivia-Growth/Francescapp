# Design

## Decisões

1. **Reaproveitar o #348.** O link entrega o mesmo ticket selado pelo cofre (AAD do convite, campo `prova`) que o e-mail de bancada entregava. A ativação, o aceite na entrada habitual, a materialização e o cancelamento não mudam.
2. **Token curto, só o digest no banco.** 256 bits do gerador do sistema (base64url, 43 caracteres) no fragmento `#c=`. O banco guarda o SHA-256 em `identidade.convite_familiar_link.token_digest` e o ticket da tentativa **cifrado com uma chave derivada do próprio token** (HKDF-SHA256 com sal = convite, AES-GCM com AAD = convite) em `prova_cifrada`. O resgate devolve o envelope e o convite à Edge, que o abre com o token recebido. Quem lê a tabela (painel SQL, backup) não tem ticket a reapresentar à ativação (revisão do #375, achado 1). O token não vai a log, auditoria, aviso, URL de servidor nem Referer: fica no fragmento, a página o remove da barra na abertura e o envia só no corpo de um POST da mesma origem com `referrerPolicy: no-referrer`; a página tem `<meta name="referrer" content="no-referrer">` e o `netlify.toml` aplica `Referrer-Policy: no-referrer` e `Cache-Control: no-store` em `/convite-familiar/*`.
3. **Vigência = tentativa vigente.** O resgate só devolve o ticket se a tentativa do link é a `prova_tentativa_id` do convite, é a tentativa corrente (`coalesce(tentativa_envio_id, ultima_tentativa_id)`), não venceu, o convite não foi ativado e a pré-autorização não foi cancelada. Gerar outro link reserva outra tentativa e invalida o anterior na hora; desativar apaga o link e a prova. Uso único: o aceite ativa o convite.
4. **Validade.** `FFCM_CONVITE_FAMILIAR_LINK_HORAS` (padrão e teto 24, teto também no banco). Para conta nova o ticket leva o token nativo do Auth (`generateLink`, que não envia e-mail), que vence pelo OTP do projeto: `FFCM_AUTH_OTP_VALIDADE_SEGUNDOS` (padrão 3600) informa esse valor e vale o menor (decisão do coordenador de 14/12/2026). A tela mostra a validade efetiva devolvida pelo banco.
5. **Quem gera.** Só a Administradora, como no convite atual (decisão do coordenador de 14/12/2026). CM titular fica para uma fatia seguinte.
6. **Resgate uniforme e com teto.** Token inválido, malformado, vencido, usado, revogado, de outra tentativa ou com a chave do banco desligada: 403 `sem_permissao`, sem corpo diferente. Teto global de 60 resgates por minuto no banco (429), no padrão da pré-anamnese; sem IP nem digest guardados. A função de resgate só é executável pelo executor interno do cofre.
7. **Auditoria.** `convite_familiar.gerar_link`, `revogar_link`, `listar_links` (ator) e `resgatar_link` (operador restrito, permitido ou negado), sem token nem digest.

8. **Interruptores fecham também o aceite e não impedem fechar.** A ativação de um ticket que veio de link consulta `identidade.link_convite_familiar_fechado(convite, tentativa)`: com a chave do banco desligada, quem já resgatou também não ativa (achado 3). Com a entrada da Edge do link desligada, a rota de convites continua aceitando `revogar_link` da Administradora enquanto `FFCM_CONVITE_FAMILIAR_ATIVO=true` (achado 2).

## Interruptores

| Onde | Nome | Padrão | Efeito |
| --- | --- | --- | --- |
| Banco | `ffcm.convite_familiar.link_ativo` | `false` | Fecha geração, resgate e o aceite de ticket vindo de link; desativar continua disponível. É o interruptor de emergência. |
| Edge (`auth` e `api`) | `FFCM_CONVITE_FAMILIAR_LINK_ATIVO` | ausente | Abre o canal de link na rota de convites e a rota de resgate; ausente, desativar link continua possível. Exige `FFCM_CONVITE_FAMILIAR_ATIVO=true` e, para a família entrar, `FFCM_AUTH_FAMILIAR_ATIVADO=true`. |
| Edge | `FFCM_CONVITE_FAMILIAR_LINK_HORAS` | ausente (24) | Validade em horas, de 1 a 24. |
| Edge | `FFCM_AUTH_OTP_VALIDADE_SEGUNDOS` | ausente (3600) | OTP de e-mail configurado no Auth; limita o link de conta nova. |

## Riscos

- Quem tiver o link de conta nova define a senha da conta do e-mail autorizado. É o risco aceito pela decisão do dono; o aviso na tela pede envio só à pessoa certa, a validade é curta e o link é de uso único e revogável.
- O teto global de resgate pode ser esgotado por abuso, atrasando famílias legítimas por até um minuto. Mesmo padrão da pré-anamnese.
- O link e o ticket permanecem na tabela depois do aceite (sem efeito: a tentativa já não é vigente). A limpeza física fica para a política de retenção.
