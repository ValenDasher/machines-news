# Publica las noticias y los codigos del vault de Geometry Dash: Machines.
#
#   .\publicar.ps1                 -> publica con un mensaje por defecto
#   .\publicar.ps1 "Nueva noticia" -> publica con ese mensaje
#   .\publicar.ps1 -NoPush         -> deja todo listo pero sin subirlo
#
# Sube solo el numero de version de las noticias, para que el juego no se quede con
# la copia que ya tiene descargada.

param(
    [string] $Mensaje = "Actualizar noticias",
    [switch] $NoPush
)

$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

# 1. el version sube solo: es lo unico que el juego mira para saber si hay algo nuevo
$noticias = Get-Content -Raw -Path 'noticias.json' | ConvertFrom-Json
$version = [Math]::Max([int]$noticias.version + 1, 1000)
$noticias.version = $version
$noticias | ConvertTo-Json -Depth 10 | Set-Content -Path 'noticias.json' -Encoding UTF8
Write-Host "Version de las noticias: $version"

# 2. generar news.dat, news_version.txt y copiar las imagenes
node build.js noticias.json .
if ($LASTEXITCODE -ne 0) { throw "La generacion fallo; no se sube nada." }

# 3. subirlo
git add -A
git commit -m $Mensaje
if ($NoPush) {
    Write-Host "Listo en local. Queda por hacer: git push"
    return
}
git push
Write-Host ""
Write-Host "Publicado. En el juego sale al reiniciarlo (las noticias se bajan al abrir el menu)."
