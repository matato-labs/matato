# Live voice in a conversation

Use Electron or the private web app over HTTPS or loopback. Matato has no login. Keep it private and forward the conversation WebSocket. The browser needs microphone permission, audio output and direct WebRTC access to OpenAI. Forwarding only the app's HTTP and WebSocket traffic is not sufficient.

Configure a Pi bot and save an OpenAI API key in **Settings → Voice**. The host needs access to its credential store and to OpenAI over HTTPS and secure WebSockets. Dictate, Listen and live calls share this key. Provider charges and retention policies apply. Live calls and their summaries use `openai-codex/gpt-6.2-sol` with low reasoning. Pi needs access to that model. Written chat keeps the bot’s configured model and reasoning level.

## Dictate and Listen without a call

**Dictate** records one message (up to two minutes or 10 MiB). Select **Stop recording** to send the recording through the host for [transcription](https://developers.openai.com/api/docs/guides/speech-to-text) with `gpt-transcribe`. By default, Dictate returns the original transcript immediately after transcription. Review and edit the draft before sending it. Dictate never sends the draft to your bot or adds it to the conversation.

To enable optional proofreading, set `MATATO_DICTATION_REWRITE=1` on the Matato host and restart it. All other values leave proofreading off. The selected harness (Pi or Codex) uses its own credentials to run `gpt-6-luna` with thinking off. If proofreading fails or exceeds 2.5 seconds, Dictate keeps the original transcript. This flag only affects Dictate. Live calls send final transcripts directly to Decisions or the bot.

**Listen** reads a written reply without microphone access. Matato sends speakable text to the host in short passages. For each passage the host opens an OpenAI Realtime WebSocket, requests speech from `gpt-realtime-2.1-mini` (Marin), and returns a 24 kHz mono WAV clip to the browser. Neither feature starts a live call or requires WebRTC.

## Start a live call

1. Select **Start voice call** to call the bot immediately. Allow microphone access if prompted. Wait for **Listening**. The call shows the bot, duration and a short status. Errors appear in a temporary pop-up. Use a headset if you hear echo.
2. Speak for about a third of a second to interrupt playback, or select **Stop reply audio**. This does not cancel the bot's work. Use the controls in the call to answer approvals and input requests. Speech cannot answer them.
3. **Mute voice** stops playback, releases the microphone and discards unsent speech. **Resume voice** continues the same call. **End voice**, Escape, hiding the tab or leaving the conversation ends the call. Your written draft stays in the editor.

## How live speech works

The host exchanges an SDP offer for an answer with OpenAI. The saved API key stays on the host. The browser establishes a **direct** encrypted media connection to OpenAI. While listening, the microphone streams continuously, including background speech, silence and interruptions during replies. Mute or end the call to close the connection. Resuming establishes a new connection. OpenAI limits Realtime sessions to 60 minutes. A connection failure stops capture and playback. Matato does not upload a recording as a fallback.

The local audio processor reports volume, not PCM recordings. [Live transcription](https://developers.openai.com/api/docs/guides/realtime-transcription) uses `gpt-live-transcribe` in the original language. This model requires client turn detection. Matato commits audio after about 380 ms of quiet. Matato receives words as you speak but does not show the draft. Only final transcripts in commit order go to Decisions or Pi. Resuming speech during transcription or a decision extends the draft. Matato does not rewrite or translate the transcript. Matato waits for a final transcript and at least 650 ms of quiet, or about 1.8 s for unfinished phrases with Decisions off. A continuous utterance is limited to two minutes.

Pi still owns all answers, permissions and tools. The voice model never automatically replies to the microphone. Matato requests a separate reading of each speakable phrase from `gpt-realtime-2.1-mini` (Marin), with no conversation history or tools. This is a generated voice, not a guarantee of verbatim speech. Verify important details in the call transcript. Stopping a reply silences the local output before clearing remote playback.

## How Matato decides when to reply

With [Decisions](decisions.md) enabled, Matato checks the accumulated draft after the pause and transcription finish. If the provider says to wait, Matato checks the full draft once more after another second of silence. A second wait keeps the draft until you speak again. Matato sends complete speech directed at the bot to Pi, keeps unfinished thoughts for the next phrase, and discards unrelated speech. Speaking again during a check cancels that decision. An error or a three-second timeout discards the unchecked draft and asks you to repeat it. To use pauses alone, set **Settings → Decisions** to **Off** before starting a call. Neither method guarantees that the bot will wait.

## What appears in chat

Each call uses a separate Pi session for the same bot. The first spoken turn includes recent text from the written chat as read-only context (up to 12,000 characters, excluding tools and thinking). Call messages, approvals and streamed replies stay in the call. The bot retains its normal permissions. A separate transcript does not isolate workspace changes or undo actions.

After hang-up, Pi summarizes the discussion, decisions and outstanding work in the call session. The written chat receives a single note, not a new request to the bot. Pi can use the note on your next written turn. Empty calls leave no note. A pending approval, failed summary or timeout can leave a warning instead. Matato allows up to one minute for pending work and the summary before stopping the call worker.

## Data and recovery

Matato buffers audio in memory and saves no recordings. OpenAI receives the live microphone stream and speakable reply text for playback, including complete sentences before Pi finishes. The Decisions provider receives draft transcripts, not the written history. Replies can quote sensitive data. The server stores submitted turns and the call transcript separately from the written history. Ending a call does not delete these records or retract data already sent.

A disconnect stops capture and playback. Reconnect within one minute to resume the call. After that, the server ends the call. Resume checks an unconfirmed message's receipt without resending the turn or replaying audio. Verify external actions before retrying uncertain requests. For microphone errors, allow access in the app or system settings. For provider errors, check **Settings → Voice**, **Settings → Decisions**, credentials and connectivity.

## Run the browser benchmark locally

Use an isolated development machine with Node and Brave (`BROWSER_PATH` overrides `/usr/bin/brave`). Set `OPENAI_API_KEY` securely in the benchmark process environment. This is an opt-in **paid** experiment, not part of the test suite. Do not run during a UI build or another test run.

```sh
npm ci
npx vite build
node --import tsx scripts/voiceBenchmark.ts 5 --interrupt
node --import tsx scripts/voiceBenchmark.ts 5 --no-decisions
node --import tsx scripts/voiceBenchmark.ts 1 --one-time
node --import tsx scripts/voiceBenchmark.ts 1 --translate-only
```

The benchmark uses a temporary app, a scripted Pi worker, the real OpenAI speech gateway and optional OpenAI Decisions calls. It synthesizes up to five English and Spanish clips and injects them into the browser instead of using a physical microphone. The count (1–30) repeats the clips as needed in one call. Use `--interrupt` for two extra turns to measure speech and button stops. Use `--one-time` instead to dictate a clip, submit the draft to the scripted worker and play the reply with microphone access blocked. Keep results local.

Compare setup separately. `firstText` starts at detected speech onset. `submit` and `output` start at the last detected speech frame and end at the Pi request and estimated first output sample, respectively. `afterSubmit` isolates the interval from the Pi request to output, including the scripted worker and speech generation. All timings are in milliseconds. Review per-turn values, word matches (case and punctuation ignored), and WebRTC readback transcripts. A mismatch or missing turn matters even when the median improves. For five samples the nearest-rank p95 is just the slowest sample. These measurements include turn detection, transcription, optional Decisions and readback. They cannot isolate network transport or establish human preference.

`--translate-only` instead streams a synthetic English question to a separate [Realtime interpreter](https://developers.openai.com/api/docs/guides/realtime-translation) (`gpt-realtime-translate`) over WebRTC. Compare first Spanish text and audio against input duration, and check the end of the translation. A five-second drain window can miss late output. Translation is not part of normal calls: the interpreter does not answer questions, and translated commands never go to Pi.

## Release verification

Use a disposable chat, real microphone, agent and speech providers on each qualified platform. Record OS and browser versions, model and reasoning level, host/provider regions or network round-trip time, audio devices and echo cancellation. Test unfinished speech, irrelevant background speech, interruption, mute/resume, stop, disconnect/reconnect, permission denial and approval. Reopen the chat and check for one summary, no individual voice messages and a typed follow-up that uses the summary.

Use authorized acoustic loopback or synchronized local audio traces. For 30 short tool-free replies, target median ≤2.5 s and p95 ≤5 s from last speech sample to first audible reply. Report at least 10 tool-heavy turns separately, including approval-to-audio time. For at least 20 stops per method, target p95 ≤120 ms from the stop action or ≤450 ms from sustained interrupting speech onset to the last audible sample.

The bounded local timeline stores only timings and tool activity. `matato.voice.first-text` measures the first nonempty transcript received and `matato.voice.submit` measures submission. `matato.voice.first-output` and `matato.voice.output-stop` estimate device timing when the output clock is available. `matato.voice.source-stop` measures source cancellation. None of these, HTTP or decode timings, or synthetic tests establish audibility or meet real-device acceptance requirements.
