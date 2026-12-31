# Fichier Clients (PC)

Electron, React and TypeScript. SQLite comes from Node (`node:sqlite`), so there is no native module to compile.

## Try it

Get the installer from the latest successful run of the "Application PC" workflow on GitHub
(Actions tab, "Artifacts"). To update, run the new installer over the old version; the data stays. It is not signed, so Windows shows a SmartScreen warning:
"Informations complémentaires", then "Exécuter quand même".

On the first screen, "Essayer avec des clients fictifs" opens a demo with made-up clients.
It uses a separate folder that is wiped each time.

From the source, with Node 22.13 or later:

```sh
cd desktop
npm install
npx install-electron
npm run dev              # or: npm run dev -- -- --demo
```

## Commands

| Command | Does |
|---|---|
| `npm test` | Storage, search, sync and backup tests |
| `npm run e2e` | Drives the real app |
| `npm run typecheck` | Type check |
| `npm run dist:win` | Windows installer in `release/` (on Windows) |

## Where the data is

`%APPDATA%\Fichier Clients\data`: `clients.db`, `photos\` and `password.json`.
Uninstalling keeps it.

- The password locks the window. It does **not** encrypt the files: someone with access to the
  Windows account or the USB drive can read them.
- The company name and the password can be changed in "Téléphone et sauvegarde".
- Forgotten password: close the app from the tray icon, delete `password.json`, open the app again.
- Before a restore, the current data is copied next to it, in `data-avant-restauration-…`.
- "Supprimer tous les clients" first copies the data in `data-avant-suppression-…`, which
  "Restaurer une sauvegarde" accepts. Delete these folders by hand when they are no longer needed.
- The daily USB copy is skipped while there are no clients, so that it keeps the last good copy.
- The USB copy keeps the last 14 days, including photos of clients deleted since.

## Good to know

- Closing the window keeps the app in the tray, so the phone can still send clients.
  It also starts with Windows. "Quitter" in the tray menu really stops it.
- The installer opens the firewall for this app, for the local network only.
- `src/shared/features.ts` switches off the password, duplicate merge, USB backup or USB import.
