# QA helper: opens a deck in PowerPoint, exports every slide as PNG and reports text that
# overflows its shape or shapes that sit outside the slide.
#   pwsh qa.ps1 -Deck "..\1 - Introduction to Digital Technology.pptx" -Out C:\temp\qa1 [-Slides 3,4,5]
param(
  [Parameter(Mandatory)] [string] $Deck,
  [Parameter(Mandatory)] [string] $Out,
  [int[]] $Slides,
  [switch] $NoImages
)
$ErrorActionPreference = 'Stop'
$deckPath = (Resolve-Path $Deck).Path
New-Item -ItemType Directory -Force $Out | Out-Null
$pp = New-Object -ComObject PowerPoint.Application
try {
  $pres = $pp.Presentations.Open($deckPath, $true, $false, $false)  # ReadOnly, Untitled=false, WithWindow=false
  $sw = $pres.PageSetup.SlideWidth
  $sh = $pres.PageSetup.SlideHeight
  $issues = @()
  foreach ($s in $pres.Slides) {
    $i = $s.SlideIndex
    if ($Slides -and -not ($Slides -contains $i)) { continue }
    if (-not $NoImages) { $s.Export((Join-Path $Out ("slide-{0:D3}.png" -f $i)), 'PNG', 1600, 900) }
    foreach ($sh2 in $s.Shapes) {
      if ($sh2.Left -lt -1 -or $sh2.Top -lt -1 -or ($sh2.Left + $sh2.Width) -gt ($sw + 1) -or ($sh2.Top + $sh2.Height) -gt ($sh + 1)) {
        if ($sh2.Name -notmatch 'Background') { $issues += "slide ${i}: '$($sh2.Name)' extends off-slide" }
      }
      if ($sh2.HasTextFrame -and $sh2.TextFrame2.HasText) {
        $tf = $sh2.TextFrame2
        $need = $tf.TextRange.BoundHeight + $tf.MarginTop + $tf.MarginBottom
        if ($need -gt $sh2.Height + 2) {
          $issues += ("slide {0}: '{1}' text overflows by {2:N1}pt (box {3:N1}pt)" -f $i, $sh2.Name, ($need - $sh2.Height), $sh2.Height)
        }
        if (($sh2.Top + $need) -gt ($sh - 14) -and $sh2.Name -notmatch 'Contents|Slide Number|Footer') {
          $issues += ("slide {0}: '{1}' text reaches the footer area (bottom {2:N1}pt of {3}pt)" -f $i, $sh2.Name, ($sh2.Top + $need), $sh)
        }
      }
    }
  }
  $pres.Close()
  if ($issues.Count) { $issues | ForEach-Object { Write-Output $_ } } else { Write-Output 'No overflow issues found.' }
} finally {
  $pp.Quit()
}
