'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const {createHash} = require('node:crypto');
const {EventEmitter} = require('node:events');
const bridge = require('../vscode/bridge');
const browser = path.resolve(__dirname,'../../Browser');
const read = file => fs.readFileSync(path.join(browser,file),'utf8');
const web = {URL};
vm.runInNewContext(read('identity.js'),web);
vm.runInNewContext(read('rules.js'),web);

function example(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(),'cfattach-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const folder = path.join(dir,'solves');
    const name = path.join(folder,'42B2.cpp');
    fs.mkdirSync(folder);
    fs.writeFileSync(name,'saved version');
    const text = 'int main(){ /* असम · 例 */ }\r\n';
    const doc = {uri:{scheme:'file',fsPath:name},isDirty:true,getText:()=>text};
    return {doc, text, folder, dir};
}

test('editor snapshot uses current UTF-8 buffer, withholds code on status and never writes the file', t => {
    const {doc,text,folder} = example(t);
    const data = bridge.snapshot(doc,{folder},true,true);
    assert.equal(data.problem,'42B2');
    assert.equal(data.dirty,true);
    assert.equal(Buffer.from(data.data,'base64').toString(),text);
    assert.equal(data.bytes,Buffer.byteLength(text));
    assert.ok(!JSON.stringify(data).includes(folder));
    assert.ok(!Object.hasOwn(bridge.snapshot(doc,{folder},true,false),'data'));
    assert.equal(fs.readFileSync(doc.uri.fsPath,'utf8'),'saved version');
});
test('unsafe and unsupported file states never include code',t=>{
    const {doc,folder,dir} = example(t);
    const deny = (expect,doc,config={folder},trust=true) => assert.deepEqual(bridge.snapshot(doc,config,trust,true),{state:expect});
    deny('untrusted',doc,{folder},false);
    deny('paused',doc,{folder,paused:true});
    deny('noFile',{...doc,isUntitled:true});
    deny('noFile',{...doc,uri:{scheme:'vscode-remote',fsPath:doc.uri.fsPath}});
    deny('outside',doc,{folder:folder.slice(0,-1)});
    deny('large',{...doc,getText:()=> 'a'.repeat(262145)});
    deny('empty',{...doc,getText:()=> '   '});
    deny('unsupported',{...doc,uri:{scheme:'file',fsPath:path.join(folder,'.env')}});
    const target = path.join(dir,'outside.cpp');
    fs.writeFileSync(target,'unrelated');
    const link = path.join(folder,'link.cpp');
    try { fs.symlinkSync(target,link); } catch(e) { if (e.code==='EPERM') return; throw e; }
    deny('outside',{...doc,uri:{scheme:'file',fsPath:link}});
});
test('handle names used for contest solutions conservatively',()=>{
    for (const [name,expected] of [['A.cpp',''],['main.cpp',''],['4A.cpp','4A'],['CF-1234_E2.py','1234E2'],['2024/A.cpp','2024A'],['4A-slow.cpp','4A']]) {
        assert.equal(bridge.problemHint(name),expected);
    }
});
test('native pipe accepts only an exact token and allowed command, including split writes',()=>{
    class Client extends EventEmitter { setTimeout(){} destroy(){this.closed=true} end(data){this.response=data} }
    const id='b'.repeat(64);
    const run = line => {
        const client = new Client();
        bridge.accept(client,id,attach=>({attach}));
        client.emit('data',Buffer.from(line.slice(0,9)));
        client.emit('data',Buffer.from(line.slice(9)));
        return client;
    };
    for(const kind of ['attach','status']){
        const data=run(id+' '+kind+'\n').response;
        assert.equal(data.readUInt32LE(0),data.length-4);
        assert.deepEqual(JSON.parse(data.subarray(4)),{attach:kind==='attach'});
    }
    for(const line of ['x'.repeat(64)+' attach\n',id+' files!\n',id+' attach\nother',id+' status \n']) {
        const client=run(line);
        assert.ok(client.closed && !client.response);
    }
});
test('manifest ID, host registration and worker destination agree',()=>{
    const manifest=JSON.parse(read('manifest.json'));
    const id=createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex').slice(0,32)
        .replace(/./g,x=>String.fromCharCode(97+parseInt(x,16)));
    assert.equal(bridge.ORIGIN,'chrome-extension://'+id+'/');
    assert.ok(fs.readFileSync(path.resolve(__dirname,'../host/main.go'),'utf8').includes(bridge.ORIGIN));
    assert.ok(read('worker.js').includes(bridge.HOST));
    assert.deepEqual(manifest.permissions,['nativeMessaging','storage']);
    assert.equal(manifest.host_permissions,undefined);
    for(const file of [...manifest.content_scripts[0].js,manifest.background.service_worker,manifest.action.default_popup,...Object.values(manifest.icons)]) {
        assert.ok(fs.existsSync(path.join(browser,file)));
    }
});
test('only supported top-level Codeforces routes qualify',()=>{
    for(const route of ['/problemset/problem/4/A','/contest/4/problem/A','/problemset/submit','/contest/4/submit/A','/gym/104001/submit','/group/AbCD/contest/341111/problem/C1','/edu/course/2/lesson/4/1/practice/contest/123456/problem/A']) {
        assert.ok(web.CFA.eligible('https://codeforces.com'+route+'?locale=en'));
    }
    for(const bad of ['https://codeforces.com/blog/entry/123','https://codeforces.com.example/contest/4/submit','http://codeforces.com/contest/4/submit','https://example.com/problemset/submit','https://codeforces.com/profile/abc']) {
        assert.equal(web.CFA.eligible(bad),false);
    }
});
test('worker rejects other origins, frames, hidden tabs and unsupported requests',async()=>{
    let respond;
    let focused=true, enabled=true;
    let count=0;
    const worker={URL,importScripts(){},CFA:web.CFA,
        chrome:{windows:{get:async()=>({focused})},storage:{local:{get:async()=>({enabled})}},
        runtime:{id:'demo',getURL:name=>'chrome-extension://demo/'+name,onMessage:{addListener:fn=>respond=fn},sendNativeMessage:async()=>{count++;return {state:'ready',data:'hello'}}}}};
    vm.runInNewContext(read('worker.js'),worker);
    const sender={id:'demo',url:'https://codeforces.com/contest/4/submit',origin:'https://codeforces.com',tab:{active:true},frameId:0};
    const ask=(overrides,kind='attach')=>new Promise(done=>respond({kind},{...sender,...overrides},done));
    for(const overrides of [{frameId:1},{origin:'https://example.com'},{id:'another'},{tab:{active:false}},{url:'https://codeforces.com/'}]){
        assert.ok(!(await ask(overrides)).data);
    }
    assert.ok(!(await ask({},'any')).data);
    focused=false;
    assert.ok(!(await ask({})).data);
    focused=true;enabled=false;
    assert.ok(!(await ask({})).data);
    assert.equal(count,0);
    enabled=true;
    assert.equal((await ask({})).data,'hello');
    assert.equal((await ask({url:'chrome-extension://demo/popup.html'},'status')).data,undefined);
    assert.equal(count,2);
});

test('recognizes complete indices and contest-prefixed solution names without guessing from arbitrary words',()=>{
    for(const [name,expect] of [
        ['D_Separate_Lily_Pads.cpp','D'],['D.cpp','D'],['d1.cpp','D1'],['D2 - Hard version.cpp','D2'],
        ['C. Fish and Cat.cpp','C'],['C-Hello.java','C'],['CF_2100_D_name.py','2100D'],
        ['2100D1_easy.cpp','2100D1'],['2199_C_Fish_and_Cat.cpp','2199C'],['main.cpp',''],
        ['data.cpp',''],['Dijkstra.cpp',''],['DP.cpp',''],['solution_d.cpp','']
    ]){
        const parsed=web.CFA.solution({name});
        assert.equal(parsed?parsed.contest+parsed.index:'',expect,name);
    }
});
test('partial and exact IDs keep different contests and split problem indices separate',()=>{
    const check=(f,c,i)=>web.CFA.compare(web.CFA.solution({name:f}),{contest:c,index:i});
    assert.ok(check('D_Separate_Lily_Pads.cpp','2199','C').blocked);
    assert.ok(check('D_Separate_Lily_Pads.cpp','2199','D').blocked);
    assert.ok(check('2199D_Separate_Lily_Pads.cpp','2199','D').verified);
    assert.ok(check('E1.cpp','4','E2').blocked);
    assert.ok(check('E.cpp','4','E2').blocked);
    assert.ok(check('1234C_Name.cpp','1235','C').blocked);
    assert.ok(!check('main.cpp','9','C').verified);
    assert.equal(web.CFA.solution({name:'main.cpp'},'// Problem: D. Separate Lily Pads').index,'D');
    assert.equal(web.CFA.solution({name:'main.cpp'},'int main(){} // Problem: D. Foo'),null);
});
test('resolves problem pages and submit form choices even when only an index is known',()=>{
    for(const [route,fields,expected] of [
        ['/contest/1234/problem/C',{},'1234C'],['/problemset/problem/1234/C',{},'1234C'],
        ['/group/A/contest/123456/problem/D2',{},'123456D2'],['/gym/123456/submit/C',{},'123456C'],
        ['/contest/1234/submit?submittedProblemIndex=D',{submittedProblemIndex:'C'},'1234C'],
        ['/problemset/submit',{submittedProblemIndex:'1234C'},'1234C'],
        ['/problemset/submit',{problemIndex:'C'},'C'],['/contest/1234/submit?problemIndex=D2',{},'1234D2'],
        ['/problemset/submit/1234/C',{},'1234C']
    ]){
        const url='https://codeforces.com'+route;
        const form={querySelector:s=>{const k=s.split('"')[1];return k in fields ? {value:fields[k]} : null}};
        const result=web.CFA.target(url,form);
        assert.ok(web.CFA.eligible(url),url);
        assert.equal(result.contest+result.index,expected,url);
    }
});

test('the browser and VS Code use the same parser and version',()=>{
    assert.equal(read('identity.js'),fs.readFileSync(path.resolve(__dirname,'../vscode/identity.js'),'utf8'));
    assert.equal(JSON.parse(read('manifest.json')).version,require('../vscode/package.json').version);
});
test('a letter or even a matching title without a contest is never sufficient',()=>{
    const target={contest:'4',index:'B',title:'Before an Exam'};
    for(const name of ['B.cpp','B_Before_an_Exam.cpp','main.cpp','1B_Before_an_Exam.cpp','4B1.cpp','4B_Spreadsheets.cpp']){
        assert.ok(web.CFA.compare(web.CFA.solution({name}),target).blocked,name);
    }
    for(const name of ['4B.cpp','CF_4_B_Before_an_Exam.cpp','4B.Before-an-Exam.py']){
        assert.ok(web.CFA.compare(web.CFA.solution({name}),target).verified,name);
    }
    const id=web.CFA.solution({name:'4B.cpp'});
    assert.ok(web.CFA.compare(id,{index:'B',contest:''}).blocked);
    assert.ok(web.CFA.compare(id,{index:'',contest:'4'}).blocked);
});
test('headers, conflicting clues, and numeric parent folders',t=>{
    const {folder,doc}=example(t);
    const dir=path.join(folder,'4');
    fs.mkdirSync(dir);
    doc.uri.fsPath=path.join(dir,'B_Before_an_Exam.cpp');
    fs.writeFileSync(doc.uri.fsPath,'saved version');
    const state=()=>bridge.snapshot(doc,{folder},true,false);
    assert.equal(state().problem,'4B');
    doc.getText=()=> '// CF: 1B\nint main(){}';
    assert.equal(state().problem,'');
    assert.ok(state().problemConflict);
    doc.getText=()=> '/*\n * Problem: B. Before an Exam\n * URL: https://codeforces.com/problemset/problem/4/B\n */\nint main(){}';
    assert.equal(state().problem,'4B');
    for (const text of ['// CF: 4B\n// CF: 1B','// Problem: B. Another title','// CF: 4C']) {
        assert.ok(web.CFA.solution({name:'4B_Before_an_Exam.cpp'},text).conflict,text);
    }
    assert.equal(web.CFA.full(web.CFA.solution({name:'main.cpp'},'// CF: 4B\nint main(){}')),'4B');
    assert.equal(web.CFA.full(web.CFA.solution({name:'B.cpp'},'// URL: https://codeforces.com.example/contest/4/problem/B')),'');
});
test('CPH metadata supplies only the exact local file’s Codeforces ID, without paths or test cases',t=>{
    const {folder,doc}=example(t);
    const file=path.join(folder,'B_Before_an_Exam.cpp');
    doc.uri.fsPath=file;
    fs.writeFileSync(file,'local buffer');
    const dir=path.join(folder,'.cph');
    fs.mkdirSync(dir);
    const hash=createHash('md5').update(file).digest('hex');
    const record=path.join(dir,'.'+path.basename(file)+'_'+hash+'.prob');
    const write=details=>fs.writeFileSync(record,JSON.stringify({url:'https://codeforces.com/contest/4/problem/B',srcPath:file,tests:[{input:'sample-never-send'}],...details}));
    const read=()=>bridge.snapshot(doc,{folder},true,true);
    write({});
    const result=read();
    assert.equal(result.problem,'4B');
    for(const privateValue of [folder,'sample-never-send','https://']) assert.ok(!JSON.stringify(result).includes(privateValue));
    assert.ok(web.CFA.compare(web.CFA.solution(result),{contest:'1',index:'B'}).blocked);
    write({url:'https://codeforces.com/problemset/problem/4/C'});
    assert.equal(read().problemConflict,true);
    for(const invalid of [{srcPath:path.join(folder,'other.cpp')},{url:'https://example.org/contest/4/problem/B'},{local:true}]){
        write(invalid);assert.equal(read().problem,'');
    }
    fs.writeFileSync(record,'malformed');
    assert.equal(read().problem,'');
});

