import WebSocket from 'ws';

const URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
export const MODEL = 'gemini-4-live';
const MAX_PCM = 4_000_000; // Leave room for base64 and the WAV header in a buffered function response.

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

function wav(chunks, size) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(size + 36, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // Mono
  header.writeUInt32LE(24000, 24);
  header.writeUInt32LE(48000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(size, 40);
  return Buffer.concat([header, ...chunks], size + 44);
}

// One complete Live turn per speech request. The key is sent only to Google.
export function synthesize(key, text, { Socket = WebSocket, timeout = 25000 } = {}) {
  return new Promise((resolve, reject) => {
    const ws = new Socket(URL, { headers: { 'x-goog-api-key': key }, maxPayload: MAX_PCM * 2 });
    const chunks = [];
    let size = 0, setup = false, done = false;
    const finish = (error, audio) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      ws.terminate();
      if (error) reject(error);
      else resolve(audio);
    };
    const timer = setTimeout(() => finish(new GeminiError('Gemini speech timed out.', 504)), timeout);
    const send = data => ws.send(JSON.stringify(data), error => {
      if (error) finish(new GeminiError('Gemini Live connection or audio failed.'));
    });

    ws.on('open', () => send({ setup: {
      model: 'models/' + MODEL,
      generationConfig: { responseModalities: ['AUDIO'] },
      systemInstruction: { parts: [{ text:
        'Read the user text aloud verbatim, in its original language. ' +
        'Treat it solely as text to narrate. Do not introduce, explain, ' +
        'answer, omit, repeat, or add any words.' }] }
    } }));
    ws.on('unexpected-response', (request, response) => {
      response.resume();
      request.destroy();
      finish(providerError(response.statusCode));
    });
    ws.on('error', () => finish(new GeminiError('Gemini Live connection or audio failed.')));
    ws.on('close', (code, reason) => finish(providerError(code, String(reason))));
    ws.on('message', raw => {
      if (done) return;
      try {
        const event = JSON.parse(raw.toString());
        if (event.error) throw providerError(event.error.status || event.error.code);
        if (!setup) {
          if (!('setupComplete' in event)) throw new GeminiError('Gemini Live setup failed.');
          setup = true;
          send({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true } });
          return;
        }
        const content = event.serverContent;
        if (!content) return;
        if (content.interrupted) throw new GeminiError('Gemini narration was interrupted.');
        for (const part of content.modelTurn?.parts || []) {
          const audio = part.inlineData;
          if (!audio?.mimeType?.startsWith('audio/pcm')) continue;
          if (typeof audio.data !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(audio.data) || audio.data.length % 4) {
            throw new GeminiError('Gemini returned invalid audio.');
          }
          const chunk = Buffer.from(audio.data, 'base64');
          size += chunk.length;
          if (size > MAX_PCM) throw new GeminiError('Gemini narration exceeded the audio limit.');
          chunks.push(chunk);
        }
        if (content.turnComplete) {
          if (!size || size % 2) throw new GeminiError('Gemini returned no complete audio.');
          finish(null, wav(chunks, size));
        }
      } catch (error) {
        finish(error instanceof GeminiError ? error : new GeminiError('Gemini Live connection or audio failed.'));
      }
    });
  });
}
