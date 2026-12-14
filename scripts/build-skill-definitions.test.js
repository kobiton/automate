import {describe, it, expect, beforeEach, afterEach} from 'vitest'
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {buildSkillDefinitions, MCP_SHIPPED_SKILLS, resolveOutputPath} from './build-skill-definitions.js'

describe('build-skill-definitions', () => {
  let root

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'build-skill-defs-test-'))
    mkdirSync(join(root, 'skills'), {recursive: true})
  })

  afterEach(() => {
    rmSync(root, {recursive: true, force: true})
  })

  function writeSkill(name, body, siblings = {}) {
    const dir = join(root, 'skills', name)
    mkdirSync(dir, {recursive: true})
    writeFileSync(join(dir, 'SKILL.md'), body)
    for (const [siblingName, siblingBody] of Object.entries(siblings)) {
      writeFileSync(join(dir, siblingName), siblingBody)
    }
  }

  it('declares the Phase 1 shipped set as exactly [create-test-run]', () => {
    expect(MCP_SHIPPED_SKILLS).toEqual(['create-test-run'])
  })

  it('produces a {skills: [...]} catalog with the expected URI shape and MIME type', () => {
    writeSkill('create-test-run', '---\nname: create-test-run\n---\n\nbody\n')
    const {combined, shippedNames} = buildSkillDefinitions(root)

    expect(shippedNames).toEqual(['create-test-run'])
    expect(combined.skills).toHaveLength(1)
    expect(combined.skills[0]).toEqual({
      name: 'create-test-run',
      uri: 'kobiton://skills/create-test-run/SKILL.md',
      mimeType: 'text/markdown',
      text: '---\nname: create-test-run\n---\n\nbody\n'
    })
  })

  it('rejects a skill with sibling files (Phase 2 constraint)', () => {
    writeSkill('create-test-run', 'body', {'helper.js': '// sibling'})
    expect(() => buildSkillDefinitions(root)).toThrow(/sibling files/)
  })

  it('fails loudly when a shipped skill directory is missing', () => {
    // No skill directory at all
    expect(() => buildSkillDefinitions(root)).toThrow(/create-test-run/)
  })

  it('fails when skills/ does not exist', () => {
    rmSync(join(root, 'skills'), {recursive: true})
    expect(() => buildSkillDefinitions(root)).toThrow(/skills\/ directory does not exist/)
  })

  it('--out resolves relative to cwd', () => {
    const resolved = resolveOutputPath(['--out', 'foo.yaml'], root, '/tmp')
    expect(resolved).toBe('/tmp/foo.yaml')
  })

  it('--out requires a value', () => {
    expect(() => resolveOutputPath(['--out'], root, '/tmp')).toThrow(/--out requires a path/)
    expect(() => resolveOutputPath(['--out', '--other'], root, '/tmp')).toThrow(/--out requires a path/)
  })

  it('defaults to <root>/dist/skill-definitions.yaml without --out', () => {
    const resolved = resolveOutputPath([], root, '/tmp')
    expect(resolved).toBe(join(root, 'dist', 'skill-definitions.yaml'))
  })
})
