# Meu turno · 2.4

O [draft #183](https://github.com/Trivia-Growth/Francescapp/pull/183) compõe Meu turno sobre a Ficha aprovada. A árvore de `5c13ec41` é idêntica à de `a8cf62db`, o ponto de partida selado do #181. A revisão independente, a prova conectada e o aceite de Lucas seguem no roteiro da coordenação.

## R11 e R13

As pranchas usam os [originais R11 e R13](../gabarito-visual.html) entregues para o redesign. A referência desktop reúne título, pessoa, data, início, fim, duração e um formulário de registro. O recorte móvel conserva caso e data, agrupa o período em duas colunas e dá largura inteira à ação final. No produto, o caso já está confirmado no cabeçalho da Ficha. O resumo põe data, horas e situação junto à ação disponível. A Passagem abre o editor textual por assunto e mantém a publicação junto à indicação de sua audiência.

| Largura | Comparação e capturas |
| --- | --- |
| 1440 px | [R11 e build lado a lado](comparativo-1440.webp) · [Turno aberto](turno-aberto-1440.webp) · [Editor de passagem](turno-passagem-1440.webp) |
| 390 px | [R13 e build lado a lado](comparativo-390.webp) · [Turno aberto](turno-aberto-390.webp) · [Editor de passagem](turno-passagem-390.webp) |
| 320 e 820 px | [320 px](turno-encerrado-320.webp) · [820 px](turno-encerrado-820.webp) |

Os [recortes nativos](recortes-nativos.webp) mantêm os pixels originais das áreas R11 desktop (565 × 394) e R13 móvel (179 × 248). As comparações ampliam cada recorte proporcionalmente até a largura do respectivo viewport. O build Vite foi aberto em Chromium 159.0.8154.6, proporção de pixel 1, com a mesma fixture fictícia de turno encerrado, 09:00–11:30 em 01/12/2026 no fuso America/Sao_Paulo. A duração real de 2 h 30 min difere das 3 h parametrizadas na fixture. Os retratos com o editor mostram a composição após a ação explícita.

| Viewport | Documento · scroll/client | Região Meu turno · scroll/client | Altura do grupo de horários |
| --- | ---: | ---: | ---: |
| 320 × 844 | 320/320 px | 288/288 px | 204 px |
| 390 × 844 | 390/390 px | 358/358 px | 204 px |
| 820 × 844 | 820/820 px | 788/788 px | 69 px |
| 1440 × 900 | 1440/1440 px | 1141/1141 px | 69 px |

A 390 px, Registrar atividade e Passagem e encerramento ficam acima da barra fixa no turno aberto. Enter leva o foco à região escolhida. No último turno encerrado, a caixa de confirmação aparece na dobra a 320 e 390 px. O botão de abertura vem logo abaixo e pode ser alcançado com Tab após a confirmação. A Ficha conserva sua faixa, índice, hash e guarda de saída.

| Recorte do inventário | Aplicação |
| --- | --- |
| A · turno próprio, execução e passagem | Profissional com vínculo vigente pode abrir ou retomar o turno, entrar na execução, consultar a síntese e registrar ciência explícita. O encerramento exige a síntese publicada. A Administração segue pela Execução e relatórios. |
| B · data, início, fim, duração e classificação de atividade | O relógio do servidor fornece os instantes. A interface formata data e hora no fuso do dispositivo. A duração usa a diferença entre os instantes oficiais, truncada ao minuto. Em aberto, o fim segue em aberto e a duração prevista aparece sob seu próprio rótulo. Os tipos e formulários de execução e passagem vêm das capacidades existentes. |
| C · lançamento retrospectivo, totalizadores e compartilhamento amplo | Permanecem no inventário. A audiência vigente continua por artefato, vínculo e fundamento familiar. |

## Consumo e desempenho

| Ação | Fonte específica de Meu turno |
| --- | --- |
| Entrada com turno aberto | 1 GET de barreira e 1 de turno atual. |
| Entrada com ausência confirmada de turno aberto | Os mesmos 2 GETs e 1 do último para distinguir turno encerrado de caso sem histórico próprio. |
| Abrir Execução | Reconciliação da execução pela operação POST vigente, seguida de 1 GET de catálogo. |
| Abrir Passagem | 1 GET da projeção de passagem. Ciência e publicação têm comandos próprios. |
| Retornar à aba | Após sessão e vínculo, o turno revalida barreira e estado. Execução e Passagem revalidam suas projeções quando já abertas para o mesmo turno. |

A entrada dispensa leituras de catálogo, passagem, anexos, histórico e consentimento até a decisão de usar esses fluxos. A coleta opcional consulta consentimento vigente se a operação de turno a alcançar. A prova HTTP separa a reconciliação do envio, consulta o turno do recibo antes de reconhecê-lo e verifica que Atualizar não repete abertura ou encerramento.

O estado de leitura e o rascunho ficam na instância em memória da seção. A casca confere usuário, sessão, caso e assinatura da audiência antes de reutilizá-la. Em um retorno, as projeções já abertas se confirmam antes de reaparecer. Uma resposta recusada ou de uma instância encerrada fica fora do próximo contexto.

### D8

| Build | JS inicial | Quatro módulos de turno |
| --- | ---: | ---: |
| Main `5c13ec41` | 224,78 KiB | 29,63 KiB |
| Meu turno | 224,83 KiB | 31,42 KiB |

Medida com gzip -9, sem metadados do arquivo. O inicial soma o script e os preloads JS de `index.html`. A coluna de turno soma os módulos de integração, execução e os dois serviços HTTP, sem computar dependências compartilhadas. O saldo inicial sobre a referência de 179,1 KiB é +45,73 KiB. Esta fatia acrescenta +0,05 KiB ao inicial e +1,79 KiB aos quatro módulos. Usa as dependências do build de base. [Critério D8](../../../openspec/changes/archive/2026-12-01-migrar-interface-para-react/design.md#d8--peso-do-pacote)

## Reproduzir

Use Node 22 e um diretório `TMPDIR` em disco. Entre pela Carteira fictícia ou pelo hash da Ficha com seção `meu-turno`, abra os atalhos de escrita somente após a confirmação de acesso e mantenha os dados fictícios.

```sh
scripts/local/guarda-local.sh scripts/local/com-trava.sh build \
  pnpm exec vite build web --config web/vite.config.ts --outDir "$TMPDIR/build-turno"

DIST_MEU_TURNO="$TMPDIR/build-turno" CAPTURAS_MEU_TURNO="$TMPDIR/capturas-turno" \
  scripts/local/guarda-local.sh scripts/local/com-trava.sh testes \
  pnpm exec playwright test --config playwright.config.ts scripts/prova-celular/meu-turno.pw.ts
```

O Chromium usa as fixtures HTTP da prova. Os resultados documentam composição, foco, negação, consumo e sequência local. A validação do banco e da integração real pertence ao roteiro conectado.

Passaram 52 testes em sete arquivos no Vitest e 17 no Chromium nos arquivos `meu-turno.pw.ts`, `agenda-tarefas-turno-sistema.pw.ts`, `preenchimento-controles.pw.ts` e `relatorios-turno-familia.pw.ts`. A prova axe da tela de horários passou sem tolerâncias.
