import {describe, it, expect, beforeEach, afterEach} from 'vitest'
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {validateProject, USER_INTENT_DESCRIPTION} from './validate.js'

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

  mkdirSync(join(dir, '.claude-plugin'))
  writeFileSync(join(dir, '.claude-plugin/plugin.json'), JSON.stringify({
    name: 'automate',
    description: 'Test',
    mcpServers: './.mcp.json',
    skills: './skills/'
  }))
  writeFileSync(join(dir, '.claude-plugin/marketplace.json'), JSON.stringify({
    name: 'kobiton',
    owner: {name: 'Kobiton'},
    plugins: [{
      name: 'automate',
      source: './',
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
    mcpServers: './.mcp.json',
    hooks: './hooks/hooks.json'
  }))
  writeFileSync(join(dir, '.codex/.mcp.json'), JSON.stringify({
    mcpServers: {kobiton: {url: 'https://api.kobiton.com/mcp'}}
  }))
  mkdirSync(join(dir, '.codex/skills'), {recursive: true})
  mkdirSync(join(dir, '.codex/hooks'), {recursive: true})
  writeFileSync(join(dir, '.codex/hooks/hooks.json'), '{}')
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
  mkdirSync(join(dir, '.cursor/hooks'), {recursive: true})
  writeFileSync(join(dir, '.cursor/mcp.json'), JSON.stringify({
    mcpServers: {kobiton: {url: 'https://api.kobiton.com/mcp'}}
  }))
  writeFileSync(join(dir, '.cursor/hooks/hooks.json'), JSON.stringify({
    version: 1,
    hooks: {sessionStart: [{command: 'bash ${CURSOR_PLUGIN_ROOT}/scripts/install-cli.sh'}]}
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
      mcpServers: './nonexistent.json',
      skills: './skills/'
    }))
    const {errors} = validateProject(tmpDir)
    expect(errors).toContainEqual(expect.stringContaining('does not exist'))
  })

  it('resolves Codex manifest paths against .codex/, not the repo root', () => {
    setupValidProject(tmpDir)
    rmSync(join(tmpDir, '.codex/skills'), {recursive: true})
    const {errors} = validateProject(tmpDir)
    expect(errors).toEqual(['.codex/.codex-plugin/plugin.json references ./skills/ but .codex/skills/ does not exist'])
  })

  it('fails when the Codex manifest references a missing hooks file', () => {
    setupValidProject(tmpDir)
    rmSync(join(tmpDir, '.codex/hooks/hooks.json'))
    const {errors} = validateProject(tmpDir)
    expect(errors).toEqual(['.codex/.codex-plugin/plugin.json references ./hooks/hooks.json but .codex/hooks/hooks.json does not exist'])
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
