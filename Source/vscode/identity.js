'use strict';
// This parser ships unchanged in the editor and browser. Never infer a file's
// contest from the web page that happens to be open.
(() => {
    function id(value) {
        const m = String(value || '').trim().match(/^(?:([1-9]\d{0,6})[ ._/-]*)?([a-z]\d{0,2})$/i);
        return m ? {contest:m[1] || '', index:m[2].toUpperCase()} : null;
    }
    function fromURL(value) {
        try {
            const url = new URL(value);
            if (!/^https?:$/.test(url.protocol) || !/^(?:www\.)?codeforces\.com$/i.test(url.hostname) ||
                url.port || url.username || url.password) return null;
            const m = url.pathname.match(/^\/(?:problemset\/problem\/([1-9]\d{0,6})\/|(?:(?:group\/[a-z0-9_-]+\/)?(?:contest|gym)|edu\/course\/\d+\/lesson\/\d+\/\d+\/practice\/contest)\/([1-9]\d{0,6})\/problem\/)([a-z]\d{0,2})\/?$/i);
            return m ? {contest:m[1] || m[2],index:m[3].toUpperCase()} : null;
        } catch { return null; }
    }
    function titleKey(value) {
        return String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
    }
    function named(value) {
        const m = value.trim().match(/^(?:(?:cf|codeforces)[ ._-]*)?(?:([1-9]\d{0,6})[ ._-]*)?([a-z]\d{0,2})(?=$|[\s._()\-:–—])(.*)$/i);
        if (!m) return null;
        const title = m[3].replace(/^[\s._\-:–—]+/,'').trim();
        return {contest:m[1] || '',index:m[2].toUpperCase(),title};
    }
    function fromName(name) {
        return named(String(name || '').replace(/\.[^.]+$/, ''));
    }
    function comments(header) {
        const hints = [];
        let block = false;
        for (const line of String(header || '').slice(0,4096).replace(/^\uFEFF/,'').split(/\r?\n/)) {
            let s = line.trim();
            if (!s) continue;
            if (s.startsWith('/*')) block = true;
            if (!block && !/^(?:\/\/|#(?!\s*(?:include|define|pragma)\b)|--)/.test(s)) break;
            const end = block && s.includes('*/');
            const after = end ? s.slice(s.indexOf('*/')+2).trim() : '';
            if (end) { s = s.split('*/')[0]; block = false; }
            s = s.replace(/^(?:\/\*+|\/\/+|#|--|\*+)\s*/,'').trim();
            const link = s.match(/^(?:(?:(?:problem\s+)?(?:url|link)|problem|cf|codeforces)\s*:\s*)?(https?:\/\/\S+)/i);
            const marked = s.match(/^(?:cf|codeforces|problem(?:\s+id)?)\s*:\s*(.+)$/i);
            const hint = link ? fromURL(link[1]) : marked ? named(marked[1]) : null;
            if (hint) hints.push(hint);
            if (after) break;
        }
        return hints;
    }
    function solution(data, header = '') {
        const filename = fromName(data.name);
        const hints = [filename, id(data.problem), id(data.cphProblem), ...comments(header)].filter(Boolean);
        const contests = new Set(hints.map(h=>h.contest).filter(Boolean));
        const indices = new Set(hints.map(h=>h.index).filter(Boolean));
        if (data.folderContest && indices.size && /^[1-9]\d{0,6}$/.test(data.folderContest)) contests.add(data.folderContest);
        const titles = hints.map(h=>h.title).filter(t=>titleKey(t));
        const conflict = Boolean(data.problemConflict || contests.size>1 || indices.size>1 ||
            new Set(titles.map(titleKey)).size > 1);
        if (!hints.length && !conflict) return null;
        return {contest:[...contests][0] || '',index:[...indices][0] || '',title:titles[0] || '',conflict};
    }
    function full(hint) {
        return hint?.contest && hint.index && !hint.conflict ? hint.contest + hint.index : '';
    }
    const api = {id,fromURL,titleKey,fromName,named,solution,full};
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else globalThis.CFIdentity = api;
})();
