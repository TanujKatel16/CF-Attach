'use strict';
const el = id => document.getElementById(id);
let generation = 0;
async function check() {
    const round = ++generation;
    el('retry').classList.add('busy');
    let data;
    try { data = await chrome.runtime.sendMessage({kind:'status'}); }
    catch { data = {state:'error'}; }
    if (round !== generation) return;
    el('retry').classList.remove('busy');
    const ready = data?.state === 'ready';
    const active = el('enabled').checked;
    const hint = ready && CFA.solution(data);
    const problem = CFA.full(hint);
    const complete = ready && !!problem;
    const [title, detail] = CFA.states[data?.state] || CFA.states.error;
    el('preview').className = !active ? '' : complete ? 'ready' : 'warn';
    el('status').textContent = !active ? 'Auto-attach off' : complete ? 'Ready in VS Code' : ready ? (hint?.conflict ? 'Conflicting IDs' : 'Problem ID needed') : 'Needs attention';
    el('name').textContent = ready ? data.name : title;
    el('detail').textContent = ready && !complete ? (hint?.conflict ? 'Check the filename, folder, CPH and source header.' :
        'Include the contest number and index, such as 4A.cpp or // CF: 4A.') : ready ?
        [data.dirty ? 'Unsaved edits' : 'Saved', CFA.size(data.bytes), problem].join('  ·  ') : detail;
}
async function init() {
    const prefs = await chrome.storage.local.get({enabled:true,autoLanguage:true});
    for (const id of ['enabled','autoLanguage']) {
        el(id).checked = prefs[id];
        el(id).addEventListener('change', async () => {
            await chrome.storage.local.set({[id]:el(id).checked});
            await check();
        });
    }
    el('retry').addEventListener('click',check);
    await check();
}
init();
