[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('Start', 'Stop', 'Restart')]
    [string]$Action,
    [switch]$OpenBrowser
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
# 固定访问地址，避免每次启动改变浏览器数据所属的源。
$port = 43187
$siteUrl = "http://localhost:$port/"
$runtimeDir = Join-Path $PSScriptRoot '.runtime'
$stateFile = Join-Path $runtimeDir 'service.json'
$serverArguments = '-m http.server {0} --bind 127.0.0.1 --directory "{1}"' -f $port, $projectRoot

function Get-ManagedProcess {
    if (-not (Test-Path -LiteralPath $stateFile)) { return $null }
    $state = Get-Content -LiteralPath $stateFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($state.root -ne $projectRoot -or $state.port -ne $port) {
        throw '运行记录与当前项目不一致，已停止操作。请检查 scripts\.runtime\service.json。'
    }
    $serverProcess = Get-Process -Id $state.processId -ErrorAction SilentlyContinue
    if ($null -eq $serverProcess) {
        Remove-Item -LiteralPath $stateFile
        return $null
    }
    $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $($state.processId)"
    if ($serverProcess.StartTime.ToUniversalTime().Ticks.ToString() -ne $state.startedUtcTicks -or
        $null -eq $processInfo -or $processInfo.ExecutablePath -ne $state.executable -or
        -not $processInfo.CommandLine.Contains($serverArguments)) {
        throw '进程身份与运行记录不一致，已停止操作，不会关闭其他程序。请检查运行记录。'
    }
    return $serverProcess
}

function Resolve-Python {
    foreach ($candidate in @('py.exe', 'python.exe')) {
        $command = Get-Command $candidate -ErrorAction SilentlyContinue
        if ($null -eq $command) { continue }
        $pythonArgs = @()
        if ($candidate -eq 'py.exe') { $pythonArgs += '-3' }
        # 使用 ASCII JSON 返回路径，兼容中文用户名和 PowerShell 5.1 的终端编码。
        $pythonArgs += @('-c', 'import json, sys; assert sys.version_info >= (3, 7); print(json.dumps(sys.executable))')
        $result = & $command.Source @pythonArgs 2>$null
        if ($LASTEXITCODE -eq 0 -and $result) {
            $executable = [string]($result | ConvertFrom-Json)
            if (Test-Path -LiteralPath $executable) { return $executable }
        }
    }
    throw '未找到 Python 3.7 或更高版本。请先安装 Python 3，再运行启动脚本。'
}

function Confirm-PortAvailable {
    $probe = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $port)
    try { $probe.Start() }
    catch { throw "端口 $port 已被其他程序占用，未关闭任何进程。请先排查占用后再启动。" }
    finally { $probe.Stop() }
}

function Start-Site {
    $existing = Get-ManagedProcess
    if ($null -ne $existing) {
        Write-Host "三千集已在运行，无需重复启动（PID：$($existing.Id)）。" -ForegroundColor Green
        return
    }
    Confirm-PortAvailable
    $python = Resolve-Python
    New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null
    $serverProcess = Start-Process -FilePath $python -ArgumentList $serverArguments -WorkingDirectory $projectRoot `
        -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeDir 'server.log') `
        -RedirectStandardError (Join-Path $runtimeDir 'server-error.log') -PassThru
    try {
        $serverProcess.Refresh()
        if ($serverProcess.HasExited) { throw '服务启动后立即退出。' }
        @{
            root = $projectRoot
            port = $port
            processId = $serverProcess.Id
            startedUtcTicks = $serverProcess.StartTime.ToUniversalTime().Ticks.ToString()
            executable = $python
        } | ConvertTo-Json | Set-Content -LiteralPath $stateFile -Encoding UTF8

        $ready = $false
        for ($attempt = 0; $attempt -lt 30; $attempt++) {
            $serverProcess.Refresh()
            if ($serverProcess.HasExited) { break }
            try {
                $response = Invoke-WebRequest -Uri "http://127.0.0.1:$port/index.html" -UseBasicParsing -TimeoutSec 1
                $ready = $response.StatusCode -eq 200 -and $response.Content.Contains('./assets/js/app.js')
            }
            catch [System.Net.WebException] { $ready = $false }
            if ($ready) { break }
            Start-Sleep -Milliseconds 100
        }
        if (-not $ready) { throw '服务未就绪，请检查 scripts\.runtime\server-error.log。' }
        Write-Host "三千集已启动（PID：$($serverProcess.Id)）。" -ForegroundColor Green
    }
    catch {
        $serverProcess.Refresh()
        if (-not $serverProcess.HasExited) { $serverProcess.Kill(); $serverProcess.WaitForExit() }
        if (Test-Path -LiteralPath $stateFile) { Remove-Item -LiteralPath $stateFile }
        throw
    }
}

function Stop-Site {
    $serverProcess = Get-ManagedProcess
    if ($null -eq $serverProcess) {
        Write-Host '三千集当前未运行，无需关闭。'
        return
    }
    $serverProcess.Kill()
    if (-not $serverProcess.WaitForExit(5000)) { throw '服务未能在 5 秒内退出，请检查进程。' }
    Remove-Item -LiteralPath $stateFile
    Write-Host '三千集服务已关闭，浏览器和已有窗口保持打开。' -ForegroundColor Green
}

# 避免双击多次时同时启停；互斥量只针对当前项目路径。
$pathHash = [System.Security.Cryptography.SHA256]::Create()
$mutex = $null
$locked = $false
try {
    $name = [BitConverter]::ToString($pathHash.ComputeHash([Text.Encoding]::UTF8.GetBytes($projectRoot.ToLowerInvariant()))).Replace('-', '')
    $mutex = New-Object System.Threading.Mutex($false, "Local\Sanqianji_$name")
    try { $locked = $mutex.WaitOne(0) }
    catch [System.Threading.AbandonedMutexException] { $locked = $true }
    if (-not $locked) { throw '另一个启动或关闭操作正在进行，请稍后再试。' }
    if ($Action -eq 'Stop' -or $Action -eq 'Restart') { Stop-Site }
    if ($Action -eq 'Start' -or $Action -eq 'Restart') {
        Start-Site
        Write-Host "访问地址：$siteUrl"
        Write-Host '服务在后台运行。当前窗口可保留，也可手动关闭；停止服务请运行「关闭.cmd」。'
        if ($OpenBrowser) { Start-Process $siteUrl }
    }
}
catch {
    Write-Host "操作失败：$($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
finally {
    if ($locked) { $mutex.ReleaseMutex() }
    if ($null -ne $mutex) { $mutex.Dispose() }
    $pathHash.Dispose()
}
