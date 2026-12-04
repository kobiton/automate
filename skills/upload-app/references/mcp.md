# MCP Upload

1. Call `uploadAppToStore` with the filename and platform right before the PUT. `upload_url` is valid for 15 minutes, and the PUT must start within that time.
2. PUT the file to `upload_url` with exactly the returned `upload_headers`, sending the file as the body (`curl -X PUT --data-binary @<path>` with one `-H` per header).
3. Call `confirmAppUpload` with `app_path` and the filename. Without it the file is orphaned.
4. Poll `getAppParsingStatus` with the returned `versionId` until the state is `OK` or a `FAILURE_*` value. It also gives the real `appId` when `confirmAppUpload` returned `appId: null`.
