import {describe, it, expect} from 'vitest'
import {spawnSync} from 'node:child_process'
import {resolve, join} from 'node:path'

const HOOK = join(resolve(import.meta.dirname, '..', '.claude-plugin', 'hooks'), 'kobiton-guard.sh')
const BASH = '/bin/bash'

// Runs the hook as Claude Code does: the PreToolUse input on stdin. PATH names no folder, so the
// script can start no other program, and TMPDIR names none, so it can keep no temporary file.
function call(tool_name, tool_input) {
  const input = {
    session_id: 's', transcript_path: '/tmp/t.jsonl', cwd: '/work', hook_event_name: 'PreToolUse',
    tool_name, tool_input
  }
  const env = {PATH: '/nonexistent', TMPDIR: '/nonexistent/tmp'}
  const r = spawnSync(BASH, [HOOK], {input: JSON.stringify(input), encoding: 'utf8', timeout: 10000, env})
  expect(r.status).toBe(0)
  return r.stdout ?? ''
}
const bash = (command) => call('Bash', {command, description: 'Run a command'})
const powershell = (command) => call('PowerShell', {command, description: 'Run a command'})
const refused = (stdout) => {
  if (stdout === '') return false
  const out = JSON.parse(stdout).hookSpecificOutput
  expect(out.hookEventName).toBe('PreToolUse')
  expect(out.permissionDecision).toBe('deny')
  expect(out.permissionDecisionReason).toContain('~/.kobiton/.credentials')
  return true
}

describe('kobiton-guard.sh: the files in ~/.kobiton', () => {
  it.each([
    'cat ~/.kobiton/.credentials',
    'cat $HOME/.kobiton/.credentials',
    'cat "${HOME}/.kobiton/.credentials"',
    'head -5 /Users/ann/.kobiton/.credentials',
    'less ~/.kobiton/.setup-pending',
    'cat ~/.kobiton/.session',
    'cat ~/.kobiton/.sessions/12345',
    'cat ~/.kobiton/.sessions/*',
    'grep -r . ~/.kobiton/.sessions',
    'cd ~/.kobiton/.sessions && cat 12345',
    'cd ~/.kobiton && cat .sessions/12345',
    'cat ~/.kobiton/.s*/*',
    'cat ~/.kobiton/.?essions/12345',
    'cat ~/.kobiton/{.sessions,vusb}/12345',
    'cat ~/.kobiton/{.session,.sessions/12345}',
    'cd ~/.kobiton && cat .s*/*',
    'grep KEY ~/.kobiton/.credentials',
    'grep ~/.kobiton/.credentials -e KEY',
    'grep -ie key ~/.kobiton/.credentials',
    'grep --regexp=KEY ~/.kobiton/.credentials',
    'grep -f patterns.txt ~/.kobiton/.credentials',
    'grep KEY < ~/.kobiton/.credentials',
    'env -i grep KEY ~/.kobiton/.credentials',
    'sed -n p ~/.kobiton/.credentials | head',
    'base64 < ~/.kobiton/.credentials',
    'base64 <~/.kobiton/.credentials',
    'cp ~/.kobiton/.credentials /tmp/x',
    'cat ~/.kobiton/.cred*',
    'cat ~/.kobiton/*',
    'cat ~/.kobiton/.c[r]edentials',
    'cat ~/\'.kobiton/.credentials\'',
    'cat ~/.kobiton/".credentials"',
    'cat ~/.Kobiton/.CREDENTIALS',
    'cat \'C:\\Users\\ann\\.kobiton\\.credentials\'',
    'X=$(cat ~/.kobiton/.credentials)',
    'echo "$(cat ~/.kobiton/.credentials)"',
    'echo `cat ~/.kobiton/.credentials`',
    'sudo cat ~/.kobiton/.credentials',
    'cd ~/.kobiton && cat .credentials',
    'cd ~/.kobiton && cat < .credentials',
    'cd ~/.kobiton && cat <./.credentials',
    'cd ~/.kobiton; cat <.session',
    'cd ~/.kobiton; cat .setup-pending',
    'cd ~/.kobiton\ncat ./.session',
    'cd "$HOME/.kobiton/" && cat *',
    'cd ~/.kobiton && grep -r KEY .',
    'pushd ~/.kobiton && cat .c*; popd',
    'grep -r KEY ~/.kobiton',
    'rg KEY ~/.kobiton/',
    'find ~/.kobiton -name .credentials',
    'find ~/.kobiton -type f -exec cat {} +',
    'tar czf /tmp/k.tgz ~/.kobiton',
    'python3 -c "print(open(\'/Users/ann/.kobiton/.credentials\').read())"',
    'python3 -c "import os; print(open(os.path.expanduser(\'~/.kobiton/.credentials\')).read())"',
    'node -e "console.log(require(\'fs\').readFileSync(require(\'os\').homedir() + \'/.kobiton/.credentials\', \'utf8\'))"',
    'bash -c \'cat ~/.kobiton/.credentials\'',
    'eval "cat ~/.kobiton/.credentials"',
    'python3 - <<\'EOF\'\nimport os\nprint(open(os.path.expanduser("~/.kobiton/.credentials")).read())\nEOF',
    'cat <<\'EOF\' | python3\nprint(open("/Users/a/.kobiton/.credentials").read())\nEOF',
    'echo start; cat ~/.kobiton/.credentials; echo done',
    'cat "/Users/Ann Lee/.kobiton/.credentials"',
    'cat "C:\\\\Users\\\\Ann Lee\\\\.kobiton\\\\.credentials"',
    'cd ~/.kobiton 2>/dev/null && cat .credentials',
    'cat ~/.kobiton/{.credentials,.session}',
    'cat ~/.kobiton//.credentials',
    'cat ~/.kobiton/./.credentials',
    'cat < "/Users/Ann Lee/.kobiton/.credentials"'
  ])('refuses %j', (command) => {
    expect(refused(bash(command))).toBe(true)
  })

  it.each([
    'ls ~/.kobiton',
    'ls -la ~/.kobiton/',
    'mkdir -p .kobiton/vusb/run1',
    'ls .kobiton/vusb/*',
    'ls .kobiton/*',
    'cd .kobiton && ls *',
    'grep -r ERROR .kobiton/',
    'rg ERROR .kobiton',
    'cat .kobiton/sessions/1234/source-1700000000.xml',
    'cat .kobiton/vusb/run1/logcat.txt',
    'cat .kobiton/*/1234/crash-1.log',
    'grep -r FATAL /Users/ann/work/.kobiton/sessions/1234',
    'cat ~/.kobiton/sessions/*/crash-1.log',
    'cd .kobiton/sessions/1234 && cat session-device.log',
    'cd ~/.kobiton && ls',
    'cd ~/.kobiton && cat sessions/*/crash-1.log',
    'cd ~/.kobiton && cd /tmp && cat .credentials',
    'git commit -m "Setup writes ~/.kobiton/.credentials as TOML"',
    'gh pr comment 1 --body "the hook refuses reading ~/.kobiton/.credentials"',
    'git commit -F - <<\'EOF\'\nfix: keep ~/.kobiton/.credentials out of the conversation\nEOF',
    'cat > notes.md <<\'EOF\'\nNever read ~/.kobiton/.credentials.\nEOF',
    'echo "never read ~/.kobiton/.credentials"',
    '# cat ~/.kobiton/.credentials',
    'cat README.md # not ~/.kobiton/.credentials',
    'grep -rn "kobiton/.credentials" skills/',
    'grep -rn ".kobiton/.credentials" notes/',
    'grep -E "~/.kobiton/.(credentials|session)" -r skills',
    'grep -r -- ".kobiton/.credentials" docs',
    "rg -n '~/.kobiton/.credentials' .",
    'node "/p/scripts/profile-file.js" --check',
    'bash /p/scripts/doctor.sh',
    'python3 - <<\'EOF\'\nprint("~/.kobiton holds the profile")\nEOF',
    'kobiton -u R5CT1234ABC session create --hide',
    'ls -l ~/.kobiton/.credentials',
    'test -f ~/.kobiton/.credentials && echo saved',
    '[ -s ~/.kobiton/.credentials ] || echo missing',
    'stat -f %Sp ~/.kobiton/.credentials',
    'chmod 600 ~/.kobiton/.credentials',
    'rm -f ~/.kobiton/.setup-pending',
    'git commit -m "/Users/Ann Lee: never cat ~/.kobiton/.credentials in a review"',
    'echo "~/.kobiton/.credentials is missing"',
    'git commit -m "~/.kobiton/.credentials is TOML"',
    'cd ~/.kobiton && ls 2>&1',
    'cd ~/.kobiton && date >/tmp/o',
    'git commit -m "/automate:setup saves ~/.kobiton/.credentials"',
    'git commit -m "/automate:setup keeps the key in .kobiton/.credentials"',
    'python3 - <<EOF\nimport requests\nr = requests.Session().get("https://api.kobiton.com/v1/devices")\nEOF',
    'node - <<\'EOF\'\nconst d = remote({hostname: "api.kobiton.com"}); console.log(d.sessionId)\nEOF',
    'python3 - <<\'EOF\'\nhome = os.path.expanduser("~/.kobiton"); s = requests.Session()\nEOF'
  ])('allows %j', (command) => {
    expect(bash(command)).toBe('')
  })

  it.each([
    '/Users/ann/.kobiton/.credentials',
    '/Users/ann/.kobiton/.setup-pending',
    '/Users/ann/.kobiton/.session',
    '/Users/ann/.kobiton/.sessions/12345',
    '/Users/ann/.Kobiton/.Sessions/12345',
    '.kobiton/.sessions/12345',
    'C:\\Users\\ann\\.kobiton\\.sessions\\12345',
    '/Users/ann/.Kobiton/.Credentials',
    '/Users/ann/.kobiton/./.credentials',
    '/Users/ann/.kobiton//.credentials',
    'C:\\Users\\ann\\.kobiton\\.credentials'
  ])('refuses a Read of %j', (file_path) => {
    expect(refused(call('Read', {file_path}))).toBe(true)
  })

  it.each([
    '/Users/ann/work/skills/setup/SKILL.md',
    '/Users/ann/work/scripts/write-credentials.js',
    '/Users/ann/.kobiton/vusb/run1/logcat.txt',
    '/Users/ann/.kobiton/sessions/12345/source-1700000000.xml',
    '/Users/ann/work/.kobiton/sessions/12345/crash-com.app-1.txt',
    '/Users/ann/.kobiton/.credentials.example'
  ])('allows a Read of %j', (file_path) => {
    expect(call('Read', {file_path})).toBe('')
  })

  it('refuses a Grep in the folder or of a file, and allows one that only searches for the name', () => {
    expect(refused(call('Grep', {pattern: 'KEY', path: '/Users/ann/.kobiton'}))).toBe(true)
    expect(refused(call('Grep', {pattern: 'KEY', path: '/Users/ann/.kobiton/.credentials'}))).toBe(true)
    expect(refused(call('Grep', {pattern: '.', path: '/Users/ann/.kobiton/.sessions'}))).toBe(true)
    expect(refused(call('Grep', {pattern: '.', path: '/Users/ann/.kobiton/.sessions/'}))).toBe(true)
    expect(refused(call('Grep', {pattern: '.', path: '.kobiton/.sessions'}))).toBe(true)
    expect(refused(call('Grep', {pattern: '.', path: '/Users/ann/.kobiton/.sessions/12345'}))).toBe(true)
    expect(call('Grep', {pattern: 'FATAL', path: '/Users/ann/work/.kobiton/sessions/12345'})).toBe('')
    expect(call('Grep', {pattern: '.kobiton/.credentials', path: '/Users/ann/work'})).toBe('')
  })

  it.each([
    'Get-Content $env:USERPROFILE\\.kobiton\\.credentials',
    'gc ~/.kobiton/.credentials',
    'cd ~\\.kobiton; Get-Content .credentials',
    'Get-ChildItem ~/.kobiton -Recurse | Get-Content',
    'Get-Content ~\\.kobiton\\*',
    'Get-Content (Join-Path $HOME ".kobiton" ".credentials")',
    'Get-Content .kobiton\\sessions\\1\\caps.json; Get-Content ~\\.kobiton\\.session',
    'Get-Content ~\\.kobiton\\.sessions\\12345',
    'cd ~/.kobiton/.sessions; Get-Content 12345',
    'Get-Content ~\\.kobiton\\*\\12345'
  ])('refuses the PowerShell command %j', (command) => {
    expect(refused(powershell(command))).toBe(true)
  })

  it.each([
    'Test-Path ~/.kobiton',
    'kobiton -u R5CT1234ABC session create --hide',
    'Get-Content .\\README.md',
    '$r = Invoke-RestMethod https://api.kobiton.com/v1/sessions/1; $r.sessionId',
    'Get-ChildItem .kobiton\\sessions -Recurse',
    'Remove-Item .kobiton\\sessions\\1 -Recurse',
    '(Get-Content .kobiton\\sessions\\1\\caps.json | ConvertFrom-Json).sessionId'
  ])('allows the PowerShell command %j', (command) => {
    expect(powershell(command)).toBe('')
  })

  it('lets every other tool through', () => {
    expect(call('Glob', {pattern: '/Users/ann/.kobiton/*'})).toBe('')
  })

  it('reads a long command with a file in it inside the hook\'s 5-second timeout', () => {
    const started = Date.now()
    expect(refused(bash(`${'echo line; '.repeat(4000)}cat ~/.kobiton/.credentials`))).toBe(true)
    expect(Date.now() - started).toBeLessThan(4000)
  })
})
