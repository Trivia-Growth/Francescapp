# Proposal

## Why

Decisão do dono de 14/12/2026: o Case Manager ganha um botão "Incorporar" no painel da Anamnese, que leva o relato enviado pela família no Portal (2A) para um campo "Relato da família durante o caso". Hoje a 2A só deixa o CM ler um relato colando o identificador.

## What Changes

- No painel da Anamnese, "Relatos enviados pela família" lista os relatos do caso (sem conteúdo), um passo de cada vez: lista → ler → confirmar → pronto. Relato já incorporado aparece marcado.
- "Incorporar" copia o texto íntegro para a Anamnese, na seção **Relato da família durante o caso**, como entrada nova e datada (anexa; nunca sobrescreve), com fonte "Portal da família", data do envio e referência imutável ao original (`origem_portal`). O CM edita depois pelo fluxo normal (D2B-1); editar a entrada tira a marca de origem da versão atual, e o histórico guarda a versão incorporada.
- Quem pode: CM titular com vínculo vigente e Administradora ativa, com ou sem vínculo (D2B-3, item 113). Vale mesmo se a autora perdeu o vínculo (D2B-2). A fonte não traz o nome da pessoa da família (D2B-4).
- Idempotente: incorporar o mesmo relato de novo não grava outra versão. O original nunca é alterado nem apagado.
- O painel antigo da 2A (leitura por identificador colado) sai; a rota de leitura da 2A continua servindo.
- A família vê no comprovante a data do recebimento (já vinha no recibo da 2A). O identificador curto não aparece: com a lista, o CM não precisa dele (sugestão registrada, fora do recorte).

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `caso-e-anamnese`: desdobra FR-003 (Inicial) para a incorporação explícita do relato do Portal, preservando o original (FR-036 a FR-040).

## Impact

Migration `20261219990000_relato_portal_incorporacao.sql` (tabela de incorporação, gatilhos de imutabilidade do original e da marca, papel dono, RPC `api.relato_portal_cm`). Edge: domínio `relato-portal-cm` sob o curinga assinado `/api/anamnese/*` (sem rewrite nem variável nova), atrás da entrada da 2A (`FFCM_CADASTRO_RELATO_PORTAL_ATIVADO`, desligada). Contrato da Anamnese ganha `origem_portal`. Web: painel novo acima da Anamnese.
