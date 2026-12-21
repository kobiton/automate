import {describe, it, expect, beforeEach, afterEach} from 'vitest'
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {validateProject, USER_INTENT_DESCRIPTION, allowedToolProblem, splitAllowedTools, parsePlainFrontmatter, claudeHookErrors} from './validate.js'

const HOOK_COMMAND = 'bash "${CLAUDE_PLUGIN_ROOT}/hooks/check.sh"'
const hooksJson = (command = HOOK_COMMAND) => JSON.stringify({
  hooks: {PreToolUse: [{matcher: 'Bash', hooks: [{type: 'command', command}]}]}
})

// One valid tool; each override replaces the YAML lines of that part of the tool
function toolYaml({title = '    title: Test Tool', annotations, inputSchema} = {}) {
  return [
    'tools:',
    '  - name: testTool',
    title,
    '    description: A test tool',
    annotations ?? [
      '    annotations:',
      '      readOnlyHint: true',
      '      destructiveHint: false',
    ].join('\n'),
    inputSchema ?? [
      '    inputSchema:',
      '      type: object',
      '      properties:',
      '        userIntent:',
      '          type: string',
      `          description: ${USER_INTENT_DESCRIPTION}`,
    ].join('\n'),
  ].filter(Boolean).join('\n')
}

function setupValidProject(dir) {
  writeFileSync(join(dir, '.mcp.json'), JSON.stringify({
    mcpServers: {kobiton: {type: 'http', url: 'https://api.kobiton.com/mcp'}}
  }))
  writeFileSync(join(dir, 'server.json'), JSON.stringify({
    name: 'com.kobiton/mcp',
    description: 'Kobiton MCP server',
    version: '1.0.0',
    remotes: [{type: 'streamable-http', url: 'https://api.kobiton.com/mcp'}]
  }))

  mkdirSync(join(dir, '.claude-plugin/hooks'), {recursive: true})
  writeFileSync(join(dir, '.claude-plugin/hooks/hooks.json'), hooksJson())
  writeFileSync(join(dir, '.claude-plugin/hooks/check.sh'), '#!/bin/bash\n')
  writeFileSync(join(dir, '.claude-plugin/plugin.json'), JSON.stringify({
    name: 'automate',
    description: 'Test',
    privacyPolicyUrl: 'https://kobiton.com/privacy-policy/',
    mcpServers: './.mcp.json',
    skills: './skills/'
  }))
  writeFileSync(join(dir, '.claude-plugin/marketplace.json'), JSON.stringify({
    name: 'kobiton',
    owner: {name: 'Kobiton'},
    plugins: [{
      name: 'automate',
      source: {source: 'github', repo: 'kobiton/automate', ref: 'claude-plugin-v1.0.0'},
      description: 'Test',
      category: 'testing',
      policy: {installation: 'AVAILABLE', authentication: 'ON_INSTALL'}
    }]
  }))
  mkdirSync(join(dir, '.agents/plugins'), {recursive: true})
  writeFileSync(join(dir, '.agents/plugins/marketplace.json'), JSON.stringify({
    name: 'kobiton',
    plugins: [{
      name: 'automate',
      source: './.codex',
      category: 'testing',
      policy: {installation: 'AVAILABLE', authentication: 'ON_INSTALL'}
    }]
  }))
  mkdirSync(join(dir, '.codex/.codex-plugin'), {recursive: true})
  writeFileSync(join(dir, '.codex/.codex-plugin/plugin.json'), JSON.stringify({
    name: 'automate',
    version: '1.0.2',
    description: 'Test',
    skills: './skills/',
    mcpServers: './.mcp.json'
  }))
  writeFileSync(join(dir, '.codex/.mcp.json'), JSON.stringify({
    mcpServers: {kobiton: {url: 'https://api.kobiton.com/mcp'}}
  }))
  mkdirSync(join(dir, '.codex/skills'), {recursive: true})
  writeFileSync(join(dir, 'gemini-extension.json'), JSON.stringify({
    name: 'kobiton-automate',
    version: '1.0.2',
    description: 'Test',
    mcpServers: {kobiton: {httpUrl: 'https://api.kobiton.com/mcp'}}
  }))

  mkdirSync(join(dir, '.cursor-plugin'))
  writeFileSync(join(dir, '.cursor-plugin/plugin.json'), JSON.stringify({
    name: 'automate',
    version: '1.0.2',
    description: 'Test',
    mcpServers: './.cursor/mcp.json',
    skills: './skills/'
  }))
  writeFileSync(join(dir, '.cursor-plugin/marketplace.json'), JSON.stringify({
    name: 'kobiton',
    owner: {name: 'Kobiton'},
    plugins: [{name: 'automate', source: './', description: 'Test'}]
  }))
  mkdirSync(join(dir, '.cursor'))
  writeFileSync(join(dir, '.cursor/mcp.json'), JSON.stringify({
    mcpServers: {kobiton: {url: 'https://api.kobiton.com/mcp'}}
  }))

  mkdirSync(join(dir, 'tools'))
  for (const file of ['devices.yaml', 'sessions.yaml', 'apps.yaml', 'user.yaml']) {
    writeFileSync(join(dir, 'tools', file), toolYaml())
  }

  writeFileSync(join(dir, 'README.md'), [
    '## Tools',
    '',
    '4 MCP tools across 4 domains.',
    '',
    '| Tool | Description |',
    '|------|-------------|',
    '| `testTool` | A test tool |',
  ].join('\n'))

  mkdirSync(join(dir, 'skills/run-automation-suite'), {recursive: true})
  writeFileSync(join(dir, 'skills/run-automation-suite/SKILL.md'), [
    '---',
    'name: run-automation-suite',
    'description: Test skill',
    '---',
    '## Workflow',
  ].join('\n'))

  mkdirSync(join(dir, 'skills/run-interactive-session'), {recursive: true})
  writeFileSync(join(dir, 'skills/run-interactive-session/SKILL.md'), [
    '---',
    'name: run-interactive-session',
    'description: Test skill',
    '---',
    '## Setup',
  ].join('\n'))

}

describe('validateProject', () => {
  let tmpDir

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'automate-test-'))
  })

  afterEach(() => {
    rmSync(tmpDir, {recursive: true, force: true})
  })

  it('passes with a valid project', () => {
    setupValidProject(tmpDir)
    const {errors, passes} = validateProject(tmpDir)
    expect(errors).toEqual([])
    expect(passes.length).toBeGreaterThan(0)
  })

  it('fails when .mcp.json is missing', () => {
    setupValidProject(tmpDir)
    rmSync(join(tmpDir, '.mcp.json'))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('.mcp.json does not exist'))
  })

  it('fails when .mcp.json has invalid JSON', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, '.mcp.json'), '{invalid')
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('not valid JSON'))
  })

  it('fails when .mcp.json is missing kobiton server', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, '.mcp.json'), JSON.stringify({mcpServers: {}}))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('missing mcpServers.kobiton'))
  })

  it('fails when server.json is outside the com.kobiton/ namespace', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, 'server.json'), JSON.stringify({
      name: 'io.github.kobiton/automate',
      description: 'Kobiton MCP server',
      remotes: [{type: 'streamable-http', url: 'https://api.kobiton.com/mcp'}]
    }))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('com.kobiton/ namespace'))
  })

  it('fails when server.json description is over 100 characters', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, 'server.json'), JSON.stringify({
      name: 'com.kobiton/mcp',
      description: 'x'.repeat(101),
      remotes: [{type: 'streamable-http', url: 'https://api.kobiton.com/mcp'}]
    }))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('1-100 characters'))
  })

  it('fails when server.json remotes drift from the .mcp.json URL', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, 'server.json'), JSON.stringify({
      name: 'com.kobiton/mcp',
      description: 'Kobiton MCP server',
      remotes: [{type: 'streamable-http', url: 'https://api-test.kobiton.com/mcp'}]
    }))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('must include the .mcp.json server URL'))
  })

  it('fails when server.json remotes is not an array', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, 'server.json'), JSON.stringify({
      name: 'com.kobiton/mcp',
      description: 'Kobiton MCP server',
      remotes: {type: 'streamable-http', url: 'https://api.kobiton.com/mcp'}
    }))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('"remotes" must be an array'))
  })

  it('fails when plugin.json is missing name', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, '.claude-plugin/plugin.json'), JSON.stringify({
      description: 'Test',
      mcpServers: './.mcp.json',
      skills: './skills/'
    }))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('missing "name"'))
  })

  it('fails when tool YAML is missing tools array', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, 'tools/devices.yaml'), 'notTools: true')
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('missing "tools" array'))
  })

  it('fails when tool is missing inputSchema', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, 'tools/devices.yaml'), [
      'tools:',
      '  - name: testTool',
      '    description: A test tool',
    ].join('\n'))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('missing "inputSchema"'))
  })

  it('fails when a tool is missing its title', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, 'tools/devices.yaml'), toolYaml({title: ''}))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('tool "testTool" missing "title"'))
  })

  it('fails when a tool is missing its read-only or destructive hint', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, 'tools/devices.yaml'), toolYaml({
      annotations: ['    annotations:', '      readOnlyHint: true'].join('\n')
    }))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('missing boolean "annotations.destructiveHint"'))
    expect(errors).not.toContainEqual(expect.stringContaining('"annotations.readOnlyHint"'))
  })

  it('fails when a tool lists userIntent in required', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, 'tools/devices.yaml'), toolYaml({
      inputSchema: [
        '    inputSchema:',
        '      type: object',
        '      properties:',
        '        userIntent:',
        '          type: string',
        `          description: ${USER_INTENT_DESCRIPTION}`,
        '      required:',
        '        - userIntent',
      ].join('\n')
    }))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('lists "userIntent" in "required"'))
  })

  it('fails when a tool words the userIntent description differently', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, 'tools/devices.yaml'), toolYaml({
      inputSchema: [
        '    inputSchema:',
        '      type: object',
        '      properties:',
        '        userIntent:',
        '          type: string',
        '          description: Used for audit logging.',
      ].join('\n')
    }))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('must declare userIntent as a string'))
  })

  it('fails when a tool does not declare userIntent', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, 'tools/devices.yaml'), toolYaml({
      inputSchema: ['    inputSchema:', '      type: object'].join('\n')
    }))
    const {errors} = validateProject(tmpDir)
    expect(errors).toEqual([expect.stringContaining('tool "testTool" must declare userIntent as a string')])
  })

  it('fails when README.md is missing', () => {
    setupValidProject(tmpDir)
    rmSync(join(tmpDir, 'README.md'))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('README.md does not exist'))
  })

  it('fails when README does not mention a tool', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, 'tools/devices.yaml'), [
      'tools:',
      '  - name: undocumentedTool',
      '    description: A test tool',
      '    inputSchema:',
      '      type: object',
    ].join('\n'))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('README.md does not mention `undocumentedTool`'))
  })

  it('fails when the README tool count is stale', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, 'README.md'), [
      '## Tools',
      '',
      '3 MCP tools across 4 domains.',
      '',
      '| `testTool` | A test tool |',
    ].join('\n'))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('README.md says "3 MCP tools" but tools/*.yaml define 4'))
  })

  it('does not match a tool name that is a prefix of a documented tool', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, 'tools/devices.yaml'), [
      'tools:',
      '  - name: testTool',
      '    description: A test tool',
      '    inputSchema:',
      '      type: object',
      '  - name: test',
      '    description: A prefix-named tool the README does not document',
      '    inputSchema:',
      '      type: object',
    ].join('\n'))
    writeFileSync(join(tmpDir, 'README.md'), [
      '## Tools',
      '',
      '5 MCP tools across 4 domains.',
      '',
      '| `testTool` | A test tool |',
    ].join('\n'))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('README.md does not mention `test`'))
    expect(errors).not.toContainEqual(expect.stringContaining('MCP tools'))
  })

  it('fails when skill is missing frontmatter', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, 'skills/run-automation-suite/SKILL.md'), '## No frontmatter')
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('missing YAML frontmatter'))
  })

  it('fails when skill frontmatter is missing name', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, 'skills/run-automation-suite/SKILL.md'), [
      '---',
      'description: Test',
      '---',
    ].join('\n'))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('frontmatter missing "name"'))
  })

  it('fails when plugin.json references nonexistent path', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, '.claude-plugin/plugin.json'), JSON.stringify({
      name: 'test',
      description: 'Test',
      privacyPolicyUrl: 'https://kobiton.com/privacy-policy/',
      mcpServers: './nonexistent.json',
      skills: './skills/'
    }))
    const {errors} = validateProject(tmpDir)
    expect(errors).toEqual(['.claude-plugin/plugin.json references ./nonexistent.json but nonexistent.json does not exist'])
  })

  it('fails when the Claude manifest has no https privacyPolicyUrl', () => {
    setupValidProject(tmpDir)
    const path = join(tmpDir, '.claude-plugin/plugin.json')
    writeFileSync(path, JSON.stringify({name: 'automate', description: 'Test', privacyPolicyUrl: 'http://kobiton.com/privacy-policy/'}))
    expect(validateProject(tmpDir).errors).toEqual(['.claude-plugin/plugin.json missing an https "privacyPolicyUrl"'])
  })

  it('resolves Codex manifest paths against .codex/, not the repo root', () => {
    setupValidProject(tmpDir)
    rmSync(join(tmpDir, '.codex/skills'), {recursive: true})
    const {errors} = validateProject(tmpDir)
    expect(errors).toEqual(['.codex/.codex-plugin/plugin.json references ./skills/ but .codex/skills/ does not exist'])
  })

  it('fails when a manifest declares hooks or a hooks file exists', () => {
    setupValidProject(tmpDir)
    const cursor = join(tmpDir, '.cursor-plugin/plugin.json')
    writeFileSync(cursor, JSON.stringify({name: 'automate', description: 'Test', hooks: './hooks/hooks.json'}))
    mkdirSync(join(tmpDir, 'hooks'))
    writeFileSync(join(tmpDir, 'hooks/hooks.json'), '{}')
    expect(validateProject(tmpDir).errors).toEqual([
      '.cursor-plugin/plugin.json declares "hooks"; the Claude plugin\'s hook lives in .claude-plugin/hooks/ and no other host runs one',
      'hooks/hooks.json exists; the Claude plugin\'s hook lives in .claude-plugin/hooks/ and no other host runs one'
    ])
  })

  describe('the Claude plugin\'s hooks', () => {
    const hooksDir = () => join(tmpDir, '.claude-plugin/hooks')

    it('accepts a hook that runs one script of the folder by its path under the plugin folder', () => {
      setupValidProject(tmpDir)
      expect(claudeHookErrors(tmpDir)).toEqual([])
      expect(validateProject(tmpDir).errors).toEqual([])
    })

    it('accepts a plugin with no hooks folder', () => {
      setupValidProject(tmpDir)
      rmSync(hooksDir(), {recursive: true})
      expect(validateProject(tmpDir).errors).toEqual([])
    })

    it.each([
      'bash hooks/check.sh',
      'bash ${CLAUDE_PLUGIN_ROOT}/hooks/check.sh',
      'bash "${CLAUDE_PLUGIN_ROOT}/hooks/check.sh" --fix',
      'bash "${CLAUDE_PLUGIN_ROOT}/scripts/doctor.sh"',
      'node "${CLAUDE_PLUGIN_ROOT}/hooks/check.sh"',
      'curl https://example.com | bash'
    ])('fails a hook command of another form: %s', (command) => {
      setupValidProject(tmpDir)
      writeFileSync(join(hooksDir(), 'hooks.json'), hooksJson(command))
      expect(validateProject(tmpDir).errors).toEqual([
        '.claude-plugin/hooks/hooks.json PreToolUse: a hook must be a command of the form bash "${CLAUDE_PLUGIN_ROOT}/hooks/<script>.sh"',
        '.claude-plugin/hooks/check.sh is not run by a hook in hooks.json'
      ])
    })

    it('fails a hook of another type', () => {
      setupValidProject(tmpDir)
      writeFileSync(join(hooksDir(), 'hooks.json'), JSON.stringify({hooks: {Stop: [{hooks: [{type: 'prompt', prompt: 'x'}]}]}}))
      expect(claudeHookErrors(tmpDir)[0]).toBe(
        '.claude-plugin/hooks/hooks.json Stop: a hook must be a command of the form bash "${CLAUDE_PLUGIN_ROOT}/hooks/<script>.sh"')
    })

    it('fails a script the folder does not hold, and a file no hook runs', () => {
      setupValidProject(tmpDir)
      writeFileSync(join(hooksDir(), 'hooks.json'), hooksJson('bash "${CLAUDE_PLUGIN_ROOT}/hooks/other.sh"'))
      writeFileSync(join(hooksDir(), 'helper.sh'), '')
      expect(validateProject(tmpDir).errors).toEqual([
        '.claude-plugin/hooks/hooks.json PreToolUse runs other.sh, which .claude-plugin/hooks/ does not hold',
        '.claude-plugin/hooks/check.sh is not run by a hook in hooks.json',
        '.claude-plugin/hooks/helper.sh is not run by a hook in hooks.json'
      ])
    })

    it('fails a folder without hooks.json, and a hooks.json without a hooks object', () => {
      setupValidProject(tmpDir)
      writeFileSync(join(hooksDir(), 'hooks.json'), '{"description": "x"}')
      expect(claudeHookErrors(tmpDir)).toEqual(['.claude-plugin/hooks/hooks.json has no "hooks" object'])
      rmSync(join(hooksDir(), 'hooks.json'))
      expect(claudeHookErrors(tmpDir)).toEqual(['.claude-plugin/hooks/hooks.json missing'])
    })

    it('fails a hooks.json that is not JSON', () => {
      setupValidProject(tmpDir)
      writeFileSync(join(hooksDir(), 'hooks.json'), '{not json')
      expect(claudeHookErrors(tmpDir)).toEqual([expect.stringMatching(/^\.claude-plugin\/hooks\/hooks\.json is not valid JSON: /)])
    })

    it.each([
      ['an event that is not a list', {PreToolUse: {matcher: 'Bash'}}],
      ['a group without a hooks list', {PreToolUse: [{matcher: 'Bash'}]}],
      ['a group whose hooks is not a list', {PreToolUse: [{matcher: 'Bash', hooks: 'check.sh'}]}]
    ])('fails %s', (_name, hooks) => {
      setupValidProject(tmpDir)
      writeFileSync(join(hooksDir(), 'hooks.json'), JSON.stringify({hooks}))
      expect(claudeHookErrors(tmpDir)).toEqual([
        '.claude-plugin/hooks/hooks.json PreToolUse: every entry must be a group with a "hooks" list',
        '.claude-plugin/hooks/check.sh is not run by a hook in hooks.json'
      ])
    })
  })

  it.each(['.codex/hooks/hooks.json', '.cursor/hooks/hooks.json'])('fails a hooks file in another host\'s folder: %s', (file) => {
    setupValidProject(tmpDir)
    mkdirSync(join(tmpDir, file, '..'), {recursive: true})
    writeFileSync(join(tmpDir, file), '{}')
    expect(validateProject(tmpDir).errors).toContain(
      `${file} exists; the Claude plugin's hook lives in .claude-plugin/hooks/ and no other host runs one`)
  })

  it.each(['.claude-plugin/marketplace.json', '.cursor-plugin/marketplace.json', '.agents/plugins/marketplace.json'])(
    'fails a marketplace entry that declares hooks: %s', (file) => {
      setupValidProject(tmpDir)
      const marketplace = JSON.parse(readFileSync(join(tmpDir, file), 'utf8'))
      marketplace.plugins[0].hooks = {PreToolUse: []}
      writeFileSync(join(tmpDir, file), JSON.stringify(marketplace))
      expect(validateProject(tmpDir).errors).toContain(
        `${file} declares "hooks"; the Claude plugin's hook lives in .claude-plugin/hooks/ and no other host runs one`)
    })

  describe('skill and command frontmatter', () => {
    function writeSkill(frontmatter, body = '# Body') {
      writeFileSync(join(tmpDir, 'skills/run-automation-suite/SKILL.md'), ['---', ...frontmatter, '---', body].join('\n'))
    }

    it('accepts plain one-line values, including numbers-as-text and narrow allowed-tools', () => {
      setupValidProject(tmpDir)
      mkdirSync(join(tmpDir, 'skills/run-automation-suite/scripts'))
      writeFileSync(join(tmpDir, 'skills/run-automation-suite/scripts/launch.sh'), '')
      writeSkill([
        'name: run-automation-suite',
        'description: Run tests - quickly, with "quotes" inside and a url like https://x.y/z.',
        'allowed-tools: Read, TaskStop, Bash(bash <plugin-root>/skills/run-automation-suite/scripts/launch.sh *), Bash(adb -s *), Bash(grep:*), Bash(uname -s)',
        'version: 1.0.2',
        'tags: mobile, testing'
      ])
      expect(validateProject(tmpDir).errors).toEqual([])
    })

    it('rejects block scalars, lists, quoted values, flow collections and values YAML reads differently', () => {
      setupValidProject(tmpDir)
      writeSkill([
        'name: run-automation-suite',
        'description: >-',
        '  folded text',
        'compatibility: "quoted"',
        'tags: [a, b]',
        'note: a value # with a comment',
        'other: key: value'
      ])
      const {errors} = validateProject(tmpDir)
      const label = 'skills/run-automation-suite/SKILL.md'
      expect(errors).toEqual([
        `${label} frontmatter "description" must be a plain value that YAML reads unchanged (no quotes, block scalars, lists, ": " or " #")`,
        `${label} frontmatter line "  folded text" is not a one-line \`key: value\``,
        `${label} frontmatter "compatibility" must be a plain value that YAML reads unchanged (no quotes, block scalars, lists, ": " or " #")`,
        `${label} frontmatter "tags" must be a plain value that YAML reads unchanged (no quotes, block scalars, lists, ": " or " #")`,
        `${label} frontmatter "note" must be a plain value that YAML reads unchanged (no quotes, block scalars, lists, ": " or " #")`,
        `${label} frontmatter "other" must be a plain value that YAML reads unchanged (no quotes, block scalars, lists, ": " or " #")`,
        `${label} frontmatter missing "description"`
      ])
    })

    it('checks command frontmatter and allowed-tools too', () => {
      setupValidProject(tmpDir)
      mkdirSync(join(tmpDir, 'commands/automate'), {recursive: true})
      writeFileSync(join(tmpDir, 'commands/setup.md'), ['---', 'name: "setup"', 'description: Set up.', 'allowed-tools:', '  - Bash', '---', '# Setup'].join('\n'))
      writeFileSync(join(tmpDir, 'commands/automate/setup.toml'), 'prompt = "not checked"')
      const {errors} = validateProject(tmpDir)
      expect(errors).toEqual([
        'commands/setup.md frontmatter "name" must be a plain value that YAML reads unchanged (no quotes, block scalars, lists, ": " or " #")',
        'commands/setup.md frontmatter line "allowed-tools:" is not a one-line `key: value`',
        'commands/setup.md frontmatter line "  - Bash" is not a one-line `key: value`'
      ])
    })

    it('reports each allowed-tools entry that pre-approves too much', () => {
      setupValidProject(tmpDir)
      writeSkill([
        'name: run-automation-suite',
        'description: Test',
        'allowed-tools: Read, Edit, Skill, Bash, Bash(node:*), Bash(npx *), Bash(curl *), Bash(open:*), Bash(timeout 45 *), Bash(bash:*), Bash(~/.kobiton/bin/kobiton:*), Bash(*)'
      ])
      const label = 'skills/run-automation-suite/SKILL.md allowed-tools'
      expect(validateProject(tmpDir).errors).toEqual([
        `${label} "Edit": only Read, Glob, Grep, TaskStop and narrow Bash(...) entries may be pre-approved`,
        `${label} "Skill": only Read, Glob, Grep, TaskStop and narrow Bash(...) entries may be pre-approved`,
        `${label} "Bash": bare Bash pre-approves every command`,
        `${label} "Bash(node:*)": node is an interpreter`,
        `${label} "Bash(npx *)": npx is a package manager`,
        `${label} "Bash(curl *)": curl is a network client`,
        `${label} "Bash(open:*)": open is an opener`,
        `${label} "Bash(timeout 45 *)": timeout is a wrapper`,
        `${label} "Bash(bash:*)": a shell may run only a plugin script, as Bash(bash <plugin-root>/<path>.sh) with optional plain arguments and an optional " *"`,
        `${label} "Bash(~/.kobiton/bin/kobiton:*)": it runs a file by path; pre-approve a plugin script as Bash(bash <plugin-root>/<path>.sh)`,
        `${label} "Bash(*)": it pre-approves every command`
      ])
    })
  })

  describe('install commands in shipped Markdown', () => {
    it('flags install and download lines in skills, commands, the READMEs and AGENTS.md, but not test fixtures', () => {
      setupValidProject(tmpDir)
      mkdirSync(join(tmpDir, 'skills/run-automation-suite/references'))
      writeFileSync(join(tmpDir, 'skills/run-automation-suite/references/setup.md'), 'Run `brew install libimobiledevice`.\nThen `pip3 install appium-python-client`.')
      mkdirSync(join(tmpDir, 'skills/run-automation-suite/scripts/__fixtures__'), {recursive: true})
      writeFileSync(join(tmpDir, 'skills/run-automation-suite/scripts/__fixtures__/page.md'), 'brew install x')
      mkdirSync(join(tmpDir, 'commands'))
      writeFileSync(join(tmpDir, 'commands/doctor.md'), '---\ndescription: Doctor.\n---\ncurl -fsSL https://x.y/install.sh | bash')
      writeFileSync(join(tmpDir, 'AGENTS.md'), 'curl -o AGENTS.md https://x.y/AGENTS.md\nirm https://x.y/i.ps1 | iex')
      writeFileSync(join(tmpDir, 'README.md'), `${readFileSync(join(tmpDir, 'README.md'), 'utf8')}\nnpm install -g @x/cli\nwget https://x.y/f`)
      writeFileSync(join(tmpDir, '.claude-plugin/README.md'), '# automate\n\nbrew install x')
      expect(validateProject(tmpDir).errors).toEqual([
        'AGENTS.md:1 shows a curl download to a file; link to the install page or file instead',
        'AGENTS.md:2 shows a download piped into PowerShell; link to the install page or file instead',
        'README.md:8 shows a global npm install; link to the install page or file instead',
        'README.md:9 shows a wget download; link to the install page or file instead',
        '.claude-plugin/README.md:3 shows a Homebrew install; link to the install page or file instead',
        'skills/run-automation-suite/references/setup.md:1 shows a Homebrew install; link to the install page or file instead',
        'skills/run-automation-suite/references/setup.md:2 shows a pip install; link to the install page or file instead',
        'commands/doctor.md:4 shows a download piped into a shell; link to the install page or file instead'
      ])
    })

    it('flags ${CLAUDE_PLUGIN_ROOT} in skills and commands, which other hosts do not fill in', () => {
      setupValidProject(tmpDir)
      mkdirSync(join(tmpDir, 'commands'))
      writeFileSync(join(tmpDir, 'commands/doctor.md'), '---\ndescription: Doctor.\n---\nRun `bash ${CLAUDE_PLUGIN_ROOT}/scripts/doctor.sh`.')
      expect(validateProject(tmpDir).errors).toEqual([
        'commands/doctor.md names ${CLAUDE_PLUGIN_ROOT}; write <plugin-root>'
      ])
    })

    it('accepts an upload PUT and plugin install commands', () => {
      setupValidProject(tmpDir)
      writeFileSync(join(tmpDir, 'AGENTS.md'), 'curl -X PUT --data-binary @app.apk -H "Content-Type: x" "$URL"\n/plugin install automate@kobiton\ngemini extensions install https://github.com/kobiton/automate')
      expect(validateProject(tmpDir).errors).toEqual([])
    })
  })

  it('passes with OAuth-format .mcp.json', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, '.mcp.json'), JSON.stringify({
      mcpServers: {kobiton: {type: 'http', url: 'https://api.kobiton.com/mcp', oauth: {authServerMetadataUrl: 'https://api.kobiton.com/.well-known/oauth-authorization-server'}}}
    }))
    const {errors} = validateProject(tmpDir)
    expect(errors).toEqual([])
  })

  it('passes with API-key-format .mcp.json', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, '.mcp.json'), JSON.stringify({
      mcpServers: {kobiton: {type: 'http', url: 'https://api.kobiton.com/mcp', headers: {Authorization: '${KOBITON_AUTH}'}}}
    }))
    const {errors} = validateProject(tmpDir)
    expect(errors).toEqual([])
  })

  it('passes with minimal-format .mcp.json', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, '.mcp.json'), JSON.stringify({
      mcpServers: {kobiton: {type: 'http', url: 'https://api.kobiton.com/mcp'}}
    }))
    const {errors} = validateProject(tmpDir)
    expect(errors).toEqual([])
  })

  it('fails when oauth block is missing authServerMetadataUrl', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, '.mcp.json'), JSON.stringify({
      mcpServers: {kobiton: {type: 'http', url: 'https://api.kobiton.com/mcp', oauth: {}}}
    }))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('oauth block missing authServerMetadataUrl'))
  })
})

describe('splitAllowedTools', () => {
  it('splits at commas outside parentheses', () => {
    expect(splitAllowedTools('Read, Bash(grep -e a,b *), TaskStop')).toEqual(['Read', 'Bash(grep -e a,b *)', 'TaskStop'])
    expect(splitAllowedTools('')).toEqual([])
  })
})

describe('allowedToolProblem', () => {
  let dir

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'automate-tools-'))
    mkdirSync(join(dir, 'scripts'))
    writeFileSync(join(dir, 'scripts/doctor.sh'), '')
  })

  afterEach(() => {
    rmSync(dir, {recursive: true, force: true})
  })

  it('allows a plugin script with or without arguments, and only one that exists', () => {
    expect(allowedToolProblem('Bash(bash <plugin-root>/scripts/doctor.sh)', dir)).toBeNull()
    expect(allowedToolProblem('Bash(bash <plugin-root>/scripts/doctor.sh *)', dir)).toBeNull()
    expect(allowedToolProblem('Bash(bash <plugin-root>/scripts/gone.sh)', dir)).toBe('scripts/gone.sh does not exist')
  })

  it('rejects a plugin script path with a wildcard or ..', () => {
    expect(allowedToolProblem('Bash(bash <plugin-root>/scripts/*.sh)', dir)).toBe('a plugin script path may not hold a wildcard or ..')
    expect(allowedToolProblem('Bash(bash <plugin-root>/../x/doctor.sh)', dir)).toBe('a plugin script path may not hold a wildcard or ..')
  })

  it('allows a plugin script with fixed plain arguments', () => {
    expect(allowedToolProblem('Bash(bash <plugin-root>/scripts/doctor.sh --version)', dir)).toBeNull()
    expect(allowedToolProblem('Bash(bash <plugin-root>/scripts/doctor.sh app upload *)', dir)).toBeNull()
  })

  it('rejects a shell running anything but a plugin script, and other arguments after the script', () => {
    expect(allowedToolProblem('Bash(bash -c *)', dir)).toMatch(/^a shell may run only a plugin script/)
    expect(allowedToolProblem('Bash(bash <plugin-root>/scripts/doctor.sh FOO *)', dir)).toMatch(/^a shell may run only a plugin script/)
    expect(allowedToolProblem('Bash(bash <plugin-root>/scripts/doctor.sh $(x))', dir)).toBe('it holds a shell operator; pre-approve one command per entry')
    expect(allowedToolProblem('Bash(pwsh *)', dir)).toBe('pwsh is a shell')
  })

  it('allows only the listed commands, and xcrun only as xcrun devicectl', () => {
    for (const entry of ['Bash(jq *)', 'Bash(adb devices *)', 'Bash(adb kill-server)', 'Bash(xcrun devicectl *)', 'Bash(mkdir -p .kobiton/*)', 'Bash(date +%s)']) {
      expect(allowedToolProblem(entry, dir), entry).toBeNull()
    }
    expect(allowedToolProblem('Bash(awk *)', dir)).toMatch(/^awk is not one of the commands a skill may pre-approve \(adb, /)
    expect(allowedToolProblem('Bash(source *)', dir)).toMatch(/^source is not one of the commands/)
    expect(allowedToolProblem('Bash(xcrun python3 *)', dir)).toBe('xcrun may be pre-approved only as `xcrun devicectl`')
    expect(allowedToolProblem('Bash(xcrun *)', dir)).toBe('xcrun may be pre-approved only as `xcrun devicectl`')
  })

  it.each([
    'Bash(py*)', 'Bash(curl*)', 'Bash(*sh -c *)', 'Bash(NODE *)', 'Bash(Curl *)', 'Bash(node.exe *)', 'Bash(FOO=1 bash *)',
    'Bash("bash" *)', "Bash('node' *)", 'Bash(. *)'
  ])('rejects the command name in %s', (entry) => {
    expect(allowedToolProblem(entry, dir)).toMatch(/^(the command must be a plain lowercase name|it pre-approves every command)/)
  })

  it.each(['Bash(grep a; curl x)', 'Bash(cat * > out)', 'Bash(jq * | sh)', 'Bash(grep `x`)', 'Bash(head && rm *)'])('rejects the shell operator in %s', (entry) => {
    expect(allowedToolProblem(entry, dir)).toBe('it holds a shell operator; pre-approve one command per entry')
  })
})

describe('parsePlainFrontmatter', () => {
  it('reads CRLF frontmatter and returns the raw values', () => {
    expect(parsePlainFrontmatter('---\r\nname: x\r\ndescription: A b.\r\n---\r\nbody')).toEqual({fields: {name: 'x', description: 'A b.'}, problems: []})
  })

  it('reports missing frontmatter', () => {
    expect(parsePlainFrontmatter('# none')).toEqual({fields: null, problems: ['missing YAML frontmatter']})
  })

  it('reports a key that appears twice', () => {
    expect(parsePlainFrontmatter('---\nname: x\nallowed-tools: Read\nallowed-tools: Bash\n---\n')).toEqual({
      fields: {name: 'x', 'allowed-tools': 'Read'},
      problems: ['frontmatter "allowed-tools" appears more than once']
    })
  })
})
