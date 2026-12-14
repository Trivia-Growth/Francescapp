# Design

## Context

Na base `8511a4c2`, Dados renderiza somente `nome` e `nome_preferencia` pelo `consultarPacienteFamiliar` em `web/secao-dados-familiar.tsx`. A leitura autorizada em `20261119210000_auditoria_obrigatoria_consulta_paciente_familiar.sql` verifica ator, sessão familiar, vínculo e auditoria. O Portal é montado por `web/main.ts` e as rotas chegam à agregadora pelo proxy de mesma origem. O contrato em `packages/contracts/src/pre-anamnese.ts` exige identificação autodeclarada e estrutura por perguntas do formulário público. A migration `20261218100000_pre_anamnese_link.sql` vincula o original ao token de uso único, e `supabase/functions/api/pre-anamnese.ts` aplica alçada do CM, cifra, leitura e revisão. A adaptação do painel exige uma origem autenticada explícita.

## Goals / Non-Goals

- Demonstrar conferência, retomada, envio e leitura autorizada do original em um caso fictício já vinculado.
- Delimitar a conferência à passagem por Dados. A família vê valores da projeção vigente, e a confirmação guarda o estado do passo. Dados e correções oficiais seguem o fluxo atual.
- O desenho da guarda de rascunhos vale para a bancada fictícia. A decisão para dados reais segue pendente. Convite, anexos, canal público, Diário, pedidos, avisos, audiência e mudanças de cadastro ficam em suas próprias frentes.

## Decisions

1. **Interface.** Compor na área Dados, reaproveitando a projeção já autorizada. Passos Conferir dados → Escrever relato → comprovante. Reutilizar tokens e primitivas do Portal, numa coluna, com título focável, rótulo da área de texto e exemplo esmaecido. Guardar somente ao avançar da conferência ou acionar “Salvar rascunho”. Enviar salva as alterações pendentes antes de consolidar. O rascunho confirmado volta pelo servidor. A troca da assinatura de sessão ou de caso remonta a UI, aborta a consulta e descarta respostas tardias. Nenhum texto em query string, cache do cliente, Web Storage, telemetria ou service worker.
2. **Campos e acesso.** A projeção atual contém nome e nome de preferência, que pode estar ausente. Registrar somente que a família conferiu a tela, sem duplicar nomes no rascunho ou estabelecer validação cadastral. A proposta de bancada tem uma caixa livre de até 1.000 unidades UTF-16, alinhada ao teto de uma resposta do link. A validação considera texto em branco e conserva os caracteres, espaços e quebras aceitos no original. A família informa apenas passo e texto. Conta, vínculo, origem e instante vêm do servidor. A guarda da auditoria segue FR-039, e as demandas sobre os dados seguem FR-040.
3. **Transporte proposto.** Usar o prefixo existente `/api/familiar/pacientes/:paciente_id/` e um recurso novo `cadastro-relato`, com leitura do andamento e comandos explícitos de salvar e enviar da mesma origem. A rota fica fechada antes da integração e depende de `ffcm.portal_familia.ativo`. Reutilizar sessão e verificação de origem do Portal, validação estrita de entrada/saída, teto de corpo antes do parse, respostas privadas `no-store` e erros neutros. Na rota da Anamnese, manter o controle clínico existente (`ffcm.anamnese.ativa` e CM titular vinculado).
4. **Persistência proposta.** Rascunho mutável e original imutável em armazenamento privado distinto, ambos cifrados pelo cofre existente com contextos autenticados distintos. Associar o contexto da cifra de rascunho a caso, conta, ID e revisão e o de original a caso, ID, origem e versão. A ação autenticada usa identidade derivada da sessão também no banco, com grants mínimos e RLS forçada em tabelas privadas. Conferir conta/perfil/sessão e vínculo vigente sob as travas do projeto antes de qualquer resultado, inclusive idempotente. Operações da família trabalham somente na chave conta/caso. Conciliar ordem de travas com revogação e disputa entre abas. A camada privilegiada de cifra emite atestado vinculado à ação e à revisão cifrada, sem abrir leitura de texto ou bypass de alçada por RPC direta.
5. **Concorrência e comprovante.** Um rascunho em andamento por conta/caso, com ID estável e revisão otimista. O comando de envio usa o par ID da preparação e revisão salva. A transação confirma dono e revisão vigente, grava o original e o comprovante e encerra a edição daquela preparação. Um reenvio do mesmo par retorna o mesmo ID/data antes de avaliar conflito de versão, desde que a alçada continue vigente. Um par diferente na preparação encerrada é conflito. Derivar o comprovante da submissão gravada e manter apenas os metadados necessários para a retomada do estado enviado. O ciclo de abrir uma nova preparação permanece fora da bancada. A remoção da cópia de trabalho após envio é recomendação de minimização, sujeita à decisão do ciclo de vida. O original segue sua própria regra, ainda que haja revisão ou incorporação.
6. **Revisão.** Reusar a alçada e a superfície de comparação do CM. Projetar Portal como origem distinta, com autor vindo da conta e nunca da autodeclaração. O DTO Portal contém ID, data, texto original, autor autorizado e versão; o armazenamento do link conserva token, destinatário e contrato próprios. A 2A precisa provar leitura pelo CM, entregando à 3B a referência imutável (origem, ID, versão) para incorporação explícita. Não tentar adaptar o campo livre a perguntas F1 por inferência. A 3B deve confirmar com o LittleDev o destino da incorporação antes de fazer o mapeamento, preservando a garantia de proveniência do PATCH comum. Nenhuma tela de Visão recebe texto ou nome do autor para derivar um marco.
7. **Arquivos para coordenação.** O recorte local só toca a change, `packages/contracts/src/cadastro-relato-portal.ts`, `web/cadastro-relato-portal.tsx` e teste irmão. Na integração, reservar `web/main.ts`, `web/portal-familia.tsx`, `web/secao-dados-familiar.tsx`, `web/api.ts`, `netlify/functions/_shared/encaminhamento-api.ts`, `supabase/functions/api/dominios.ts`, `web/painel-pre-anamnese.tsx`, `packages/contracts/src/pre-anamnese.ts` e `supabase/functions/api/pre-anamnese.ts` para coordenação. Preferir módulo Edge próprio e migration única com versão atribuída pelo LittleDev após conferir #348, #349, #353, #335 e #356. A consulta ao cadastro continua no serviço existente. Reutilizar Supabase, projeção, sessão e cofre atuais sem dependência ou plano adicional.

## Risks / Trade-offs

- Uma resposta tardia pode transportar dados entre contas/casos no navegador. Vincular a instância e cada pedido à assinatura de sessão e ao caso, limpar no desligamento, e conferir ID no contrato e no render.
- Um pedido direto após revogação ou uma tentativa de forjar autoria expõe conteúdo privado se houver uma verificação apenas HTTP. Checar alçada no banco sob as mesmas travas da alteração de sessão/vínculo. A autorização do CM vale sob trava do caso e vínculo profissional.
- Um timeout depois do commit ou dois envios concorrentes podem aparentar duplicação. Usar a revisão salva como parte da identidade do comando e recuperar o comprovante confirmado de forma transacional.
- Impedir que o original cifrado, o rascunho ou seu texto claro entrem em logs, feed, cache e relatório de erro. A prova de integração precisa incluir leitura direta no banco e verificação da trilha, além de negativa de perfis.
- Decisões para adoção com dados reais: ciclo de vida de rascunhos interrompidos, inclusive após revogação ou novo vínculo, e limite/capacidade sob volume real. Nesta bancada a recomendação é limpar somente a base fictícia ao término. A eventual coleta de correções estruturadas exige escolher campos e destino em recorte próprio.

### Fronteiras e ameaças a verificar na bancada

```mermaid
flowchart LR
  Familia["Portal familiar"] -->|Sessão e texto| Servidor["Proxy e função autenticada"]
  Servidor -->|Sessão atestado e cifra| Banco["RPC e dados privados"]
  Servidor -->|Chave no servidor| Cofre["Cofre"]
  CM["Anamnese do CM"] -->|Sessão e caso| Servidor
  Servidor -->|Original autorizado| CM
```

As fronteiras já existem no Portal e na pré-anamnese. Os controles específicos de rascunho e envio são propostas desta change. A avaliação considera conta familiar ativa, outro familiar no mesmo caso, equipe sem alçada naquele caso e reabertura após perda de acesso. O ambiente desta prova é local e usa conteúdo fictício.

| Ameaça | Probabilidade e impacto | Controle a provar |
| --- | --- | --- |
| Leitura ou escrita cruzada de rascunho, inclusive com vínculo válido no mesmo caso | Média pela exposição de identificadores nas rotas. Impacto alto por conteúdo sensível. | Escopo por conta e caso no banco, teste de chamada direta e sessão anterior revogada. |
| Forjar autoria ou inserir conteúdo como fato clínico | Média porque o corpo é controlado pelo navegador. Impacto alto para integridade clínica. | Contrato fechado, autoria da sessão, atestado da ação, revisão explícita e fonte imutável. |
| Vazar texto por resposta tardia, cache ou trilha | Média pelo uso em dispositivos compartilhados. Impacto alto por sigilo clínico. | Remontagem por escopo, descarte de resposta tardia, `no-store`, cifra com contexto e auditoria sem texto. |
| Duplicar o original na perda de resposta ou competir com uma revisão mais nova | Média por retries e abas simultâneas. Impacto médio por duplicação ou perda de trabalho. | Travar rascunho e alçada durante envio, confirmar revisão e comparar comprovantes. |
