import tailwind from '@tailwindcss/vite';
import { inserirAberturaDeProva } from './prova-celular/abertura-de-prova.mjs';

// O Playwright só intercepta a primeira URL do 303. O Vite serve a entrada
// antecipada no documento de retorno, como a configuração do app.
const aberturaNoRetornoGoogle = {
  name: 'ffcm-prova-abertura-no-retorno-google',
  transformIndexHtml: {
    order: 'post',
    handler(html, { path, originalUrl }) {
      if (path !== '/web/index.html' || !originalUrl) return html;
      const retorno = new URL(originalUrl, 'http://127.0.0.1');
      return retorno.searchParams.has('fluxo') ? inserirAberturaDeProva(html) : html;
    },
  },
};

// Configuração usada apenas pela prova de conforto no celular (Playwright); não integra o
// build. Serve o repositório inteiro para que a página de bancada em `scripts/prova-celular/`
// monte o código real de `web/` com a folha de estilo real, sem cópia nem reimplementação.
// A vaga de ffcm-testes define a porta e separa o cache de otimização do Vite.
//
// O plugin do Tailwind é o mesmo de `web/vite.config.ts`. Sem ele, `tema.css` chegava sem as
// utilitárias e as telas eram medidas só com o CSS legado: enquanto o acesso e a casca
// dependiam de `web/styles.css`, a falta passava despercebida (achado da fatia 10y).
export default {
  cacheDir: `node_modules/.vite-prova-celular-${process.env.FFCM_TESTES_SLOT ?? 'avulso'}`,
  publicDir: 'web/public',
  plugins: [tailwind(), aberturaNoRetornoGoogle],
  server: {
    host: '127.0.0.1',
    port: Number(process.env.FFCM_PROVA_CELULAR_PORTA ?? 5174),
    strictPort: true,
  },
};
