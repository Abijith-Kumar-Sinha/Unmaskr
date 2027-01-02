// Bundles the Unmaskr MV3 extension into extension-dist/ with esbuild.
import * as esbuild from 'esbuild'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

// `--store` produces the publishable Chrome Web Store build: the #unmaskr-test
// demo hook is dead-code-eliminated (__PG_DEMO__ = false). The default build keeps
// the hook so the local demo (demo.html#unmaskr-test=...) still works.
const STORE = process.argv.includes('--store')

const OUT = 'extension-dist'
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

await esbuild.build({
  entryPoints: {
    background: 'src/ext/background.ts',
    content: 'src/ext/content.ts',
    popup: 'src/ext/popup.tsx',
    blocked: 'src/ext/blocked.ts',
    help: 'src/ext/help.ts',
  },
  bundle: true,
  outdir: OUT,
  format: 'iife',
  target: 'chrome110',
  jsx: 'automatic',
  loader: { '.css': 'css', '.woff': 'copy' },
  assetNames: '[name]',
  define: {
    'process.env.NODE_ENV': '"production"',
    __PG_DEMO__: JSON.stringify(!STORE),
  },
  minify: true,
  logLevel: 'info',
  // Keep the 1.3 MB popular-sites list out of the JS: it ships as popular.txt and the
  // worker loads it at startup (see setPopularList). A huge literal in the worker
  // script made the browser take seconds to start the worker.
  plugins: [{
    name: 'popular-stub',
    setup(b) {
      b.onResolve({ filter: /[\\/]data[\\/]popular$/ }, () => ({ path: 'popular-stub', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: "export const POPULAR_SORTED = ''", loader: 'ts' }))
    },
  }],
})

const popSrc = readFileSync('src/data/popular.ts', 'utf8')
const popList = popSrc.slice(popSrc.indexOf("'") + 1, popSrc.lastIndexOf("'")).replaceAll('\\n', '\n')
if (popList.split('\n').length < 50000) throw new Error('popular list did not parse')
writeFileSync(`${OUT}/popular.txt`, popList)

cpSync('src/ext/manifest.json', `${OUT}/manifest.json`)
for (const f of ['popup.html', 'blocked.html', 'help.html', 'wake.html']) cpSync(`src/ext/${f}`, `${OUT}/${f}`)
cpSync('src/ext/fonts/OFL.txt', `${OUT}/OFL.txt`)
cpSync('icons', `${OUT}/icons`, { recursive: true })

console.log(
  `\nExtension built -> ${OUT}/  (load this folder in chrome://extensions)` +
    (STORE ? '  [STORE build: demo hook stripped]' : '  [dev build: demo hook included]'),
)
