# Portal da família em R6 e R7

## Capturas

| Recorte | Comparação com o original | Regiões em escala nativa |
|---|---|---|
| R6, 390 × 844 | [Prancha móvel](comparativo-390.webp) | [Conteúdo e próximas ações](recorte-nativo-390.webp) |
| R7, 1440 × 900 | [Prancha desktop](comparativo-1440.webp) | [Conteúdo e próximas ações](recorte-nativo-1440.webp) |

O Chromium usa o build local e respostas controladas com dados fictícios. A captura de R6 usa a moldura interna do original e ambas as referências são redimensionadas proporcionalmente para a largura do build. O retrato de teste de 112 × 112 pixels foi gerado com ImageGen a partir de um pedido de retrato fictício, com fundo bege, camiseta oliva e enquadramento central para recorte redondo. O arquivo é uma [fixture do teste](../../../../scripts/prova-celular/fixtures/retrato-familia-ficticio.webp). O Portal usa a arte botânica institucional, a identidade da casca e o índice de seções existente. O bloco do turno fica abaixo da Agenda no celular e recebe destaque oliva no desktop.

No ambiente local, teste como Gabriel Silveira Fictício. Em 390 px, confira foto, três etiquetas e os dois atalhos acima da barra móvel. Entre em Agenda por teclado e confirme o terceiro compromisso na lista. Entre em Mensagens, confira o recado e siga para o Diário. Depois abra Falar com a equipe e confira a seleção inicial de **Gostaria de um retorno da coordenação**. O envio continua explícito. Em 1440 px, a composição mostra três compromissos ao lado do turno e deixa as atualizações abaixo, ao lado da última mensagem.

## Origem e publicação

A Edge Function `pacientes` lê a projeção familiar em `GET /api/familiar/pacientes/:paciente_id/acompanhamento`. A equipe autorizada mantém publicações por `PUT /api/pacientes/:paciente_id/publicacoes-familia`. A gravação recebe `id`, `tipo`, `dados` e `visivel` (falso por padrão). O ID da identidade é o ID do próprio caso. Agendamentos e recados têm IDs próprios. A retirada usa `{ "id": "UUID da publicação", "tipo": "retirar" }`. O replay do mesmo estado pelo mesmo autor preserva o instante da publicação.

Administrador publica qualquer tipo. Coordenação efetiva com vínculo vigente mantém a identidade, e profissional com vínculo vigente mantém seus compromissos e recados. Foto, condição, modalidade e conteúdo ficam cifrados na tabela de publicação. A idade deriva do nascimento cifrado no cadastro, quando autorizada nessa publicação. O feed familiar não consulta a agenda particular da equipe. A prévia do Diário identifica a data de retorno ao próprio familiar, e o histórico do canal continua no Diário. A última mensagem mostra texto quando a publicação mais recente é um recado. O último turno é lido pela Edge própria de #183.

A RPC autoriza e audita, e o Edge decifra a projeção que passou pelo filtro. Os leitores não acessam a tabela diretamente. A RPC exige atestado da Edge vinculado à operação e à sessão, inclusive na leitura. O campo de foto aceita uma miniatura WebP VP8 validada e o navegador libera a URL local ao sair da região. A decisão funcional e o modelo estão no [ADR](../../../../openspec/changes/redesign-experiencia-francescato/adr-portal-da-familia.md#complemento-aprovado-em-0212-para-r6-e-r7).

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

- O OpenSpec estrito, a geração do encaminhamento, o build e o typecheck de Deno passaram. A suíte de banco passou sobre a cadeia de fixtures. O ensaio restaurou o esquema de referência, aplicou `20261202221000` e executou as provas de restauração.
- Vitest passou em seis arquivos de rotas, composição, abertura e revalidação familiar, com 68 testes. Chromium passou nos 14 cenários de acompanhamento e regressão. A prova focal adicional confirmou foco durante o retry por teclado após 503, enquanto o turno continuou disponível.
- A fase limpa de `registro-turno-conectado.ts` passou com #183 em `96279bb16f65bbf3959d98d64938f7f9bd16da0a`. A prova cobriu sessões dedicada e gerenciada, escrita, opt-in, registros legados, outro profissional, RPC atestada e revogações. A pilha foi encerrada após o ensaio. A prova em uma composição temporária preserva as branches e usa o mesmo Supavisor local de #183.
- A fase integrada terminou com código 0 com o mesmo SHA de #183. O comando de retomada foi `FFCM_REPETIR_PROVA_TURNO=0 scripts/prova-celular/acompanhamento-familia-conectado.sh 96279bb16f65bbf3959d98d64938f7f9bd16da0a` porque a fase isolada já havia passado. A fixture foi recriada e recebeu `20261202180000`, `20261202204000`, `20261202220000` e `20261202221000`. A Edge de pacientes e a Edge de Auth rodaram separadamente em Deno e o proxy local assinou os rewrites. O Chromium carregou a mesma publicação e o mesmo turno a 390 e 1440 px com sessões dedicadas e gerenciadas. As requisições reais provaram os casos vazios, gravação com opt-in, idade civil, retrato WebP, recusa de imagem inválida, foto e recados separados por audiência, retirada, tentativa de escrita por familiar, outro caso, requisição direta sem atestado, e recusas de vínculo e sessão revogados. Os serviços e a pilha descartável foram encerrados.
- A manutenção está disponível pelo contrato Edge. A interface desta entrega é o portal familiar. A prévia de uma resposta no Diário mostra tipo e data, e o texto permanece no histórico autorizado. A revisão independente, o selo de ativação e o aceite visual seguem com a coordenação.
