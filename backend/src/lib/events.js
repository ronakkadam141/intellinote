// Live updates to signed-in browsers (server-sent events).
// Connections are held in memory, so this assumes a single backend instance.
const Notification = require('../models/Notification');

const clients = new Map(); // userId -> Set of open responses

function subscribe(req, res) {
    const userId = String(req.user.id);
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    if (!clients.has(userId)) clients.set(userId, new Set());
    clients.get(userId).add(res);

    const heartbeat = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => {
        clearInterval(heartbeat);
        clients.get(userId)?.delete(res);
        if (!clients.get(userId)?.size) clients.delete(userId);
    });
}

function push(userId, payload = {}) {
    clients.get(String(userId))?.forEach((res) => res.write(`data: ${JSON.stringify(payload)}\n\n`));
}

// Saves a message for someone (so it waits if they are offline) and pushes it.
// A failure here must not fail the action that caused it.
async function notify(userId, message, payload) {
    try {
        await Notification.create({ userId, message });
        push(userId, payload);
    } catch (err) {
        console.error('[events] notify failed:', err.message);
    }
}

module.exports = { subscribe, push, notify };
