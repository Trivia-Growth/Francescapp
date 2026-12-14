# Proposal

## Why

Decisão do dono de 14/12/2026: "a família pode editar dados cadastrais". Hoje a família só consulta nome e nome de preferência em Dados do Portal, e qualquer correção depende da equipe. A fatia 2C-1 do item #59 permite à família corrigir o **nome de preferência** do paciente pelo Portal, com histórico, aviso à equipe e "Desfazer".

## What Changes

- A família vinculada (sessão dedicada ou conta gerenciada com perfil família) corrige o nome de preferência num passo a passo: ver → escrever (exemplo esmaecido) → conferir antes e depois → pronto. A tela avisa que a equipe será informada.
- A gravação é **direta** no cadastro oficial, com revisão otimista pela versão do paciente, idempotência por comando e limite de 10 alterações por conta em 24 h.
- Cada alteração vira uma linha imutável de histórico com o valor anterior e o novo cifrados num domínio AAD próprio.
- O CM titular recebe um aviso no sino (sem conteúdo). Em "Gestão do caso", quem gere o caso (CM responsável com vínculo ou Administradora) vê o que mudou e pode **desfazer**; a reversão é nova linha, nada é apagado.
- Nome civil, nascimento, situação, responsável, vínculos, contatos da equipe e financeiro continuam fora do alcance da família. **Endereço não existe no cadastro** (lacuna registrada; campo novo exige decisão própria).
- Contatos da própria conta ficam para a 2C-2 (número de migration acima da maior da main no momento do commit).

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `caso-e-anamnese`: desdobra FR-001 (Inicial) para a correção do nome de preferência pela família, respeitando FR-036 a FR-040.

## Impact

Migration `20261219960000_cadastro_familia_edicao.sql` (tabela de histórico, papel dono, RPC `api.cadastro_familia`, chave `ffcm.portal_familia.edicao_cadastro_ativa` desligada, tipo de aviso `cadastro_familia` na projeção v2). Edge: domínio `cadastro-familia` na agregadora, entrada `FFCM_CADASTRO_FAMILIA_ATIVADO` desligada, dois rewrites exatos sem variável de assinatura nova. Contrato de avisos ganha a versão 3 do cabeçalho. Web: cartão no Portal e painel em "Gestão do caso".
