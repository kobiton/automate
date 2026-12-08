// Build the .codex/ plugin bundle from the repo-root sources, as real files (not symlinks).
//
// Codex CLI's plugin installer (openai/codex `core-plugins/src/store.rs` `copy_dir_recursive`) silently skips symlinks,
// so the .codex/ subtrees must be real directories with real files for the Codex install path to expose skills, brand
// assets and the scripts the setup and doctor skills run.
//
// Tracked upstream at https://github.com/openai/codex/issues/11314 - when that lands and is widely rolled out, the
// mirrored part of this script can be replaced with symlinks again.
//
// Source of truth lives at the repo root; the .codex/ counterparts are derived and kept in sync by this script:
//  - PAIRS mirror skills/, assets/ and the runtime scripts in scripts/ (the `include` list; validate.js and friends
//    are dev-only tooling). Markdown gets `${CLAUDE_PLUGIN_ROOT}` replaced by `<plugin-root>`: Codex does not fill in
//    the variable, and the text tells the agent what `<plugin-root>` means.
//  - Each top-level commands/<name>.md is rendered as the Codex skill .codex/skills/<name>/SKILL.md. Codex has no
//    plugin slash commands, and it drops a command it converts itself once the result is over 4,000 bytes, so the
//    setup and doctor flows reach Codex users as the plugin skills `automate:setup` and `automate:doctor`.
//  - .codex/package.json marks the bundle's .js files as ES modules. An installed Codex plugin has no repo package.json
//    above it, and Node versions without module-syntax detection would otherwise load them as CommonJS.
//  - Every `<plugin-root>/<path>` a Codex skill names must exist under .codex/. A script a command step runs that is
//    missing from the `scripts` include fails here.
//
// .codex/.codex-plugin/plugin.json and .codex/.mcp.json are hand-written and left alone.
// Run in:
//  --write mode to refresh them
//  --check mode (used by validate / CI) to fail if they drift

import {existsSync, readdirSync, readFileSync} from 'node:fs'
import {join, resolve, basename} from 'node:path'
import {load, dump} from 'js-yaml'
import {listFiles, syncBundle, findMissingRefs} from './bundle.js'

const BUILD_COMMAND = 'pnpm run build:codex'

export function pluginRootPlaceholder(text) {
  return text.split('${CLAUDE_PLUGIN_ROOT}').join('<plugin-root>')
}

const PAIRS = [
  {src: 'skills', dest: '.codex/skills', markdown: pluginRootPlaceholder},
  {src: 'assets', dest: '.codex/assets'},
  {src: 'scripts', dest: '.codex/scripts', include: ['write-credentials.js', 'doctor.sh', 'legacy-cleanup.sh']}
]

const COMMANDS_DIR = 'commands'
const CODEX_SKILLS_DIR = '.codex/skills'
const CODEX_PACKAGE_JSON = {dest: '.codex/package.json', content: '{\n  "type": "module"\n}\n'}
const PLUGIN_ROOT_REF = /(?:<plugin-root>|\$\{CLAUDE_PLUGIN_ROOT\})\/([\w./-]*[\w/])/g

// Render a commands/<name>.md slash command as a Codex skill: frontmatter reduced to the `name` and `description`
// a skill needs (Codex ignores `allowed-tools`), the body kept verbatim except that `${CLAUDE_PLUGIN_ROOT}` becomes
// `<plugin-root>` and the file's own path, `<plugin-root>/commands/<name>.md`, becomes
// `<plugin-root>/skills/<name>/SKILL.md` so `<plugin-root>` still resolves.
export function renderCommandSkill(source, name) {
  // The output is always LF, whatever line endings the checkout gave the source.
  const text = source.replace(/\r\n/g, '\n')
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text)
  if (!match) {
    throw new Error('has no frontmatter')
  }
  const frontmatter = load(match[1]) ?? {}
  if (typeof frontmatter.description !== 'string' || frontmatter.description.trim() === '') {
    throw new Error('frontmatter has no description')
  }
  if (frontmatter.name !== undefined && frontmatter.name !== name) {
    throw new Error(`frontmatter name "${frontmatter.name}" does not match the file name "${name}"`)
  }
  const body = pluginRootPlaceholder(text.slice(match[0].length).replace(/^\n+/, ''))
    .split(`<plugin-root>/${COMMANDS_DIR}/${name}.md`).join(`<plugin-root>/skills/${name}/SKILL.md`)
  const header = dump({name, description: frontmatter.description}, {lineWidth: -1})
  const banner = `<!-- Generated from ${COMMANDS_DIR}/${name}.md by scripts/sync-codex-artifacts.js. Edit that file, then run \`${BUILD_COMMAND}\`. -->`
  return `---\n${header}---\n\n${banner}\n\n${body}`
}

// Files this script writes into .codex/ that are not mirrored copies: one skill per top-level commands/*.md, plus
// .codex/package.json. Returns {files: [{src, dest, content}], errors}.
function generatedFiles(rootDir) {
  const files = []
  const errors = []
  const commandsPath = join(rootDir, COMMANDS_DIR)
  if (!existsSync(commandsPath)) {
    errors.push(`source ${COMMANDS_DIR} does not exist`)
  }
  else {
    const commandFiles = readdirSync(commandsPath, {withFileTypes: true})
      .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
      .map((entry) => entry.name)
      .sort()
    for (const file of commandFiles) {
      const name = basename(file, '.md')
      const src = `${COMMANDS_DIR}/${file}`
      const dest = `${CODEX_SKILLS_DIR}/${name}/SKILL.md`
      if (existsSync(join(rootDir, 'skills', name))) {
        errors.push(`${src} renders to ${dest}, but skills/${name}/ already exists — rename the command or the skill`)
        continue
      }
      try {
        files.push({src, dest, content: renderCommandSkill(readFileSync(join(rootDir, src), 'utf8'), name)})
      }
      catch (err) {
        errors.push(`${src} ${err.message}`)
      }
    }
  }
  files.push({src: null, ...CODEX_PACKAGE_JSON})
  return {files, errors}
}

// Every `<plugin-root>/<path>` in a Codex skill's Markdown must exist under .codex/ — otherwise the step that runs it
// fails on a Codex install.
export function findMissingPluginRootRefs(rootDir) {
  const skillsDir = join(rootDir, CODEX_SKILLS_DIR)
  const files = existsSync(skillsDir) ? listFiles(skillsDir).filter((f) => f.endsWith('.md')).map((f) => join(skillsDir, f)) : []
  return findMissingRefs(rootDir, join(rootDir, '.codex'), files, {
    pattern: PLUGIN_ROOT_REF,
    shown: '<plugin-root>',
    hint: 'add it to the Codex mirror in scripts/sync-codex-artifacts.js'
  })
}

export function syncCodexArtifacts(rootDir, {check = false} = {}) {
  const {files: generated, errors} = generatedFiles(rootDir)
  errors.push(...syncBundle(rootDir, {pairs: PAIRS, generated, check, buildCommand: BUILD_COMMAND}))
  errors.push(...findMissingPluginRootRefs(rootDir))
  return errors
}

// CLI runner
const isMainModule = import.meta.url === `file://${process.argv[1]}`
if (isMainModule) {
  const ROOT = resolve(import.meta.dirname, '..')
  const check = process.argv.includes('--check')
  const errors = syncCodexArtifacts(ROOT, {check})

  if (errors.length > 0) {
    for (const msg of errors) console.error(`FAIL: ${msg}`)
    process.exit(1)
  }

  if (check) {
    console.log('.codex/ is in sync with source.')
  }
  else {
    for (const {src, dest} of PAIRS) console.log(`Synced ${src} → ${dest}`)
    for (const {src, dest} of generatedFiles(ROOT).files) console.log(`Generated ${dest}${src ? ` from ${src}` : ''}`)
  }
}
