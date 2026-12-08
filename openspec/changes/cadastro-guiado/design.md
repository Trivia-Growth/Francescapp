## Context

O cadastro atual confirma o registro por reserva e retorna o identificador. A ficha monta seções sob demanda, centraliza a confirmação de saída e mantém navegação no fragmento. Anamnese, saúde, rede, contexto e documentos têm contratos e gravações próprios. O #300 exige conta ativa com vínculo vigente para a atribuição aparecer no Hoje.

## Goals / Non-Goals

- Reutilizar os formulários versionados, as verificações por caso e a integração privada de documentos.
- Derivar o progresso em memória a partir dos registros confirmados. Sem tabela de estado do guia, novo catálogo de perguntas ou cópia de dados clínicos.
- A assinatura, validação jurídica dos termos, mudança do roteiro da Anamnese e integração da pré-anamnese ficam em frentes próprias.

## Decisions

- A criação continua pelo protocolo de cadastro. A confirmação explícita de acesso no passo 1 autoriza somente o novo vínculo da conta ativa da função Case Manager. A borda sela o motivo e a tarefa cifrados no mesmo comando da admissão. O banco trava e confere os interruptores de concessão e de escrita de tarefas, revalida o destinatário e registra o vínculo antes da tarefa e da atribuição na transação do cadastro. A recusa antes da gravação por interruptor desligado tem código próprio. A indisponibilidade genérica da RPC exige reconciliação do resultado. Os dois eventos de repasse gravam o caso para consulta na auditoria e a atribuição guarda o identificador da tarefa. A reserva confirmada devolve o mesmo caso sem criar outra atribuição. O banco reserva o UUID do caso como identificador da tarefa de repasse naquele caso. A relação identifica o atalho no Seu dia e a origem da evidência de identificação na Visão. A migration interrompe a aplicação se encontrar um uso anterior dessa combinação. O #300 inclui os repasses mais recentes antes do limite de 500 atribuições. A interface lê páginas de casos e aplica as permissões de leitura do #300 mesmo quando a escrita está desligada.
- A ficha reutiliza suas seções do caso sob navegação guiada. A Visão abre o primeiro obrigatório pendente. Saúde aparece como facultativa até haver registro e não bloqueia o encerramento. Pular avança sem modificar o registro. Uma leitura indisponível permanece distinta de ausência de dado.
- Representar a indicação de responsabilidade da própria pessoa com os dois vínculos já existentes, Paciente e Responsável legal, na mesma pessoa da rede. A rede não concede acesso.
- Usar a categoria institucional Termo na audiência da equipe, pela infraestrutura existente. Progresso considera a listagem confirmada, mesmo depois de recarregar. O guia não registra validade, aprovação ou compartilhamento do termo.
- Anamnese reutiliza a gravação de respostas por fonte e data. O guia lê o catálogo corrente e oferece os mínimos de encaminhamento e síntese quando o catálogo anterior não os traz. Em casos legados sem registro de repasse, o indicador mede só os passos clínicos, com a identificação sem confirmação.

## Risks / Trade-offs

- Caso, anamnese e anexos contêm dados sensíveis. Endereços incluem apenas UUID opaco e id de passo. Sem persistência local de dados ou de progresso. Conferir vínculo e coordenação antes de iniciar leituras do guia, repetir autorização em cada operação clínica, e validar casos cruzados, revogação e perfis negativos.
- O repasse envolve a fronteira navegador → servidor autenticado → banco. O cliente não pode escolher outro destinatário, forjar a tarefa ou ampliar o acesso com o endereço do guia. Provar o replay e as restrições do #300 em SQL e no fluxo conectado antes de ativar.
- Documento indisponível ou falha de leitura não significa dado ausente. Mostrar tentativa de recuperação e deixar a pessoa avançar voluntariamente. Preservar a rota de documentos e negar à Família o termo interno.
