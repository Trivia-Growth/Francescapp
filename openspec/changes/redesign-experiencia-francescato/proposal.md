# Proposta de redesign do FFCMApp

## Why

Em 1º de dezembro de 2026 o solicitante apontou três problemas na versão publicada. Configuração ocupa uma faixa estreita ao lado de uma grande área vazia. A ficha repete o contexto da pessoa antes de mostrar o cuidado. Equipe abre com navegação, divisórias e botões que competem com a própria lista. A auditoria na `main` em `bea442a` reproduziu a área Equipe fora da faixa visível nas cinco larguras e mediu o primeiro objetivo a 759 px do topo em um celular de 390 × 844 px. A aparência e a demora para alcançar o primeiro dado acionável precisam ser tratadas no mesmo percurso.

O solicitante escolheu uma direção editorial para reproduzir a composição das referências R1–R13, com as cores e imagens dos originais. Central, Carteira, Ficha, Portal da Família e Meu turno têm composições obrigatórias e inventário de informações por fonte. O trabalho desta branch entrega o desenho, os requisitos, a sequência de implementação e um gabarito com os PNGs e um estudo funcional das jornadas. A primeira fatia conecta a Home aprovada e a Carteira de R4 aos dados autorizados. A confirmação do solicitante fixa a fotografia da poltrona, a marca oficial e a adaptação dos campos ao sistema real. [Blocos de informação e fontes existentes](inventario-de-informacoes.md)

## What Changes

- Adotar superfícies marfim, navegação oliva escura com seleção dourada em R8, tipografia editorial e metal fosco em acentos. Reservar fotografia institucional e tratamentos expressivos ao acolhimento. A área de trabalho privilegia leitura, comparação e ação.
- Redesenhar a navegação global e local conforme papel e capacidade, a faixa de identidade da ficha, o editor de configuração e a lista de equipe. Interiorizar os percursos de plantão, coordenação e família já descritos no [mapa de jornadas](../../../docs/auditoria-visual-2026-12/DIRETRIZES-DE-EXPERIENCIA.md).
- Usar a abertura progressiva da interface para entregar a primeira ação permitida assim que seus dados estiverem disponíveis. Conservar histórico, foco, rascunhos, revalidação de acesso e confirmação de escrita.
- Atualizar as instruções de criação de frontend. Vincular exemplos visuais e provas por tarefa à direção vigente. A adoção de dependência, contrato ou capacidade nova exige motivação e revisão do respectivo recorte.

## Capabilities

### Modified Capabilities

- `interface-e-navegacao` — acrescentar jornadas, aceite visual, pré-carregamento autorizado e indicadores da carteira à capacidade vigente em `openspec/specs/interface-e-navegacao/`. A leitura agregada proposta calcula dados existentes segundo o acesso do solicitante. O [inventário](inventario-de-informacoes.md) define as medidas. O [contrato de consumo](consumo-e-desempenho.md) define as leituras críticas e auxiliares.

## Impact

Esta entrega afeta documentação de produto e design, auditoria, protótipo de estudo e OpenSpec. Nas fatias futuras serão afetados os tokens e componentes locais, a casca, o coordenador da rota e as telas de caso e administração. Supabase, contratos e integrações continuam como fontes de autorização e dados confirmados. A busca global, comunicação nova, métricas de saúde e funcionalidades jurídicas vistas nas referências ficam fora da entrega. A arte final de marca segue com o marketing da Edilaine.

[Direção e leitura das referências](design.md) · [Requisitos e cenários](specs/interface-e-navegacao/spec.md) · [Tarefas](tasks.md) · [Gabarito original](../../../docs/auditoria-visual-2026-12/gabarito-visual.html) · [Estudo funcional](../../../docs/auditoria-visual-2026-12/prancha-redesign.html)

## Agenda da operação · jornadas 2

Destino de leitura para a equipe, com escala e turnos operacionais no período, filtros por caso e profissional e navegação à Ficha. Mantém a audiência por vínculo vigente para profissionais, inclusive Case Managers e profissionais com habilitação financeira. A família conserva sua agenda publicada. A realização de compromissos segue na fatia 6 das jornadas. O dono confirmou a origem interna, com Google como espelho opcional.

## Lateral por perfil · jornadas 1

Cada item da lateral passa a levar a uma tela própria. Os atalhos “Escolher caso para…” saem da lateral, da gaveta e de Seu dia, a busca do topo encontra pessoas, a seção negada por endereço é anunciada e o Financeiro escolhe profissional e caso pelo nome. A lateral recebe o perfil `financeiro` sem destinos clínicos (D1) e a Ficha agrupa a Gestão do caso (D3). Sem contrato novo e sem migration.
