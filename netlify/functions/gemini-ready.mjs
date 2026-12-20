import { checkRequest, json, missingKey } from '../lib/http.mjs';

export const config = { path: '/api/gemini-ready' };

export default function ready(request) {
  return checkRequest(request, 'GET') ||
    (process.env.GEMINI_API_KEY?.trim() ? json({ status: 'ready' }) : missingKey());
}
