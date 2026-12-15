# Contributing to Kobiton Automate

Thanks for your interest in contributing! This guide covers how to get started.

## Getting Started

1. Fork the repo and clone your fork
2. Install dependencies: `pnpm install`
3. Run validation: `pnpm run validate`
4. Run tests: `pnpm test`

## Development Setup

You need:
- Node.js 18+
- pnpm 9+ (`pnpm-lock.yaml` is the only lockfile)

Tool schemas are YAML files in `tools/`, skills are Markdown files in `skills/`, and the slash commands are in `commands/`.
`pnpm run build` runs `build:tools && build:codex && build:claude && build:version`:

- `build:tools` concatenates `tools/*.yaml` into `dist/tool-definitions.yaml` (gitignored).
- `build:codex` regenerates `.codex/`, the plugin folder Codex CLI and Copilot CLI install.
- `build:claude` builds `dist/claude-plugin/`, the plugin folder Claude Code installs: the root `.claude-plugin/plugin.json`, `.claude-plugin/README.md` as its README, the skills without their tests and fixtures, the Markdown commands, the scripts the commands and skills run, the hook, `.mcp.json` and `LICENSE`, plus a `package.json` holding only `"type": "module"` (no dependencies, so nothing is npm-installed). It writes `<plugin-root>` as `${CLAUDE_PLUGIN_ROOT}` in SKILL.md and command files. Claude Code installs that folder from a release tag (see Claude plugin release tag below).
- `build:version` writes the `version` from `package.json` into every host manifest.

Cursor and Gemini CLI read the repo root.
`.codex/` is generated, so don't edit it by hand, except the hand-written `.codex/.codex-plugin/plugin.json` and `.codex/.mcp.json`.
After editing `skills/`, `commands/*.md` or a script a command runs, run `pnpm run build:codex`; `pnpm run validate` fails while `.codex/` is out of date, and while the Claude plugin folder doesn't build.
The Claude plugin runs one hook. Its source is `.claude-plugin/hooks/`, which `build:claude` ships as the built folder's `hooks/`; no other host runs a hook, and `pnpm run validate` fails on one anywhere else.

## Making Changes

### Tool Schema Conventions (`tools/*.yaml`)

Each tool definition must have:
- `name` (camelCase, <= 64 characters)
- `description` (clear, specific to what the tool does)
- `inputSchema` (JSON Schema for arguments)
- `title` (human-readable display name, e.g., "List Test Cases")
- `annotations` with boolean `readOnlyHint` and `destructiveHint` (MCP hosts use them to decide when to ask before a call)

`pnpm run validate` fails a tool that is missing `title` or either hint.

**Description writing style:**
- Describe what the tool returns or does, not how to call it
- First sentence should be a verb phrase: "List...", "Get...", "Start...", "Terminate..."
- Mention related concepts that help the LLM pick the right tool (e.g., "Test cases are recorded from manual sessions and can be replayed via test runs")

**Annotation rules:**

| Tool type | `readOnlyHint` | `destructiveHint` |
|-----------|----------------|-------------------|
| `list*`, `get*` | `true` | `false` |
| `create*`, `start*`, `upload*`, `reserve*` | `false` | `false` |
| `terminate*`, `delete*` | `false` | `true` |

**Input schema patterns:**
- Mark parameters as `required` only when the tool cannot function without them
- Declare the optional `userIntent` property first on every tool, typed `string`, with exactly the description `A brief summary of why this call is being made.`, and never list it in `required` (`pnpm run validate` checks all three)
- Use `enum` for fixed value sets (e.g., platform: `[ANDROID, IOS]`)
- Provide `default` values for pagination (`page: 1`, `rowsPerPage: 10`)
- Use `description` on every parameter — the LLM reads these to decide what to pass

**Grouping rules** — add new tools to the appropriate existing YAML file:

| File | Scope |
|------|-------|
| `devices.yaml` | Device listing, status, reservations |
| `sessions.yaml` | Session lifecycle and artifacts |
| `apps.yaml` | App listing, details, uploads |

Only create a new YAML file if the tool doesn't fit any existing group.

**Response size:** MCP tool results must stay under 25,000 tokens. If a Kobiton API returns large payloads, trim unnecessary fields in the dlm/api handler (not in the YAML schema).

### Skill Conventions (`skills/*/SKILL.md`)

Each skill file must have YAML frontmatter with `name` and `description`.
Write every frontmatter line, in skills and commands, as a plain one-line `key: value`: no quotes, block scalars or lists.

**`allowed-tools`** pre-approves only `Read`, `Glob`, `Grep`, `TaskStop` and narrow `Bash(...)` entries.
Pre-approve a plugin script as `Bash(bash <plugin-root>/<path>.sh)`, optionally with fixed plain arguments (`legacy-cleanup.sh --delete-caches`) and ending in ` *`.
Never pre-approve `kobiton`, `vusb.sh` or another command that runs a program the user installed: the Claude plugin directory refuses a plugin that does.
Any other `Bash(...)` entry names one command from `ALLOWED_COMMANDS` in `scripts/validate.js`, with no shell operator (`;`, `&`, `|`, `>`, `$(`).
Never pre-approve a shell, an interpreter (`node`, `python`, `pwsh`, ...), a wrapper (`timeout`, `nohup`, ...), a package manager, a build tool, an opener (`open`, `xdg-open`), a network client (`curl`, ...), `Edit`, `Skill` or `Monitor`: Claude Code asks the user once for those calls.

**Plugin scripts:** call them as `bash <plugin-root>/<path>.sh`, and say once per file that `<plugin-root>` is the folder the plugin is installed in. `build:claude` writes it as `${CLAUDE_PLUGIN_ROOT}` in SKILL.md and command files, which Claude Code fills in.

**No install commands:** shipped Markdown (`skills/**/*.md`, `commands/*.md`, `AGENTS.md`, `README.md`) never shows a command that installs or downloads software: a download piped into a shell, a global npm install, a Homebrew or pip install, `curl -o` / `-O`, `wget`, or `irm ... | iex`.
Link to the install page, or to the file on GitHub, instead.

`pnpm run validate` checks the frontmatter, `allowed-tools` and install-command rules.

**Structure:**
- Numbered steps (`### 1. Step name`) — each step maps to one tool call or user decision
- Steps should flow linearly: gather info -> confirm with user -> execute -> report results

**Writing style:**
- Imperative tone, written FOR Claude (the AI), not for the end user
- "Ask the user which device to target" not "You should ask the user..."
- "Call `listDevices` with the relevant platform filter" not "The listDevices tool can be used to..."

**When to ask the user vs infer:**
- Ask: ambiguous choices (which device, which app, which session type)
- Infer: values available from context (platform from app type, device from previous step)

**Tool references:**
- Use backtick-wrapped tool names matching the YAML `name` field exactly: `` `listTestCases` ``
- When a step uses multiple tools conditionally, explain when to use each

**Error handling:**
- Include guidance for common failure modes (device not available, upload timeout, session terminated unexpectedly)
- Always end with a summary step that presents results to the user

### Adding New Tools or Skills to Validation

`scripts/validate.js` auto-discovers tool YAMLs and skill directories via `readdirSync` — no manual array maintenance is required. When you add a new tool YAML file or skill directory:

1. Update the test fixtures in `scripts/validate.test.js` (`setupValidProject` function) if your addition exercises a validation path not already covered
2. Run `pnpm run validate && pnpm test` to confirm

### Documentation Parity

`pnpm run validate` enforces one slice of this: every tool name in `tools/*.yaml` must appear (backtick-wrapped) in `README.md`, and the README's "N MCP tools" count must match. Everything else in the table below is prose the validator cannot check — a skill or command that ships without its documentation row passes CI silently. When your change adds, renames, or removes any of the following, update every listed surface in the same PR:

| Change | Surfaces to update |
|--------|--------------------|
| Tool (`tools/*.yaml`) | README `## Tools` table **and its tool count**, `AGENTS.md` domain summary, `CLAUDE.md` tool inventory, `version` in `packages/mcp-tools/package.json` |
| Skill (`skills/*/`) | README `## Skills` table, `AGENTS.md` skill routing table, `CLAUDE.md` skills table |
| Slash command (`commands/`) | README `## Commands` table, `CLAUDE.md` slash commands table |

### Validation

Before submitting, ensure both pass:

```bash
pnpm run validate   # checks all YAML schemas, skill and command frontmatter, plugin manifests, that .codex/ and the manifest versions are up to date, and that the Claude plugin folder builds
pnpm test           # runs unit tests
```

`pnpm run validate` runs `scripts/validate.js`, then `sync-codex-artifacts.js --check`, `build-claude-plugin.js --check` and `sync-version.js --check`.

## Branch Naming

Use a prefix that describes the type of change, followed by a short kebab-case description:

| Prefix | Use for | Example |
|--------|---------|---------|
| `feat/` | New tools, skills, or capabilities | `feat/add-crash-logs-tool` |
| `fix/` | Bug fixes | `fix/validate-skill-case` |
| `docs/` | Documentation only | `docs/update-troubleshooting` |
| `chore/` | CI, deps, repo maintenance | `chore/update-ci-workflow` |


## Commit Messages

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>: <short description>

[optional body]
```

Types: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`

Examples:
```
feat: add getSessionLogs tool
fix: correct SKILL.md case in validator
docs: add OAuth troubleshooting steps
chore: bump pnpm to v9
```

## Developer Certificate of Origin (DCO)

All contributions must be signed off to certify you have the right to submit them under the MIT License. Add a `Signed-off-by` line to your commits:

```bash
git commit -s -m "feat: add getSessionLogs tool"
```

This adds:
```
Signed-off-by: Your Name <your.email@example.com>
```

By signing off, you agree to the [Developer Certificate of Origin](https://developercertificate.org/). PRs without sign-off will not be merged.

> **Tip:** Configure git once with `git config --global user.name "Your Name"` and `git config --global user.email "your@email"`, then always use `git commit -s`.

## Pull Request Process

1. Create a branch from `main` following the naming convention above
2. Make your changes in focused, logical commits (signed off with `-s`)
3. Run `pnpm run validate && pnpm test` locally
4. If you added, renamed, or removed a tool, skill, or command, update the surfaces in [Documentation Parity](#documentation-parity)
5. Open a PR against `main` using the PR template
6. Wait for CI to pass and a maintainer to review

## Review Expectations

- All PRs require **1 maintainer approval** before merge
- Maintainers aim to provide initial review within **3 business days**
- Trivial fixes (typos, formatting) may be merged directly by maintainers
- For new tools or skills, expect discussion on naming, description quality, and schema design
- If your PR goes stale (no activity for 14 days after review feedback), a maintainer may close it with a note — feel free to reopen when ready

## Issue Labels

We use these labels to triage issues and PRs:

| Label | Description |
|-------|-------------|
| `bug` | Something isn't working |
| `enhancement` | New tool, skill, or improvement |
| `documentation` | Docs, README, CONTRIBUTING changes |
| `good-first-issue` | Simple and well-scoped — great for new contributors |
| `help-wanted` | Community contributions welcome |
| `breaking-change` | Requires a major version bump |
| `needs-triage` | Not yet reviewed by a maintainer |
| `wontfix` | Out of scope or not planned |

Issues with no activity for **60 days** may be closed as stale. If the issue is still relevant, comment to reopen it.

## Reporting Issues

Use the [issue templates](https://github.com/kobiton/automate/issues/new/choose) for bug reports and feature requests.

For security vulnerabilities, see [SECURITY.md](SECURITY.md).

## Code Style

- **YAML**: 2-space indentation, no trailing whitespace
- **Markdown**: one sentence per line where practical
- **JavaScript** (validation scripts): no semicolons, single quotes, Stroustrup braces
- **Tool names**: camelCase (e.g., `listTestCases`, `getSessionArtifacts`)
- **Skill directories**: kebab-case (e.g., `run-automation-suite/`)
- **Skill files**: uppercase `SKILL.md`

## Versioning

This project follows [Semantic Versioning](https://semver.org/):

- **Major** (2.0.0): Breaking changes to tool schemas or skill contracts
- **Minor** (1.1.0): New tools, skills, or backward-compatible enhancements
- **Patch** (1.1.1): Bug fixes, documentation, non-functional changes

## Release Process

Releases are managed by maintainers only. The process:

1. Bump `version` in `package.json`, then run `pnpm run build:version` (it updates every manifest, including `.claude-plugin/plugin.json`, the release tag in `.claude-plugin/marketplace.json`, and `server.json`)
2. Add a new section to `CHANGELOG.md` following the existing format
3. Commit: `chore: release vX.Y.Z`
4. Tag: `git tag vX.Y.Z`
5. Push: `git push origin main --tags`
6. Create a GitHub Release from the tag with the changelog entry as the body
7. Once the `Publish Claude plugin` workflow has pushed `claude-plugin-vX.Y.Z`, set the Claude plugin directory listing's **Settings → Tracked branch or tag** to it; saving scans the tag as a new version, and unless auto-publish is on, select Publish once its checks pass

Contributors do **not** need to bump the plugin version or update the changelog — maintainers handle this during release. The tool catalog package below is the one exception.

### Tool catalog package

`packages/mcp-tools` publishes the tool catalog as `@kobiton/mcp-tools`, versioned separately from the plugin.
The one version contributors do bump: any PR that changes `tools/` also bumps `version` in `packages/mcp-tools/package.json` (CI fails otherwise).
After merge, the `Publish MCP tools` workflow publishes the new version to npm.
Pre-release versions (`X.Y.Z-<channel>.N`) are published by maintainers running that workflow manually on a branch.

### Claude plugin release tag

Claude Code and the Claude plugin directory install the tag `claude-plugin-v<version>`, whose commit holds the built plugin folder and nothing else.
After a release commit reaches `main`, the `Publish Claude plugin` workflow builds that folder, commits it on top of the release commit and pushes the tag; `.claude-plugin/marketplace.json` already names it.
To check a build before release, maintainers run the workflow manually on a branch with a pre-release id such as `beta.1`, which tags `claude-plugin-v<version>-beta.1`.
The directory listing stays on the tag it tracks until it is changed, so every release ends with release step 7.

### MCP Registry listing

`server.json` lists the hosted server (`https://api.kobiton.com/mcp`) in the [official MCP Registry](https://registry.modelcontextprotocol.io) as `com.kobiton/mcp`.
Its `version` follows `package.json` through `pnpm run build:version`, and `pnpm run validate` checks that its namespace, description length and remote URL still match `.mcp.json`.
Pushing a stable release tag on a commit that is on `main` (step 5 above) runs the `Publish MCP Registry listing` workflow, which validates `server.json` with the pinned `mcp-publisher`, logs in with the kobiton.com DNS key and publishes.
To retry a failed publish, run the workflow manually on that release tag; a run on a branch, on a tag whose commit is not on `main`, or on a tag that doesn't match `server.json`'s version, fails.
The registry rejects a version that is already published, so changing the listing takes a new release.

The official registry is not what VS Code's "MCP Servers" list shows: that list comes from the GitHub MCP Registry, which is curated and does not pick up every official-registry entry.
Getting Kobiton into it is a separate request to GitHub.

One-time setup, done once by a maintainer with DevOps.
Steps 1–3 need OpenSSL 3.x: the `openssl` that ships with macOS is LibreSSL and fails with "Algorithm ed25519 not found", so on a Mac use Homebrew's (`brew install openssl@3`, then `$(brew --prefix openssl@3)/bin/openssl` in place of `openssl`).


1. Generate an ed25519 key: `openssl genpkey -algorithm ed25519 -out kobiton-mcp.pem`
2. Add a TXT record on the `kobiton.com` apex with the value printed by
   `echo "v=MCPv1; k=ed25519; p=$(openssl pkey -in kobiton-mcp.pem -pubout -outform DER | tail -c 32 | base64)"`
3. Create a GitHub environment named `mcp-registry` and store the private key in hex as its `MCP_REGISTRY_PRIVATE_KEY` secret:
   `openssl pkey -in kobiton-mcp.pem -outform DER | tail -c 32 | xxd -p -c 64`
4. Delete the local `.pem` once the secret is stored.

Without a matching TXT record, `mcp-publisher login dns` fails and nothing is published.

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
