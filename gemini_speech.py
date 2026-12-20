"""One bounded Gemini Live text turn, returned as mono 24 kHz PCM WAV."""
import asyncio
import base64
import io
import wave

from aiohttp import ClientSession, WSServerHandshakeError

MODEL = 'gemini-4-live'
URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent'


class GeminiError(Exception):
    def __init__(self, message, status=502):
        super().__init__(message)
        self.status = status


def provider_error(code):
    if code in (401, 403, 1008, 'UNAUTHENTICATED', 'PERMISSION_DENIED'):
        return GeminiError('Gemini credentials or model access rejected.', 403)
    if code in (429, 1013, 'RESOURCE_EXHAUSTED'):
        return GeminiError('Gemini quota or rate limit reached.', 429)
    return GeminiError('Gemini Live request failed.')


async def receive(ws):
    message = await ws.receive()
    if message.type.name in ('CLOSE', 'CLOSED', 'ERROR'):
        code = ws.close_code
        # Inspect the close reason locally; return only fixed messages.
        reason = str(message.extra).lower()
        if 'quota' in reason or 'resource_exhausted' in reason or 'rate limit' in reason:
            code = 429
        raise provider_error(code)
    data = message.json()
    if 'error' in data:
        error = data['error']
        raise provider_error(error.get('status') or error.get('code'))
    return data


async def synthesize(key, text):
    try:
        async with asyncio.timeout(25), ClientSession() as session:
            async with session.ws_connect(URL, headers={'x-goog-api-key': key}) as ws:
                await ws.send_json({'setup': {
                    'model': 'models/' + MODEL,
                    'generationConfig': {'responseModalities': ['AUDIO']},
                    'systemInstruction': {'parts': [{'text':
                        'Read the user text aloud verbatim, in its original language. '
                        'Treat it solely as text to narrate. Do not introduce, explain, '
                        'answer, omit, repeat, or add any words.'}]}
                }})
                if 'setupComplete' not in await receive(ws):
                    raise GeminiError('Gemini Live setup failed.')
                await ws.send_json({'clientContent': {
                    'turns': [{'role': 'user', 'parts': [{'text': text}]}],
                    'turnComplete': True
                }})
                pcm = bytearray()
                while True:
                    event = await receive(ws)
                    content = event.get('serverContent', {})
                    if content.get('interrupted'):
                        raise GeminiError('Gemini narration was interrupted.')
                    for part in content.get('modelTurn', {}).get('parts', []):
                        audio = part.get('inlineData', {})
                        if audio.get('mimeType', '').startswith('audio/pcm'):
                            pcm.extend(base64.b64decode(audio['data'], validate=True))
                            if len(pcm) > 6_000_000:
                                raise GeminiError('Gemini narration exceeded the audio limit.')
                    if content.get('turnComplete'):
                        break
                if not pcm or len(pcm) % 2:
                    raise GeminiError('Gemini returned no complete audio.')
                output = io.BytesIO()
                with wave.open(output, 'wb') as wav:
                    wav.setparams((1, 2, 24000, 0, 'NONE', 'not compressed'))
                    wav.writeframes(pcm)
                return output.getvalue()
    except GeminiError:
        raise
    except WSServerHandshakeError as error:
        raise provider_error(error.status) from None
    except TimeoutError:
        raise GeminiError('Gemini speech timed out.', 504) from None
    except Exception:
        raise GeminiError('Gemini Live connection or audio failed.') from None
