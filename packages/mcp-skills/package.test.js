import {describe, it, expect, beforeEach, afterEach} from 'vitest'
import {execFileSync} from 'node:child_process'
import {mkdtempSync, readFileSync, rmSync, symlinkSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {dump} from 'js-yaml'
import {buildSkillDefinitions, MCP_SHIPPED_SKILLS} from '../../scripts/build-skill-definitions.js'

const PACKAGE_DIR = import.meta.dirname
const ROOT = resolve(PACKAGE_DIR, '..', '..')
const pkg = JSON.parse(readFileSync(join(PACKAGE_DIR, 'package.json'), 'utf8'))

describe('@kobiton/mcp-skills package', () => {
  let tmpDir

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'mcp-skills-pack-test-'))
  })

  afterEach(() => {
    rmSync(tmpDir, {recursive: true, force: true})
  })

  it('ships only the catalog file and exposes it by path', () => {
    expect(pkg.name).toBe('@kobiton/mcp-skills')
    expect(pkg.files).toEqual(['skill-definitions.yaml'])
    expect(pkg.exports).toEqual({
      './skill-definitions.yaml': './skill-definitions.yaml',
      './package.json': './package.json'
    })
    expect(pkg.dependencies).toBeUndefined()
  })

  it('ships the current skill set', () => {
    expect(MCP_SHIPPED_SKILLS).toEqual(['create-test-run', 'upload-app'])
  })

  it('builds the shipped catalog from skills/*/SKILL.md at pack time', () => {
    expect(pkg.scripts.prepack).toBe('node ../../scripts/build-skill-definitions.js --out skill-definitions.yaml')

    const outputPath = join(tmpDir, 'skill-definitions.yaml')
    execFileSync(process.execPath, ['../../scripts/build-skill-definitions.js', '--out', outputPath], {cwd: PACKAGE_DIR})

    expect(readFileSync(outputPath, 'utf8')).toBe(dump(buildSkillDefinitions(ROOT).combined))
  })

  it('builds the catalog when the build script is invoked through a symlink', () => {
    const link = join(tmpDir, 'build-link.js')
    symlinkSync(join(ROOT, 'scripts', 'build-skill-definitions.js'), link)
    const outputPath = join(tmpDir, 'skill-definitions.yaml')
    execFileSync(process.execPath, [link, '--out', outputPath])

    expect(readFileSync(outputPath, 'utf8')).toBe(dump(buildSkillDefinitions(ROOT).combined))
  })
})
