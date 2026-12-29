# Prova focal do título “Modelos de plano”

Executar uma vez, após a conclusão do #117 e da Anamnese e a liberação explícita do slot 3. A bancada extrai duas árvores Git em raízes temporárias distintas, uma para `b2fd39d8` e outra para `b8b4c984`. Cada lado usa seu próprio Vite e cache de transformação e lê CSS, fontes e módulos da sua árvore sob o mesmo HTML de bancada. Os dois lados reutilizam a instalação de pacotes do checkout do roteiro e o lockfile de cada árvore precisa corresponder a essa instalação. O dublê local da consulta da biblioteca devolve uma lista vazia.

```sh
(
  exec 8>>"${XDG_RUNTIME_DIR:-/tmp}/ffcm-testes-3.lock"
  flock -n 8 || exit 75
  . scripts/local/memoria-local.sh
  memoria_ok || exit 75
  FFCM_TESTES_SLOT=3 FFCM_TRAVA_DETIDA_TESTES=1 \
    scripts/local/com-trava.sh testes node reports/francescapp-visual-4b/provar-titulo.mjs
)
```

A trava do slot 3 permanece no descritor 8 durante a rodada. O runner verifica o arquivo e o bloqueio do descritor em `/proc`. Um servidor HTTP do próprio Node reserva exclusivamente `127.0.0.1:26003`. Os dois Vites entram como middleware, um por vez. Antes de cada captura, a resposta precisa vir do IP e da porta exatos, devolver o identificador aleatório do middleware em uso e informar a árvore Git esperada. A bancada bloqueia requisições de página a API ou a outras origens.

A pasta `test-results/visual-4b-*/` recebe os PNGs, `medidas.json` e `limpeza.json`. O recibo inclui o SHA do roteiro, os SHAs e árvores testados, as raízes de execução, os blobs conferidos e a origem confirmada. O runner fecha o contexto, o Vite de cada lado, o navegador que abriu e o listener próprio. A baixa do Chromium registra o PID do wrapper que executa o binário e verifica o desaparecimento do grupo daquele PID após o fechamento pelo Playwright. O recibo comprova a devolução da porta e registra o destino da pasta temporária privada. A pasta é removida quando o Chromium ainda não teve lançamento solicitado ou quando a baixa do grupo próprio está confirmada, inclusive após falha ou sinal tratável. Se a baixa ficar incompleta ou a posse ficar indeterminada, o runner sai com erro e preserva a pasta, o marcador de PID disponível e a trava do slot 3. O PID do guardião consta em `limpeza.json`. Ele mantém a trava até o grupo confirmado desaparecer. Se a posse do grupo estiver indeterminada, a trava segue retida para recuperação pela coordenação. Encaminhar o recibo antes de qualquer nova rodada.

| Capturas | Critérios |
| --- | --- |
| `antes-390.png` e `depois-390.png` | Mesmo texto, região acessível pelo título de nível 3 e ação “Abrir biblioteca” inteira. A base mostra o ícone e DM Sans. O candidato usa Cormorant Garamond a 22 px/500, sem ícone. Se a ação quebrar, aparece abaixo do título. A página e o cabeçalho cabem sem corte nem rolagem horizontal. |
| `antes-390-quebra.png` e `depois-390-quebra.png` | Ainda a 390 px, limitar explicitamente o cabeçalho a 220 px na bancada para provar a quebra. “Abrir biblioteca” desce para a segunda linha e fica inteira. Este par documenta a redução artificial de espaço. |
| `antes-1440.png` e `depois-1440.png` | O título editorial substitui a combinação de texto e ícone. A ação continua à direita, na mesma linha e sem sobreposição. A descrição permanece visível abaixo. |

Nas duas larguras e nas duas revisões, clicar em “Abrir biblioteca” depois da captura precisa exibir “Novo modelo” a partir do dublê. Os PNGs também passam por leitura visual para conferir alinhamento e ausência de recorte.

**Previsão de carga.** Slot 3 de `ffcm-testes`, dois Vites sequenciais, uma instância Chromium headless e quatro contextos sequenciais. Reservar 2 minutos para execução e mais 1 minuto para inspeção dos PNGs, além do tempo de espera pela vaga. Estimativa sem medição prévia de 30–90 segundos de execução, pico de aproximadamente 0,5–1,5 GiB de memória adicional e atividade breve de CPU durante a transformação do CSS e dos primeiros módulos. O runner encerra os processos que criou ao final.

**Preparação estática.** `pnpm exec biome check reports/francescapp-visual-4b/provar-titulo.mjs`, `node --check reports/francescapp-visual-4b/provar-titulo.mjs` e `node reports/francescapp-visual-4b/provar-titulo.mjs --preparar`. O último comando extrai e confere as duas árvores, transforma seus módulos e CSS em middleware Vite e confirma a limpeza dos temporários, sem abrir porta HTTP. Os três comandos saíram com código 0. Um SIGTERM dirigido ao PID do preparo resultou em saída 1 e remoção verificada do temporário. O teste local `node --test reports/francescapp-visual-4b/baixa-titulo.test.mjs` usa um grupo Node fictício e uma trava privada. Confirma saída 1 com temporário e PID preservados, retenção da trava após a saída do runner fictício e liberação quando o grupo desaparece. A prova também confirma a remoção quando nenhum lançamento foi solicitado. Os recibos de Chromium real e da porta ficam para a rodada autorizada. O executável Chromium está disponível no cache local. A execução utilizou Node 24.22.3, enquanto o manifesto declara Node 22.

## Texto do PR draft

**Título:** Refina o título de Modelos de plano na Configuração

**Descrição**

Ajuste **PEQUENO** em Administração › Configuração do sistema. “Modelos de plano” adota o título editorial de seção e perde o ícone decorativo. O texto do título, o nome acessível da região e a ação “Abrir biblioteca” foram preservados. O restante do 4B — Configuração do sistema, Acessos e Histórico de ações — segue no #122.

### Como testar

Ambiente local. A consulta da biblioteca usa um dublê local com catálogo fictício vazio.

1. Após a liberação do slot 3, rode o bloco de comandos acima na worktree e confira `limpeza.json`.
2. Confira os pares antes/depois em 390 e 1440 px. O candidato apresenta o título em Cormorant Garamond, sem ícone. A 390 px, o controle muda de linha no exemplo estreito e permanece inteiro. A 1440 px, título e ação ficam na mesma linha.
3. Confira a abertura da biblioteca nos registros da prova. “Novo modelo” aparece após acionar “Abrir biblioteca”.
4. Na futura conferência de acesso em ambiente de teste autorizado, abra `#administracao/configuracao` com o profissional fictício sem alçada administrativa. A aplicação deve recusar a entrada e manter a biblioteca indisponível. Essa prova de autorização fica pendente no draft.

**Evidência do draft:** preencher com o resultado da rodada autorizada e os pares PNG antes de publicar.

## Recibo da rodada visual

Em 28/12/2026 às 21:27:07 (São Paulo), o roteiro `43da3256` comparou `b2fd39d8` e `b8b4c984` no slot 3 em uma única rodada. A execução terminou com código 0 em **16,29 s**. Os seis PNGs e as medições foram conferidos.

- A 390 px, título e ação cabem na mesma linha no candidato. No cabeçalho limitado a 220 px, a ação desce para a segunda linha sem corte.
- A 1440 px, a ação permanece na mesma linha do título. A descrição segue legível.
- Cormorant Garamond a 22 px/500 foi carregada no candidato, sem ícone. “Abrir biblioteca” funcionou nas quatro combinações com a consulta fictícia.
- A carga de 1 minuto atingiu pico de 1,26 e a pressão de I/O `some avg10` atingiu 6,11%. O grupo Chromium próprio (PGID 4133774), os dois Vites e o temporário foram baixados. A porta `127.0.0.1:26003` ficou livre.

O recibo completo com as capturas está na worktree da prova em `test-results/visual-4b-janela-oEwQD3/recibo.md`. As medições e a baixa estão em `test-results/visual-4b-d5mw9I/`.
