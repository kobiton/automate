# @kobiton/mcp-skills

The skill catalog served by the Kobiton MCP server at `https://api.kobiton.com/mcp` through the MCP Skills extension (`io.modelcontextprotocol/skills`, backed by the generic Resources primitive): one YAML file holding every shipped skill's name, resource URI, MIME type, and SKILL.md body.
The file is built from this repository's `skills/` directory when the package is packed, so each skill's `SKILL.md` stays the single source of truth. The bundled plugin copy remains primary on every host; the MCP surface is additive.

## Contents

`skill-definitions.yaml` has the shape `{skills: [{name, uri, mimeType, text, files: [{uri, mimeType, text}, ...]}]}`, one entry per shipped skill, in `name` order. A skill may ship `SKILL.md` plus `references/*.md` sibling files; each file is advertised as its own MCP resource under the same skill namespace. SKILL.md URIs follow the scheme `kobiton://skills/<name>/SKILL.md`; reference URIs follow `kobiton://skills/<name>/references/<file>.md`. `files[0]` is always the SKILL.md.

The package has no JavaScript entry point and no dependencies.
Resolve the file by path:

```js
const {readFileSync} = require('node:fs')

const catalog = readFileSync(require.resolve('@kobiton/mcp-skills/skill-definitions.yaml'), 'utf8')
const {version} = require('@kobiton/mcp-skills/package.json')
```

## Versions and dist-tags

| Version | dist-tag | Published from |
|---|---|---|
| `X.Y.Z` | `latest` | `main` only |
| `X.Y.Z-<channel>.N` (for example `X.Y.Z-beta.N`) | `<channel>` | any branch, by running the publish workflow manually |

Consumers pin an exact version.
Pre-release versions are for testing a catalog change before it merges.

## Releasing

1. Bump `version` in `packages/mcp-skills/package.json` in the same pull request as any change under `skills/` that affects a shipped skill's `SKILL.md`; CI fails such a change without a version bump.
2. After the pull request merges to `main`, the `Publish MCP skills` workflow publishes the new version through npm trusted publishing.
   A push that leaves the version unchanged publishes nothing.
3. For a pre-release, set a `X.Y.Z-<channel>.N` version on your branch and run the workflow manually on that branch.
