import preact from '@preact/preset-vite'
import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import { PAGES } from './src/app/pages.ts'

/** Copies brand/ (read only) into the build and fills the theme colour from the token file. */
function brandAssets(): Plugin {
  const dir = path.resolve(import.meta.dirname, 'brand')
  const files = () => fs.readdirSync(dir).filter((f) => /\.(jpe?g|png|svg|webp)$/i.test(f)).sort()
  const name = (f: string, i: number) => `brand/xlock-mark${i ? '-' + (i + 1) : ''}${path.extname(f).toLowerCase().replace('jpeg', 'jpg')}`
  return {
    name: 'xlock-brand',
    generateBundle() {
      files().forEach((f, i) => this.emitFile({ type: 'asset', fileName: name(f, i), source: fs.readFileSync(path.join(dir, f)) }))
    },
    transformIndexHtml(html) {
      const tokens = fs.readFileSync(path.resolve(import.meta.dirname, 'src/styles/tokens.css'), 'utf8')
      return html.replace('%BRAND_BLACK%', /--brand-black:\s*(#[0-9a-f]{6})/i.exec(tokens)![1]!)
    },
  }
}

/** The same page as index.html with other tags: docs.html for /docs, app.html for /app, app/create.html for /app/create and so on. */
function documents(): Plugin {
  const pages = [
    { path: 'docs', title: 'Docs', text: 'How XLock works: locking, unlocking, extending and burning tokens on X Layer, lock statuses, certificates, the fee and the contract.', base: '' },
    ...Object.entries(PAGES).map(([name, p]) => ({ path: name ? 'app/' + name : 'app', title: p.title, text: p.text, base: name ? '../' : './' })),
    // Any other address below /app. It can be at any depth, so its links start at the root of the domain.
    { path: 'app/404', title: 'No such page', text: 'There is nothing at this address.', base: '/' },
  ]
  const swaps = (p: (typeof pages)[number]): [RegExp, string][] => [
    [/<title>[^<]*<\/title>/, `<title>${p.title} · XLock</title>`],
    [/(<meta name="description" content=")[^"]*/, `$1${p.text}`],
    [/(<link rel="canonical" href="[^"]*)/, '$1' + p.path],
    [/(<meta property="og:title" content=")[^"]*/, `$1${p.title} · XLock`],
    [/(<meta property="og:description" content=")[^"]*/, `$1${p.text}`],
    [/(<meta property="og:url" content="[^"]*)/, '$1' + p.path],
  ]
  return {
    name: 'xlock-documents',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const index = bundle['index.html']
      if (index?.type !== 'asset') return this.error('index.html is not in the build')
      for (const p of pages) {
        let html = String(index.source)
        // Pages of the application change their address without loading, so all their links start from one place.
        for (const [find, put] of [...swaps(p), ...(p.base ? [[/<meta charset="utf-8" \/>/, `$&<base href="${p.base}" />`] as [RegExp, string]] : [])]) {
          if (!find.test(html)) this.error('index.html has no ' + find.source)
          html = html.replace(find, put)
        }
        this.emitFile({ type: 'asset', fileName: p.path + '.html', source: html })
      }
    },
  }
}

/** Two error texts of packages contain a word this site does not use. Fails the build if either text ever changes. */
function packageWording(): Plugin {
  const files = ['/viem/_esm/errors/encoding.js', '/ox/_esm/core/Hex.js']
  const left = new Set(files)
  return {
    name: 'xlock-package-wording',
    apply: 'build',
    buildStart() {
      files.forEach((f) => left.add(f))
    },
    transform(code, id) {
      const file = files.find((f) => id.replaceAll('\\', '/').endsWith(f))
      if (!file) return
      if (code.split(' is not in safe${').length + code.split(' is not in safe ${').length !== 3) this.error(file + ': the expected text is gone, check vite.config.ts')
      left.delete(file)
      return { code: code.replace(/ is not in safe( ?\$\{)/, ' is not in the$1'), map: null }
    },
    buildEnd(error) {
      if (!error && left.size) this.error([...left].join(', ') + ' not found, check vite.config.ts')
    },
  }
}

export default defineConfig(() => {
  // Test builds may swap the registry, and are then never allowed to reach dist/.
  const testRegistry = process.env.XLOCK_TEST_REGISTRY
  const outDir = process.env.XLOCK_OUT_DIR ?? 'dist'
  if (testRegistry && path.resolve(outDir) === path.resolve('dist')) throw new Error('A test registry must never be built into dist/.')
  return {
    base: './',
    // The dev server scans the app only, not reference pages kept next to it.
    optimizeDeps: { entries: ['index.html'] },
    // Only the app's own tests; nothing outside src/ is ever picked up.
    test: { include: ['src/**/*.test.ts'] },
    plugins: [preact(), brandAssets(), documents(), packageWording()],
    resolve: testRegistry ? { alias: [{ find: /^(\.|\.\.\/config)\/registry$/, replacement: path.resolve(testRegistry) }] } : {},
    // The licence notices of bundled packages ship with the site; the font's is in public/licenses.
    build: { outDir, emptyOutDir: true, assetsInlineLimit: 0, target: 'es2022', reportCompressedSize: true, license: { fileName: 'licenses/packages.md' } },
  }
})
