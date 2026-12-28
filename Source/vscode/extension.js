'use strict';
const vscode = require('vscode');
const path = require('node:path');
const fs = require('node:fs');
const {execFile, spawn} = require('node:child_process');
const run = require('node:util').promisify(execFile);
const {HOST, ORIGIN, localPath, snapshot, problemHint, startPipe, readJSON, writeJSON} = require('./bridge');
const win = vscode.window;
const ws = vscode.workspace;
const origins = ['Google\\Chrome', 'Microsoft\\Edge', 'BraveSoftware\\Brave-Browser', 'Chromium'];
const keys = origins.map(root => 'HKCU\\Software\\' + root + '\\NativeMessagingHosts\\' + HOST);

function selfTest(exe) {
    return new Promise((resolve, reject) => {
        const proc = spawn(exe, [ORIGIN], {windowsHide:true, stdio:['pipe','pipe','ignore'], timeout:6000});
        const chunks = [];
        proc.on('error', reject);
        proc.stdin.on('error', reject);
        proc.stdout.on('data', buf => chunks.push(buf));
        proc.on('close', code => {
            try {
                const message = Buffer.concat(chunks);
                if (code !== 0 || message.length < 4 || message.readUInt32LE(0) !== message.length - 4) {
                    throw Error('The Windows helper did not return a valid reply. Check your installation.');
                }
                const reply = JSON.parse(message.subarray(4).toString());
                if (reply.state === 'offline' || !reply.state || reply.data) throw Error('Return to this VS Code window and try again.');
                resolve(reply);
            } catch (error) { reject(error); }
        });
        const data = Buffer.from('{"kind":"status"}');
        const prefix = Buffer.alloc(4);
        prefix.writeUInt32LE(data.length);
        proc.stdin.end(Buffer.concat([prefix,data]));
    });
}

async function activate(context) {
    const available = process.platform === 'win32' && !!process.env.LOCALAPPDATA;
    if (!available) {
        for (const {command} of context.extension.packageJSON.contributes.commands) {
            context.subscriptions.push(vscode.commands.registerCommand(command, () =>
                win.showWarningMessage('CF Attach requires Windows desktop VS Code and a 64-bit x86 PC.')));
        }
        return;
    }
    const base = path.join(process.env.LOCALAPPDATA, 'CFAttach');
    const configFile = path.join(base, 'settings.json');
    const markerFile = path.join(base, 'active.json');
    const manifestFile = path.join(base, HOST + '.json');
    const exe = context.asAbsolutePath('bin/cfattach.exe');
    const registry = path.join(process.env.SystemRoot, 'System32', 'reg.exe');
    const getConfig = () => readJSON(configFile);
    const current = () => win.activeTextEditor?.document;
    const fileState = attach => snapshot(current(), getConfig(), ws.isTrusted, attach);
    const status = win.createStatusBarItem('cfAttach', vscode.StatusBarAlignment.Right, 75);
    status.name = 'CF Attach';
    status.command = 'cfAttach.menu';
    context.subscriptions.push(status);
    let pipe;
    let starting;
    let later;
    let stopped = false;
    const reasons = {
        setup:'Choose your solutions folder', paused:'Sharing paused', outside:'Outside your solutions folder',
        empty:'The active file is empty or binary', noFile:'Open a saved source file',
        unsupported:'Choose a supported source file', large:'The file exceeds 256 KiB',
        untrusted:'Sharing is off in Restricted Mode'
    };
    function update() {
        const s = fileState(false);
        const problem = s.problemConflict ? 'Conflicting IDs' : s.problem || 'ID needed';
        const title = s.state === 'ready' ? s.name + ' • ' + problem + (s.dirty ? ' • edited' : '') +
            (s.problem ? '' : '\nAdd a leading comment such as // CF: 4A or use a contest-prefixed filename.') : reasons[s.state];
        status.text = s.state === 'ready' ? '$(paperclip) CF · ' + problem + (s.dirty ? ' •' : '') :
            (s.state === 'setup' ? '$(plug) CF Setup' : s.state === 'paused' ? '$(debug-pause) CF Paused' : '$(circle-slash) CF');
        status.tooltip = 'CF Attach  •  ' + title + '\nClick to manage the connection';
        status.show();
    }
    function owns() {
        return pipe && readJSON(markerFile)?.id === pipe.marker.id;
    }
    function publish() {
        if (pipe && getConfig() && !stopped) writeJSON(markerFile, pipe.marker);
    }
    function stop() {
        try { if (owns()) fs.rmSync(markerFile, {force:true}); } catch {}
        if (pipe) pipe.server.close();
        pipe = null;
    }
    async function ensurePipe() {
        if (!pipe) {
            starting ??= startPipe(attach => owns() ? fileState(attach) : {state:'offline'});
            try { pipe = await starting; }
            finally { starting = null; }
            if (stopped || !getConfig()) stop();
        }
    }
    function report(error) {
        win.showErrorMessage('CF Attach • ' + error.message);
    }
    async function focus() {
        if (!win.state.focused) return;
        update();
        if (!getConfig()) { stop(); return; }
        await ensurePipe();
        if (win.state.focused) publish();
    }
    function writeManifest() {
        writeJSON(manifestFile, {name:HOST,description:'CF Attach local editor bridge',
            path:exe,type:'stdio',allowed_origins:[ORIGIN]});
    }
    async function check(afterSetup = false) {
        if (!getConfig()) return setup();
        await ensurePipe();
        publish();
        const state = await selfTest(exe);
        const message = state.state === 'ready' ? (state.problem ? state.name + ' • ' + state.problem + '.' :
            state.problemConflict ? 'Resolve the conflicting problem IDs.' : 'Add the full problem ID, for example // CF: 4A.') : reasons[state.state] + '.';
        win.showInformationMessage('CF Attach • Local check passed. ' + message +
            (afterSetup ? ' In Brave, Chrome or Edge, load the Browser folder as an unpacked extension.' :
                ' Open the browser popup to check that end.'));
    }
    async function setup() {
        if (!ws.isTrusted) return win.showWarningMessage('CF Attach is disabled in Restricted Mode.');
        const initial = current()?.uri;
        const result = await win.showOpenDialog({
            title:'CF Attach • Choose your competitive programming folder',
            defaultUri:initial?.scheme==='file' ? vscode.Uri.file(path.dirname(initial.fsPath)) : undefined,
            canSelectFolders:true, canSelectFiles:false, canSelectMany:false, openLabel:'Use for Codeforces'
        });
        if (!result?.length) return;
        if (result[0].scheme !== 'file' || !localPath(result[0].fsPath)) throw Error('Choose a local folder.');
        const folder = fs.realpathSync.native(result[0].fsPath);
        if (!localPath(folder) || path.parse(folder).root === folder) throw Error('Choose a local solutions folder inside your drive.');
        const choice = await win.showInformationMessage('Enable CF Attach for this folder?', {
            modal:true, detail:folder + '\n\nThe Codeforces upload field can receive the active source file, including unsaved edits, from this folder and its subfolders. The page can read it before you submit.\n\nSetup registers the local helper for your Windows user. No administrator rights are needed.'
        }, 'Enable');
        if (choice !== 'Enable') return;
        fs.mkdirSync(base, {recursive:true,mode:0o700});
        writeManifest();
        for (const key of keys) {
            await run(registry, ['add', key, '/ve', '/t','REG_SZ','/d',manifestFile,'/f'], {windowsHide:true});
        }
        writeJSON(configFile,{folder,paused:false});
        update();
        await check(true);
    }
    async function disconnect() {
        const answer = await win.showWarningMessage('Remove CF Attach settings and the browser registrations for this Windows user?',
            {modal:true,detail:'Your solutions and the two installed extensions stay in place.'}, 'Remove setup');
        if (answer !== 'Remove setup') return;
        fs.rmSync(configFile,{force:true});
        stop();
        const failures = [];
        for (const key of keys) {
            try {
                await run(registry,['query',key,'/ve'],{windowsHide:true});
            } catch { continue; }
            try { await run(registry,['delete',key,'/f'],{windowsHide:true}); }
            catch { failures.push(key); }
        }
        for (const file of [markerFile, manifestFile]) fs.rmSync(file,{force:true});
        try { fs.rmdirSync(base); } catch {}
        update();
        if (failures.length) throw Error('Sharing is off. Could not remove ' + failures.join(', '));
        win.showInformationMessage('CF Attach is disconnected. You can now remove both extensions.');
    }
    async function openProblem() {
        const snapshot = fileState(false);
        const suggested = snapshot.problem || (snapshot.state !== 'ready' && current()?.uri.scheme === 'file' ? problemHint(current().uri.fsPath) : '');
        const id = suggested || await win.showInputBox({
            title:'CF Attach • Open Codeforces problem',prompt:'Enter a contest number and problem index',
            placeHolder:'4A or 1234B2', validateInput:input => /^[1-9]\d{0,5}[a-z]\d?$/i.test(input.trim()) ? null : 'Example: 4A'
        });
        if (!id) return;
        const [,contest,index] = id.trim().toUpperCase().match(/^(\d+)([A-Z]\d?)$/);
        const type = Number(contest) >= 100000 ? 'gym' : 'contest';
        await vscode.env.openExternal(vscode.Uri.parse('https://codeforces.com/' + type + '/' + contest + '/problem/' + index));
    }
    async function menu() {
        const config = getConfig();
        if (!config) return setup();
        const options = [
            {label:'$(link-external) Open problem',description:'Ctrl+Alt+F9',fn:openProblem},
            {label:config.paused ? '$(play) Resume sharing' : '$(debug-pause) Pause sharing',fn:async()=>{
                if (!getConfig()) return;
                writeJSON(configFile,{...getConfig(),paused:!config.paused});
                await focus();
            }},
            {label:'$(pulse) Check connection',fn:()=>check()},
            {label:'$(folder-opened) Change folder or repair setup',description:config.folder,fn:setup},
            {label:'$(unplug) Disconnect and remove setup',fn:disconnect}
        ];
        const item = await win.showQuickPick(options, {title:'CF Attach', placeHolder:'Manage your local Codeforces connection'});
        if (item) await item.fn();
    }
    for (const [name, handler] of Object.entries({setup, menu, check:()=>check(), openProblem, disconnect})) {
        context.subscriptions.push(vscode.commands.registerCommand('cfAttach.' + name, () => handler().catch(report)));
    }
    context.subscriptions.push(
        win.onDidChangeWindowState(s => { if (s.focused) focus().catch(report); }),
        win.onDidChangeActiveTextEditor(update),
        ws.onDidGrantWorkspaceTrust(update),
        ws.onDidSaveTextDocument(update),
        ws.onDidChangeTextDocument(event => {
            if (event.document !== current()) return;
            clearTimeout(later);
            later = setTimeout(update,200);
        }),
        {dispose(){ stopped = true; clearTimeout(later); stop(); }}
    );
    update();
    if (getConfig()) {
        try {
            if (readJSON(manifestFile)?.path !== exe) writeManifest();
            await ensurePipe();
            if (win.state.focused) publish();
        } catch(error) { report(error); }
    }
}
module.exports = {activate};
