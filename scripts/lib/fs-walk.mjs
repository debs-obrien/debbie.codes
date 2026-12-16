import { readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Shared recursive file listing for live scripts under scripts/.
 * Returns absolute file paths only (not directory entries).
 *
 * @param {string} dir
 * @param {{ missingOk?: boolean }} [options] When missingOk is true, a missing
 *   or unreadable dir returns [] (matches check-image-budgets / check-no-cloudinary).
 *   When false/omitted, errors propagate (matches check-content / optimize-images).
 * @returns {string[]} Absolute file paths under dir (not directories).
 */
export function walk(dir, options = {}) {
  try {
    return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
      entry.isDirectory() ? walk(join(dir, entry.name), options) : [join(dir, entry.name)],
    )
  }
  catch (err) {
    if (options.missingOk)
      return []
    throw err
  }
}
