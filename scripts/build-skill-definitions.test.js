import {describe, it, expect, beforeEach, afterEach} from 'vitest'
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync} from 'node:fs'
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

  function writeSkill(name, body, references = {}) {
    const dir = join(root, 'skills', name)
    mkdirSync(dir, {recursive: true})
    writeFileSync(join(dir, 'SKILL.md'), body)
    const refNames = Object.keys(references)
    if (refNames.length > 0) {
      mkdirSync(join(dir, 'references'), {recursive: true})
      for (const refName of refNames) {
        writeFileSync(join(dir, 'references', refName), references[refName])
      }
    }
  }

  function writeSkillWithUnsupportedSibling(name, body, siblingName, siblingBody) {
    const dir = join(root, 'skills', name)
    mkdirSync(dir, {recursive: true})
    writeFileSync(join(dir, 'SKILL.md'), body)
    writeFileSync(join(dir, siblingName), siblingBody)
  }

  it('declares the shipped set as exactly [create-test-run, upload-app]', () => {
    expect(MCP_SHIPPED_SKILLS).toEqual(['create-test-run', 'upload-app'])
  })

  it('produces a {skills: [...]} catalog whose single-file skills carry a one-element files[]', () => {
    writeSkill('create-test-run', '---\nname: create-test-run\n---\n\nbody\n')
    writeSkill('upload-app', '---\nname: upload-app\n---\n\nbody\n')
    const {combined, shippedNames} = buildSkillDefinitions(root)

    expect(shippedNames).toEqual(['create-test-run', 'upload-app'])
    expect(combined.skills).toHaveLength(2)
    expect(combined.skills[0]).toEqual({
      name: 'create-test-run',
      uri: 'kobiton://skills/create-test-run/SKILL.md',
      mimeType: 'text/markdown',
      text: '---\nname: create-test-run\n---\n\nbody\n',
      files: [
        {
          uri: 'kobiton://skills/create-test-run/SKILL.md',
          mimeType: 'text/markdown',
          text: '---\nname: create-test-run\n---\n\nbody\n'
        }
      ]
    })
  })

  it('emits nested files[] for a multi-file skill with references/, SKILL.md first then sorted references', () => {
    writeSkill('create-test-run', '---\nname: create-test-run\n---\n\nbody\n')
    writeSkill('upload-app', '---\nname: upload-app\n---\n\nmain body\n', {
      'mcp.md': '# MCP Upload\n',
      'cli.md': '# CLI Upload\n'
    })
    const {combined} = buildSkillDefinitions(root)

    const uploadApp = combined.skills.find((s) => s.name === 'upload-app')
    expect(uploadApp.files).toHaveLength(3)
    expect(uploadApp.files[0].uri).toBe('kobiton://skills/upload-app/SKILL.md')
    expect(uploadApp.files[0].text).toBe('---\nname: upload-app\n---\n\nmain body\n')
    // Sorted by basename regardless of readdir order — cli.md before mcp.md.
    expect(uploadApp.files[1]).toEqual({
      uri: 'kobiton://skills/upload-app/references/cli.md',
      mimeType: 'text/markdown',
      text: '# CLI Upload\n'
    })
    expect(uploadApp.files[2]).toEqual({
      uri: 'kobiton://skills/upload-app/references/mcp.md',
      mimeType: 'text/markdown',
      text: '# MCP Upload\n'
    })
  })

  it('rejects a skill with a non-references sibling (scripts/, templates/, bin/, arbitrary file)', () => {
    writeSkill('create-test-run', 'body')
    writeSkill('upload-app', 'body')
    writeSkillWithUnsupportedSibling('upload-app', 'body', 'helper.js', '// sibling')
    expect(() => buildSkillDefinitions(root)).toThrow(/sibling files \(helper\.js\)/)
  })

  it('rejects a non-.md file inside references/', () => {
    writeSkill('create-test-run', 'body')
    const dir = join(root, 'skills', 'upload-app')
    mkdirSync(join(dir, 'references'), {recursive: true})
    writeFileSync(join(dir, 'SKILL.md'), 'body')
    writeFileSync(join(dir, 'references', 'helper.sh'), '#!/bin/sh\n')
    expect(() => buildSkillDefinitions(root)).toThrow(/references\/helper\.sh/)
  })

  it('rejects a nested directory inside references/', () => {
    writeSkill('create-test-run', 'body')
    const dir = join(root, 'skills', 'upload-app')
    mkdirSync(join(dir, 'references', 'sub'), {recursive: true})
    writeFileSync(join(dir, 'SKILL.md'), 'body')
    writeFileSync(join(dir, 'references', 'sub', 'nested.md'), 'nested\n')
    expect(() => buildSkillDefinitions(root)).toThrow(/references\/sub must be a file/)
  })

  it('rejects a symlink inside references/', () => {
    writeSkill('create-test-run', 'body')
    writeSkill('upload-app', 'body', {'cli.md': '# CLI\n'})
    const outside = join(root, 'outside.md')
    writeFileSync(outside, 'not part of the skill\n')
    symlinkSync(outside, join(root, 'skills', 'upload-app', 'references', 'linked.md'))
    expect(() => buildSkillDefinitions(root)).toThrow(/references\/linked\.md must be a file/)
  })

  it('rejects an uppercase .md extension in references/ (server URI_PATTERN is lowercase-only)', () => {
    writeSkill('create-test-run', 'body')
    const dir = join(root, 'skills', 'upload-app')
    mkdirSync(join(dir, 'references'), {recursive: true})
    writeFileSync(join(dir, 'SKILL.md'), 'body')
    writeFileSync(join(dir, 'references', 'CLI.md'), '# upper\n')
    expect(() => buildSkillDefinitions(root)).toThrow(/references\/CLI\.md/)
  })

  it('rejects a `references` entry that is a plain file rather than a directory', () => {
    writeSkill('create-test-run', 'body')
    const dir = join(root, 'skills', 'upload-app')
    mkdirSync(dir, {recursive: true})
    writeFileSync(join(dir, 'SKILL.md'), 'body')
    writeFileSync(join(dir, 'references'), 'not a dir')
    expect(() => buildSkillDefinitions(root)).toThrow(/sibling files \(references\)/)
  })

  it('accepts an empty references/ directory — files[] has one entry', () => {
    writeSkill('create-test-run', 'body')
    const dir = join(root, 'skills', 'upload-app')
    mkdirSync(join(dir, 'references'), {recursive: true})
    writeFileSync(join(dir, 'SKILL.md'), 'body')
    const {combined} = buildSkillDefinitions(root)
    const uploadApp = combined.skills.find((s) => s.name === 'upload-app')
    expect(uploadApp.files).toHaveLength(1)
    expect(uploadApp.files[0].uri).toBe('kobiton://skills/upload-app/SKILL.md')
  })

  it('fails loudly when a shipped skill directory is missing', () => {
    writeSkill('create-test-run', 'body')
    // upload-app directory missing
    expect(() => buildSkillDefinitions(root)).toThrow(/upload-app/)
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
