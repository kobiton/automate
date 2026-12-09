import {describe, it, expect, beforeEach, afterEach} from 'vitest'
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {buildClaudePlugin, PLUGIN_DIR, SIZE_LIMIT} from './build-claude-plugin.js'

const MANIFEST = `${PLUGIN_DIR}/.claude-plugin/plugin.json`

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
  for (const file of ['write-credentials.js', 'doctor.sh', 'legacy-cleanup.sh', 'validate.js']) {
    writeFileSync(join(root, 'scripts', file), `// ${file}`)
  }

  writeFileSync(join(root, '.mcp.json'), '{"mcpServers": {}}\n')
  writeFileSync(join(root, 'LICENSE'), 'MIT\n')
  writeFileSync(join(root, 'package.json'), '{}')

  mkdirSync(join(root, `${PLUGIN_DIR}/.claude-plugin`), {recursive: true})
  writeFileSync(join(root, MANIFEST), '{"name": "automate"}')
}

describe('buildClaudePlugin', () => {
  let dir

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'build-claude-test-'))
    setupFixture(dir)
  })

  afterEach(() => {
    rmSync(dir, {recursive: true, force: true})
  })

  it('writes only the plugin: skills without tests or fixtures, Markdown commands, runtime scripts, .mcp.json, LICENSE and package.json', () => {
    expect(buildClaudePlugin(dir)).toEqual([])
    const has = (path) => existsSync(join(dir, PLUGIN_DIR, path))
    const read = (path) => readFileSync(join(dir, PLUGIN_DIR, path), 'utf8')

    expect(has('skills/run-foo/scripts/run.sh')).toBe(true)
    expect(has('skills/run-foo/scripts/run.test.js')).toBe(false)
    expect(has('skills/run-foo/scripts/__fixtures__')).toBe(false)
    expect(has('commands/automate')).toBe(false)
    expect(has('scripts/doctor.sh')).toBe(true)
    expect(has('scripts/legacy-cleanup.sh')).toBe(true)
    expect(has('scripts/write-credentials.js')).toBe(true)
    expect(has('scripts/validate.js')).toBe(false)
    expect(JSON.parse(read('package.json'))).toEqual({type: 'module'})
    expect(readFileSync(join(dir, PLUGIN_DIR, '.mcp.json'), 'utf8')).toBe('{"mcpServers": {}}\n')
    expect(readFileSync(join(dir, PLUGIN_DIR, 'LICENSE'), 'utf8')).toBe('MIT\n')
    expect(readFileSync(join(dir, MANIFEST), 'utf8')).toBe('{"name": "automate"}')
  })

  it('writes <plugin-root> as ${CLAUDE_PLUGIN_ROOT} in SKILL.md and commands only', () => {
    buildClaudePlugin(dir)
    const read = (path) => readFileSync(join(dir, PLUGIN_DIR, path), 'utf8')
    expect(read('skills/run-foo/SKILL.md')).toBe('Run `bash ${CLAUDE_PLUGIN_ROOT}/skills/run-foo/scripts/run.sh`.')
    expect(read('commands/doctor.md')).toBe('---\ndescription: Doctor.\n---\nRun `bash ${CLAUDE_PLUGIN_ROOT}/scripts/doctor.sh`.')
    expect(read('skills/run-foo/references/notes.md')).toBe('SKILL.md runs `<plugin-root>/skills/run-foo/scripts/run.sh`.')
    expect(read('skills/run-foo/scripts/run.sh')).toBe('#!/bin/bash\necho "<plugin-root>"')
  })

  it('passes check mode right after a build', () => {
    buildClaudePlugin(dir)
    expect(buildClaudePlugin(dir, {check: true})).toEqual([])
  })

  it('reports drift, missing and stale files in check mode', () => {
    buildClaudePlugin(dir)
    writeFileSync(join(dir, PLUGIN_DIR, 'skills/run-foo/SKILL.md'), 'edited by hand')
    writeFileSync(join(dir, 'skills/run-foo/NEW.md'), 'new')
    writeFileSync(join(dir, PLUGIN_DIR, 'commands/old.md'), 'stale')
    writeFileSync(join(dir, '.mcp.json'), '{"changed": true}\n')
    expect(buildClaudePlugin(dir, {check: true})).toEqual([
      `${PLUGIN_DIR}/skills/run-foo/NEW.md missing (out of sync with skills/run-foo/NEW.md)`,
      `${PLUGIN_DIR}/skills/run-foo/SKILL.md differs from skills/run-foo/SKILL.md`,
      `${PLUGIN_DIR}/commands/old.md is stale (no matching file in commands/)`,
      `${PLUGIN_DIR}/.mcp.json differs from .mcp.json — run \`pnpm run build:claude\``
    ])
  })

  it('reports a file the build does not own and an edited package.json in check mode, and fixes both in write mode', () => {
    buildClaudePlugin(dir)
    writeFileSync(join(dir, PLUGIN_DIR, 'package.json'), '{"type": "module", "dependencies": {"x": "1.0.0"}}\n')
    writeFileSync(join(dir, PLUGIN_DIR, '.claude-plugin/extra.json'), '{}')
    expect(buildClaudePlugin(dir, {check: true})).toEqual([
      `${PLUGIN_DIR}/package.json differs from its generated content — run \`pnpm run build:claude\``,
      `${PLUGIN_DIR}/.claude-plugin/extra.json is not part of the plugin — run \`pnpm run build:claude\`, or add it to scripts/build-claude-plugin.js`
    ])
    expect(buildClaudePlugin(dir)).toEqual([])
    expect(JSON.parse(readFileSync(join(dir, PLUGIN_DIR, 'package.json'), 'utf8'))).toEqual({type: 'module'})
    expect(existsSync(join(dir, PLUGIN_DIR, '.claude-plugin/extra.json'))).toBe(false)
    expect(existsSync(join(dir, MANIFEST))).toBe(true)
  })

  it('reports a <plugin-root> path the folder does not ship', () => {
    writeFileSync(join(dir, 'commands/doctor.md'), '---\ndescription: Doctor.\n---\nRun `bash <plugin-root>/scripts/validate.sh`.')
    writeFileSync(join(dir, 'skills/run-foo/references/notes.md'), 'Run `<plugin-root>/scripts/gone.sh`.')
    expect(buildClaudePlugin(dir)).toEqual([
      `${PLUGIN_DIR}/commands/doctor.md references <plugin-root>/scripts/validate.sh, which ${PLUGIN_DIR}/ does not ship — add it to the bundle in scripts/build-claude-plugin.js`,
      `${PLUGIN_DIR}/skills/run-foo/references/notes.md references <plugin-root>/scripts/gone.sh, which ${PLUGIN_DIR}/ does not ship — add it to the bundle in scripts/build-claude-plugin.js`
    ])
  })

  it('fails over the size limit for non-image files only', () => {
    writeFileSync(join(dir, 'skills/run-foo/logo.png'), Buffer.alloc(SIZE_LIMIT + 1))
    expect(buildClaudePlugin(dir)).toEqual([])
    writeFileSync(join(dir, 'skills/run-foo/big.md'), 'x'.repeat(SIZE_LIMIT))
    expect(buildClaudePlugin(dir)).toEqual([
      expect.stringMatching(new RegExp(`^${PLUGIN_DIR}/ non-image files total \\d+ bytes, over the ${SIZE_LIMIT}-byte limit$`))
    ])
  })

  it('reports a missing hand-written manifest and a missing source', () => {
    rmSync(join(dir, MANIFEST))
    rmSync(join(dir, 'LICENSE'))
    expect(buildClaudePlugin(dir)).toEqual([
      'source LICENSE does not exist',
      `${MANIFEST} is missing — it is hand-written, not generated`
    ])
  })
})
