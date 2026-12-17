param([string]$Source, [switch]$SeparateSource)
if (-not $Source) { $music = if ($env:OneDrive) { Join-Path $env:OneDrive 'Music' } else { [Environment]::GetFolderPath('MyMusic') }; $Source = Join-Path $music 'LightCity Songs' }
$ErrorActionPreference='Stop'
$config=Get-Content -LiteralPath (Join-Path $PSScriptRoot '../audio-library/work/automatic-recorded/config.private.json') -Raw | ConvertFrom-Json
function Unprotect-Value([string]$Value) {
 $secure=ConvertTo-SecureString $Value
 $pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
 try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
 finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}
$names=@('R2_AUDIO_ACCOUNT_ID','R2_UPLOAD_ACCESS_KEY_ID','R2_UPLOAD_SECRET_ACCESS_KEY');$previous=@{}
foreach($name in $names){$previous[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
try {
 $env:R2_AUDIO_ACCOUNT_ID=$config.accountId
 $env:R2_UPLOAD_ACCESS_KEY_ID=Unprotect-Value $config.accessKeyProtected
 $env:R2_UPLOAD_SECRET_ACCESS_KEY=Unprotect-Value $config.secretKeyProtected
 $prepared = & $config.nodePath (Join-Path $PSScriptRoot 'prepare.mjs') $Source
 if($LASTEXITCODE -ne 0 -or -not $prepared){throw 'Song preparation paused. Originals are safe.'}
 $importArgs = @($prepared)
 if ($SeparateSource) { $importArgs += (Resolve-Path -LiteralPath $Source).Path.ToLowerInvariant() }
 & $config.nodePath (Join-Path $PSScriptRoot 'import.mjs') @importArgs
 if($LASTEXITCODE -ne 0){throw 'Song import paused. Originals are safe; inspect the log before restarting.'}
 & $config.nodePath (Join-Path $PSScriptRoot 'cleanup.mjs') $prepared
 if($LASTEXITCODE -ne 0){Write-Warning 'Songs were uploaded; temporary staging could not be cleared.'}
} finally {foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$previous[$name],'Process')}}
