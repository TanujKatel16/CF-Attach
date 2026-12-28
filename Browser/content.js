'use strict';
(() => {
    if (window !== window.top || !CFA.eligible(location.href)) return;
    const uploadSelector = 'input[type="file"]';
    const languageSelector = 'select[name="programTypeId"],select[name="programTypeIdAndCompiler"]';
    const problemSelector = '[name="submittedProblemIndex"],[name="problemIndex"],[name="contestId"]';
    const hosts = new Map();
    let scheduled = false;

    function valid(input) {
        if (!(input instanceof HTMLInputElement) || input.type !== 'file' || input.disabled || input.multiple ||
            !input.isConnected || !CFA.eligible(location.href) || !input.getClientRects().length) return false;
        const form = input.form;
        if (!form || form.method.toLowerCase() !== 'post' || !form.querySelector(languageSelector)) return false;
        // Codeforces also uses a hidden control named "action", which can mask form.action.
        try {
            const dest = new URL(form.getAttribute('action') || location.href, document.baseURI);
            if (dest.origin !== location.origin) return false;
        } catch { return false; }
        const style = getComputedStyle(input);
        if (style.visibility === 'hidden' || style.opacity === '0') return false;
        return /^(sourcefile|source|file)$/i.test(input.name) ||
            (form.matches('.submit-form') && form.querySelectorAll(uploadSelector).length === 1);
    }
    function hasText(form) {
        const source = form.querySelector('textarea[name="source"],textarea#source,textarea#sourceCodeTextarea');
        if (source?.value.trim()) return true;
        return [...form.querySelectorAll('.ace_text-layer, .CodeMirror-code, .cm-content')].some(el =>
            el.textContent.replace(/[\u200b\u00a0]/g, '').trim());
    }
    const visible = () => document.visibilityState === 'visible' && document.hasFocus();

    function widget(input) {
        const form = input.form;
        const host = document.createElement('div');
        host.setAttribute('data-cf-attach','');
        host.style.cssText = 'display:block;width:100%;max-width:390px;min-width:0;contain:inline-size;box-sizing:border-box;text-align:left;';
        const label = input.closest('label');
        (label && form.contains(label) ? label : input).after(host);
        const root = host.attachShadow({mode:'closed'});
        root.innerHTML = `
          <style>
            :host{font-family:inherit;color:inherit}
            *{box-sizing:border-box}
            [hidden]{display:none!important}
            .row{display:flex;align-items:center;gap:4px;min-height:19px;margin:3px 0 0;padding:0;font:normal 12px/1.4 Arial,sans-serif;color:inherit;text-align:left}
            .info{min-width:0;text-overflow:ellipsis;overflow:hidden;white-space:nowrap;color:inherit;opacity:.73}
            .symbol{flex:none;width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
            .success .symbol{color:var(--ok)}
            .warn .info,.warn .symbol{color:var(--warn);opacity:1}
            .blocked .info,.blocked .symbol{color:var(--error);opacity:1}
            .blocked .info{font-weight:bold}
            .blocked .info,.warn .info{white-space:normal;overflow-wrap:anywhere}
            .controls{display:flex;gap:1px;margin-left:auto;flex:none}
            button{display:grid;place-items:center;padding:0;border:0;width:19px;height:19px;cursor:pointer;background:none;color:var(--link)}
            button:hover{color:inherit;text-decoration:underline}
            button:focus-visible{outline:1px dotted currentColor;outline-offset:0}
            button svg{height:14px;width:14px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
            .remove{color:inherit;opacity:.6}
            .remove:hover{opacity:1;color:var(--error)}
          </style>
          <div class="row">
            <svg class="symbol" viewBox="0 0 16 16" aria-hidden="true"><path/></svg>
            <span class="info" role="status" aria-live="polite" aria-atomic="true"></span>
            <div class="controls">
              <button type="button" class="refresh" title="Refresh from VS Code" aria-label="Refresh from VS Code">
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16.5 8A6.6 6.6 0 1 0 16 13.5M16.5 3.5V8h-4.6"/></svg>
              </button>
              <button type="button" class="remove" title="Detach for this page" aria-label="Detach for this page" hidden>
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15"/></svg>
              </button>
            </div>
          </div>`;
        const get = selector => root.querySelector(selector);
        const row = get('.row'), info = get('.info'), icon = get('.symbol path');
        const remove = get('.remove'), refresh = get('.refresh');
        const symbols = {
            success:'M2 8l4 4 8-9',
            warn:'M8 2l7 12H1z M8 6.5v3 M8 12v.1',
            blocked:'M8 1.5a6.5 6.5 0 1 0 .01 0 M8 5v3.5 M8 11v.1',
            neutral:'M8 1.5a6.5 6.5 0 1 0 .01 0 M8 7v4 M8 4.5v.1'
        };
        function show(state, text, detail, tone = 'neutral') {
            // Read the actual page foreground. Windows can be dark while Codeforces is white.
            const rgb = getComputedStyle(host).color.match(/\d+(?:\.\d+)?/g)?.map(Number);
            const dark = rgb && (rgb[0]*.21 + rgb[1]*.72 + rgb[2]*.07) > 148;
            const palette = dark ? ['#a7cafa','#76d796','#f4c779','#ff9a92'] : ['#3b5998','#188038','#875817','#ac2020'];
            ['link','ok','warn','error'].forEach((name,i)=>row.style.setProperty('--'+name,palette[i]));
            const defaults = CFA.states[state] || CFA.states.error;
            info.textContent = text || defaults[0];
            row.title = detail || defaults[1];
            info.setAttribute('aria-label',info.textContent + '. ' + row.title);
            row.className = 'row ' + tone;
            icon.setAttribute('d',symbols[tone]);
            remove.hidden = state !== 'ready';
            refresh.hidden = ['manual','disabled'].includes(state);
            host.dataset.cfAttach = state;
        }
        return {host,show,refresh,remove};
    }


    function build(input) {
        const form = input.form;
        const view = widget(input);
        const disabledByUs = new Set();
        const events = new AbortController();
        const listen = (target, type, fn, capture = false) => target.addEventListener(type,fn,{capture,signal:events.signal});
        const destination = () => CFA.target(location.href,form);
        const owns = () => !!own && input.files[0] === own;
        const manual = () => input.files.length > 0 && !owns();
        let own = null, round = 0, held = false, manualLanguage = false, syncing = false, problemEdited = false;
        let state = 'idle', knownTarget = '', lastData = null, enabled = true;
        let picked = null, pickedHint = null, reading = false;

        function lock(blocked) {
            if (blocked) {
                for (const item of form.elements) {
                    if (!['submit','image'].includes(item.type) || item.disabled) continue;
                    disabledByUs.add(item);
                    item.disabled = true;
                }
            } else {
                for (const item of disabledByUs) item.disabled = false;
                disabledByUs.clear();
            }
        }
        function show(next, text, help, tone) {
            state = next;
            lock(next === 'mismatch');
            if (!tone && ['failed','error','large','empty','untrusted'].includes(next)) tone = 'warn';
            view.show(next,text,help,tone);
        }
        function clear() {
            if (owns()) input.value = '';
            own = null;
            lastData = null;
        }
        function block(check, name, page) {
            ++round;
            clear();
            knownTarget = page.key;
            show('mismatch',check.text,name + ' — ' + check.help,'blocked');
        }
        function manualState() {
            const item = input.files[0];
            if (!enabled) return show('manual','Manual file',item?.name);
            if (picked !== item) {
                picked = item;
                pickedHint = CFA.solution(item);
                reading = true;
                const finish = text => {
                    if (events.signal.aborted || !manual() || input.files[0] !== item || picked !== item) return;
                    pickedHint = CFA.solution(item,text);
                    reading = false;
                    manualState();
                };
                item.slice(0,4096).text().then(finish,()=>finish(''));
            }
            if (reading) return show('waiting','Checking file ID…');
            const page = destination();
            const name = input.files[0]?.name || '';
            const check = CFA.compare(pickedHint,page);
            knownTarget = page.key;
            if (enabled && check.blocked) return block(check,name,page);
            show('manual','Manual file · ' + check.problem,name + ' — Selected in your browser.','success');
        }
        function ready(languageOK) {
            const d = lastData;
            const page = destination();
            const check = CFA.compare(d.hint,page);
            if (check.blocked) return block(check,d.name,page);
            const details = [d.name, CFA.size(d.bytes), d.dirty ? 'Unsaved edits included' : 'Saved in VS Code'];
            details.push('Problem ' + check.problem);
            const label = d.dirty ? 'Unsaved edits' : 'VS Code';
            const text = languageOK ? check.problem + ' · ' + label + (d.dirty ? '' : ' · ' + CFA.size(d.bytes)) :
                check.problem + ' · Check compiler';
            show('ready',text,details.join(' · '),languageOK ? 'success' : 'warn');
        }
        function deactivate() {
            ++round;
            clear();
            if (!held && !manual() && state !== 'mismatch') show('idle');
        }
        function fill(data, bytes) {
            const drag = new DataTransfer();
            drag.items.add(new File([bytes],data.name,{type:'text/plain',lastModified:Date.now()}));
            input.files = drag.files;
            own = input.files[0];
            if (!own || own.name !== data.name || own.size !== data.bytes) throw Error('File field rejected attachment');
            syncing = true;
            try {
                input.dispatchEvent(new Event('input',{bubbles:true}));
                input.dispatchEvent(new Event('change',{bubbles:true}));
            } finally { syncing = false; }
            if (!owns()) throw Error('File selection changed');
        }
        async function refresh() {
            const request = ++round;
            if (held || !visible() || !valid(input)) return;
            if (manual()) return manualState();
            clear();
            if (hasText(form)) return show('editor');
            show('waiting');
            try {
                const data = await chrome.runtime.sendMessage({kind:'attach'});
                if (round !== request || !visible() || !valid(input) || held) return;
                if (manual()) return manualState();
                if (hasText(form)) return show('editor');
                enabled = data?.state !== 'disabled';
                if (data?.state !== 'ready') return show(data?.state || 'error');
                const bytes = Uint8Array.from(atob(data.data), c => c.charCodeAt(0));
                if (bytes.length !== data.bytes || !bytes.length || bytes.length > 262144 || /[\/\\]/.test(data.name)) {
                    throw Error('Invalid solution');
                }
                const hint = CFA.solution(data, new TextDecoder().decode(bytes.subarray(0,4096)));
                if (!problemEdited) {
                    syncing = true;
                    try { CFA.suggestProblem(location.href, form, hint); }
                    finally { syncing = false; }
                }
                const page = destination();
                const check = CFA.compare(hint,page);
                if (check.blocked) return block(check,data.name,page);
                knownTarget = page.key;
                const ok = CFA.compiler(form.querySelector(languageSelector),data.extension,data.autoLanguage && !manualLanguage);
                if (round !== request || !visible() || !valid(input) || manual() || hasText(form)) return;
                if (destination().key !== knownTarget) return refresh();
                fill(data,bytes);
                lastData = {name:data.name,dirty:data.dirty,bytes:data.bytes,extension:data.extension,hint};
                ready(ok);
            } catch {
                if (round === request) { clear(); show('failed'); }
            }
        }
        function reconsider() {
            if (held || syncing) return;
            if (manual()) {
                if (knownTarget !== destination().key) manualState();
                return;
            }
            if (hasText(form)) {
                if (state !== 'editor') { ++round; clear(); show('editor'); }
            } else if (state === 'editor' || ((owns() || state === 'mismatch') && knownTarget !== destination().key)) {
                refresh();
            } else if (state === 'mismatch') lock(true);
        }
        // Verify synchronously again before the page's handlers can use the file.
        function denySubmission() {
            if (held || !enabled) return false;
            if (manual()) {
                manualState();
                return state === 'mismatch' || state === 'waiting';
            }
            if (!valid(input)) {
                const reject = owns() || state === 'mismatch';
                clear();
                return reject;
            }
            if (hasText(form)) { clear(); show('editor'); return false; }
            if (owns() && lastData) {
                const page = destination();
                const check = CFA.compare(lastData.hint,page);
                if (check.blocked) {
                    block(check,lastData.name,page);
                    return true;
                }
                if (knownTarget !== page.key) { refresh(); return true; }
            }
            if (state === 'idle') { refresh(); return true; }
            return state === 'waiting' || state === 'mismatch';
        }
        function guard(e) {
            if (!denySubmission()) return;
            e.preventDefault();
            e.stopImmediatePropagation();
        }
        listen(view.refresh,'click',() => { held = false; refresh(); });
        listen(view.remove,'click',() => { held = true; ++round; clear(); show('removed'); });
        listen(input,'change',() => {
            if (syncing) return;
            ++round;
            own = null;
            lastData = null;
            held = !input.files.length;
            if (held) show('removed');
            else manualState();
        });
        listen(form,'change',e => {
            if (e.target.matches(languageSelector) && e.isTrusted) {
                manualLanguage = true;
                if (owns() && lastData) ready(CFA.compiler(e.target,lastData.extension,false));
            }
            if (e.target.matches(problemSelector) && !syncing) {
                if (e.isTrusted) problemEdited = true;
                refresh();
            }
        });
        listen(form,'input',e => {
            if (e.target === input || syncing) return;
            if (e.target.matches(problemSelector)) {
                if (e.isTrusted) problemEdited = true;
                if (manual()) return manualState();
                if (!held) {
                    ++round;
                    clear();
                    show('idle');
                    if (e.target.tagName !== 'SELECT') refresh();
                }
            } else queueMicrotask(reconsider);
        });
        listen(window,'submit',e => { if (e.target === form) guard(e); },true);
        listen(window,'click',e => {
            const button = e.target.closest?.('button,input');
            if (button?.form === form && ['submit','image'].includes(button.type)) guard(e);
        },true);
        listen(window,'formdata',e=>{
            if (e.target !== form || !enabled || held || !input.name) return;
            // A direct form.submit() skips submit events. Strip a stale file in that path too.
            const item = e.formData.get(input.name);
            if (!(item instanceof File) || !item.name) return;
            const hint = owns() && lastData ? lastData.hint : picked === input.files[0] && !reading ? pickedHint : null;
            if (state === 'waiting' || state === 'mismatch' || CFA.compare(hint,destination()).blocked) e.formData.delete(input.name);
        },true);
        listen(form,'reset',() => { ++round; held = true; clear(); show('removed'); });
        const observer = new MutationObserver(reconsider);
        observer.observe(form,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['selected','value']});
        const titleNode = form.ownerDocument.querySelector('.problem-statement .title');
        if (titleNode) observer.observe(titleNode,{subtree:true,childList:true,characterData:true});
        show('idle');
        refresh();
        function setEnabled(value) {
            enabled = value;
            if (!enabled) {
                ++round;
                clear();
                if (manual()) manualState();
                else show('disabled');
            }
        }
        return {host:view.host,refresh,deactivate,setEnabled,dispose() { ++round; clear(); lock(false); observer.disconnect(); events.abort(); view.host.remove(); }};
    }


    function scan() {
        scheduled = false;
        for (const [input,controller] of hosts) {
            if (!valid(input) || !controller.host.isConnected) { controller.dispose(); hosts.delete(input); }
        }
        for (const input of document.querySelectorAll(uploadSelector)) {
            if (!hosts.has(input) && valid(input)) hosts.set(input, build(input));
        }
    }
    function schedule() {
        if (!scheduled) { scheduled = true; requestAnimationFrame(scan); }
    }
    function leave() { for (const c of hosts.values()) c.deactivate(); }
    let timer;
    function enter() {
        clearTimeout(timer);
        timer = setTimeout(() => {
            if (!visible()) return;
            for (const c of hosts.values()) c.refresh();
            scan();
        }, 25);
    }
    window.addEventListener('blur',leave);
    window.addEventListener('pagehide',leave);
    window.addEventListener('focus',enter);
    window.addEventListener('pageshow',e=>{ if (e.persisted) enter(); });
    document.addEventListener('visibilitychange',() => document.hidden ? leave() : enter());
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !(changes.enabled || changes.autoLanguage)) return;
        leave();
        if (changes.enabled) {
            for (const c of hosts.values()) c.setEnabled(changes.enabled.newValue !== false);
        }
        enter();
    });
    new MutationObserver(schedule).observe(document.documentElement,{
        childList:true,subtree:true,attributes:true,attributeFilter:['action','method','disabled','hidden','type']
    });
    scan();
})();
