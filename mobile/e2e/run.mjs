// Opens the real PC app, takes a picture of the pairing code on its screen, runs a command
// that plays the phone, then checks on the PC that the clients arrived.
//   node e2e/run.mjs ./gradlew :app:testDebugUnitTest --tests '*RealPcTest*' --rerun
// The desktop app must be built first: npm ci && npx install-electron && npm run build, in desktop/.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const mobile = join(import.meta.dirname, '..')
const desktop = join(mobile, '../desktop')
const { _electron, expect } = createRequire(join(desktop, 'package.json'))('@playwright/test')

const out = join(mobile, 'build/e2e')
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
const dir = mkdtempSync(join(tmpdir(), 'cp-e2e-'))
const qr = join(out, 'pc-code.png')
const file = join(out, 'nouveaux-clients.clients.json')

const app = await _electron.launch({
  cwd: desktop,
  args: ['.', '--no-sandbox'],
  env: { ...process.env, CP_DATA_DIR: join(dir, 'data'), CP_E2E: '1' }
})
let failed = true
try {
  const page = await app.firstWindow()
  await page.getByLabel("Nom de l'entreprise").fill('Société Exemple')
  await page.getByRole('button', { name: 'Commencer' }).click()
  await page.getByRole('button', { name: 'Téléphone et sauvegarde' }).click()
  const code = page.getByAltText('Code QR pour connecter un téléphone')
  await expect(code).toBeVisible()
  await page.waitForTimeout(500)
  // The phone is held close enough for the code to fill about half of the picture.
  const box = await code.boundingBox()
  const view = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  const width = Math.min(view.width, box.width * 2.4)
  const height = Math.min(view.height, width * 0.75)
  const clamp = (value, max) => Math.max(0, Math.min(value, max))
  await page.screenshot({
    path: qr,
    scale: 'device',
    clip: {
      x: clamp(box.x + box.width / 2 - width / 2, view.width - width),
      y: clamp(box.y + box.height / 2 - height / 2, view.height - height),
      width,
      height
    }
  })

  const [command, ...args] = process.argv.slice(2)
  const status = await new Promise((resolve, reject) => {
    const env = { ...process.env, CP_QR_IMAGE: qr, CP_EXPORT: file, CP_PHOTO: join(desktop, 'resources/demo/1.jpg') }
    spawn(command, args, { cwd: mobile, stdio: 'inherit', env }).on('exit', resolve).on('error', reject)
  })
  if (status !== 0) throw new Error(`${command} ended with ${status}`)

  if (existsSync(file)) {
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    }, file)
    await page.getByRole('button', { name: 'Importer un fichier' }).click()
  }
  await page.getByRole('button', { name: /Reçus du téléphone/ }).click()
  await expect(page.locator('main').getByText('Client Wifi').first()).toBeVisible()
  if (existsSync(file)) await expect(page.locator('main').getByText('Client Câble').first()).toBeVisible()
  // The photo that the phone sent is shown.
  await expect.poll(() => page.locator('main img').first().evaluate((img) => img.naturalWidth)).toBeGreaterThan(100)
  await page.waitForTimeout(600)
  await page.screenshot({ path: join(out, 'pc-received.png') })
  failed = false
  console.log('The clients are on the PC.')
} finally {
  await app.close()
  rmSync(dir, { recursive: true, force: true })
  // In the log too, because the artifact is not always at hand. The code in it is no longer valid.
  if (failed && existsSync(qr)) console.error(`The test failed. The camera saw:\n${readFileSync(qr, 'base64')}`)
}
