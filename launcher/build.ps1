# SPDX-License-Identifier: GPL-3.0-or-later
# Build launcher with csc.exe shipped in .NET Framework 4.x (no Visual Studio needed).
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (-not (Test-Path $csc)) { throw 'csc.exe of .NET Framework 4.x not found' }
$out = Join-Path $here 'bin'
New-Item -ItemType Directory -Force $out | Out-Null
# Version comes from the root package.json
$ver = (Get-Content (Join-Path $here '..\package.json') -Raw | ConvertFrom-Json).version
$info = Join-Path $out 'AssemblyVersion.cs'
Set-Content -Encoding utf8 $info "[assembly: System.Reflection.AssemblyVersion(`"$ver.0`")]`n[assembly: System.Reflection.AssemblyFileVersion(`"$ver.0`")]"
& $csc /nologo /codepage:65001 /target:winexe /optimize+ /platform:anycpu "/out:$out\SportHoloAI.exe" "/win32icon:$here\assets\app.ico" "/win32manifest:$here\app.manifest" `
  /reference:System.Windows.Forms.dll /reference:System.Drawing.dll "$here\SportHoloAI.cs" "$info"
if ($LASTEXITCODE -ne 0) { throw "csc failed ($LASTEXITCODE)" }
Write-Host "OK: $out\SportHoloAI.exe"
