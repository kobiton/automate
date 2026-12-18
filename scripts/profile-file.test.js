import {describe, it, expect, beforeEach, afterEach} from 'vitest'
import {spawnSync} from 'node:child_process'
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {
  ProfileFileError,
  activeProfile,
  apiBaseUrl,
  findProfile,
  loadProfile,
  parseEarlierFormat,
  parseProfileFile,
  profileCount,
  profileFields,
  profileProblem,
  serializeProfileFile,
  setProfile
} from './profile-file.js'

const SCRIPT = resolve(import.meta.dirname, 'profile-file.js')
const TOML = [
  '# saved by /automate:setup',
  '[default]',
  'KOBITON_USER = "alice"',
  'KOBITON_API_KEY = "key-1"',
  'KOBITON_PORTAL = "https://api.kobiton.com"',
  ''
].join('\n')

function fieldsOf(text, name) {
  const table = findProfile(parseProfileFile(text), name)
  return table && profileFields(table)
}

function lineOf(fn) {
  try {
    fn()
  }
  catch (err) {
    if (err instanceof ProfileFileError) return err.line
    throw err
  }
  return null
}

describe('parseProfileFile', () => {
  it('reads a profile table with quoted strings', () => {
    expect(fieldsOf(TOML, 'default')).toEqual({
      KOBITON_USER: 'alice',
      KOBITON_API_KEY: 'key-1',
      KOBITON_PORTAL: 'https://api.kobiton.com'
    })
  })

  it('reads literal strings, escapes, comments after a value and spacing around keys', () => {
    const text = [
      '  [ default ]   # the main profile',
      "KOBITON_USER='al\\ice'",
      'KOBITON_API_KEY = "a\\"b\\\\c\\u00e9\\t" # not shown',
      '\tKOBITON_PORTAL\t=\t"https://api.kobiton.com/#frag"'
    ].join('\n')
    expect(fieldsOf(text, 'default')).toEqual({
      KOBITON_USER: 'al\\ice',
      KOBITON_API_KEY: 'a"b\\cé\t',
      KOBITON_PORTAL: 'https://api.kobiton.com/#frag'
    })
  })

  it('accepts a byte order mark and CRLF line ends, and writes both back', () => {
    const text = '﻿[default]\r\nKOBITON_USER = "alice"\r\n'
    const doc = parseProfileFile(text)
    expect(profileFields(findProfile(doc, 'default'))).toEqual({KOBITON_USER: 'alice'})
    expect(serializeProfileFile(doc)).toBe(text)
  })

  it('leaves a value that is not a string out of the fields', () => {
    const text = '[default]\nKOBITON_USER = 12345\nretries = 3\nflags = ["a", "b"] # list\nwhen = 2026-12-15T10:00:00Z\nKOBITON_API_KEY = "k"\n'
    expect(fieldsOf(text, 'default')).toEqual({KOBITON_API_KEY: 'k'})
  })

  it('finds a dotted name written as one quoted table or as nested tables, the quoted one first', () => {
    const quoted = '["team.prod"]\nKOBITON_USER = "quoted"\n'
    const nested = '[team.prod]\nKOBITON_USER = "nested"\n'
    expect(fieldsOf(quoted, 'team.prod')).toEqual({KOBITON_USER: 'quoted'})
    expect(fieldsOf(nested, 'team.prod')).toEqual({KOBITON_USER: 'nested'})
    expect(fieldsOf(nested + quoted, 'team.prod')).toEqual({KOBITON_USER: 'quoted'})
    expect(fieldsOf('[team]\nprod.KOBITON_USER = "dotted key"\n', 'team.prod')).toEqual({KOBITON_USER: 'dotted key'})
  })

  it('returns no profile for a name the file lacks, and names are case-sensitive', () => {
    expect(fieldsOf(TOML, 'test')).toBeNull()
    expect(fieldsOf(TOML, 'Default')).toBeNull()
    expect(fieldsOf(TOML, 'default.KOBITON_USER')).toBeNull()
  })

  it.each([
    ['an unquoted value', '[default]\nKOBITON_USER = alice\n', 2],
    ['an unquoted URL', '[default]\nKOBITON_USER = "a"\nKOBITON_PORTAL=https://api.kobiton.com\n', 3],
    ['an unquoted value', 'KOBITON_USER=alice\n', 1],
    ['a ; comment', '; saved\n[default]\n', 1],
    ['a string that is not closed', '[default]\nKOBITON_USER = "alice\n', 2],
    ['text after a string', '[default]\nKOBITON_USER = "alice" bob\n', 2],
    ['an unknown escape', '[default]\nKOBITON_USER = "a\\qb"\n', 2],
    ['a string over several lines', '[default]\nnote = """\nhello"""\n', 2],
    ['an array of tables', '[[default]]\n', 1],
    ['a header that is not closed', '[default\n', 1],
    ['a line with no =', '[default]\nKOBITON_USER\n', 2],
    ['a table defined twice', '[default]\nKOBITON_USER = "a"\n[default]\n', 3],
    ['a key set twice', '[default]\nKOBITON_USER = "a"\nKOBITON_USER = "b"\n', 3],
    ['a table named like a key', 'default = "x"\n[default]\n', 2]
  ])('reports %s with its line number', (_, text, line) => {
    expect(lineOf(() => parseProfileFile(text))).toBe(line)
  })

  it('allows a parent table after its child, and an empty file', () => {
    expect(fieldsOf('[team.prod]\nKOBITON_USER = "a"\n[team]\nowner = "b"\n', 'team')).toEqual({owner: 'b'})
    expect(serializeProfileFile(parseProfileFile(''))).toBe('')
  })
})

describe('setProfile', () => {
  const NEW = {KOBITON_USER: 'bob', KOBITON_API_KEY: 'key-2', KOBITON_PORTAL: 'https://api-test.kobiton.com'}

  it('writes a first profile into an empty file', () => {
    const doc = setProfile(parseProfileFile(''), 'default', NEW)
    expect(serializeProfileFile(doc)).toBe(
      '[default]\nKOBITON_USER = "bob"\nKOBITON_API_KEY = "key-2"\nKOBITON_PORTAL = "https://api-test.kobiton.com"\n'
    )
  })

  it('adds a profile at the end and leaves every other line as written', () => {
    const text = serializeProfileFile(setProfile(parseProfileFile(TOML), 'test', NEW))
    expect(text.startsWith(TOML)).toBe(true)
    expect(text.slice(TOML.length)).toBe(
      '\n[test]\nKOBITON_USER = "bob"\nKOBITON_API_KEY = "key-2"\nKOBITON_PORTAL = "https://api-test.kobiton.com"\n'
    )
  })

  it('replaces the keys of an existing profile in place and keeps its other lines', () => {
    const before = '[default]\n# mine\nKOBITON_USER = "alice"\nteam = "qa"\n\n[test]\nKOBITON_USER = "carol"\n'
    const text = serializeProfileFile(setProfile(parseProfileFile(before), 'default', NEW))
    expect(text).toBe([
      '[default]',
      '# mine',
      'KOBITON_USER = "bob"',
      'team = "qa"',
      'KOBITON_API_KEY = "key-2"',
      'KOBITON_PORTAL = "https://api-test.kobiton.com"',
      '',
      '[test]',
      'KOBITON_USER = "carol"',
      ''
    ].join('\n'))
  })

  it('writes a name with a dot as one quoted table, and finds it again', () => {
    const doc = setProfile(parseProfileFile(TOML), 'team.prod', NEW)
    expect(serializeProfileFile(doc)).toContain('\n["team.prod"]\n')
    expect(profileFields(findProfile(doc, 'team.prod'))).toEqual(NEW)
    const again = setProfile(doc, 'team.prod', {KOBITON_USER: 'dave'})
    expect(profileCount(again)).toBe(2)
    expect(profileFields(findProfile(again, 'team.prod')).KOBITON_USER).toBe('dave')
  })

  it('updates a profile written as nested tables without adding a second one', () => {
    const doc = setProfile(parseProfileFile('[team.prod]\nKOBITON_USER = "a"\n'), 'team.prod', NEW)
    expect(serializeProfileFile(doc).startsWith('[team.prod]\nKOBITON_USER = "bob"\n')).toBe(true)
    expect(profileCount(doc)).toBe(1)
  })

  it('gives a profile that is only the parent of other tables its own table', () => {
    const doc = setProfile(parseProfileFile('[team.prod]\nKOBITON_USER = "a"\n'), 'team', {KOBITON_USER: 'lead'})
    expect(serializeProfileFile(doc)).toBe('[team.prod]\nKOBITON_USER = "a"\n\n[team]\nKOBITON_USER = "lead"\n')
    expect(profileFields(findProfile(doc, 'team.prod'))).toEqual({KOBITON_USER: 'a'})
  })

  it('refuses a profile that only dotted keys define', () => {
    const doc = parseProfileFile('team.KOBITON_USER = "a"\n')
    expect(lineOf(() => setProfile(doc, 'team', {KOBITON_USER: 'b'}))).toBe(1)
  })

  it('escapes quotes, backslashes and control characters, and reads them back', () => {
    const odd = {KOBITON_USER: 'a"b\\c\n\td\u0001', KOBITON_API_KEY: '$(id) `x` #y', KOBITON_PORTAL: "it's"}
    const doc = setProfile(parseProfileFile(''), 'default', odd)
    expect(serializeProfileFile(doc)).toContain('KOBITON_USER = "a\\"b\\\\c\\n\\td\\u0001"')
    expect(profileFields(findProfile(parseProfileFile(serializeProfileFile(doc)), 'default'))).toEqual(odd)
  })

  it.each(['é日本語😀', 'a=b#c', 'x\r\f\b\x7f', 'say "hi" \\', ' padded ', '[x]', '{x}'])(
    'writes the value %j so that it reads back the same', (value) => {
      const doc = setProfile(parseProfileFile(''), 'default', {KOBITON_USER: value})
      expect(fieldsOf(serializeProfileFile(doc), 'default')).toEqual({KOBITON_USER: value})
    })

  it.each(['a b', 'a"b', 'a]b', 'a#b', 'é'])('writes the profile name %j so that it is found again', (name) => {
    expect(fieldsOf(serializeProfileFile(setProfile(parseProfileFile(''), name, NEW)), name)).toEqual(NEW)
  })

  it('keeps a byte order mark and CRLF line ends when it adds a key', () => {
    const doc = setProfile(parseProfileFile('\ufeff[default]\r\nKOBITON_USER = "a"\r\n'), 'default', {KOBITON_API_KEY: 'k'})
    expect(serializeProfileFile(doc)).toBe('\ufeff[default]\r\nKOBITON_USER = "a"\r\nKOBITON_API_KEY = "k"\r\n')
  })

  it('adds keys to an empty profile before the next one', () => {
    const doc = setProfile(parseProfileFile('[default]\n[test]\nKOBITON_USER = "c"\n'), 'default', {KOBITON_USER: 'x'})
    expect(serializeProfileFile(doc)).toBe('[default]\nKOBITON_USER = "x"\n[test]\nKOBITON_USER = "c"\n')
  })
})

describe('parseEarlierFormat', () => {
  const EARLIER = [
    '; saved by an earlier version',
    '[default]',
    'KOBITON_USER=alice',
    'KOBITON_API_KEY=key-a',
    'KOBITON_PORTAL=https://api.kobiton.com',
    '',
    '[test]',
    '# sandbox',
    'KOBITON_USER = bob smith',
    'KOBITON_API_KEY = k=e=y',
    'KOBITON_PORTAL = https://api-test.kobiton.com',
    ''
  ].join('\n')

  it('turns every profile into a TOML table with the same values', () => {
    expect(lineOf(() => parseProfileFile(EARLIER))).toBe(1)
    const doc = parseEarlierFormat(EARLIER)
    expect(profileCount(doc)).toBe(2)
    expect(profileFields(findProfile(doc, 'default'))).toEqual({
      KOBITON_USER: 'alice',
      KOBITON_API_KEY: 'key-a',
      KOBITON_PORTAL: 'https://api.kobiton.com'
    })
    expect(profileFields(findProfile(doc, 'test'))).toEqual({
      KOBITON_USER: 'bob smith',
      KOBITON_API_KEY: 'k=e=y',
      KOBITON_PORTAL: 'https://api-test.kobiton.com'
    })
  })

  it('writes text that parses as TOML, with comments kept', () => {
    const text = serializeProfileFile(parseEarlierFormat(EARLIER))
    expect(text).toBe([
      '# saved by an earlier version',
      '[default]',
      'KOBITON_USER = "alice"',
      'KOBITON_API_KEY = "key-a"',
      'KOBITON_PORTAL = "https://api.kobiton.com"',
      '',
      '[test]',
      '# sandbox',
      'KOBITON_USER = "bob smith"',
      'KOBITON_API_KEY = "k=e=y"',
      'KOBITON_PORTAL = "https://api-test.kobiton.com"',
      ''
    ].join('\n'))
  })

  it('keeps a name with a dot as one profile', () => {
    const doc = parseEarlierFormat('[team.prod]\nKOBITON_USER=alice\n')
    expect(serializeProfileFile(doc)).toBe('["team.prod"]\nKOBITON_USER = "alice"\n')
    expect(profileFields(findProfile(doc, 'team.prod'))).toEqual({KOBITON_USER: 'alice'})
  })

  it('keeps the content of values that are already TOML strings, in a file that mixes both forms', () => {
    const mixed = [
      '[default]',
      'KOBITON_USER = "alice" # owner',
      "KOBITON_API_KEY = 'k-1'",
      '',
      '["team.prod"]',
      'KOBITON_USER = "carol"',
      '',
      '[test]',
      'KOBITON_USER=bob',
      'KOBITON_API_KEY=12345',
      ''
    ].join('\n')
    const doc = parseEarlierFormat(mixed)
    expect(profileFields(findProfile(doc, 'default'))).toEqual({KOBITON_USER: 'alice', KOBITON_API_KEY: 'k-1'})
    expect(profileFields(findProfile(doc, 'team.prod'))).toEqual({KOBITON_USER: 'carol'})
    expect(profileFields(findProfile(doc, 'test'))).toEqual({KOBITON_USER: 'bob', KOBITON_API_KEY: '12345'})
    expect(serializeProfileFile(doc)).toContain('KOBITON_USER = "alice" # owner\n')
  })

  it('merges a profile that appears twice; the later value of a key wins', () => {
    const doc = parseEarlierFormat('[default]\nKOBITON_USER=old\nKOBITON_API_KEY=k\n[test]\nKOBITON_USER=t\n[default]\nKOBITON_USER=new\n')
    expect(profileCount(doc)).toBe(2)
    expect(profileFields(findProfile(doc, 'default'))).toEqual({KOBITON_USER: 'new', KOBITON_API_KEY: 'k'})
  })

  it('keeps keys written before the first profile, and an empty value', () => {
    const doc = parseEarlierFormat('KOBITON_USER=top\n[default]\nKOBITON_PORTAL=\n')
    expect(serializeProfileFile(doc)).toBe('KOBITON_USER = "top"\n[default]\nKOBITON_PORTAL = ""\n')
  })

  it('reports a line that is neither a header, a KEY=value line nor a comment', () => {
    expect(lineOf(() => parseEarlierFormat('[default]\nKOBITON_USER=alice\nnot a pair\n'))).toBe(3)
    expect(lineOf(() => parseEarlierFormat('[default]\n=value\n'))).toBe(2)
  })

  it('keeps a plain value as written, with the quotes, backslashes and # inside it', () => {
    const doc = parseEarlierFormat('[default]\nKOBITON_API_KEY=ab"c\\d#e\n')
    expect(profileFields(findProfile(doc, 'default'))).toEqual({KOBITON_API_KEY: 'ab"c\\d#e'})
  })

  it.each([
    ['a multi-line string written on one line', 'KOBITON_API_KEY = """k"""'],
    ['a multi-line string that opens', 'KOBITON_API_KEY = """'],
    ['an array', 'TAGS = ["a", "b"]'],
    ['an inline table', 'EXTRA = {a = 1}'],
    ['a string that does not close', 'KOBITON_USER = "alice']
  ])('reports %s: a TOML value the earlier format never held', (_name, line) => {
    expect(lineOf(() => parseEarlierFormat(`[default]\nKOBITON_USER=alice\n${line}\n`))).toBe(3)
  })
})

describe('loadProfile and profileProblem', () => {
  let dir, file
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'profile-'))
    file = join(dir, '.credentials')
  })
  afterEach(() => {
    rmSync(dir, {recursive: true, force: true})
  })

  it('loads the named profile and reads a portal host as its API host', () => {
    writeFileSync(file, '[default]\nKOBITON_USER = "alice"\nKOBITON_API_KEY = "k"\nKOBITON_PORTAL = "https://portal.kobiton.com/"\n')
    const result = loadProfile({file, profile: 'default'})
    expect(result.status).toBe('ok')
    expect(result.fields.KOBITON_PORTAL).toBe('https://api.kobiton.com')
    expect(profileProblem(result)).toBeNull()
  })

  it('names the missing file, the line it cannot read, the missing profile and the missing fields', () => {
    expect(profileProblem(loadProfile({file, profile: 'default'}))).toBe(`${file} not found. Run /automate:setup.`)
    writeFileSync(file, '[default]\nKOBITON_USER=alice\n')
    const unreadable = loadProfile({file, profile: 'default'})
    expect(unreadable).toMatchObject({status: 'unreadable', line: 2})
    expect(profileProblem(unreadable)).toContain('line 2 is not a KEY = "value" line. Run /automate:setup')
    writeFileSync(file, '[default]\nKOBITON_USER = "alice"\n')
    expect(profileProblem(loadProfile({file, profile: 'test'}))).toContain('Profile [test] not found')
    expect(profileProblem(loadProfile({file, profile: 'default'}))).toContain('has no KOBITON_API_KEY, KOBITON_PORTAL.')
    expect(profileProblem(loadProfile({file, profile: 'default'}), ['KOBITON_USER'])).toBeNull()
  })

  it('reports a path it cannot read, with the reason', () => {
    const result = loadProfile({file: dir, profile: 'default'})
    expect(result).toMatchObject({status: 'cannot-read', reason: 'EISDIR'})
    expect(profileProblem(result)).toBe(`Cannot read ${dir} (EISDIR).`)
  })

  it('takes the profile from KOBITON_PROFILE, and default when it is unset or blank', () => {
    expect(activeProfile({KOBITON_PROFILE: ' test '})).toBe('test')
    expect(activeProfile({KOBITON_PROFILE: '  '})).toBe('default')
    expect(activeProfile({})).toBe('default')
  })

  it('takes a KOBITON_PORTAL set in the environment as the portal, as given, as the CLI does', () => {
    writeFileSync(file, '[default]\nKOBITON_USER = "alice"\nKOBITON_API_KEY = "k"\nKOBITON_PORTAL = "https://portal.kobiton.com"\n')
    const standalone = loadProfile({file, profile: 'default', env: {KOBITON_PORTAL: ' https://portal.example.com:3000/ '}})
    expect(standalone.fields.KOBITON_PORTAL).toBe('https://portal.example.com:3000')
    expect(loadProfile({file, profile: 'default', env: {KOBITON_PORTAL: '  '}}).fields.KOBITON_PORTAL).toBe('https://api.kobiton.com')
    writeFileSync(file, '[default]\nKOBITON_USER = "alice"\nKOBITON_API_KEY = "k"\n')
    const noSaved = loadProfile({file, profile: 'default', env: {KOBITON_PORTAL: 'https://api-test.kobiton.com'}})
    expect(noSaved.fields.KOBITON_PORTAL).toBe('https://api-test.kobiton.com')
    expect(profileProblem(noSaved)).toBeNull()
  })

  it('reads a portal.<host> as the API host, and no other host', () => {
    expect(apiBaseUrl('https://portal.kobiton.com')).toBe('https://api.kobiton.com')
    expect(apiBaseUrl('http://portal.lab.example/')).toBe('http://api.lab.example')
    expect(apiBaseUrl('https://api-test.kobiton.com//')).toBe('https://api-test.kobiton.com')
    expect(apiBaseUrl('https://portal-test.kobiton.com')).toBe('https://portal-test.kobiton.com')
  })
})

describe('profile-file.js --check', () => {
  let dir, file
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'profile-check-'))
    file = join(dir, '.credentials')
  })
  afterEach(() => {
    rmSync(dir, {recursive: true, force: true})
  })

  function check(args = [], env = {}) {
    const r = spawnSync(process.execPath, [SCRIPT, '--check', ...args], {
      encoding: 'utf8',
      env: {PATH: process.env.PATH, KOBITON_CREDENTIALS_FILE: file, ...env}
    })
    return {code: r.status, out: r.stdout.trim()}
  }

  it('prints one line per state and never a value', () => {
    expect(check()).toEqual({code: 0, out: 'NO_FILE'})
    writeFileSync(file, '[default]\nKOBITON_USER=alice\n')
    expect(check()).toEqual({code: 0, out: 'UNREADABLE 2'})
    writeFileSync(file, '[test]\nKOBITON_USER = "alice"\nKOBITON_API_KEY = ""\n')
    expect(check()).toEqual({code: 0, out: 'NO_PROFILE'})
    expect(check(['--profile', 'test'])).toEqual({code: 0, out: 'MISSING KOBITON_API_KEY KOBITON_PORTAL'})
    expect(check([], {KOBITON_PROFILE: 'test'})).toEqual({code: 0, out: 'MISSING KOBITON_API_KEY KOBITON_PORTAL'})
    writeFileSync(file, TOML)
    expect(check()).toEqual({code: 0, out: 'OK'})
  })

  it('prints the reason for a path it cannot read', () => {
    expect(check([], {KOBITON_CREDENTIALS_FILE: dir})).toEqual({code: 0, out: 'CANNOT_READ EISDIR'})
  })

  it('counts a blank value as missing, as the CLIs do', () => {
    writeFileSync(file, '[default]\nKOBITON_USER = "  "\nKOBITON_API_KEY = "k"\nKOBITON_PORTAL = "https://api.kobiton.com"\n')
    expect(check()).toEqual({code: 0, out: 'MISSING KOBITON_USER'})
    expect(profileProblem(loadProfile({file, profile: 'default'}))).toContain('has no KOBITON_USER')
  })

  it('reads KOBITON_PROFILE less the blanks around it', () => {
    writeFileSync(file, TOML)
    expect(check([], {KOBITON_PROFILE: ' default '})).toEqual({code: 0, out: 'OK'})
    expect(check([], {KOBITON_PROFILE: '  '})).toEqual({code: 0, out: 'OK'})
  })

  it('exits 1 on an unknown option', () => {
    const r = spawnSync(process.execPath, [SCRIPT, '--show'], {encoding: 'utf8'})
    expect(r.status).toBe(1)
    expect(r.stdout).toMatch(/^ERROR /)
  })

  it('exits 1 without --check', () => {
    const r = spawnSync(process.execPath, [SCRIPT, '--profile', 'test'], {encoding: 'utf8'})
    expect(r.status).toBe(1)
    expect(r.stdout).toMatch(/^ERROR use --check/)
  })
})
