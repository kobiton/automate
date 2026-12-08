# Changelog

## 1.3.0

- `uploadAppToStore` lists the four upload steps (the parsing poll was missing) and states that `upload_url` is valid for 15 minutes, the PUT must start within that time, the link should not be kept in saved logs or evidence, and an expired link (HTTP 403) needs a new call.
- `uploadAppToStore` `filename` lists the accepted extensions (.apk, .aab, .ipa, .app, .zip).
- `getSession` lists the summary fields it returns and points to `getSessionArtifacts` for the video, logs and test report; it no longer mentions `video_url`, commands, desired capabilities or test results.
- `getSessionArtifacts` lists the links it returns (video, test report, device log and download bundle, Appium / UIAutomator / XCUITest / XIUM logs, crash logs) and states that each is valid for 15 minutes from the call.
- `startNativeSession` no longer mentions a test-report link; the report comes from `getSessionArtifacts` after the run.
- `listSessions` lists the fields it returns.
- `listCrashValidations` and the `listAccessibilityValidations` `include` option state that their crash log and screenshot links are valid for 15 minutes from the call.
- The `getTestCase` and `getTestSuite` `includeAppData` options state that each app's icon link is valid for 15 minutes from the call.
- `listFlexCorrects` states that the recorded step's screen links (screenshot, page source, view trees) are valid for 15 minutes from the call.

## 1.2.0

- `userIntent` is optional on every tool: it is no longer listed in `required`, and its description is one line, "A brief summary of why this call is being made."
  The 11 tools whose only required argument was `userIntent` no longer have a `required` list.

## 1.1.0

- `getSession` documents `scan_status` (a type reads `in_progress` for at most 24 hours after the session ends), and the six per-type validation list tools say that an empty or short result may be partial while the session's validation scan is still running; after a few checks minutes apart, report it as partial instead of waiting longer.
  `getAccessibilityValidationsSummary` documents `scan_complete`, `listCrashValidations` documents `pending_count`, and `getTestRun` documents the per-execution scanning statuses.
- `listTestCases`, `listTestSuites` and `listTestRuns` document `rowsPerPage` as default 10, max 20.
  `getUserInputEvents` `limit` is default 10, max 20 (was 50 and 200).
- `listDevices` documents the per-list totals and the effective `limit`.

## 1.0.0

First release: `tool-definitions.yaml`, the combined catalog built from `tools/*.yaml`.
