'use strict';

const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const net = require('node:net');
const identity = require('./identity');

const ID = 'ieckgllagiikdboflafdlefjcbalpcih';
const HOST = 'local.cfattach.bridge';
const ORIGIN = 'chrome-extension://' + ID + '/';
const LIMIT = 256 * 1024;
const EXTENSIONS = new Set('cpp cc cxx c++ c py java kt rs js mjs cs go rb php pas d scala hs swift ml pl'.split(' '));
const randomId = () => crypto.randomBytes(32).toString('hex');

function writeJSON(file, data) {
    const scratch = file + '.' + randomId() + '.tmp';
    try {
        fs.writeFileSync(scratch, JSON.stringify(data), {mode:0o600, flag:'wx'});
        fs.renameSync(scratch, file);
    } finally {
        try { fs.unlinkSync(scratch); } catch {}
    }
}

function readJSON(file) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch { return null; }
}

function inside(folder, name) {
    const rel = path.relative(folder, name);
    return !!rel && !rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel);
}

function localPath(name) {
    return typeof name === 'string' && path.isAbsolute(name) &&
        !name.startsWith('\\\\') && !name.startsWith('//');
}

// CPH names the local metadata file using the original path string. Its digest
// is a filename convention. It is never used for authentication.
function cphProblem(filename, root) {
    const dir = path.join(path.dirname(filename), '.cph');
    const paths = new Set([filename]);
    if (process.platform === 'win32') {
        const suffix = filename.slice(1);
        paths.add(filename[0].toLowerCase() + suffix);
        paths.add(filename[0].toUpperCase() + suffix);
    }
    const ids = new Set();
    try {
        const stat = fs.lstatSync(dir);
        if (stat.isSymbolicLink() || !stat.isDirectory() || !inside(root,fs.realpathSync.native(dir))) return {};
    } catch { return {}; }
    for (const local of paths) {
        try {
            const digest = crypto.createHash('md5').update(local).digest('hex');
            const file = path.join(dir,'.' + path.basename(filename) + '_' + digest + '.prob');
            const stat = fs.lstatSync(file);
            if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4*1024*1024 ||
                !inside(root,fs.realpathSync.native(file))) continue;
            const prob = readJSON(file);
            if (!prob || prob.local === true || typeof prob.url !== 'string') continue;
            if (prob.srcPath && (!localPath(prob.srcPath) || path.relative(filename,prob.srcPath) !== '')) continue;
            const value = identity.full(identity.fromURL(prob.url));
            if (value) ids.add(value);
        } catch { /* An unreadable sidecar is never a reason to guess the ID. */ }
    }
    return {cphProblem:[...ids][0] || '',problemConflict:ids.size>1};
}

function folderNumber(filename) {
    const parent = path.basename(path.dirname(filename));
    return parent.match(/^(?:(?:CF|Codeforces|Contest)[ _.-]*)?([1-9]\d{0,6})$/i)?.[1] || '';
}

function problemHint(filename) {
    return identity.full(identity.solution({name:path.basename(filename),folderContest:folderNumber(filename)}));
}


function snapshot(doc, config, trusted, attach) {
    if (!config || !localPath(config.folder)) return {state:'setup'};
    if (config.paused) return {state:'paused'};
    if (!trusted) return {state:'untrusted'};
    if (!doc || doc.isClosed || doc.isUntitled || doc.uri.scheme !== 'file' || !localPath(doc.uri.fsPath)) {
        return {state:'noFile'};
    }
    const file = doc.uri.fsPath;
    const name = path.basename(file);
    const extension = path.extname(name).slice(1).toLowerCase();
    if (!EXTENSIONS.has(extension) || name.startsWith('.') || /[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(name)) {
        return {state:'unsupported'};
    }
    try {
        if (!inside(config.folder, file) || !inside(config.folder, fs.realpathSync.native(file))) return {state:'outside'};
        if (!fs.statSync(file).isFile()) return {state:'noFile'};
    } catch { return {state:'noFile'}; }
    if (doc.lineCount > LIMIT) return {state:'large'};
    const text = doc.getText();
    if (text.length > LIMIT || Buffer.byteLength(text, 'utf8') > LIMIT) return {state:'large'};
    if (!text.trim() || text.includes('\0')) return {state:'empty'};
    const metadata = cphProblem(file,config.folder);
    const hint = identity.solution({name,folderContest:folderNumber(file),...metadata},Buffer.from(text,'utf8').subarray(0,4096).toString('utf8'));
    const result = {
        state:'ready', name, extension, bytes: Buffer.byteLength(text, 'utf8'),
        dirty:!!doc.isDirty, problem:identity.full(hint), problemConflict:!!hint?.conflict
    };
    if (attach) result.data = Buffer.from(text, 'utf8').toString('base64');
    return result;
}

function accept(client, token, getSnapshot) {
    client.setTimeout(1800, () => client.destroy());
    client.on('error', () => client.destroy());
    let input = Buffer.alloc(0);
    let answered = false;
    client.on('data', chunk => {
        if (answered || input.length + chunk.length > 72) return client.destroy();
        input = Buffer.concat([input, chunk]);
        if (!input.includes(10)) return;
        answered = true;
        if (input.length !== 72 || !crypto.timingSafeEqual(input.subarray(0,64), Buffer.from(token))) {
            return client.destroy();
        }
        const kind = input.subarray(64).toString('utf8');
        if (kind !== ' attach\n' && kind !== ' status\n') return client.destroy();
        try {
            const data = Buffer.from(JSON.stringify(getSnapshot(kind === ' attach\n')));
            const len = Buffer.alloc(4);
            len.writeUInt32LE(data.length);
            client.end(Buffer.concat([len, data]));
        } catch { client.destroy(); }
    });
}

function startPipe(getSnapshot) {
    const marker = {id:randomId(), token:randomId()};
    const server = net.createServer(client => accept(client, marker.token, getSnapshot));
    server.maxConnections = 8;
    return new Promise((resolve, reject) => {
        server.on('error', reject);
        server.listen('\\\\.\\pipe\\cfattach-' + marker.id, () => resolve({server, marker}));
    });
}

module.exports = {HOST, ORIGIN, localPath, snapshot, problemHint, startPipe, readJSON, writeJSON, accept};
