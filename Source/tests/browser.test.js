'use strict';
// No live Codeforces requests. Chromium runs the shipping content scripts on a routed local fixture.
const {chromium} = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {test,before,after} = require('node:test');
const root = path.resolve(__dirname,'../../Browser');
const source = '/* नमस्ते */\r\n#include <iostream>\r\nint main() { return 0; }\r\n';
const fixture = '<!doctype html><html><head><meta charset="utf-8"><style>body{margin:20px;font:14px Arial;width:235px}select, input{max-width:100%;margin:6px 0;}label{display:block}form{padding:10px;border:1px solid #bbb}textarea{max-width:100%}</style></head>'+
    '<body><form class="submit-form" method="post" enctype="multipart/form-data" action="/contest/4/submit">'+
    '<input type="hidden" name="action" value="submitSolutionFormSubmitted">'+
    '<select name="submittedProblemIndex"><option value="A">A</option><option value="B">B</option></select>'+
    '<select name="programTypeId"><option>Python 3</option><option>GNU G++17</option><option>GNU G++20 13.2</option></select>'+
    '<textarea name="source"></textarea><label>Choose file</label><input type="file" name="sourceFile"><input type="submit" value="Submit"></form></body></html>';
let browser;
before(async()=>{
    browser=await chromium.launch({headless:true,executablePath:process.env.CF_CHROMIUM||undefined,args:['--disable-gpu']});
});
after(async()=>browser?.close());
const data = {state:'ready',name:'4A.cpp',problem:'4A',extension:'cpp',bytes:Buffer.byteLength(source),data:Buffer.from(source).toString('base64'),dirty:true,autoLanguage:true};
async function pageFor(t, url='https://codeforces.com/contest/4/problem/A',html=fixture,config={}) {
    const page=await browser.newPage({viewport:{width:520,height:420}});
    t.after(()=>page.close());
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    t.after(()=>assert.deepEqual(errors,[]));
    await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}));
    await page.goto(url);
    await page.evaluate(({data,config})=>{
        window.test = {data,calls:0,submits:0,delay:0,...config};
        // The harness exposes the shadow root only to inspect the rendered controls.
        const attach = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function() { return attach.call(this,{mode:'open'}); };
        window.chrome ??= {};
        window.chrome.runtime = {sendMessage:async message=>{
            test.calls++;
            if (message.kind !== 'attach') throw Error('unexpected message');
            const copy=structuredClone(test.data);
            if (test.delay) await new Promise(done=>setTimeout(done,test.delay));
            return copy;
        }};
        window.chrome.storage = {onChanged:{addListener:fn=>test.storage=fn}};
        document.addEventListener('submit',e=>{
            e.preventDefault();
            test.submits++;
            test.post = new FormData(e.target).get('sourceFile');
        });
    },{data,config});
    for (const file of ['identity.js','rules.js','content.js']) await page.addScriptTag({path:path.join(root,file)});
    return page;
}
const state = (page,key) => page.locator('[data-cf-attach="'+key+'"]').waitFor({timeout:2000});
const file = page => page.locator('input[type=file]').evaluate(e=>e.files[0]?.name || '');
const blur = page => page.evaluate(()=>window.dispatchEvent(new Event('blur')));
const focus = page => page.evaluate(()=>window.dispatchEvent(new Event('focus')));
test('native multipart file has correct bytes and requires a manual click',async t=>{
    const p=await pageFor(t);
    await state(p,'ready');
    assert.equal(await file(p),'4A.cpp');
    assert.equal(await p.locator('[name=programTypeId]').inputValue(),'GNU G++20 13.2');
    assert.match(await p.locator('.info').textContent(),/Unsaved edits/);
    assert.equal(await p.evaluate(()=>test.submits),0);
    if (process.env.CF_SHOTS) await p.screenshot({path:path.join(process.env.CF_SHOTS,'form.png')});
    await p.locator('[type=submit]').click();
    assert.equal(await p.evaluate(()=>test.submits),1);
    assert.equal(await p.evaluate(()=>test.post.text()),source);
});
test('switching tabs replaces source and keeps compatible compiler on refresh',async t=>{
    const p=await pageFor(t,undefined,fixture.replace('<option>GNU G++17','<option selected>GNU G++17'));
    await state(p,'ready');
    assert.equal(await p.locator('[name=programTypeId]').inputValue(),'GNU G++17');
    await blur(p);
    assert.equal(await file(p),'');
    await p.evaluate(()=>{test.data.name='main.cpp';test.data.problem='4A'});
    await focus(p);
    await state(p,'ready');
    assert.equal(await file(p),'main.cpp');
    await p.locator('.remove').click();
    await blur(p);await focus(p);await p.waitForTimeout(80);
    assert.equal(await file(p),'');
    await p.locator('.refresh').click();
    await state(p,'ready');
});
test('manual selection and editor content take precedence',async t=>{
    const p=await pageFor(t,undefined,fixture.replace('></textarea>','>already typed</textarea>'));
    await state(p,'editor');
    assert.equal(await p.evaluate(()=>test.calls),0);
    await p.locator('textarea').fill('');
    await state(p,'ready');
    await p.locator('textarea').fill('manual solution');
    await state(p,'editor');
    assert.equal(await file(p),'');
    await p.locator('[type=file]').setInputFiles({name:'mine.cpp',mimeType:'text/plain',buffer:Buffer.from('manual')});
    await blur(p);await focus(p);await p.waitForTimeout(80);
    assert.equal(await file(p),'mine.cpp');
});
test('known mismatch blocks submit until the dropdown matches again',async t=>{
    const p=await pageFor(t,'https://codeforces.com/contest/4/submit');
    await state(p,'ready');
    await p.selectOption('[name=submittedProblemIndex]','B');
    await state(p,'mismatch');
    assert.ok(await p.locator('[type=submit]').isDisabled());
    await p.evaluate(()=>document.forms[0].requestSubmit());
    assert.equal(await p.evaluate(()=>test.submits),0);
    assert.equal(await file(p),'');
    assert.equal(await p.locator('.accept').count(),0);
    await p.selectOption('[name=submittedProblemIndex]','A');
    await state(p,'ready');
    assert.ok(await p.locator('[type=submit]').isEnabled());
    assert.equal(await file(p),'4A.cpp');
});
test('slow reply after blur cannot put an old solution in the form',async t=>{
    const p=await pageFor(t,undefined,fixture,{delay:150});
    await state(p,'waiting');
    await blur(p);
    await p.waitForTimeout(200);
    assert.equal(await file(p),'');
    await p.evaluate(()=>{test.data={state:'outside'};test.delay=0});
    await focus(p);await state(p,'outside');
    assert.equal(await file(p),'');
});
test('no injection into a foreign action, private groups are supported when safe',async t=>{
    const p=await pageFor(t,'https://codeforces.com/group/abc/contest/4/problem/A',fixture.replace('action="/','action="https://example.org/'));
    assert.equal(await p.evaluate(()=>test.calls),0);
    await p.evaluate(()=>{document.forms[0].setAttribute('action','/group/abc/contest/4/submit');});
    await state(p,'ready');
    assert.equal(await file(p),'4A.cpp');
});
test('disabled companion clears its attachment and recovers when enabled',async t=>{
    const p=await pageFor(t);
    await state(p,'ready');
    await p.evaluate(()=>{test.data={state:'disabled'};test.storage({enabled:{newValue:false}},'local');});
    await state(p,'disabled');assert.equal(await file(p),'');
    await p.evaluate(d=>{test.data=d;test.storage({enabled:{newValue:true}},'local');},data);
    await state(p,'ready');
    assert.equal(await file(p),'4A.cpp');
});
test('popup reports status and stores switches locally',async t=>{
    const p=await browser.newPage({viewport:{width:338,height:420}});
    t.after(()=>p.close());
    await p.route('**/*',r=>{
        const name=new URL(r.request().url()).pathname.slice(1);
        if (!['popup.html','identity.js','rules.js','popup.js','popup.css','icon-48.png'].includes(name)) return r.abort();
        return r.fulfill({path:path.join(root,name)});
    });
    await p.addInitScript(d=>{
        window.chrome ??= {};
        window.chrome.runtime={sendMessage:async ({kind})=>kind==='status'?d:{}};
        window.chrome.storage={local:{get:async prefs=>prefs,set:async prefs=>{window.saved=prefs}}};
    },{...data,name:'2181B.cpp',problem:'2181B',dirty:false,bytes:3072,data:undefined});
    await p.goto('https://example.invalid/popup.html');
    await p.locator('#preview.ready').waitFor({timeout:2500});
    if(process.env.CF_SHOTS) {
        await p.locator('body').screenshot({path:path.join(process.env.CF_SHOTS,'popup.png')});
        await p.emulateMedia({colorScheme:'dark'});
        await p.locator('body').screenshot({path:path.join(process.env.CF_SHOTS,'dark.png')});
    }
    await p.locator('#enabled').click();
    assert.deepEqual(await p.evaluate(()=>window.saved),{enabled:false});
});
test('a matching contest can fill a blank selector, without picking for another contest',async t=>{
    const html=fixture.replace('<option value="A">','<option value="">Choose a problem</option><option value="A">');
    const page=await pageFor(t,'https://codeforces.com/contest/4/submit',html);
    await state(page,'ready');
    assert.equal(await page.locator('[name=submittedProblemIndex]').inputValue(),'A');
    const other=await pageFor(t,'https://codeforces.com/contest/5/submit',html);
    assert.equal(await other.locator('[name=submittedProblemIndex]').inputValue(),'');
});
test('problem sidebar without a code editor and with compiler matching turned off',async t=>{
    const html=fixture.replace(/<textarea.*?<\/textarea>/,'').replace(/<select name="submittedProblemIndex".*?<\/select>/,'');
    const page=await pageFor(t,'https://codeforces.com/problemset/problem/4/A',html,{data:{...data,autoLanguage:false}});
    await state(page,'ready');
    assert.equal(await file(page),'4A.cpp');
    assert.equal(await page.locator('[name=programTypeId]').inputValue(),'Python 3');
    assert.match(await page.locator('.info').textContent(),/Check compiler/);
    assert.equal(await page.evaluate(()=>test.submits),0);
});

const sidebar = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<style>
body{font:14px Arial;color:#171717;margin:15px;background:white}
.box{border:1px solid #bbb;border-radius:7px 7px 0 0;width:348px}
h3{color:#3b5998;border-bottom:1px solid #bbb;font:bold 17px Verdana;margin:0;padding:5px 8px}
table{width:100%;border-spacing:10px 12px;margin:12px 0 2px}
td{vertical-align:middle}
select,input{font-size:14px}select,input[type=file]{width:232px}
input[type=submit]{width:138px;height:28px}
</style></head><body><div class="box"><h3>→ Submit?</h3>
<form action="/contest/2199/submit" method="post" enctype="multipart/form-data">
<input type="hidden" name="action" value="submitSolutionFormSubmitted">
<input type="hidden" name="submittedProblemIndex" value="C">
<table><tr><td>Language:</td><td><select name="programTypeId"><option>GNU G++23 14.2 (64 bit, msys2)</option></select></td></tr>
<tr><td>Choose file:</td><td><input type="file" name="sourceFile"></td></tr>
<tr><td colspan="2" align="center"><input type="submit" value="Submit"></td></tr></table></form></div></body></html>`;
const dFile={...data,name:'D_Separate_Lily_Pads.cpp',problem:'2199D',dirty:false};
const cFile={...data,name:'C_Fish_and_Cat.cpp',problem:'2199C',dirty:false};
const pageC='https://codeforces.com/contest/2199/problem/C';

test('reported case: D_Separate_Lily_Pads.cpp on C is blocked and switching to C restores normal submission',async t=>{
    const p=await pageFor(t,pageC,sidebar,{data:dFile});
    await p.emulateMedia({colorScheme:'dark'});
    await state(p,'mismatch');
    assert.equal(await file(p),'');
    assert.equal(await p.locator('.info').textContent(),'File 2199D ≠ 2199C');
    assert.equal(await p.locator('[type=submit]').isDisabled(),true);
    assert.ok((await p.locator('.row').boundingBox()).height <= 23);
    assert.equal(await p.locator('.row').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
    if(process.env.CF_SHOTS) await p.locator('.box').screenshot({path:path.join(process.env.CF_SHOTS,'blocked.png')});
    await p.locator('[name=programTypeId]').press('Enter');
    await p.keyboard.press('Escape');
    await p.evaluate(()=>{
        const form=document.forms[0];
        form.querySelector('[type=submit]').click();
        form.requestSubmit();
        form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
    });
    assert.equal(await p.evaluate(()=>test.submits),0);
    await blur(p);
    await p.evaluate(d=>test.data=d,cFile);
    await focus(p);
    await state(p,'ready');
    assert.equal(await file(p),cFile.name);
    assert.ok(await p.locator('[type=submit]').isEnabled());
    assert.equal(await p.locator('.info').textContent(),'2199C · VS Code · '+cFile.bytes+' B');
    assert.ok((await p.locator('.row').boundingBox()).height <= 23);
    if(process.env.CF_SHOTS) await p.locator('.box').screenshot({path:path.join(process.env.CF_SHOTS,'ok.png')});
    await p.locator('[type=submit]').click();
    assert.equal(await p.evaluate(()=>test.submits),1);
    assert.equal(await p.evaluate(()=>test.post.name),cFile.name);
});
test('pressing Enter in the problem input cannot submit an index mismatch',async t=>{
    const typed = fixture.replace('/contest/4/submit','/problemset/submit').replace(/<select name="submittedProblemIndex".*?<\/select>/,'<input name="submittedProblemIndex" value="2199C">');
    const p=await pageFor(t,'https://codeforces.com/problemset/submit',typed,{data:dFile});
    await state(p,'mismatch');
    await p.locator('[name=submittedProblemIndex]').press('Enter');
    assert.equal(await p.evaluate(()=>test.submits),0);
    assert.equal(await file(p),'');
    await p.locator('[name=submittedProblemIndex]').fill('2199D');
    await state(p,'ready');
    assert.equal(await file(p),dFile.name);
});
test('an attached solution is removed if the active VS Code editor changes to D on a C page',async t=>{
    const p=await pageFor(t,'https://codeforces.com/problemset/problem/2199/C',sidebar,{data:cFile});
    await state(p,'ready');
    await blur(p);
    await p.evaluate(d=>test.data=d,dFile);
    await focus(p);
    await state(p,'mismatch');
    assert.equal(await file(p),'');
    assert.equal(await p.evaluate(()=>new FormData(document.forms[0]).get('sourceFile')?.size || 0),0);
    assert.ok(await p.locator('[type=submit]').isDisabled());
});
test('silent change to the selected problem just before submission cannot send the old file',async t=>{
    const p=await pageFor(t,'https://codeforces.com/contest/4/submit');
    await state(p,'ready');
    const leaked=await p.evaluate(()=>{
        const form=document.forms[0];
        form.querySelector('[name=submittedProblemIndex]').value='B';
        const bytes=new FormData(form).get('sourceFile')?.size || 0;
        form.requestSubmit();
        return bytes;
    });
    assert.equal(leaked,0);
    await state(p,'mismatch');
    assert.equal(await file(p),'');
    assert.equal(await p.evaluate(()=>test.submits),0);
});
test('generic main.cpp uses an explicit Codeforces URL in a leading comment, otherwise blocks unverifiable files',async t=>{
    const text='// URL: https://codeforces.com/problemset/problem/2199/D\r\n'+source;
    const p=await pageFor(t,pageC,sidebar,{data:{...dFile,name:'main.cpp',problem:'',data:Buffer.from(text).toString('base64'),bytes:Buffer.byteLength(text)}});
    await state(p,'mismatch');
    assert.equal(await file(p),'');
    await p.evaluate(d=>test.data=d,{...cFile,name:'main.cpp',problem:''});
    await p.locator('.refresh').click();
    await state(p,'mismatch');
    assert.equal(await file(p),'');
    assert.equal(await p.locator('.info').textContent(),'File ID missing · page 2199C');
    assert.equal(await p.locator('.success').count(),0);
});
test('manual conflicting file is preserved but blocked and a matching manual selection works',async t=>{
    const p=await pageFor(t,pageC,sidebar,{data:cFile});
    await state(p,'ready');
    const choose = name => p.locator('input[type=file]').setInputFiles({name, mimeType:'text/plain',buffer:Buffer.from(source)});
    await choose('D.cpp');
    await state(p,'mismatch');
    assert.equal(await file(p),'D.cpp');
    assert.ok(await p.locator('[type=submit]').isDisabled());
    await choose('2199C.cpp');
    await state(p,'manual');
    assert.ok(await p.locator('[type=submit]').isEnabled());
    assert.equal(await file(p),'2199C.cpp');
});
test('a late C response cannot overwrite a mismatch with D and a pre-disabled submit stays disabled',async t=>{
    const p=await pageFor(t,pageC,sidebar.replace('value="Submit"','value="Submit" disabled'),{data:cFile,delay:190});
    await state(p,'waiting');
    await p.evaluate(d=>{test.data=d;test.delay=0;},dFile);
    await p.locator('.refresh').click();
    await state(p,'mismatch');
    await p.waitForTimeout(220);
    assert.equal(await file(p),'');
    await p.evaluate(d=>test.data=d,cFile);
    await p.locator('.refresh').click();
    await state(p,'ready');
    assert.ok(await p.locator('[type=submit]').isDisabled());
});

const problemB='https://codeforces.com/contest/4/problem/B';
const formB=sidebar.replace('/contest/2199/submit','/contest/4/submit').replace('value="C"','value="B"')
    .replace('<body>','<body><div class="problem-statement"><div class="header"><div class="title">B. Before an Exam</div></div></div>');
const goodB={...data,name:'B_Before_an_Exam.cpp',problem:'4B',dirty:false};

test('same index, different contest: 1B never reaches the 4B file picker even with an identical title',async t=>{
    const p=await pageFor(t,problemB,formB,{data:{...goodB,problem:'1B'}});
    await state(p,'mismatch');
    assert.equal(await file(p),'');
    assert.equal(await p.locator('.info').textContent(),'File 1B ≠ 4B');
    assert.ok(await p.locator('[type=submit]').isDisabled());
    await p.evaluate(()=>document.forms[0].requestSubmit());
    assert.equal(await p.evaluate(()=>test.submits),0);
    if(process.env.CF_SHOTS) await p.locator('.box').screenshot({path:path.join(process.env.CF_SHOTS,'wrong-id.png')});
    await p.evaluate(d=>test.data=d,goodB);
    await p.locator('.refresh').click();
    await state(p,'ready');
    assert.equal(await file(p),goodB.name);
    assert.match(await p.locator('.info').textContent(),/^4B · VS Code/);
    if(process.env.CF_SHOTS) await p.locator('.box').screenshot({path:path.join(process.env.CF_SHOTS,'right-id.png')});
    await p.locator('[type=submit]').click();
    assert.equal(await p.evaluate(()=>test.post.name),goodB.name);
});
test('matches the complete normalized title and never derives a missing contest number from that title',async t=>{
    const p=await pageFor(t,problemB,formB,{data:{...goodB,name:'B_Spreadsheets.cpp'}});
    await state(p,'mismatch');
    assert.match(await p.locator('.info').textContent(),/Title mismatch/);
    assert.equal(await file(p),'');
    await p.evaluate(d=>test.data=d,{...goodB,problem:''});
    await p.locator('.refresh').click();
    await state(p,'mismatch');
    assert.match(await p.locator('.info').textContent(),/ID missing/);
    assert.equal(await file(p),'');
    const sourceWithId='// CF: 4B\n'+source;
    await p.evaluate(d=>test.data=d,{...goodB,problem:'',bytes:Buffer.byteLength(sourceWithId),data:Buffer.from(sourceWithId).toString('base64')});
    await p.locator('.refresh').click();
    await state(p,'ready');
    assert.equal(await file(p),goodB.name);
    await p.locator('.problem-statement .title').evaluate(el=>el.textContent='B. Spreadsheets');
    await state(p,'mismatch');
    assert.equal(await file(p),'');
});
test('submit dropdown title and contest must both agree, even after a silent change',async t=>{
    const submit=fixture.replace('<option value="B">B</option>','<option value="B" selected>B - Before an Exam</option>');
    const p=await pageFor(t,'https://codeforces.com/contest/4/submit',submit,{data:goodB});
    await state(p,'ready');
    const sent=await p.evaluate(()=>{
        const form=document.forms[0];
        form.querySelector('[name=submittedProblemIndex]').selectedOptions[0].textContent='B - Spreadsheets';
        const size=new FormData(form).get('sourceFile')?.size||0;
        form.requestSubmit();
        return size;
    });
    assert.equal(sent,0);
    assert.equal(await p.evaluate(()=>test.submits),0);
    await state(p,'mismatch');
});
test('changing only the contest ID in the problemset form blocks the attached B file',async t=>{
    const typed=fixture.replace('/contest/4/submit','/problemset/submit').replace(/<select name="submittedProblemIndex".*?<\/select>/,'<input name="submittedProblemIndex" value="4B">');
    const p=await pageFor(t,'https://codeforces.com/problemset/submit',typed,{data:goodB});
    await state(p,'ready');
    await p.evaluate(()=>{
        document.querySelector('[name=submittedProblemIndex]').value='1B';
        document.forms[0].requestSubmit();
    });
    await state(p,'mismatch');
    assert.equal(await file(p),'');
    assert.equal(await p.evaluate(()=>test.submits),0);
});
test('a manual file needs a matching ID in its name or leading comment',async t=>{
    const p=await pageFor(t,problemB,formB,{data:goodB});
    await state(p,'ready');
    const pick=text=>p.locator('[type=file]').setInputFiles({name:'main.cpp',mimeType:'text/plain',buffer:Buffer.from(text)});
    await pick('// CF: 1B\n'+source);
    await state(p,'mismatch');
    assert.ok(await p.locator('[type=submit]').isDisabled());
    await pick('// CF: 4B\n'+source);
    await state(p,'manual');
    assert.ok(await p.locator('[type=submit]').isEnabled());
    await p.locator('[type=submit]').click();
    assert.equal(await p.evaluate(()=>test.post.name),'main.cpp');
});

test('local CPH record to real Chromium file input: same B switches contests without renaming',async t=>{
    const bridge=require('../vscode/bridge');
    const os=require('node:os');
    const {createHash}=require('node:crypto');
    const folder=fs.mkdtempSync(path.join(os.tmpdir(),'cfattach-test-'));
    t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
    const filename=path.join(folder,'B_Before_an_Exam.cpp');
    fs.writeFileSync(filename,source);
    fs.mkdirSync(path.join(folder,'.cph'));
    const key=createHash('md5').update(filename).digest('hex');
    const meta=path.join(folder,'.cph','.'+path.basename(filename)+'_'+key+'.prob');
    const doc={uri:{scheme:'file',fsPath:filename},getText:()=>source};
    const snapshot=contest=>{
        fs.writeFileSync(meta,JSON.stringify({srcPath:filename,url:'https://codeforces.com/contest/'+contest+'/problem/B',tests:[{input:'private sample'}]}));
        return bridge.snapshot(doc,{folder},true,true);
    };
    const p=await pageFor(t,problemB,formB,{data:snapshot(1)});
    await state(p,'mismatch');
    assert.equal(await file(p),'');
    assert.equal(await p.locator('.info').textContent(),'File 1B ≠ 4B');
    await blur(p);
    await p.evaluate(d=>test.data=d,snapshot(4));
    await focus(p);
    await state(p,'ready');
    assert.equal(await file(p),path.basename(filename));
    assert.equal(await p.locator('input[type=file]').evaluate(el=>el.files[0].text()),source);
    assert.equal(await p.evaluate(()=>test.submits),0);
});
