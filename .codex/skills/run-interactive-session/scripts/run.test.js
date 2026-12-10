import {describe, it, expect, beforeEach, afterEach} from 'vitest'
import {spawnSync} from 'node:child_process'
import {resolve, join} from 'node:path'
import {mkdtempSync, rmSync, existsSync, writeFileSync, mkdirSync, symlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'

const RUN = resolve(import.meta.dirname, 'run.sh')
const VERSION = '2612.081200.0+master.abcdef0'
const INSTALL_PAGE = 'https://docs.kobiton.com/kobiton-cli/set-up-cli'
const BASH = '/bin/bash'

// A fake kobiton CLI: `--version` prints `kobiton <version>`; `session create --help`
// lists --hide unless built without it; anything else prints its arguments and the
// credentials the wrapper exported.
function makeFakeCli(dir, version, {hide = true} = {}) {
  mkdirSync(dir, {recursive: true})
  const bin = join(dir, 'kobiton')
  writeFileSync(bin, `#!/bin/bash
if [ "\${1:-}" = "--version" ]; then echo "kobiton ${version}"; exit 0; fi
if [ "\${1:-} \${2:-} \${3:-}" = "session create --help" ]; then echo "Usage: kobiton session create${hide ? ' [--hide]' : ''}"; exit 0; fi
printf 'ARG:%s\\n' "$@"
echo "USER=\${KOBITON_USER:-} KEY=\${KOBITON_API_KEY:-} PORTAL=\${KOBITON_PORTAL:-} TOOL=\${KOBITON_AI_TOOL_NAME:-}"
`, {mode: 0o755})
  return bin
}

let home, bin
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'run-sh-'))
  bin = join(home, 'bin')
  mkdirSync(join(home, '.kobiton'), {recursive: true})
  writeFileSync(join(home, '.kobiton', '.credentials'),
    '[default]\nKOBITON_USER = alice\nKOBITON_API_KEY = secret-key\nKOBITON_PORTAL = https://api.example.com\n')
})
afterEach(() => {
  rmSync(home, {recursive: true, force: true})
})

// Only the sandbox's folders and the system basics: a kobiton on the test machine must not leak in.
function run(args, extra = {}) {
  const env = {HOME: home, PATH: `${bin}:/usr/bin:/bin`, CLAUDECODE: '1', ...extra}
  const r = spawnSync(BASH, [RUN, ...args], {encoding: 'utf8', timeout: 20000, env})
  return {code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? ''}
}

describe('run.sh', () => {
  it('runs the kobiton on PATH with the profile credentials and the AI tool name', () => {
    makeFakeCli(bin, VERSION)
    const r = run(['device', 'list'])
    expect(r.code).toBe(0)
    expect(r.stdout.split('\n').filter(Boolean)).toEqual([
      'ARG:device', 'ARG:list',
      'USER=alice KEY=secret-key PORTAL=https://api.example.com TOOL=Claude'
    ])
    expect(r.stderr).toBe('')
    expect(existsSync(join(home, '.kobiton', 'cli'))).toBe(false)
  })

  it('takes the portal from the plugin\'s .mcp.json when the profile has none', () => {
    makeFakeCli(bin, VERSION)
    writeFileSync(join(home, '.kobiton', '.credentials'), '[default]\nKOBITON_USER = alice\nKOBITON_API_KEY = secret-key\n')
    const r = run(['device', 'list'])
    expect(r.code).toBe(0)
    expect(r.stdout).toContain('PORTAL=https://api.kobiton.com TOOL=Claude')
  })

  it('falls back to ~/.local/bin when kobiton is not on PATH yet', () => {
    makeFakeCli(join(home, '.local', 'bin'), VERSION)
    const r = run(['session', 'ping'])
    expect(r.code).toBe(0)
    expect(r.stdout).toContain('ARG:ping')
  })

  it('skips a relative PATH entry, which would resolve against the working directory', () => {
    makeFakeCli(join(home, 'relbin'), VERSION)
    const r = spawnSync(BASH, [RUN, 'device', 'list'], {encoding: 'utf8', timeout: 20000, cwd: home, env: {HOME: home, PATH: 'relbin:/usr/bin:/bin', CLAUDECODE: '1'}})
    expect(r.status).toBe(127)
    expect(r.stderr).toContain(INSTALL_PAGE)
  })

  it('reads a literal ~/ PATH entry as the home folder', () => {
    makeFakeCli(join(home, 'tools'), VERSION)
    const r = run(['device', 'list'], {PATH: '~/tools:/usr/bin:/bin'})
    expect(r.code).toBe(0)
    expect(r.stdout).toContain('ARG:list')
  })

  it('skips a ~/.kobiton/bin/kobiton wrapper link and reports the CLI missing', () => {
    makeFakeCli(join(home, '.kobiton', 'bin'), VERSION)
    const r = run(['device', 'list'], {PATH: `${join(home, '.kobiton', 'bin')}:/usr/bin:/bin`})
    expect(r.code).toBe(127)
    expect(r.stderr).toContain('the kobiton CLI is not installed')
    expect(r.stderr).toContain(INSTALL_PAGE)
  })

  it('exits 127 with the install page when no CLI is installed', () => {
    const r = run(['device', 'list'])
    expect(r.code).toBe(127)
    expect(r.stderr).toContain(INSTALL_PAGE)
    expect(r.stdout).toBe('')
  })

  it('uses KOBITON_CLI_BIN over PATH', () => {
    makeFakeCli(bin, VERSION)
    const other = makeFakeCli(join(home, 'other'), '9999.1.0+master.0000000')
    const r = run(['--version'], {KOBITON_CLI_BIN: other})
    expect(r.stdout.trim()).toBe('kobiton 9999.1.0+master.0000000')
  })

  it('refuses a CLI that is not named kobiton, since the wrapper runs it by that name', () => {
    makeFakeCli(bin, VERSION)
    const other = join(home, 'other', 'kobiton-dev')
    mkdirSync(join(home, 'other'))
    writeFileSync(other, '#!/bin/bash\necho dev\n', {mode: 0o755})
    const r = run(['--version'], {KOBITON_CLI_BIN: other})
    expect(r.code).toBe(127)
    expect(r.stdout).toBe('')
    expect(r.stderr).toBe(`Error: ${other} is not named kobiton. Install the kobiton CLI: ${INSTALL_PAGE}\n`)
  })

  const argsOf = (r) => r.stdout.split('\n').filter((l) => l.startsWith('ARG:')).map((l) => l.slice(4))

  it.each([
    [['session', 'create']],
    [['-u', 'UDID1', 'session', 'create']],
    [['session', '-u', 'UDID1', 'create']],
    [['session', '--udid', 'UDID1', 'create']],
    [['--udid=UDID1', 'session', 'create']],
    [['-l', 'debug', 'session', '-p', 'https://portal.example.com', 'create']],
    [['--unknown-flag', 'https://host.example.com', 'session', 'create']]
  ])('adds --hide to %j', (args) => {
    makeFakeCli(bin, VERSION)
    const r = run(args)
    expect(r.code).toBe(0)
    expect(argsOf(r)).toEqual([...args, '--hide'])
  })

  it('keeps a --hide the agent passed, once', () => {
    makeFakeCli(bin, VERSION)
    expect(argsOf(run(['session', 'create', '--hide']))).toEqual(['session', 'create', '--hide'])
  })

  it.each([
    [['session', 'list']],
    [['-u', 'create', 'session', 'list']],
    [['device', 'create']],
    [['webdriver', 'type', 'session', 'create']]
  ])('leaves %j alone', (args) => {
    makeFakeCli(bin, VERSION)
    expect(argsOf(run(args))).toEqual(args)
  })

  it('refuses session create when the installed CLI does not know --hide', () => {
    makeFakeCli(bin, VERSION, {hide: false})
    const r = run(['session', 'create'])
    expect(r.code).toBe(1)
    expect(r.stderr).toContain("refusing to run 'session create'")
    expect(r.stderr).toContain(INSTALL_PAGE)
    expect(r.stdout).toBe('')
  })

  it('reports a missing profile', () => {
    makeFakeCli(bin, VERSION)
    const r = run(['device', 'list'], {KOBITON_PROFILE: 'nope'})
    expect(r.code).toBe(1)
    expect(r.stderr).toContain('Profile [nope] not found')
  })

  it('stops instead of looping when a kobiton on PATH leads back to the wrapper', () => {
    const loopDir = join(home, 'loop')
    mkdirSync(loopDir)
    symlinkSync(RUN, join(loopDir, 'kobiton'))
    const r = run(['device', 'list'], {PATH: `${loopDir}:/usr/bin:/bin`})
    expect(r.code).toBe(127)
    expect(r.stderr).toContain("runs this plugin's wrapper again")
  })
})
