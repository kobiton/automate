import {describe, it, expect, beforeEach, afterEach} from 'vitest'
import {spawnSync} from 'node:child_process'
import {resolve, join} from 'node:path'
import {mkdtempSync, rmSync, existsSync, writeFileSync, mkdirSync, readFileSync, readdirSync, readlinkSync, symlinkSync, chmodSync, lstatSync} from 'node:fs'
import {tmpdir} from 'node:os'

const ROOT = resolve(import.meta.dirname, '..')
const DOCTOR = join(ROOT, 'scripts', 'doctor.sh')
const CLEANUP = join(ROOT, 'scripts', 'legacy-cleanup.sh')
const CLI_BUILD = '2612.081200.0+master.abcdef0'
const VUSB_BUILD = '2609.111336.0+master.a033b54'
const BASH = '/bin/bash'

let home, bin, nodeBin
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'doctor-'))
  bin = join(home, 'bin')
  mkdirSync(bin)
  // A folder holding node alone, so the host's other programs stay off PATH.
  nodeBin = join(home, 'node-bin')
  mkdirSync(nodeBin)
  symlinkSync(process.execPath, join(nodeBin, 'node'))
})
afterEach(() => {
  rmSync(home, {recursive: true, force: true})
})

function run(script, args = [], extra = {}, {cwd} = {}) {
  const env = {
    HOME: home,
    // The host's own kobiton / vusb (/usr/local/bin, /Applications, /opt) must not leak in.
    PATH: `${bin}:${nodeBin}:/usr/bin:/bin`,
    KOBITON_VUSB_PLATFORM_OVERRIDE: 'Darwin',
    KOBITON_VUSB_SYSTEM_APP: join(home, 'nope.app'),
    ...extra
  }
  const r = spawnSync(BASH, [script, ...args], {encoding: 'utf8', timeout: 20000, env, cwd})
  return {code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? ''}
}

// Every file, folder and link under `dir` with its mode, and for a file its content and change time
function snapshot(dir, at = '') {
  const out = {}
  for (const name of readdirSync(join(dir, at)).sort()) {
    const path = join(at, name)
    const stat = lstatSync(join(dir, path))
    out[path] = stat.isSymbolicLink()
      ? `link ${readlinkSync(join(dir, path))}`
      : stat.isDirectory()
        ? `dir ${stat.mode}`
        : `file ${stat.mode} ${stat.mtimeMs} ${readFileSync(join(dir, path), 'base64')}`
    if (stat.isDirectory()) Object.assign(out, snapshot(dir, path))
  }
  return out
}

// The line a build that signs in from the saved profile prints in its help.
const PROFILE_HELP = '  3. ~/.kobiton/.credentials profile (KOBITON_PROFILE, or `default`)'

// A stand-in CLI: for each arguments in `helps` the help lines given, its version line for
// anything else.
function fakeProgram(dir, name, versionLine, helps) {
  mkdirSync(dir, {recursive: true})
  const arms = Object.entries(helps).flatMap(([args, lines]) => [`  "${args}")`, "    cat <<'HELP'", ...lines, 'HELP', '    ;;'])
  writeFileSync(join(dir, name), ['#!/bin/bash', 'case "$*" in', ...arms, `  *) echo "${versionLine}" ;;`, 'esac', ''].join('\n'), {mode: 0o755})
}
// `readsProfile: false` is a build whose help does not name the credentials file.
function loginHelp(name, readsProfile) {
  return ['Usage: ' + name, ...(readsProfile ? ['Credentials, highest priority first:', PROFILE_HELP] : [])]
}
function fakeCli(dir, version, {readsProfile = true} = {}) {
  fakeProgram(dir, 'kobiton', `kobiton ${version}`, {'--help': loginHelp('kobiton', readsProfile)})
}
// `reportsOneDevice: false` is a build whose `status` has no --udid.
function fakeVusb(dir, version, {readsProfile = true, reportsOneDevice = true, name = 'vusb'} = {}) {
  fakeProgram(dir, name, `virtualUSB ${version}`, {
    'login --help': loginHelp('vusb login', readsProfile),
    'status --help': ['USAGE:', reportsOneDevice ? '    vusb status [OPTIONS]' : '    vusb status', 'OPTIONS:', ...(reportsOneDevice ? ['        --udid <udid>    Report on this device only'] : []), '    -h, --help    Print help information']
  })
}
function credentials(body = '[default]\nKOBITON_USER = "alice"\nKOBITON_API_KEY = "k"\nKOBITON_PORTAL = "https://api.kobiton.com"\n') {
  mkdirSync(join(home, '.kobiton'), {recursive: true})
  const f = join(home, '.kobiton', '.credentials')
  writeFileSync(f, body)
  chmodSync(f, 0o600)
}

describe('doctor.sh', () => {
  it('passes all five checks with both CLIs installed and a full profile', () => {
    fakeCli(bin, CLI_BUILD)
    fakeVusb(bin, VUSB_BUILD)
    credentials()
    const r = run(DOCTOR)
    expect(r.code).toBe(0)
    const lines = r.stdout.split('\n')
    expect(lines).toContain(`✓ kobiton CLI ${CLI_BUILD} (${join(bin, 'kobiton')})`)
    expect(lines).toContain('✓ Credentials file')
    expect(lines).toContain('✓ Active profile [default]')
    expect(lines).toContain('✓ Required fields (KOBITON_USER, KOBITON_API_KEY, KOBITON_PORTAL)')
    expect(lines).toContain(`✓ vUSB client ${VUSB_BUILD} (${join(bin, 'vusb')})`)
    expect(r.stdout).not.toContain('not on PATH in this shell yet')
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
    expect(r.stdout).toContain('Summary: 3/5 checks passed, 1 skipped.')
    expect(r.stdout).toContain('Fix the issues above and rerun /automate:doctor.')
  })

  it('reports a skipped check apart from the passed ones when nothing failed', () => {
    fakeCli(bin, CLI_BUILD)
    credentials()
    const r = run(DOCTOR)
    expect(r.code).toBe(0)
    expect(r.stdout).toContain('Summary: 4/5 checks passed, 1 skipped.')
    expect(r.stdout).toContain("No check failed. You're ready to use the plugin; a skipped check matters only for the skill it names.")
    expect(r.stdout).not.toContain('All checks passed.')
  })

  it('skips a relative PATH entry, which would resolve against the working directory', () => {
    fakeCli(join(home, 'here'), CLI_BUILD)
    const r = run(DOCTOR, [], {PATH: `here:.:${nodeBin}:/usr/bin:/bin`}, {cwd: home})
    expect(r.stdout).toContain('✗ kobiton CLI (not installed)')
  })

  it('reads a PATH entry that starts with ~/ as a folder of the home folder', () => {
    fakeCli(join(home, 'tools'), CLI_BUILD)
    const r = run(DOCTOR, [], {PATH: `~/tools:${nodeBin}:/usr/bin:/bin`})
    expect(r.stdout).toContain(`✓ kobiton CLI ${CLI_BUILD} (${join(home, 'tools', 'kobiton')})`)
  })

  it('passes over a kobiton that is a folder or is not executable', () => {
    mkdirSync(join(bin, 'kobiton'))
    mkdirSync(join(home, 'other'))
    writeFileSync(join(home, 'other', 'kobiton'), '#!/bin/bash\n', {mode: 0o644})
    const r = run(DOCTOR, [], {PATH: `${bin}:${join(home, 'other')}:${nodeBin}:/usr/bin:/bin`})
    expect(r.stdout).toContain('✗ kobiton CLI (not installed)')
  })

  it('does not count a ~/.kobiton/bin/kobiton wrapper link as an installed CLI', () => {
    fakeCli(join(home, '.kobiton', 'bin'), CLI_BUILD)
    const r = run(DOCTOR, [], {PATH: `${join(home, '.kobiton', 'bin')}:/usr/bin:/bin`})
    expect(r.stdout).toContain('✗ kobiton CLI (not installed)')
  })

  it('finds a CLI in ~/.local/bin that is not on PATH yet and says so', () => {
    fakeCli(join(home, '.local', 'bin'), CLI_BUILD)
    const r = run(DOCTOR)
    expect(r.stdout).toContain(`✓ kobiton CLI ${CLI_BUILD} (${join(home, '.local', 'bin', 'kobiton')})`)
    expect(r.stdout).toContain('not on PATH in this shell yet')
  })

  it('judges a build by what its help says, whatever its version', () => {
    fakeCli(bin, '2601.1.0+master.0000000')
    fakeVusb(bin, '2601.1.0+master.0000000')
    const r = run(DOCTOR)
    expect(r.stdout).toContain(`✓ kobiton CLI 2601.1.0+master.0000000 (${join(bin, 'kobiton')})`)
    expect(r.stdout).toContain(`✓ vUSB client 2601.1.0+master.0000000 (${join(bin, 'vusb')})`)
  })

  it('fails a vUSB client whose status does not report one device, with the install page', () => {
    fakeCli(bin, CLI_BUILD)
    fakeVusb(bin, VUSB_BUILD, {reportsOneDevice: false})
    credentials()
    const lines = run(DOCTOR).stdout.split('\n')
    expect(lines).toContain(`✗ vUSB client ${VUSB_BUILD} (${join(bin, 'vusb')}) does not report one device's status (vusb status --udid)`)
    expect(lines).toContain('    → Install a current build: https://docs.kobiton.com/debugging/set-up-virtualusb')
    expect(lines).toContain('Summary: 4/5 checks passed.')
  })

  it('finds a vUSB client in the installer\'s folder that is not on PATH yet and says so', () => {
    const app = join(home, 'virtualUSB.app')
    fakeVusb(join(app, 'Contents', 'MacOS'), VUSB_BUILD)
    const r = run(DOCTOR, [], {KOBITON_VUSB_SYSTEM_APP: app})
    const lines = r.stdout.split('\n')
    const at = lines.indexOf(`✓ vUSB client ${VUSB_BUILD} (${join(app, 'Contents', 'MacOS', 'vusb')})`)
    expect(at).toBeGreaterThan(-1)
    expect(lines[at + 1]).toBe('    → Its folder is not on PATH in this shell yet; open a new terminal, or run it by the path above.')
  })

  it('takes the first vusb on PATH over a later one and over the installer\'s folder', () => {
    const app = join(home, 'virtualUSB.app')
    fakeVusb(join(app, 'Contents', 'MacOS'), '1.0.0')
    fakeVusb(join(home, 'later'), '2.0.0')
    fakeVusb(bin, VUSB_BUILD)
    const r = run(DOCTOR, [], {KOBITON_VUSB_SYSTEM_APP: app, PATH: `${bin}:${join(home, 'later')}:${nodeBin}:/usr/bin:/bin`})
    expect(r.stdout.split('\n')).toContain(`✓ vUSB client ${VUSB_BUILD} (${join(bin, 'vusb')})`)
    expect(r.stdout).not.toContain('not on PATH in this shell yet')
  })

  it('skips a relative PATH entry when it looks for the vUSB client', () => {
    fakeVusb(join(home, 'here'), VUSB_BUILD)
    const r = run(DOCTOR, [], {PATH: `here:.:${nodeBin}:/usr/bin:/bin`}, {cwd: home})
    expect(r.stdout).toContain('- vUSB client (skipped - not installed; only debug-device-over-vusb needs it)')
  })

  it('looks for vusb.exe on Windows, not vusb', () => {
    fakeCli(bin, CLI_BUILD)
    credentials()
    fakeVusb(bin, VUSB_BUILD)
    const windows = {KOBITON_VUSB_PLATFORM_OVERRIDE: 'MINGW64_NT-10.0'}
    expect(run(DOCTOR, [], windows).stdout).toContain('- vUSB client (skipped - not installed; only debug-device-over-vusb needs it)')
    fakeVusb(bin, VUSB_BUILD, {name: 'vusb.exe'})
    rmSync(join(bin, 'vusb'))
    const r = run(DOCTOR, [], windows)
    expect(r.stdout.split('\n')).toContain(`✓ vUSB client ${VUSB_BUILD} (${join(bin, 'vusb.exe')})`)
    expect(r.stdout).not.toContain('not on PATH in this shell yet')
    expect(r.stdout).toContain('Summary: 5/5 checks passed.')
  })

  it('finds the vUSB client on Linux and skips the check on a platform virtualUSB has no build for', () => {
    fakeCli(bin, CLI_BUILD)
    credentials()
    fakeVusb(bin, VUSB_BUILD)
    expect(run(DOCTOR, [], {KOBITON_VUSB_PLATFORM_OVERRIDE: 'Linux'}).stdout).toContain(`✓ vUSB client ${VUSB_BUILD} (${join(bin, 'vusb')})`)
    const lines = run(DOCTOR, [], {KOBITON_VUSB_PLATFORM_OVERRIDE: 'FreeBSD'}).stdout.split('\n')
    expect(lines).toContain('- vUSB client (skipped - virtualUSB has no build for this platform)')
    expect(lines).toContain('Summary: 4/5 checks passed, 1 skipped.')
  })

  it('reports only the profile failure for a vUSB client that also has no status --udid', () => {
    fakeCli(bin, CLI_BUILD)
    fakeVusb(bin, VUSB_BUILD, {readsProfile: false, reportsOneDevice: false})
    credentials()
    const r = run(DOCTOR)
    expect(r.code).toBe(0)
    expect(r.stdout).toContain(`✗ vUSB client ${VUSB_BUILD} (${join(bin, 'vusb')}) does not sign in from the saved profile`)
    expect(r.stdout).not.toContain('status --udid')
    expect(r.stdout).toContain('Summary: 4/5 checks passed.')
  })

  it('does not count a ~/.kobiton/bin/vusb wrapper link as an installed client', () => {
    fakeVusb(join(home, '.kobiton', 'bin'), VUSB_BUILD)
    const r = run(DOCTOR, [], {PATH: `${join(home, '.kobiton', 'bin')}:${nodeBin}:/usr/bin:/bin`})
    expect(r.stdout).toContain('- vUSB client (skipped - not installed; only debug-device-over-vusb needs it)')
  })

  it('fails a CLI and a vUSB client that do not sign in from the saved profile, with the install pages', () => {
    fakeCli(bin, CLI_BUILD, {readsProfile: false})
    fakeVusb(bin, VUSB_BUILD, {readsProfile: false})
    credentials()
    const lines = run(DOCTOR).stdout.split('\n')
    expect(lines).toContain(`✗ kobiton CLI ${CLI_BUILD} (${join(bin, 'kobiton')}) does not sign in from the saved profile`)
    expect(lines).toContain('    → Install a current build: https://docs.kobiton.com/kobiton-cli/set-up-cli')
    expect(lines).toContain(`✗ vUSB client ${VUSB_BUILD} (${join(bin, 'vusb')}) does not sign in from the saved profile`)
    expect(lines).toContain('    → Install a current build: https://docs.kobiton.com/debugging/set-up-virtualusb')
    expect(lines).toContain('Summary: 3/5 checks passed.')
    expect(lines).toContain('Fix the issues above and rerun /automate:doctor.')
  })

  it('names the line of a file an earlier plugin version saved and points to /automate:setup', () => {
    fakeCli(bin, CLI_BUILD)
    credentials('[default]\nKOBITON_USER=alice\nKOBITON_API_KEY=earlier-key\nKOBITON_PORTAL=https://api.kobiton.com\n')
    const r = run(DOCTOR)
    const lines = r.stdout.split('\n')
    expect(lines).toContain('✗ Credentials file (line 2 is not a KEY = "value" line)')
    expect(lines).toContain('    → Run /automate:setup: it rewrites a file that an earlier plugin version saved, and keeps every profile.')
    expect(lines).toContain('- Active profile (skipped - earlier check failed)')
    expect(lines).toContain('- Required fields (skipped - earlier check failed)')
    expect(r.stdout + r.stderr).not.toContain('earlier-key')
  })

  it('reads the profile as the CLIs do: a quoted dotted name, and ~/.kobiton/.credentials only', () => {
    fakeCli(bin, CLI_BUILD)
    credentials('["team.prod"]\nKOBITON_USER = "alice"\nKOBITON_API_KEY = "k"\nKOBITON_PORTAL = "https://portal.kobiton.com/"\n')
    const r = run(DOCTOR, [], {KOBITON_PROFILE: 'team.prod', KOBITON_CREDENTIALS_FILE: join(home, 'elsewhere')})
    expect(r.stdout).toContain('✓ Active profile [team.prod]')
    expect(r.stdout).toContain('✓ Required fields (KOBITON_USER, KOBITON_API_KEY, KOBITON_PORTAL)')
  })

  it('skips the profile checks, and fails none, when Node.js is not on PATH', () => {
    fakeCli(bin, CLI_BUILD)
    credentials()
    const lines = run(DOCTOR, [], {PATH: `${bin}:/usr/bin:/bin`}).stdout.split('\n')
    expect(lines).toContain('✓ Credentials file')
    expect(lines).toContain('- Active profile (skipped - the profile was not read: Node.js 18 or later is not on PATH)')
    expect(lines).toContain('- Required fields (skipped - earlier check did not run)')
    expect(lines).toContain('Summary: 2/5 checks passed, 3 skipped.')
  })

  it('skips the profile checks without a credentials file', () => {
    fakeCli(bin, CLI_BUILD)
    const r = run(DOCTOR)
    expect(r.stdout).toContain('✗ Credentials file')
    expect(r.stdout).toContain('- Active profile (skipped - credentials file missing)')
    expect(r.stdout).toContain('- Required fields (skipped - earlier check failed)')
  })

  it('reports a missing profile and missing fields', () => {
    fakeCli(bin, CLI_BUILD)
    credentials('[default]\nKOBITON_USER = "alice"\nKOBITON_API_KEY = 12345\nKOBITON_PORTAL = ""\n')
    let r = run(DOCTOR, [], {KOBITON_PROFILE: 'test'})
    expect(r.stdout).toContain('✗ Active profile [test]')
    r = run(DOCTOR)
    expect(r.stdout).toContain('✓ Active profile [default]')
    expect(r.stdout).toContain('✗ Required fields (missing: KOBITON_API_KEY KOBITON_PORTAL)')
  })

  it('counts a blank value as a missing field', () => {
    fakeCli(bin, CLI_BUILD)
    credentials('[default]\nKOBITON_USER = " "\nKOBITON_API_KEY = "k"\nKOBITON_PORTAL = "https://api.kobiton.com"\n')
    expect(run(DOCTOR).stdout).toContain('✗ Required fields (missing: KOBITON_USER)')
  })

  it('reads KOBITON_PROFILE as the CLIs do: less the blanks around it, and default when it is blank', () => {
    fakeCli(bin, CLI_BUILD)
    credentials('[default]\nKOBITON_USER = "a"\nKOBITON_API_KEY = "k"\nKOBITON_PORTAL = "https://api.kobiton.com"\n'
      + '[test]\nKOBITON_USER = "b"\nKOBITON_API_KEY = "k"\nKOBITON_PORTAL = "https://api.kobiton.com"\n')
    expect(run(DOCTOR, [], {KOBITON_PROFILE: '   '}).stdout).toContain('✓ Active profile [default]')
    expect(run(DOCTOR, [], {KOBITON_PROFILE: ' test '}).stdout).toContain('✓ Active profile [test]')
  })

  it('fails a credentials file that is a link or a folder, and skips the profile checks', () => {
    fakeCli(bin, CLI_BUILD)
    credentials()
    const file = join(home, '.kobiton', '.credentials')
    const real = join(home, 'real-credentials')
    writeFileSync(real, readFileSync(file))
    rmSync(file)
    symlinkSync(real, file)
    let lines = run(DOCTOR).stdout.split('\n')
    expect(lines).toContain('✗ Credentials file (is a symlink, not a regular file)')
    expect(lines).toContain('- Active profile (skipped - credentials file missing)')
    expect(lines).toContain('Summary: 1/5 checks passed, 3 skipped.')
    rmSync(file)
    mkdirSync(file)
    lines = run(DOCTOR).stdout.split('\n')
    expect(lines).toContain('✗ Credentials file (is a directory)')
    expect(lines).toContain('- Required fields (skipped - earlier check failed)')
    expect(lines).toContain('Fix the issues above and rerun /automate:doctor.')
  })

  it('passes a credentials file that others can read, and names its mode', () => {
    fakeCli(bin, CLI_BUILD)
    credentials()
    chmodSync(join(home, '.kobiton', '.credentials'), 0o644)
    const lines = run(DOCTOR).stdout.split('\n')
    expect(lines).toContain('✓ Credentials file (mode is 644, expected 600)')
    expect(lines).toContain('Summary: 4/5 checks passed, 1 skipped.')
  })

  it.skipIf(process.getuid?.() === 0)('reports a credentials file it cannot read', () => {
    fakeCli(bin, CLI_BUILD)
    credentials()
    chmodSync(join(home, '.kobiton', '.credentials'), 0o000)
    const r = run(DOCTOR)
    expect(r.stdout).toContain('✗ Credentials file (cannot be read: EACCES)')
    expect(r.stdout).toContain('- Active profile (skipped - earlier check failed)')
  })

  it('changes nothing on disk', () => {
    fakeCli(bin, CLI_BUILD)
    fakeVusb(bin, VUSB_BUILD)
    fakeCli(join(home, '.kobiton', 'bin'), CLI_BUILD)
    mkdirSync(join(home, '.kobiton', 'cli', CLI_BUILD), {recursive: true})
    credentials()
    chmodSync(join(home, '.kobiton', '.credentials'), 0o644)
    const before = snapshot(home)
    expect(run(DOCTOR).stdout).toContain('Summary: 5/5 checks passed.')
    expect(snapshot(home)).toEqual(before)
  })
})

describe('legacy-cleanup.sh', () => {
  const kbin = () => join(home, '.kobiton', 'bin')

  it('removes the wrapper links, then the empty bin folder, and lists the caches', () => {
    mkdirSync(kbin(), {recursive: true})
    symlinkSync('/somewhere/.claude/plugins/cache/kobiton/automate/1.16.0/skills/run-interactive-session/scripts/run.sh', join(kbin(), 'kobiton'))
    symlinkSync('/somewhere/automate/skills/debug-device-over-vusb/scripts/vusb.sh', join(kbin(), 'vusb'))
    mkdirSync(join(home, '.kobiton', 'cli', CLI_BUILD), {recursive: true})
    writeFileSync(join(home, '.kobiton', 'cli', CLI_BUILD, 'kobiton'), 'x')
    mkdirSync(join(home, '.kobiton', 'vusb', VUSB_BUILD), {recursive: true})
    const r = run(CLEANUP)
    expect(r.code).toBe(0)
    const lines = r.stdout.trim().split('\n')
    expect(lines).toContain(`removed=${join(kbin(), 'kobiton')}`)
    expect(lines).toContain(`removed=${join(kbin(), 'vusb')}`)
    expect(lines.filter((l) => l.startsWith('cache='))).toHaveLength(2)
    expect(lines.find((l) => l.startsWith(`cache=${join(home, '.kobiton', 'cli')} `))).toBeTruthy()
    expect(existsSync(kbin())).toBe(false)
    expect(existsSync(join(home, '.kobiton', 'cli', CLI_BUILD, 'kobiton'))).toBe(true)
  })

  it('removes the Windows exec shim', () => {
    mkdirSync(kbin(), {recursive: true})
    writeFileSync(join(kbin(), 'kobiton'), '#!/bin/bash\nexec bash "/c/Users/a/.claude/plugins/cache/kobiton/automate/1.16.0/skills/run-interactive-session/scripts/run.sh" "$@"\n', {mode: 0o755})
    const r = run(CLEANUP)
    expect(r.stdout.trim()).toBe(`removed=${join(kbin(), 'kobiton')}`)
  })

  it('keeps a ~/.kobiton/bin file that is not the plugin wrapper', () => {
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
    mkdirSync(join(home, '.kobiton', 'cli', CLI_BUILD), {recursive: true})
    mkdirSync(join(home, '.kobiton', 'vusb', VUSB_BUILD), {recursive: true})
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
    mkdirSync(join(home, '.kobiton', 'vusb', VUSB_BUILD), {recursive: true})
    writeFileSync(join(bin, 'pgrep'), '#!/bin/bash\necho 4242\n', {mode: 0o755})
    const r = run(CLEANUP, ['--delete-caches'])
    expect(r.stdout).toContain(`kept=${join(home, '.kobiton', 'vusb')} (a running program was started from it`)
    expect(existsSync(join(home, '.kobiton', 'vusb', VUSB_BUILD))).toBe(true)
  })

  it('deletes the caches on a machine without pgrep (Git Bash)', () => {
    mkdirSync(join(home, '.kobiton', 'cli', CLI_BUILD), {recursive: true})
    const r = run(CLEANUP, ['--delete-caches'], {PATH: `${bin}:/bin`})
    expect(r.code).toBe(0)
    expect(r.stdout.trim()).toBe(`deleted=${join(home, '.kobiton', 'cli')}`)
    expect(existsSync(join(home, '.kobiton', 'cli'))).toBe(false)
  })

  it('keeps the bin folder and the user\'s own files in it after removing the plugin\'s link', () => {
    const scripts = join(home, 'automate', 'skills', 'run-interactive-session', 'scripts')
    mkdirSync(scripts, {recursive: true})
    writeFileSync(join(scripts, 'run.sh'), '')
    mkdirSync(kbin(), {recursive: true})
    symlinkSync(join(scripts, 'run.sh'), join(kbin(), 'kobiton'))
    writeFileSync(join(kbin(), 'other-tool'), 'mine')
    const r = run(CLEANUP)
    expect(r.stdout.trim()).toBe(`removed=${join(kbin(), 'kobiton')}`)
    expect(readFileSync(join(kbin(), 'other-tool'), 'utf8')).toBe('mine')
  })

  it('lists and deletes only the downloaded builds, keeping a skill\'s artifacts when the workspace is the home folder', () => {
    const vusb = join(home, '.kobiton', 'vusb')
    mkdirSync(join(vusb, VUSB_BUILD), {recursive: true})
    mkdirSync(join(vusb, '.download.ab12'), {recursive: true})
    mkdirSync(join(vusb, 'R5CT1234ABC'), {recursive: true})
    writeFileSync(join(vusb, 'R5CT1234ABC', 'logcat.txt'), 'mine')
    mkdirSync(join(vusb, '192.168.1.5:5555'), {recursive: true})
    writeFileSync(join(vusb, '192.168.1.5:5555', 'logcat.txt'), 'mine')
    expect(run(CLEANUP).stdout.trim()).toMatch(new RegExp(`^cache=${vusb} \\d+K$`))
    expect(run(CLEANUP, ['--delete-caches']).stdout.trim()).toBe(`deleted=${vusb}`)
    expect(existsSync(join(vusb, VUSB_BUILD))).toBe(false)
    expect(existsSync(join(vusb, '.download.ab12'))).toBe(false)
    expect(readFileSync(join(vusb, 'R5CT1234ABC', 'logcat.txt'), 'utf8')).toBe('mine')
    expect(readFileSync(join(vusb, '192.168.1.5:5555', 'logcat.txt'), 'utf8')).toBe('mine')
  })

  it('does not list a folder that holds no downloaded builds', () => {
    mkdirSync(join(home, '.kobiton', 'vusb', 'R5CT1234ABC'), {recursive: true})
    mkdirSync(join(home, '.kobiton', 'vusb', '192.168.1.5:5555'), {recursive: true})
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
