# Claude Pet

A desktop pet for Windows that is also an AI assistant. It walks on your screen, answers questions, and helps with small chores.

> Unofficial fan project. Not affiliated with or endorsed by Anthropic. "Claude" is a trademark of Anthropic.

## Features

- Chat with Claude, Gemini, Groq and other providers, or through Claude Code
- Screen snip questions, paste or drop images into the chat
- Screen guide that marks where to click next
- Voice commands
- Tidy Downloads (with undo), slow-PC check, work sets
- Timers, alarms, to-dos, memos, file search
- Gmail, Calendar and weather alerts, custom skills
- Direct MCP server connections with a safety check before connecting

## Requirements

- Windows 10 or 11
- [Node.js](https://nodejs.org) LTS
- An AI connection: Claude Code, or your own API key

## Run

```
git clone https://github.com/2water0107-oss/claude-pet.git
cd claude-pet
npm install
npm start
```

To build an installer, run `build-installer.bat`.

## Use

Click the pet to open the chat. Use the buttons above the input box, or type `/` to see commands.

| Shortcut | Action |
|---|---|
| Ctrl+Alt+S | Snip the screen and ask |
| Ctrl+Alt+G | Screen guide |
| Ctrl+Alt+V | Voice command |

The default language is English. Korean is available in Settings. Some messages and command names are still in Korean.

## Privacy

- API keys and sign-ins are stored on your PC. Never commit `google-oauth.json`.
- Screen questions, guide steps and voice recordings are sent to the AI service you connected.
- Connect only MCP servers you trust.

## License

MIT
