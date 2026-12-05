# Agenda da operação · evidências da fatia 2

A Agenda estreia como destino da equipe. A comparação usa a Agenda da Home aprovada em [R8](../referencias/R8.png), o padrão de lista móvel de [R9](../referencias/R9.png) e os filtros de [R4](../referencias/R4.png). No desktop, a semana usa sete colunas, com horários, pessoa, profissional e situação. A Semana mostra os dias realmente cruzados por cada plantão. A partir de 24 horas em aberto, o cartão informa o tempo decorrido e pede verificação. No celular, os dias com turnos ficam em lista. A barra móvel ganhou a Agenda e mantém o destino de pessoas legível.

- [Referência R8 × build, 1440 px](referencia-1440.webp)
- [Referência R9 × build, 390 px](referencia-390.webp)

O antes vem da auditoria de jornadas em `c90a3448`. O depois usa Chromium com o build `e8b9b485` e a semana de 30/11 a 06/12/2026 na pilha local. A imagem da Família registra a abertura direta de `#agenda`, que termina em Meu acompanhamento. A coluna antes mostra a entrada normal no portal.

| Perfil | 390 × 844 | 1440 × 900 | Resultado |
|---|---|---|---|
| Administradora | [Antes × depois](administradora-390.webp) | [Antes × depois](administradora-1440.webp) | P31 e P32. |
| Case Manager | [Antes × depois](case-manager-390.webp) | [Antes × depois](case-manager-1440.webp) | P31, pelo vínculo de caso. |
| Financeiro | [Antes × depois](financeiro-390.webp) | [Antes × depois](financeiro-1440.webp) | P31, pelo vínculo de caso da conta profissional habilitada. |
| Profissional | [Antes × depois](profissional-390.webp) | [Antes × depois](profissional-1440.webp) | P31, inclusive turnos de outro profissional do mesmo caso. |
| Família | [Antes × depois](familia-390.webp) | [Antes × depois](familia-1440.webp) | Recusa da Agenda de operação e acesso à própria pessoa em Meu acompanhamento. |

## Reprodução local

Execute `scripts/prova-celular/agenda-operacao-conectada.sh <pasta-de-capturas>` na VM. O roteiro usa a trava, sobe a pilha descartável, aplica as migrations locais do branch, serve o build pelo proxy assinado e para a pilha ao fim. O navegador usa contas e turnos fictícios.

A prova conectada passou nas dez combinações. Ela conferiu o foco do título, fontes locais, largura do documento, filtros, Dia/Semana/Lista, plantão aberto na véspera, passagem por todos os dias cruzados, alerta de turno aberto há mais de 24 horas, semana futura vazia, falha de leitura com nova tentativa, recusa direta de P32 e o desaparecimento de P31 após revogação na mesma sessão. A remoção da sessão do Auth e o encerramento da sessão no aplicativo foram provados separadamente com resposta 401. Para um colega do mesmo caso, a projeção conferida contém identificação operacional, horário e tipo.

A prova SQL `scripts/testar-agenda-operacao-local.sh` cobre a versão vigente da escala, grant direto, ausência de atestado, a fronteira de período, Administração, Case Manager, habilitação financeira, Profissional, Família e revogação. O build mediu 2,45 kB de JS e 1,11 kB de CSS da Agenda após gzip, em fragmentos carregados sob demanda.

O release posterior exige `NETLIFY_ASSINATURA_ROTA_6B1382B2425EC6F8D4314039` no contexto production da Netlify. A provisão pertence ao release autorizado.
