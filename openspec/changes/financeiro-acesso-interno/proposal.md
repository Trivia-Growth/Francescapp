# Proposal

## Why

O #219 criou o perfil de conta `financeiro`, mas a conta só entrava por Google Workspace (pendência registrada no `estado.md` dele). Três travas impediam o caminho por e-mail e senha:

1. `identidade.acesso_gerenciado.funcao` não admitia `financeiro`, e a reserva em `api.acesso_gerenciado_privado` (Configuração › Acessos) só aceitava administrador, case_manager, familia e profissional.
2. A audiência financeira (`operacao.financeiro_audiencia_privada`) só conhecia sessão Google Workspace e técnica: uma conta interna entrava e era recusada em todo o módulo (despesa, comprovante, valor, apuração, catálogo), inclusive um Administrador interno.
3. O contrato da sessão (`funcaoContaSchema`) não conhecia a função, e `/api/auth/interno` devolvia 401 mesmo com a admissão aceita no banco.

O caderno de teste de domingo (07/12) precisa da conta do Financeiro com usuário fictício por e-mail e senha.

## What Changes

- Função `financeiro` no acesso gerenciado e na reserva atestada (só o Administrador reserva, e só pelo método e-mail e senha: Financeiro por Google segue o convite de Equipe do #219). A confirmação e o contexto de sessão já derivam o perfil da função: a conta nasce `financeiro`, com concessão `financeiro`/`interno` vinculada.
- Caminho `interno` na audiência financeira, com a autenticação do contexto das contas gerenciadas (`identidade.contexto_acesso_vigente`) e a mesma regra de audiência dos outros caminhos.
- `funcaoContaSchema` com `financeiro` (o ramo Google da criação a exclui); Configuração › Acessos oferece a função, desabilita Google para ela e diz o escopo dela (só financeiro, sem clínico, sem concessão na Ficha).

### Fora deste recorte

- Tela de revogação de conta de equipe: não existe hoje para nenhuma conta (Google ou interna). A revogação vale no banco (concessão revogada, sessão revogada ou conta desativada) e está provada; a interface para isso é outra frente.
- Converter conta interna de profissional em Financeiro: segue recusado (a função do acesso decide o perfil); o caminho é criar a conta Financeiro.
- `consultar_pacientes_vinculados` na sessão dos perfis não administradores (pendência do #219, sem efeito de autorização).

## Capabilities

### Modified Capabilities

- `financeiro-do-cuidado`: FR-094 ganha a entrada interna (SC-094-F).

## Impact

Uma migration (`20261210100000`), reversão em `supabase/drafts`, prova SQL sobre a referência de produção. Nenhuma rota nova. Não autoriza deploy, migração remota nem criação de contas reais.
