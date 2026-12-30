# Recreates "Umadex.lnk" in the project root. Run it again after moving the folder.
$root = Split-Path -Parent $PSScriptRoot
$link = Join-Path $root "Umadex.lnk"
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
$shortcut.TargetPath = Join-Path $root "Umadex.bat"
$shortcut.WorkingDirectory = $root
$shortcut.Description = "Start Umadex and open it in the browser"
$shortcut.IconLocation = "$(Join-Path $root 'public\icon.ico'),0"
$shortcut.WindowStyle = 7
$shortcut.Save()
Write-Host "Created: $link"
