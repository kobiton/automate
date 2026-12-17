import {describe, it, expect} from 'vitest'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {resolve, join} from 'node:path'

const HOOKS = resolve(import.meta.dirname, '..', '.claude-plugin', 'hooks')
const HOOK = join(HOOKS, 'kobiton-guard.sh')
const BASH = '/bin/bash'

// Runs the hook as Claude Code does: the PreToolUse input on stdin. PATH names no folder, so the
// script can start no other program, and TMPDIR names none, so it can keep no temporary file.
function runRaw(stdin) {
  const env = {PATH: '/nonexistent', TMPDIR: '/nonexistent/tmp'}
  const r = spawnSync(BASH, [HOOK], {input: stdin, encoding: 'utf8', timeout: 10000, env})
  return {code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? ''}
}
function run(command, {description = 'Run a command', pretty = false, tool = 'Bash'} = {}) {
  const input = {
    session_id: 's', transcript_path: '/tmp/t.jsonl', cwd: '/work', hook_event_name: 'PreToolUse',
    tool_name: tool, tool_input: {command, description}
  }
  return runRaw(pretty ? JSON.stringify(input, null, 2) : JSON.stringify(input))
}
const refused = (r) => {
  if (r.stdout === '') return false
  const out = JSON.parse(r.stdout).hookSpecificOutput
  expect(out.hookEventName).toBe('PreToolUse')
  expect(out.permissionDecision).toBe('deny')
  expect(out.permissionDecisionReason).toContain('--hide')
  return true
}

describe('kobiton-guard.sh: kobiton session create', () => {
  it.each([
    'kobiton session create',
    'kobiton -u R5CT1234ABC session create',
    'kobiton --udid R5CT1234ABC session create --capture screenshots,logs',
    'kobiton --udid=R5CT1234ABC session create -t 30',
    'kobiton -l debug -p https://api.kobiton.com -u R5CT1234ABC session create',
    'kobiton session -u R5CT1234ABC create',
    'Kobiton -u R5CT1234ABC session create',
    '/usr/local/bin/KOBITON.EXE -u R5CT1234ABC session create',
    '/Users/a/.local/bin/kobiton -u R5CT1234ABC session create',
    '"$HOME/.local/bin/kobiton" -u R5CT1234ABC session create',
    '~/.local/bin/kobiton.exe -u R5CT1234ABC session create',
    'KOBITON_PROFILE=test kobiton -u R5CT1234ABC session create',
    'mkdir -p .kobiton && kobiton -u R5CT1234ABC session create',
    'kobiton session ping || kobiton -u R5CT1234ABC session create',
    'ID=$(kobiton -u R5CT1234ABC session create | cut -d" " -f2)',
    'echo start\nkobiton -u R5CT1234ABC session create\necho done',
    'kobiton -u R5CT1234ABC session create > "out file.txt" 2>&1',
    'kobiton --username alice --api-key k -u R5CT1234ABC session create',
    '"C:\\Users\\a\\.local\\bin\\kobiton.exe" -u R5CT1234ABC session create',
    '"C:\\Users\\Ann Lee\\.local\\bin\\kobiton.exe" -u R5CT1234ABC session create',
    '\'/Users/ann lee/.local/bin/kobiton\' -u R5CT1234ABC session create',
    'timeout 120 kobiton -u R5CT1234ABC session create',
    'timeout -k 5 120 kobiton -u R5CT1234ABC session create',
    'env KOBITON_PROFILE=test kobiton -u R5CT1234ABC session create',
    'nohup kobiton -u R5CT1234ABC session create &',
    'time kobiton -u R5CT1234ABC session create',
    'if kobiton -u R5CT1234ABC session create; then echo ok; fi',
    'for d in A B; do kobiton -u "$d" session create; done',
    '(kobiton -u R5CT1234ABC session create)',
    '{ kobiton -u R5CT1234ABC session create; }',
    'echo `kobiton -u R5CT1234ABC session create`',
    'echo "é😀"; kobiton -u R5CT1234ABC session create',
    'ID=$(kobiton -u R5CT1234ABC session create)',
    'kobiton -u "${UDID}" session create',
    'kobiton -u $(cat udid.txt) session create',
    'kobiton --api-base https://api.example.com session create',
    'kobiton -u R5CT1234ABC --capture video session create',
    'kobiton --deviceconnect device.example.com -u R5CT1234ABC session create',
    'kobiton "session" "create"',
    'kobiton -u R5CT1234ABC \\\n  session create --capture logs',
    'kobiton -u R5CT1234ABC session create \\\n  --capture logs',
    'KOBITON_PROFILE="my team" kobiton -u R5CT1234ABC session create',
    'env -i kobiton -u R5CT1234ABC session create',
    'env -u NAME kobiton -u R5CT1234ABC session create',
    'time -p kobiton -u R5CT1234ABC session create',
    'nice -n 5 kobiton -u R5CT1234ABC session create',
    'kobiton -u "$(adb devices | head -1)" session create',
    'X="$(echo "$(kobiton -u R5CT1234ABC session create)")"',
    'kobiton -u R5CT1234ABC session create # add --hide later',
    'kobiton -u R5CT1234ABC session create>out.txt',
    'kobiton -u R5CT1234ABC session create &>log',
    '>log kobiton -u R5CT1234ABC session create',
    'f() { kobiton -u R5CT1234ABC session create; }',
    'case $a in x) kobiton -u R5CT1234ABC session create ;; esac',
    'diff <(kobiton -u R5CT1234ABC session create) b',
    'echo \'a;b\'; kobiton -u R5CT1234ABC session create',
    'echo $((1 << 2)); kobiton -u R5CT1234ABC session create',
    "cat > notes.md <<'EOF'\nkobiton session create\nEOF\nkobiton -u R5CT1234ABC session create",
    'cat <<EOF; kobiton -u R5CT1234ABC session create\nbody\nEOF',
    'read -r A B <<< "$LINE"\nkobiton -u R5CT1234ABC session create',
    'cat <<<hi; kobiton -u R5CT1234ABC session create',
    'cat <<EOF\n$(kobiton -u R5CT1234ABC session create)\nEOF',
    'cat <<EOF\nnote `kobiton -u R5CT1234ABC session create`\nEOF',
    'cat <<EOF\nx $(echo a; kobiton -u R5CT1234ABC session create) y\nEOF',
    'cat <<EOF\n$(\nkobiton -u R5CT1234ABC session create\n)\nEOF',
    "echo $'it\\'s'\nkobiton -u R5CT1234ABC session create",
    "echo $'a;b'; kobiton -u R5CT1234ABC session create"
  ])('refuses %j', (command) => {
    const r = run(command)
    expect(r.code).toBe(0)
    expect(refused(r)).toBe(true)
    expect(r.stderr).toBe('')
  })

  it.each([
    'kobiton -u R5CT1234ABC session create --hide',
    'kobiton -u R5CT1234ABC session create --hide --capture screenshots,view-trees,foreground-apps,video,logs,metrics,user-action,wait-for-idle',
    'kobiton session create --help',
    'kobiton session create -h',
    'kobiton help session create',
    'kobiton session help create',
    'kobiton session ping',
    'kobiton session end',
    'kobiton session list --state COMPLETE',
    'kobiton --version',
    'kobiton wd post element \'{"using":"xpath","value":"//*[@text=\\"session create\\"]"}\'',
    'kobiton device shell input text session create',
    'kobiton app upload ./session/create/app.apk',
    'echo "kobiton session create"',
    'grep -rn "kobiton session create" skills/',
    'git commit -m "docs: kobiton session create"',
    'ls -la',
    'kobiton-helper session create',
    'mykobiton session create',
    'timeout 120 kobiton -u R5CT1234ABC session create --hide',
    'kobiton --username alice --api-key k session list',
    'command -v kobiton',
    'env kobiton session list',
    'echo kobiton session create',
    'echo "é😀"',
    'ID=$(kobiton -u R5CT1234ABC session create --hide)',
    'kobiton -u "${UDID}" session create --hide --capture video',
    'kobiton -u test session list',
    'kobiton --username test --api-key k session ping',
    'kobiton -u R5CT1234ABC session create \\\n  --hide --capture logs',
    'kobiton -u R5CT1234ABC \\\n  session create --hide',
    'kobiton -l debug -u R5CT1234ABC session create --hide',
    'kobiton -l trace session list',
    'kobiton -l trace session create --help',
    'git commit -m "fix: hide token (kobiton session create)"',
    'git commit -m "docs; kobiton session create hides"',
    'gh pr create --body "Summary\nkobiton session create is refused\n(see the hook)"',
    "cat > notes.md <<'EOF'\nkobiton session create\nEOF",
    'cat <<-EOF\n\tkobiton session create; echo (x)\n\tEOF\necho done',
    "cat <<'EOF'\n$(kobiton -u R5CT1234ABC session create)\nEOF",
    'cat <<\\EOF\n$(kobiton -u R5CT1234ABC session create)\nEOF',
    'cat <<"EOF"\n`kobiton -u R5CT1234ABC session create`\nEOF',
    'cat <<EOF\nkobiton session create "quoted" on $(date)\nEOF',
    'cat <<EOF\n$(kobiton -u R5CT1234ABC session create --hide)\nEOF',
    'read -r A B <<< "kobiton session create"',
    "echo $'kobiton session create\\n'",
    'echo \'a; kobiton session create; b\'',
    '# kobiton session create',
    'kobiton -u R5CT1234ABC session create --hide # no trace',
    'kobiton -u R5CT1234ABC session create 2>&1 --hide',
    'kobiton -u R5CT1234ABC session create --hide>out.txt',
    'f() { kobiton -u R5CT1234ABC session create --hide; }',
    'diff <(kobiton session list) b'
  ])('allows %j', (command) => {
    const r = run(command)
    expect(r.code).toBe(0)
    expect(r.stdout).toBe('')
    expect(r.stderr).toBe('')
  })

  it.each([
    'bash -c "kobiton -u R5CT1234ABC session create"',
    'K=$(command -v kobiton); $K -u R5CT1234ABC session create',
    'echo R5CT1234ABC | xargs -I{} kobiton -u {} session create'
  ])('does not see a kobiton in another program\'s arguments or behind a variable: %j', (command) => {
    const r = run(command)
    expect(r.code).toBe(0)
    expect(r.stdout).toBe('')
    expect(r.stderr).toBe('')
  })

  it.each([
    'kobiton -l trace -u R5CT1234ABC session create --hide',
    'kobiton --log-level=TRACE -u R5CT1234ABC session create --hide --capture logs',
    'kobiton -u R5CT1234ABC session create --hide --log-level trace',
    'kobiton -ltrace -u R5CT1234ABC session create --hide',
    'kobiton -l=trace -u R5CT1234ABC session create --hide',
    'kobiton --log-level="trace" -u R5CT1234ABC session create --hide',
    'kobiton --log-level=\'Trace\' -u R5CT1234ABC session create --hide',
    'kobiton -l "trace" -u R5CT1234ABC session create --hide',
    'kobiton -l"trace" -u R5CT1234ABC session create --hide',
    'ID=$(kobiton -u R5CT1234ABC session create --hide -l trace)',
    'kobiton -u R5CT1234ABC session create --hide 2>&1 -l trace'
  ])('refuses a hidden create at log level trace, which prints the response that carries the token: %j', (command) => {
    const r = run(command)
    expect(refused(r)).toBe(true)
    expect(JSON.parse(r.stdout).hookSpecificOutput.permissionDecisionReason).toContain('log level trace')
    expect(r.stderr).toBe('')
  })

  it.each([
    'kobiton -l trace,info -u R5CT1234ABC session create --hide',
    'kobiton -l debug,kobiton_api=trace -u R5CT1234ABC session create --hide',
    'kobiton -l "debug),kobiton_api=trace" -u R5CT1234ABC session create --hide',
    'kobiton -l \'\' -u R5CT1234ABC session create --hide',
    'kobiton --log-level= -u R5CT1234ABC session create --hide',
    'kobiton -l $LEVEL -u R5CT1234ABC session create --hide',
    `kobiton --log-level=${'x'.repeat(4000)} -u R5CT1234ABC session create --hide`
  ])('refuses a hidden create whose log level it cannot read as off, error, warn, info or debug: %j', (command) => {
    const r = run(command)
    expect(refused(r)).toBe(true)
    expect(r.stderr).toBe('')
  })

  it.each([
    'kobiton -l debug -u R5CT1234ABC session create --hide',
    'kobiton -linfo -u R5CT1234ABC session create --hide',
    'kobiton -l=error -u R5CT1234ABC session create --hide',
    'kobiton --log-level="warn" -u R5CT1234ABC session create --hide',
    'kobiton -l"debug" -u R5CT1234ABC session create --hide',
    'kobiton --log-level OFF -u R5CT1234ABC session create --hide',
    'ID=$(kobiton -u R5CT1234ABC session create --hide -l debug)',
    'ID=$(kobiton -u R5CT1234ABC session create --hide -l "debug")',
    'ID=`kobiton -u R5CT1234ABC session create --hide --log-level=info`',
    'kobiton -ltrace session list',
    'kobiton -l=trace -u R5CT1234ABC device shell getprop'
  ])('allows a hidden create at a level that prints no response, and trace on other commands: %j', (command) => {
    const r = run(command)
    expect(r.code).toBe(0)
    expect(r.stdout).toBe('')
    expect(r.stderr).toBe('')
  })

  it('does not join a comment line that ends in a backslash with the command after it', () => {
    expect(refused(run('# make a session \\\nkobiton -u R5CT1234ABC session create'))).toBe(true)
    expect(run('  # make a session \\\nkobiton -u R5CT1234ABC session create --hide').stdout).toBe('')
  })

  it('reads the command alone: a --hide in the description does not allow it', () => {
    expect(refused(run('kobiton -u R5CT1234ABC session create', {description: 'Create a session with --hide'}))).toBe(true)
  })

  it('reads the command alone: a session create in the description does not refuse it', () => {
    expect(run('kobiton session ping', {description: 'kobiton session create'}).stdout).toBe('')
  })

  it('reads input printed with spaces after the colons', () => {
    expect(refused(run('kobiton -u R5CT1234ABC session create', {pretty: true}))).toBe(true)
    expect(run('kobiton -u R5CT1234ABC session create --hide', {pretty: true}).stdout).toBe('')
  })

  it('keeps a backslash before a quote apart from an escaped quote', () => {
    // The command ends in a backslash: the JSON holds `\\"` and the string closes there.
    expect(refused(run('kobiton session create \\'))).toBe(true)
    expect(run('echo \\').stdout).toBe('')
  })

  it.each(['', 'not json', '{"tool_name":"Bash"}', '{"tool_name":"Bash","tool_input":{"note":"kobiton session create"}}'])(
    'allows input it cannot read: %j', (stdin) => {
      const r = runRaw(stdin)
      expect(r.code).toBe(0)
      expect(r.stdout).toBe('')
    })

  it.each([
    ['4000 commands on one line', `${'echo line; '.repeat(4000)}kobiton -u R5CT1234ABC session create`],
    ['a 2000-line script', `${'echo "a line"\n'.repeat(2000)}kobiton -u R5CT1234ABC session create`],
    ['2000 escaped quotes and backslashes', `${'printf "%s\\n" "x"; '.repeat(1000)}kobiton -u R5CT1234ABC session create`]
  ])('reads %s inside the hook\'s 5-second timeout', (_name, command) => {
    const started = Date.now()
    expect(refused(run(command))).toBe(true)
    expect(Date.now() - started).toBeLessThan(4000)
  })

  it('reads a command that follows a line ending in a backslash escape', () => {
    expect(refused(run('printf "a\\n"\nkobiton -u R5CT1234ABC session create'))).toBe(true)
    expect(run('echo "kobiton\\nsession create"').stdout).toBe('')
  })

  it.each([
    'kobiton -u R5CT1234ABC session create',
    '& kobiton -u R5CT1234ABC session create',
    "& 'C:\\Program Files\\Kobiton\\Kobiton.exe' -u R5CT1234ABC session create",
    '.\\kobiton.exe -u R5CT1234ABC session create',
    '$s = kobiton -u R5CT1234ABC session create',
    '$s=kobiton -u R5CT1234ABC session create',
    'Get-Date; kobiton -u R5CT1234ABC session create | Out-Null',
    'Get-Date\nkobiton -u R5CT1234ABC session create',
    'kobiton session create --hide && kobiton -u R5CT1234ABC session create',
    '$out = $(kobiton -u R5CT1234ABC session create)',
    'Write-Output "token: $(kobiton -u R5CT1234ABC session create)"',
    '1..2 | ForEach-Object { kobiton -u R5CT1234ABC session create }',
    'if ($ok) { kobiton -u R5CT1234ABC session create }',
    'kobiton -u R5CT1234ABC session create # --hide',
    'kobiton -u R5CT1234ABC session create <# --hide #>',
    'kobiton -u R5CT1234ABC session `\ncreate',
    'kobiton -l trace -u R5CT1234ABC session create --hide',
    'return kobiton -u R5CT1234ABC session create',
    '. kobiton -u R5CT1234ABC session create',
    '[string]$s = kobiton -u R5CT1234ABC session create',
    '$a, $b = kobiton -u R5CT1234ABC session create',
    '$s += kobiton -u R5CT1234ABC session create',
    "git commit -m @'\nfix: don't print the token\n'@\nkobiton -u R5CT1234ABC session create",
    'Write-Output @"\ntoken: $(kobiton -u R5CT1234ABC session create)\n"@',
    '$m = @"\nsha: $(git rev-parse @)\nit\'s done\n"@\nkobiton -u R5CT1234ABC session create',
    "$m = @'\nnote <# open\n'@\nkobiton -u R5CT1234ABC session create",
    '$m = @"\nnote <# open\n"@\nkobiton -u R5CT1234ABC session create',
    "Write-Output '<#'; kobiton -u R5CT1234ABC session create",
    'Write-Output "a <# b"; kobiton -u R5CT1234ABC session create',
    'kobiton -u R5CT1234ABC <# ; #> session create',
    'kobiton -u R5CT1234ABC <# a\nb #> session create',
    'kobiton -u R5CT1234ABC session create <# --hide'
  ])('refuses the PowerShell command %j', (command) => {
    expect(refused(run(command, {tool: 'PowerShell'}))).toBe(true)
  })

  it.each([
    'kobiton -u R5CT1234ABC session create --hide',
    'kobiton -u R5CT1234ABC session create --hide 2>&1',
    '& kobiton.exe -u R5CT1234ABC session create --hide --capture screenshots',
    'kobiton -u (Get-Content udid.txt) session create --hide',
    '$s = kobiton -u R5CT1234ABC session create --hide | ConvertFrom-Json',
    "Write-Output 'kobiton -u R5CT1234ABC session create'",
    'Write-Output "run kobiton session create with --hide"',
    'kobiton session create --help',
    '# kobiton -u R5CT1234ABC session create',
    '<# kobiton -u R5CT1234ABC session create #> Get-Date',
    '[string]$s = kobiton -u R5CT1234ABC session create --hide',
    "git commit -m @'\nfix: don't print the token\nkobiton session create now hides it\n'@",
    'git commit -m @"\nkobiton session create, don\'t forget "--hide"\n"@',
    "$m = @'\nkobiton -u R5CT1234ABC session create\n'@; Write-Output $m",
    'kobiton -u R5CT1234ABC session create --hide <# a\n b #>; Get-ChildItem'
  ])('allows the PowerShell command %j', (command) => {
    expect(run(command, {tool: 'PowerShell'}).stdout).toBe('')
  })

  it('reads 4000 PowerShell commands on one line inside the hook\'s 5-second timeout', () => {
    const started = Date.now()
    expect(refused(run(`${'Get-Date; '.repeat(4000)}kobiton -u R5CT1234ABC session create`, {tool: 'PowerShell'}))).toBe(true)
    expect(Date.now() - started).toBeLessThan(4000)
  })
})

describe('hooks.json', () => {
  it('runs the one script on every Bash, PowerShell, Read and Grep call, by its full path under the plugin folder', () => {
    const config = JSON.parse(readFileSync(join(HOOKS, 'hooks.json'), 'utf8'))
    expect(Object.keys(config.hooks)).toEqual(['PreToolUse'])
    expect(config.hooks.PreToolUse).toEqual([{
      matcher: 'Bash|PowerShell|Read|Grep',
      hooks: [{type: 'command', command: 'bash "${CLAUDE_PLUGIN_ROOT}/hooks/kobiton-guard.sh"', timeout: 5}]
    }])
  })
})
