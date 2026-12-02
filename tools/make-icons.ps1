# 產生 App 圖示（PNG）。用法：powershell -ExecutionPolicy Bypass -File tools\make-icons.ps1
# 註：這個檔案存成 UTF-8 with BOM，Windows PowerShell 5.1 才讀得懂中文；
#     圖示上的字仍用字碼表示（0x6536 = 收、0x652F = 支），就算編碼跑掉也不會畫錯。

Add-Type -AssemblyName System.Drawing

$outDir = Join-Path $PSScriptRoot '..\icons'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$label = [string][char]0x6536 + [string][char]0x652F
$bg = [System.Drawing.ColorTranslator]::FromHtml('#256abf')

function New-AppIcon {
  param([int]$Size, [string]$Name, [double]$TextScale = 0.30)

  $bmp = New-Object System.Drawing.Bitmap($Size, $Size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  try {
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAlias
    $g.Clear($bg)

    $font = New-Object System.Drawing.Font('Microsoft JhengHei', [single]($Size * $TextScale), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $fmt = [System.Drawing.StringFormat]::GenericTypographic
    $path.AddString($label, $font.FontFamily, [int]$font.Style, $font.Size, (New-Object System.Drawing.PointF(0, 0)), $fmt)

    # 以實際字形外框置中（比 DrawString 的置中準確）
    $b = $path.GetBounds()
    $m = New-Object System.Drawing.Drawing2D.Matrix
    $m.Translate([single](($Size - $b.Width) / 2 - $b.X), [single](($Size - $b.Height) / 2 - $b.Y))
    $path.Transform($m)
    $g.FillPath([System.Drawing.Brushes]::White, $path)
    # 系統字型的粗體不一定夠粗，加一圈描邊讓小尺寸也清楚
    $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::White, [single]($Size * 0.014))
    $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
    $g.DrawPath($pen, $path)
    $pen.Dispose()

    $file = Join-Path $outDir $Name
    $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Output "已產生 $file"
  }
  finally {
    $g.Dispose()
    $bmp.Dispose()
  }
}

New-AppIcon -Size 180 -Name 'apple-touch-icon.png'
New-AppIcon -Size 192 -Name 'icon-192.png'
New-AppIcon -Size 512 -Name 'icon-512.png'
# maskable 圖示的內容要縮在中央 80% 的安全範圍內
New-AppIcon -Size 512 -Name 'icon-maskable-512.png' -TextScale 0.24
