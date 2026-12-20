# Reciter

Your daily learning, spoken.

Reciter is a static Netlify application with Device voice and Gemini TTS using Gemini 4 Live. Edge TTS is temporarily unavailable. Existing Edge selections migrate to Device voice. Documents, learning progress and playback preferences remain in browser storage.

## Deploy on Netlify

Connect this repository to a Netlify site. The checked-in `netlify.toml` sets the build command (`npm run build`), publish directory (`dist`), and Node.js Functions directory (`netlify/functions`). The build pins Node 22. Configure the following environment variable in Netlify's environment settings:

- `GEMINI_API_KEY` — Google Gemini API key with access to `gemini-4-live`. Scope it to Functions, including Deploy Previews for acceptance testing. Device voice remains available if the key is absent.

The browser calls same-origin `/api/gemini-ready` and `/api/gemini-speech`. No connection address or access key is entered in Reciter. The function checks configuration on GET and opens a bounded outbound Live WebSocket on POST. It returns mono 24 kHz PCM WAV only after a complete turn. The provider timeout is 25 seconds, audio is bounded to 4 MB, and the browser has a 29-second synthesis timeout. These fit Netlify's [synchronous function limits](https://docs.netlify.com/build/functions/configuration/). No additional hosted service is required.

The Gemini key never enters the static build or browser. The speech endpoint is publicly callable wherever the app is publicly accessible. Use a dedicated provider project/key with appropriate quota and billing limits and monitor usage. Netlify and Gemini usage count against their respective plan allowances. Availability and free-tier access for the exact model depend on the provider account. See [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing) and [Netlify usage](https://docs.netlify.com/manage/accounts-and-billing/billing/).

A deployment on the existing site keeps its origin and browser data. If moving to a different origin, export the library and progress first and import on the new site. Deploy Previews have separate browser storage.

For local development, install dependencies with `npm ci`, build with `npm run build`, and use [Netlify Dev](https://docs.netlify.com/api-and-cli-guides/cli-guides/local-development/) to serve the frontend and functions. Set the key privately in the process environment if testing Gemini. Device voice also works with static hosting alone.

## Content library

The storage upgrade preserves existing documents on the same website origin.

Choose a colored document card to open its title and text in the editor and load it into the existing player. **New document** creates an empty document ready for editing. Titles, text and topic tags save automatically; wait for **Saved on this device** before closing the page. Editing text or changing documents stops playback and resets the passage. Renaming, tagging, searching and sorting preserve the current playback position. The last selected document opens again on reload; playback position is not saved across reloads.

Each document has a stable ID, title, text, identity color, creation/modification timestamps, and a revision used to detect conflicting edits from another tab. The twelve dark colors all support white text at a contrast ratio of at least 4.5:1. Colors persist after renaming, editing, and reloading; all palette colors are used before reuse. Cards start in creation order. **Sort by** offers oldest/newest created, recently updated, and title A–Z. **Search** matches all entered words across title, full text and tags, ignoring case. **Topic** filters by a tag; search and topic filters work together. Filtering does not change the open document. View controls reset on reload.

Enter comma-separated **Topic tags** in the editor. Empty and repeated tags are removed, ignoring case; tags do not control document identity colors. **Duplicate** saves pending edits, then opens an independent copy with its own ID and a different color from the source, retaining the text and tags.

**Move to Trash** retains the document and its color. Choose **Show → Trash** and open a card to view/listen to its read-only contents, **Restore** it, or **Delete permanently**. Permanent deletion is available only in Trash and asks for confirmation naming the document. Trash is never automatically emptied. Restore retains the original ID, creation date, content, tags and color. Trashing or deleting the selected document opens another active document if available; otherwise the editor and player are empty until you choose or create one. Emptying the library does not reimport the old pasted text.

Database version 2 adds tags and Trash metadata to existing records without replacing their IDs, text, colors, timestamps or revisions. Saves, duplicates, Trash/restore and deletion use revision checks and transactions so stale tabs cannot silently overwrite or delete newer changes. Failed actions retain the document and can be retried; retrying permanent deletion asks for confirmation again. Backup and transfer are available below the library cards.

The previous saved text becomes the first document once, without removing its original local-storage copy. If no saved text exists, the initial welcome text becomes the first document. Database saves are serialized; switching documents waits for pending edits to save. Save failures retain the visible draft and block switching, with a **Retry** action. Conflicting edits from another tab are not overwritten silently: copy the draft before reloading. If IndexedDB is unavailable at startup, the previous text remains available for listening, but the page explicitly reports that editing will not be saved.

The library belongs to this browser profile and website origin (scheme, address, and port). It does not sync to another device or follow a move to a different website address. Clearing browser data, browser storage eviction, or ending a private-browsing session can remove it. Use Export database to keep a separate backup and Import/Add to transfer it to another browser or device. Offline page loading remains future work.

## Backup and transfer

Open **Backup and transfer** below the library cards:

- **Export database** saves pending edits and prepares a snapshot of all documents, including Trash. Tap **Save backup file** to save the JSON file in Files/Downloads. Preparing the link does not itself save a file outside the browser. A newly prepared export replaces the earlier download link.
- **Import database** validates a chosen backup and shows the incoming/current document and Trash counts. **Replace library…** then asks for final confirmation before replacing the entire library, including Trash. Export the current library first if you want to retain a recoverable copy. Empty backups can replace the library with an empty one.
- **Add to database** shows new documents, identical matches and conflicts. Existing documents remain unchanged. Matching IDs with identical title, text, tags, color, dates and Trash state are skipped (internal revisions are ignored). For differing matching IDs, choose **Keep both** (default) or **Keep existing**. Keep both creates imported copies with new IDs, different colors from the existing documents and an “(imported copy)” title suffix. Other content and Trash state are retained. Repeating Keep both can create further copies; the preview shows conflicts each time. Documents with different IDs are treated as separate, even if their text matches.

Backups preserve IDs, titles, text, tags, identity colors, timestamps, Trash state and selected document. Imported conflict copies get new identities as described above. Voice preferences, audio and the old localStorage text copy are not exported or replaced. Importing stops playback and refreshes the editor; export/review does not stop it. Add retains the current selection when available; replacement uses the backup's selection. Files are read locally and never sent to the speech service.

Files must use the Reciter JSON format (`format: "reciter-library"`, `version: 1`, `schemaVersion: 2`, numeric `exportedAt`, `selectedId`, and `documents`). Validation checks every document, unique IDs, field types, dates, revisions, readable dark colors, tags and the selection reference. Limits are 25 MiB and 10,000 documents; an additive result must also remain exportable within those limits. Unsupported versions and malformed files are rejected before import.

Imports commit in one database transaction: storage/quota failures roll back the document, selection and metadata changes. Editing the library after preview invalidates the review, so select the file again. Replacement advances internal revisions and a library generation marker to prevent stale tabs from overwriting restored data; those tabs must reload, preserving any unsaved draft first. The imported library is marked migrated, so an empty import does not resurrect the old pasted text. These operations transfer files; they do not provide automatic sync.

## Playback and fallback

Gemini uses exactly [gemini-4-live](https://aistudio.google.com/docs/models/gemini-4-live) on the [Live WebSocket API](https://ai.google.dev/api/live). The function requests verbatim narration per chunk and returns a WAV. Gemini uses its default voice. As a generative model it can misread, omit or add words. Compare against the original text.

Choose Gemini TTS and Play. Reciter checks availability in the background while Device voice starts immediately if readiness is unknown. Use **Connect / retry selected engine** to check readiness before playing or retry during playback. A readiness check confirms configuration only. Successful synthesis and playback display **Actual: Gemini TTS** with the model and request duration. Fallback displays the reason and **Actual: Device voice**.

Readiness checks make at most six attempts with a 12-second timeout and three-second delays. Successful readiness or playback is reused for a minute. Gemini prepares the next unread segment while Device voice continues and switches at a matching segment boundary when audio is ready. A synthesis or playback failure falls back for the remainder of the passage and automatically retries at the next passage. Gemini synthesis is attempted once per segment. Device voice makes no speech-service requests, including on load or Connect.

Gemini groups sentences into chunks targeting 300 characters with a 900-character hard limit, preferring clause/word boundaries for long sentences. Device voice uses 220-character chunks. Current passage boundaries stay fixed during fallback. One upcoming segment, including the first segment of the next passage, is prefetched and reused when its settings match. A failed prefetch does not interrupt the current audio. Each generation is independent; the function does not rely on an always-running process or server audio cache.

Switching source, navigating, editing text or stopping cancels pending browser requests. Pause and Resume retain the current audio position; playback speed applies to both engines and pitch to Device voice. Stop followed by Play restarts the current passage. The configured passage gap is preserved, and a zero gap advances immediately.

Daniel is the preferred British English device voice when exposed by the browser. Device voice depends on the browser and operating system. On the previously tested phone, Daniel did not respond to AirPods one-tap controls and continued speaking when YouTube started. Use on-screen controls and pause or stop before starting another audio app. Mobile browsers may require another tap for playback permission. Media Session controls and interruption detection use the shared player; background playback, headset control and real-device voice behavior require manual acceptance.

## Verification

Run `npm ci`, `npm test` and `npm run build`. The tests cover the speech adapter, function protocol and errors, library persistence, package progress and UI. The build copies only public assets to `dist`. `npm run vendor` refreshes the pinned local Dexie script and license and updates the expected fingerprint. Startup diagnostics report script failures and fingerprint mismatches.

## Daily learning packages

Import a JSON learning package under **Daily listening**. Review and apply it, then open its dated card to see Must / Should / Can topics. Tap a topic to listen, or use the package Play button to start the first unfinished topic. Playback continues through the sections; a completed package can be replayed. The bottom player and package button control the same audio.

Progress saves automatically. Reopening restores the current spoken-segment boundary without autoplay; a short fragment may repeat. Export listening progress and give that JSON file to the preparation skill in Codex. Ratings and full source versions stay there.

Reimporting a package updates matching topics. Unchanged text retains progress; changed text starts afresh. Trash updates are explicit. For corrections, use the preparation skill so the full and shortened versions agree. Conflicting mobile edits are preserved and reported.

Database backups now include packages and progress (schema 3); older schema-2 backups remain importable. **Import learning package** is separate from backup **Add to database**, which retains its existing conflict choices.

### Repeatable manual evaluation

1. On the same browser and device, select Device voice (Daniel if available), then Gemini TTS. Use 1.0x speed, the same text and gap. For Gemini, connect and wait for readiness before pressing Play. Record the selected and actual engine; count only segments identified as the intended engine. A fallback shows the reason and Device voice.
2. Pronunciation and narration: read aloud "The wind wound around the winding road. Dr. Smith read the record yesterday. On 3 May, I paid £12.50 for a live recording." Rate pronunciation, emphasis, rhythm and naturalness separately.
3. Long-text accuracy: paste 1,000–2,000 words of known text, with numbered paragraphs, names, quotations and numbers. Listen while following the text, mark omissions, additions and repetitions, and note segment transitions and passage navigation. Repeat using the same learning-package topic if relevant.
4. Latency: record Play-to-audible onset with a stopwatch and the displayed audio request milliseconds for each remote chunk (includes network, synthesis and download). Record gaps at segment boundaries.
5. Quota: in [Google AI Studio usage](https://aistudio.google.com/usage), select the project associated with the server key. Record usage and rate limits before and after each Gemini trial, allowing for dashboard delay. Check your project's tier and billing settings before long tests. A prefetched but unused chunk can consume quota. Record any quota fallback separately.
6. On iPhone with AirPods paired, for each engine start playback in the foreground, lock the screen, and listen across at least two chunk boundaries and one passage gap. Use AirPods play/pause and lock-screen play/pause, return to the page, then resume and navigate to another passage. Record whether audio continues, controls respond, position is retained and fallback occurs. Repeat after interrupting with another audio app. The shared audio path does not establish hardware behavior until tested.
