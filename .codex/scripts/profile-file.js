// Reads and writes the profile file ~/.kobiton/.credentials, which the kobiton CLI and the virtualUSB client read as
// TOML:
//
//   [default]
//   KOBITON_USER = "<username>"
//   KOBITON_API_KEY = "<API key>"
//   KOBITON_PORTAL = "<API base URL>"
//
// It reads the TOML such a file holds: tables, comments, and values written on one line. A string over several lines,
// an array over several lines and an array of tables are reported with their line number. A profile is found the way
// the CLIs find it: the table named by KOBITON_PROFILE (or `default`), written as ["team.prod"] or as [team.prod].
//
//   node profile-file.js --check [--profile <name>]
//
// prints one line and never a value: NO_FILE | CANNOT_READ <reason> | UNREADABLE <line> | NO_PROFILE | MISSING <keys> | OK
//
// Node built-ins only.

import {existsSync, readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {parseArgs} from 'node:util'

export const PROFILE_KEYS = ['KOBITON_USER', 'KOBITON_API_KEY', 'KOBITON_PORTAL']

const BOM = '﻿'
const BARE_KEY = /^[A-Za-z0-9_-]+$/
const ESCAPES = {b: '\b', t: '\t', n: '\n', f: '\f', r: '\r', '"': '"', '\\': '\\'}
const INTEGER = String.raw`[+-]?(?:0|[1-9](?:_?\d)*)`
// A TOML value that is not a string: boolean, number, date or time
const SCALAR = new RegExp('^(?:' + [
  'true',
  'false',
  String.raw`[+-]?(?:inf|nan)`,
  String.raw`0x[0-9A-Fa-f](?:_?[0-9A-Fa-f])*`,
  String.raw`0o[0-7](?:_?[0-7])*`,
  String.raw`0b[01](?:_?[01])*`,
  String.raw`${INTEGER}(?:\.\d(?:_?\d)*)?(?:[eE][+-]?\d(?:_?\d)*)?`,
  String.raw`\d{4}-\d{2}-\d{2}(?:[Tt ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})?)?`,
  String.raw`\d{2}:\d{2}:\d{2}(?:\.\d+)?`
].join('|') + ')$')

export class ProfileFileError extends Error {
  constructor(line, message) {
    super(`line ${line}: ${message}`)
    this.name = 'ProfileFileError'
    this.line = line
  }
}

export function defaultProfileFile(env = process.env) {
  return env.KOBITON_CREDENTIALS_FILE || join(homedir(), '.kobiton', '.credentials')
}

export function activeProfile(env = process.env) {
  return (env.KOBITON_PROFILE || '').trim() || 'default'
}

// The API base URL of a saved portal value: no trailing slash, and a portal.<host> read as api.<host>
export function apiBaseUrl(portal) {
  return portal.replace(/\/+$/, '').replace(/^(https?:\/\/)portal\./, '$1api.')
}

// The keys a profile lacks. A blank value counts as missing, as it does for the CLIs.
function missingKeys(fields, keys) {
  return keys.filter((key) => !(fields[key] ?? '').trim())
}

function splitLines(text) {
  const bom = text.startsWith(BOM)
  const body = bom ? text.slice(1) : text
  const lines = body.split('\n').map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line))
  if (lines.at(-1) === '') lines.pop()
  return {lines, bom, eol: body.includes('\r\n') ? '\r\n' : '\n'}
}

function skipSpace(text, i) {
  while (text[i] === ' ' || text[i] === '\t') i++
  return i
}

function isControl(char) {
  const code = char.charCodeAt(0)
  return (code < 0x20 && char !== '\t') || code === 0x7F
}

// Reads the "basic" string that opens at text[i]. `end` is the index after its closing quote.
function readBasicString(text, i, lineNo) {
  let value = ''
  i++
  while (i < text.length) {
    const char = text[i]
    if (char === '"') return {value, end: i + 1}
    if (char === '\\') {
      const escape = text[i + 1]
      if (Object.hasOwn(ESCAPES, escape ?? '')) {
        value += ESCAPES[escape]
        i += 2
        continue
      }
      const digits = escape === 'u' ? 4 : escape === 'U' ? 8 : 0
      const hex = text.slice(i + 2, i + 2 + digits)
      const code = digits && hex.length === digits && /^[0-9A-Fa-f]+$/.test(hex) ? parseInt(hex, 16) : -1
      if (code < 0 || code > 0x10FFFF || (code >= 0xD800 && code <= 0xDFFF)) {
        throw new ProfileFileError(lineNo, 'a string has an escape TOML does not define')
      }
      value += String.fromCodePoint(code)
      i += 2 + digits
      continue
    }
    if (isControl(char)) throw new ProfileFileError(lineNo, 'a string holds a control character')
    value += char
    i++
  }
  throw new ProfileFileError(lineNo, 'a string is not closed')
}

// Reads the 'literal' string that opens at text[i]
function readLiteralString(text, i, lineNo) {
  const close = text.indexOf("'", i + 1)
  if (close === -1) throw new ProfileFileError(lineNo, 'a string is not closed')
  const value = text.slice(i + 1, close)
  if ([...value].some(isControl)) throw new ProfileFileError(lineNo, 'a string holds a control character')
  return {value, end: close + 1}
}

function readString(text, i, lineNo) {
  if (text.startsWith(text[i].repeat(3), i)) {
    throw new ProfileFileError(lineNo, 'a string over several lines is not read')
  }
  return text[i] === '"' ? readBasicString(text, i, lineNo) : readLiteralString(text, i, lineNo)
}

// Reads a key that starts at text[i]: bare, "quoted" or 'quoted' parts with dots between them
function readKey(text, i, lineNo) {
  const path = []
  for (;;) {
    i = skipSpace(text, i)
    if (text[i] === '"' || text[i] === "'") {
      const part = readString(text, i, lineNo)
      path.push(part.value)
      i = part.end
    }
    else {
      const bare = /^[A-Za-z0-9_-]+/.exec(text.slice(i))
      if (!bare) throw new ProfileFileError(lineNo, 'expected a key')
      path.push(bare[0])
      i += bare[0].length
    }
    i = skipSpace(text, i)
    if (text[i] !== '.') return {path, end: i}
    i++
  }
}

// The text before a # comment, leaving a # inside a quoted string alone
function beforeComment(text) {
  let quote = ''
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quote) {
      if (char === '\\' && quote === '"') i++
      else if (char === quote) quote = ''
    }
    else if (char === '"' || char === "'") quote = char
    else if (char === '#') return text.slice(0, i)
  }
  return text
}

function expectLineEnd(text, i, lineNo) {
  i = skipSpace(text, i)
  if (i < text.length && text[i] !== '#') throw new ProfileFileError(lineNo, 'text after the value')
}

// Reads the value that starts at text[i]. `string` is null for a value that is not a string.
function readValue(text, i, lineNo) {
  if (text[i] === '"' || text[i] === "'") {
    const {value, end} = readString(text, i, lineNo)
    expectLineEnd(text, end, lineNo)
    return value
  }
  const other = beforeComment(text.slice(i)).trim()
  const bracketed = (other.startsWith('[') && other.endsWith(']')) || (other.startsWith('{') && other.endsWith('}'))
  if (!bracketed && !SCALAR.test(other)) throw new ProfileFileError(lineNo, 'the value is not a quoted string')
  return null
}

function newTable(how) {
  return {entries: new Map(), how}
}

// `how` records what created a table: a [header], a dotted key, or a longer header that names it as a parent
function defineTable(root, path, lineNo) {
  let table = root
  path.forEach((part, depth) => {
    const last = depth === path.length - 1
    const entry = table.entries.get(part)
    if (entry && !entry.table) throw new ProfileFileError(lineNo, `${part} is already a key`)
    if (entry && last && entry.table.how !== 'parent') throw new ProfileFileError(lineNo, 'the table is defined twice')
    if (entry && last) entry.table.how = 'header'
    if (!entry) table.entries.set(part, {table: newTable(last ? 'header' : 'parent')})
    table = table.entries.get(part).table
  })
  return table
}

function defineValue(table, path, value, lineNo) {
  for (const part of path.slice(0, -1)) {
    const entry = table.entries.get(part)
    if (entry && !entry.table) throw new ProfileFileError(lineNo, `${part} is already a key`)
    if (!entry) table.entries.set(part, {table: newTable('dotted')})
    table = table.entries.get(part).table
  }
  const key = path.at(-1)
  if (table.entries.has(key)) throw new ProfileFileError(lineNo, `${key} is set twice`)
  table.entries.set(key, {value})
  return table
}

// Parses TOML text into a document that keeps every line as written. Throws ProfileFileError, with the line number,
// on a line it does not read.
export function parseProfileFile(text) {
  const {lines, bom, eol} = splitLines(text)
  const doc = {lines: [], bom, eol, root: newTable('header')}
  let current = doc.root
  lines.forEach((raw, index) => {
    const lineNo = index + 1
    const start = skipSpace(raw, 0)
    if (start === raw.length || raw[start] === '#') {
      doc.lines.push({raw, kind: 'other'})
    }
    else if (raw[start] === '[') {
      if (raw[start + 1] === '[') throw new ProfileFileError(lineNo, 'an array of tables is not read')
      const key = readKey(raw, start + 1, lineNo)
      if (raw[key.end] !== ']') throw new ProfileFileError(lineNo, 'the table header is not closed')
      expectLineEnd(raw, key.end + 1, lineNo)
      current = defineTable(doc.root, key.path, lineNo)
      doc.lines.push({raw, kind: 'table', table: current})
    }
    else {
      const key = readKey(raw, start, lineNo)
      if (raw[key.end] !== '=') throw new ProfileFileError(lineNo, 'expected KEY = "value"')
      const value = readValue(raw, skipSpace(raw, key.end + 1), lineNo)
      const table = defineValue(current, key.path, value, lineNo)
      doc.lines.push({raw, kind: 'pair', table, key: key.path.at(-1)})
    }
  })
  return doc
}

export function serializeProfileFile(doc) {
  if (doc.lines.length === 0) return ''
  return (doc.bom ? BOM : '') + doc.lines.map((line) => line.raw).join(doc.eol) + doc.eol
}

// The table of a profile, or null: the table with that exact name first, then the name read as a dotted path
export function findProfile(doc, name) {
  const exact = doc.root.entries.get(name)
  if (exact?.table) return exact.table
  let table = doc.root
  for (const part of name.split('.')) {
    table = table.entries.get(part)?.table
    if (!table) return null
  }
  return table
}

// The string values of a table. A value that is not a string is left out, as the CLIs leave it out.
export function profileFields(table) {
  const fields = {}
  for (const [key, entry] of table.entries) {
    if (typeof entry.value === 'string') fields[key] = entry.value
  }
  return fields
}

export function profileCount(doc) {
  return doc.lines.filter((line) => line.kind === 'table').length
}

function encodeString(value) {
  const escaped = [...value].map((char) => {
    if (char === '\\' || char === '"') return '\\' + char
    const short = Object.keys(ESCAPES).find((name) => ESCAPES[name] === char)
    if (short) return '\\' + short
    return isControl(char) ? '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0') : char
  })
  return `"${escaped.join('')}"`
}

function encodeKey(key) {
  return BARE_KEY.test(key) ? key : encodeString(key)
}

// Sets `fields` in the profile's table and returns the new document. The table is added at the end when the file has
// none; a name with a dot is written as ["team.prod"], one table. Every other line stays as written.
export function setProfile(doc, name, fields) {
  const raws = doc.lines.map((line) => line.raw)
  const table = findProfile(doc, name)
  let header = table ? doc.lines.findIndex((line) => line.kind === 'table' && line.table === table) : -1
  // A table that only dotted keys define cannot get a header; one that only names a parent of other tables can
  if (table && header === -1 && table.how !== 'parent') {
    throw new ProfileFileError(1, `profile ${name} is not written as a [table]`)
  }
  if (header === -1) {
    if (raws.length && raws.at(-1).trim() !== '') raws.push('')
    raws.push(`[${encodeKey(name)}]`)
    header = raws.length - 1
  }
  let last = header
  for (let i = header + 1; i < doc.lines.length && doc.lines[i].kind !== 'table'; i++) {
    if (doc.lines[i].kind === 'pair') last = i
  }
  const added = []
  for (const [key, value] of Object.entries(fields)) {
    const raw = `${encodeKey(key)} = ${encodeString(value)}`
    const at = doc.lines.findIndex((line) => line.kind === 'pair' && line.table === table && line.key === key)
    if (table && at !== -1) raws[at] = raw
    else added.push(raw)
  }
  raws.splice(last + 1, 0, ...added)
  return parseProfileFile((doc.bom ? BOM : '') + raws.join(doc.eol) + doc.eol)
}

// A value of the earlier format as a string. Text that is one TOML string, with or without a comment after it, is
// decoded (`comment` holds that comment); plain text is the value as written. Null for other text that opens with a
// quote or a bracket: a TOML value (a multi-line string, an array, an inline table) that the earlier format never held.
function earlierValue(text) {
  if (text[0] === '"' || text[0] === "'") {
    try {
      const {value, end} = readString(text, 0, 0)
      const rest = text.slice(end).trim()
      if (rest === '' || rest.startsWith('#')) return {value, comment: rest}
    }
    catch {}
    return null
  }
  if (text[0] === '[' || text[0] === '{') return null
  return {value: text, comment: ''}
}

// A header or key of the earlier format as a name: one quoted TOML key is decoded, anything else is the name as written
function earlierName(text) {
  try {
    const key = readKey(text, 0, 0)
    if (key.path.length === 1 && key.end === text.length && /^["']/.test(text)) return key.path[0]
  }
  catch {}
  return text
}

// Reads a file in the plugin's earlier format: [profile] headers, KEY=value lines with the value unquoted, and # or ;
// comments. Returns the same content as a TOML document: every value a quoted string, a name with a dot as one quoted
// table, a profile that appears twice merged (the later value of a key wins). A value that is already a TOML string
// keeps its content. Throws ProfileFileError on a line that is none of these, and on a value that is other TOML.
export function parseEarlierFormat(text) {
  const {lines, bom, eol} = splitLines(text)
  const root = {lines: [], at: new Map()}
  const sections = new Map()
  let current = root
  lines.forEach((raw, index) => {
    const line = raw.trim()
    if (line === '' || line.startsWith('#')) {
      current.lines.push(line)
      return
    }
    if (line.startsWith(';')) {
      current.lines.push('#' + line.slice(1))
      return
    }
    const header = /^\[\s*([^\]]+?)\s*\]$/.exec(line)
    if (header) {
      const name = earlierName(header[1])
      if (!sections.has(name)) sections.set(name, {lines: [], at: new Map()})
      current = sections.get(name)
      return
    }
    const equals = line.indexOf('=')
    if (equals <= 0) throw new ProfileFileError(index + 1, 'not a [profile] header, a KEY=value line or a comment')
    const key = earlierName(line.slice(0, equals).trim())
    const read = earlierValue(line.slice(equals + 1).trim())
    if (!read) throw new ProfileFileError(index + 1, 'a value that is neither plain text nor one quoted string')
    const {value, comment} = read
    const written = `${encodeKey(key)} = ${encodeString(value)}${comment && ' ' + comment}`
    if (current.at.has(key)) current.lines[current.at.get(key)] = written
    else current.at.set(key, current.lines.push(written) - 1)
  })
  const out = [...root.lines]
  for (const [name, section] of sections) out.push(`[${encodeKey(name)}]`, ...section.lines)
  try {
    return parseProfileFile((bom ? BOM : '') + out.join(eol) + eol)
  }
  catch (err) {
    if (err instanceof ProfileFileError) throw new ProfileFileError(1, 'the file cannot be written as TOML')
    throw err
  }
}

// Loads one profile. `status` is ok (with `fields`, the portal as an API base URL), no-file, unreadable (with `line`)
// or no-profile. A KOBITON_PORTAL set in the environment is the portal, as given (a Standalone serves its API on the
// portal's host); a saved one is read through apiBaseUrl.
export function loadProfile({file = defaultProfileFile(), profile = activeProfile(), env = process.env} = {}) {
  if (!existsSync(file)) return {status: 'no-file', file, profile}
  let text
  try {
    text = readFileSync(file, 'utf8')
  }
  catch (err) {
    return {status: 'cannot-read', file, profile, reason: err.code ?? err.message}
  }
  let doc
  try {
    doc = parseProfileFile(text)
  }
  catch (err) {
    if (err instanceof ProfileFileError) return {status: 'unreadable', file, profile, line: err.line}
    throw err
  }
  const table = findProfile(doc, profile)
  if (!table) return {status: 'no-profile', file, profile}
  const fields = profileFields(table)
  const envPortal = (env.KOBITON_PORTAL || '').trim().replace(/\/+$/, '')
  if (envPortal) fields.KOBITON_PORTAL = envPortal
  else if (fields.KOBITON_PORTAL) fields.KOBITON_PORTAL = apiBaseUrl(fields.KOBITON_PORTAL)
  return {status: 'ok', file, profile, fields}
}

// What to tell the user about a loadProfile result that is not ok, or about fields it lacks; null when all is there
export function profileProblem(result, needed = PROFILE_KEYS) {
  if (result.status === 'no-file') return `${result.file} not found. Run /automate:setup.`
  if (result.status === 'cannot-read') return `Cannot read ${result.file} (${result.reason}).`
  if (result.status === 'unreadable') {
    return `${result.file}: line ${result.line} is not a KEY = "value" line. Run /automate:setup, which rewrites a file `
      + 'that an earlier plugin version saved.'
  }
  if (result.status === 'no-profile') {
    return `Profile [${result.profile}] not found in ${result.file}. Run /automate:setup, or set KOBITON_PROFILE to a `
      + 'saved profile.'
  }
  const missing = missingKeys(result.fields, needed)
  if (missing.length === 0) return null
  return `Profile [${result.profile}] in ${result.file} has no ${missing.join(', ')}. Run /automate:setup.`
}

function check(profile) {
  const result = loadProfile({profile: profile || activeProfile()})
  if (result.status === 'no-file') return 'NO_FILE'
  if (result.status === 'cannot-read') return `CANNOT_READ ${result.reason}`
  if (result.status === 'unreadable') return `UNREADABLE ${result.line}`
  if (result.status === 'no-profile') return 'NO_PROFILE'
  const missing = missingKeys(result.fields, PROFILE_KEYS)
  return missing.length ? `MISSING ${missing.join(' ')}` : 'OK'
}

if (process.argv[1]?.endsWith('profile-file.js')) {
  try {
    const {values} = parseArgs({options: {check: {type: 'boolean'}, profile: {type: 'string'}}, strict: true})
    if (!values.check) throw new Error('use --check [--profile <name>]')
    process.stdout.write(check(values.profile) + '\n')
  }
  catch (err) {
    process.stdout.write(`ERROR ${err.message}\n`)
    process.exit(1)
  }
}
