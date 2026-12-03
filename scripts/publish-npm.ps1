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
$Version = '0.9.1'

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
$dl = "$env:TEMP\npm_dl_$Version.tgz"
Invoke-WebRequest -Uri "https://registry.npmjs.org/dsh-next-reply/-/dsh-next-reply-$Version.tgz" -OutFile $dl
$remote = (Get-FileHash $dl -Algorithm SHA256).Hash
Write-Host "registry sha256: $remote"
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
