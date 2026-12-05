# Entrada em tela inteira

[PR #213](https://github.com/Trivia-Growth/Francescapp/pull/213) · Base da comparação `c8922023`

| Evidência | 390 × 844 | 1440 × 900 |
|---|---|---|
| Antes e depois | [Celular](comparativo-390.webp) | [Desktop](comparativo-1440.webp) |
| Oliva e Marfim | [Duas variantes](variantes-390.webp) | [Duas variantes](variantes-1440.webp) |
| Sequência de entrada | [Cinco quadros](movimento-390.webp) | [Cinco quadros](movimento-1440.webp) |

Outros recortes confirmados em [320 × 568 e 390 × 700](telas-baixas.webp) e [768 × 1024 e 1024 × 768](telas-intermediarias.webp).

**Escolha.** A variante Oliva dá mais presença à assinatura branca e ao título Cormorant. O degradê preserva o contraste do texto e deixa a luz da fotografia aparecer do outro lado. A variante Marfim usa a mesma geometria, com uma transição clara e a marca escura. No recorte vertical, a versão Oliva dá mais definição à poltrona e ao ramo da fotografia. O cartão marfim mantém o Google como primeira ação.

**Uma tela.** Nos seis recortes, a altura do documento e da fotografia coincide com a altura da janela. Todos os controles e avisos da entrada inicial cabem ao mesmo tempo. Quando o formulário abre e seu conteúdo ultrapassa a altura disponível, a rolagem acontece no cartão. Em altura inferior a 475 px, a página pode crescer para preservar o acesso aos controles durante a ampliação ou em paisagem baixa.

**Movimento.** Marca, título e cartão iniciam a revelação em 0, 110 e 230 ms. O ramo é traçado depois de 360 ms e a fotografia percorre uma aproximação inicial de 6,5% até o enquadramento final em 9 s. Com redução de movimento, todos os elementos aparecem na posição final. Tipografia e fotografia têm recursos locais, e o movimento usa CSS.

## Medidas do build de produção

Chromium 159.0.8154.6 e Node 22.23.5 em loopback. Sete navegações frias por build e largura, em pares alternados, com novo contexto, DPR 1, sem limitação artificial, service worker bloqueado e preferência de movimento padrão. LCP e CLS foram coletados com `PerformanceObserver` e a API foi simulada. O candidato de LCP passou da imagem da versão anterior ao título da versão em tela inteira.

| Viewport | LCP antes · mín / mediana / máx | LCP depois · mín / mediana / máx | CLS máximo depois |
|---|---:|---:|---:|
| 390 × 844 | 80 / 84 / 100 ms | 88 / 92 / 104 ms | 0 |
| 1440 × 900 | 84 / 104 / 132 ms | 128 / 140 / 152 ms | 0 |

O pré-carregamento da fonte existente eliminou o deslocamento de até 0,00037 observado antes do ajuste. A imagem em tela inteira usa WebP de 34.636 bytes no recorte vertical, 46.172 bytes no intermediário e 75.080 bytes no desktop largo. O Chromium selecionou os arquivos previstos para cada largura. A assinatura pesa 10.308 bytes.

Nos recortes, a menor razão medida entre o marfim do título e o pixel mais claro sob sua faixa de texto foi 7,62:1. A amostragem usou os retângulos das linhas e a fotografia com o degradê, com o primeiro plano oculto para ler o fundo. A cor de apoio e a assinatura também superaram 4,5:1. O Axe passou nos seis recortes com movimento reduzido.

## Fluxos e revisão

O teste a 390 × 700 percorre Google, e-mail e senha e acesso técnico com Tab. Abre o formulário e envia as credenciais fictícias com o teclado. A negativa HTTP é anunciada na região de feedback e fica visível quando o formulário está aberto. Os testes do mesmo arquivo exercitam o POST e retorno Google autorizado e divergente, o atalho de conteúdo, o aviso sem JavaScript e o estado sem rede.

Revisão independente de Padrões e Spec em `c8922023...ea8afb7c`. Os ajustes mantêm a mensagem visível durante a rolagem interna, verificam a ordem real de Tab e preservam o cabeçalho da revalidação e da saída. A composição imersiva depende da presença da tela de login. Formulários, avisos, mensagens e política CSP foram comparados byte a byte. A prova de produção do repositório confirmou Trusted Types. Os resultados do HEAD e da CI ficam no [PR #213](https://github.com/Trivia-Growth/Francescapp/pull/213).

O aceite visual cabe ao solicitante. A prova Google usa fixture local e a leitura com tecnologia assistiva em aparelho segue para aceite manual.
