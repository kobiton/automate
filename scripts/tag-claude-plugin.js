// Commit a Claude plugin folder built by scripts/build-claude-plugin.js as the whole tree of a new commit, and tag that
// commit claude-plugin-v<version> with the version in the folder's .claude-plugin/plugin.json. The commit's parent is
// the source commit it was built from. The tag holds the plugin and nothing else, so the plugin directory and Claude
// Code (through .claude-plugin/marketplace.json) install only the plugin. It leaves the checkout's index and working
// tree alone and pushes nothing.
// Run: node scripts/tag-claude-plugin.js --dir <folder> [--source <commit>]   prints the tag name

import {execFileSync} from 'node:child_process'
import {mkdtempSync, readFileSync, rmSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {parseArgs} from 'node:util'

export const TAG_PREFIX = 'claude-plugin-v'

export function claudePluginTag(version) {
  return `${TAG_PREFIX}${version}`
}

export function tagClaudePlugin(repoDir, {dir, source = 'HEAD'}) {
  const folder = resolve(dir)
  const git = (args, options = {}) => execFileSync('git', args, {cwd: repoDir, encoding: 'utf8', ...options}).trim()

  const {version} = JSON.parse(readFileSync(join(folder, '.claude-plugin/plugin.json'), 'utf8'))
  const tag = claudePluginTag(version)
  git(['check-ref-format', `refs/tags/${tag}`])
  if (git(['tag', '--list', tag]) !== '') {
    throw new Error(`tag ${tag} already exists`)
  }
  const sourceCommit = git(['rev-parse', '--verify', `${source}^{commit}`])
  const gitDir = git(['rev-parse', '--absolute-git-dir'])

  const indexDir = mkdtempSync(join(tmpdir(), 'claude-plugin-index-'))
  try {
    const env = {...process.env, GIT_INDEX_FILE: join(indexDir, 'index')}
    const inFolder = (args) => execFileSync('git', [`--git-dir=${gitDir}`, `--work-tree=${folder}`, ...args], {cwd: folder, env, encoding: 'utf8'}).trim()
    inFolder(['add', '--all', '--force', '.'])
    const tree = inFolder(['write-tree'])
    const message = `Claude plugin ${version}\n\nBuilt from ${sourceCommit}.`
    const commit = git(['commit-tree', tree, '-p', sourceCommit, '-m', message])
    git(['tag', '--annotate', tag, commit, '--message', message])
    return {tag, commit, tree}
  }
  finally {
    rmSync(indexDir, {recursive: true, force: true})
  }
}

// CLI runner
const isMainModule = import.meta.url === `file://${process.argv[1]}`
if (isMainModule) {
  const {values} = parseArgs({options: {dir: {type: 'string'}, source: {type: 'string', default: 'HEAD'}}})
  if (!values.dir) {
    console.error('Usage: node scripts/tag-claude-plugin.js --dir <built plugin folder> [--source <commit>]')
    process.exit(2)
  }
  try {
    const {tag, commit} = tagClaudePlugin(process.cwd(), {dir: values.dir, source: values.source})
    console.error(`Tagged ${commit} as ${tag}.`)
    console.log(tag)
  }
  catch (e) {
    console.error(`FAIL: ${e.message}`)
    process.exit(1)
  }
}
