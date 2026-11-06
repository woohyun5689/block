param(
    [switch]$InitializeUploadKey,
    [switch]$SkipBuild,
    [ValidateSet('test', 'live')][string]$AdsMode = 'test'
)
$ErrorActionPreference = 'Stop'
$taskProject = Split-Path $PSScriptRoot -Parent
$taskTools = Join-Path (Split-Path $taskProject -Parent) '.android-tools'
$taskKeyDirectory = Join-Path $env:USERPROFILE '.android\neonfit-upload'
$taskKey = Join-Path $taskKeyDirectory 'neonfit-upload.jks'
$taskSecret = Join-Path $taskKeyDirectory 'upload-password.dpapi'
$taskAlias = 'neonfit-upload'
$taskOldEnvironment = @{}
foreach ($taskName in @('JAVA_HOME','ANDROID_HOME','ANDROID_SDK_ROOT','GRADLE_USER_HOME','NEONFIT_SIGNING_PASSWORD')) {
    $taskOldEnvironment[$taskName] = [Environment]::GetEnvironmentVariable($taskName, 'Process')
}
try {
    if (-not $env:JAVA_HOME) { $env:JAVA_HOME = (Get-ChildItem (Join-Path $taskTools 'jdk') -Directory | Select-Object -First 1).FullName }
    if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $taskTools 'sdk' }
    $env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
    if (-not $env:GRADLE_USER_HOME) { $env:GRADLE_USER_HOME = Join-Path $taskTools 'gradle-user-home' }
    if (-not (Test-Path -LiteralPath $taskKey)) {
        if (-not $InitializeUploadKey) { throw 'Upload key missing. Use -InitializeUploadKey only for this app first upload.' }
        if (Test-Path -LiteralPath $taskSecret) { throw 'Existing password without key: restore the key; do not replace its identity.' }
        New-Item -ItemType Directory -Path $taskKeyDirectory -Force | Out-Null
        $taskPrincipal = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
        & icacls.exe $taskKeyDirectory /inheritance:r /grant:r ($taskPrincipal + ':(OI)(CI)F') | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'Could not restrict upload key directory.' }
        $taskRandom = New-Object byte[] 48
        $taskRng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        try { $taskRng.GetBytes($taskRandom) } finally { $taskRng.Dispose() }
        $env:NEONFIT_SIGNING_PASSWORD = [Convert]::ToBase64String($taskRandom)
        $taskSecure = ConvertTo-SecureString $env:NEONFIT_SIGNING_PASSWORD -AsPlainText -Force
        ConvertFrom-SecureString $taskSecure | Set-Content -LiteralPath $taskSecret -Encoding ascii
        & (Join-Path $env:JAVA_HOME 'bin\keytool.exe') -genkeypair -keystore $taskKey -storetype JKS -alias $taskAlias -keyalg RSA -keysize 3072 -validity 10950 -dname 'CN=Neon Fit Upload' -storepass:env NEONFIT_SIGNING_PASSWORD -keypass:env NEONFIT_SIGNING_PASSWORD
        if ($LASTEXITCODE -ne 0) { throw 'Upload key generation failed; retain directory for recovery.' }
    } else {
        if (-not (Test-Path -LiteralPath $taskSecret)) { throw 'Existing key requires its original password file.' }
        $taskSecure = (Get-Content -LiteralPath $taskSecret -Raw).Trim() | ConvertTo-SecureString
        $taskPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($taskSecure)
        try { $env:NEONFIT_SIGNING_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($taskPtr) }
        finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($taskPtr) }
    }
    if (-not $SkipBuild) {
        Push-Location (Join-Path $taskProject 'android')
        try {
            & .\gradlew.bat --no-daemon --console=plain "-PneonfitAdsMode=$AdsMode" bundleRelease lintRelease
            if ($LASTEXITCODE -ne 0) { throw 'Release build or lint failed.' }
        } finally { Pop-Location }
    }
    $taskVersion = (Get-Content -LiteralPath (Join-Path $taskProject 'package.json') -Raw | ConvertFrom-Json).version
    $taskOutputDirectory = Join-Path $taskProject 'artifacts\android'
    New-Item -ItemType Directory -Path $taskOutputDirectory -Force | Out-Null
    $taskBundle = Join-Path $taskProject 'android\app\build\outputs\bundle\release\app-release.aab'
    # Inspect the actual bundle, including when -SkipBuild reuses an older build.
    & (Join-Path $PSScriptRoot 'verify-android-ads.ps1') -Artifact $taskBundle -AdsMode $AdsMode
    $taskOutput = Join-Path $taskOutputDirectory ('neon-fit-' + $taskVersion + '-' + $AdsMode + '-ads.aab')
    Copy-Item -LiteralPath $taskBundle -Destination $taskOutput -Force
    & (Join-Path $env:JAVA_HOME 'bin\jarsigner.exe') -keystore $taskKey -storepass:env NEONFIT_SIGNING_PASSWORD -keypass:env NEONFIT_SIGNING_PASSWORD -sigalg SHA256withRSA -digestalg SHA-256 $taskOutput $taskAlias
    if ($LASTEXITCODE -ne 0) { throw 'Release bundle signing failed.' }
    & (Join-Path $env:JAVA_HOME 'bin\jarsigner.exe') -verify $taskOutput
    if ($LASTEXITCODE -ne 0) { throw 'Release bundle verification failed.' }
    & (Join-Path $env:JAVA_HOME 'bin\keytool.exe') -exportcert -rfc -keystore $taskKey -alias $taskAlias -storepass:env NEONFIT_SIGNING_PASSWORD -file (Join-Path $taskOutputDirectory 'neonfit-upload-certificate.pem')
    if ($LASTEXITCODE -ne 0) { throw 'Upload certificate export failed.' }
    $taskHash = (Get-FileHash -LiteralPath $taskOutput -Algorithm SHA256).Hash.ToLowerInvariant()
    Set-Content -LiteralPath ($taskOutput + '.sha256') -Value ($taskHash + '  ' + [IO.Path]::GetFileName($taskOutput)) -Encoding ascii
    Get-Item -LiteralPath $taskOutput | Select-Object FullName,Length,LastWriteTime
    Write-Output "AdMob mode: $AdsMode"
    Write-Output 'Upload key stays outside the repository; its password is protected with Windows DPAPI.'
} finally {
    foreach ($taskName in $taskOldEnvironment.Keys) { [Environment]::SetEnvironmentVariable($taskName, $taskOldEnvironment[$taskName], 'Process') }
}
