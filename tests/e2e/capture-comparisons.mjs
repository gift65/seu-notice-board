import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'

const dataUrl = async (path) => `data:image/png;base64,${(await readFile(path)).toString('base64')}`

const root = resolve('tests/artifacts')
const output = resolve(root, 'notifseu/comparisons')
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: 'chromium' })
const page = await browser.newPage({ deviceScaleFactor: 1 })

for (const device of ['desktop', 'mobile']) {
  const width = device === 'desktop' ? 700 : 390
  await page.setViewportSize({ width: width * 2 + 48, height: device === 'desktop' ? 600 : 940 })
  for (const name of ['home', 'detail', 'discover', 'calendar', 'agenda', 'favorites', 'user']) {
    const reference = await dataUrl(resolve(root, `reference/${device}-${name}.png`))
    const current = await dataUrl(resolve(root, `notifseu/${device}-light-${name}.png`))
    await page.setContent(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
      * { box-sizing: border-box; } body { margin: 0; padding: 16px; background: #eef3f8; color: #24364c; font: 16px system-ui, sans-serif; }
      main { display: grid; grid-template-columns: repeat(2, ${width}px); gap: 16px; }
      section { width: ${width}px; } h1 { margin: 0 0 8px; font-size: 18px; }
      img { display: block; width: ${width}px; height: auto; border: 1px solid #c7d2df; background: white; }
    </style></head><body><main>
      <section><h1>NotifAI 参考站 · ${device} ${name}</h1><img src="${reference}"></section>
      <section><h1>NotifSEU 本地生产构建 · ${device} ${name}</h1><img src="${current}"></section>
    </main></body></html>`, { waitUntil: 'load' })
    await page.evaluate(async () => {
      await Promise.all(Array.from(document.images, (image) => image.decode()))
    })
    await page.screenshot({
      path: resolve(output, `${device}-${name}.png`),
      fullPage: true,
      animations: 'disabled',
    })
  }
}

await browser.close()
console.warn(`对照截图已保存到 ${output}`)
