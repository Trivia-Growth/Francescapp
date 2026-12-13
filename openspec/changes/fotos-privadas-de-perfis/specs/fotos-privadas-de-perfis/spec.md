## ADDED Requirements

### Requirement: Foto opcional com audiência do perfil

A aplicação SHALL permitir adicionar, trocar e remover a foto por uma conta interna no próprio perfil, pela Administradora com a alçada vigente de gestão de Equipe para conta interna e pela Administradora com a alçada de Cadastro no caso autorizado. A foto SHALL ser opcional e apresentar iniciais ou ícone quando ausente. A leitura SHALL seguir a alçada do recurso. Essa foto SHALL permanecer fora de Família, busca, telas públicas e listas.

#### Scenario: Perfil interno autorizado
- **WHEN** a conta interna abre o próprio perfil ou a Administradora abre a foto de uma conta da equipe sob sua alçada
- **THEN** preferências da foto podem ser alteradas sem modificar conta, permissão ou vínculo

#### Scenario: Foto na identificação
- **WHEN** a Administradora autorizada abre Cadastro da ficha e escolhe adicionar, trocar ou remover
- **THEN** a operação só afeta a miniatura privada daquela identificação e a ausência é válida

#### Scenario: Revogação, outro alvo e troca de sessão
- **WHEN** a sessão está pendente, foi revogada ou não tem alçada para o alvo
- **THEN** não há imagem nem mutação do recurso, incluindo no acesso direto

### Requirement: Conteúdo e revisão da foto

A Edge SHALL conferir formato, conteúdo e teto da imagem. A persistência SHALL manter a miniatura cifrada e apenas a revisão vigente, com remoção e substituição atômicas. A resposta SHALL ser privada e sem cache, e a URL local do navegador SHALL ser descartada após a desmontagem.

#### Scenario: Falha, retry e concorrência
- **WHEN** uma imagem adulterada é enviada, uma escrita falha ou a revisão ficou desatualizada
- **THEN** a foto vigente permanece, a interface oferece recuperação e a repetição de uma operação confirmada não duplica nem ressuscita a imagem
