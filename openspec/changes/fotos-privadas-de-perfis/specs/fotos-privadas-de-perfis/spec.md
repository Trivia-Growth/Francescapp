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
- **THEN** o servidor não entrega imagem nem aceita mutação em novos pedidos sem alçada vigente e o editor remove o retrato e a prévia ao iniciar revalidação, detectar recusa ou trocar de identidade

#### Scenario: Aba ativa com o editor aberto
- **WHEN** transcorrem 60 segundos desde a última confirmação no editor aberto em uma aba visível
- **THEN** o editor oculta a foto e a prévia ao iniciar a rechecagem, usa a leitura autorizada existente e só volta a exibir a imagem após confirmação. Recusa ou erro inconclusivo descarta a imagem, a prévia e a URL local. Uma rechecagem saudável mantém a edição ou o retry compatível com a revisão confirmada

#### Scenario: Consulta de Equipe indisponível
- **WHEN** o interruptor operativo da listagem de Equipe está desligado
- **THEN** a foto administrativa segue a indisponibilidade de Equipe e a foto própria continua sujeita à sua sessão e autorização vigentes

### Requirement: Conteúdo e revisão da foto

A Edge SHALL conferir contêiner, tamanho, formato e dimensões dos pixels decodificados antes da cifra ou escrita. A persistência SHALL manter a miniatura cifrada e apenas a revisão vigente, com remoção e substituição atômicas. A resposta SHALL ser privada e sem cache, e a URL local do navegador SHALL ser descartada após a desmontagem ou quando o editor oculta a imagem para rechecagem.

#### Scenario: Falha, retry e concorrência
- **WHEN** uma imagem adulterada é enviada, uma escrita falha ou a revisão ficou desatualizada
- **THEN** a foto vigente permanece, a interface oferece recuperação e a repetição de uma operação confirmada não duplica nem ressuscita a imagem
