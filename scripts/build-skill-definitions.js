import {readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, realpathSync, statSync} from 'node:fs'
import {dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {dump} from 'js-yaml'

// Skills shipped over MCP Resources. Must match a directory under skills/ that contains a
// SKILL.md. The shipped shape is SKILL.md plus an optional references/ subdirectory of .md
// files; `scripts/`, `templates/`, `bin/` and any non-`.md` file under `references/` are
// rejected at build time.
export const MCP_SHIPPED_SKILLS = ['create-test-run', 'upload-app']

const SKILL_URI = (name) => `kobiton://skills/${name}/SKILL.md`
const REFERENCE_URI = (name, basename) => `kobiton://skills/${name}/references/${basename}`

const REFERENCE_FILENAME = /^[a-z0-9._-]+\.md$/

function readSkillFiles(skillsDir, name) {
  const skillDir = join(skillsDir, name)
  if (!existsSync(skillDir) || !statSync(skillDir).isDirectory()) {
    throw new Error(`skills/${name}/ does not exist`)
  }
  const skillFile = join(skillDir, 'SKILL.md')
  if (!existsSync(skillFile)) {
    throw new Error(`skills/${name}/SKILL.md does not exist`)
  }
  const skillText = readFileSync(skillFile, 'utf8')

  // Only SKILL.md and a single references/ subdirectory are allowed at the skill root.
  // Anything else (scripts/, templates/, bin/, arbitrary files) is rejected — the window
  // is "SKILL.md plus references/*.md", not "anything goes".
  // The types come from the directory listing, so a symlink counts as neither a file nor a folder.
  const siblings = readdirSync(skillDir, {withFileTypes: true}).filter((entry) => entry.name !== 'SKILL.md')
  const references = []
  for (const sibling of siblings) {
    if (sibling.name !== 'references' || !sibling.isDirectory()) {
      throw new Error(`skills/${name}/ has sibling files (${sibling.name}); only SKILL.md and a references/ subdirectory of .md files are shippable today`)
    }
    const referencesDir = join(skillDir, 'references')
    for (const entry of readdirSync(referencesDir, {withFileTypes: true})) {
      const refName = entry.name
      if (!entry.isFile()) {
        throw new Error(`skills/${name}/references/${refName} must be a file; nested directories and symlinks are not shippable`)
      }
      if (!REFERENCE_FILENAME.test(refName)) {
        throw new Error(`skills/${name}/references/${refName} is not a .md file; only lowercase .md files are shippable in references/`)
      }
      references.push({basename: refName, text: readFileSync(join(referencesDir, refName), 'utf8')})
    }
  }
  // Sorted deterministic order so YAML diffs stay stable across platforms.
  references.sort((a, b) => a.basename.localeCompare(b.basename))

  return {skillText, references}
}

export function buildSkillDefinitions(rootDir) {
  const skillsDir = join(rootDir, 'skills')
  if (!existsSync(skillsDir)) {
    throw new Error('skills/ directory does not exist')
  }

  const skills = [...MCP_SHIPPED_SKILLS].sort().map((name) => {
    const {skillText, references} = readSkillFiles(skillsDir, name)
    const files = [
      {uri: SKILL_URI(name), mimeType: 'text/markdown', text: skillText},
      ...references.map((ref) => ({
        uri: REFERENCE_URI(name, ref.basename),
        mimeType: 'text/markdown',
        text: ref.text
      }))
    ]
    return {
      name,
      uri: SKILL_URI(name),
      mimeType: 'text/markdown',
      text: skillText,
      files
    }
  })

  return {combined: {skills}, shippedNames: skills.map((s) => s.name)}
}

// Writes the combined catalog to outputPath and returns it
export function writeSkillDefinitions(rootDir, outputPath) {
  const {combined} = buildSkillDefinitions(rootDir)
  mkdirSync(dirname(outputPath), {recursive: true})
  writeFileSync(outputPath, dump(combined))
  return outputPath
}

// `--out <path>` is resolved against cwd; without it the catalog goes to <root>/dist/
export function resolveOutputPath(args, rootDir, cwd) {
  const index = args.indexOf('--out')
  if (index === -1) {
    return join(rootDir, 'dist', 'skill-definitions.yaml')
  }
  const value = args[index + 1]
  if (!value || value.startsWith('--')) {
    throw new Error('--out requires a path')
  }
  return resolve(cwd, value)
}

// CLI runner — mirrors build-tool-definitions.js so a symlinked prepack invocation still builds
const isMainModule = Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
if (isMainModule) {
  const ROOT = resolve(import.meta.dirname, '..')
  const outputPath = resolveOutputPath(process.argv.slice(2), ROOT, process.cwd())
  writeSkillDefinitions(ROOT, outputPath)

  console.log(`Built ${outputPath}`)
}
