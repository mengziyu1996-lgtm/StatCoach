# Build the native Windows icon for StatCoach.
# Run with Windows PowerShell 5.1 or PowerShell 7 on Windows.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

function New-StatCoachIconFrame([int]$Size) {
    # Supersample so the rounded corners and line caps retain smooth alpha.
    $scale = 4
    $side = $Size * $scale
    $large = [Drawing.Bitmap]::new($side, $side)
    $canvas = [Drawing.Graphics]::FromImage($large)
    $path = [Drawing.Drawing2D.GraphicsPath]::new()
    $green = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#0B483D'))
    $pen = [Drawing.Pen]::new([Drawing.Color]::White)
    try {
        $canvas.ScaleTransform($scale, $scale)
        $canvas.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
        $canvas.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
        $d = [single]($Size * 20 / 40)
        $far = [single]($Size - $d)
        $path.AddArc(0.0, 0.0, $d, $d, 180.0, 90.0)
        $path.AddArc($far, 0.0, $d, $d, 270.0, 90.0)
        $path.AddArc($far, $far, $d, $d, 0.0, 90.0)
        $path.AddArc(0.0, $far, $d, $d, 90.0, 90.0)
        $path.CloseFigure()
        $canvas.FillPath($green, $path)

        # 40-unit design. The area under the bell is a five-bin histogram.
        $canvas.ScaleTransform(($Size / 40), ($Size / 40))
        $ink = [Drawing.ColorTranslator]::FromHtml('#D5F78A')
        $pen.StartCap = $pen.EndCap = [Drawing.Drawing2D.LineCap]::Round
        $pen.Color = $ink
        $pen.Width = if ($Size -le 24) { 3.2 } else { 2.75 }
        $canvas.DrawBezier($pen, 5.0, 23.5, 12.5, 23.5, 12.5, 8.8, 20.0, 8.8)
        $canvas.DrawBezier($pen, 20.0, 8.8, 27.5, 8.8, 27.5, 23.5, 35.0, 23.5)
        $bars = if ($Size -eq 16) {
            (5,27.5,4), (11,23.5,4), (17.5,15.0,5), (25,23.5,4), (31,27.5,4)
        } else {
            (6,27,4), (12,22,4), (18,14.5,4), (24,22,4), (30,27,4)
        }
        foreach ($bar in $bars) {
            $x, $top, $w = $bar
            $green.Color = if ($x -lt 11 -or $x -ge 30) {
                [Drawing.ColorTranslator]::FromHtml('#78CFA6')
            } elseif ($x -lt 17 -or $x -ge 24) {
                [Drawing.ColorTranslator]::FromHtml('#ADE77E')
            } else { $ink }
            $canvas.FillEllipse($green,[single]$x,[single]$top,[single]$w,[single]$w)
            $start = $top + $w / 2
            $canvas.FillRectangle($green,[single]$x,[single]$start,[single]$w,[single](31.7 - $start))
        }
        $frame = [Drawing.Bitmap]::new($Size, $Size, [Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $output = [Drawing.Graphics]::FromImage($frame)
        $edges = [Drawing.Imaging.ImageAttributes]::new()
        try {
            $output.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBilinear
            $output.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
            $edges.SetWrapMode([Drawing.Drawing2D.WrapMode]::TileFlipXY)
            $output.DrawImage($large, [Drawing.Rectangle]::new(0, 0, $Size, $Size),
                0, 0, $side, $side, [Drawing.GraphicsUnit]::Pixel, $edges)
        } finally { $edges.Dispose(); $output.Dispose() }
        return $frame
    } finally {
        $green.Dispose(); $pen.Dispose(); $path.Dispose(); $canvas.Dispose(); $large.Dispose()
    }
}

function Write-StatCoachIconFrame([IO.BinaryWriter]$Writer, [Drawing.Bitmap]$Frame) {
    $size = $Frame.Width
    if ($size -eq 256) {
        $Frame.Save($Writer.BaseStream, [Drawing.Imaging.ImageFormat]::Png)
        return
    }
    # Legacy-compatible BGRA DIB, bottom-up. The header counts both image and mask.
    $stride = [int]([Math]::Ceiling($size / 32) * 4)
    $mask = [byte[]]::new($stride * $size)
    $Writer.Write([int]40)
    $Writer.Write([int]$size)
    $Writer.Write([int]($size * 2))
    $Writer.Write([uint16]1)
    $Writer.Write([uint16]32)
    $Writer.Write([byte[]]::new(24))
    for ($row = 0; $row -lt $size; $row++) {
        for ($x = 0; $x -lt $size; $x++) {
            $pixel = $Frame.GetPixel($x, ($size - $row - 1))
            $Writer.Write($pixel.ToArgb())
            if ($pixel.A -eq 0) {
                $mask[$row * $stride + ($x -shr 3)] = $mask[$row * $stride + ($x -shr 3)] -bor (128 -shr ($x % 8))
            }
        }
    }
    $Writer.Write($mask)
}

$sizes = 16, 24, 32, 48, 64, 128, 256
$stream = [IO.MemoryStream]::new()
$icon = [IO.BinaryWriter]::new($stream)
try {
    $icon.Write([uint16]0)
    $icon.Write([uint16]1)
    $icon.Write([uint16]$sizes.Length)
    $icon.Write([byte[]]::new(16 * $sizes.Length))
    for ($index = 0; $index -lt $sizes.Length; $index++) {
        $size = $sizes[$index]
        $frame = New-StatCoachIconFrame $size
        $data = [IO.MemoryStream]::new()
        $writer = [IO.BinaryWriter]::new($data)
        try {
            Write-StatCoachIconFrame $writer $frame
            $writer.Flush()
            $stream.Position = 6 + 16 * $index
            $icon.Write([byte]($size % 256))
            $icon.Write([byte]($size % 256))
            $icon.Write([uint16]0)
            $icon.Write([uint16]1)
            $icon.Write([uint16]32)
            $icon.Write([uint32]$data.Length)
            $icon.Write([uint32]$stream.Length)
            $stream.Position = $stream.Length
            $icon.Write($data.ToArray())
        } finally { $writer.Dispose(); $data.Dispose(); $frame.Dispose() }
    }
    $icon.Flush()
    [IO.File]::WriteAllBytes((Join-Path $PSScriptRoot 'StatCoach.ico'), $stream.ToArray())
} finally { $icon.Dispose(); $stream.Dispose() }
