// Build plugins/automate/, the folder Claude Code installs, from the repo-root sources as real files.
//
// .claude-plugin/marketplace.json points its plugin entry at this folder, so a Claude Code install gets the plugin
// and nothing else: no dependencies or lockfile, no tests, fixtures or contributor docs. It holds:
//  - skills/ without tests (*.test.js) and test fixtures (__fixtures__/)
//  - the top-level commands/*.md (Gemini's commands/automate/*.toml stay out)
//  - the scripts in scripts/ that the commands run (the `include` list)
//  - copies of .mcp.json and LICENSE
//  - a package.json holding only `"type": "module"`, so Node loads the scripts as ES modules whatever package.json
//    sits in a folder above the install
// .claude-plugin/plugin.json inside it is hand-written and left alone.
//
// SKILL.md and command files get `<plugin-root>` written as `${CLAUDE_PLUGIN_ROOT}`, which Claude Code fills in there
// (and only there). The build fails when the folder holds a file it does not generate, when its non-image files total
// more than SIZE_LIMIT bytes, or when a shipped file names a `<plugin-root>/<path>` the folder lacks.
// Run in:
//  --write mode to refresh it
//  --check mode (used by validate / CI) to fail if it drifts

import {existsSync, readFileSync, rmSync, statSync} from 'node:fs'
import {join, resolve, extname} from 'node:path'
import {listFiles, syncBundle, findMissingRefs} from './bundle.js'

export const PLUGIN_DIR = 'plugins/automate'
export const SIZE_LIMIT = 500 * 1024
const BUILD_COMMAND = 'pnpm run build:claude'
const MANIFEST = '.claude-plugin/plugin.json'
const COPIES = ['.mcp.json', 'LICENSE']
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.ico'])
const PACKAGE_JSON = '{\n  "type": "module"\n}\n'
const PLUGIN_ROOT_REF = /(?:<plugin-root>|\$\{CLAUDE_PLUGIN_ROOT\})\/([\w./-]*[\w/])/g

const isTestFile = (path) => path.endsWith('.test.js') || path.split('/').includes('__fixtures__')

export function claudePluginRoot(text) {
  return text.split('<plugin-root>').join('${CLAUDE_PLUGIN_ROOT}')
}

const PAIRS = [
  {
    src: 'skills',
    dest: `${PLUGIN_DIR}/skills`,
    exclude: isTestFile,
    markdown: (text, path) => (path.endsWith('/SKILL.md') ? claudePluginRoot(text) : text)
  },
  {
    src: 'commands',
    dest: `${PLUGIN_DIR}/commands`,
    exclude: (path) => path.includes('/') || !path.endsWith('.md'),
    markdown: claudePluginRoot
  },
  {src: 'scripts', dest: `${PLUGIN_DIR}/scripts`, include: ['write-credentials.js', 'doctor.sh', 'legacy-cleanup.sh']}
]

function generatedFiles(rootDir) {
  const files = []
  const errors = []
  for (const file of COPIES) {
    if (existsSync(join(rootDir, file))) {
      files.push({src: file, dest: `${PLUGIN_DIR}/${file}`, content: readFileSync(join(rootDir, file), 'utf8'), origin: file})
    }
    else {
      errors.push(`source ${file} does not exist`)
    }
  }
  files.push({src: null, dest: `${PLUGIN_DIR}/package.json`, content: PACKAGE_JSON, origin: 'its generated content'})
  return {files, errors}
}

// Files in the folder that the build neither generates nor leaves alone, as folder-relative paths
function strayFiles(bundleDir) {
  const owned = new Set([MANIFEST, ...COPIES, 'package.json'])
  const pairRoots = PAIRS.map(({dest}) => `${dest.slice(PLUGIN_DIR.length + 1)}/`)
  return listFiles(bundleDir).filter((f) => !owned.has(f) && !pairRoots.some((root) => f.startsWith(root)))
}

export function buildClaudePlugin(rootDir, {check = false} = {}) {
  const bundleDir = join(rootDir, PLUGIN_DIR)
  const {files: generated, errors} = generatedFiles(rootDir)

  if (!existsSync(join(bundleDir, MANIFEST))) {
    errors.push(`${PLUGIN_DIR}/${MANIFEST} is missing — it is hand-written, not generated`)
  }

  errors.push(...syncBundle(rootDir, {pairs: PAIRS, generated, check, buildCommand: BUILD_COMMAND}))

  if (existsSync(bundleDir)) {
    for (const stray of strayFiles(bundleDir)) {
      if (check) {
        errors.push(`${PLUGIN_DIR}/${stray} is not part of the plugin — run \`${BUILD_COMMAND}\`, or add it to scripts/build-claude-plugin.js`)
      }
      else {
        rmSync(join(bundleDir, stray))
      }
    }

    const files = listFiles(bundleDir)
    const size = files
      .filter((f) => !IMAGE_EXTENSIONS.has(extname(f).toLowerCase()))
      .reduce((sum, f) => sum + statSync(join(bundleDir, f)).size, 0)
    if (size > SIZE_LIMIT) {
      errors.push(`${PLUGIN_DIR}/ non-image files total ${size} bytes, over the ${SIZE_LIMIT}-byte limit`)
    }

    errors.push(...findMissingRefs(rootDir, bundleDir, files.filter((f) => /\.(md|json)$/.test(f)).map((f) => join(bundleDir, f)), {
      pattern: PLUGIN_ROOT_REF,
      shown: '<plugin-root>',
      hint: 'add it to the bundle in scripts/build-claude-plugin.js'
    }))
  }

  return errors
}

// CLI runner
const isMainModule = import.meta.url === `file://${process.argv[1]}`
if (isMainModule) {
  const ROOT = resolve(import.meta.dirname, '..')
  const check = process.argv.includes('--check')
  const errors = buildClaudePlugin(ROOT, {check})

  if (errors.length > 0) {
    for (const msg of errors) console.error(`FAIL: ${msg}`)
    process.exit(1)
  }

  if (check) {
    console.log(`${PLUGIN_DIR}/ is in sync with source.`)
  }
  else {
    for (const {src, dest} of PAIRS) console.log(`Synced ${src} → ${dest}`)
    for (const file of COPIES) console.log(`Copied ${file} → ${PLUGIN_DIR}/${file}`)
  }
}
