import {describe, it, expect, beforeEach, afterEach} from 'vitest'
import {spawnSync} from 'node:child_process'
import {resolve, join} from 'node:path'
import {mkdtempSync, rmSync, existsSync, writeFileSync, mkdirSync, readFileSync, symlinkSync, chmodSync, lstatSync} from 'node:fs'
import {tmpdir} from 'node:os'

const ROOT = resolve(import.meta.dirname, '..')
const DOCTOR = join(ROOT, 'scripts', 'doctor.sh')
const CLEANUP = join(ROOT, 'scripts', 'legacy-cleanup.sh')
const CLI_PIN = readFileSync(join(ROOT, 'skills/run-interactive-session/CLI_VERSION'), 'utf8').trim()
const VUSB_PIN = readFileSync(join(ROOT, 'skills/debug-device-over-vusb/VUSB_VERSION'), 'utf8').trim()
const BASH = '/bin/bash'

let home, bin
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'doctor-'))
  bin = join(home, 'bin')
  mkdirSync(bin)
})
afterEach(() => {
  rmSync(home, {recursive: true, force: true})
})

function run(script, args = [], extra = {}) {
  const env = {
    HOME: home,
    // The host's own kobiton / vusb (/usr/local/bin, /Applications, /opt) must not leak in.
    PATH: `${bin}:/usr/bin:/bin`,
    KOBITON_VUSB_PLATFORM_OVERRIDE: 'Darwin',
    KOBITON_VUSB_SYSTEM_APP: join(home, 'nope.app'),
    ...extra
  }
  const r = spawnSync(BASH, [script, ...args], {encoding: 'utf8', timeout: 20000, env})
  return {code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? ''}
}

function fakeCli(dir, version) {
  mkdirSync(dir, {recursive: true})
  writeFileSync(join(dir, 'kobiton'), `#!/bin/bash\necho "kobiton ${version}"\n`, {mode: 0o755})
}
function fakeVusb(dir, version) {
  mkdirSync(dir, {recursive: true})
  writeFileSync(join(dir, 'vusb'), `#!/bin/bash\necho "virtualUSB ${version}"\n`, {mode: 0o755})
}
function credentials(body = '[default]\nKOBITON_USER = alice\nKOBITON_API_KEY = k\nKOBITON_PORTAL = https://api.kobiton.com\n') {
  mkdirSync(join(home, '.kobiton'), {recursive: true})
  const f = join(home, '.kobiton', '.credentials')
  writeFileSync(f, body)
  chmodSync(f, 0o600)
}

describe('doctor.sh', () => {
  it('passes all five checks with both CLIs installed and a full profile', () => {
    fakeCli(bin, CLI_PIN)
    fakeVusb(bin, VUSB_PIN)
    credentials()
    const r = run(DOCTOR)
    expect(r.code).toBe(0)
    const lines = r.stdout.split('\n')
    expect(lines).toContain(`✓ kobiton CLI ${CLI_PIN} (${join(bin, 'kobiton')})`)
    expect(lines).toContain('✓ Credentials file')
    expect(lines).toContain('✓ Active profile [default]')
    expect(lines).toContain('✓ Required fields (KOBITON_USER, KOBITON_API_KEY, KOBITON_PORTAL)')
    expect(lines).toContain(`✓ vUSB client ${VUSB_PIN} (${join(bin, 'vusb')})`)
    expect(lines).toContain('Summary: 5/5 checks passed.')
    expect(lines).toContain("All checks passed. You're ready to use the plugin.")
  })

  it('fails the CLI check with the install page when kobiton is missing, and skips a missing vusb', () => {
    credentials()
    const r = run(DOCTOR)
    expect(r.stdout).toContain('✗ kobiton CLI (not installed)')
    expect(r.stdout).toContain('→ Install it: https://docs.kobiton.com/kobiton-cli/set-up-cli')
    expect(r.stdout).toContain('- vUSB client (skipped - not installed; only debug-device-over-vusb needs it)')
    expect(r.stdout).toContain('https://docs.kobiton.com/debugging/set-up-virtualusb')
    expect(r.stdout).toContain('Summary: 3/5 checks passed.')
    expect(r.stdout).toContain('Fix the issues above and rerun /automate:doctor.')
  })

  it('counts a KOBITON_CLI_BIN that does not exist as not installed', () => {
    credentials()
    const r = run(DOCTOR, [], {KOBITON_CLI_BIN: join(home, 'missing')})
    expect(r.stdout).toContain('✗ kobiton CLI (not installed)')
  })

  it('does not count the old ~/.kobiton/bin/kobiton link as an installed CLI', () => {
    fakeCli(join(home, '.kobiton', 'bin'), CLI_PIN)
    const r = run(DOCTOR, [], {PATH: `${join(home, '.kobiton', 'bin')}:/usr/bin:/bin`})
    expect(r.stdout).toContain('✗ kobiton CLI (not installed)')
  })

  it('finds a CLI in ~/.local/bin that is not on PATH yet and says so', () => {
    fakeCli(join(home, '.local', 'bin'), CLI_PIN)
    const r = run(DOCTOR)
    expect(r.stdout).toContain(`✓ kobiton CLI ${CLI_PIN} (${join(home, '.local', 'bin', 'kobiton')})`)
    expect(r.stdout).toContain('not on PATH in this shell yet')
  })

  it('fails CLIs older than the pins with the update pages', () => {
    fakeCli(bin, '2601.1.0+master.0000000')
    fakeVusb(bin, '2601.1.0+master.0000000')
    const r = run(DOCTOR)
    expect(r.stdout).toContain(`✗ kobiton CLI 2601.1.0+master.0000000 (${join(bin, 'kobiton')}) is older than ${CLI_PIN}`)
    expect(r.stdout).toContain('→ Update it: https://docs.kobiton.com/kobiton-cli/set-up-cli')
    expect(r.stdout).toContain(`✗ vUSB client 2601.1.0+master.0000000 (${join(bin, 'vusb')}) is older than ${VUSB_PIN}`)
    expect(r.stdout).toContain('→ Update it: https://docs.kobiton.com/debugging/set-up-virtualusb')
  })

  it('skips the profile checks without a credentials file', () => {
    fakeCli(bin, CLI_PIN)
    const r = run(DOCTOR)
    expect(r.stdout).toContain('✗ Credentials file')
    expect(r.stdout).toContain('- Active profile (skipped - credentials file missing)')
    expect(r.stdout).toContain('- Required fields (skipped - earlier check failed)')
  })

  it('reports a missing profile and missing fields', () => {
    fakeCli(bin, CLI_PIN)
    credentials('[default]\nKOBITON_USER = alice\nKOBITON_PORTAL =\n')
    let r = run(DOCTOR, [], {KOBITON_PROFILE: 'test'})
    expect(r.stdout).toContain('✗ Active profile [test]')
    r = run(DOCTOR)
    expect(r.stdout).toContain('✓ Active profile [default]')
    expect(r.stdout).toContain('✗ Required fields (missing: KOBITON_API_KEY KOBITON_PORTAL)')
  })

  it('changes nothing on disk', () => {
    fakeCli(join(home, '.kobiton', 'bin'), CLI_PIN)
    mkdirSync(join(home, '.kobiton', 'cli', CLI_PIN), {recursive: true})
    run(DOCTOR)
    expect(existsSync(join(home, '.kobiton', 'bin', 'kobiton'))).toBe(true)
    expect(existsSync(join(home, '.kobiton', 'cli', CLI_PIN))).toBe(true)
  })
})

describe('legacy-cleanup.sh', () => {
  const kbin = () => join(home, '.kobiton', 'bin')

  it('removes the old wrapper links, then the empty bin folder, and lists the caches', () => {
    mkdirSync(kbin(), {recursive: true})
    symlinkSync('/somewhere/.claude/plugins/cache/kobiton/automate/1.16.0/skills/run-interactive-session/scripts/run.sh', join(kbin(), 'kobiton'))
    symlinkSync('/somewhere/automate/skills/debug-device-over-vusb/scripts/vusb.sh', join(kbin(), 'vusb'))
    mkdirSync(join(home, '.kobiton', 'cli', CLI_PIN), {recursive: true})
    writeFileSync(join(home, '.kobiton', 'cli', CLI_PIN, 'kobiton'), 'x')
    mkdirSync(join(home, '.kobiton', 'vusb', VUSB_PIN), {recursive: true})
    const r = run(CLEANUP)
    expect(r.code).toBe(0)
    const lines = r.stdout.trim().split('\n')
    expect(lines).toContain(`removed=${join(kbin(), 'kobiton')}`)
    expect(lines).toContain(`removed=${join(kbin(), 'vusb')}`)
    expect(lines.filter((l) => l.startsWith('cache='))).toHaveLength(2)
    expect(lines.find((l) => l.startsWith(`cache=${join(home, '.kobiton', 'cli')} `))).toBeTruthy()
    expect(existsSync(kbin())).toBe(false)
    expect(existsSync(join(home, '.kobiton', 'cli', CLI_PIN, 'kobiton'))).toBe(true)
  })

  it('removes the Windows exec shim', () => {
    mkdirSync(kbin(), {recursive: true})
    writeFileSync(join(kbin(), 'kobiton'), '#!/bin/bash\nexec bash "/c/Users/a/.claude/plugins/cache/kobiton/automate/1.16.0/skills/run-interactive-session/scripts/run.sh" "$@"\n', {mode: 0o755})
    const r = run(CLEANUP)
    expect(r.stdout.trim()).toBe(`removed=${join(kbin(), 'kobiton')}`)
  })

  it('keeps a file at the old path that is not the plugin wrapper', () => {
    mkdirSync(kbin(), {recursive: true})
    writeFileSync(join(kbin(), 'kobiton'), '#!/bin/bash\necho mine\n', {mode: 0o755})
    symlinkSync('/usr/local/bin/something-else', join(kbin(), 'vusb'))
    const r = run(CLEANUP)
    expect(r.stdout).toContain(`kept=${join(kbin(), 'kobiton')} (not a link to this plugin's wrapper)`)
    expect(r.stdout).toContain(`kept=${join(kbin(), 'vusb')} (not a link to this plugin's wrapper)`)
    expect(existsSync(join(kbin(), 'kobiton'))).toBe(true)
    expect(lstatSync(join(kbin(), 'vusb')).isSymbolicLink()).toBe(true)
  })

  it('deletes the caches only with --delete-caches, and never the credentials', () => {
    credentials()
    mkdirSync(join(home, '.kobiton', 'cli', CLI_PIN), {recursive: true})
    mkdirSync(join(home, '.kobiton', 'vusb', VUSB_PIN), {recursive: true})
    const r = run(CLEANUP, ['--delete-caches'])
    expect(r.stdout.trim().split('\n')).toEqual([
      `deleted=${join(home, '.kobiton', 'cli')}`,
      `deleted=${join(home, '.kobiton', 'vusb')}`
    ])
    expect(existsSync(join(home, '.kobiton', 'cli'))).toBe(false)
    expect(existsSync(join(home, '.kobiton', 'vusb'))).toBe(false)
    expect(existsSync(join(home, '.kobiton', '.credentials'))).toBe(true)
  })

  it('keeps a cache a running program was started from', () => {
    mkdirSync(join(home, '.kobiton', 'vusb', VUSB_PIN), {recursive: true})
    writeFileSync(join(bin, 'pgrep'), '#!/bin/bash\necho 4242\n', {mode: 0o755})
    const r = run(CLEANUP, ['--delete-caches'])
    expect(r.stdout).toContain(`kept=${join(home, '.kobiton', 'vusb')} (a running program was started from it`)
    expect(existsSync(join(home, '.kobiton', 'vusb', VUSB_PIN))).toBe(true)
  })

  it('deletes the caches on a machine without pgrep (Git Bash)', () => {
    mkdirSync(join(home, '.kobiton', 'cli', CLI_PIN), {recursive: true})
    const r = run(CLEANUP, ['--delete-caches'], {PATH: `${bin}:/bin`})
    expect(r.code).toBe(0)
    expect(r.stdout.trim()).toBe(`deleted=${join(home, '.kobiton', 'cli')}`)
    expect(existsSync(join(home, '.kobiton', 'cli'))).toBe(false)
  })

  it('keeps the bin folder and the user\'s own files in it after removing the plugin\'s link', () => {
    const old = join(home, 'old-plugin', 'skills', 'run-interactive-session', 'scripts')
    mkdirSync(old, {recursive: true})
    writeFileSync(join(old, 'run.sh'), '')
    mkdirSync(kbin(), {recursive: true})
    symlinkSync(join(old, 'run.sh'), join(kbin(), 'kobiton'))
    writeFileSync(join(kbin(), 'other-tool'), 'mine')
    const r = run(CLEANUP)
    expect(r.stdout.trim()).toBe(`removed=${join(kbin(), 'kobiton')}`)
    expect(readFileSync(join(kbin(), 'other-tool'), 'utf8')).toBe('mine')
  })

  it('lists and deletes only the old builds, keeping a skill\'s artifacts when the workspace is the home folder', () => {
    const vusb = join(home, '.kobiton', 'vusb')
    mkdirSync(join(vusb, VUSB_PIN), {recursive: true})
    mkdirSync(join(vusb, '.download.ab12'), {recursive: true})
    mkdirSync(join(vusb, 'R5CT1234ABC'), {recursive: true})
    writeFileSync(join(vusb, 'R5CT1234ABC', 'logcat.txt'), 'mine')
    expect(run(CLEANUP).stdout.trim()).toMatch(new RegExp(`^cache=${vusb} \\d+K$`))
    expect(run(CLEANUP, ['--delete-caches']).stdout.trim()).toBe(`deleted=${vusb}`)
    expect(existsSync(join(vusb, VUSB_PIN))).toBe(false)
    expect(existsSync(join(vusb, '.download.ab12'))).toBe(false)
    expect(readFileSync(join(vusb, 'R5CT1234ABC', 'logcat.txt'), 'utf8')).toBe('mine')
  })

  it('does not list a folder that holds no old builds', () => {
    mkdirSync(join(home, '.kobiton', 'vusb', 'R5CT1234ABC'), {recursive: true})
    expect(run(CLEANUP).stdout.trim()).toBe('nothing to clean up')
  })

  it('says so when there is nothing to clean up', () => {
    const r = run(CLEANUP)
    expect(r.stdout.trim()).toBe('nothing to clean up')
  })

  it('rejects an unknown argument', () => {
    const r = run(CLEANUP, ['--all'])
    expect(r.code).toBe(2)
  })
})
