// Copy source folders into a plugin bundle as real files, and check a committed bundle against its sources.
// Used by sync-codex-artifacts.js (.codex/) and build-claude-plugin.js (dist/claude-plugin/).
//
// A pair copies one source folder: {src, dest, include, exclude, markdown}; `src` is relative to the repo root, `dest`
// to the bundle's output root (the repo root unless syncBundle gets `destRoot`)
//  - include: source-relative paths; only these are copied, and each must exist
//  - exclude(path): true leaves that source-relative path out
//  - markdown(text, path): the text the .md file at source-relative `path` has in the bundle
// A generated file is {src, dest, content, origin}: content written as-is; `origin` names what it is a copy of.

import {existsSync, lstatSync, rmSync, copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync} from 'node:fs'
import {join, relative, dirname, sep} from 'node:path'

export function toPosix(path) {
  return path.split(sep).join('/')
}

// Every file under root as a sorted root-relative POSIX path. A symlink to a file counts as that file.
export function listFiles(root) {
  const out = []
  function walk(dir) {
    for (const entry of readdirSync(dir, {withFileTypes: true})) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      }
      else if (entry.isFile() || (entry.isSymbolicLink() && statSync(full, {throwIfNoEntry: false})?.isFile())) {
        out.push(toPosix(relative(root, full)))
      }
    }
  }
  walk(root)
  return out.sort()
}

function pairFiles(srcPath, {include, exclude}) {
  let files = listFiles(srcPath)
  if (include) {
    const allowed = new Set(include)
    files = files.filter((f) => allowed.has(f))
  }
  if (exclude) {
    files = files.filter((f) => !exclude(f))
  }
  return files
}

function bundledBytes(srcPath, rel, markdown) {
  const bytes = readFileSync(join(srcPath, rel))
  return markdown && rel.endsWith('.md') ? Buffer.from(markdown(bytes.toString('utf8'), rel)) : bytes
}

function checkPair(rootDir, destRoot, {src, dest, include, exclude, markdown}, ignore, buildCommand) {
  const srcPath = join(rootDir, src)
  const destPath = join(destRoot, dest)
  const destStat = lstatSync(destPath, {throwIfNoEntry: false})
  if (!destStat) return [`${dest} missing — run \`${buildCommand}\``]
  if (destStat.isSymbolicLink()) return [`${dest} is a symlink, expected a real directory — run \`${buildCommand}\``]
  if (!destStat.isDirectory()) return [`${dest} is not a directory`]

  const skip = new Set(ignore)
  const srcFiles = pairFiles(srcPath, {include, exclude})
  const destFiles = listFiles(destPath).filter((f) => !skip.has(f))
  const destSet = new Set(destFiles)
  const srcSet = new Set(srcFiles)
  const errors = []
  for (const f of srcFiles) {
    if (!destSet.has(f)) {
      errors.push(`${dest}/${f} missing (out of sync with ${src}/${f})`)
    }
    else if (!bundledBytes(srcPath, f, markdown).equals(readFileSync(join(destPath, f)))) {
      errors.push(`${dest}/${f} differs from ${src}/${f}`)
    }
  }
  for (const f of destFiles) {
    if (!srcSet.has(f)) errors.push(`${dest}/${f} is stale (no matching file in ${src}/)`)
  }
  return errors
}

function writePair(rootDir, destRoot, {src, dest, include, exclude, markdown}) {
  const srcPath = join(rootDir, src)
  const destPath = join(destRoot, dest)
  rmSync(destPath, {recursive: true, force: true})
  mkdirSync(destPath, {recursive: true})
  for (const rel of pairFiles(srcPath, {include, exclude})) {
    const target = join(destPath, rel)
    mkdirSync(dirname(target), {recursive: true})
    if (markdown && rel.endsWith('.md')) {
      writeFileSync(target, bundledBytes(srcPath, rel, markdown))
    }
    else {
      copyFileSync(join(srcPath, rel), target)
    }
  }
}

// Write (or with check, compare) every pair and generated file under destRoot. Returns the error messages;
// `buildCommand` is the command the messages tell the reader to run.
export function syncBundle(rootDir, {pairs, generated, check = false, buildCommand, destRoot = rootDir}) {
  const errors = []

  for (const pair of pairs) {
    const srcPath = join(rootDir, pair.src)
    if (!existsSync(srcPath)) {
      errors.push(`source ${pair.src} does not exist`)
      continue
    }
    const missingIncludes = (pair.include ?? []).filter((rel) => !existsSync(join(srcPath, rel)))
    if (missingIncludes.length > 0) {
      for (const rel of missingIncludes) errors.push(`source ${pair.src}/${rel} listed in include but does not exist`)
      continue
    }
    if (check) {
      const ignore = generated.filter((g) => g.dest.startsWith(`${pair.dest}/`)).map((g) => g.dest.slice(pair.dest.length + 1))
      errors.push(...checkPair(rootDir, destRoot, pair, ignore, buildCommand))
    }
    else {
      writePair(rootDir, destRoot, pair)
    }
  }

  for (const {src, dest, content, origin} of generated) {
    const destPath = join(destRoot, dest)
    if (check) {
      if (!existsSync(destPath)) {
        errors.push(`${dest} missing — run \`${buildCommand}\``)
      }
      // Compare as LF: a checkout that converts line endings must not read as drift.
      else if (readFileSync(destPath, 'utf8').replace(/\r\n/g, '\n') !== content.replace(/\r\n/g, '\n')) {
        const what = origin ?? (src ? `the render of ${src}` : 'its generated content')
        errors.push(`${dest} differs from ${what} — run \`${buildCommand}\``)
      }
    }
    else {
      mkdirSync(dirname(destPath), {recursive: true})
      writeFileSync(destPath, content)
    }
  }

  return errors
}

// Each relative import in `files` (absolute paths of shipped .js files) must name a file that exists: a script that
// imports one the bundle leaves out fails only when a user runs it.
const RELATIVE_IMPORT = /(?:\bfrom\s+|\bimport\s*\(?\s*)['"](\.{1,2}\/[^'"]+)['"]/g
export function findMissingImports(rootDir, bundleDir, files, {hint}) {
  const errors = []
  for (const file of files) {
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(RELATIVE_IMPORT)) {
      if (!existsSync(join(dirname(file), spec))) {
        errors.push(`${toPosix(relative(rootDir, file))} imports ${spec}, which ${toPosix(relative(rootDir, bundleDir))}/ does not ship — ${hint}`)
      }
    }
  }
  return errors
}

// Each match of the global regex `pattern` in `files` (absolute paths) names, in its first group, a path that must
// exist under bundleDir. Messages show the path after `shown` and the file relative to rootDir, once per file.
export function findMissingRefs(rootDir, bundleDir, files, {pattern, shown, hint}) {
  const errors = []
  for (const file of files) {
    const seen = new Set()
    for (const [, ref] of readFileSync(file, 'utf8').matchAll(pattern)) {
      if (seen.has(ref)) continue
      seen.add(ref)
      if (!existsSync(join(bundleDir, ref))) {
        errors.push(`${toPosix(relative(rootDir, file))} references ${shown}/${ref}, which ${toPosix(relative(rootDir, bundleDir))}/ does not ship — ${hint}`)
      }
    }
  }
  return errors
}
