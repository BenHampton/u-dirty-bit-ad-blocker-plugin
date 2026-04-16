import * as esbuild from 'esbuild'

// Background service worker — ESM (MV3 service workers support ES modules)
await esbuild.build({
  entryPoints: ['src/background.ts'],
  bundle: true,
  outdir: 'dist',
  target: 'chrome109',
  format: 'esm',
})

// Content script and popup — IIFE (content scripts don't support native ES module imports)
await esbuild.build({
  entryPoints: ['src/content.ts', 'src/popup.ts'],
  bundle: true,
  outdir: 'dist',
  target: 'chrome109',
  format: 'iife',
})

console.log('Build complete → dist/')
