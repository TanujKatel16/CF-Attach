'use strict';
globalThis.CFA = (() => {
    const route = /^\/(?:problemset\/(?:problem\/\d+\/[a-z0-9]+|submit(?:\/[a-z0-9]+(?:\/[a-z]\d{0,2})?)?)|(?:(?:group\/[a-z0-9_-]+\/)?(?:contest|gym)\/\d+|edu\/course\/\d+\/lesson\/\d+\/\d+\/practice\/contest\/\d+)\/(?:problem\/[a-z0-9]+|submit(?:\/[a-z0-9]+(?:\/[a-z]\d{0,2})?)?))\/?$/i;
    function eligible(address) {
        try {
            const url = new URL(address);
            return url.origin === 'https://codeforces.com' && route.test(url.pathname);
        } catch { return false; }
    }
    const {id, fromURL, named, solution, titleKey, full} = globalThis.CFIdentity;

    function target(address, form) {
        const url = new URL(address);
        const page = fromURL(address);
        const path = url.pathname;
        const controls = name => form.querySelector('[name="'+name+'"]');
        const value = name => controls(name)?.value?.trim() || '';
        const field = controls('submittedProblemIndex') || controls('problemIndex');
        const submitted = id(value('submittedProblemIndex'));
        const other = id(value('problemIndex'));
        const fromPath = id(path.match(/\/submit\/(\d+\/?[a-z]\d{0,2}|[a-z]\d{0,2})\/?$/i)?.[1]);
        const query = id(url.searchParams.get('submittedProblemIndex')) || id(url.searchParams.get('problemIndex'));
        const action = form.getAttribute?.('action') || '';
        let actionContest = '';
        if (action) {
            try { actionContest = new URL(action,address).pathname.match(/\/(?:contest|gym)\/(\d+)\//i)?.[1]; }
            catch { return {conflict:true,key:'invalid'}; }
        }
        // A blank live selector must not inherit stale defaults from the URL.
        const choice = page || submitted || other || (!field ? (fromPath || query) : null);
        const numbers = [page?.contest,path.match(/\/(?:contest|gym)\/(\d+)/i)?.[1],actionContest,
            value('contestId'),url.searchParams.get('contestId'),submitted?.contest,other?.contest,choice?.contest]
            .filter(n=>/^[1-9]\d{0,6}$/.test(n));
        const indices = [page?.index, submitted?.index, other?.index, choice?.index].filter(Boolean);
        const index = choice?.index || '';
        const contest = numbers[0] || '';
        let conflict = new Set(numbers).size > 1 || new Set(indices).size > 1;
        const labels = [];
        if (page) {
            const heading = form.ownerDocument?.querySelector('.problem-statement .header .title, .problem-statement .title');
            if (heading) labels.push(heading.textContent);
        }
        const option = field?.selectedOptions?.[0];
        if (option && index) labels.push(option.textContent);
        let title = '';
        for (const label of labels) {
            const parsed = named(label);
            if (parsed && (parsed.index !== index || (parsed.contest && parsed.contest !== contest))) conflict = true;
            if (parsed?.title) title ||= parsed.title;
            else if (!parsed && option && label === option.textContent && index) title ||= label.trim();
        }
        return {contest,index,title,conflict,key:[contest,index,titleKey(title),conflict].join('/')};
    }

    function compare(file, page) {
        const stop = (text,help) => ({blocked:true,verified:false,text,help});
        if (page.conflict) return stop('Problem fields disagree','Check the problem selection and the page address.');
        if (file?.conflict) return stop('Conflicting file IDs','Check the filename, folder, leading comments and CPH problem URL.');
        const destination = full(page);
        const source = full(file);
        if (file?.contest && page.contest && file.contest !== page.contest) {
            return stop('File ' + source + ' ≠ ' + (destination || 'contest ' + page.contest),
                'The contest IDs are different. Switch to the matching solution.');
        }
        if (file?.index && page.index && file.index !== page.index) {
            return stop('File ' + (source || file.index) + ' ≠ ' + (destination || 'problem ' + page.index),
                'Switch to the matching solution in VS Code.');
        }
        if (!destination) return stop(page.index ? 'Missing contest number' : 'Choose a problem',
            'Select a complete Codeforces problem ID before attaching a file.');
        if (titleKey(file?.title) && titleKey(page.title) && titleKey(file.title) !== titleKey(page.title)) {
            return stop('Title mismatch · ' + destination,
                'File title “' + file.title + '” differs from “' + page.title + '”. Check the full title or use just the full ID as the filename.');
        }
        if (!source) return stop('File ID missing · page ' + destination,
            'Use the solution’s actual contest ID and index, for example 4A.cpp or a leading // CF: 4A comment. A letter or title alone is insufficient.');
        if (source !== destination) return stop('Problem mismatch','Verify the complete problem ID.');
        return {blocked:false,verified:true,problem:source};
    }

    function suggestProblem(address, form, hint) {
        const path = new URL(address).pathname;
        const contest = path.match(/\/(?:contest|gym)\/(\d+)\/submit\/?$/)?.[1];
        const select = form.querySelector('select[name="submittedProblemIndex"]');
        if (!full(hint) || !contest || contest !== hint.contest || !select || select.disabled || select.value.trim()) return;
        const current = target(address,form);
        if (current.index || current.conflict || /(?:submittedProblemIndex|problemIndex)=/i.test(address)) return;
        const option = Array.from(select.options).find(o=>!o.disabled && o.value.toUpperCase() === hint.index);
        if (!option) return;
        select.value = option.value;
        select.dispatchEvent(new Event('change',{bubbles:true}));
    }


    const cpp = /(?:\b(?:gnu\s*)?g\+\+|\bc\+\+|clang\+\+)/i;
    const match = {
        cpp, cc:cpp, cxx:cpp, 'c++':cpp,
        c:/^(?:gnu\s+)?(?:gcc|c)(?:\s|\d|$)/i, py:/python\s*3|pypy\s*3/i, java:/\bjava(?:\s|\d|$)/i,
        kt:/kotlin/i, rs:/rust/i, go:/\bgo(?:lang)?\b/i, js:/node\.?js|javascript/i, mjs:/node\.?js/i, cs:/c#/i,
        rb:/ruby/i, php:/php/i, pas:/pascal/i, d:/^d(?:md|\s|\d|$)/i, scala:/scala/i,
        hs:/haskell|ghc/i, swift:/swift/i, ml:/ocaml/i, pl:/perl/i
    };
    function compiler(select, ext, automatic) {
        const regex = match[ext];
        if (!select || !regex) return false;
        const fits = o => o && !o.disabled && regex.test(o.textContent.trim());
        if (fits(select.selectedOptions[0])) return true;
        if (!automatic || select.disabled) return false;
        const choices = Array.from(select.options).filter(fits);
        const prefer = ext === 'py' ? /pypy\s*3/i : /(?:g|c)\+\+\s*20/i;
        const option = choices.find(o => prefer.test(o.textContent)) || choices[0];
        if (!option) return false;
        select.value = option.value;
        select.dispatchEvent(new Event('change',{bubbles:true}));
        return fits(select.selectedOptions[0]);
    }

    const states = {
        setup:['Set up VS Code','Run CF Attach: Set Up in VS Code.'],
        offline:['VS Code offline','Focus your solution in VS Code and return here.'],
        missing:['Finish setup','Run CF Attach: Set Up in VS Code. Then reload this page.'],
        error:['Connection failed','Run CF Attach: Check Connection in VS Code.'],
        paused:['Sharing paused','Resume from the CF status bar in VS Code.'],
        disabled:['Auto-attach off','Turn it on in the CF Attach popup.'],
        untrusted:['Restricted Mode','Sharing is disabled for untrusted workspaces.'],
        noFile:['Open a solution','Choose a named local source file in VS Code.'],
        outside:['Outside your folder','Open a file inside your chosen solutions folder.'],
        unsupported:['Unsupported file','Open a supported source file such as main.cpp.'],
        empty:['Empty or binary file','Open a non-empty text solution.'],
        large:['File too large','The local limit is 256 KiB.'],
        editor:['Editor in use','Clear the Codeforces editor to attach a file.'],
        manual:['Manual file','Your own file selection is kept.'],
        waiting:['Checking VS Code','Reading your active file…'],
        idle:['Waiting for focus','Return to the page to attach.'],
        mismatch:['Check the problem','The file and problem IDs differ.'],
        removed:['Detached','Automatic filling is paused on this page.'],
        failed:['Could not attach','Choose your file manually or refresh.']
    };
    function size(bytes) {
        return bytes < 1024 ? bytes + ' B' : (bytes/1024).toFixed(1) + ' KB';
    }
    return {eligible,target,solution,compare,compiler,suggestProblem,states,size,full};
})();
