param(
    [string]$SourceImage = (Join-Path $PSScriptRoot '..\assets\app-icon-master.png')
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$iconProject = Split-Path $PSScriptRoot -Parent
$iconSource = [System.Drawing.Bitmap]::new((Resolve-Path -LiteralPath $SourceImage).Path)

function Write-IconImage {
    param([string]$RelativePath, [int]$Size, [int]$ArtworkSize = $Size)

    $iconPath = Join-Path $iconProject $RelativePath
    New-Item -ItemType Directory -Path (Split-Path $iconPath -Parent) -Force | Out-Null
    $iconPixelFormat = if ($ArtworkSize -lt $Size) { [System.Drawing.Imaging.PixelFormat]::Format32bppArgb } else { [System.Drawing.Imaging.PixelFormat]::Format24bppRgb }
    $iconBitmap = [System.Drawing.Bitmap]::new($Size, $Size, $iconPixelFormat)
    $iconGraphics = [System.Drawing.Graphics]::FromImage($iconBitmap)
    $iconAttributes = [System.Drawing.Imaging.ImageAttributes]::new()
    try {
        # Let the adaptive icon's background layer fill its extra animation margin.
        if ($ArtworkSize -lt $Size) { $iconGraphics.Clear([System.Drawing.Color]::Transparent) }
        else { $iconGraphics.Clear([System.Drawing.Color]::FromArgb(4, 10, 33)) }
        $iconGraphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
        $iconGraphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $iconGraphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $iconAttributes.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)
        $iconInset = [int](($Size - $ArtworkSize) / 2)
        $iconRectangle = [System.Drawing.Rectangle]::new($iconInset, $iconInset, $ArtworkSize, $ArtworkSize)
        $iconGraphics.DrawImage($iconSource, $iconRectangle, 0, 0, $iconSource.Width, $iconSource.Height, [System.Drawing.GraphicsUnit]::Pixel, $iconAttributes)
        $iconBitmap.Save($iconPath, [System.Drawing.Imaging.ImageFormat]::Png)
        Write-Output "$RelativePath ($Size x $Size)"
    } finally {
        $iconAttributes.Dispose()
        $iconGraphics.Dispose()
        $iconBitmap.Dispose()
    }
}

try {
    if ($iconSource.Width -ne $iconSource.Height) { throw 'The app icon master must be square.' }
    Write-IconImage -RelativePath 'dist\assets\favicon-32.png' -Size 32
    Write-IconImage -RelativePath 'dist\assets\app-icon-180.png' -Size 180
    Write-IconImage -RelativePath 'dist\assets\app-icon-512.png' -Size 512
    # 432 px represents the full 108 dp adaptive layer at xxxhdpi. The selected
    # artwork sits in the central 300 px so its L and laser fit circular masks.
    Write-IconImage -RelativePath 'android\app\src\main\res\drawable-nodpi\ic_launcher_artwork.png' -Size 432 -ArtworkSize 300
} finally {
    $iconSource.Dispose()
}
