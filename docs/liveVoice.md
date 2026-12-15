# Live voice in a conversation

Use Electron or the private web app. Both use the same voice controls and require microphone access, an audio output, and a secure context (HTTPS or loopback). The app has no login. Keep it private, forward the conversation WebSocket, and disable proxy buffering for `/api/ui/speech/live-playback`.

Configure a Pi bot and save an OpenAI API key in **Settings → Voice**. The host needs access to its credential store and the OpenAI Audio API. Dictate, Listen and live voice share this key. Provider charges and retention policies apply. Voice does not change the bot model or reasoning level.

1. Select **Open live voice**, read the notice, then select **Start voice** and allow microphone access. Speak after **Listening**. Partial transcripts appear above the controls. Matato estimates when you finish from silence and the latest transcript. A question can send after about 0.85 seconds. Other sentences get about 1.1 seconds, unpunctuated speech gets more time, and trailing pauses or common unfinished English phrases get two seconds. These are estimates, not a guarantee that the bot will wait. If you resume while transcription is pending, your speech joins the same message. Use a headset if you hear echo.
2. Speak for about a third of a second to interrupt the bot. Select **Stop reply audio** to silence the current or pending reply immediately. This does not cancel messages, stop tools or undo actions. Use the controls above the editor for approvals and other input requests. Speech cannot answer them.
3. **Mute voice** releases the microphone and stops playback. **Resume voice** restarts capture. **End voice** returns focus to text. Hiding the tab or leaving the conversation ends voice. You can type throughout.

## Data and recovery

Matato Pi detects pauses locally. It buffers audio in memory and saves no recordings. OpenAI receives audio segments as you speak (Whisper) and speakable reply text, including complete plain sentences before the reply is final (TTS), not the conversation history, thinking, separate tool arguments, results or approval requests. Replies can quote sensitive data. Mute and End cannot retract sent data. Speak only if your provider terms permit it.

Transcripts enter the normal chat queue. A server-generated voice flag tells Pi to use short, natural sentences for that turn. It does not change permissions. Matato can speak complete plain sentences from the current voice turn while Pi writes the rest. Provisional speech can change before the final reply. Matato stops early playback on revisions or tool activity. Formatted text waits for the completed turn. Short replies play as one clip. For long replies, Matato Pi prepares the next part during playback to reduce gaps.

After denial, allow microphone access in the app or system settings and resume. For speech errors check Voice settings, credentials and connectivity. A disconnect stops capture and playback. Resume after reconnect, or start voice again in the same open conversation, to check an unconfirmed message’s stored receipt without resending or replaying audio. Unsubmitted audio is lost. If the receipt is missing or the outcome uncertain, check the chat and external actions before continuing. Voice never retries uncertain tool actions.

## Release verification

Use a disposable chat, real microphone, agent and speech providers on each qualified platform. Record OS and browser versions, model and reasoning level, host/provider regions or network round-trip time, audio devices and echo cancellation. Reopen the chat and check for one ordered transcript after several messages, interruption, mute/resume, stop, disconnect/reconnect, permission denial, approval and a typed follow-up.

Use authorized acoustic loopback or synchronized local audio traces. For 30 short tool-free replies, target median ≤2.5 s and p95 ≤5 s from last speech sample to first audible reply. Report at least 10 tool-heavy turns separately, including approval-to-audio time. For at least 20 stops per method, target p95 ≤120 ms from the stop action or ≤450 ms from sustained interrupting speech onset to the last audible sample.

The bounded local timeline stores only timings and tool activity. `matato.voice.first-output` and `matato.voice.output-stop` estimate device timing when the output clock is available. `matato.voice.source-stop` measures source cancellation. None of these, HTTP or decode timings, or synthetic tests establish audibility or meet real-device acceptance requirements.
