import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

/* A CSP de `index.html` declara `style-src 'self'` sem `'unsafe-inline'`. Em produção isso
 * está certo e fica: o build emite `<link rel="stylesheet">`, e a diretiva fecha a porta do
 * vetor de exfiltração por CSS, que importa num produto com conteúdo clínico.
 *
 * No servidor de desenvolvimento o Vite injeta a folha como `<style>` em tempo de execução,
 * para trocar estilo sem recarregar. Sob essa diretiva o navegador bloqueia, e a aplicação
 * aparece SEM ESTILO NENHUM no `vite dev` — medido em Chromium em 25/11/2026. Quem fosse
 * conferir a migração concluiria que a migração quebrou o visual.
 *
 * Então o relaxamento vale só para o HTML servido pelo dev server. O arquivo em disco não
 * muda, o build de produção não passa por aqui, e o usuário recebe a CSP original. */
function cspDeDesenvolvimento(): Plugin {
  return {
    name: 'ffcm-csp-desenvolvimento',
    apply: 'serve',
    transformIndexHtml(html) {
      return html.replace(/style-src 'self'/, "style-src 'self' 'unsafe-inline'");
    },
  };
}

/* Abertura antecipada (carregamento progressivo, Orca 29). O Vite junta todos os
 * `<script type="module">` do HTML numa entrada só, e `web/abertura.ts` precisa rodar ANTES de o
 * pacote principal ser baixado e avaliado (~1 s com CPU 4× mais lenta, medido em 05/12/2026).
 * Então ela vira uma entrada própria, sem importações, com nome com hash (cache `immutable` de
 * `/assets/*`), e entra logo depois do `<meta>` da CSP — portanto sob a política e antes do
 * script principal — com `blocking="render"`: a primeira pintura já sabe se mostra a tela de
 * entrada ou a forma da casca. Navegador sem `blocking` (Safari, Firefox) pode pintar a entrada
 * por um quadro antes de a forma entrar. Mesmo endereço próprio (`'self'`): nenhuma diretiva da
 * CSP nem dos Trusted Types muda. */
function aberturaAntecipada(): Plugin {
  const origem = fileURLToPath(new URL('./abertura.ts', import.meta.url));
  const pagina = fileURLToPath(new URL('./index.html', import.meta.url));
  let referencia = '';
  const CSP = /<meta http-equiv="Content-Security-Policy"[^>]*>/;
  const inserir = (html: string, src: string) => {
    if (!CSP.test(html))
      throw new Error('CSP ausente do index.html: a abertura entra depois dela.');
    return html.replace(
      CSP,
      (meta) =>
        `${meta}\n    <script type="module" blocking="render" crossorigin src="${src}"></script>`,
    );
  };
  return {
    name: 'ffcm-abertura-antecipada',
    buildStart() {
      if (this.environment?.mode === 'dev') return;
      referencia = this.emitFile({ type: 'chunk', id: origem, name: 'abertura' });
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, contexto) {
        // Só a casca: as páginas de bancada (`scripts/prova-celular/*.html`) não têm CSP nem sessão.
        if (contexto.filename !== pagina) return html;
        if (contexto.server) return inserir(html, '/abertura.ts');
        if (!contexto.bundle || !referencia) return html;
        const pedaco = Object.values(contexto.bundle).find(
          (item) => item.type === 'chunk' && item.isEntry && item.facadeModuleId === origem,
        );
        if (!pedaco) throw new Error('Abertura antecipada ausente do build.');
        return inserir(html, `/${pedaco.fileName}`);
      },
    },
  };
}

/** O navegador compara o script do worker byte a byte, mesmo quando só mudou o frontend. */
function workerPorBuild(): Plugin {
  const ler = (arquivo: string) => readFileSync(new URL(arquivo, import.meta.url), 'utf8');
  let reversao = false;
  return {
    name: 'ffcm-worker-por-build',
    apply: 'build',
    configResolved(configuracao) {
      reversao = configuracao.env.VITE_FFCM_SEM_SW === '1';
    },
    generateBundle: {
      order: 'post',
      handler(_, arquivos) {
        if (reversao) {
          this.emitFile({
            type: 'asset',
            fileName: 'sw.js',
            source: ler('./public/sw-reversao.js'),
          });
          return;
        }
        const worker = ler('./public/sw.js');
        const nomes = Object.keys(arquivos).sort();
        const html = arquivos['index.html'];
        if (html?.type !== 'asset' || typeof html.source !== 'string')
          throw new Error('Casca HTML ausente do build.');
        const recursos = [
          ...new Set(
            Array.from(html.source.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g), (m) => m[1]),
          ),
        ];
        const id = createHash('sha256')
          .update(
            JSON.stringify([
              process.env.DEPLOY_ID,
              worker,
              ler('./public/casca-regras.js'),
              nomes,
              html.source,
            ]),
          )
          .digest('hex')
          .slice(0, 20);
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: `self.FFCM_BUILD = ${JSON.stringify(id)};\nself.FFCM_RECURSOS_BUILD = ${JSON.stringify(recursos)};\n${worker}`,
        });
      },
    },
  };
}

/* A aplicação continua servida de `web/index.html`; o que muda é que o empacotador passa a
 * entender JSX e a compilar as utilitárias. */
export default defineConfig({
  plugins: [react(), tailwind(), cspDeDesenvolvimento(), aberturaAntecipada(), workerPorBuild()],
  build: {
    rollupOptions: {
      input: {
        app: fileURLToPath(new URL('./index.html', import.meta.url)),
        preAnamnese: fileURLToPath(new URL('./pre-anamnese/index.html', import.meta.url)),
      },
    },
  },
  define: { __FFCM_VERSAO_FRONT__: '1' },
  // `zod` passa por `zod-configurado.ts`, que liga `jitless` antes de qualquer contrato existir.
  resolve: {
    alias: [
      {
        find: /^zod$/,
        replacement: fileURLToPath(new URL('./zod-configurado.ts', import.meta.url)),
      },
    ],
  },
});
