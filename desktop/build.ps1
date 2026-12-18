param(
    [string]$WorkDir = (Join-Path $PSScriptRoot '..\..\..\work\desktop-build'),
    [string]$OutFile,
    [switch]$TestApp
)
# Offline build. Put the Microsoft.Web.WebView2 1.0.3405.78 NuGet archive
# in WorkDir as webview2.zip. The archive is verified before extraction.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$RootPath = (Resolve-Path -LiteralPath "$PSScriptRoot\..").Path
$WorkDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($WorkDir)
if (-not $OutFile) {
    $OutFile = if ($TestApp) { Join-Path $WorkDir 'StatCoach.Test.exe' }
               else { Join-Path $RootPath '..\StatCoach.exe' }
}
$OutFile = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutFile)
New-Item -ItemType Directory -Path $WorkDir,(Split-Path -Path $OutFile -Parent) -Force | Out-Null
$Archive = Join-Path $WorkDir 'webview2.zip'
if (-not (Test-Path -LiteralPath $Archive -PathType Leaf)) {
    throw "Offline build requires Microsoft.Web.WebView2 1.0.3405.78 at $Archive"
}
if ((Get-FileHash -Algorithm SHA256 -LiteralPath $Archive).Hash -ne 'D035807B2AABA871E8C014759626F566E96934E6CE6F0587056EE81D5228C373') {
    throw 'Unexpected WebView2 SDK hash'
}
foreach ($name in 'public\index.html','src\desktop.js','package.json','cli.js') {
    if (-not (Test-Path -LiteralPath (Join-Path $RootPath $name) -PathType Leaf)) {
        throw "Missing application file: $name"
    }
}
$SdkDir = Join-Path $WorkDir 'sdk'
Expand-Archive -LiteralPath $Archive -DestinationPath $SdkDir -Force
$Core = Join-Path $SdkDir 'lib\net462\Microsoft.Web.WebView2.Core.dll'
$Forms = Join-Path $SdkDir 'lib\net462\Microsoft.Web.WebView2.WinForms.dll'
$Loader = Join-Path $SdkDir 'runtimes\win-x64\native\WebView2Loader.dll'
$Bundle = Join-Path $WorkDir 'app.zip'
$Stream = [IO.File]::Open($Bundle, [IO.FileMode]::Create)
$Zip = [IO.Compression.ZipArchive]::new($Stream,[IO.Compression.ZipArchiveMode]::Create)
function Add-StatCoachAsset([string]$Source, [string]$Name) {
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
        $Zip, $Source, $Name.Replace('\','/'), [IO.Compression.CompressionLevel]::Optimal
    ) | Out-Null
}
try {
    foreach ($folder in 'public','src') {
        foreach ($file in (Get-ChildItem -LiteralPath (Join-Path $RootPath $folder) -Recurse -File | Sort-Object FullName)) {
            if ($file.Name.StartsWith('.') -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { continue }
            Add-StatCoachAsset $file.FullName $file.FullName.Substring($RootPath.Length + 1)
        }
    }
    Add-StatCoachAsset "$RootPath\package.json" 'package.json'
    Add-StatCoachAsset "$RootPath\cli.js" 'cli.js'
    foreach ($file in $Core,$Forms,$Loader) { Add-StatCoachAsset $file ([IO.Path]::GetFileName($file)) }
    Add-StatCoachAsset "$SdkDir\LICENSE.txt" 'WebView2-LICENSE.txt'
    Add-StatCoachAsset "$SdkDir\NOTICE.txt" 'WebView2-NOTICE.txt'
} finally { $Zip.Dispose(); $Stream.Dispose() }

$Csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$Params = @('/nologo','/target:winexe','/optimize+','/platform:x64','/codepage:65001',"/out:$OutFile",
    "/win32icon:$PSScriptRoot\StatCoach.ico","/win32manifest:$PSScriptRoot\StatCoach.manifest",
    "/resource:$Bundle,StatCoach.zip",'/r:System.Windows.Forms.dll','/r:System.Drawing.dll',
    '/r:System.IO.Compression.dll',"/r:$Forms","/r:$Core")
if ($TestApp) { $Params += @('/define:STATCOACH_TEST',"$PSScriptRoot\Smoke.cs") }
$Params += "$PSScriptRoot\Program.cs"
& $Csc @Params
if ($LASTEXITCODE -ne 0) { throw 'Failed to build StatCoach' }
Get-Item -LiteralPath $OutFile | Select-Object FullName,Length
