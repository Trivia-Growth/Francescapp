# D8 — JavaScript inicial de volta ao limite

- **Antes (main `1dbac3f`):** 263,4 KiB iniciais (+84,3 contra 179,1 KiB), 6 arquivos.
  Carteira a frio em 3.829 ms (mediana; preview, CPU 4×, 1,6 Mbps / 150 ms).
- **Depois:** 199,1 KiB (+20,0), 5 arquivos (`index` 149,2; `react` 13,4; Zod/`comum` 26,7;
  `barreira-tarefa-cuidado` 8,5; `react-dom` 1,4). Carteira a frio em 3.417 ms (−11%). O
  acesso sem sessão fica igual (368 ms): o HTML estático já pinta.
- **O que mudou, sem mexer na aparência nem no comportamento:**
  - em `main.ts`, Tarefas, Meu turno/Execução (turno, ficha de plantão e execução),
    Cadastro (edição e contatos), conversão do Diário em tarefa, entrada por áudio, Escala,
    pendências do plantão e a agenda individual passaram a `await import()` no `compor` da
    seção, que já mostra a espera com forma;
  - a conversão, chamada de forma síncrona pelo Diário, é pré-carregada no `compor` do
    Diário;
  - os 21 módulos da Web que importavam o barril `packages/contracts/src/index` passaram a
    importar o domínio de cada símbolo.
- **Esqueleto, sem tela em branco:** `scripts/prova-celular/secoes-sob-demanda.mjs`, sobre o
  build, atrasa os chunks das telas em 1,5 s. Em Tarefas, Meu turno, Escala (profissional),
  Execução e Cadastro (administrador), o painel fica em `aria-busy` com a espera com forma
  (108 px) e a tela vem depois, sem erro de página.
- **Trade-off registrado:** o Zod fica no pré-carregamento; motivo na D8 de `design.md`.
- Ativação local (01/12): lint, typecheck, contratos, cadastro, funções, proxy, web (997),
  build, CSP de produção, configuração e `verificar:celular` (158) passaram.
  RLS local saiu 0. `typecheck:deno` não rodou (deno ausente).
