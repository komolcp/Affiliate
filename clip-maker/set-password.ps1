# ตั้งหรือเปลี่ยนรหัสผ่านของ index.html
# เก็บเฉพาะค่าที่แปลงแล้ว ไม่บันทึกอีเมลหรือรหัสผ่าน
param([Parameter(Mandatory=$true)][string]$Email,[System.Security.SecureString]$Password,[string]$File)
$ErrorActionPreference='Stop'
if(-not $File){$File=Join-Path $PSScriptRoot 'index.html'}
function ConvertTo-Plain($s){(New-Object System.Net.NetworkCredential('',$s)).Password}
if(-not $Password){
  $Password=Read-Host 'ตั้งรหัสผ่านใหม่ (อย่างน้อย 12 ตัว)' -AsSecureString
  $again=Read-Host 'พิมพ์รหัสผ่านอีกครั้ง' -AsSecureString
  if((ConvertTo-Plain $Password) -cne (ConvertTo-Plain $again)){Write-Host 'รหัสสองครั้งไม่ตรงกัน ยังไม่ได้เปลี่ยนอะไร';exit 1}
}
$plain=ConvertTo-Plain $Password
if($plain.Length -lt 12){Write-Host 'รหัสสั้นเกินไป ต้องอย่างน้อย 12 ตัว ยังไม่ได้เปลี่ยนอะไร';exit 1}
$salt=New-Object byte[] 16
$rng=[System.Security.Cryptography.RandomNumberGenerator]::Create();$rng.GetBytes($salt)
$bytes=[System.Text.Encoding]::UTF8.GetBytes($Email.Trim().ToLowerInvariant()+"`n"+$plain)
$kdf=New-Object System.Security.Cryptography.Rfc2898DeriveBytes($bytes,$salt,600000,[System.Security.Cryptography.HashAlgorithmName]::SHA256)
$v=[System.Security.Cryptography.SHA256]::Create().ComputeHash($kdf.GetBytes(32))
$html=[System.IO.File]::ReadAllText($File)
$rx=[regex]"const LOCK=\{s:'[^']*',v:'[^']*'\};"
if($rx.Matches($html).Count -ne 1){Write-Host 'ไม่พบตำแหน่งใส่รหัสใน index.html';exit 1}
$line="const LOCK={s:'"+[Convert]::ToBase64String($salt)+"',v:'"+[Convert]::ToBase64String($v)+"'};"
[System.IO.File]::WriteAllText($File,$html.Replace($rx.Match($html).Value,$line),(New-Object System.Text.UTF8Encoding($false)))
Write-Host 'ตั้งรหัสผ่านเรียบร้อยแล้ว'
