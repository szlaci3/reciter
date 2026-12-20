# Reciter

Your daily learning, spoken.

Reciter is a personal listening app with Device voice and Gemini TTS using Gemini 4 Live. The static frontend and the Gemini speech service run on Netlify. Edge TTS appears as a temporarily unavailable option. Existing Edge selections automatically migrate to Device voice, while existing Gemini and Device preferences are retained.

## Netlify deployment

Connect the repository to a Netlify site. The checked-in `netlify.toml` sets Node 22, runs `npm run build`, publishes `dist/`, and bundles the two functions in `netlify/functions/` with esbuild. The site needs no Python process or separate speech host.

Set `GEMINI_API_KEY` in the Netlify project's environment variables, scoped to **Functions**, for each deploy context that should have Gemini (including Deploy Previews for acceptance testing). Use a Google API key with access to `gemini-4-live`. Store the value as a secret in Netlify; the build, static files and client requests never contain it. Device voice works even when the variable is missing. No service address, allowed-origin list or Service Access Key is needed.

The two same-origin paths are `GET /api/gemini-ready` (configuration check) and `POST /api/gemini-speech` (one JSON object with `text`, up to 2,000 characters, returning a WAV). Google is contacted only during synthesis. Invalid input, missing configuration, provider failures and timeouts return bounded errors without provider secrets. The speech endpoint blocks cross-origin browser requests and applies Netlify's per-IP/domain rate limit of 60 requests per minute. The endpoint remains public to direct HTTP clients, so a client may consume the project's provider quota. Use the provider's quota and billing controls to stay within the intended budget. Netlify and Gemini both have usage limits. See [Netlify function limits](https://docs.netlify.com/build/functions/configuration/) and [Netlify rate limiting](https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/).

For existing installations, deploy to the same Netlify origin whenever possible so IndexedDB documents, learning packages, progress and settings remain available. Export the library from the original site before migrating to a different origin, then import it on the new site. The old connection settings are obsolete; the browser clears the old session access key.

## Local development and verification

With Node.js 22 or newer and npm:

```powershell
npm ci
npm test
npm run build
```

The build copies only allowlisted frontend files into `dist/`. For full local integration, install or run Netlify CLI and use `netlify dev` with the API key available in the local environment. For example, `npx netlify-cli dev --dir dist` after the build. Open the URL printed by the CLI. This is a development convenience; no personal computer is required for the deployed app.

The automated tests exercise the player and UI, IndexedDB migration, library and learning-package behavior, same-origin API request validation, WAV assembly from a mock Live WebSocket, provider error handling, timeouts, cache, cancellation, prefetch and immediate Device voice fallback. They use mocked speech/audio for playback; real audio quality and device permissions need manual testing.

To test a deploy preview, open it and select Gemini TTS. Click **Connect / retry selected engine**, wait for the readiness message, and press Play. Look for **Actual: Gemini TTS · gemini-4-live** and request latency while listening. Readiness alone checks the variable; successful actual Gemini playback requires real WAV audio. In the network panel check that the speech requests use the preview's same origin and return HTTP 200 with `audio/wav`. If the service is missing its key or synthesis fails, the status identifies Device voice as the actual engine and includes a reason.

## Content library

The library and backup controls preserve existing documents when you reload the same site in the same browser.

Choose a colored document card to open its title and text in the editor and load it into the existing player. **New document** creates an empty document ready for editing. Titles, text and topic tags save automatically; wait for **Saved on this device** before closing the page. Editing text or changing documents stops playback and resets the passage. Renaming, tagging, searching and sorting preserve the current playback position. The last selected document opens again on reload; playback position is not saved across reloads.

Each document has a stable ID, title, text, identity color, creation/modification timestamps, and a revision used to detect conflicting edits from another tab. The twelve dark colors all support white text at a contrast ratio of at least 4.5:1. Colors persist after renaming, editing, and reloading; all palette colors are used before reuse. Cards start in creation order. **Sort by** offers oldest/newest created, recently updated, and title A–Z. **Search** matches all entered words across title, full text and tags, ignoring case. **Topic** filters by a tag; search and topic filters work together. Filtering does not change the open document. View controls reset on reload.

Enter comma-separated **Topic tags** in the editor. Empty and repeated tags are removed, ignoring case; tags do not control document identity colors. **Duplicate** saves pending edits, then opens an independent copy with its own ID and a different color from the source, retaining the text and tags.

**Move to Trash** retains the document and its color. Choose **Show → Trash** and open a card to view/listen to its read-only contents, **Restore** it, or **Delete permanently**. Permanent deletion is available only in Trash and asks for confirmation naming the document. Trash is never automatically emptied. Restore retains the original ID, creation date, content, tags and color. Trashing or deleting the selected document opens another active document if available; otherwise the editor and player are empty until you choose or create one. Emptying the library does not reimport the old pasted text.

Database version 2 adds tags and Trash metadata to existing records without replacing their IDs, text, colors, timestamps or revisions. Saves, duplicates, Trash/restore and deletion use revision checks and transactions so stale tabs cannot silently overwrite or delete newer changes. Failed actions retain the document and can be retried; retrying permanent deletion asks for confirmation again. Backup and transfer are available below the library cards.

The previous saved text becomes the first document once, without removing its original local-storage copy. If no saved text exists, the initial welcome text becomes the first document. Database saves are serialized; switching documents waits for pending edits to save. Save failures retain the visible draft and block switching, with a **Retry** action. Conflicting edits from another tab are not overwritten silently: copy the draft before reloading. If IndexedDB is unavailable at startup, the previous text remains available for listening, but the page explicitly reports that editing will not be saved.

The library belongs to this browser profile and website origin (scheme, address, and port). It does not sync to another device or follow a move to a different website origin. Clearing browser data, browser storage eviction, or ending a private-browsing session can remove it. Use Export database to keep a separate backup and Import/Add to transfer it to another browser or device. The hosted site needs internet access to load.

## Backup and transfer

Open **Backup and transfer** below the library cards:

- **Export database** saves pending edits and prepares a snapshot of all documents, including Trash. Tap **Save backup file** to save the JSON file in Files/Downloads. Preparing the link does not itself save a file outside the browser. A newly prepared export replaces the earlier download link.
- **Import database** validates a chosen backup and shows the incoming/current document and Trash counts. **Replace library…** then asks for final confirmation before replacing the entire library, including Trash. Export the current library first if you want to retain a recoverable copy. Empty backups can replace the library with an empty one.
- **Add to database** shows new documents, identical matches and conflicts. Existing documents remain unchanged. Matching IDs with identical title, text, tags, color, dates and Trash state are skipped (internal revisions are ignored). For differing matching IDs, choose **Keep both** (default) or **Keep existing**. Keep both creates imported copies with new IDs, different colors from the existing documents and an “(imported copy)” title suffix. Other content and Trash state are retained. Repeating Keep both can create further copies; the preview shows conflicts each time. Documents with different IDs are treated as separate, even if their text matches.

Backups preserve IDs, titles, text, tags, identity colors, timestamps, Trash state and selected document. Imported conflict copies get new identities as described above. Voice preferences, audio and the old localStorage text copy are not exported or replaced. Importing stops playback and refreshes the editor; export/review does not stop it. Add retains the current selection when available; replacement uses the backup's selection. Files are read locally and never sent to the speech service.

Files must use the Reciter JSON format (`format: "reciter-library"`, `version: 1`, `schemaVersion: 2`, numeric `exportedAt`, `selectedId`, and `documents`). Validation checks every document, unique IDs, field types, dates, revisions, readable dark colors, tags and the selection reference. Limits are 25 MiB and 10,000 documents; an additive result must also remain exportable within those limits. Unsupported versions and malformed files are rejected before import.

Imports commit in one database transaction: storage/quota failures roll back the document, selection and metadata changes. Editing the library after preview invalidates the review, so select the file again. Replacement advances internal revisions and a library generation marker to prevent stale tabs from overwriting restored data; those tabs must reload, preserving any unsaved draft first. The imported library is marked migrated, so an empty import does not resurrect the old pasted text. These operations transfer files; they do not provide automatic sync.

## Daily learning packages

Import a JSON learning package under **Daily listening**. Review and apply it, then open its dated card to see Must / Should / Can topics. Tap a topic to listen, or use the package Play button to start the first unfinished topic. Playback continues through the sections; a completed package can be replayed. The bottom player and package button control the same audio.

Progress saves automatically. Reopening restores the current spoken-segment boundary without autoplay; a short fragment may repeat. Export listening progress and give that JSON file to the preparation skill in Codex. Ratings and full source versions stay there.

Reimporting a package updates matching topics. Unchanged text retains progress; changed text starts afresh. Trash updates are explicit. For corrections, use the preparation skill so the full and shortened versions agree. Conflicting mobile edits are preserved and reported.

Database backups now include packages and progress (schema 3); older schema-2 backups remain importable. **Import learning package** is separate from backup **Add to database**, which retains its existing conflict choices.

Reload the same Netlify site to use the update. Real iPhone playback and file-picker verification remains necessary.


## Playback and fallback

Choose **Device voice** for immediate browser speech. Daniel, British English, is the preferred phone voice at pitch 1.4 when available; another installed browser voice may be selected. Device voice makes no speech-service requests, including on page load or Connect.

Gemini uses the selected device voice immediately while checking an unverified or idle speech service in the background. Connection checks make at most six attempts, each capped at 12 seconds, separated by three seconds. Missing server configuration and invalid readiness responses stop retries. Once ready, Reciter prepares the next unread segment while device speech continues. It switches at a segment boundary only when matching audio is already available. Passage boundaries remain fixed during fallback so changing engines cannot skip or repeat text.

After a failed request or exhausted readiness checks, device speech continues for the rest of that passage. The next passage automatically retries Gemini. An ongoing connection check is allowed to finish. Connect can also retry during playback. Stop, navigation, text/document changes, source changes and completion cancel pending connection and audio work in the browser.

Gemini uses exactly [gemini-4-live](https://aistudio.google.com/docs/models/gemini-4-live) on the [Live WebSocket API](https://ai.google.dev/api/live). The Netlify function opens one bounded text turn, requests verbatim narration, collects complete PCM, and returns a mono 24 kHz WAV. The provider deadline is 25 seconds; the browser speech request deadline is 29 seconds. WAV audio is capped at 4 MB of PCM to fit Netlify's buffered response limit. Successful identical text may be cached in a warm function instance (16 chunks, no disk persistence). Audio is requested once per chunk; failures use device fallback. Gemini is generative and may misread, omit or add words.

Gemini groups complete sentences into chunks with a target of 300 characters and hard limit of 900 characters, preferring punctuation or whitespace when splitting long sentences. Numeric Wikipedia citations, quotes and common abbreviations are handled conservatively. Device-only playback uses the original 220-character chunks. The current passage retains its boundaries across fallback. While Gemini audio plays, one upcoming segment is prefetched, including the first segment of the next passage. Audio is reused at the boundary, and mismatched or canceled preparation is discarded. A prefetched but unused chunk may consume provider quota.

Switching sources stops playback. Press Play to restart the current passage with the chosen source. Pause retains the current Gemini audio position and Resume continues within the same recording. Phone speech uses native browser pause/resume. Stop followed by Play restarts the passage. Pausing during preparation keeps the result silent and pausing between passages waits for Resume. Previous/Next and the passage selector navigate passages. Editing text stops playback and resets position. Speed applies to both engines; pitch applies to Device voice. Gemini uses its default voice, with HTML audio playback speed adjusted per segment.

Mobile browsers may require another tap after an asynchronous handoff. If playback is blocked, tap Play again. Where supported, Media Session play/pause controls use the same functions as the buttons. Audio play/pause events synchronize the player when headset controls act on the audio element. When returning to the site, the player checks for paused or frozen Gemini audio and offers Resume with its current position. Native Device voice has separate browser-dependent behavior. Screen locking, headset and audio-focus behavior still require real-device verification.

### Repeatable manual evaluation

1. On the same browser and device, select Device voice (Daniel if available), then Gemini TTS. Use 1.0x speed, the same text and gap. For Gemini, connect and wait for readiness before pressing Play. Record the selected and actual engine; count only segments identified as the intended engine. A fallback shows the reason and Device voice.
2. Pronunciation and narration: read aloud "The wind wound around the winding road. Dr. Smith read the record yesterday. On 3 May, I paid £12.50 for a live recording." Rate pronunciation, emphasis, rhythm and naturalness separately.
3. Long-text accuracy: paste 1,000–2,000 words of known text, with numbered paragraphs, names, quotations and numbers. Listen while following the text, mark omissions, additions and repetitions, and note segment transitions and passage navigation. Repeat using the same learning-package topic if relevant.
4. Latency: record Play-to-audible onset with a stopwatch and the displayed audio request milliseconds for each Gemini chunk (includes network, synthesis and download; may include server cache hits). Record gaps at segment boundaries. Use fresh text for uncached comparisons because a warm function instance may reuse recent audio.
5. Quota: in [Google AI Studio usage](https://aistudio.google.com/usage), select the project associated with the server key. Record usage and rate limits before and after each Gemini trial, allowing for dashboard delay. Check your project's tier and billing settings before long tests. A prefetched but unused chunk can consume quota. Record any quota fallback separately.
6. On iPhone with AirPods paired, for each engine start playback in the foreground, lock the screen, and listen across at least two chunk boundaries and one passage gap. Use AirPods play/pause and lock-screen play/pause, return to the page, then resume and navigate to another passage. Record whether audio continues, controls respond, position is retained and fallback occurs. Repeat after interrupting with another audio app. The shared audio path does not establish hardware behavior until tested.
