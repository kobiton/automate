# Changelog

## 0.2.1

`upload-app` follows the automate plugin 1.20.0: it probes `kobiton --version` and uploads with `kobiton app upload` directly, where 0.2.0 ran them through the plugin's wrapper script, which a served copy has no folder for. Its prerequisites and errors name the saved profile the kobiton CLI signs in from, and give `/automate:setup` and `/automate:doctor` as the automate plugin's way to save and check it, so the text also holds for a client that has only the Kobiton MCP server. Neither skill points to the plugin's `CLAUDE.md` any longer.

## 0.2.0

Ships `upload-app` alongside `create-test-run`. The catalog shape adds a nested `files[]` per skill, so a multi-file skill can carry its `SKILL.md` plus `references/*.md` sibling files under the same skill namespace — `upload-app` ships three files (SKILL.md + `references/cli.md` + `references/mcp.md`); `create-test-run` remains a one-element `files[]`. Each file is advertised as its own MCP resource (URI `kobiton://skills/<name>/<path>`). No change to existing URIs.

## 0.1.0

First release: `skill-definitions.yaml`, the combined catalog of SKILL.md bodies the Kobiton MCP server delivers over the Resources primitive. Ships only the `create-test-run` skill; additional skills follow as each is migrated from the plugin's bundled delivery.
