import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'

function digest(content: string | Uint8Array) { return createHash('sha256').update(content).digest('base64') }

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  if (process.env.VITE_USE_MOCK === 'true' || env.VITE_USE_MOCK === 'true') throw new Error('NotifSEU 只使用真实静态通知数据，请关闭 VITE_USE_MOCK')
  const configuredBase = process.env.VITE_BASE_PATH ?? env.VITE_BASE_PATH
  const base = configuredBase?.trim() || './'
  return {
    base,
    plugins: [vue(), vuetify({ autoImport: true }), {
      name: 'notifseu:offline-shell', apply: 'build', enforce: 'post',
      generateBundle: { order: 'post', handler(_, bundle) {
        const files: Record<string, string> = {}
        for (const name of Object.keys(bundle).sort()) {
          if ((name !== 'index.html' && !name.startsWith('assets/')) || name.endsWith('.map')) continue
          const item = bundle[name]!
          files[name] = digest(item.type === 'chunk' ? item.code : item.source)
        }
        if (!files['index.html']) this.error('离线启动缺少 index.html')
        for (const file of ['layers.css', 'manifest.webmanifest', 'favicon.svg', 'icons/icon.svg', 'icons/install-192.png', 'icons/install-512.png']) files[file] = digest(readFileSync(`public/${file}`))
        const release = { version: digest(JSON.stringify(files)), files }
        this.emitFile({ type: 'asset', fileName: 'offline-assets.js', source: `self.notifseuRelease = ${JSON.stringify(release)};` })
      } },
    }],
    optimizeDeps: { include: ['vuetify/components/VOverlay', 'vuetify/components/VDialog', 'vuetify/components/VMenu', 'vuetify/components/VSelect', 'vuetify/components/VTooltip', 'vuetify/components/VBtnGroup', 'vuetify/components/VSheet', 'vuetify/components/VSlideGroup', 'vuetify/components/transitions'] },
    resolve: { alias: { '@': '/src' } },
    build: { chunkSizeWarningLimit: 600 },
    server: { port: 5173, open: false, warmup: { clientFiles: ['./src/main.ts', './src/views/*.vue', './src/components/*.vue'] } },
  }
})
