import { checkRequest, json, missingKey, audioResponse } from '../lib/http.mjs';
import { synthesize, GeminiError } from '../lib/gemini.mjs';

export const config = {
  path: '/api/gemini-speech',
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};

export function createSpeechHandler(generate = synthesize) {
  // Best-effort warm-instance cache, bounded like the previous server cache.
  const cache = new Map();
  return async request => {
    const invalidRequest = checkRequest(request, 'POST');
    if (invalidRequest) return invalidRequest;
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key) return missingKey();
    let text;
    try {
      if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') throw new Error();
      const raw = await request.text();
      if (raw.length > 16000) throw new Error();
      ({ text } = JSON.parse(raw));
      if (typeof text !== 'string' || !text.trim() || Array.from(text).length > 2000) throw new Error();
    } catch {
      return json({ error: 'Invalid Gemini text.' }, 400);
    }
    try {
      let audio = cache.get(text);
      if (!audio) audio = await generate(key, text);
      cache.delete(text);
      cache.set(text, audio);
      if (cache.size > 16) cache.delete(cache.keys().next().value);
      return audioResponse(audio);
    } catch (error) {
      return error instanceof GeminiError ? json({ error: error.message }, error.status) :
        json({ error: 'Gemini Live connection or audio failed.' }, 502);
    }
  };
}

export default createSpeechHandler();
