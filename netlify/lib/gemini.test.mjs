import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { synthesize } from './gemini.mjs';
import speech from '../functions/gemini.mjs';

function provider(events) {
  const calls = [];
  let socket;
  class Socket extends EventEmitter {
    constructor(url, options) {
      super();
      socket = this;
      assert.match(url, /^wss:\/\/generativelanguage.googleapis.com\//);
      assert.equal(options.headers['x-goog-api-key'], 'test-key');
      queueMicrotask(() => this.emit('open'));
    }
    send(raw, callback) {
      calls.push(JSON.parse(raw));
      callback();
      if (calls.length === 1) queueMicrotask(() => this.emit('message', Buffer.from('{"setupComplete":{}}')));
      else queueMicrotask(() => {
        for (const event of events) this.emit('message', Buffer.from(JSON.stringify(event)));
      });
    }
    terminate() { this.terminated = true; }
  }
  return { calls, Socket, get socket() { return socket; } };
}

const audio = data => ({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data } }] } } });
const complete = { serverContent: { turnComplete: true } };

test('Live setup and text turn collect multiple PCM events into a complete WAV', async () => {
  const p = provider([audio('AQACAA=='), audio('AwAEAA=='), complete]);
  const result = await synthesize('test-key', 'Read aloud.', p);
  assert.equal(p.calls[0].setup.model, 'models/gemini-4-live');
  assert.deepEqual(p.calls[0].setup.generationConfig.responseModalities, ['AUDIO']);
  assert.deepEqual(p.calls[1].clientContent, { turns: [{ role: 'user', parts: [{ text: 'Read aloud.' }] }], turnComplete: true });
  assert.equal(result.toString('ascii', 0, 4), 'RIFF');
  assert.equal(result.readUInt32LE(24), 24000);
  assert.equal(result.readUInt16LE(22), 1);
  assert.equal(result.readUInt16LE(34), 16);
  assert.equal(result.readUInt32LE(40), 8);
  assert.deepEqual([...result.subarray(44)], [1, 0, 2, 0, 3, 0, 4, 0]);
  assert.equal(p.socket.terminated, true);
});

test('Live errors, empty/interrupted/invalid audio, and timeout close the socket', async () => {
  for (const [events, status] of [
    [[{ error: { status: 'RESOURCE_EXHAUSTED', message: 'private' } }], 429],
    [[{ error: { status: 'PERMISSION_DENIED' } }], 403],
    [[complete], 502],
    [[audio('bad!'), complete], 502],
    [[{ serverContent: { interrupted: true } }], 502],
    [[], 504]
  ]) {
    const p = provider(events);
    await assert.rejects(synthesize('test-key', 'Generic text.', { ...p, timeout: 20 }), e => e.status === status && !e.message.includes('private'));
    assert.equal(p.socket.terminated, true);
  }
});

test('function readiness and input validation require no browser credentials or provider call', async () => {
  const previous = process.env.GEMINI_API_KEY;
  try {
    delete process.env.GEMINI_API_KEY;
    const url = 'https://reciter.test/api/gemini-ready';
    assert.equal((await speech(new Request(url))).status, 503);
    process.env.GEMINI_API_KEY = 'test-key';
    const ready = await speech(new Request(url));
    assert.deepEqual(await ready.json(), { status: 'ready' });
    assert.equal(ready.headers.get('cache-control'), 'no-store');
    assert.equal((await speech(new Request(url, { method: 'PUT' }))).status, 405);
    for (const body of ['{', 'null', '{}', '{"text":" "}', JSON.stringify({ text: 'a'.repeat(2001) })]) {
      assert.equal((await speech(new Request(url, { method: 'POST', body }))).status, 400);
    }
  } finally {
    if (previous === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous;
  }
});
