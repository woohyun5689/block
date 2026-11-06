param(
    [Parameter(Mandatory = $true)][string]$Artifact,
    [ValidateSet('test', 'live')][string]$AdsMode = 'test'
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem

$taskExpected = if ($AdsMode -eq 'test') {
    @{
        App = 'ca-app-pub-3940256099942544~3347511713'
        Units = @('ca-app-pub-3940256099942544/5224354917',
                  'ca-app-pub-3940256099942544/1033173712',
                  'ca-app-pub-3940256099942544/9214589741')
    }
} else {
    @{
        App = 'ca-app-pub-4920604043815237~9917039886'
        Units = @('ca-app-pub-4920604043815237/3292133818',
                  'ca-app-pub-4920604043815237/9098607226',
                  'ca-app-pub-4920604043815237/2765520201')
    }
}
$taskUnitIds = [Collections.Generic.HashSet[string]]::new()
$taskAppIds = [Collections.Generic.HashSet[string]]::new()
$taskArchive = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Artifact).Path)
try {
    foreach ($taskEntry in $taskArchive.Entries) {
        $taskIsDex = $taskEntry.FullName -match '^(base/dex/)?classes[0-9]*\.dex$'
        $taskIsManifest = $taskEntry.FullName -in @('AndroidManifest.xml', 'base/manifest/AndroidManifest.xml')
        if (-not ($taskIsDex -or $taskIsManifest)) { continue }
        $taskStream = $taskEntry.Open()
        $taskMemory = [IO.MemoryStream]::new()
        try {
            $taskStream.CopyTo($taskMemory)
            $taskBytes = $taskMemory.ToArray()
            $taskText = [Text.Encoding]::UTF8.GetString($taskBytes)
            if ($taskIsDex) {
                foreach ($taskMatch in [regex]::Matches($taskText, 'ca-app-pub-\d{16}/\d{10}')) {
                    [void]$taskUnitIds.Add($taskMatch.Value)
                }
            } else {
                # AAB manifests use protobuf UTF-8; APK manifests may use UTF-16 strings.
                $taskText += [Text.Encoding]::Unicode.GetString($taskBytes)
                foreach ($taskMatch in [regex]::Matches($taskText, 'ca-app-pub-\d{16}~\d{10}')) {
                    [void]$taskAppIds.Add($taskMatch.Value)
                }
            }
        } finally {
            $taskStream.Dispose()
            $taskMemory.Dispose()
        }
    }
} finally {
    $taskArchive.Dispose()
}
if ($taskAppIds.Count -ne 1 -or -not $taskAppIds.Contains($taskExpected.App)) {
    throw "AdMob app ID does not match '$AdsMode' mode in $Artifact"
}
if ($taskUnitIds.Count -ne $taskExpected.Units.Count) {
    throw "Unexpected AdMob ad units for '$AdsMode' mode in $Artifact"
}
foreach ($taskUnit in $taskExpected.Units) {
    if (-not $taskUnitIds.Contains($taskUnit)) {
        throw "Missing expected '$AdsMode' ad unit in $Artifact"
    }
}
Write-Output "Verified $AdsMode AdMob app ID and all three ad units in $([IO.Path]::GetFileName($Artifact))."
