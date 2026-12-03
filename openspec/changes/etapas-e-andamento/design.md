# Design

## Context

O fluxo de leitura da Carteira segue o #162. A classificação operacional usa `cadastro.sinal_operacional_caso` e o estado do objetivo já é cifrado no plano. O servidor calcula o agregado pela leitura autorizada do plano e devolve apenas os totais.

## Goals / Non-Goals

Entregar metadados de etapa e contagem de objetivos com carregamento independente, uma consulta em lote para a página e um agregado para a Home. As telas, o deploy e a migração remota são responsabilidade da coordenação.

## Decisions

1. A fonte da etapa é um registro versionado, imutável pelo papel da API, com índice por caso e versão. Vínculo vigente, sessão autenticada e, para escrita profissional, responsabilidade vigente são verificados no banco. O lock do paciente serializa a escrita com a troca da case manager. A RPC limita cada espera de lock a cinco segundos e restaura o parâmetro do chamador na saída.
2. O motivo usa a cifra e o AAD do repositório. A escrita exige atestado, origem first-party, versão esperada e chave de idempotência. O HMAC da intenção não depende da cifra aleatória.
3. `ffcm.etapas_caso.ativo` nasce falso na configuração de servidor e a migration preserva uma configuração preexistente. O RPC verifica a flag e as rotas retornam 404 quando fechadas. A barra usa o plano autorizado em carregamento separado. O histórico pagina por versão.
4. O contrato HTTP está em `packages/contracts/src/etapas-caso.ts`. A leitura em lote só inclui IDs autorizados. A resposta do Portal projeta somente a etapa. Lote e distribuição registram, na transação do evento permitido, a contagem e o SHA-256 dos IDs efetivamente observados. Para reproduzir o hash, ordene os UUIDs, junte seus valores textuais canônicos com vírgula e use UTF-8. Um recorte vazio usa a cadeia vazia.

## Risks / Trade-offs

- O estado cifrado dos objetivos exige abrir as páginas autorizadas do plano. O endpoint usa a mesma fonte em um orçamento único de requisição. Falha parcial de leitura não vira percentual.
- O novo papel sem login só recebe metadados do caso, acesso à configuração da flag, projeções e auditoria. O texto da transição nunca entra no evento de auditoria.
- Privacidade de metadados e atomicidade de escrita são alvos da revisão independente. Ver [modelo de ameaças](Francescapp-threat-model.md).

## Migration Plan

Aplicar inicialmente em banco descartável. Após revisão e autorização remota, publicar a migration com a flag fechada. Desligar a flag para reverter disponibilidade preservando as transições.
