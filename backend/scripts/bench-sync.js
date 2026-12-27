// Run from the backend folder: node scripts/bench-sync.js
// Times one edit from a writer until every other client has received it.
const { setTimeout: sleep } = require('node:timers/promises');
const Y = require('yjs');
const WebSocket = require('ws');
const sync = require('y-protocols/sync');
const encoding = require('lib0/encoding');
const decoding = require('lib0/decoding');

const { API, WORKSPACE_ID, DOC_ID, OWNER_TOKEN, USERS = '2', N = '100' } = process.env;

async function getTicket(token) {
    const res = await fetch(`${API}/api/workspaces/${WORKSPACE_ID}/documents/${DOC_ID}/ws-ticket`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
    });
    const body = await res.json();
    const ticket = body.ticket ?? body.data?.ticket;
    if (!ticket) throw new Error(`no ticket: ${res.status} ${JSON.stringify(body)}`);
    return ticket;
}

function open(ticket) {
    const ws = new WebSocket(`${API.replace(/^http/, 'ws')}/ws/${DOC_ID}?ticket=${ticket}`);
    ws.binaryType = 'arraybuffer';
    return ws;
}

function syncMessage(write) {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 0); // 0 = sync
    write(encoder);
    return encoding.toUint8Array(encoder);
}

// Opens a socket and resolves once this client has received the server's document.
async function connect(token) {
    const ws = open(await getTicket(token));
    const doc = new Y.Doc();
    await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('sync timeout')), 15000);
        ws.onerror = () => reject(new Error('socket error'));
        ws.onopen = () => ws.send(syncMessage((e) => sync.writeSyncStep1(e, doc)));
        ws.onmessage = ({ data }) => {
            const decoder = decoding.createDecoder(new Uint8Array(data));
            if (decoding.readVarUint(decoder) !== 0) return;
            const reply = encoding.createEncoder();
            encoding.writeVarUint(reply, 0);
            const type = sync.readSyncMessage(decoder, reply, doc, 'server');
            if (encoding.length(reply) > 1) ws.send(encoding.toUint8Array(reply));
            if (type === sync.messageYjsSyncStep2) {
                clearTimeout(timer);
                resolve();
            }
        };
    });
    return { ws, doc };
}

function received(doc, key) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('not received')), 10000);
        const check = () => {
            if (!doc.getMap('bench').has(key)) return;
            clearTimeout(timer);
            doc.off('update', check);
            resolve();
        };
        doc.on('update', check);
    });
}

async function main() {
    const clients = [];
    for (let i = 0; i < Number(USERS); i++) clients.push(await connect(OWNER_TOKEN));
    const [writer, ...readers] = clients;

    const times = [];
    let failed = 0;
    for (let i = 0; i < Number(N); i++) {
        const key = crypto.randomUUID();
        const seen = readers.map(({ doc }) => received(doc, key));
        const before = Y.encodeStateVector(writer.doc);
        writer.doc.getMap('bench').set(key, true);
        const update = Y.encodeStateAsUpdate(writer.doc, before);
        const start = performance.now();
        writer.ws.send(syncMessage((e) => sync.writeUpdate(e, update)));
        try {
            await Promise.all(seen);
            times.push(performance.now() - start);
        } catch {
            failed++;
        }
        await sleep(200);
    }

    times.sort((a, b) => a - b);
    const pct = (p) => Math.round(times[Math.ceil(p * times.length) - 1]);
    console.log({ users: clients.length, ok: times.length, failed, p50: pct(0.5), p95: pct(0.95) });
    process.exit(0);
}

main().catch((err) => {
    console.error(err.message);
    process.exit(1);
});
