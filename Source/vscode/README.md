# CF Attach

Attach your active VS Code solution to the Codeforces upload field in Brave, Chrome or Edge on Windows x64. You still click **Submit** on Codeforces.

## First run

The download includes the VS Code installer and a browser extension. Extract the entire ZIP first. Keep the extracted Browser folder in place.

1. In desktop VS Code, press **Ctrl+Shift+P**, run **Extensions: Install from VSIX...** and pick **CF-Attach.vsix**. Reload if prompted.
2. Open your own local competitive programming folder in VS Code. Run **CF Attach: Set Up** from the Command Palette. Pick the folder and confirm. Setup runs a local connection check.
3. In Brave, open `brave://extensions`. For Chrome or Edge, use `chrome://extensions` or `edge://extensions`. Enable **Developer mode**, select **Load unpacked** and pick the **Browser** folder from the extracted CF Attach package. Keep this folder in place.
4. Open a nonempty solution named `4B.cpp`, then open the companion popup. Check for **Ready in VS Code**. Reload any open Codeforces tabs. Visit problem 4B to check the file field. No submission is needed.

## Identify each file

CF Attach needs the contest ID and problem index. Use `4B.cpp`, `4/B.cpp`, a leading `// CF: 4B` comment or a leading Codeforces problem URL comment. The default local CPH record can also supply the ID. All available IDs must agree. If the filename and problem page both include a title, their normalized titles are checked too. Missing or conflicting IDs leave the file out of the form. Check the CF status bar to see the detected ID.

## While solving

Switch to the Codeforces problem or submission page. The file appears on focus, including unsaved edits in a named file. Verify the attached filename, problem and compiler. Submit through Codeforces as usual.

- **Ctrl+Alt+F9** opens a problem in your default browser. For `4A.cpp` and `4/A.cpp` the ID is detected. If no ID is detected, enter it when prompted. Opening a page does not assign its ID to a file. This shortcut is optional.
- Click **CF** in the status bar to pause, change the folder or check your connection.
- Run **CF Attach: Disconnect and Remove Local Setup** before uninstalling.

## Privacy and limits

Only use this with a dedicated solutions folder. A focused, supported Codeforces form receives a UTF-8 file snapshot that the page can read before you click Submit. The extension itself makes no submission and does not read your login or cookies. It uses a local Windows named pipe and a bundled native helper. The folder, connection details and native messaging manifest live under `%LOCALAPPDATA%\CFAttach`. Setup registers the helper under the current Windows user. There is no HTTP server, telemetry or cloud sync of source code.

This is an unsigned build. It requires the browser companion and a local, trusted workspace. Only named local source files up to 256 KiB are eligible. A browser or Windows policy can restrict unpacked extensions or native messaging. The included setup guide covers diagnostics. This project is independent of Codeforces.
