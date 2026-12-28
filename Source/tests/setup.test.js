'use strict';
// Exercise the VS Code entry point with a test-only editor and simulated Windows APIs.
// The real Windows setup performs a separate check against the packaged native process.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {PassThrough} = require('node:stream');
const path = require('node:path');
const vm = require('node:vm');
const fs = require('node:fs');
const os = require('node:os');
const bridge = require('../vscode/bridge');

test('activation, setup, local status check, pause, shortcut and removal',async t=>{
    const work = fs.mkdtempSync(path.join(os.tmpdir(),'cfattach-'));
    t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
    const folder = path.join(work,'solutions');
    fs.mkdirSync(folder);
    const file=path.join(folder,'4A.cpp');
    fs.writeFileSync(file,'int main(){}');
    const doc={uri:{scheme:'file',fsPath:file},getText:()=>'int main(){}'};
    const events=()=>({dispose(){}});
    const commands={}, registrations=new Set(), errors=[], info=[], opened=[];
    let pipe, closed=false;
    const status={show(){}};
    const vscode = {
        commands:{registerCommand:(name,fn)=>{commands[name]=fn; return events()}},
        workspace:{isTrusted:true,onDidGrantWorkspaceTrust:events,onDidSaveTextDocument:events,onDidChangeTextDocument:events},
        window:{activeTextEditor:{document:doc},state:{focused:true},createStatusBarItem:()=>status,
            onDidChangeWindowState:events,onDidChangeActiveTextEditor:events,
            showOpenDialog:async()=>[{scheme:'file',fsPath:folder}],
            showInformationMessage:async (message,_,accept)=>{info.push(message);return accept},
            showWarningMessage:async (_,options,accept)=>accept,
            showErrorMessage:m=>errors.push(m),showQuickPick:async entries=>entries[1]},
        StatusBarAlignment:{Right:2},Uri:{file:x=>x,parse:x=>x},env:{openExternal:async url=>opened.push(url)}
    };
    const child = {
        execFile(_exe,args,opts,cb){
            if(args[0]==='add') registrations.add(args[1]);
            if(args[0]==='delete') registrations.delete(args[1]);
            cb(null,'');
        },
        spawn(exe,args){
            assert.equal(args[0],bridge.ORIGIN);
            assert.ok(exe.endsWith('bin/cfattach.exe'));
            const p=new EventEmitter();
            p.stdout=new PassThrough();
            p.stdin=new PassThrough();
            p.stdin.on('data',chunk=>{
                assert.equal(chunk.readUInt32LE(0),chunk.length-4);
                assert.equal(JSON.parse(chunk.subarray(4)).kind,'status');
                const body=Buffer.from(JSON.stringify(pipe(false)));
                const length=Buffer.alloc(4);
                length.writeUInt32LE(body.length);
                p.stdout.write(Buffer.concat([length,body]));
                queueMicrotask(()=>p.emit('close',0));
            });
            return p;
        }
    };
    const context={
        process:{platform:'win32',env:{LOCALAPPDATA:work,SystemRoot:'test'}},
        Buffer,clearTimeout,setTimeout,module:{exports:{}},require:id=>{
            if(id==='vscode')return vscode;
            if(id==='node:child_process')return child;
            if(id==='./bridge')return {...bridge,startPipe:async fn=>{
                pipe=fn;return {server:{close(){closed=true}},marker:{id:'test',token:'test'}};
            }};
            return require(id);
        }
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../vscode/extension.js'),'utf8'),context);
    await context.module.exports.activate({asAbsolutePath:x=>x,subscriptions:[]});
    assert.match(status.text,/Setup/);
    await commands['cfAttach.setup']();
    assert.deepEqual(errors,[]);
    assert.ok(info.some(text=>text.includes('Local check passed')));
    const manifest=bridge.readJSON(path.join(work,'CFAttach',bridge.HOST+'.json'));
    assert.deepEqual(manifest.allowed_origins,[bridge.ORIGIN]);
    assert.equal(registrations.size,4);
    assert.ok([...registrations].every(key=>key.startsWith('HKCU\\Software\\') && key.endsWith(bridge.HOST)));
    assert.equal(pipe(true).name,'4A.cpp');
    await commands['cfAttach.menu']();
    assert.equal(pipe(true).state,'paused');
    await commands['cfAttach.openProblem']();
    assert.deepEqual(opened,['https://codeforces.com/contest/4/problem/A']);
    await commands['cfAttach.disconnect']();
    assert.deepEqual(errors,[]);
    assert.equal(registrations.size,0);
    assert.ok(closed);
    assert.equal(fs.existsSync(path.join(work,'CFAttach')),false);
    assert.equal(fs.readFileSync(file,'utf8'),'int main(){}');
});
