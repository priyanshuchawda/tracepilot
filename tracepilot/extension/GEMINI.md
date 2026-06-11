# TracePilot Extension

TracePilot adds local, redacted Gemini CLI session logging and Phoenix/Arize MCP
access. Use TracePilot evidence to support repair decisions, but do not claim
strict proof unless the local logs and Phoenix MCP checks show the evidence.

Useful commands:

- `/tracepilot:doctor` checks local TracePilot and Phoenix setup.
- `/tracepilot:status` prints a compact status line.
- `/tracepilot:logs` lists recent TracePilot sessions.
- `/tracepilot:export-proof` writes a sanitized local proof JSON file.

Never print API keys, bearer tokens, private keys, `.env` contents, or full
secret-bearing command output.
