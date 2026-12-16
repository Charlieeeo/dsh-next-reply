<#
    发布 dsh-next-reply 到 npm 并核验结果。

    凭据已在 ~/.npmrc（//registry.npmjs.org/:_authToken=…），本脚本不读也不打印 token。

    用法（在 PowerShell 里）：
        cd E:\Dsh_File\dsh-next-reply
        pwsh -File scripts\publish-npm.ps1

    关键：账号开了 2FA，publish 必须带一次性密码（验证器 App 上的 6 位码）。
    那个码只有你有，且 30 秒就过期，所以这一步必须在**你自己的终端**里跑——
    npm 会在终端里提示你输入。助手代跑必然失败。
#>

$ErrorActionPreference = 'Stop'
$Repo    = 'E:\Dsh_File\dsh-next-reply'
$Reg     = 'https://registry.npmjs.org/'
$Version = '0.10.0'

Set-Location $Repo

Write-Host '=== 发布前确认 ===' -ForegroundColor Cyan
$pkg = Get-Content "$Repo\package.json" -Raw | ConvertFrom-Json
Write-Host "包名版本 : $($pkg.name)@$($pkg.version)"
Write-Host "发布目标 : $($pkg.publishConfig.registry)"
Write-Host "登录身份 : $(npm whoami --registry=$Reg 2>&1 | Select-Object -Last 1)"
Write-Host ''

Write-Host '=== 接下来 npm 会提示你输入一次性密码（验证器 App 上的 6 位码）===' -ForegroundColor Yellow
Write-Host ''

npm publish --registry=$Reg
if ($LASTEXITCODE -ne 0) {
    Write-Host "发布失败，退出码 $LASTEXITCODE" -ForegroundColor Red
    exit $LASTEXITCODE
}

Write-Host ''
Write-Host '=== 核验 npmjs ===' -ForegroundColor Cyan
# npm 的元数据、版本解析、tarball 三条复制链路到达时间不同。
# 刚 publish 完立刻查会看到「版本列表还没有」——那是传播延迟，不是发布失败。
# 这里逐项轮询等它们各自到位，再比对，避免把延迟误报成失败。
function Wait-For {
    param([scriptblock]$Probe, [string]$What, [int]$Tries = 30, [int]$GapSeconds = 20)
    for ($i = 1; $i -le $Tries; $i++) {
        if (& $Probe) { Write-Host "  OK  $What（第 $i 次尝试）" -ForegroundColor Green; return $true }
        Write-Host "  ... $What 尚未就绪（第 $i/$Tries 次）" -ForegroundColor DarkGray
        Start-Sleep -Seconds $GapSeconds
    }
    Write-Host "  FAIL $What 在 $Tries 次尝试后仍未就绪" -ForegroundColor Red
    return $false
}

$packumentOk = Wait-For {
    try {
        $d = Invoke-RestMethod -Uri "https://registry.npmjs.org/dsh-next-reply?cb=$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())" -TimeoutSec 20
        $d.versions.PSObject.Properties.Name -contains '0.10.0'
    } catch { $false }
} 'packument 已含 0.10.0'

$resolveOk = Wait-For {
    (npm view dsh-next-reply versions --registry=$Reg 2>&1 | Select-Object -Last 1) -match '0\.10\.0'
} 'npm 版本解析已跟上'

$dl = "$env:TEMP\npm_dl_$Version.tgz"
$tarballOk = Wait-For {
    try {
        Invoke-WebRequest -Uri "https://registry.npmjs.org/dsh-next-reply/-/dsh-next-reply-$Version.tgz" -OutFile $dl -TimeoutSec 25 -ErrorAction Stop
        $true
    } catch { $false }
} 'tarball 可下载'

Write-Host ''
npm view dsh-next-reply versions --registry=$Reg | Select-Object -Last 5
npm view dsh-next-reply dist-tags --registry=$Reg

Write-Host ''
Write-Host '=== 核验镜像站（npmmirror，通常几分钟内同步）===' -ForegroundColor Cyan
npm view dsh-next-reply dist-tags --registry=https://registry.npmmirror.com 2>&1 |
    Select-Object -Last 3

Write-Host ''
Write-Host '=== 核验 registry 上的 tarball 与本地一致 ===' -ForegroundColor Cyan
$local = (Get-FileHash "$Repo\dsh-next-reply-$Version.tgz" -Algorithm SHA256).Hash
Write-Host "本地   sha256: $local"
if (Test-Path $dl) {
    $remote = (Get-FileHash $dl -Algorithm SHA256).Hash
    Write-Host "registry sha256: $remote"
}
if ($local -eq $remote) {
    Write-Host '✓ 逐字节一致' -ForegroundColor Green
} else {
    Write-Host '✗ 不一致！' -ForegroundColor Red
}

Write-Host ''
Write-Host '=== 装到空目录做一次真安装测试 ===' -ForegroundColor Cyan
$tmp = "$env:TEMP\nr_install"
if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }
New-Item -ItemType Directory -Path $tmp | Out-Null
Push-Location $tmp
npm init -y | Out-Null
npm install "dsh-next-reply@$Version" --registry=$Reg --no-audit --no-fund 2>&1 | Select-Object -Last 3
Write-Host '已安装文件:'
Get-ChildItem 'node_modules\dsh-next-reply' | Select-Object -ExpandProperty Name
Write-Host '随包自查脚本:'
Get-ChildItem 'node_modules\dsh-next-reply\scripts' -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty Name
Pop-Location
