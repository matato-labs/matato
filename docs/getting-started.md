# Get a first reply

Install the Pi CLI and configure a model provider under the OS account that will run Matato.
Run `pi` from that account and verify that it can answer a simple prompt. Close the CLI.
Use an account with access to an unlocked [credential store](troubleshooting.md).
Model requests can send data to your provider and incur charges.

## Install and launch

Download the package for your OS and architecture from [Matato releases](https://github.com/matato-labs/matato/releases).
The app includes its runtime. To build it yourself, use the [development guide](../README.md#development).

On Debian or Ubuntu, replace the filename with your download:

```sh
sudo apt install ./matato.deb
matato --help
matato
```

For a ZIP, extract the whole folder. From that folder run `./resources/launcher.sh` on Linux or
`"./Matato.app/Contents/Resources/launcher.sh"` on macOS.

The desktop opens the workspace. For a browser instead, close the desktop and run
`matato backend` (or append `backend` to the ZIP launcher).
Open <http://127.0.0.1:4000> after the listening message.
Keep access private. The app has no login. Do not start a second backend for the same data.

## Try a bot

1. Select **Create a bot**. Enter a name such as **Notes**. Set **Instructions** to “Summarize only the text I supply. Do not use tools.”
2. Expand **Model overrides**. Choose a **Model** that your Pi provider supports. Select **Save bot**.
3. Open the bot in **Conversations**. Send “Summarize in one sentence: The review moved to Tuesday. Sam will take notes.”
4. Check for one reply that includes Tuesday and Sam. Reopen the conversation to check that the reply remains there.

Use a bot without a channel for this test. [Channel bots](channels.md) can forward replies outside the app.
If no reply arrives, [check the provider and connection](troubleshooting.md).
Quit the desktop or press Ctrl+C in the backend terminal when finished.

[Documentation](index.md)

## Choose a live voice mode

In **Settings → Voice**, choose how this device handles live calls. OpenAI Realtime API is the default and uses the configured OpenAI API key. Dictation and read-aloud also use that key regardless of the live call setting.

For **Native Voice (experimental)**, select Codex as the workspace harness and sign in with ChatGPT using `codex login` on the host. This mode requires a Codex app-server with realtime v3 WebRTC support and an account with voice access. It was tested with Codex CLI 0.180.0. Matato does not retry failed native calls through the paid API.

Start a call with the usual voice button. Native Voice shares recent written context with OpenAI and can delegate tasks to Codex with the bot’s workspace permissions. Muting disables microphone input while the call stays connected. Stopping reply audio silences the current response locally. End the call to disconnect and request a recap in the written chat.

[ChatGPT voice usage](https://help.openai.com/en/articles/20001274-chatgpt-voice) depends on the host account’s plan. Connected time may use credits. Tasks and recaps can also consume Codex usage.
