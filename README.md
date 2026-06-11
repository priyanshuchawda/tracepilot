# TracePilot

TracePilot is a Windows-first add-on for the official Gemini CLI. It configures Phoenix/Arize MCP access, redacted local logs, and sanitized proof exports without asking users to enter keys in a browser.

Live site: https://tracepilot-956707338260.us-central1.run.app

## Install

1. Install the official Gemini CLI:

```powershell
npm install -g @google/gemini-cli
```

2. Install TracePilot from the hosted site:

```powershell
$u='https://tracepilot-956707338260.us-central1.run.app'; & ([scriptblock]::Create((irm "$u/install.ps1"))) -BundleUrl "$u/downloads/tracepilot-windows.zip"
```

3. Enter Phoenix/Arize values locally in PowerShell. They are written to:

```text
%USERPROFILE%\.tracepilot\config.json
```

4. Use Gemini CLI normally:

```powershell
gemini
/tracepilot:doctor
```

## What It Adds

- `tracepilot/installer/install.ps1`: Windows installer that writes local config and merges Gemini CLI MCP/hook settings.
- `tracepilot/extension/mcp/tracepilot-phoenix.mjs`: wrapper for `@arizeai/phoenix-mcp`.
- `tracepilot/extension/hooks/tracepilot-hook.mjs`: redacted local event logging.
- `tracepilot/extension/commands/tracepilot/*.toml`: `/tracepilot:doctor`, `/tracepilot:status`, `/tracepilot:logs`, and `/tracepilot:export-proof`.
- `site/tracepilot/`: static install/download website. It never receives keys.

TracePilot uses direct Gemini CLI config by default. Gemini extension packaging is included for validation/future use, but the user install path is direct `settings.json` configuration.

## Local Validation

```powershell
npm run build:site
npm run smoke:site
```

Check Gemini sees the MCP server after install:

```powershell
gemini mcp list
```

Expected: `tracepilot-phoenix` is connected.

## Deploy Static Site Cheaply

```powershell
npm run deploy:site -- --project YOUR_PROJECT --region us-central1 --service tracepilot
npm run smoke:site -- --url https://YOUR_SERVICE_URL
```

The Cloud Run service is static-only, uses no secrets, and deploys with min instances `0` and max instances `1`.

## Secret Safety

Do not commit `.env`, `.tracepilot/`, logs, proof exports, API keys, bearer tokens, private keys, or screenshots containing credentials.
