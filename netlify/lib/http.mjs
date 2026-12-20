const noStore = { 'Cache-Control': 'no-store' };

export const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers: { ...noStore, ...headers } });
export const missingKey = () => json({ error: 'Gemini API key is missing on the server.' }, 503);

// Browser requests must originate from the same site. Direct HTTP clients
// can still use this public endpoint; this is not authentication.
export function checkRequest(request, method) {
  if (request.method !== method) return json({ error: 'Method not allowed.' }, 405, { Allow: method });
  const origin = request.headers.get('origin');
  if ((origin && origin !== new URL(request.url).origin) ||
      ['cross-site', 'same-site'].includes(request.headers.get('sec-fetch-site'))) {
    return json({ error: 'Cross-origin requests are not allowed.' }, 403);
  }
}

export function audioResponse(audio) {
  return new Response(audio, { headers: { ...noStore, 'Content-Type': 'audio/wav' } });
}
