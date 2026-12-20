import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocketServer } from 'ws';
import ready, { config as readyConfig } from './netlify/functions/gemini-ready.mjs';
import { createSpeechHandler, config as speechConfig } from './netlify/functions/gemini-speech.mjs';
import { GeminiError, synthesize } from './netlify/lib/gemini.mjs';

const origin = 'https://reciter.example';
const request = (body, options = {}) => new Request(origin + speechConfig.path, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
  body: JSON.stringify(body), ...options
});

function useKey(t, key) {
  const previous = process.env.GEMINI_API_KEY;
  if (key === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = key;
  t.after(() => {
    if (previous === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous;
  });
}

test('Netlify paths, readiness, methods and cross-origin safeguards require no service key', async t => {
  useKey(t, 'private-provider-key');
  assert.equal(readyConfig.path, '/api/gemini-ready');
  assert.equal(speechConfig.path, '/api/gemini-speech');
  const response = ready(new Request(origin + readyConfig.path));
  assert.deepEqual(await response.json(), { status: 'ready' });
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(ready(new Request(origin + readyConfig.path, { method: 'POST' })).status, 405);
  const speech = createSpeechHandler(() => assert.fail('Unexpected provider request'));
  assert.equal((await speech(new Request(origin + speechConfig.path))).status, 405);
  assert.equal((await speech(request({ text: 'Read this.' }, {
    headers: { 'Content-Type': 'application/json', Origin: 'https://another.example' }
  }))).status, 403);
  assert.equal((await speech(request({ text: 'Read this.' }, {
    headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' }
  }))).status, 403);
});

test('missing configuration returns explicit 503 from both endpoints', async t => {
  useKey(t, undefined);
  const speech = createSpeechHandler(() => assert.fail('Missing key must not call Google'));
  for (const response of [ready(new Request(origin + readyConfig.path)), await speech(request({ text: 'Hello' }))]) {
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'Gemini API key is missing on the server.' });
  }
});

test('speech validates bounds, returns binary WAV, caches successes and sanitizes errors', async t => {
  useKey(t, 'private-provider-key');
  const calls = [];
  const bytes = Buffer.from('RIFF-test-audio');
  const speech = createSpeechHandler(async (key, text) => {
    calls.push({ key, text });
    if (text === 'quota') throw new GeminiError('Gemini quota or rate limit reached.', 429);
    if (text === 'error') throw new Error('private-provider-key');
    return bytes;
  });
  for (const invalid of [null, {}, { text: '' }, { text: 42 }, { text: ' '.repeat(5) }, { text: 'x'.repeat(2001) }]) {
    assert.equal((await speech(request(invalid))).status, 400);
  }
  assert.equal((await speech(request(null, { body: '{invalid' }))).status, 400);
  assert.equal((await speech(request({ text: 'Read this.' }, { headers: { 'Content-Type': 'text/plain' } }))).status, 400);
  assert.equal(calls.length, 0);
  for (let i = 0; i < 2; i++) {
    const response = await speech(request({ text: 'Read this.' }));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), 'audio/wav');
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  }
  assert.deepEqual(calls, [{ key: 'private-provider-key', text: 'Read this.' }]);
  assert.equal((await speech(request({ text: 'quota' }))).status, 429);
  assert.equal((await speech(request({ text: 'quota' }))).status, 429);
  assert.equal(calls.length, 3);
  const error = await speech(request({ text: 'error' }));
  assert.equal(error.status, 502);
  assert.doesNotMatch(await error.text(), /private-provider-key/);
});

async function mockLive(t, respond) {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await once(server, 'listening');
  t.after(() => {
    for (const client of server.clients) client.terminate();
    return new Promise(resolve => server.close(resolve));
  });
  const messages = [];
  let header;
  server.on('connection', (ws, req) => {
    header = req.headers['x-goog-api-key'];
    ws.on('message', raw => {
      const message = JSON.parse(raw.toString());
      messages.push(message);
      if (message.setup) ws.send(JSON.stringify({ setupComplete: {} }));
      else respond(ws);
    });
  });
  return { url: 'ws://127.0.0.1:' + server.address().port, messages, header: () => header };
}

test('Live protocol sends setup and one text turn, concatenates PCM and produces 24 kHz mono WAV', async t => {
  const pcm = Buffer.from([1, 2, 3, 4]);
  const mock = await mockLive(t, ws => {
    for (const data of [pcm, pcm]) {
      ws.send(JSON.stringify({ serverContent: { modelTurn: { parts: [
        { inlineData: { mimeType: 'audio/pcm;rate=24000', data: data.toString('base64') } }
      ] } } }));
    }
    ws.send(JSON.stringify({ serverContent: { turnComplete: true } }));
  });
  const audio = await synthesize('test-key', 'Read me.', mock);
  assert.equal(mock.header(), 'test-key');
  assert.equal(mock.messages[0].setup.model, 'models/gemini-4-live');
  assert.deepEqual(mock.messages[0].setup.generationConfig.responseModalities, ['AUDIO']);
  assert.deepEqual(mock.messages[1].clientContent, { turns: [{ role: 'user', parts: [{ text: 'Read me.' }] }], turnComplete: true });
  assert.equal(audio.toString('ascii', 0, 4), 'RIFF');
  assert.equal(audio.readUInt32LE(4), audio.length - 8);
  assert.equal(audio.toString('ascii', 8, 12), 'WAVE');
  assert.equal(audio.readUInt16LE(22), 1);
  assert.equal(audio.readUInt32LE(24), 24000);
  assert.equal(audio.readUInt16LE(34), 16);
  assert.equal(audio.readUInt32LE(40), 8);
  assert.deepEqual(audio.subarray(44), Buffer.concat([pcm, pcm]));
});

test('Live rejects interruption, empty or invalid audio, provider errors, and timeout', async t => {
  const cases = [
    [{ serverContent: { interrupted: true } }, /interrupted/, 502],
    [{ serverContent: { turnComplete: true } }, /no complete audio/, 502],
    [{ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: '!!!!' } }] } } }, /invalid audio/, 502],
    [{ error: { status: 'RESOURCE_EXHAUSTED', message: 'secret' } }, /quota/, 429],
    [{ error: { status: 'PERMISSION_DENIED', message: 'secret' } }, /credentials/, 403],
    [null, /timed out/, 504]
  ];
  for (const [event, match, status] of cases) {
    const mock = await mockLive(t, ws => { if (event) ws.send(JSON.stringify(event)); });
    await assert.rejects(synthesize('test-key', 'Read me.', { ...mock, timeout: 500 }), error => {
      assert.match(error.message, match);
      assert.equal(error.status, status);
      assert.doesNotMatch(error.message, /secret|test-key/);
      return true;
    });
  }
});
