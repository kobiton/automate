import {describe, it, expect, beforeEach, afterEach} from 'vitest'
import {execFileSync} from 'node:child_process'
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {claudePluginTag, tagClaudePlugin} from './tag-claude-plugin.js'

// Throwaway repositories: no global or system git config (signing, hooks), a fixed identity
const GIT_ENV = {
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com'
}

describe('tagClaudePlugin', () => {
  let dir
  let repo
  let plugin
  let savedEnv
  const git = (...args) => execFileSync('git', args, {cwd: repo, encoding: 'utf8'}).trim()

  beforeEach(() => {
    savedEnv = {...process.env}
    Object.assign(process.env, GIT_ENV)
    dir = mkdtempSync(join(tmpdir(), 'tag-claude-test-'))
    repo = join(dir, 'repo')
    plugin = join(dir, 'claude-plugin')

    mkdirSync(repo)
    git('init', '--quiet', '--initial-branch=main')
    writeFileSync(join(repo, 'package.json'), '{"version": "1.2.3"}\n')
    writeFileSync(join(repo, 'notes.md'), 'source only\n')
    git('add', '.')
    git('commit', '--quiet', '-m', 'source')

    mkdirSync(join(plugin, '.claude-plugin'), {recursive: true})
    mkdirSync(join(plugin, 'skills/run-foo'), {recursive: true})
    writeFileSync(join(plugin, '.claude-plugin/plugin.json'), '{"name": "automate", "version": "1.2.3-beta.1"}\n')
    writeFileSync(join(plugin, '.mcp.json'), '{}\n')
    writeFileSync(join(plugin, 'skills/run-foo/SKILL.md'), '# run-foo\n')
  })

  afterEach(() => {
    process.env = savedEnv
    rmSync(dir, {recursive: true, force: true})
  })

  it('names the tag after the version', () => {
    expect(claudePluginTag('1.19.0')).toBe('claude-plugin-v1.19.0')
  })

  it('tags a commit that holds the plugin folder alone, on top of the source commit, and leaves the checkout alone', () => {
    const source = git('rev-parse', 'HEAD')
    const {tag, commit} = tagClaudePlugin(repo, {dir: plugin})

    expect(tag).toBe('claude-plugin-v1.2.3-beta.1')
    expect(git('rev-parse', `${tag}^{commit}`)).toBe(commit)
    expect(git('cat-file', '-t', tag)).toBe('tag')
    expect(git('ls-tree', '-r', '--name-only', tag).split('\n')).toEqual(['.claude-plugin/plugin.json', '.mcp.json', 'skills/run-foo/SKILL.md'])
    expect(git('rev-parse', `${commit}^`)).toBe(source)
    expect(git('log', '-1', '--format=%B', commit)).toBe(`Claude plugin 1.2.3-beta.1\n\nBuilt from ${source}.`)

    expect(git('rev-parse', 'HEAD')).toBe(source)
    expect(git('status', '--porcelain')).toBe('')
  })

  it('refuses a tag that already exists', () => {
    tagClaudePlugin(repo, {dir: plugin})
    expect(() => tagClaudePlugin(repo, {dir: plugin})).toThrow('tag claude-plugin-v1.2.3-beta.1 already exists')
  })
})
