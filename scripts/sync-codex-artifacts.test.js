import {describe, it, expect, beforeEach, afterEach} from 'vitest'
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, readFileSync, existsSync, lstatSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {syncCodexArtifacts, renderCommandSkill, findMissingPluginRootRefs} from './sync-codex-artifacts.js'

const SETUP_COMMAND = [
  '---',
  'name: "setup"',
  'description: Fetch Kobiton credentials and write them to ~/.kobiton/.credentials.',
  'allowed-tools:',
  '  - Bash',
  '  - Read',
  '---',
  '',
  '# Setup',
  '',
  'This file lives at `<plugin-root>/commands/setup.md`, so the script is at `<plugin-root>/scripts/write-credentials.js`.',
  '',
  '```bash',
  'node "<plugin-root>/scripts/write-credentials.js" --init',
  '```',
  ''
].join('\n')

const DOCTOR_COMMAND = [
  '---',
  'name: "doctor"',
  'description: Run read-only health checks.',
  'allowed-tools:',
  '  - Bash',
  '---',
  '',
  '# Doctor',
  '',
  'This file lives at `<plugin-root>/commands/doctor.md`, so the pin is at `<plugin-root>/skills/run-foo/SKILL.md`.',
  ''
].join('\n')

function setupFixture(root) {
  mkdirSync(join(root, 'skills/run-foo'), {recursive: true})
  writeFileSync(join(root, 'skills/run-foo/SKILL.md'), '# Foo skill')
  mkdirSync(join(root, 'skills/run-bar/references'), {recursive: true})
  writeFileSync(join(root, 'skills/run-bar/SKILL.md'), '# Bar skill')
  writeFileSync(join(root, 'skills/run-bar/references/notes.md'), 'notes')

  mkdirSync(join(root, 'assets'))
  writeFileSync(join(root, 'assets/logo.svg'), '<svg/>')

  mkdirSync(join(root, 'scripts'))
  writeFileSync(join(root, 'scripts/doctor.sh'), '#!/bin/bash\n# stub')
  writeFileSync(join(root, 'scripts/legacy-cleanup.sh'), '#!/bin/bash\n# stub')
  writeFileSync(join(root, 'scripts/write-credentials.js'), "import {setProfile} from './profile-file.js'\n")
  writeFileSync(join(root, 'scripts/profile-file.js'), '// profile module stub')
  writeFileSync(join(root, 'scripts/cli-lib.sh'), '# stub')
  // Dev-only file in scripts/ — verifies the include filter keeps it out of .codex/.
  writeFileSync(join(root, 'scripts/devtool.js'), '// dev tooling, must not ship with the plugin')

  mkdirSync(join(root, 'commands/automate'), {recursive: true})
  writeFileSync(join(root, 'commands/setup.md'), SETUP_COMMAND)
  writeFileSync(join(root, 'commands/doctor.md'), DOCTOR_COMMAND)
  // Gemini's TOML commands are not Codex skills.
  writeFileSync(join(root, 'commands/automate/setup.toml'), 'prompt = "setup"')

  mkdirSync(join(root, '.codex'))
}

describe('renderCommandSkill', () => {
  it('keeps name and description, drops other frontmatter, and points the self-reference at the skill file', () => {
    const out = renderCommandSkill(SETUP_COMMAND, 'setup')
    expect(out.startsWith('---\nname: setup\ndescription: Fetch Kobiton credentials and write them to ~/.kobiton/.credentials.\n---\n\n<!-- Generated from commands/setup.md')).toBe(true)
    expect(out).not.toContain('allowed-tools')
    expect(out).toContain('This file lives at `<plugin-root>/skills/setup/SKILL.md`')
    expect(out).not.toContain('<plugin-root>/commands/setup.md')
    expect(out).toContain('node "<plugin-root>/scripts/write-credentials.js" --init')
  })

  it('renders a CRLF source as the same LF skill', () => {
    expect(renderCommandSkill(SETUP_COMMAND.replace(/\n/g, '\r\n'), 'setup')).toBe(renderCommandSkill(SETUP_COMMAND, 'setup'))
  })

  it('throws when the frontmatter is missing', () => {
    expect(() => renderCommandSkill('# no frontmatter', 'setup')).toThrow('has no frontmatter')
  })

  it('throws when the description is missing', () => {
    expect(() => renderCommandSkill('---\nname: setup\n---\n# body', 'setup')).toThrow('no description')
  })

  it('throws when the frontmatter name differs from the file name', () => {
    expect(() => renderCommandSkill(SETUP_COMMAND, 'install')).toThrow('does not match the file name')
  })
})

describe('syncCodexArtifacts', () => {
  let dir

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'sync-codex-test-'))
  })

  afterEach(() => {
    rmSync(dir, {recursive: true, force: true})
  })

  describe('write mode', () => {
    it('copies skills/ and assets/ into .codex/ as real files', () => {
      setupFixture(dir)
      const errors = syncCodexArtifacts(dir)
      expect(errors).toEqual([])

      expect(existsSync(join(dir, '.codex/skills/run-foo/SKILL.md'))).toBe(true)
      expect(readFileSync(join(dir, '.codex/skills/run-foo/SKILL.md'), 'utf8')).toBe('# Foo skill')
      expect(readFileSync(join(dir, '.codex/skills/run-bar/references/notes.md'), 'utf8')).toBe('notes')
      expect(readFileSync(join(dir, '.codex/assets/logo.svg'), 'utf8')).toBe('<svg/>')

      expect(lstatSync(join(dir, '.codex/skills')).isDirectory()).toBe(true)
      expect(lstatSync(join(dir, '.codex/skills')).isSymbolicLink()).toBe(false)
      expect(lstatSync(join(dir, '.codex/assets')).isSymbolicLink()).toBe(false)
    })

    it('honours the include filter — mirrors only listed files from scripts/', () => {
      setupFixture(dir)
      syncCodexArtifacts(dir)

      expect(existsSync(join(dir, '.codex/scripts/doctor.sh'))).toBe(true)
      expect(existsSync(join(dir, '.codex/scripts/legacy-cleanup.sh'))).toBe(true)
      expect(existsSync(join(dir, '.codex/scripts/write-credentials.js'))).toBe(true)
      expect(existsSync(join(dir, '.codex/scripts/profile-file.js'))).toBe(true)
      expect(existsSync(join(dir, '.codex/scripts/cli-lib.sh'))).toBe(true)
      expect(existsSync(join(dir, '.codex/scripts/devtool.js'))).toBe(false)
      expect(existsSync(join(dir, '.codex/hooks'))).toBe(false)
    })

    it('fails when a mirrored script imports a file the mirror leaves out', () => {
      setupFixture(dir)
      mkdirSync(join(dir, 'skills/run-foo/scripts'))
      writeFileSync(join(dir, 'skills/run-foo/scripts/poll.js'), "import {x} from '../../../scripts/devtool.js'\n")
      writeFileSync(join(dir, 'skills/run-foo/scripts/poll.test.js'), "import {y} from '../../../scripts/devtool.js'\n")
      expect(syncCodexArtifacts(dir)).toEqual([
        '.codex/skills/run-foo/scripts/poll.js imports ../../../scripts/devtool.js, which .codex/ does not ship — add it to the Codex mirror in scripts/sync-codex-artifacts.js'
      ])
    })

    it('keeps <plugin-root> in skill and command Markdown as written', () => {
      setupFixture(dir)
      writeFileSync(join(dir, 'skills/run-foo/SKILL.md'), 'Run `bash <plugin-root>/scripts/doctor.sh`.')
      writeFileSync(join(dir, 'commands/doctor.md'), DOCTOR_COMMAND.replace('# Doctor', '# Doctor\n\nRun `bash <plugin-root>/scripts/doctor.sh`.'))
      expect(syncCodexArtifacts(dir)).toEqual([])

      expect(readFileSync(join(dir, '.codex/skills/run-foo/SKILL.md'), 'utf8')).toBe('Run `bash <plugin-root>/scripts/doctor.sh`.')
      expect(readFileSync(join(dir, '.codex/skills/doctor/SKILL.md'), 'utf8')).toContain('Run `bash <plugin-root>/scripts/doctor.sh`.')
      expect(syncCodexArtifacts(dir, {check: true})).toEqual([])
    })

    it('renders each top-level commands/*.md as a Codex skill', () => {
      setupFixture(dir)
      const errors = syncCodexArtifacts(dir)
      expect(errors).toEqual([])

      expect(readFileSync(join(dir, '.codex/skills/setup/SKILL.md'), 'utf8')).toBe(renderCommandSkill(SETUP_COMMAND, 'setup'))
      expect(readFileSync(join(dir, '.codex/skills/doctor/SKILL.md'), 'utf8')).toBe(renderCommandSkill(DOCTOR_COMMAND, 'doctor'))
      expect(existsSync(join(dir, '.codex/skills/automate'))).toBe(false)
      // Root skills/ stays untouched, so other hosts see no new skill.
      expect(existsSync(join(dir, 'skills/setup'))).toBe(false)
    })

    it('writes .codex/package.json marking the bundle as ES modules', () => {
      setupFixture(dir)
      syncCodexArtifacts(dir)
      expect(JSON.parse(readFileSync(join(dir, '.codex/package.json'), 'utf8'))).toEqual({type: 'module'})
    })

    it('refuses to render a command over a root skill of the same name', () => {
      setupFixture(dir)
      mkdirSync(join(dir, 'skills/setup'))
      writeFileSync(join(dir, 'skills/setup/SKILL.md'), '# a real skill')
      const errors = syncCodexArtifacts(dir)
      expect(errors).toContainEqual(expect.stringContaining('commands/setup.md renders to .codex/skills/setup/SKILL.md, but skills/setup/ already exists'))
      expect(readFileSync(join(dir, '.codex/skills/setup/SKILL.md'), 'utf8')).toBe('# a real skill')
    })

    it('reports a command without a description', () => {
      setupFixture(dir)
      writeFileSync(join(dir, 'commands/doctor.md'), '---\nname: doctor\n---\n# Doctor')
      const errors = syncCodexArtifacts(dir)
      expect(errors).toContainEqual('commands/doctor.md frontmatter has no description')
      expect(existsSync(join(dir, '.codex/skills/doctor'))).toBe(false)
    })

    it('reports a script a command runs that the Codex mirror leaves out', () => {
      setupFixture(dir)
      writeFileSync(join(dir, 'commands/setup.md'), `${SETUP_COMMAND}\nRun \`<plugin-root>/scripts/devtool.js\`.\n`)
      const errors = syncCodexArtifacts(dir)
      expect(errors).toEqual([
        '.codex/skills/setup/SKILL.md references <plugin-root>/scripts/devtool.js, which .codex/ does not ship — add it to the Codex mirror in scripts/sync-codex-artifacts.js'
      ])
    })

    it('reports a script a skill runs that the mirror leaves out', () => {
      setupFixture(dir)
      writeFileSync(join(dir, 'skills/run-foo/SKILL.md'), 'Run `bash <plugin-root>/scripts/missing.sh`.')
      const errors = syncCodexArtifacts(dir)
      expect(errors).toEqual([
        '.codex/skills/run-foo/SKILL.md references <plugin-root>/scripts/missing.sh, which .codex/ does not ship — add it to the Codex mirror in scripts/sync-codex-artifacts.js'
      ])
    })

    it('flags a missing file listed in include', () => {
      setupFixture(dir)
      rmSync(join(dir, 'scripts/doctor.sh'))
      const errors = syncCodexArtifacts(dir)
      expect(errors).toContainEqual(expect.stringContaining('scripts/doctor.sh listed in include but does not exist'))
    })

    it('replaces a pre-existing symlink with a real directory', () => {
      setupFixture(dir)
      symlinkSync('../skills', join(dir, '.codex/skills'))
      expect(lstatSync(join(dir, '.codex/skills')).isSymbolicLink()).toBe(true)

      syncCodexArtifacts(dir)

      expect(lstatSync(join(dir, '.codex/skills')).isSymbolicLink()).toBe(false)
      expect(lstatSync(join(dir, '.codex/skills')).isDirectory()).toBe(true)
    })

    it('removes stale files from a prior sync', () => {
      setupFixture(dir)
      syncCodexArtifacts(dir)

      writeFileSync(join(dir, '.codex/skills/run-foo/STALE.md'), 'remove me')
      rmSync(join(dir, 'skills/run-bar'), {recursive: true})

      syncCodexArtifacts(dir)

      expect(existsSync(join(dir, '.codex/skills/run-foo/STALE.md'))).toBe(false)
      expect(existsSync(join(dir, '.codex/skills/run-bar'))).toBe(false)
    })

    it('reports an error if a source directory is missing', () => {
      mkdirSync(join(dir, '.codex'))
      mkdirSync(join(dir, 'assets'))
      writeFileSync(join(dir, 'assets/logo.svg'), '<svg/>')
      const errors = syncCodexArtifacts(dir)
      expect(errors).toContainEqual(expect.stringContaining('source skills does not exist'))
    })
  })

  describe('check mode', () => {
    it('passes when .codex/ is in sync', () => {
      setupFixture(dir)
      syncCodexArtifacts(dir)
      const errors = syncCodexArtifacts(dir, {check: true})
      expect(errors).toEqual([])
    })

    it('fails when .codex/skills is a symlink', () => {
      setupFixture(dir)
      symlinkSync('../skills', join(dir, '.codex/skills'))
      mkdirSync(join(dir, '.codex/assets'))
      const errors = syncCodexArtifacts(dir, {check: true})
      expect(errors).toContainEqual(expect.stringContaining('.codex/skills is a symlink'))
    })

    it('fails when .codex/ destination is missing', () => {
      setupFixture(dir)
      const errors = syncCodexArtifacts(dir, {check: true})
      expect(errors).toContainEqual(expect.stringContaining('.codex/skills missing'))
    })

    it('fails when content drifts', () => {
      setupFixture(dir)
      syncCodexArtifacts(dir)
      writeFileSync(join(dir, '.codex/skills/run-foo/SKILL.md'), '# modified after sync')
      const errors = syncCodexArtifacts(dir, {check: true})
      expect(errors).toContainEqual(expect.stringContaining('.codex/skills/run-foo/SKILL.md differs'))
    })

    it('fails when .codex/ has stale files not in source', () => {
      setupFixture(dir)
      syncCodexArtifacts(dir)
      writeFileSync(join(dir, '.codex/skills/run-foo/EXTRA.md'), 'stale')
      const errors = syncCodexArtifacts(dir, {check: true})
      expect(errors).toContainEqual(expect.stringContaining('.codex/skills/run-foo/EXTRA.md is stale'))
    })

    it('fails when source has files .codex/ is missing', () => {
      setupFixture(dir)
      syncCodexArtifacts(dir)
      writeFileSync(join(dir, 'skills/run-foo/NEW.md'), 'added')
      const errors = syncCodexArtifacts(dir, {check: true})
      expect(errors).toContainEqual(expect.stringContaining('.codex/skills/run-foo/NEW.md missing'))
    })

    it('fails when a generated skill is edited by hand', () => {
      setupFixture(dir)
      syncCodexArtifacts(dir)
      writeFileSync(join(dir, '.codex/skills/setup/SKILL.md'), '# hand edit')
      const errors = syncCodexArtifacts(dir, {check: true})
      expect(errors).toEqual(['.codex/skills/setup/SKILL.md differs from the render of commands/setup.md — run `pnpm run build:codex`'])
    })

    it('fails when a command changed after the last build', () => {
      setupFixture(dir)
      syncCodexArtifacts(dir)
      writeFileSync(join(dir, 'commands/doctor.md'), DOCTOR_COMMAND.replace('# Doctor', '# Doctor, revised'))
      const errors = syncCodexArtifacts(dir, {check: true})
      expect(errors).toContainEqual(expect.stringContaining('.codex/skills/doctor/SKILL.md differs from the render of commands/doctor.md'))
    })

    it('reports the skill of a deleted command as stale, and write mode removes it', () => {
      setupFixture(dir)
      syncCodexArtifacts(dir)
      rmSync(join(dir, 'commands/doctor.md'))
      expect(syncCodexArtifacts(dir, {check: true})).toContainEqual(expect.stringContaining('.codex/skills/doctor/SKILL.md is stale'))
      syncCodexArtifacts(dir)
      expect(existsSync(join(dir, '.codex/skills/doctor'))).toBe(false)
    })

    it('accepts a generated skill checked out with CRLF line endings', () => {
      setupFixture(dir)
      syncCodexArtifacts(dir)
      const skill = join(dir, '.codex/skills/setup/SKILL.md')
      writeFileSync(skill, readFileSync(skill, 'utf8').replace(/\n/g, '\r\n'))
      expect(syncCodexArtifacts(dir, {check: true})).toEqual([])
    })

    it('fails when a generated skill is missing', () => {
      setupFixture(dir)
      syncCodexArtifacts(dir)
      rmSync(join(dir, '.codex/skills/doctor'), {recursive: true})
      const errors = syncCodexArtifacts(dir, {check: true})
      expect(errors).toContainEqual('.codex/skills/doctor/SKILL.md missing — run `pnpm run build:codex`')
    })

    it('fails when .codex/package.json is missing or edited', () => {
      setupFixture(dir)
      syncCodexArtifacts(dir)
      writeFileSync(join(dir, '.codex/package.json'), '{"type": "commonjs"}\n')
      expect(syncCodexArtifacts(dir, {check: true})).toEqual(['.codex/package.json differs from its generated content — run `pnpm run build:codex`'])
      rmSync(join(dir, '.codex/package.json'))
      expect(syncCodexArtifacts(dir, {check: true})).toEqual(['.codex/package.json missing — run `pnpm run build:codex`'])
    })

    it('fails when a Codex skill references a file .codex/ does not ship', () => {
      setupFixture(dir)
      syncCodexArtifacts(dir)
      rmSync(join(dir, '.codex/scripts/write-credentials.js'))
      const errors = syncCodexArtifacts(dir, {check: true})
      expect(errors).toContainEqual(expect.stringContaining('.codex/skills/setup/SKILL.md references <plugin-root>/scripts/write-credentials.js, which .codex/ does not ship'))
    })
  })
})

describe('findMissingPluginRootRefs', () => {
  let dir

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'sync-codex-refs-'))
    mkdirSync(join(dir, '.codex/skills/run-foo/references'), {recursive: true})
    mkdirSync(join(dir, '.codex/scripts'), {recursive: true})
    writeFileSync(join(dir, '.codex/scripts/present.sh'), '')
  })

  afterEach(() => {
    rmSync(dir, {recursive: true, force: true})
  })

  it('accepts references to files the bundle ships, including a trailing period in prose', () => {
    writeFileSync(join(dir, '.codex/skills/run-foo/SKILL.md'), 'Run `<plugin-root>/scripts/present.sh`. Then <plugin-root>/skills/run-foo/SKILL.md.')
    expect(findMissingPluginRootRefs(dir)).toEqual([])
  })

  it('scans reference files under a skill too, reporting each missing path once per file', () => {
    writeFileSync(join(dir, '.codex/skills/run-foo/references/notes.md'), '<plugin-root>/scripts/gone.sh and again <plugin-root>/scripts/gone.sh')
    expect(findMissingPluginRootRefs(dir)).toEqual([
      '.codex/skills/run-foo/references/notes.md references <plugin-root>/scripts/gone.sh, which .codex/ does not ship — add it to the Codex mirror in scripts/sync-codex-artifacts.js'
    ])
  })
})
