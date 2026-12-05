# Proposta — Revogar e reativar conta gerenciada pela Administradora (Orca 27)

## Por quê

`identidade.acesso_gerenciado` não tinha estado revogado, não existia operação para isso e nada derrubava a sessão ativa de uma conta. Uma pessoa desligada continuava entrando, e quem já estava com o app aberto seguia usando até a sessão expirar.

## O que muda

- **Banco (migration `20261212000000_revogar_conta_gerenciada`):** estado `revogado` e histórico só de inserção `identidade.revogacao_acesso_gerenciado` (quem, quando, motivo cifrado, estado anterior e sessões encerradas). RPC `api.revogacao_acesso_gerenciado_privado` com transporte atestado, somente para a Administradora vigente. Na mesma transação a revogação marca o usuário inativo, encerra todas as sessões da aplicação, apaga as sessões e refresh tokens do Auth e bloqueia a conta no GoTrue (`banned_until`). A reativação devolve o estado anterior e retira o bloqueio. As sessões antigas continuam encerradas.
- **Proteções:** o CM responsável (perfil profissional) não revoga conta, só vínculo de caso. A última Administradora com entrada válida, inclusive a própria, não se revoga. A conta técnica fica protegida. Uma trava serializa as revogações, com nova autorização dentro dela.
- **Servidor:** `POST /api/acessos/operacoes/:id` com `{acao: 'revogar'|'reativar', motivo}`, na rota assinada que já existe, sem rewrite novo. O motivo vai cifrado duas vezes, sob o AAD do histórico e sob o do evento de auditoria. A lista e a consulta mostram quem revogou, quando e o motivo.
- **Tela (Configuração › Acessos):** ações "Revogar acesso" e "Reativar acesso" em cada linha, com diálogo e motivo obrigatório. A Administradora é avisada quando a conta é a dela. A linha revogada mostra data, responsável e motivo.

## Fora do escopo

- Revogar convite Google ainda pendente (`aguardando_google`) ou reserva não confirmada. Esses estados recebem `conflito`.
- Vínculos de caso, que não mudam na revogação nem na reativação. Encerrar vínculo continua sendo papel do CM ou da Administradora na Ficha.
- Publicação: migration remota e Edge `api` ficam para o release autorizado.
