const { AI_URL, TOKEN, BODY, N = '50' } = process.env;
const times = [];
let failed = 0;

for (let i = 1; i <= Number(N); i++) {
  const start = performance.now();
  try {
    const res = await fetch(AI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
      body: BODY,
      signal: AbortSignal.timeout(60_000),
    });
    const reply = await res.text();
    const ms = Math.round(performance.now() - start);
    if (res.status === 429) { console.log('Rate limited, stopping:', reply); break; }
    if (!res.ok) throw new Error(`HTTP ${res.status} ${reply}`);
    times.push(ms);
    console.log(i, 'ok', ms, 'ms');
  } catch (err) {
    failed++;
    console.log(i, err.message);
  }
  if (i < Number(N)) await new Promise((r) => setTimeout(r, 6000));
}

times.sort((a, b) => a - b);
const pct = (p) => times[Math.ceil(p * times.length) - 1];
console.log({ ok: times.length, failed, p50: pct(0.5), p95: pct(0.95) });
