# Portal da família em R6 e R7

## Capturas

| Recorte | Comparação com o original | Regiões em escala nativa |
|---|---|---|
| R6, 390 × 844 | [Prancha móvel](comparativo-390.webp) | [Conteúdo e próximas ações](recorte-nativo-390.webp) |
| R7, 1440 × 900 | [Prancha desktop](comparativo-1440.webp) | [Conteúdo e próximas ações](recorte-nativo-1440.webp) |

As capturas são do build local do commit `2329eab4` (03/12/2026), com respostas controladas e dados fictícios. Elas substituem as anteriores, de `b79d3bbd`. A captura de R6 usa a moldura interna do original e ambas as referências são redimensionadas proporcionalmente para a largura do build. O retrato de teste de 112 × 112 pixels foi gerado com ImageGen a partir de um pedido de retrato fictício, com fundo bege, camiseta oliva e enquadramento central para recorte redondo. O arquivo é uma [fixture do teste](../../../../scripts/prova-celular/fixtures/retrato-familia-ficticio.webp). O Portal usa a arte botânica institucional e a identidade da casca. Com o acompanhamento ativo, a faixa de abas sai da página inicial, e Diário, Documentos, Plano, Orientações e Relatórios seguem na lateral, na barra móvel e em Mais. Os atalhos seguem a ordem das pranchas: Relatar no Diário, Documentos, Agenda e Falar com a equipe.

Pontos para o aceite visual do dono:
- **Mensagens da equipe a 390 px.** Na prancha R6, Mensagens aparece na primeira dobra. No build, a dobra acaba na prévia do último turno, em y=766 com a barra móvel em 773, e Mensagens começa em y=796. Para trazê-la à dobra seria preciso ganhar uns 150 px acima dela. Isso exigiria reduzir abaixo de 44 px os alvos dos atalhos e dos links ou baixar o corpo de texto para menos de 14 px, porque a prancha usa tipografia menor que o mínimo adotado. A densidade foi mantida e a decisão fica com o dono.
- **Faixa de abas na página inicial.** Com o acompanhamento ativo, ela fica oculta, como nas pranchas, e os destinos do caso seguem na lateral, na barra móvel, em Mais e nos atalhos. Nas demais seções e no modo anterior a faixa continua.
- A identidade mostra o nome de preferência no lugar do status “Em acompanhamento” da prancha, que não é publicado para a família.

Medidas da prova Chromium: em 390 × 844 a prévia do último turno termina em y=766 e a barra móvel começa em y=773. Em 1440 × 900 o cartão Mensagens da equipe termina em y=889. No build anterior, a prévia do turno ficava sob a barra em 390 e Mensagens terminava em y=921 em 1440.

No ambiente local, teste como Gabriel Silveira Fictício. Em 390 px, confira foto, três etiquetas, os quatro atalhos e a prévia do turno acima da barra móvel. Entre em Agenda por teclado e confirme o terceiro compromisso na lista. Volte, abra **Ver todas** em Mensagens da equipe e confira o recado e o trecho do retorno. **Ler o retorno no Diário** abre o histórico com foco nessa entrada. Depois abra Falar com a equipe e confira a seleção inicial de **Gostaria de um retorno da coordenação**. O envio continua explícito. Caso negativo: com o Portal desligado, um endereço salvo de Falar com a equipe abre o Diário comum, sem a seleção. Em 1440 px, o turno fica ao lado dos três compromissos e Mensagens da equipe aparece inteira na primeira dobra.

## Origem e publicação

A Edge Function `pacientes` lê a projeção familiar em `GET /api/familiar/pacientes/:paciente_id/acompanhamento`. A equipe autorizada mantém publicações por `PUT /api/pacientes/:paciente_id/publicacoes-familia`. Cada gravação é um comando com `id`, `tipo`, `comando_id`, `versao_esperada` (0 para criar), `dados` e `visivel` (falso por padrão). O ID da identidade é o ID do próprio caso. Agendamentos e recados têm IDs próprios. A retirada usa `{ "id": "UUID da publicação", "tipo": "retirar", "comando_id": "UUID", "versao_esperada": N }`. A resposta confirma `{ id, versao }`. O reenvio do mesmo comando devolve o recibo original e não reaplica o conteúdo, mesmo após edição ou retirada posterior. Uma versão vencida resulta em 409 `conflito_versao` com `versao_atual`, devolvida só a quem tem alçada sobre a publicação, e o mesmo `comando_id` com outro conteúdo em 409 `conflito_idempotencia`. Se a gravação pode ter chegado ao banco sem resposta, a Edge devolve 503 `resultado_incerto`, e o cliente reenvia o mesmo comando.

Administrador publica qualquer tipo e é o único que publica foto e etiquetas. Profissional com vínculo vigente mantém seus compromissos e recados. A alçada é reavaliada sob a trava do caso, a mesma da troca de responsável, da substituição e da revogação de acesso. Foto, condição, modalidade e conteúdo ficam cifrados na tabela de publicação. A idade deriva do nascimento cifrado no cadastro, quando autorizada nessa publicação. O feed familiar não consulta a agenda particular da equipe. Mensagens da equipe mostra o item mais recente entre recados e o último retorno ao relato do próprio familiar. O retorno elegível é uma evolução publicada ou retificada, com audiência equipe e família, e a prévia traz um trecho de até 240 caracteres. O último turno é lido pela Edge própria de #183. A trilha registra criar, editar e retirar com caso, publicação e versão, sem conteúdo.

A RPC autoriza e audita, e o Edge decifra a projeção que passou pelo filtro. Os leitores não acessam a tabela diretamente. A RPC exige atestado da Edge vinculado à operação e à sessão, inclusive na leitura. O campo de foto aceita somente um RIFF com um único bloco `VP8 ` de quadro-chave visível, sem VP8X, anexos ou metadados, até 512 px. O navegador libera a URL local ao sair da região. A decisão funcional e o modelo estão no [ADR](../../../../openspec/changes/redesign-experiencia-francescato/adr-portal-da-familia.md#complemento-aprovado-em-0212-para-r6-e-r7).

## Reprodução

Requer Node 22, Deno, Chromium e a guarda/trava locais. A prova conectada usa uma pilha limpa e a encerra ao sair. Em laboratório compartilhado, aguarde a vez antes de executá-la.

```sh
pnpm run build:web
FFCM_CAPTURAS_ACOMPANHAMENTO=/tmp/capturas-182 scripts/local/com-trava.sh testes \
  scripts/local/guarda-local.sh pnpm exec playwright test --config playwright.config.ts \
  scripts/prova-celular/acompanhamento-familia.pw.ts scripts/prova-celular/portal-familia.pw.ts
python3 scripts/prova-celular/portal-familia-pranchas.py --acompanhamento \
  /tmp/capturas-182 docs/auditoria-visual-2026-12/referencias \
  docs/auditoria-visual-2026-12/evidencias-portal-familia/acompanhamento-r6-r7
pnpm run verificar:banco scripts/testar-acompanhamento-familia-local.sh
scripts/prova-celular/acompanhamento-familia-conectado.sh <SHA_DO_183>
```

## Verificações locais

Rodada de 03/12/2026 sobre as revisões Spec e Padrões do #182, código em `2329eab4`. Comandos executados neste servidor:

- `pnpm run verificar:rapido`: lint, typecheck, migrations e ambiente verdes. `pnpm run typecheck:deno` também passou.
- `pnpm run verificar:banco scripts/testar-acompanhamento-familia-local.sh`: 1/1. A prova SQL roda sobre a cadeia de fixtures e também restaura o esquema de produção, aplicando `20261202221000`. Ela cobre service_role e `authenticated` sem acesso direto, família sem atestado e outro caso, profissional sem vínculo, vínculo e sessão revogados. Também cobre retry após retirada e após edição, conflitos de versão e de idempotência e a auditoria por publicação e versão. O retorno mais novo, retificado, vence os recados, e um registro posterior só para a equipe é ignorado.
- Concorrência com duas conexões reais via dblink, sem sleeps fixos. Com a troca de responsável segurando o caso, a edição da coordenação espera e termina em `sem_permissao`. Na ordem inversa, a troca espera a gravação. Controle negativo: sem o `FOR UPDATE` em `cadastro.paciente` a prova falha em `ESCRITA_NAO_ESPEROU_A_TROCA`.
- Vitest focal, 43 testes em 8 arquivos. Os novos cobrem o handler, com WebP com anexo EXIF, VP8X, bytes extras e quadro intermediário. Cobrem também o digest estável no reenvio, `resultado_incerto` e o trecho do retorno. Na interface, cobrem a espera própria, Falar com a equipe e o Diário em 503, o foco no retry e o endereço salvo com o Portal desligado ou ligado.
- Playwright em Chromium, 16 cenários: acompanhamento em 390 e 1440 px com medidas de dobra, retorno vencedor e foco na entrada do Diário, mais as regressões de `portal-familia.pw.ts` e `relatorios-turno-familia.pw.ts`.
- `scripts/prova-celular/acompanhamento-familia-conectado.sh d67f8d65ad33ba75496b2c06279c2536b7c08c79`: código 0, sob a trava nativa da pilha e com a pilha encerrada ao final. A fase isolada do #183 (`registro-turno-conectado.ts`) passou. A fase integrada aplicou `20261202180000`, `20261202204000`, `20261202220000` e `20261202221000` e rodou a Edge de pacientes e a de Auth em Deno. Por requisições reais, ela provou o vazio inicial, o WebP SVG e o WebP com anexo EXIF recusados, a publicação com opt-in e o recibo do mesmo comando. Provou também o 409 de versão vencida, a idade civil, o retorno do Diário cifrado com o AAD real e a auditoria por publicação e versão. Retirada, retry tardio sem republicar, escrita familiar, outro caso, RPC direta sem atestado, service_role sem privilégio e revogação de vínculo e sessão completaram as negativas. O Chromium carregou a mesma publicação e o mesmo turno a 1440 px pela conta gerenciada, com o trecho do retorno em Mensagens da equipe. A 390 px, pela conta dedicada, apareceu o recado, porque essa conta não é autora do relato.
- As duas primeiras rodadas falharam em 503 `PGRST002`: o PostgREST subiu antes do esquema `api` e ficou em backoff de até 32 s. A causa não foi a migration, porque o cache carregou em 96 ms logo depois. O roteiro passou a aguardar o cache de esquema antes de cada fase.

Rodada final de 03/12, sobre `8e1a7557`: identidade somente pelo Administrador, `versao_atual` no 409 apenas com alçada e retorno ilegível que deixa só a região vazia. Passaram `verificar:rapido`, 19 Vitest afetados e `verificar:banco` do acompanhamento 1/1, na cadeia e no esquema de produção. A prova conectada com #183 em `891cc772` (`scripts/prova-celular/acompanhamento-familia-conectado.sh 891cc772e0aa0f6be29881b97e271d8e806aba75`) terminou com código 0 nas duas fases, e o 409 real trouxe `versao_atual`. A interface não mudou desde `2329eab4`, então as pranchas continuam valendo.

Os testes com transporte simulado comprovam apenas a composição local. A integração está na prova SQL e na prova conectada. O aceite visual e o selo da coordenação continuam pendentes.
