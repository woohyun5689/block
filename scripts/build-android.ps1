param(
    [string]$OutputDirectory = (Join-Path $PSScriptRoot '..\artifacts\android')
)

$ErrorActionPreference = 'Stop'
$taskProject = Split-Path $PSScriptRoot -Parent
$taskTools = Join-Path (Split-Path $taskProject -Parent) '.android-tools'
$taskOriginalEnvironment = @{}
foreach ($taskName in @('JAVA_HOME', 'ANDROID_HOME', 'ANDROID_SDK_ROOT', 'GRADLE_USER_HOME')) {
    $taskOriginalEnvironment[$taskName] = [Environment]::GetEnvironmentVariable($taskName, 'Process')
}

try {
    if (-not $env:JAVA_HOME -and (Test-Path (Join-Path $taskTools 'jdk'))) {
        $env:JAVA_HOME = (Get-ChildItem (Join-Path $taskTools 'jdk') -Directory | Select-Object -First 1).FullName
    }
    if (-not $env:ANDROID_HOME) {
        if ($env:ANDROID_SDK_ROOT) { $env:ANDROID_HOME = $env:ANDROID_SDK_ROOT }
        elseif (Test-Path (Join-Path $taskTools 'sdk')) { $env:ANDROID_HOME = Join-Path $taskTools 'sdk' }
        elseif (Test-Path (Join-Path $env:LOCALAPPDATA 'Android\Sdk')) {
            $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
        }
    }
    if (-not $env:JAVA_HOME -or -not $env:ANDROID_HOME) {
        throw 'Set JAVA_HOME (JDK 17+) and ANDROID_HOME (Android SDK) before building.'
    }
    $env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
    if (-not $env:GRADLE_USER_HOME -and (Test-Path $taskTools)) {
        $env:GRADLE_USER_HOME = Join-Path $taskTools 'gradle-user-home'
    }

    Push-Location (Join-Path $taskProject 'android')
    try {
        & .\gradlew.bat --no-daemon --console=plain assembleDebug lintDebug
        if ($LASTEXITCODE -ne 0) { throw 'Android build or lint failed.' }
    } finally { Pop-Location }

    $taskApk = Join-Path $taskProject 'android\app\build\outputs\apk\debug\app-debug.apk'
    $taskSigner = Join-Path $env:ANDROID_HOME 'build-tools\35.0.0\apksigner.bat'
    & $taskSigner verify --verbose $taskApk
    if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed.' }

    New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
    $taskOutput = Join-Path $OutputDirectory 'neon-fit-debug.apk'
    Copy-Item -LiteralPath $taskApk -Destination $taskOutput -Force
    $taskHash = Get-FileHash -LiteralPath $taskOutput -Algorithm SHA256
    Set-Content -LiteralPath (Join-Path $OutputDirectory 'neon-fit-debug.apk.sha256') `
        -Value ($taskHash.Hash.ToLowerInvariant() + '  neon-fit-debug.apk') -Encoding ascii
    Get-Item -LiteralPath $taskOutput | Select-Object FullName, Length, LastWriteTime
} finally {
    foreach ($taskName in $taskOriginalEnvironment.Keys) {
        [Environment]::SetEnvironmentVariable($taskName, $taskOriginalEnvironment[$taskName], 'Process')
    }
}
