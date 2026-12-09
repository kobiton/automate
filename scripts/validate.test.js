import {describe, it, expect, beforeEach, afterEach} from 'vitest'
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {validateProject, USER_INTENT_DESCRIPTION, allowedToolProblem, splitAllowedTools, parsePlainFrontmatter} from './validate.js'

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
  mkdirSync(join(dir, 'plugins/automate/.claude-plugin'), {recursive: true})
  mkdirSync(join(dir, 'plugins/automate/skills'))
  writeFileSync(join(dir, 'plugins/automate/.mcp.json'), '{}')
  writeFileSync(join(dir, 'plugins/automate/.claude-plugin/plugin.json'), JSON.stringify({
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
      source: './plugins/automate',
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
    writeFileSync(join(tmpDir, 'plugins/automate/.claude-plugin/plugin.json'), JSON.stringify({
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
    writeFileSync(join(tmpDir, 'plugins/automate/.claude-plugin/plugin.json'), JSON.stringify({
      name: 'test',
      description: 'Test',
      privacyPolicyUrl: 'https://kobiton.com/privacy-policy/',
      mcpServers: './nonexistent.json',
      skills: './skills/'
    }))
    const {errors} = validateProject(tmpDir)
    expect(errors).toEqual(['plugins/automate/.claude-plugin/plugin.json references ./nonexistent.json but plugins/automate/nonexistent.json does not exist'])
  })

  it('resolves Claude manifest paths against plugins/automate/, not the repo root', () => {
    setupValidProject(tmpDir)
    rmSync(join(tmpDir, 'plugins/automate/skills'), {recursive: true})
    const {errors} = validateProject(tmpDir)
    expect(errors).toEqual(['plugins/automate/.claude-plugin/plugin.json references ./skills/ but plugins/automate/skills/ does not exist'])
  })

  it('fails when the Claude manifest has no https privacyPolicyUrl', () => {
    setupValidProject(tmpDir)
    const path = join(tmpDir, 'plugins/automate/.claude-plugin/plugin.json')
    writeFileSync(path, JSON.stringify({name: 'automate', description: 'Test', privacyPolicyUrl: 'http://kobiton.com/privacy-policy/'}))
    expect(validateProject(tmpDir).errors).toEqual(['plugins/automate/.claude-plugin/plugin.json missing an https "privacyPolicyUrl"'])
  })

  it('fails when the Claude marketplace installs the repo root or a folder without a manifest', () => {
    setupValidProject(tmpDir)
    writeFileSync(join(tmpDir, 'package.json'), '{}')
    const marketplace = join(tmpDir, '.claude-plugin/marketplace.json')
    writeFileSync(marketplace, JSON.stringify({name: 'kobiton', plugins: [{name: 'automate', source: './'}]}))
    expect(validateProject(tmpDir).errors).toEqual([
      '.claude-plugin/marketplace.json plugin "automate" source ./ has no .claude-plugin/plugin.json',
      '.claude-plugin/marketplace.json plugin "automate" source ./ holds a package.json with more than "type": "module"; point it at plugins/automate'
    ])
  })

  it('accepts a plugin-folder package.json that holds only "type": "module"', () => {
    setupValidProject(tmpDir)
    const pkg = join(tmpDir, 'plugins/automate/package.json')
    writeFileSync(pkg, '{\n  "type": "module"\n}\n')
    expect(validateProject(tmpDir).errors).toEqual([])
    writeFileSync(pkg, JSON.stringify({type: 'module', dependencies: {x: '1.0.0'}}))
    expect(validateProject(tmpDir).errors).toEqual([
      '.claude-plugin/marketplace.json plugin "automate" source ./plugins/automate holds a package.json with more than "type": "module"; point it at plugins/automate'
    ])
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
    mkdirSync(join(tmpDir, 'plugins/automate/hooks'))
    writeFileSync(join(tmpDir, 'plugins/automate/hooks/hooks.json'), '{}')
    expect(validateProject(tmpDir).errors).toEqual([
      '.cursor-plugin/plugin.json declares "hooks"; the plugin runs no hooks',
      'hooks/hooks.json exists; the plugin runs no hooks',
      'plugins/automate/hooks/hooks.json exists; the plugin runs no hooks'
    ])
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
    it('flags install and download lines in skills, commands, README and AGENTS.md, but not test fixtures', () => {
      setupValidProject(tmpDir)
      mkdirSync(join(tmpDir, 'skills/run-automation-suite/references'))
      writeFileSync(join(tmpDir, 'skills/run-automation-suite/references/setup.md'), 'Run `brew install libimobiledevice`.\nThen `pip3 install appium-python-client`.')
      mkdirSync(join(tmpDir, 'skills/run-automation-suite/scripts/__fixtures__'), {recursive: true})
      writeFileSync(join(tmpDir, 'skills/run-automation-suite/scripts/__fixtures__/page.md'), 'brew install x')
      mkdirSync(join(tmpDir, 'commands'))
      writeFileSync(join(tmpDir, 'commands/doctor.md'), '---\ndescription: Doctor.\n---\ncurl -fsSL https://x.y/install.sh | bash')
      writeFileSync(join(tmpDir, 'AGENTS.md'), 'curl -o AGENTS.md https://x.y/AGENTS.md\nirm https://x.y/i.ps1 | iex')
      writeFileSync(join(tmpDir, 'README.md'), `${readFileSync(join(tmpDir, 'README.md'), 'utf8')}\nnpm install -g @x/cli\nwget https://x.y/f`)
      expect(validateProject(tmpDir).errors).toEqual([
        'AGENTS.md:1 shows a curl download to a file; link to the install page or file instead',
        'AGENTS.md:2 shows a download piped into PowerShell; link to the install page or file instead',
        'README.md:8 shows a global npm install; link to the install page or file instead',
        'README.md:9 shows a wget download; link to the install page or file instead',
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
