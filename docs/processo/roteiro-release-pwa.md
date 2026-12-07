# Publicar uma versão do aplicativo instalado

O build web produz um worker diferente quando mudam os artefatos da casca. Publique o HTML, os assets com hash e o worker como um único build. Uma correção compatível usa os números atuais. O worker novo avisa as abas abertas e espera a ação Atualizar. A navegação direta busca o documento atualizado.

## Quando a API quebrar o contrato do front

1. Suba o número compilado em `__FFCM_VERSAO_FRONT__` no `web/vite.config.ts` e faça o front entender o novo contrato. Use um inteiro crescente.
2. Valide o front e o backend juntos. Com autorização para publicar, disponibilize o front capaz de falar com a API vigente e a nova antes de exigir o número maior. Se o novo front não puder falar com o backend antigo, mantenha uma transição compatível antes de subir o mínimo.
3. Na publicação das funções `api` e `auth`, ajuste `VERSAO_MINIMA_FRONT` em `supabase/functions/_shared/edge/versao-minima-front.ts` para o menor número que entende a API. Confira o cabeçalho `x-ffcm-versao-minima-front` pela origem pública. Uma aba incompatível tenta recarregar na próxima navegação segura.
4. Em reversão, mantenha a API compatível com o front que estará disponível. Verifique o mínimo antes de reverter somente o build web.

A prova com duas publicações roda no Chromium com `scripts/local/com-trava.sh testes pnpm exec playwright test atualizacao-pwa.pw.ts`. Para conferir o cache offline e os limites de privacidade, rode `pnpm run build:web` e `pnpm run verificar:pwa`.
