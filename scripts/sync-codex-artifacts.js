// Build the .codex/ plugin bundle from the repo-root sources, as real files (not symlinks).
//
// Codex CLI's plugin installer (openai/codex `core-plugins/src/store.rs` `copy_dir_recursive`) silently skips symlinks,
// so the .codex/ subtrees must be real directories with real files for the Codex install path to expose skills, brand
// assets, the scripts the bundled hook and the setup skill run, and the hook manifest itself.
//
// Tracked upstream at https://github.com/openai/codex/issues/11314 - when that lands and is widely rolled out, the
// mirrored part of this script can be replaced with symlinks again.
//
// Source of truth lives at the repo root; the .codex/ counterparts are derived and kept in sync by this script:
//  - PAIRS mirror skills/, assets/, scripts/ and hooks/. An entry may set `include: ['<rel>', ...]` to mirror only
//    specific files — used for scripts/, where only the runtime scripts ship with the Codex plugin while validate.js
//    and friends are dev-only tooling.
//  - Each top-level commands/<name>.md is rendered as the Codex skill .codex/skills/<name>/SKILL.md. Codex has no
//    plugin slash commands, and it drops a command it converts itself once the result is over 4,000 bytes, so the
//    setup and doctor flows reach Codex users as the plugin skills `automate:setup` and `automate:doctor`.
//  - .codex/package.json marks the bundle's .js files as ES modules. An installed Codex plugin has no repo package.json
//    above it, and Node versions without module-syntax detection would otherwise load them as CommonJS.
//  - Every `<plugin-root>/<path>` a Codex skill names, and every `${CLAUDE_PLUGIN_ROOT}/<path>` the Codex hook runs, must
//    exist under .codex/. A script a command step runs that is missing from the `scripts` include fails here.
//
// .codex/.codex-plugin/plugin.json and .codex/.mcp.json are hand-written and left alone.
// Run in:
//  --write mode to refresh them
//  --check mode (used by validate / CI) to fail if they drift

import {existsSync, lstatSync, rmSync, cpSync, copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync} from 'node:fs'
import {join, resolve, relative, dirname, basename, sep} from 'node:path'
import {load, dump} from 'js-yaml'

const PAIRS = [
  {src: 'skills', dest: '.codex/skills'},
  {src: 'assets', dest: '.codex/assets'},
  {src: 'scripts', dest: '.codex/scripts', include: ['install-cli.sh', 'write-credentials.js']},
  {src: 'hooks', dest: '.codex/hooks'}
]

const COMMANDS_DIR = 'commands'
const CODEX_SKILLS_DIR = '.codex/skills'
const CODEX_HOOKS_FILE = '.codex/hooks/hooks.json'
const CODEX_PACKAGE_JSON = {dest: '.codex/package.json', content: '{\n  "type": "module"\n}\n'}
const PLUGIN_ROOT_REF = /(?:<plugin-root>|\$\{CLAUDE_PLUGIN_ROOT\})\/([\w./-]*[\w/])/g

function toPosix(path) {
  return path.split(sep).join('/')
}

function listFiles(root, include) {
  const out = []
  function walk(dir) {
    for (const entry of readdirSync(dir, {withFileTypes: true})) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      }
      else if (entry.isFile()) {
        out.push(relative(root, full))
      }
      else if (entry.isSymbolicLink()) {
        // Resolve symlink; if it points at a file, include it.
        const stat = statSync(full, {throwIfNoEntry: false})
        if (stat?.isFile()) {
          out.push(relative(root, full))
        }
      }
    }
  }
  walk(root)
  let files = out.sort()
  if (include) {
    const allowed = new Set(include)
    files = files.filter((f) => allowed.has(f))
  }
  return files
}

// `ignore` lists dest-relative paths this script generates into the destination (see generatedFiles), so the compare
// neither reports them as stale nor expects a source for them.
function compareTrees(srcRoot, destRoot, include, ignore = []) {
  const skip = new Set(ignore)
  const srcFiles = listFiles(srcRoot, include)
  const destFiles = listFiles(destRoot).filter((f) => !skip.has(toPosix(f)))

  const missing = srcFiles.filter((f) => !destFiles.includes(f))
  const extra = destFiles.filter((f) => !srcFiles.includes(f))
  const differing = []
  for (const f of srcFiles) {
    if (!destFiles.includes(f)) continue
    const a = readFileSync(join(srcRoot, f))
    const b = readFileSync(join(destRoot, f))
    if (!a.equals(b)) {
      differing.push(f)
    }
  }
  return {missing, extra, differing}
}

// Render a commands/<name>.md slash command as a Codex skill: frontmatter reduced to the `name` and `description`
// a skill needs (Codex ignores `allowed-tools`), the body kept verbatim except that the file's own path,
// `<plugin-root>/commands/<name>.md`, becomes `<plugin-root>/skills/<name>/SKILL.md` so `<plugin-root>` still resolves.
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
  const body = text.slice(match[0].length).replace(/^\n+/, '')
    .split(`<plugin-root>/${COMMANDS_DIR}/${name}.md`).join(`<plugin-root>/skills/${name}/SKILL.md`)
  const header = dump({name, description: frontmatter.description}, {lineWidth: -1})
  const banner = `<!-- Generated from ${COMMANDS_DIR}/${name}.md by scripts/sync-codex-artifacts.js. Edit that file, then run \`pnpm run build:codex\`. -->`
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

function filesUnder(dir, extension) {
  if (!existsSync(dir)) return []
  return listFiles(dir).filter((f) => f.endsWith(extension)).map((f) => join(dir, f))
}

// Every `<plugin-root>/<path>` in a Codex skill's Markdown and every `${CLAUDE_PLUGIN_ROOT}/<path>` in the Codex hook
// must exist under .codex/ — otherwise the step that runs it fails on a Codex install.
export function findMissingPluginRootRefs(rootDir) {
  const codexRoot = join(rootDir, '.codex')
  const scanned = [...filesUnder(join(rootDir, CODEX_SKILLS_DIR), '.md')]
  if (existsSync(join(rootDir, CODEX_HOOKS_FILE))) scanned.push(join(rootDir, CODEX_HOOKS_FILE))

  const errors = []
  for (const file of scanned) {
    const seen = new Set()
    for (const [, ref] of readFileSync(file, 'utf8').matchAll(PLUGIN_ROOT_REF)) {
      if (seen.has(ref)) continue
      seen.add(ref)
      if (!existsSync(join(codexRoot, ref))) {
        errors.push(`${toPosix(relative(rootDir, file))} references <plugin-root>/${ref}, which .codex/ does not ship — add it to the Codex mirror in scripts/sync-codex-artifacts.js`)
      }
    }
  }
  return errors
}

export function syncCodexArtifacts(rootDir, {check = false} = {}) {
  const {files: generated, errors} = generatedFiles(rootDir)

  for (const {src, dest, include} of PAIRS) {
    const srcPath = join(rootDir, src)
    const destPath = join(rootDir, dest)
    const ignore = generated.filter((g) => g.dest.startsWith(`${dest}/`)).map((g) => g.dest.slice(dest.length + 1))

    if (!existsSync(srcPath)) {
      errors.push(`source ${src} does not exist`)
      continue
    }

    if (include) {
      let badInclude = false
      for (const rel of include) {
        if (!existsSync(join(srcPath, rel))) {
          errors.push(`source ${src}/${rel} listed in include but does not exist`)
          badInclude = true
        }
      }
      if (badInclude) continue
    }

    if (check) {
      const destStat = lstatSync(destPath, {throwIfNoEntry: false})
      if (!destStat) {
        errors.push(`${dest} missing — run \`pnpm run build:codex\``)
        continue
      }
      if (destStat.isSymbolicLink()) {
        errors.push(`${dest} is a symlink, expected a real directory — run \`pnpm run build:codex\``)
        continue
      }
      if (!destStat.isDirectory()) {
        errors.push(`${dest} is not a directory`)
        continue
      }
      const {missing, extra, differing} = compareTrees(srcPath, destPath, include, ignore)
      for (const f of missing) errors.push(`${dest}/${f} missing (out of sync with ${src}/${f})`)
      for (const f of extra) errors.push(`${dest}/${f} is stale (no matching file in ${src}/)`)
      for (const f of differing) errors.push(`${dest}/${f} differs from ${src}/${f}`)
    }
    else {
      const destStat = lstatSync(destPath, {throwIfNoEntry: false})
      if (destStat) {
        rmSync(destPath, {recursive: true, force: true})
      }
      if (include) {
        mkdirSync(destPath, {recursive: true})
        for (const rel of include) {
          const target = join(destPath, rel)
          mkdirSync(dirname(target), {recursive: true})
          copyFileSync(join(srcPath, rel), target)
        }
      }
      else {
        cpSync(srcPath, destPath, {recursive: true, dereference: true})
      }
    }
  }

  for (const {src, dest, content} of generated) {
    const destPath = join(rootDir, dest)
    if (check) {
      if (!existsSync(destPath)) {
        errors.push(`${dest} missing — run \`pnpm run build:codex\``)
      }
      // Compare as LF: a checkout that converts line endings must not read as drift.
      else if (readFileSync(destPath, 'utf8').replace(/\r\n/g, '\n') !== content) {
        errors.push(`${dest} differs from ${src ? `the render of ${src}` : 'its generated content'} — run \`pnpm run build:codex\``)
      }
    }
    else {
      mkdirSync(dirname(destPath), {recursive: true})
      writeFileSync(destPath, content)
    }
  }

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
