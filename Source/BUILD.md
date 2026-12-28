# CF Attach development notes

To install CF Attach, follow the [installation guide](../README.md#installation). The ZIP contains both the VS Code installer and the unpacked browser extension. The steps below are for contributors who want to build the Windows helper, package the editor extension or run tests.

## Problem matching

The browser and editor use identical copies of `identity.js`. Edit both together. A test checks that the files match. The browser verifies the full contest ID and problem index before filling the form and again on submission. If both a solution title and a Codeforces title are present, the normalized titles also have to agree. Unknown or conflicting identifiers block attachment. A correct ID does not prove that a solution is correct.

The editor looks for the active file's [Competitive Programming Helper metadata](https://github.com/agrawal-d/cph/blob/main/src/parser.ts) at its default location under `.cph`. The filename digest follows CPH's naming convention. It only identifies a local path. CF Attach skips symlinks, records above 4 MiB and records pointing to a different source. It extracts a Codeforces ID from the URL without transmitting the record, test cases or filesystem path. Custom CPH storage locations are outside this lookup. A filename or leading comment works without CPH.

## Components

- `vscode/extension.js` registers the editor commands, maintains the current window and registers the native messaging host through the current user's Windows registry. No system service is installed.
- `vscode/bridge.js` reads the active text document through VS Code, checks the configured directory and resolved file path, and sends a response through a per-window named pipe. Only trusted, local documents in the chosen folder qualify. The editor provides the UTF-8 text, which may differ from the encoding or unsaved state on disk. No compile, save or run command is executed.
- `host/main.go` is the Windows x64 helper. The browser runs it briefly for one message over standard input and output. It accepts only the companion's origin and a status or attach request. The helper does not accept a file path from a web page. Status replies do not contain the source. The setup check starts the same helper with a status request.
- `../Browser/` is the complete Manifest V3 extension. Its public key keeps the unpacked extension ID stable at `ieckgllagiikdboflafdlefjcbalpcih`. The worker checks the exact HTTPS origin, page route, frame, active tab and focused window. The content script creates a browser File and fills the existing upload field through a DataTransfer. There are no HTTP requests in the bridge. The optional editor shortcut opens a Codeforces problem URL in your default browser.
- The local helper name is `local.cfattach.bridge`. Setup writes this host's entry under HKCU Software for Google Chrome, Microsoft Edge, BraveSoftware Brave-Browser and Chromium. It uses the NativeMessagingHosts subkey in each case. The browser can locate the manifest even when multiple Chromium browsers use shared registry locations. Only the packaged companion ID is listed.
- The approved directory and pause flag are in `%LOCALAPPDATA%\CFAttach\settings.json`. The same directory holds the native host manifest and a session marker with the current pipe name and random token. This marker contains no solution text. Keep it private. Like other local extensions, this design trusts the Windows account and installed software. It does not isolate against malicious software running as that user.
- The page can inspect any attachment as soon as it is loaded. Returning to VS Code clears the bridge's own selection on page blur. Previously read page data cannot be recalled. The tool does not control the website's own JavaScript or other browser extensions.

## Rebuild in PowerShell

Run from this Source directory with Go 1.24 or later, Node.js 22 or later and npm. The included installer was built with Go 1.27.5 and @vscode/vsce 4.1.1. The helper uses the Go standard library. No Go or Node.js installation is required for normal use.

```powershell
New-Item -ItemType Directory -Force -Path .\vscode\bin
Push-Location .\host
$env:GOOS = "windows"
$env:GOARCH = "amd64"
$env:CGO_ENABLED = "0"
go test -v .
go vet .
go build -trimpath -buildvcs=false -ldflags="-s -w" -o ..\vscode\bin\cfattach.exe .
Pop-Location
Get-FileHash .\vscode\bin\cfattach.exe -Algorithm SHA256
Push-Location .\vscode
npx --yes @vscode/vsce@4.1.1 package --allow-missing-repository --no-dependencies --out ..\..\CF-Attach-rebuilt.vsix
Pop-Location
```

The packaged helper's SHA-256 is `51627ad740533d3d3cf7a8865af819f05d3618d31c67897985f9ffc128376900`. Different toolchains may produce different files. The executable is inside the VSIX archive at `extension/bin/cfattach.exe`. See the [project license](../LICENSE) and the [Go runtime license](vscode/GO-LICENSE.txt).

## Automated checks

Run these from Source. Playwright is only a development dependency.

```powershell
node --test .\tests\core.test.js .\tests\setup.test.js
npm install --no-save --no-package-lock playwright
npx playwright install chromium
node --test .\tests\browser.test.js
```

The Go tests exercise the native framing and session checks with a simulated pipe. The Node tests include a simulated Windows registry and VS Code API. The browser tests exercise real Chromium file fields, focus events, language choices and FormData on local fixtures using a simulated extension transport. All page requests are intercepted locally. These checks do not run a Windows desktop session or send a Codeforces submission.

## End-to-end check on Windows

1. Install both parts and run **CF Attach: Set Up**. The native check must pass.
2. Open a nonempty 4B.cpp in the approved directory. In Brave, the popup should report its filename. Visit the Codeforces form for 4B and confirm the same name beside the file control.
3. Edit that file without saving. Switch back to Brave and look for **Unsaved edits**. Switch to a different source file and verify its name. An outside file must leave the field empty.
4. Switch to 1B.cpp while viewing 4B. Check that the field clears and Submit becomes disabled. Also check a manually selected file containing a complete ID. Do not submit during this check.
5. If you uninstall, run **CF Attach: Disconnect and Remove Local Setup** before removing the VS Code extension.

