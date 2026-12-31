import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let dir: string
let app: ElectronApplication | null = null

/** CP_APP: path of an installed or unpacked app, instead of the development build. */
async function launch(...args: string[]): Promise<Page> {
  const env = { ...process.env, CP_DATA_DIR: join(dir, 'data'), CP_E2E: '1' } as Record<string, string>
  const linux = process.platform === 'linux' ? ['--no-sandbox'] : []
  app = process.env.CP_APP
    ? await _electron.launch({ executablePath: process.env.CP_APP, args: [...linux, ...args], env })
    : await _electron.launch({ args: ['.', ...linux, ...args], env })
  return app.firstWindow()
}

test.beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cp-e2e-'))
})
test.afterEach(async () => {
  await app?.close()
  app = null
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
})

/** Only when CP_SHOTS is set. */
async function shot(page: Page, name: string, bottom = false): Promise<void> {
  if (!process.env.CP_SHOTS) return
  await page.locator('.content').evaluate((el, end) => el.scrollTo({ top: end ? el.scrollHeight : 0 }), bottom)
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(process.env.CP_SHOTS, `${name}.png`) })
}

const photo = join(import.meta.dirname, '../resources/demo/1.jpg')

test('first launch, add, search, edit, undo, lock and reopen', async () => {
  let page = await launch()
  await page.getByLabel("Nom de l'entreprise").fill('Société Exemple')
  await page.getByLabel('Mot de passe', { exact: true }).fill('tracteur')
  await page.getByLabel('Confirmez le mot de passe').fill('tracteur')
  await page.getByRole('button', { name: 'Commencer' }).click()

  await page.getByRole('button', { name: 'Nouveau client' }).first().click()
  await page.locator('input[type=file]').setInputFiles(photo)
  await page.getByLabel('Nom', { exact: true }).fill('Mohamed Kammoun')
  await page.getByLabel('Téléphone', { exact: true }).fill('98 000 101')
  await page.getByLabel('Adresse', { exact: true }).fill('Route de Tunis km 8, Sakiet Ezzit')
  await page.getByLabel(/^Mots-clés/).fill('Fiat, Filtres')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('heading', { name: 'Mohamed Kammoun' })).toBeVisible()
  // The photo went through the disk and came back.
  await expect
    .poll(() => page.locator('img').first().evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(100)

  await page.keyboard.press('Escape')
  const search = page.getByLabel('Rechercher un client')
  await search.fill('mohammed sakiet')
  await expect(page.getByRole('heading', { name: '1 client trouvé' })).toBeVisible()
  await search.fill('zzz inconnu')
  await expect(page.getByRole('heading', { name: 'Aucun client trouvé' })).toBeVisible()
  await search.fill('000 101')
  await page.locator('main').getByRole('button', { name: /Mohamed Kammoun/ }).click()

  await page.getByRole('button', { name: 'Supprimer' }).click()
  await expect(page.locator('main').getByText('Mohamed Kammoun')).toHaveCount(0)
  await page.getByRole('status').getByRole('button', { name: 'Annuler' }).click()
  await expect(page.getByRole('heading', { name: '1 client trouvé' })).toBeVisible()

  await page.getByRole('button', { name: 'Verrouiller' }).click()
  await expect(page.getByText('Mohamed Kammoun')).toHaveCount(0)
  await app!.close()

  page = await launch()
  await page.getByLabel('Mot de passe').fill('faux')
  await page.getByRole('button', { name: 'Ouvrir' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByLabel('Mot de passe').fill('tracteur')
  await page.getByRole('button', { name: 'Ouvrir' }).click()
  await expect(page.getByText('Mohamed Kammoun')).toBeVisible()
})

test('backup, delete, restore', async () => {
  const page = await launch()
  await page.getByLabel("Nom de l'entreprise").fill('Société Exemple')
  await page.getByRole('button', { name: 'Commencer' }).click()
  await page.getByRole('button', { name: 'Nouveau client' }).first().click()
  await page.getByLabel('Nom', { exact: true }).fill('Hédi Trabelsi')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('heading', { name: 'Hédi Trabelsi' })).toBeVisible()
  await page.keyboard.press('Escape')

  const usb = mkdtempSync(join(dir, 'clé usb é-'))
  await app!.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
  }, usb)
  await page.getByRole('button', { name: 'Téléphone et sauvegarde' }).click()
  await page.getByRole('button', { name: 'Choisir la clé USB' }).click()
  await page.getByRole('button', { name: 'Sauvegarder maintenant' }).click()
  await expect.poll(() => {
    try {
      return readFileSync(join(usb, 'Sauvegarde clients', 'sauvegarde.json'), 'utf8')
    } catch {
      return ''
    }
  }).toContain('pcId')

  await page.getByRole('button', { name: /^Clients/ }).click()
  await page.locator('main').getByRole('button', { name: /Hédi Trabelsi/ }).click()
  await page.getByRole('button', { name: 'Supprimer' }).click()
  await expect(page.locator('main').getByText('Hédi Trabelsi')).toHaveCount(0)

  await page.getByRole('button', { name: 'Téléphone et sauvegarde' }).click()
  await page.getByRole('button', { name: 'Restaurer une sauvegarde' }).click()
  await page.getByRole('button', { name: 'Choisir la sauvegarde' }).click()
  await page.getByRole('button', { name: /^Clients/ }).click()
  await expect(page.locator('main').getByText('Hédi Trabelsi')).toBeVisible()
})

test('demo, duplicate merge and file import', async () => {
  const page = await launch('--demo')
  await expect(page.locator('main').getByText('Mohamed Kammoun')).toBeVisible()
  const shots = process.env.CP_SHOTS
  if (shots) await page.waitForTimeout(500)
  if (shots) await page.screenshot({ path: join(shots, 'clients.png') })
  await page.locator('main').getByRole('button', { name: /Salem Bouaziz/ }).click()
  if (shots) await page.waitForTimeout(600)
  if (shots) await page.screenshot({ path: join(shots, 'fiche.png') })
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /Reçus du téléphone/ }).click()
  if (shots) await page.waitForTimeout(600)
  if (shots) await page.screenshot({ path: join(shots, 'recus.png') })
  await page.getByRole('button', { name: 'Réunir les fiches' }).click()
  await expect(page.getByText('Est-ce le même client ?')).toHaveCount(0)

  const file = join(dir, 'nouveaux-clients-2026-12-30.clients.json')
  const client = { id: '7f8a4c1e-1f0e-4d55-9d0b-0c2f8a5e6b77', name: 'Taoufik Sellami', phone: '98 000 113', address: 'Sfax', tags: ['Fiat'], createdAt: '2026-12-30T15:20:00Z', photo: readFileSync(photo).toString('base64') }
  writeFileSync(file, JSON.stringify({ format: 'client-portfolio-export', v: 1, clients: [client] }))
  await app!.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, file)
  await page.getByRole('button', { name: 'Téléphone et sauvegarde' }).click()
  if (shots) await page.waitForTimeout(600)
  if (shots) await page.screenshot({ path: join(shots, 'reglages.png') })
  await page.getByRole('button', { name: 'Importer un fichier' }).click()
  await page.getByRole('button', { name: /Reçus du téléphone/ }).click()
  await expect(page.getByText('Taoufik Sellami')).toBeVisible()
})

test('large file: pages, search, company name, password, delete all', async () => {
  const page = await launch()
  await page.getByLabel("Nom de l'entreprise").fill('Société Exmple')
  await page.getByRole('button', { name: 'Commencer' }).click()

  // CP_BIG: another file with 1000 clients and 3 duplicates.
  let file = process.env.CP_BIG
  if (!file) {
    file = join(dir, 'grand.clients.json')
    const picture = readFileSync(photo).toString('base64')
    const clients = Array.from({ length: 1003 }, (_, i) => ({
      id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
      name: `Client ${String(i).padStart(4, '0')}`,
      phone: String(10_000_000 + (i % 1000)),
      address: 'Sfax',
      tags: ['Fiat', `Pièce ${i % 120}`],
      createdAt: '2026-12-30T15:20:00Z',
      photo: i % 10 ? null : picture
    }))
    writeFileSync(file, JSON.stringify({ format: 'client-portfolio-export', v: 1, clients }))
  }
  await app!.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, file)
  const settings = page.getByRole('button', { name: 'Téléphone et sauvegarde' })
  await settings.click()
  const started = Date.now()
  await page.getByRole('button', { name: 'Importer un fichier' }).click()
  await expect(page.getByRole('status')).toContainText('clients ajoutés', { timeout: 45_000 })
  console.log(`import: ${Date.now() - started} ms`)

  await page.getByRole('button', { name: /^Clients/ }).click()
  const cards = page.locator('.card')
  const range = page.locator('.pager-range')
  await expect(cards).toHaveCount(25)
  await expect(range).toHaveText(/^1 à 25 sur 1\s000$/)
  const firstName = await cards.first().textContent()
  await page.getByRole('button', { name: 'Suivant' }).click()
  await expect(range).toHaveText(/^26 à 50 sur/)
  expect(await cards.first().textContent()).not.toBe(firstName)
  await shot(page, 'pages')
  await page.getByRole('button', { name: 'Page 40' }).click()
  await expect(range).toHaveText(/^976 à 1\s000 sur/)
  await expect(page.getByRole('button', { name: 'Suivant' })).toBeDisabled()
  await page.locator('.chip').first().click()
  await expect(range).toHaveText(/^1 à 25 sur/)
  await page.getByLabel('Rechercher un client').fill('introuvable')
  await expect(page.locator('.pager')).toHaveCount(0)

  await settings.click()
  await page.getByRole('button', { name: 'Modifier le nom' }).click()
  await page.getByLabel("Nom de l'entreprise").fill('Société Exemple')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.locator('.brand')).toContainText('Société Exemple')
  await page.getByRole('button', { name: 'Ajouter un mot de passe' }).click()
  await page.getByLabel('Nouveau mot de passe', { exact: true }).fill('tracteur')
  await page.getByLabel('Confirmez le nouveau mot de passe').fill('tracteur')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await page.getByRole('button', { name: 'Verrouiller' }).click()
  await page.getByLabel('Mot de passe').fill('tracteur')
  await page.getByRole('button', { name: 'Ouvrir' }).click()

  await settings.click()
  await page.getByRole('button', { name: 'Tout supprimer…' }).click()
  const confirm = page.getByRole('button', { name: /^Supprimer 1\s003 clients$/ })
  await expect(confirm).toBeDisabled()
  await page.getByLabel(/écrivez SUPPRIMER/).fill('supprimer')
  await shot(page, 'supprimer', true)
  await confirm.click()
  await expect(page.getByRole('status')).toContainText('clients supprimés', { timeout: 30_000 })
  await page.getByRole('status').getByRole('button', { name: 'Annuler' }).click()
  await expect(page.locator('.count')).toHaveText('1000')
  await page.getByRole('button', { name: 'Tout supprimer…' }).click()
  await page.getByLabel(/écrivez SUPPRIMER/).fill('SUPPRIMER')
  await confirm.click()
  await expect(page.locator('.count')).toHaveText('0', { timeout: 30_000 })
  await page.getByRole('button', { name: /^Clients/ }).click()
  await expect(page.getByText('Aucun client pour le moment.', { exact: false })).toBeVisible()
})
