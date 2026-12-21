import {describe, it, expect, beforeEach, afterEach} from 'vitest'
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {buildClaudePlugin, OUT_DIR, README_MIN_WORDS, SIZE_LIMIT} from './build-claude-plugin.js'
import {listFiles} from './bundle.js'

const README = `# automate\n\n${'word '.repeat(README_MIN_WORDS)}\n`
const HOOKS_JSON = JSON.stringify({
  hooks: {PreToolUse: [{matcher: 'Bash', hooks: [{type: 'command', command: 'bash "${CLAUDE_PLUGIN_ROOT}/hooks/check.sh"'}]}]}
})
// Bytes that are not UTF-8 text, so a copy that reads the icon as text changes them
const ICON = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0xfe, 0x00, 0x80])

function setupFixture(root) {
  mkdirSync(join(root, 'skills/run-foo/scripts/__fixtures__'), {recursive: true})
  writeFileSync(join(root, 'skills/run-foo/SKILL.md'), 'Run `bash <plugin-root>/skills/run-foo/scripts/run.sh`.')
  mkdirSync(join(root, 'skills/run-foo/references'))
  writeFileSync(join(root, 'skills/run-foo/references/notes.md'), 'SKILL.md runs `<plugin-root>/skills/run-foo/scripts/run.sh`.')
  writeFileSync(join(root, 'skills/run-foo/scripts/run.sh'), '#!/bin/bash\necho "<plugin-root>"')
  writeFileSync(join(root, 'skills/run-foo/scripts/run.test.js'), '// test, stays out')
  writeFileSync(join(root, 'skills/run-foo/scripts/__fixtures__/page.xml'), '<fixture/>')

  mkdirSync(join(root, 'commands/automate'), {recursive: true})
  writeFileSync(join(root, 'commands/doctor.md'), '---\ndescription: Doctor.\n---\nRun `bash <plugin-root>/scripts/doctor.sh`.')
  writeFileSync(join(root, 'commands/automate/doctor.toml'), 'prompt = "Gemini only"')

  mkdirSync(join(root, 'scripts'))
  for (const file of ['write-credentials.js', 'profile-file.js', 'doctor.sh', 'cli-lib.sh', 'legacy-cleanup.sh', 'validate.js']) {
    writeFileSync(join(root, 'scripts', file), `// ${file}`)
  }
  writeFileSync(join(root, 'skills/run-foo/scripts/poll.js'), "import {loadProfile} from '../../../scripts/profile-file.js'\n")

  writeFileSync(join(root, '.mcp.json'), '{"mcpServers": {}}\n')
  writeFileSync(join(root, 'LICENSE'), 'MIT\n')
  writeFileSync(join(root, 'package.json'), '{"name": "automate", "version": "1.2.3", "devDependencies": {"x": "1.0.0"}}')

  mkdirSync(join(root, '.claude-plugin/hooks'), {recursive: true})
  writeFileSync(join(root, '.claude-plugin/hooks/hooks.json'), HOOKS_JSON)
  writeFileSync(join(root, '.claude-plugin/hooks/check.sh'), '#!/bin/bash\n')
  writeFileSync(join(root, '.claude-plugin/plugin.json'), '{"name": "automate", "version": "0.0.0", "mcpServers": "./.mcp.json"}')
  writeFileSync(join(root, '.claude-plugin/icon.png'), ICON)
  writeFileSync(join(root, '.claude-plugin/marketplace.json'), '{"name": "kobiton"}')
  writeFileSync(join(root, '.claude-plugin/README.md'), README)
}

describe('buildClaudePlugin', () => {
  let dir
  let out

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'build-claude-test-'))
    out = join(dir, OUT_DIR)
    setupFixture(dir)
  })

  afterEach(() => {
    rmSync(dir, {recursive: true, force: true})
  })

  it('writes only the plugin: manifest, icon, README, skills without tests or fixtures, Markdown commands, runtime scripts, hooks, .mcp.json, LICENSE and package.json', () => {
    expect(buildClaudePlugin(dir, out)).toEqual([])
    expect(listFiles(out)).toEqual([
      '.claude-plugin/icon.png',
      '.claude-plugin/plugin.json',
      '.mcp.json',
      'LICENSE',
      'README.md',
      'commands/doctor.md',
      'hooks/check.sh',
      'hooks/hooks.json',
      'package.json',
      'scripts/cli-lib.sh',
      'scripts/doctor.sh',
      'scripts/legacy-cleanup.sh',
      'scripts/profile-file.js',
      'scripts/write-credentials.js',
      'skills/run-foo/SKILL.md',
      'skills/run-foo/references/notes.md',
      'skills/run-foo/scripts/poll.js',
      'skills/run-foo/scripts/run.sh'
    ])
    expect(readFileSync(join(out, 'hooks/hooks.json'), 'utf8')).toBe(HOOKS_JSON)
    expect(readFileSync(join(out, '.claude-plugin/icon.png')).equals(ICON)).toBe(true)
    const read = (path) => readFileSync(join(out, path), 'utf8')
    expect(JSON.parse(read('.claude-plugin/plugin.json'))).toEqual({name: 'automate', version: '1.2.3', mcpServers: './.mcp.json'})
    expect(read('README.md')).toBe(README)
    expect(JSON.parse(read('package.json'))).toEqual({type: 'module'})
    expect(read('.mcp.json')).toBe('{"mcpServers": {}}\n')
    expect(read('LICENSE')).toBe('MIT\n')
  })

  it('writes <plugin-root> as ${CLAUDE_PLUGIN_ROOT} in SKILL.md and commands only', () => {
    buildClaudePlugin(dir, out)
    const read = (path) => readFileSync(join(out, path), 'utf8')
    expect(read('skills/run-foo/SKILL.md')).toBe('Run `bash ${CLAUDE_PLUGIN_ROOT}/skills/run-foo/scripts/run.sh`.')
    expect(read('commands/doctor.md')).toBe('---\ndescription: Doctor.\n---\nRun `bash ${CLAUDE_PLUGIN_ROOT}/scripts/doctor.sh`.')
    expect(read('skills/run-foo/references/notes.md')).toBe('SKILL.md runs `<plugin-root>/skills/run-foo/scripts/run.sh`.')
    expect(read('skills/run-foo/scripts/run.sh')).toBe('#!/bin/bash\necho "<plugin-root>"')
  })

  it('writes a pre-release id into the manifest version, and rejects an id that is not SemVer', () => {
    expect(buildClaudePlugin(dir, out, {prerelease: 'beta.1'})).toEqual([])
    expect(JSON.parse(readFileSync(join(out, '.claude-plugin/plugin.json'), 'utf8')).version).toBe('1.2.3-beta.1')
    expect(buildClaudePlugin(dir, out, {prerelease: 'beta 1'})).toEqual([
      'pre-release id "beta 1" is not dot-separated letters, digits and hyphens, such as beta.1'
    ])
  })

  it('fails when a hook names a script the folder does not ship', () => {
    writeFileSync(join(dir, '.claude-plugin/hooks/hooks.json'), HOOKS_JSON.replace('check.sh', 'missing.sh'))
    expect(buildClaudePlugin(dir, out)).toEqual([
      `${OUT_DIR.split('/').at(-1)}/hooks/hooks.json references <plugin-root>/hooks/missing.sh, which ${OUT_DIR.split('/').at(-1)}/ does not ship — add it to the bundle in scripts/build-claude-plugin.js`
    ])
  })

  it('fails when a shipped script imports a file the folder does not ship', () => {
    writeFileSync(join(dir, 'skills/run-foo/scripts/poll.js'), "import {x} from '../../../scripts/validate.js'\nimport {y} from './missing.js'\n")
    expect(buildClaudePlugin(dir, out)).toEqual([
      `${OUT_DIR.split('/').at(-1)}/skills/run-foo/scripts/poll.js imports ../../../scripts/validate.js, which ${OUT_DIR.split('/').at(-1)}/ does not ship — add it to the bundle in scripts/build-claude-plugin.js`,
      `${OUT_DIR.split('/').at(-1)}/skills/run-foo/scripts/poll.js imports ./missing.js, which ${OUT_DIR.split('/').at(-1)}/ does not ship — add it to the bundle in scripts/build-claude-plugin.js`
    ])
  })

  it('empties the output folder first', () => {
    mkdirSync(join(out, 'commands'), {recursive: true})
    writeFileSync(join(out, 'commands/old.md'), 'stale')
    writeFileSync(join(out, 'extra.json'), '{}')
    expect(buildClaudePlugin(dir, out)).toEqual([])
    expect(existsSync(join(out, 'commands/old.md'))).toBe(false)
    expect(existsSync(join(out, 'extra.json'))).toBe(false)
  })

  it('refuses an output folder that is the repository, holds it, or sits in it outside dist/', () => {
    for (const target of [dir, join(dir, '..'), join(dir, 'skills'), join(dir, 'dist')]) {
      expect(buildClaudePlugin(dir, target)).toEqual([`${target} is not a build folder: give one under dist/ or outside the repository`])
    }
    expect(existsSync(join(dir, 'skills/run-foo/SKILL.md'))).toBe(true)
  })

  it('reports a <plugin-root> path the folder does not ship', () => {
    writeFileSync(join(dir, 'commands/doctor.md'), '---\ndescription: Doctor.\n---\nRun `bash <plugin-root>/scripts/validate.sh`.')
    writeFileSync(join(dir, 'skills/run-foo/references/notes.md'), 'Run `<plugin-root>/scripts/gone.sh`.')
    expect(buildClaudePlugin(dir, out)).toEqual([
      'claude-plugin/commands/doctor.md references <plugin-root>/scripts/validate.sh, which claude-plugin/ does not ship — add it to the bundle in scripts/build-claude-plugin.js',
      'claude-plugin/skills/run-foo/references/notes.md references <plugin-root>/scripts/gone.sh, which claude-plugin/ does not ship — add it to the bundle in scripts/build-claude-plugin.js'
    ])
  })

  it('fails over the size limit for non-image files only', () => {
    writeFileSync(join(dir, 'skills/run-foo/logo.png'), Buffer.alloc(SIZE_LIMIT + 1))
    expect(buildClaudePlugin(dir, out)).toEqual([])
    writeFileSync(join(dir, 'skills/run-foo/big.md'), 'x'.repeat(SIZE_LIMIT))
    expect(buildClaudePlugin(dir, out)).toEqual([
      expect.stringMatching(new RegExp(`^the plugin's non-image files total \\d+ bytes, over the ${SIZE_LIMIT}-byte limit$`))
    ])
  })

  it('reports missing sources and a README too short for the plugin directory', () => {
    rmSync(join(dir, '.claude-plugin/plugin.json'))
    rmSync(join(dir, 'LICENSE'))
    writeFileSync(join(dir, '.claude-plugin/README.md'), '# automate\n\nTest devices.\n')
    expect(buildClaudePlugin(dir, out)).toEqual([
      'source LICENSE does not exist',
      'source .claude-plugin/plugin.json does not exist',
      `.claude-plugin/README.md has 4 words; the plugin directory needs at least ${README_MIN_WORDS}`
    ])
  })
})
