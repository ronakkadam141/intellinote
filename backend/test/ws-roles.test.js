// Run from the backend folder: node --test test/ws-roles.test.js
// Writes go to a separate "role-test" map, so document text is never touched.
const test = require('node:test');
const assert = require('node:assert/strict');
const { setTimeout: sleep } = require('node:timers/promises');
const Y = require('yjs');
const WebSocket = require('ws');
const sync = require('y-protocols/sync');
const encoding = require('lib0/encoding');
const decoding = require('lib0/decoding');

const { API, WORKSPACE_ID, DOC_ID, OWNER_TOKEN, VIEWER_TOKEN } = process.env;
for (const name of ['API', 'WORKSPACE_ID', 'DOC_ID', 'OWNER_TOKEN', 'VIEWER_TOKEN']) {
    assert.ok(process.env[name], `${name} is not set`);
}

async function getTicket(token) {
    const res = await fetch(`${API}/api/workspaces/${WORKSPACE_ID}/documents/${DOC_ID}/ws-ticket`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
    });
    const body = await res.json();
    const ticket = body.ticket ?? body.data?.ticket;
    assert.ok(ticket, `no ticket: ${res.status} ${JSON.stringify(body)}`);
    return ticket;
}

function open(ticket) {
    const ws = new WebSocket(`${API.replace(/^http/, 'ws')}/ws/${DOC_ID}?ticket=${ticket}`);
    ws.binaryType = 'arraybuffer';
    return ws;
}

// True if the server rejects the upgrade with 401, false if the socket opens.
const refused = (ws) => new Promise((resolve) => {
    ws.on('unexpected-response', (req, res) => { resolve(res.statusCode === 401); req.destroy(); });
    ws.on('open', () => { resolve(false); ws.close(); });
    ws.on('error', () => resolve(false));
});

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

// Sends one raw write, then asks the server (via a fresh client) whether it kept it.
async function writeReachesServer(token, kind) {
    const writer = await connect(token);
    const key = crypto.randomUUID();
    const before = Y.encodeStateVector(writer.doc);
    writer.doc.getMap('role-test').set(key, true);
    writer.ws.send(syncMessage((e) => {
        if (kind === 'update') sync.writeUpdate(e, Y.encodeStateAsUpdate(writer.doc, before));
        else sync.writeSyncStep2(e, writer.doc, before);
    }));
    await sleep(1500);
    writer.ws.close();

    const reader = await connect(OWNER_TOKEN);
    const stored = reader.doc.getMap('role-test').has(key);
    reader.ws.close();
    return stored;
}

for (const kind of ['update', 'syncStep2']) {
    // Control: proves the test can detect a successful write.
    test(`owner ${kind} is applied`, async () => {
        assert.equal(await writeReachesServer(OWNER_TOKEN, kind), true);
    });

    test(`viewer ${kind} is blocked`, async () => {
        assert.equal(await writeReachesServer(VIEWER_TOKEN, kind), false);
    });
}

test('invalid ticket is refused', { timeout: 20000 }, async () => {
    assert.equal(await refused(open('bogus')), true);
});

test('used ticket is refused', { timeout: 20000 }, async () => {
    const ticket = await getTicket(OWNER_TOKEN);
    const first = open(ticket);
    await new Promise((resolve) => { first.onopen = resolve; });
    assert.equal(await refused(open(ticket)), true);
    first.close();
});
