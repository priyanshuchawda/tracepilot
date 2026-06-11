# TracePilot Verification

Run these checks before publishing or deploying:

```powershell
npm run build:site
npm run smoke:site
gemini mcp list
```

For live Phoenix/Arize validation, configure TracePilot locally and verify `/tracepilot:doctor` reports ready. Proof exports are written under `%USERPROFILE%\.tracepilot\proof` and should be reviewed for redaction before sharing.
