'use strict';
importScripts('identity.js','rules.js');
const HOST = 'local.cfattach.bridge';
const popupURL = chrome.runtime.getURL('popup.html');

async function handle(msg, sender) {
    if (sender.id !== chrome.runtime.id) return {state:'error'};
    const popup = sender.url === popupURL && msg?.kind === 'status';
    const form = msg?.kind === 'attach' && sender.frameId === 0 && sender.tab?.active &&
        sender.origin === 'https://codeforces.com' && CFA.eligible(sender.url);
    if (!popup && !form) return {state:'error'};
    const prefs = await chrome.storage.local.get({enabled:true,autoLanguage:true});
    if (form && !prefs.enabled) return {state:'disabled'};
    if (form) {
        const window = await chrome.windows.get(sender.tab.windowId);
        if (!window.focused) return {state:'idle'};
    }
    try {
        const data = await chrome.runtime.sendNativeMessage(HOST, {kind:popup ? 'status' : 'attach'});
        if (popup) delete data.data;
        return {...data,autoLanguage:prefs.autoLanguage};
    } catch(error) {
        return {state: /not found|not registered|forbidden|specified native/i.test(error.message) ? 'missing' : 'error'};
    }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    handle(msg, sender).then(sendResponse, () => sendResponse({state:'error'}));
    return true;
});
