# Prova focal do título “Modelos de plano”

Executar uma vez, após a conclusão do #117 e da Anamnese e a liberação explícita da vaga. A bancada local monta `BibliotecaModelosPlano` com o tema e as fontes do repositório. O componente vem dos blobs Git de `b2fd39d8` e `b8b4c984`. A prova confere que o restante do produto é idêntico entre os dois e que o checkout serve as dependências do candidato. O dublê da biblioteca devolve uma lista vazia. A rota de bancada usa loopback e o teste bloqueia API e rede externa.

```sh
scripts/local/com-trava.sh testes node reports/francescapp-visual-4b/provar-titulo.mjs
```

A pasta `test-results/visual-4b-*/` recebe os PNGs e `medidas.json` com o SHA do roteiro, os SHAs testados, fonte computada e carregada, tamanho, peso, presença de ícone e medidas do encaixe. Usar a pasta nova impressa pelo comando. Se a prova falhar, guardar o resultado e encaminhar para revisão antes de qualquer nova rodada.

| Capturas | Critérios |
| --- | --- |
| `antes-390.png` e `depois-390.png` | Mesmo texto, região acessível pelo título de nível 3 e ação “Abrir biblioteca” inteira. A base mostra o ícone e DM Sans. O candidato usa Cormorant Garamond a 22 px/500, sem ícone. Se a ação quebrar, aparece abaixo do título. A página e o cabeçalho cabem sem corte nem rolagem horizontal. |
| `antes-390-quebra.png` e `depois-390-quebra.png` | Ainda a 390 px, limitar explicitamente o cabeçalho a 220 px na bancada para provar a quebra. “Abrir biblioteca” desce para a segunda linha e fica inteira. Este par documenta a redução artificial de espaço. |
| `antes-1440.png` e `depois-1440.png` | O título editorial substitui a combinação de texto e ícone. A ação continua à direita, na mesma linha e sem sobreposição. A descrição permanece visível abaixo. |

Nas duas larguras e nas duas revisões, clicar em “Abrir biblioteca” depois da captura precisa exibir “Novo modelo” a partir do dublê. Os PNGs também passam por leitura visual para conferir alinhamento e ausência de recorte.

**Previsão de carga.** Uma vaga `ffcm-testes`, um processo Vite, uma instância Chromium em modo headless e quatro contextos sequenciais. Reservar 2 minutos para execução e mais 1 minuto para inspeção dos PNGs, além do tempo de espera pela vaga. Estimativa sem medição prévia de 30–90 segundos de execução, pico de aproximadamente 0,5–1,5 GiB de memória adicional e atividade breve de CPU durante a transformação do CSS e dos primeiros módulos. O runner encerra os processos que criou ao final.

**Preparação estática.** `pnpm exec biome check reports/francescapp-visual-4b/provar-titulo.mjs`, `node --check reports/francescapp-visual-4b/provar-titulo.mjs` e `node reports/francescapp-visual-4b/provar-titulo.mjs --preparar`. O último comando resolve e transforma os módulos das duas revisões em middleware Vite sem abrir porta HTTP. Os três comandos saíram com código 0. O executável Chromium está disponível no cache local. A execução utilizou Node 24.22.3, enquanto o manifesto declara Node 22.

## Texto do PR draft

**Título:** Refina o título de Modelos de plano na Configuração

**Descrição**

Ajuste **PEQUENO** em Administração › Configuração do sistema. “Modelos de plano” adota o título editorial de seção e perde o ícone decorativo. O texto do título, o nome acessível da região e a ação “Abrir biblioteca” foram preservados. O restante do 4B — Configuração do sistema, Acessos e Histórico de ações — segue no #122.

### Como testar

Ambiente local. A bancada representa a biblioteca com um dublê de Administradora e um catálogo fictício vazio.

1. Rode `scripts/local/com-trava.sh testes node reports/francescapp-visual-4b/provar-titulo.mjs` na worktree.
2. Confira os pares antes/depois em 390 e 1440 px. O candidato apresenta o título em Cormorant Garamond, sem ícone. A 390 px, o controle muda de linha no exemplo estreito e permanece inteiro. A 1440 px, título e ação ficam na mesma linha.
3. Confira a abertura da biblioteca nos registros da prova. “Novo modelo” aparece após acionar “Abrir biblioteca”.
4. Na futura conferência de acesso em ambiente de teste autorizado, abra `#administracao/configuracao` com o profissional fictício sem alçada administrativa. A aplicação deve recusar a entrada e manter a biblioteca indisponível. Essa prova de autorização fica pendente no draft.

**Evidência do draft:** preencher com o resultado da rodada autorizada e os pares PNG antes de publicar.
