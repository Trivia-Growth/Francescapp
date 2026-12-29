# Tasks

## 1. Desenho e recorte próprio

- [x] 1.1 Confrontar a 2A com a base fixada, as decisões #41 e a matriz #59. Registrar campos, fronteiras e arquivos da integração e enviar o desenho ao LittleDev (FR-001, FR-003, FR-036 a FR-040).
- [x] 1.2 Entregar o contrato e o componente próprios com fixture [TESTE]. Provar passo a passo, retomada na nova sessão, descarte de resposta tardia, perda de acesso e reenvio do mesmo comando após perda de resposta (cenários de conferência, envio e acesso).

## 2. Backend próprio, integração única e prova em bancada

- [x] 2.0 Preparar contrato, módulo e migration inativos, com fixture focal e prova SQL escrita para a próxima janela. Evidência local cobre a versão concorrente, a repetição dos comandos, o escopo de cifra proposto e a forma da referência clínica.

- [x] 2.0.1 Corrigir A1–A8 no recorte próprio do parecer de `ddde1c0f`. Registrar provas focais de recuperação e preparar provas de catálogo, autorização e concorrência para a janela. A9 segue na integração comum.
- [x] 2.0.2 Preparar R1–R3 e R5 da reconferência de `033e838e` e adicionar o ACL de saída à prova de catálogo, preservando a migration de produto. Registrar checagem leve e comando para a janela serial.
- [x] 2.0.3 Integrar os dois domínios AAD à cifra comum e ao módulo próprio. Provar compatibilidade dos vetores existentes e isolamento e UTF-16 com AES-GCM local. Encaminhar à revisão independente antes da integração de rotas.
- [x] 2.0.4 Fixar os vetores do rascunho e do original e normalizar UUIDs somente nesses dois AAD, conforme N1/N2 da revisão de `e578e4b3`.
- [x] 2.0.5 Compor localmente os adaptadores do Portal e a leitura por referência na Anamnese, com a flag desligada por padrão. Conferir rewrite, contratos e desmontagem por escopo em focais, e registrar os gates conectados.
- [x] 2.0.6 Cobrir I1/I2 do parecer de `f9962069` com focais de HTTP e interface, preparar o runner defensivo HTTP/Edge e definir as asserções I3/I5 na janela separada de Chromium.
- [x] 2.0.7 Diagnosticar o 401 da janela de `9540c359`, ajustar a fixture HTTP ao GoTrue e separar nas provas a credencial recusada, a guarda do verificador local e o 403 da RPC após autenticação positiva.
- [ ] 2.1 Após definição da janela e atribuição da migration pelo LittleDev, conectar a projeção de Dados, o rascunho cifrado e o envio ao Portal. Provar na rota real a retomada após novo login e a idempotência concorrente e após resposta perdida, inclusive com duas abas e uma versão desatualizada.
- [ ] 2.2 Conectar a leitura do original no painel da Anamnese em conjunto com a 3B. Provar original, autor, origem e data pelo CM, preservação do original cifrado e negativa para outro profissional, ex-CM e Anamnese indisponível. Preservar contratos e alçadas do link público e do Diário.
- [ ] 2.3 Rodar em janela a prova de banco e a jornada conectada. Testar outro caso, outra conta vinculada ao mesmo caso com rascunho independente, revogação entre etapas, revogação antes da repetição idempotente, acesso direto e ausência de dados claros em tabela, trilha e respostas indevidas. Conferir teclado, foco, estados e celular. A prova usa exclusivamente contas e textos [TESTE].
- [ ] 2.4 Registrar resultados e limitações no estado e obter revisão independente de padrões e especificação sobre o diff conectado antes da ativação. Ampliar a cobertura só pelos impactos encontrados. Manter o ciclo de vida em produção como decisão pendente.

## 3. Completar para produção (decisões do dono de 14/12/2026)

- [x] 3.1 Retenção do rascunho (C1/F3): último uso, expurgo mínimo com papel próprio, job do pg_cron ativo e chave `ffcm.cadastro_relato_portal.retencao_ativa` desligada; a mesma chave trava consultar/salvar/enviar da família. Auditoria só por ID. Provas SQL escritas (`CADASTRO_RELATO_PORTAL_RETENCAO_OK`, catálogo e rollback ampliados) para a CI.
- [x] 3.2 Família com conta gerenciada (F1): a RPC aceita a sessão gerenciada com perfil família além da dedicada. Prova SQL `CADASTRO_RELATO_PORTAL_GERENCIADA_OK` (positivo, outro caso, AMR trocado, estado não ativo, retenção desligada, revogação, vínculo novo).
- [x] 3.3 Interface desligada (C3): sondagem de disponibilidade antes de montar a 2A no Portal e no painel do CM. Vitest focal da sondagem (Edge e cliente).
- [ ] 3.4 Confirmação (CI verde em `b5df7f80` e revisão final "SIM"; falta a CI no merge com o #366 e a conferência das marcas SQL sem PULADA): CI remota (`verificar-ativacao`, `verificar-banco` com o ensaio sobre produção) verde no SHA final; HTTP e Chromium conectados escritos, não executados (decisão do dono de 14/12: sem bancada local). A migration só vai a produção por decisão do dono; a entrada e a retenção nascem desligadas.

## 4. Relato orientado (item 146)

- [x] 4.1 Compor conferência, cartão e relato opcional com um grupo por vez. Fixar definição servidor-side e preservar o legado, cobrindo salvamento, versões, envio e recibo em focais.
- [x] 4.1.1 Fechar os achados do parecer sobre a remoção persistida e a primeira confirmação após reconcessão, com focais de tela e HTTP sem I/O externo.
- [x] 4.1.2 Validar a consulta atestada de salvar e enviar sem renovar a retenção, incluindo revisão independente e retirada.
- [x] 4.2 Executar o roteiro conectado do Portal autenticado em 390 e 1440 px, com acesso, conflito e audiência. A prova do convite público é independente.
