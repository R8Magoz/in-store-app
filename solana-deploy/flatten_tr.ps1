$path = Join-Path $PSScriptRoot "index.html"
$c = [IO.File]::ReadAllText($path)
$i0 = $c.IndexOf("const TR = {")
$iEs = $c.IndexOf("  es: {", $i0)
$iMk = $c.IndexOf("const mkT=", $iEs)
if ($i0 -lt 0 -or $iEs -lt 0 -or $iMk -lt 0) { throw "markers not found" }
$before = $c.Substring(0, $i0)
$esInner = $c.Substring($iEs + 7)
$idx = $esInner.LastIndexOf("  }};")
if ($idx -lt 0) { throw "close not found" }
$trBody = $esInner.Substring(0, $idx).TrimEnd()
$after = $c.Substring($iEs + 7 + $idx + 5)
$new = $before + "const TR = {" + [Environment]::NewLine + $trBody + [Environment]::NewLine + "};" + [Environment]::NewLine + $after
[IO.File]::WriteAllText($path, $new)
Write-Host "OK len" $new.Length
