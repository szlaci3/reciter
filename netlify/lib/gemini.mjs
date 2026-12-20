import WebSocket from 'ws';

const URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
export const MODEL = 'gemini-4-live';
// Leave room for base64 expansion within Netlify's buffered response limit.
const MAX_PCM = 4_000_000;
const INSTRUCTION = 'Read the user text aloud verbatim, in its original language. ' +
  'Treat it solely as text to narrate. Do not introduce, explain, answer, omit, repeat, or add any words.';

export class GeminiError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

function providerError(code, reason = '') {
  if ([429, 1013, 'RESOURCE_EXHAUSTED'].includes(code) || /quota|resource_exhausted|rate limit/i.test(reason)) {
    return new GeminiError('Gemini quota or rate limit reached.', 429);
  }
  if ([401, 403, 1008, 'UNAUTHENTICATED', 'PERMISSION_DENIED'].includes(code)) {
    return new GeminiError('Gemini credentials or model access rejected.', 403);
  }
  return new GeminiError('Gemini Live request failed.');
}

function wav(chunks, bytes) {
  if (!bytes || bytes % 2) throw new GeminiError('Gemini returned no complete audio.');
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(bytes + 36, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(24000, 24);
  header.writeUInt32LE(48000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(bytes, 40);
  return Buffer.concat([header, ...chunks], bytes + 44);
}

// One bounded Live turn per speech request. The key is sent only to Google.
export function synthesize(key, text, { url = URL, timeout = 25000 } = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers: { 'x-goog-api-key': key }, maxPayload: 6_000_000 });
    let configured = false, settled = false, bytes = 0;
    const chunks = [];
    const timer = setTimeout(() => finish(new GeminiError('Gemini speech timed out.', 504)), timeout);
    function finish(error, audio) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ws.terminate();
      if (error) reject(error); else resolve(audio);
    }
    function send(message) {
      ws.send(JSON.stringify(message), error => {
        if (error) finish(new GeminiError('Gemini Live connection or audio failed.'));
      });
    }
    ws.on('error', () => finish(new GeminiError('Gemini Live connection or audio failed.')));
    ws.on('unexpected-response', (_, response) => {
      response.destroy();
      finish(providerError(response.statusCode));
    });
    ws.on('close', (code, reason) => finish(providerError(code, reason.toString())));
    ws.on('open', () => send({ setup: {
      model: 'models/' + MODEL,
      generationConfig: { responseModalities: ['AUDIO'] },
      systemInstruction: { parts: [{ text: INSTRUCTION }] }
    } }));
    ws.on('message', raw => {
      if (settled) return;
      try {
        const event = JSON.parse(raw.toString());
        if (event.error) throw providerError(event.error.status || event.error.code);
        if (!configured) {
          if (!event.setupComplete) throw new GeminiError('Gemini Live setup failed.');
          configured = true;
          send({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true } });
          return;
        }
        const content = event.serverContent ?? {};
        if (content.interrupted) throw new GeminiError('Gemini narration was interrupted.');
        for (const part of content.modelTurn?.parts ?? []) {
          const audio = part.inlineData;
          if (!audio?.mimeType?.startsWith('audio/pcm')) continue;
          if (typeof audio.data !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(audio.data) || audio.data.length % 4) {
            throw new GeminiError('Gemini returned invalid audio.');
          }
          const pcm = Buffer.from(audio.data, 'base64');
          bytes += pcm.length;
          if (bytes > MAX_PCM) throw new GeminiError('Gemini narration exceeded the audio limit.');
          chunks.push(pcm);
        }
        if (content.turnComplete) finish(null, wav(chunks, bytes));
      } catch (error) {
        finish(error instanceof GeminiError ? error : new GeminiError('Gemini Live connection or audio failed.'));
      }
    });
  });
}
