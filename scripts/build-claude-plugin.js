// Build the folder Claude Code installs from the repo-root sources, as real files. A release tag holds this folder and
// nothing else (scripts/tag-claude-plugin.js), and .claude-plugin/marketplace.json installs that tag. The folder holds:
//  - .claude-plugin/plugin.json: the hand-written root manifest, with the version from package.json plus the
//    `--prerelease` id
//  - .claude-plugin/icon.png: the plugin directory's icon, the Kobiton logo (assets/logo.svg) on a white square
//  - README.md, from .claude-plugin/README.md
//  - skills/ without tests (*.test.js) and test fixtures (__fixtures__/)
//  - the top-level commands/*.md (Gemini's commands/automate/*.toml stay out)
//  - the scripts in scripts/ that the commands and the skills' scripts run (the `include` list)
//  - hooks/, from .claude-plugin/hooks/: the hook Claude Code runs. It lives under .claude-plugin/ in the sources so
//    that no other host, which reads the repository root, loads it
//  - copies of .mcp.json and LICENSE
//  - a package.json holding only `"type": "module"`, so Node loads the scripts as ES modules whatever package.json
//    sits in a folder above the install
//
// SKILL.md and command files get `<plugin-root>` written as `${CLAUDE_PLUGIN_ROOT}`, which Claude Code fills in there
// (and only there). The build fails when the README has fewer than README_MIN_WORDS words, when the non-image files
// total more than SIZE_LIMIT bytes, when a shipped file names a `<plugin-root>/<path>` the folder lacks, or when a
// shipped script imports a file the folder lacks.
// Run:
//  node scripts/build-claude-plugin.js [--out <dir>] [--prerelease <id>]   build into <dir> (default dist/claude-plugin)
//  node scripts/build-claude-plugin.js --check                             build into a temporary folder, report, delete it

import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync} from 'node:fs'
import {dirname, extname, isAbsolute, join, relative, resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {parseArgs} from 'node:util'
import {listFiles, syncBundle, findMissingRefs, findMissingImports} from './bundle.js'

export const OUT_DIR = 'dist/claude-plugin'
export const SIZE_LIMIT = 500 * 1024
export const README_MIN_WORDS = 40
const BUILD_COMMAND = 'pnpm run build:claude'
const MANIFEST = '.claude-plugin/plugin.json'
const README_SOURCE = '.claude-plugin/README.md'
const COPIES = ['.mcp.json', 'LICENSE']
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.ico'])
const PACKAGE_JSON = '{\n  "type": "module"\n}\n'
const PLUGIN_ROOT_REF = /(?:<plugin-root>|\$\{CLAUDE_PLUGIN_ROOT\})\/([\w./-]*[\w/])/g
const PRERELEASE_ID = /^[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*$/

const isTestFile = (path) => path.endsWith('.test.js') || path.split('/').includes('__fixtures__')

export function claudePluginRoot(text) {
  return text.split('<plugin-root>').join('${CLAUDE_PLUGIN_ROOT}')
}

const PAIRS = [
  {
    src: 'skills',
    dest: 'skills',
    exclude: isTestFile,
    markdown: (text, path) => (path.endsWith('/SKILL.md') ? claudePluginRoot(text) : text)
  },
  {
    src: 'commands',
    dest: 'commands',
    exclude: (path) => path.includes('/') || !path.endsWith('.md'),
    markdown: claudePluginRoot
  },
  {src: 'scripts', dest: 'scripts', include: ['write-credentials.js', 'profile-file.js', 'doctor.sh', 'cli-lib.sh', 'legacy-cleanup.sh']},
  {src: '.claude-plugin/hooks', dest: 'hooks'},
  {src: '.claude-plugin', dest: '.claude-plugin', include: ['icon.png']}
]

function generatedFiles(rootDir, version, errors) {
  const read = (rel) => {
    if (existsSync(join(rootDir, rel))) return readFileSync(join(rootDir, rel), 'utf8')
    errors.push(`source ${rel} does not exist`)
    return null
  }
  const files = []
  for (const file of COPIES) {
    const content = read(file)
    if (content !== null) files.push({src: file, dest: file, content})
  }
  const manifest = read(MANIFEST)
  if (manifest !== null) {
    try {
      files.push({src: MANIFEST, dest: MANIFEST, content: JSON.stringify({...JSON.parse(manifest), version}, null, 2) + '\n'})
    }
    catch (e) {
      errors.push(`${MANIFEST} is not valid JSON: ${e.message}`)
    }
  }
  const readme = read(README_SOURCE)
  if (readme !== null) {
    files.push({src: README_SOURCE, dest: 'README.md', content: readme})
    const words = readme.split(/\s+/).filter(Boolean).length
    if (words < README_MIN_WORDS) {
      errors.push(`${README_SOURCE} has ${words} words; the plugin directory needs at least ${README_MIN_WORDS}`)
    }
  }
  files.push({src: null, dest: 'package.json', content: PACKAGE_JSON})
  return files
}

// The build empties outDir first: it must be a folder under the repository's dist/, or one outside the repository
// that does not hold it
function outDirError(rootDir, outDir) {
  const within = (child, parent) => {
    const rel = relative(parent, child)
    return !rel.startsWith('..') && !isAbsolute(rel)
  }
  const dist = join(rootDir, 'dist')
  const allowed = within(outDir, rootDir) ? within(outDir, dist) && outDir !== dist : !within(rootDir, outDir)
  return allowed ? null : `${outDir} is not a build folder: give one under dist/ or outside the repository`
}

export function buildClaudePlugin(rootDir, outDir, {prerelease = ''} = {}) {
  const out = resolve(rootDir, outDir)
  const refused = outDirError(resolve(rootDir), out)
  if (refused) return [refused]
  if (prerelease && !PRERELEASE_ID.test(prerelease)) {
    return [`pre-release id ${JSON.stringify(prerelease)} is not dot-separated letters, digits and hyphens, such as beta.1`]
  }

  const errors = []
  const {version} = JSON.parse(readFileSync(join(rootDir, 'package.json'), 'utf8'))
  const generated = generatedFiles(rootDir, prerelease ? `${version}-${prerelease}` : version, errors)

  rmSync(out, {recursive: true, force: true})
  mkdirSync(out, {recursive: true})
  errors.push(...syncBundle(rootDir, {pairs: PAIRS, generated, buildCommand: BUILD_COMMAND, destRoot: out}))

  const files = listFiles(out)
  const size = files
    .filter((f) => !IMAGE_EXTENSIONS.has(extname(f).toLowerCase()))
    .reduce((sum, f) => sum + statSync(join(out, f)).size, 0)
  if (size > SIZE_LIMIT) {
    errors.push(`the plugin's non-image files total ${size} bytes, over the ${SIZE_LIMIT}-byte limit`)
  }

  errors.push(...findMissingRefs(dirname(out), out, files.filter((f) => /\.(md|json)$/.test(f)).map((f) => join(out, f)), {
    pattern: PLUGIN_ROOT_REF,
    shown: '<plugin-root>',
    hint: 'add it to the bundle in scripts/build-claude-plugin.js'
  }))
  errors.push(...findMissingImports(dirname(out), out, files.filter((f) => f.endsWith('.js')).map((f) => join(out, f)), {
    hint: 'add it to the bundle in scripts/build-claude-plugin.js'
  }))

  return errors
}

// CLI runner
const isMainModule = import.meta.url === `file://${process.argv[1]}`
if (isMainModule) {
  const ROOT = resolve(import.meta.dirname, '..')
  const {values} = parseArgs({options: {out: {type: 'string'}, prerelease: {type: 'string', default: ''}, check: {type: 'boolean', default: false}}})
  const out = values.check
    ? join(mkdtempSync(join(tmpdir(), 'claude-plugin-check-')), 'claude-plugin')
    : resolve(values.out ?? join(ROOT, OUT_DIR))
  const errors = buildClaudePlugin(ROOT, out, {prerelease: values.prerelease})
  if (values.check) rmSync(dirname(out), {recursive: true, force: true})

  if (errors.length > 0) {
    for (const msg of errors) console.error(`FAIL: ${msg}`)
    process.exit(1)
  }
  console.log(values.check ? 'The Claude plugin folder builds.' : `Built the Claude plugin folder in ${out}.`)
}
