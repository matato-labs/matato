# Live voice in a conversation

Use Electron or the private web app. Both use the same voice controls and require microphone access, an audio output, and a secure context (HTTPS or loopback). The app has no login. Keep it private, forward the conversation WebSocket, and disable proxy buffering for `/api/ui/speech/live-playback`.

Configure a Pi bot and save an OpenAI API key in **Settings → Voice**. The host needs access to its credential store and the OpenAI Audio API. Dictate, Listen and live voice share this key. Provider charges and retention policies apply. Live calls and their summaries use `openai-codex/gpt-6.2-sol` with low reasoning. Pi needs access to that model. Written chat keeps the bot’s configured model and reasoning level.

1. Select **Start voice call** to call the bot immediately. Allow microphone access if prompted. Wait for **Listening**. The call shows the bot, duration, current status and draft transcript. Use a headset if you hear echo.
2. Speak for about a third of a second to interrupt playback, or select **Stop reply audio**. This does not cancel the bot's work. Use the controls in the call to answer approvals and input requests. Speech cannot answer them.
3. **Mute voice** stops playback, releases the microphone and discards unsent speech. **Resume voice** continues the same call. **End voice**, Escape, hiding the tab or leaving the conversation ends the call. Your written draft stays in the editor.

## How Matato decides when to reply

Matato transcribes audio segments as you speak. For each nonempty live transcript, Pi runs `openai-codex/gpt-6.1-terra` with thinking off to check grammar and accidental language switches. It favors English when uncertain and tries to preserve intentional language changes. This uses your Pi Codex account even when Decisions is off. The correction process has no tools or saved session. If Terra is unavailable or correction takes more than 2.5 seconds, Matato uses the original transcript. Dictation does not use correction.

With Decisions off, silence and the latest phrase determine when to send the draft: about 0.85 seconds after questions, 1.1 seconds after other sentences, 1.55 seconds for unpunctuated speech and two seconds after common unfinished English phrases or trailing pauses.

With [Decisions](decisions.md) enabled, Matato checks the accumulated draft after at most one second of silence, once all segments are transcribed. If the provider says to wait, Matato checks the full draft once more after another second of silence. A second wait keeps the draft until you speak again. Matato sends complete speech directed at the bot to Pi, keeps unfinished thoughts for the next phrase, and discards unrelated speech. Speaking again during a check cancels that decision. An error or a three-second timeout discards the unchecked draft and asks you to repeat it. To use pauses alone, set **Settings → Decisions** to **Off** before starting a call. Neither method guarantees that the bot will wait.

## What appears in chat

Each call uses a separate Pi session for the same bot. The first spoken turn includes recent text from the written chat as read-only context (up to 12,000 characters, excluding tools and thinking). Call messages, approvals and streamed replies stay in the call. The bot retains its normal permissions. A separate transcript does not isolate workspace changes or undo actions.

After hang-up, Pi summarizes the discussion, decisions and outstanding work in the call session. The written chat receives a single note, not a new request to the bot. Pi can use the note on your next written turn. Empty calls leave no note. A pending approval, failed summary or timeout can leave a warning instead. Matato allows up to one minute for pending work and the summary before stopping the call worker.

## Data and recovery

Matato buffers audio in memory and saves no recordings. OpenAI receives audio segments for transcription and speakable reply text for playback, including complete sentences before Pi finishes. The Decisions provider receives draft transcripts, not the written history. Replies can quote sensitive data. The server stores submitted turns and the call transcript separately from the written history. Ending a call does not delete these records or retract data already sent.

A disconnect stops capture and playback. Reconnect within one minute to resume the call. After that, the server ends the call. Resume checks an unconfirmed message's receipt without resending the turn or replaying audio. Verify external actions before retrying uncertain requests. For microphone errors, allow access in the app or system settings. For provider errors, check **Settings → Voice**, **Settings → Decisions**, credentials and connectivity.

## Release verification

Use a disposable chat, real microphone, agent and speech providers on each qualified platform. Record OS and browser versions, model and reasoning level, host/provider regions or network round-trip time, audio devices and echo cancellation. Test unfinished speech, irrelevant background speech, interruption, mute/resume, stop, disconnect/reconnect, permission denial and approval. Reopen the chat and check for one summary, no individual voice messages and a typed follow-up that uses the summary.

Use authorized acoustic loopback or synchronized local audio traces. For 30 short tool-free replies, target median ≤2.5 s and p95 ≤5 s from last speech sample to first audible reply. Report at least 10 tool-heavy turns separately, including approval-to-audio time. For at least 20 stops per method, target p95 ≤120 ms from the stop action or ≤450 ms from sustained interrupting speech onset to the last audible sample.

The bounded local timeline stores only timings and tool activity. `matato.voice.first-output` and `matato.voice.output-stop` estimate device timing when the output clock is available. `matato.voice.source-stop` measures source cancellation. None of these, HTTP or decode timings, or synthetic tests establish audibility or meet real-device acceptance requirements.
