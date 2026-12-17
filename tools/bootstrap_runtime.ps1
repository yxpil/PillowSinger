# PillowSinger Studio 首次启动运行时引导（Windows / PowerShell 5+）
# 作用：在安装目录下创建 runtime\ 便携 Python 环境并装好依赖。
# 安装包内不含模型与 Python 依赖：模型由后端启动时从魔搭 / HF 镜像自动下载（见 server/models_download.py）。
# 用法：powershell -NoProfile -ExecutionPolicy Bypass -File tools\bootstrap_runtime.ps1 [-Root <安装目录>]
param([string]$Root = "")

$ErrorActionPreference = "Continue"
$ProgressPreference = "SilentlyContinue"

if (-not $Root) { $Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path) }
$Root = (Resolve-Path $Root).Path
Set-Location $Root

$runtime = Join-Path $Root "runtime"
$logDir = Join-Path $Root "work"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir "bootstrap.log"
$marker = Join-Path $runtime ".ready"

function Log($msg) {
  $line = "[{0}] {1}" -f (Get-Date -Format "HH:mm:ss"), $msg
  Write-Host $line
  Add-Content -Path $log -Value $line -Encoding UTF8
}

function Fail($msg) {
  Log "失败：$msg"
  exit 2
}

Log "===== PillowSinger 运行环境引导开始 root=$Root ====="

$py = Join-Path $runtime "Scripts\python.exe"
if (-not (Test-Path $py)) { $py = Join-Path $runtime "python.exe" }
if ((Test-Path $py) -and (Test-Path $marker)) {
  Log "运行环境已就绪：$py"
  exit 0
}

# ---------------------------------------------------------------- 1) 找可用的基础 Python（3.10 - 3.12）
$base = $null
$cands = @()
if ($env:PILLOWSINGER_PYTHON) { $cands += $env:PILLOWSINGER_PYTHON }
foreach ($v in @("3.11", "3.12", "3.10")) {
  try {
    $p = & py "-$v" -c "import sys;print(sys.executable)" 2>$null
    if ($LASTEXITCODE -eq 0 -and $p) { $cands += $p.Trim() }
  } catch {}
}
$onPath = Get-Command python -ErrorAction SilentlyContinue
if ($onPath) { $cands += $onPath.Source }

foreach ($c in $cands) {
  if (-not $c -or -not (Test-Path $c)) { continue }
  $ver = & $c -c "import sys;print('%d.%d'%sys.version_info[:2])" 2>$null
  if ($LASTEXITCODE -ne 0) { continue }
  if ($ver -match "^3\.(10|11|12)$") { $base = $c; break }
}
if ($base) { Log "基础 Python：$base" } else { Log "本机未找到 3.10-3.12 的 Python，改用便携版" }

# ---------------------------------------------------------------- 2) 建立 runtime 环境
if (-not (Test-Path $py)) {
  if ($base) {
    if (Test-Path $runtime) { Remove-Item $runtime -Recurse -Force -ErrorAction SilentlyContinue }
    Log "创建虚拟环境 runtime\ ..."
    & $base -m venv $runtime
    if ($LASTEXITCODE -ne 0) { Log "venv 创建失败，回退便携版" }
  }
}

if (-not (Test-Path $py)) {
  $zip = Join-Path $logDir "python-embed.zip"
  $urls = @(
    "https://mirrors.huaweicloud.com/python/3.11.9/python-3.11.9-embed-amd64.zip",
    "https://www.python.org/ftp/python/3.11.9/python-3.11.9-embed-amd64.zip"
  )
  $ok = $false
  foreach ($u in $urls) {
    try {
      Log "下载便携 Python：$u"
      Invoke-WebRequest -Uri $u -OutFile $zip -UseBasicParsing -TimeoutSec 300
      if ((Get-Item $zip).Length -gt 5MB) { $ok = $true; break }
    } catch { Log "下载失败：$($_.Exception.Message)" }
  }
  if (-not $ok) { Fail "无法获取 Python 运行时，请安装 Python 3.11 后重试" }
  New-Item -ItemType Directory -Force -Path $runtime | Out-Null
  Expand-Archive -LiteralPath $zip -DestinationPath $runtime -Force
  Remove-Item $zip -Force -ErrorAction SilentlyContinue
  # 便携版默认不加载 site-packages：打开 _pth 里的 import site 并加入 Lib\site-packages
  $pth = Get-ChildItem $runtime -Filter "python*._pth" | Select-Object -First 1
  if ($pth) {
    $lines = Get-Content $pth.FullName
    $lines = $lines | ForEach-Object { if ($_ -eq "#import site") { "import site" } else { $_ } }
    if ($lines -notcontains "Lib\site-packages") { $lines += "Lib\site-packages" }
    Set-Content -Path $pth.FullName -Value $lines -Encoding ASCII
  }
  $py = Join-Path $runtime "python.exe"
  Log "便携 Python 就位：$py"
}

# ---------------------------------------------------------------- 3) pip
Log "检查 pip ..."
& $py -m pip --version 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  $getpip = Join-Path $logDir "get-pip.py"
  $ok = $false
  foreach ($u in @("https://bootstrap.pypa.io/get-pip.py", "https://bootstrap.pypa.io/pip/get-pip.py")) {
    try {
      Invoke-WebRequest -Uri $u -OutFile $getpip -UseBasicParsing -TimeoutSec 180
      $ok = $true; break
    } catch { Log "get-pip 下载失败：$($_.Exception.Message)" }
  }
  if (-not $ok) { Fail "无法安装 pip，请检查网络" }
  & $py $getpip --no-warn-script-location
  Remove-Item $getpip -Force -ErrorAction SilentlyContinue
}

# ---------------------------------------------------------------- 4) 依赖
$index = "https://pypi.tuna.tsinghua.edu.cn/simple"
$env:PIP_INDEX_URL = $index
$env:PIP_DISABLE_PIP_VERSION_CHECK = "1"
& $py -m pip install -U "pip" "setuptools==69.5.1" "wheel" -i $index --no-warn-script-location

# 有 NVIDIA 显卡就装 CUDA 版 torch，否则装 PyPI 的 CPU 版
$nvidia = $false
try {
  $gpuNames = (Get-CimInstance Win32_VideoController -ErrorAction Stop | Select-Object -ExpandProperty Name) -join " "
  if ($gpuNames -match "NVIDIA") { $nvidia = $true }
} catch {
  if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) { $nvidia = $true }
}
if ($nvidia) {
  Log "检测到 NVIDIA 显卡，安装 CUDA 12.8 版 torch（约 3GB，请耐心等待）"
  & $py -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128 --no-warn-script-location
  if ($LASTEXITCODE -ne 0) {
    Log "CUDA 版安装失败，改用 CPU 版 torch"
    & $py -m pip install torch torchaudio -i $index --no-warn-script-location
  }
} else {
  Log "安装 CPU 版 torch"
  & $py -m pip install torch torchaudio -i $index --no-warn-script-location
}

$deps = @(
  "numpy==1.26.4", "scipy==1.10.0", "librosa==0.9.1", "SoundFile==0.12.1", "resampy",
  "pyworld", "praat-parselmouth", "torchcrepe", "matplotlib",
  "fastapi", "uvicorn", "edge-tts", "faster-whisper",
  "einops", "transformers", "faiss-cpu", "pyyaml", "tqdm", "rich", "loguru",
  "demucs"
)
Log "安装音频 / 服务依赖（共 $($deps.Count) 个包）..."
& $py -m pip install @deps -i $index --no-warn-script-location
if ($LASTEXITCODE -ne 0) { Log "部分依赖安装失败，详见上方日志；可稍后在本目录手动重试" }

# fairseq 需要 C++ 编译环境：失败不影响除「AI 换声（ContentVec）」外的功能
Log "安装 fairseq（AI 换声的内容编码器，需要 MSVC 生成工具）..."
& $py -m pip install "fairseq==0.12.2" -i $index --no-warn-script-location
if ($LASTEXITCODE -ne 0) { Log "fairseq 安装失败：AI 换声需要它，可安装 Visual Studio 生成工具后重试" }

& $py -c "import sys;print('runtime python', sys.version)"
if ($LASTEXITCODE -ne 0) { Fail "运行时自检失败" }

New-Item -ItemType File -Force -Path $marker | Out-Null
Log "===== 运行环境准备完成 ====="
exit 0
