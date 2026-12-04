---
name: upload-app
description: >-
  Upload a local app build (.apk, .aab, .ipa, .app or .zip) to the Kobiton app
  repository and return the `kobiton-store:v<Version ID>` reference a session
  installs. Uses the kobiton CLI when it is installed and the Kobiton MCP
  upload tools otherwise, and waits until the build is parsed. Use when the
  user asks to upload an app or build to Kobiton, or when another Kobiton skill
  needs a local build in the app repository.
allowed-tools: >-
  Read,
  Bash(~/.kobiton/bin/kobiton --version), Bash(~/.kobiton/bin/kobiton app upload:*),
  Bash(curl:*)
version: 1.0.0
author: Kobiton Inc.
license: MIT
compatibility: >-
  Any OS with a local filesystem that holds the build. The kobiton CLI
  (~/.kobiton/bin/kobiton, set up by /automate:setup) is optional; without it
  the skill needs an authenticated Kobiton MCP connection and curl.
tags: [apps, upload, app-repository, kobiton]
---

# Upload App

Uploads one local build and reports its App ID and Version ID.
A session installs the build as `kobiton-store:v<Version ID>`.

## Prerequisites

- The build on local disk, ending in .apk, .aab, .ipa, .app or .zip.
- The user has chosen to upload a new build rather than reuse one already in the app repository.
- Either the kobiton CLI set up by `/automate:setup`, or an authenticated Kobiton MCP connection and `curl`. See the Skill compatibility matrix in `CLAUDE.md`.

## Step 1: Pick the path

Run `~/.kobiton/bin/kobiton --version`.

- Exit 0: upload with the CLI, as in [references/cli.md](references/cli.md).
- Any other result: upload with the MCP tools, as in [references/mcp.md](references/mcp.md).
  The wrapper exits non-zero when no CLI build is cached or the login details that `/automate:setup` writes are missing.

## Step 2: Report the result

Once parsing is `OK`, give the user the App ID and Version ID, and return `kobiton-store:v<Version ID>` to the skill that asked for the upload.
Never print the upload link or write it into notes, logs or evidence.

## Errors

| Error | Next step |
|---|---|
| The CLI upload exits non-zero with no `Version ID:` line | Upload with the MCP tools. If the error says the login details are missing or were rejected, also suggest `/automate:setup` |
| Parsing ends in a `FAILURE_*` state | Report the state and stop. Don't reserve a device or start a session with this build |
| `uploadAppToStore` rejects the extension or the user's role | Report the message and stop |
| The PUT returns HTTP 403 "Request has expired" | Call `uploadAppToStore` again and PUT to the new link |
