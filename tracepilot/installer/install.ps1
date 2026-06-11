Param(
  [string]$BundleUrl = "",
  [string]$BundlePath = "",
  [string]$InstallRoot = "$env:USERPROFILE\.tracepilot",
  [string]$GeminiSettingsPath = "$env:USERPROFILE\.gemini\settings.json",
  [string]$ConfigJson = "",
  [int]$ExtensionInstallTimeoutSeconds = 20,
  [switch]$EnableGeminiExtension,
  [switch]$SkipGeminiProbe,
  [switch]$ForceFallback
)

$ErrorActionPreference = "Stop"

function Write-Safe($Message) {
  Write-Output $Message
}

function Ensure-Dir($Path) {
  if (-not (Test-Path -LiteralPath $Path)) {
    New-Item -ItemType Directory -Force -Path $Path | Out-Null
  }
}

function Write-Utf8NoBom($Path, $Content) {
  $encoding = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($Path, $Content, $encoding)
}

function Read-TracePilotConfig {
  if ($ConfigJson.Trim().Length -gt 0) {
    return $ConfigJson | ConvertFrom-Json
  }

  Write-Safe "TracePilot local configuration"
  Write-Safe "Values are entered locally in PowerShell. The website never receives them."
  $config = [ordered]@{}
  $config.PHOENIX_API_KEY = Read-Host "Phoenix API key"
  $config.PHOENIX_HOST = Read-Host "Phoenix host URL"
  $config.PHOENIX_BASE_URL = Read-Host "Phoenix base URL"
  $config.PHOENIX_PROJECT = Read-Host "Phoenix project"
  $config.PHOENIX_COLLECTOR_ENDPOINT = Read-Host "Phoenix collector endpoint (optional)"
  $config.TRACEPILOT_PHOENIX_MCP_PACKAGE = Read-Host "Phoenix MCP package override (optional)"
  return [pscustomobject]$config
}

function Convert-ToHashtable($Object) {
  if ($null -eq $Object) {
    return @{}
  }
  if ($Object -is [System.Collections.IDictionary]) {
    $hash = @{}
    foreach ($key in $Object.Keys) {
      $hash[$key] = Convert-ToHashtable $Object[$key]
    }
    return $hash
  }
  if (($Object -is [System.Collections.IEnumerable]) -and -not ($Object -is [string])) {
    $items = @()
    foreach ($item in $Object) {
      $items += Convert-ToHashtable $item
    }
    return $items
  }
  if (($Object -is [pscustomobject]) -or ($Object.PSObject.Properties.Count -gt 0 -and -not ($Object -is [string]))) {
    $hash = @{}
    foreach ($property in $Object.PSObject.Properties) {
      $hash[$property.Name] = Convert-ToHashtable $property.Value
    }
    return $hash
  }
  return $Object
}

function Write-TracePilotConfig($Config) {
  Ensure-Dir $InstallRoot
  $configPath = Join-Path $InstallRoot "config.json"
  Write-Utf8NoBom $configPath ($Config | ConvertTo-Json -Depth 20)
  try {
    icacls $configPath /inheritance:r /grant:r "$env:USERNAME`:F" | Out-Null
  } catch {
    Write-Safe "TracePilot warning: could not tighten config file ACLs."
  }
}

function Resolve-BundlePath {
  if ($BundlePath.Trim().Length -gt 0) {
    return (Resolve-Path -LiteralPath $BundlePath).Path
  }
  if ($BundleUrl.Trim().Length -eq 0) {
    throw "BundleUrl or BundlePath is required."
  }
  $downloadDir = Join-Path $env:TEMP "tracepilot-install"
  $zipPath = Join-Path $downloadDir "tracepilot-windows.zip"
  $extractPath = Join-Path $downloadDir "tracepilot"
  Ensure-Dir $downloadDir
  Invoke-WebRequest -Uri $BundleUrl -OutFile $zipPath
  if (Test-Path -LiteralPath $extractPath) {
    Remove-Item -LiteralPath $extractPath -Recurse -Force
  }
  Expand-Archive -LiteralPath $zipPath -DestinationPath $extractPath -Force
  $nested = Join-Path $extractPath "tracepilot"
  if (Test-Path -LiteralPath $nested) {
    return $nested
  }
  return $extractPath
}

function Copy-TracePilotFiles($SourceRoot) {
  $extensionSource = Join-Path $SourceRoot "extension"
  if (-not (Test-Path -LiteralPath $extensionSource)) {
    throw "TracePilot extension folder was not found in $SourceRoot"
  }
  $extensionTarget = Join-Path $InstallRoot "extension"
  if (Test-Path -LiteralPath $extensionTarget) {
    Remove-Item -LiteralPath $extensionTarget -Recurse -Force
  }
  Ensure-Dir $InstallRoot
  Copy-Item -LiteralPath $extensionSource -Destination $extensionTarget -Recurse -Force

  $commandsSource = Join-Path $extensionSource "commands\tracepilot"
  if (Test-Path -LiteralPath $commandsSource) {
    $geminiRoot = Split-Path -Parent $GeminiSettingsPath
    $commandsTarget = Join-Path $geminiRoot "commands\tracepilot"
    Ensure-Dir $commandsTarget
    Get-ChildItem -LiteralPath $commandsSource -File | Copy-Item -Destination $commandsTarget -Force
  }
  return $extensionTarget
}

function Install-GeminiExtension($ExtensionPath) {
  if ($ForceFallback -or -not $EnableGeminiExtension) {
    return $false
  }
  if (-not $SkipGeminiProbe) {
    $gemini = Get-Command gemini -ErrorAction SilentlyContinue
    if ($null -eq $gemini) {
      throw "Gemini CLI was not found. Install it with: npm install -g @google/gemini-cli"
    }
  }
  try {
    $process = Start-Process -FilePath "gemini" -ArgumentList @("extensions", "install", $ExtensionPath, "--consent") -WindowStyle Hidden -PassThru
    if (-not $process.WaitForExit($ExtensionInstallTimeoutSeconds * 1000)) {
      Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
      Write-Safe "TracePilot extension install timed out; applying fallback Gemini settings."
      return $false
    }
    if ($process.ExitCode -eq 0) {
      return $true
    }
    Write-Safe "TracePilot extension install was unavailable; applying fallback Gemini settings."
    return $false
  } catch {
    Write-Safe "TracePilot extension install was unavailable; applying fallback Gemini settings."
    return $false
  }
}

function Merge-GeminiSettings($ExtensionPath) {
  $settingsDir = Split-Path -Parent $GeminiSettingsPath
  Ensure-Dir $settingsDir
  if (Test-Path -LiteralPath $GeminiSettingsPath) {
    $settings = Get-Content -LiteralPath $GeminiSettingsPath -Raw | ConvertFrom-Json
  } else {
    $settings = [pscustomobject]@{}
  }
  $map = Convert-ToHashtable $settings
  if (-not $map.ContainsKey("mcpServers") -or $null -eq $map.mcpServers) {
    $map.mcpServers = @{}
  }
  if (-not $map.ContainsKey("hooks") -or $null -eq $map.hooks) {
    $map.hooks = @{}
  }

  $mcpScript = Join-Path $ExtensionPath "mcp\tracepilot-phoenix.mjs"
  $hookScript = Join-Path $ExtensionPath "hooks\tracepilot-hook.mjs"

  $map.mcpServers["tracepilot-phoenix"] = @{
    command = "node"
    args = @($mcpScript)
    cwd = $ExtensionPath
    env = @{
      TRACEPILOT_HOME = "%USERPROFILE%\.tracepilot"
    }
    timeout = 180000
    trust = $false
  }

  foreach ($eventName in @("SessionStart", "BeforeModel", "AfterModel", "AfterAgent")) {
    $map.hooks[$eventName] = @(@{
      hooks = @(@{
        type = "command"
        name = "tracepilot-$($eventName.ToLowerInvariant())"
        command = "node `"$hookScript`""
        timeout = 5000
      })
    })
  }
  foreach ($eventName in @("BeforeTool", "AfterTool")) {
    $map.hooks[$eventName] = @(@{
      matcher = "*"
      hooks = @(@{
        type = "command"
        name = "tracepilot-$($eventName.ToLowerInvariant())"
        command = "node `"$hookScript`""
        timeout = 5000
      })
    })
  }

  Write-Utf8NoBom $GeminiSettingsPath ($map | ConvertTo-Json -Depth 100)
}

$sourceRoot = Resolve-BundlePath
$config = Read-TracePilotConfig
Write-TracePilotConfig $config
$extensionPath = Copy-TracePilotFiles $sourceRoot
$installedAsExtension = Install-GeminiExtension $extensionPath
if (-not $installedAsExtension) {
  Merge-GeminiSettings $extensionPath
}

Write-Safe "TracePilot configured. Start Gemini CLI with: gemini"
Write-Safe "Then run: /tracepilot:doctor"
