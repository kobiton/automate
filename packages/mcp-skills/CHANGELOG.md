# Changelog

## 0.1.0-beta.2

Second branch build — adds `KOB-57085` to the publish workflow's push-trigger branch list so the beta can publish before the workflow file reaches `main`. The branch entry is reverted in the finalize commit.

## 0.1.0-beta.1

Branch build for KOB-57085 end-to-end verification before the 0.1.0 finalize. Ships only the `create-test-run` skill. Consumers should pin the exact beta (`"@kobiton/mcp-skills": "0.1.0-beta.1"`) — the `publishConfig.tag: beta` entry keeps the branch build off the `latest` dist-tag so a plain `npm install` elsewhere never fetches an unreviewed build. The finalize commit will drop both the `-beta.N` suffix and the `publishConfig` block in one go, then CI publishes `0.1.0` from `main`.

## 0.1.0

First release: `skill-definitions.yaml`, the combined catalog of SKILL.md bodies the Kobiton MCP server delivers over the Resources primitive. Ships only the `create-test-run` skill; additional skills follow as each is migrated from the plugin's bundled delivery.
