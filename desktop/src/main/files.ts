import { closeSync, fsyncSync, openSync, renameSync, rmSync, writeFileSync } from 'node:fs'

/** Readers never see a half-written file: temp file, fsync, rename. */
export function writeFileSafe(path: string, data: string | Uint8Array): void {
  const temp = `${path}.tmp`
  try {
    const fd = openSync(temp, 'w')
    try {
      writeFileSync(fd, data)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    renameSync(temp, path)
  } catch (error) {
    rmSync(temp, { force: true })
    throw error
  }
}
