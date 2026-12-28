<p align="center">
  <img src="Browser/icon-128.png" width="74" height="74" alt="">
</p>

<h1 align="center">CF Attach</h1>

<p align="center">
  <strong>Open a solution in VS Code. Switch to Codeforces. Click Submit.</strong><br>
  Windows x64 · VS Code Desktop · Brave, Chrome and Edge
</p>

CF Attach fills the **Choose file** field on Codeforces with your active VS Code solution. You review the filename, problem and compiler, then submit the solution yourself.

Every automatic attachment needs the **contest ID and problem index**. For example, [1B · Spreadsheets](https://codeforces.com/contest/1/problem/B) and [4B · Before an Exam](https://codeforces.com/contest/4/problem/B) share the letter B. CF Attach keeps them separate.

| Active file on the 4B page | What happens |
| --- | --- |
| `4B.cpp` or `4B_Before_an_Exam.cpp` | The file is attached. A green check shows **4B**. |
| `1B.cpp` | **File 1B ≠ 4B** appears. The field stays empty and Submit is disabled. |
| `4B_Spreadsheets.cpp` | The page title and filename disagree. The file is blocked. |
| `B_Before_an_Exam.cpp` with no other information | The contest ID is missing. Supply it using one of the methods below. |

## Installation

You need **Windows 10 or 11 x64**, **VS Code Desktop 1.85 or newer**, and a recent version of **Brave, Chrome or Edge**. The package includes the Windows helper. You can install it without Node.js, Go or administrator access.

### 1. Download and extract the project

On the GitHub repository page, click **Code → Download ZIP**. In File Explorer, right-click the ZIP and choose **Extract All**. Keep the extracted folder somewhere permanent. The browser loads its extension directly from there.

Open the folder containing `START-HERE.html`. You can double-click that guide for an interactive walkthrough, or follow the steps below.

| When prompted | What to select | Example |
| --- | --- | --- |
| VS Code asks for an extension | The **VSIX file** next to this guide | `CF-Attach.vsix` |
| CF Attach asks for your solutions | **Your own folder** containing the code you write | `D:\Codeforces\Solutions` |
| Your browser asks for an unpacked extension | The **Browser folder** next to this guide | `Browser` containing `manifest.json` |

> [!IMPORTANT]
> This is an unsigned extension with a bundled Windows executable. Review the [source and build instructions](Source/BUILD.md) before installing. Use a dedicated solutions folder. Once a file is attached, the Codeforces page can read its contents, including unsaved edits, **before you click Submit**.

### 2. Install the VS Code extension

1. Open VS Code and press **Ctrl+Shift+P**.
2. Run **Extensions: Install from VSIX...**.
3. Select **CF-Attach.vsix** from the extracted folder. Reload VS Code if prompted.

### 3. Choose your solutions folder

1. Open the local folder where you write Codeforces solutions in VS Code. Use a workspace you trust.
2. Press **Ctrl+Shift+P** and run **CF Attach: Set Up**.
3. Choose your solutions folder and click **Use for Codeforces**, then **Enable**. For example, if your file is `D:\Codeforces\Solutions\4B.cpp`, select `D:\Codeforces\Solutions`.
4. Wait for **Local check passed**. Subfolders are included.

### 4. Install the browser companion

Paste the address for your browser into its address bar and press Enter.

| Brave | Chrome | Edge |
| --- | --- | --- |
| `brave://extensions` | `chrome://extensions` | `edge://extensions` |

1. Turn on **Developer mode** and click **Load unpacked**.
2. Navigate to the extracted project's **Browser** folder. When you see `manifest.json`, click **Select Folder**. Leave the individual files alone.
3. Open **CF Attach** from the browser's Extensions menu. Pin it if you want quick access.
4. Refresh any Codeforces tabs that are already open.

### 5. Test without submitting

1. Open a nonempty file named `4B.cpp` in your approved folder. A comment such as `// Connection test` is enough.
2. Open the browser extension popup. It should show **Ready in VS Code** and `4B.cpp`.
3. Sign in to Codeforces and open [problem 4B](https://codeforces.com/contest/4/problem/B). If the sidebar has no upload form, use the contest's **Submit Code** tab and choose **B**.
4. Check that `4B.cpp` appears beside **Choose file** with a green check. **Stop here.** There is no need to submit the test file.

## Using CF Attach

- **Switch files** by focusing another solution in VS Code and returning to the form. The circular arrow refreshes the file. The × detaches it for that page.
- **Open a problem** with **Ctrl+Alt+F9** in VS Code. Names such as `4B.cpp` and `4/B.cpp` supply the problem ID. Otherwise, enter the ID when prompted.
- **Choose the compiler** yourself or leave **Match compiler** on. A compatible selection stays in place. Review it before submitting.
- **Pause sharing** from the CF item in the VS Code status bar, or switch off **Auto-attach** in the browser popup.

### How to identify your solution

Take both parts from the Codeforces URL. In `/contest/4/problem/B`, the contest ID is **4** and the index is **B**. Use the ID in the URL even when the displayed round number is different.

| Method | Example for 4B |
| --- | --- |
| Filename | `4B.cpp` or `4B_Before_an_Exam.cpp` |
| Immediate parent folder | `4/B_Before_an_Exam.cpp` |
| First comment in the source | `// CF: 4B` |
| Problem URL in a leading comment | `// URL: https://codeforces.com/contest/4/problem/B` |
| Competitive Programming Helper (optional) | The active file's matching local `.cph` record contains the Codeforces problem URL. |

If you use `main.cpp`, keep the ID comment current when you change problems. If several sources provide IDs, they must agree. A bare letter or title alone cannot establish the contest. The extension will leave the file out of the form until it has a full ID for both sides.

When the filename includes a title and Codeforces displays one, the extension also compares their full text after normalizing case, punctuation and spacing. For a translated title or a custom filename suffix, use just the ID as the filename, e.g. `4B.cpp`. A green check confirms matching identifiers. It cannot verify what the code solves.

For manual file selection with Auto-attach enabled, include the ID in the filename or a leading comment. Browsers do not provide the parent folder or CPH record for a manually picked file. Turn off Auto-attach to use Codeforces independently.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The popup says **Finish setup** or **VS Code offline** | Keep VS Code open. Run **CF Attach: Check Connection**. If needed, run **CF Attach: Set Up** again. |
| The browser cannot load the extension | Choose the folder that directly contains `manifest.json`. Keep that folder in place after installation. |
| The popup shows a filename but the field is empty | Sign in, refresh the Codeforces tab and confirm that the page has a visible file picker. Existing website editor text and manually selected files take priority. |
| The file is outside the approved folder | Open a named, nonempty local source file under that folder. Untitled documents, remote editors and files over 256 KiB are excluded. |
| **File ID missing** | Add the actual ID, e.g. `// CF: 4B`, at the top of your solution. Switch back to Codeforces. |
| **Conflicting file IDs** | Check the filename, parent folder, leading comments and saved CPH URL. Resolve any disagreement. |
| **Title mismatch** or different IDs | Open the correct file or switch to the matching Codeforces problem. Check the full title and ID before you submit. |
| A managed device blocks installation | Keep the device protections enabled and use the normal Codeforces file picker. |

## Privacy and removal

The VS Code extension can read the URL from the matching local CPH record. It sends the derived ID to the browser without the record’s tests or local paths. The browser talks to VS Code through a local Windows helper and a named pipe. CF Attach runs no web server, collects no telemetry and needs no Codeforces password or API key. It sends the browser a UTF-8 snapshot of your active solution without overwriting your file. Codeforces controls what happens on its page.

To uninstall, first run **CF Attach: Disconnect and Remove Local Setup** in VS Code. Then remove the VS Code extension and browser companion. You can delete the extracted project folder. Your solutions stay in place.

## Development

See [build instructions and tests](Source/BUILD.md), the [VS Code extension](Source/vscode/), the [Windows helper](Source/host/) and the [browser companion](Browser/).

[MIT license](LICENSE) · Independent project, unaffiliated with Codeforces.
