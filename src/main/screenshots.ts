import { app, type BrowserWindow } from 'electron'
import { mkdirSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function takeScreenshots(win: BrowserWindow): Promise<void> {
  const out = join(app.getAppPath(), 'docs')
  mkdirSync(out, { recursive: true })

  const click = async (selector: string, text?: string): Promise<void> => {
    const found = await win.webContents.executeJavaScript(`(() => {
      const els = [...document.querySelectorAll(${JSON.stringify(selector)})]
      const el = ${text ? `els.find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)}))` : 'els[0]'}
      el?.click()
      return Boolean(el)
    })()`)
    if (!found) {
      const labels = await win.webContents.executeJavaScript(
        `[...document.querySelectorAll('[role="dialog"] button')].map((b) => b.getAttribute('aria-label') || b.textContent.trim()).slice(0, 20).join(' | ')`
      )
      throw new Error(`Screenshot step failed: ${selector} ${text ?? ''}. Dialog buttons: ${labels || 'no dialog'}`)
    }
  }

  const shot = async (name: string): Promise<void> => {
    await wait(700)
    const image = await win.webContents.capturePage()
    writeFileSync(join(out, name), image.toPNG())
    console.log(`saved docs/${name}`)
  }

  // Frames for the README GIFs, about 10 a second; scripts/gifs.mjs turns them into docs/*.gif.
  const record = (name: string): (() => Promise<void>) => {
    const dir = join(app.getAppPath(), 'out', 'frames', name)
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    let n = 0
    let on = true
    const loop = (async () => {
      while (on) {
        const started = Date.now()
        const image = await win.webContents.capturePage()
        writeFileSync(join(dir, `${String(++n).padStart(4, '0')}.png`), image.toPNG())
        await wait(Math.max(0, 100 - (Date.now() - started)))
      }
    })()
    return async () => {
      on = false
      await loop
      console.log(`recorded ${n} frames of ${name}`)
    }
  }
  const scrollTo = async (header: string): Promise<void> => {
    const found = await win.webContents.executeJavaScript(`(() => {
      const h = [...document.querySelectorAll('h3')].find((e) => e.textContent === ${JSON.stringify(header)})
      h?.scrollIntoView({ block: 'start' })
      return Boolean(h)
    })()`)
    if (!found) throw new Error(`Screenshot step failed: ${header} section not found`)
  }

  await wait(1500)
  await click('aside button', 'tgiann-phone')
  await shot('screenshot-main.png')

  let stop = record('push')
  await wait(800)
  await click('header button', 'Push')
  await wait(4500)
  await stop()
  await shot('screenshot-push.png')

  await click('button', 'Browse files')
  await wait(400)
  for (const name of ['art', 'client', 'ui', 'build']) {
    await click(`[aria-label="Expand ${name}"]`)
    await wait(150)
  }
  await shot('screenshot-zip.png')

  await click('[role="dialog"] button', 'Done')
  await wait(400)
  await scrollTo('Update post')
  await shot('screenshot-update.png')

  await click('[aria-label="Settings"]')
  await shot('screenshot-settings.png')
  await scrollTo('AI tools (MCP)')
  await shot('screenshot-mcp.png')

  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
  await wait(500)
  await click('nav button', 'Download')
  await win.webContents.executeJavaScript('document.activeElement?.blur()')
  await wait(800)
  stop = record('downloads')
  await wait(600)
  await click('button', 'Select updated')
  await wait(500)
  await click('main aside button', 'Download')
  await wait(2000)
  // The demo finds two folders already there and asks once.
  await click('[role="dialog"] button', 'Replace all')
  await wait(500)
  await click('[role="dialog"] footer button', 'Replace')
  await wait(1200)
  await stop()
  await shot('screenshot-downloads.png')

  await click('nav button', 'Escrow')
  stop = record('encrypt')
  await wait(600)
  await click('main section button', 'Encrypt')
  await wait(3600)
  await stop()
  await shot('screenshot-encrypt.png')

  await click('nav button', 'Server')
  await click('main button', 'All')
  await wait(500)
  await shot('screenshot-servers.png')
  stop = record('servers')
  await wait(600)
  await click('main button', 'Update all')
  await wait(3000)
  await stop()
}
