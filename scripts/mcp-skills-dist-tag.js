import {readFileSync, realpathSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {distTagFor} from './mcp-tools-dist-tag.js'

// CLI runner: prints the dist-tag for packages/mcp-skills on the ref in GITHUB_REF.
// Shares the `distTagFor` logic with the mcp-tools dist-tag script so the two
// workflows resolve tags identically.
const isMainModule = Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
if (isMainModule) {
  const ROOT = resolve(import.meta.dirname, '..')
  const {version} = JSON.parse(readFileSync(join(ROOT, 'packages', 'mcp-skills', 'package.json'), 'utf8'))
  try {
    console.log(distTagFor(version, process.env.GITHUB_REF))
  }
  catch (err) {
    console.error(err.message)
    process.exit(1)
  }
}
