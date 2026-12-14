# Get a first reply

Install the Pi CLI and configure a model provider under the OS account that will run Matato Pi.
Run `pi` from that account and verify that it can answer a simple prompt. Close the CLI.
Use an account with access to an unlocked [credential store](troubleshooting.md).
Model requests can send data to your provider and incur charges.

## Install and launch

Download the package for your OS and architecture from [Matato Pi releases](https://github.com/matato-labs/matato-pi/releases).
The app includes its runtime. To build it yourself, use the [development guide](../README.md#development).

On Debian or Ubuntu, replace the filename with your download:

```sh
sudo apt install ./matato-pi.deb
matato-pi --help
matato-pi
```

For a ZIP, extract the whole folder. From that folder run `./resources/launcher.sh` on Linux or
`"./Matato Pi.app/Contents/Resources/launcher.sh"` on macOS.

The desktop opens the workspace. For a browser instead, close the desktop and run
`matato-pi backend` (or append `backend` to the ZIP launcher).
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
