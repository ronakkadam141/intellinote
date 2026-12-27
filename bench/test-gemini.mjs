const { GEMINI_API_KEY, MODEL } = process.env;
const start = performance.now();
const res = await fetch(
  `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
  {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ parts: [{ text: 'Say hello in one sentence.' }] }] }),
    signal: AbortSignal.timeout(90_000),
  },
);
console.log(res.status, Math.round(performance.now() - start), 'ms');
console.log((await res.text()).slice(0, 500));