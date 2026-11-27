# Astro Agent installer and updater for Windows.
# Run in PowerShell:  irm https://raw.githubusercontent.com/pvramkumar75/astro-agent/main/install.ps1 | iex
# Installs the latest GitHub release after checking its SHA-256 checksum. Running it again updates in place;
# the rule book, settings, API key and reports (kept in %APPDATA%\AstroAgent) are never touched.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Repo = 'pvramkumar75/astro-agent'
$Branch = 'main'
$Home_ = Join-Path $env:LOCALAPPDATA 'AstroAgent'
$App = Join-Path $Home_ 'app'
$Venv = Join-Path $Home_ 'venv'

function Say($text) { Write-Host "  $text" -ForegroundColor Yellow }

function Find-Python {
    $candidates = @()
    if (Get-Command py -ErrorAction SilentlyContinue) { $candidates += ,@('py', '-3') }
    foreach ($name in 'python', 'python3') {
        $cmd = Get-Command $name -ErrorAction SilentlyContinue
        # The Microsoft Store stub in WindowsApps only opens the Store
        if ($cmd -and $cmd.Source -notlike '*WindowsApps*') { $candidates += ,@($cmd.Source) }
    }
    $installed = Get-ChildItem "$env:LOCALAPPDATA\Programs\Python\Python3*\python.exe", "$env:ProgramFiles\Python3*\python.exe" -ErrorAction SilentlyContinue |
        Sort-Object { [int]($_.Directory.Name -replace '\D', '') } -Descending
    foreach ($exe in $installed) { $candidates += ,@($exe.FullName) }
    foreach ($c in $candidates) {
        try {
            $args_ = @($c | Select-Object -Skip 1) + @('-c', 'import sys; print(sys.version_info >= (3, 10))')
            $ok = & $c[0] @args_ 2>$null
            if ($ok -eq 'True') { return ,$c }
        } catch { }
    }
    return $null
}

function Install-LatestPython {
    Say 'Python was not found. Downloading the latest Python from python.org...'
    $page = Invoke-WebRequest 'https://www.python.org/downloads/windows/' -UseBasicParsing
    $match = [regex]::Match($page.Content, 'Latest Python 3 Release - Python (3\.\d+\.\d+)')
    if (-not $match.Success) { throw 'Could not find the latest Python version on python.org.' }
    $version = $match.Groups[1].Value
    $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'amd64' }
    $url = "https://www.python.org/ftp/python/$version/python-$version-$arch.exe"
    $installer = Join-Path $env:TEMP "python-$version-$arch.exe"
    Invoke-WebRequest $url -OutFile $installer -UseBasicParsing
    $signature = Get-AuthenticodeSignature $installer
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Python Software Foundation') {
        Remove-Item $installer -Force
        throw 'The downloaded Python installer is not signed by the Python Software Foundation. Stopping.'
    }
    Say "Installing Python $version for this user (no admin rights needed)..."
    $p = Start-Process $installer -ArgumentList '/quiet', 'InstallAllUsers=0', 'PrependPath=1', 'Include_launcher=1', 'Include_test=0' -Wait -PassThru
    Remove-Item $installer -Force
    if ($p.ExitCode -ne 0) { throw "The Python installer failed (code $($p.ExitCode))." }
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'User') + ';' + [Environment]::GetEnvironmentVariable('Path', 'Machine')
}

Write-Host ''
Write-Host '  ✦ Astro Agent installer ✦' -ForegroundColor Magenta
Write-Host ''

$py = Find-Python
if (-not $py) {
    Install-LatestPython
    $py = Find-Python
    if (-not $py) { throw 'Python was installed but cannot be started. Close this window, open a new PowerShell and run the installer again.' }
}
$pyArgs = @($py | Select-Object -Skip 1)
Say ("Using " + (& $py[0] @($pyArgs + @('--version'))))

New-Item -ItemType Directory -Force $Home_ | Out-Null
$zip = Join-Path $env:TEMP ('astro-agent-' + [guid]::NewGuid() + '.zip')
$release = $null
try { $release = Invoke-RestMethod "https://api.github.com/repos/$Repo/releases/latest" -Headers @{ 'User-Agent' = 'astroagent-installer' } } catch { }
$zipAsset = if ($release) { $release.assets | Where-Object { $_.name -like 'AstroAgent_v*.zip' } | Select-Object -First 1 }
$sumAsset = if ($release) { $release.assets | Where-Object { $_.name -eq 'SHA256SUMS.txt' } | Select-Object -First 1 }
if ($zipAsset -and $sumAsset) {
    Say "Downloading Astro Agent $($release.tag_name)..."
    Invoke-WebRequest $zipAsset.browser_download_url -OutFile $zip -UseBasicParsing
    $sums = (Invoke-WebRequest $sumAsset.browser_download_url -UseBasicParsing).Content
    if ($sums -is [byte[]]) { $sums = [Text.Encoding]::UTF8.GetString($sums) }
    $expected = ($sums -split "`n" | Where-Object { $_ -match [regex]::Escape($zipAsset.name) } | ForEach-Object { ($_ -split '\s+')[0] }) | Select-Object -First 1
    $actual = (Get-FileHash $zip -Algorithm SHA256).Hash
    if (-not $expected -or $actual -ne $expected.Trim().ToUpper()) {
        Remove-Item $zip -Force
        throw "Checksum mismatch - the download was refused (expected $expected, got $actual)."
    }
    Say 'Checksum verified.'
} else {
    Say 'Downloading Astro Agent (latest code)...'
    Invoke-WebRequest "https://github.com/$Repo/archive/refs/heads/$Branch.zip" -OutFile $zip -UseBasicParsing
}

# stop the copy being updated (only this installation, never other programs)
$full = [IO.Path]::GetFullPath($Venv).TrimEnd('\') + '\'
Get-CimInstance Win32_Process -Filter "Name='python.exe' OR Name='pythonw.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($full, [StringComparison]::OrdinalIgnoreCase) -and $_.CommandLine -match '-m astroagent' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 800

$unpack = Join-Path $env:TEMP ('astro-agent-' + [guid]::NewGuid())
Expand-Archive $zip $unpack -Force
$source = Get-ChildItem $unpack | Select-Object -First 1
# keep any rule book already loaded into the previous version
$keep = Join-Path $App 'astroagent\data\rulebook.json.gz'
$saved = $null
if (Test-Path $keep) { $saved = Join-Path $env:TEMP 'astro-rulebook.json.gz'; Copy-Item $keep $saved -Force }
if (Test-Path $App) { Remove-Item $App -Recurse -Force }
Move-Item $source.FullName $App
if ($saved) { Copy-Item $saved $keep -Force; Remove-Item $saved -Force }
Remove-Item $zip, $unpack -Recurse -Force -ErrorAction SilentlyContinue

Say 'Preparing a private Python environment...'
if (-not (Test-Path (Join-Path $Venv 'Scripts\python.exe'))) { & $py[0] @($pyArgs + @('-m', 'venv', $Venv)) }
$vpy = Join-Path $Venv 'Scripts\python.exe'
& $vpy -m pip install --upgrade pip --quiet --disable-pip-version-check
& $vpy -m pip install -r (Join-Path $App 'requirements.txt') --quiet --disable-pip-version-check
if ($LASTEXITCODE -ne 0) { throw 'Installing the Python packages failed.' }

# Launcher command and shortcuts
$launcher = Join-Path $Home_ 'AstroAgent.cmd'
Set-Content $launcher -Encoding ASCII -Value "@echo off`r`ncd /d `"$App`"`r`n`"$vpy`" -m astroagent %*`r`n"
$bin = Join-Path $Home_ 'bin'
New-Item -ItemType Directory -Force $bin | Out-Null
Copy-Item $launcher (Join-Path $bin 'astroagent.cmd') -Force
if ($env:ASTROAGENT_INSTALL_TEST) { Write-Host "  Test install finished in $Home_"; return }
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if ($userPath -notlike "*$bin*") { [Environment]::SetEnvironmentVariable('Path', "$userPath;$bin", 'User') }
$shell = New-Object -ComObject WScript.Shell
foreach ($dir in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {
    $lnk = $shell.CreateShortcut((Join-Path $dir 'Astro Agent.lnk'))
    $lnk.TargetPath = $launcher
    $lnk.WorkingDirectory = $App
    $lnk.IconLocation = "$env:SystemRoot\System32\shell32.dll,43"
    $lnk.Save()
}

Write-Host ''
Write-Host '  ✓ Astro Agent is installed.' -ForegroundColor Green
Write-Host '    Start it any time from the "Astro Agent" desktop icon, or type  astroagent  in a new terminal.'
if ($env:ASTROAGENT_UPDATING) {
    # started from the Update now button: the open browser page reloads by itself
    Start-Process $launcher -ArgumentList '--no-browser' -WindowStyle Minimized
    Write-Host '    The new version has started. You can close this window.'
    return
}
Write-Host '    On first start, load the Prediction ToolKit .xlsx in Settings.'
Write-Host ''
& $launcher
