import { GeminiError, synthesize } from '../lib/gemini.mjs';

const headers = { 'Cache-Control': 'no-store' };
const json = (body, status = 200) => Response.json(body, { status, headers });

export default async function speech(request) {
  if (!['GET', 'POST'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405);
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: 'Gemini API key is missing on the server.' }, 503);
  // Readiness checks configuration only. Synthesis verifies provider access.
  if (request.method === 'GET') return json({ status: 'ready' });

  let text;
  try {
    ({ text } = await request.json());
    if (typeof text !== 'string' || !text.trim() || text.length > 2000) throw new Error();
  } catch {
    return json({ error: 'Invalid Gemini text.' }, 400);
  }
  try {
    const audio = await synthesize(key, text);
    return new Response(audio, { headers: { ...headers, 'Content-Type': 'audio/wav' } });
  } catch (error) {
    if (error instanceof GeminiError) return json({ error: error.message }, error.status);
    return json({ error: 'Gemini Live connection or audio failed.' }, 502);
  }
}
