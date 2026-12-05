# Proposta — Conta interna com senha e Acesso da família pela equipe (Orca 27)

## Por quê

Ao criar as contas de teste em produção apareceram dois defeitos que impedem a Edilaine de usar o sistema de verdade:

1. **Conta interna sem senha.** O fluxo criava o usuário no Auth com senha e `email_confirm: false` e confirmava o e-mail pelo código (OTP). O GoTrue apaga a senha quando uma conta ainda não confirmada entra por código (proteção contra *pre-account takeover*). A conta terminava confirmada e sem senha.
2. **Sem caminho oficial para dar a uma conta Família acesso a um caso.** A concessão de equipe recusa o perfil família, `api.conceder_acesso_familiar_privado` nunca teve grant nem rota, e a pré-autorização só materializa pelo convite por e-mail (`/api/auth/familiar`), travado no código. A seção "Acesso da família" da Ficha só listava convites e mostrava "não liberado".

## O que muda

- **Conta interna:** o usuário nasce no Auth com o e-mail já confirmado pela Administradora (`email_confirm: true`). A prova de posse continua sendo o código: sem ele a reserva fica em `aguardando_confirmacao_email` e o banco recusa a entrada por senha (`identidade.contexto_acesso_vigente` exige `estado = 'ativo'`). A migration `20261211500100` grava o instante da ativação e a admissão por senha recusa sessão Auth criada antes dele.
- **Acesso da família (FR-037, decisão D3):** domínio novo `vinculo-familia` na agregadora `api` (exceção E12) com `GET/POST /api/vinculo-familia` e `POST /api/vinculo-familia/revogacao`, sobre a RPC `api.vinculo_familia` (migration `20261211500000`). A Administradora, ou o CM responsável pelo caso, informa o e-mail de uma conta Família **ativa**; o banco a encontra pelo HMAC do e-mail, cria o vínculo em `cadastro.acesso_paciente`, lista e encerra, com auditoria de toda operação e recusa.
- **Tela:** a seção "Acesso da família" da Ficha passa a dar e encerrar o acesso (mesmos critérios de visibilidade de antes: Administradora e CM responsável).

## Fora do escopo

- O convite por e-mail continua travado; nada aqui o destrava.
- As contas já criadas em produção sem senha não são reparadas por esta fatia (operação remota; a Administradora pode recriar a senha pelo fluxo de recuperação ou recriar a conta, com autorização).
- Publicação: migration remota, agregadora e as variáveis `NETLIFY_ASSINATURA_ROTA_*` das duas rotas ficam para o release autorizado.
