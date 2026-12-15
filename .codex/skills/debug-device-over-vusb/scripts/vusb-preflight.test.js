import {describe, it, expect, beforeEach, afterEach} from 'vitest'
import {spawnSync} from 'node:child_process'
import {resolve, join} from 'node:path'
import {mkdtempSync, rmSync, existsSync, writeFileSync, mkdirSync, symlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'

const PREFLIGHT = resolve(import.meta.dirname, 'vusb-preflight.sh')
const WRAPPER = resolve(import.meta.dirname, 'vusb.sh')
const VERSION = '2609.111336.0+master.a033b54'
const INSTALL_PAGE = 'https://docs.kobiton.com/debugging/set-up-virtualusb'
const OTHER = '2612.1.0+master.1111111'

// Use /bin/bash absolute so PATH games in the environment can't break bash resolution.
const BASH = '/bin/bash'

function run(script, args, env) {
  const r = spawnSync(BASH, [script, ...args], {encoding: 'utf8', timeout: 20000, env})
  return {code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? ''}
}

// `key=value` stdout lines -> object (first `=` splits)
function parse(stdout) {
  const out = {}
  for (const line of stdout.split('\n')) {
    const i = line.indexOf('=')
    if (i > 0) out[line.slice(0, i)] = line.slice(i + 1)
  }
  return out
}

function lastLine(stdout) {
  return stdout.trimEnd().split('\n').at(-1)
}

// Writes a fake client at <dir>/<name> that prints `virtualUSB <version>` for
// --version and otherwise echoes its arguments.
function makeFakeVusb(dir, version, name = 'vusb') {
  mkdirSync(dir, {recursive: true})
  const bin = join(dir, name)
  writeFileSync(bin, `#!/bin/bash\nif [ "\${1:-}" = "--version" ]; then echo "virtualUSB ${version}"; exit 0; fi\nprintf 'ARG:%s\\n' "$@"\n`, {mode: 0o755})
  return bin
}

let home, shim, bin
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'vusb-preflight-'))
  shim = join(home, 'shim')
  bin = join(home, 'bin')
  mkdirSync(shim)
  mkdirSync(bin)
  // No virtualUSB daemon unless a test starts one, whatever runs on the test machine.
  writeFileSync(join(shim, 'pgrep'), '#!/bin/bash\nexit 1\n', {mode: 0o755})
  // Any download attempt is recorded, and fails.
  writeFileSync(join(shim, 'curl'), `#!/bin/bash\necho "$@" >> "${join(home, 'curl.log')}"\nexit 7\n`, {mode: 0o755})
})
afterEach(() => {
  rmSync(home, {recursive: true, force: true})
})

// The host's own vusb (/usr/local/bin, /Applications, /opt/kobiton/bin) must not leak in.
const env = (extra = {}) => ({
  HOME: home,
  PATH: `${shim}:${bin}:/usr/bin:/bin`,
  KOBITON_VUSB_SYSTEM_APP: join(home, 'nope.app'),
  ...extra
})
const darwin = (extra) => env({KOBITON_VUSB_PLATFORM_OVERRIDE: 'Darwin', ...extra})

// runningDcb(version) -> shims pgrep/ps so a daemon at <version> appears to be running
function runningDcb(version) {
  const dcb = join(shim, 'fake-dcb')
  writeFileSync(dcb, `#!/bin/bash\necho "deviceBridge ${version}"\n`, {mode: 0o755})
  writeFileSync(join(shim, 'pgrep'), '#!/bin/bash\necho 4242\n', {mode: 0o755})
  writeFileSync(join(shim, 'ps'), `#!/bin/bash\necho "${dcb}"\n`, {mode: 0o755})
}

function expectNothingDownloadedOrCached() {
  expect(existsSync(join(home, 'curl.log'))).toBe(false)
  expect(existsSync(join(home, '.kobiton'))).toBe(false)
}

describe('vusb-preflight.sh', () => {
  it('redirects unknown platforms', () => {
    const r = run(PREFLIGHT, [], env({KOBITON_VUSB_PLATFORM_OVERRIDE: 'Plan9'}))
    expect(r.code).toBe(0)
    const kv = parse(r.stdout)
    expect(kv.platform).toBe('unknown')
    expect(lastLine(r.stdout)).toBe('outcome=redirected (limitation)')
    expect(r.stderr).toMatch(/unsupported platform 'Plan9'/)
    expectNothingDownloadedOrCached()
  })

  it('supports Linux: the vusb on PATH needs no action', () => {
    const vusb = makeFakeVusb(bin, VERSION)
    const r = run(PREFLIGHT, [], env({KOBITON_VUSB_PLATFORM_OVERRIDE: 'Linux'}))
    expect(r.code).toBe(0)
    const kv = parse(r.stdout)
    expect(kv.platform).toBe('linux')
    expect(kv.installed).toBe(VERSION)
    expect(kv.vusb).toBe(vusb)
    expect(lastLine(r.stdout)).toBe('outcome=no action needed')
    expect(r.stderr).toBe('')
    expectNothingDownloadedOrCached()
  })

  it('macOS: uses the vusb on PATH and reports the contract keys in order', () => {
    const vusb = makeFakeVusb(bin, VERSION)
    const r = run(PREFLIGHT, [], darwin())
    expect(r.code).toBe(0)
    expect(r.stdout.trimEnd().split('\n').map((l) => l.split('=')[0])).toEqual(['platform', 'installed', 'vusb', 'outcome'])
    expect(parse(r.stdout)).toMatchObject({platform: 'darwin', installed: VERSION, vusb, outcome: 'no action needed'})
    expectNothingDownloadedOrCached()
  })

  it('macOS: falls back to the app bundle when vusb is not on PATH yet', () => {
    const app = join(home, 'Applications', 'virtualUSB.app')
    const vusb = makeFakeVusb(join(app, 'Contents', 'MacOS'), VERSION)
    const r = run(PREFLIGHT, [], darwin({KOBITON_VUSB_SYSTEM_APP: app}))
    expect(parse(r.stdout)).toMatchObject({installed: VERSION, vusb, outcome: 'no action needed'})
  })

  it('skips a ~/.kobiton/bin/vusb wrapper link and hands off with the install page', () => {
    makeFakeVusb(join(home, '.kobiton', 'bin'), VERSION)
    const r = run(PREFLIGHT, [], darwin({PATH: `${shim}:${join(home, '.kobiton', 'bin')}:/usr/bin:/bin`}))
    expect(r.code).toBe(0)
    expect(parse(r.stdout)).toMatchObject({installed: '', vusb: '', outcome: 'handed off to human'})
    expect(r.stderr).toContain('virtualUSB is not installed')
    expect(r.stderr).toContain(INSTALL_PAGE)
    expect(existsSync(join(home, 'curl.log'))).toBe(false)
  })

  it('hands off when a running daemon (dcb) is another version than the client', () => {
    makeFakeVusb(bin, VERSION)
    runningDcb('1.0.0')
    const r = run(PREFLIGHT, [], darwin())
    expect(parse(r.stdout).outcome).toBe('handed off to human')
    expect(r.stderr).toMatch(/daemon from another install is running \(dcb 1\.0\.0\)/)
  })

  it('accepts a running daemon at the version of the client', () => {
    makeFakeVusb(bin, VERSION)
    runningDcb(VERSION)
    const r = run(PREFLIGHT, [], darwin())
    expect(parse(r.stdout).outcome).toBe('no action needed')
  })

  it('names a running daemon when the client is missing', () => {
    runningDcb('1.0.0')
    const r = run(PREFLIGHT, [], darwin())
    expect(parse(r.stdout).outcome).toBe('handed off to human')
    expect(r.stderr).toMatch(/daemon \(dcb\) is already running/)
  })

  it('Windows, client missing: install page, then setup-adb naming the adb folder', () => {
    makeFakeVusb(join(home, 'platform-tools'), 'x', 'adb')
    const r = run(PREFLIGHT, [], env({KOBITON_VUSB_PLATFORM_OVERRIDE: 'MINGW64_NT-10.0', PATH: `${shim}:${join(home, 'platform-tools')}:/usr/bin:/bin`}))
    expect(parse(r.stdout)).toMatchObject({platform: 'windows', outcome: 'handed off to human'})
    expect(r.stderr).toContain(`1. Install virtualUSB for Windows`)
    expect(r.stderr).toContain(INSTALL_PAGE)
    expect(r.stderr).toContain(`set "PATH=%PATH%;${join(home, 'platform-tools')}"`)
    expect(r.stderr).toContain('vusb.exe" setup-adb')
    expect(r.stderr).not.toMatch(/Install Android SDK Platform-Tools/)
    expectNothingDownloadedOrCached()
  })

  it('Windows, client and adb missing: adds an install-adb step before setup-adb', () => {
    const r = run(PREFLIGHT, [], env({KOBITON_VUSB_PLATFORM_OVERRIDE: 'MINGW64_NT-10.0'}))
    expect(r.stderr).toMatch(/2\. Install Android SDK Platform-Tools/)
    expect(r.stderr).toMatch(/3\. Open an administrator terminal/)
    expect(r.stderr).toMatch(/4\. Re-run this preflight/)
  })

  it('Windows: finds vusb.exe on PATH', () => {
    const vusb = makeFakeVusb(bin, VERSION, 'vusb.exe')
    const r = run(PREFLIGHT, [], env({KOBITON_VUSB_PLATFORM_OVERRIDE: 'MINGW64_NT-10.0'}))
    expect(parse(r.stdout)).toMatchObject({installed: VERSION, vusb, outcome: 'no action needed'})
  })
})

describe('vusb.sh wrapper', () => {
  it('runs the vusb on PATH and passes --version through', () => {
    makeFakeVusb(bin, VERSION)
    const r = run(WRAPPER, ['--version'], darwin())
    expect(r.code).toBe(0)
    expect(r.stdout.trim()).toBe(`virtualUSB ${VERSION}`)
    expect(r.stderr).toBe('')
    expectNothingDownloadedOrCached()
  })

  it('runs on Linux', () => {
    makeFakeVusb(bin, VERSION)
    const r = run(WRAPPER, ['status'], env({KOBITON_VUSB_PLATFORM_OVERRIDE: 'Linux'}))
    expect(r.code).toBe(0)
    expect(r.stdout.trim()).toBe('ARG:status')
  })

  it('passes login through as given: the client signs in from the saved profile itself', () => {
    makeFakeVusb(bin, VERSION)
    mkdirSync(join(home, '.kobiton'))
    writeFileSync(join(home, '.kobiton', '.credentials'),
      '[default]\nKOBITON_USER = "alice"\nKOBITON_API_KEY = "secret-key"\nKOBITON_PORTAL = "https://api.example.com"\n')
    const r = run(WRAPPER, ['login'], darwin())
    expect(r.code).toBe(0)
    expect(r.stdout.split('\n').filter(Boolean)).toEqual(['ARG:login'])
    expect(r.stdout + r.stderr).not.toContain('secret-key')
  })

  it('does not read the credentials file: login passes through whatever the file holds', () => {
    makeFakeVusb(bin, VERSION)
    mkdirSync(join(home, '.kobiton'))
    writeFileSync(join(home, '.kobiton', '.credentials'), 'not a profile file\n')
    const r = run(WRAPPER, ['login'], darwin({KOBITON_PROFILE: 'missing'}))
    expect(r.code).toBe(0)
    expect(r.stderr).toBe('')
    expect(r.stdout.split('\n').filter(Boolean)).toEqual(['ARG:login'])
  })

  it('passes login and connect through on a machine with no credentials file', () => {
    makeFakeVusb(bin, VERSION)
    let r = run(WRAPPER, ['login'], darwin())
    expect(r.code).toBe(0)
    expect(r.stdout.split('\n').filter(Boolean)).toEqual(['ARG:login'])
    r = run(WRAPPER, ['connect', '--udid', 'R5CT1234ABC'], darwin())
    expect(r.code).toBe(0)
    expect(r.stdout.split('\n').filter(Boolean)).toEqual(['ARG:connect', 'ARG:--udid', 'ARG:R5CT1234ABC'])
    expect(existsSync(join(home, '.kobiton'))).toBe(false)
  })

  it('passes explicit login flags through unchanged', () => {
    makeFakeVusb(bin, VERSION)
    const r = run(WRAPPER, ['login', '--apikey', 'k', '--username', 'u', '--apibaseurl', 'https://api.example.com'], darwin())
    expect(r.code).toBe(0)
    expect(r.stdout.split('\n').filter(Boolean)).toEqual([
      'ARG:login', 'ARG:--apikey', 'ARG:k', 'ARG:--username', 'ARG:u', 'ARG:--apibaseurl', 'ARG:https://api.example.com'
    ])
  })

  it('uses KOBITON_VUSB_BIN over PATH', () => {
    makeFakeVusb(bin, VERSION)
    const other = makeFakeVusb(join(home, 'other'), OTHER)
    const r = run(WRAPPER, ['--version'], darwin({KOBITON_VUSB_BIN: other}))
    expect(r.stdout.trim()).toBe(`virtualUSB ${OTHER}`)
  })

  it('exits 127 with the install page when no client is installed', () => {
    const r = run(WRAPPER, ['status'], darwin())
    expect(r.code).toBe(127)
    expect(r.stderr).toContain('the virtualUSB client is not installed')
    expect(r.stderr).toContain(INSTALL_PAGE)
    expectNothingDownloadedOrCached()
  })

  it('stops instead of looping when a vusb on PATH leads back to the wrapper', () => {
    const loopDir = join(home, 'loop')
    mkdirSync(loopDir)
    symlinkSync(WRAPPER, join(loopDir, 'vusb'))
    const r = run(WRAPPER, ['status'], darwin({PATH: `${shim}:${loopDir}:/usr/bin:/bin`}))
    expect(r.code).toBe(127)
    expect(r.stderr).toContain("runs this plugin's wrapper again")
  })
})
