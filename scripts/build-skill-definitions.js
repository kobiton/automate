import {readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, realpathSync, statSync} from 'node:fs'
import {dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {dump} from 'js-yaml'

// Skills shipped over MCP Resources. Must match a directory under skills/
// that contains a SKILL.md and has no sibling files — the Phase 1 constraint.
export const MCP_SHIPPED_SKILLS = ['create-test-run']

const SKILL_URI = (name) => `kobiton://skills/${name}/SKILL.md`

function readSkillBody(skillsDir, name) {
  const skillDir = join(skillsDir, name)
  if (!existsSync(skillDir) || !statSync(skillDir).isDirectory()) {
    throw new Error(`skills/${name}/ does not exist`)
  }
  const skillFile = join(skillDir, 'SKILL.md')
  if (!existsSync(skillFile)) {
    throw new Error(`skills/${name}/SKILL.md does not exist`)
  }
  // Phase 1: skills with sibling files (scripts/, references/, templates/) are not yet servable.
  // Guard against accidental inclusion.
  const siblings = readdirSync(skillDir).filter((entry) => entry !== 'SKILL.md')
  if (siblings.length > 0) {
    throw new Error(`skills/${name}/ has sibling files (${siblings.join(', ')}); only single-file skills are shippable today`)
  }
  return readFileSync(skillFile, 'utf8')
}

export function buildSkillDefinitions(rootDir) {
  const skillsDir = join(rootDir, 'skills')
  if (!existsSync(skillsDir)) {
    throw new Error('skills/ directory does not exist')
  }

  const skills = [...MCP_SHIPPED_SKILLS].sort().map((name) => ({
    name,
    uri: SKILL_URI(name),
    mimeType: 'text/markdown',
    text: readSkillBody(skillsDir, name)
  }))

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
