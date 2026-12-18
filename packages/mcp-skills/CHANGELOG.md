# Changelog

## 0.2.0

Ships `upload-app` alongside `create-test-run`. The catalog shape adds a nested `files[]` per skill, so a multi-file skill can carry its `SKILL.md` plus `references/*.md` sibling files under the same skill namespace — `upload-app` ships three files (SKILL.md + `references/cli.md` + `references/mcp.md`); `create-test-run` remains a one-element `files[]`. Each file is advertised as its own MCP resource (URI `kobiton://skills/<name>/<path>`). No change to existing URIs.

## 0.1.0

First release: `skill-definitions.yaml`, the combined catalog of SKILL.md bodies the Kobiton MCP server delivers over the Resources primitive. Ships only the `create-test-run` skill; additional skills follow as each is migrated from the plugin's bundled delivery.
