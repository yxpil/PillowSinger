// Prevents an additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::fs::OpenOptions;
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::DialogExt;

/// 默认后端端口（与 server/main.py、前端页面一致）
const PORT: u16 = 7865;

/// 由桌面外壳拉起的 Python 后端子进程（退出时回收）
static BACKEND: Mutex<Option<Child>> = Mutex::new(None);

/// 待前端取走的工程文件路径队列（命令行参数、文件关联、单实例转发都会写入这里）
static PENDING_OPEN: Mutex<Vec<String>> = Mutex::new(Vec::new());

/// 判断参数是否是工程文件（.psproj / .psproj.json），解析为绝对路径；
/// 相对路径按 `cwd`（单实例回调提供新实例的工作目录）补全。
fn resolve_project_arg(arg: &str, cwd: &str) -> Option<String> {
    let raw = arg.trim().trim_matches('"');
    if raw.is_empty() || raw.starts_with('-') {
        return None;
    }
    let low = raw.to_lowercase();
    if !(low.ends_with(".psproj") || low.ends_with(".psproj.json")) {
        return None;
    }
    let p = Path::new(raw);
    let full: PathBuf = if p.is_absolute() || cwd.is_empty() {
        p.to_path_buf()
    } else {
        Path::new(cwd).join(p)
    };
    if !full.is_file() {
        return None;
    }
    let abs = std::fs::canonicalize(&full).unwrap_or(full);
    let text = abs.to_string_lossy().to_string();
    Some(text.strip_prefix(r"\\?\").unwrap_or(&text).to_string())
}

fn push_project_args<I: IntoIterator<Item = String>>(args: I, cwd: &str) -> bool {
    let mut any = false;
    for a in args {
        if let Some(p) = resolve_project_arg(&a, cwd) {
            if let Ok(mut g) = PENDING_OPEN.lock() {
                g.push(p);
            }
            any = true;
        }
    }
    any
}

/// 把已运行实例的主窗口带到前台（接收单实例转发的工程文件）
/// 把已运行实例的窗口带到前台：工作台已显示则聚焦工作台，否则聚焦启动画面
fn focus_main(app: &tauri::AppHandle) {
    let main_visible = app.get_webview_window("main").map(|w| w.is_visible().unwrap_or(false)).unwrap_or(false);
    let label = if main_visible { "main" } else { "splash" };
    let target = app.get_webview_window(label).or_else(|| app.get_webview_window("main"));
    if let Some(w) = target {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// 前端取走下一个待打开的工程文件路径（没有则返回 null）
#[tauri::command]
fn take_project_arg() -> Option<String> {
    let mut g = PENDING_OPEN.lock().ok()?;
    // 前端进入 Tauri 模式后才会调用本命令：这行日志同时证明 WebView 里的 JS ↔ Rust IPC 是通的
    eprintln!("[ps] 前端已连通（take_project_arg），待打开工程 {} 个", g.len());
    if g.is_empty() {
        None
    } else {
        Some(g.remove(0))
    }
}

/// 自检用：接收评估脚本从前端 WebView 里回传的诊断 JSON 并打到 stderr
#[tauri::command]
fn ps_diag(json: String) {
    eprintln!("[ps] 前端诊断：{json}");
}

// ------------------------------------------------------------------ 系统原生交互（v2.tauri.org.cn/plugin/dialog）
// 前端不直接依赖 @tauri-apps/plugin-dialog 的 npm 包：统一走下面这几个 Rust 命令，
// 由 tauri-plugin-dialog（rfd）弹出 Windows 原生文件 / 文件夹 / 另存为对话框。

#[derive(Deserialize, Clone)]
struct PickFilter {
    name: String,
    extensions: Vec<String>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct PickOpts {
    title: Option<String>,
    multiple: Option<bool>,
    directory: Option<bool>,
    filters: Option<Vec<PickFilter>>,
    default_path: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct SaveOpts {
    title: Option<String>,
    default_name: Option<String>,
    default_path: Option<String>,
    filters: Option<Vec<PickFilter>>,
}

/// 去掉 Windows 扩展长度路径前缀 `\\?\`
fn clean_path(p: PathBuf) -> String {
    let s = p.to_string_lossy().to_string();
    s.strip_prefix(r"\\?\").unwrap_or(&s).to_string()
}

fn fp_to_string(fp: tauri_plugin_dialog::FilePath) -> Option<String> {
    fp.into_path().ok().map(clean_path)
}

fn apply_filters(mut dlg: tauri_plugin_dialog::FileDialogBuilder<tauri::Wry>, filters: &[PickFilter]) -> tauri_plugin_dialog::FileDialogBuilder<tauri::Wry> {
    for f in filters {
        let exts: Vec<&str> = f.extensions.iter().map(|s| s.as_str()).filter(|s| !s.is_empty()).collect();
        if !exts.is_empty() {
            dlg = dlg.add_filter(f.name.clone(), &exts);
        }
    }
    dlg
}

/// 弹出系统原生“打开”对话框：返回用户选中的本机绝对路径（取消则为空数组）。
/// 支持多选 / 选文件夹 / 扩展名过滤器 / 初始目录。
#[tauri::command]
fn pick_files(app: AppHandle, opts: PickOpts) -> Vec<String> {
    // Tauri 同步命令自带阻塞线程池；不要再 std::thread::spawn 一层裸线程。
    // rfd 的 blocking_* 对话框内部会 run_on_main_thread 创建原生对话框，
    // 裸线程里调用会因线程本地状态/消息泵不匹配而永久挂起（点「添加音频轨」卡死）。
    let title = opts.title.clone().unwrap_or_else(|| "选择文件".to_string());
    let directory = opts.directory.unwrap_or(false);
    let multiple = opts.multiple.unwrap_or(!directory);
    let mut dlg = app.dialog().file().set_title(title);
    dlg = apply_filters(dlg, opts.filters.as_deref().unwrap_or(&[]));
    if let Some(dp) = opts.default_path.as_ref().filter(|s| !s.trim().is_empty()) {
        let p = PathBuf::from(dp.trim().trim_matches('"'));
        if p.is_dir() {
            dlg = dlg.set_directory(&p);
        } else if let Some(parent) = p.parent().filter(|x| x.is_dir()) {
            dlg = dlg.set_directory(parent);
        }
    }
    if directory {
        if multiple {
            dlg.blocking_pick_folders().map(|v| v.into_iter().filter_map(fp_to_string).collect()).unwrap_or_default()
        } else {
            dlg.blocking_pick_folder().and_then(fp_to_string).into_iter().collect()
        }
    } else if multiple {
        dlg.blocking_pick_files().map(|v| v.into_iter().filter_map(fp_to_string).collect()).unwrap_or_default()
    } else {
        dlg.blocking_pick_file().and_then(fp_to_string).into_iter().collect()
    }
}

/// 弹出系统原生“另存为”对话框：返回目标完整路径（取消则为空字符串）。
#[tauri::command]
fn pick_save_path(app: AppHandle, opts: SaveOpts) -> String {
    // 同上：直接用 Tauri 提供的阻塞线程池，避免裸线程导致原生保存框挂起。
    let title = opts.title.clone().unwrap_or_else(|| "另存为".to_string());
    let mut dlg = app.dialog().file().set_title(title);
    dlg = apply_filters(dlg, opts.filters.as_deref().unwrap_or(&[]));
    let mut preset_dir: Option<PathBuf> = None;
    if let Some(dp) = opts.default_path.as_ref().filter(|s| !s.trim().is_empty()) {
        let p = PathBuf::from(dp.trim().trim_matches('"'));
        if p.is_dir() {
            preset_dir = Some(p);
        } else if let Some(parent) = p.parent().filter(|x| x.is_dir()) {
            preset_dir = Some(parent.to_path_buf());
            if let Some(fname) = p.file_name().and_then(|s| s.to_str()) {
                dlg = dlg.set_file_name(fname.to_string());
            }
        }
    }
    if let Some(dir) = preset_dir.as_ref() {
        dlg = dlg.set_directory(dir);
    }
    // 目录初始路径下用 default_name 预填文件名（覆盖 default_path 推断出的名字）
    if let Some(dn) = opts.default_name.as_ref().filter(|s| !s.trim().is_empty()) {
        dlg = dlg.set_file_name(dn.clone());
    }
    dlg.blocking_save_file().and_then(fp_to_string).unwrap_or_default()
}

/// 在资源管理器里定位文件（选中）或打开文件夹
#[tauri::command]
fn reveal_path(path: String) -> Result<(), String> {
    let raw = path.trim().trim_matches('"');
    if raw.is_empty() {
        return Err("缺少路径".to_string());
    }
    let p = PathBuf::from(raw);
    if !p.exists() {
        return Err(format!("路径不存在：{raw}"));
    }
    #[cfg(windows)]
    {
        let mut cmd = Command::new("explorer");
        if p.is_dir() {
            cmd.arg(&p);
        } else {
            cmd.arg("/select,").arg(&p);
        }
        cmd.spawn().map_err(|e| format!("无法打开资源管理器：{e}"))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        Err("仅 Windows 支持在资源管理器中定位".to_string())
    }
}

/// 用系统默认程序打开文件或文件夹
#[tauri::command]
fn open_path(path: String) -> Result<(), String> {
    let raw = path.trim().trim_matches('"');
    if raw.is_empty() {
        return Err("缺少路径".to_string());
    }
    let p = PathBuf::from(raw);
    if !p.exists() {
        return Err(format!("路径不存在：{raw}"));
    }
    #[cfg(windows)]
    {
        if p.is_dir() {
            Command::new("explorer").arg(&p).spawn().map_err(|e| format!("无法打开文件夹：{e}"))?;
        } else {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            Command::new("cmd").args(["/C", "start", "", &raw]).creation_flags(CREATE_NO_WINDOW).spawn().map_err(|e| format!("无法打开文件：{e}"))?;
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        Err("仅 Windows 支持用默认程序打开".to_string())
    }
}

#[derive(Serialize)]
struct LocalFile {
    path: String,
    name: String,
    size: u64,
    bytes: Vec<u8>,
}

/// 读取本机文件字节（供前端解析 MIDI、裁切专辑封面等无法走后端的场景）
#[tauri::command]
fn read_local_file(path: String, max_bytes: Option<u64>) -> Result<LocalFile, String> {
    let p = PathBuf::from(path.trim().trim_matches('"'));
    let meta = std::fs::metadata(&p).map_err(|e| format!("读取失败：{e}"))?;
    if !meta.is_file() {
        return Err("不是文件".to_string());
    }
    let max = max_bytes.unwrap_or(32 * 1024 * 1024);
    if meta.len() > max {
        return Err(format!("文件过大（{} MB，上限 {} MB）", meta.len() / 1_048_576, max / 1_048_576));
    }
    let bytes = std::fs::read(&p).map_err(|e| format!("读取失败：{e}"))?;
    let name = p.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "file".to_string());
    Ok(LocalFile { path: clean_path(p), name, size: meta.len(), bytes })
}

/// 把前端生成的字节写到本机路径（如导出的 MIDI，经原生“另存为”对话框选择位置）
#[tauri::command]
fn write_local_file(path: String, bytes: Vec<u8>) -> Result<String, String> {
    let raw = path.trim().trim_matches('"');
    if raw.is_empty() {
        return Err("缺少保存路径".to_string());
    }
    let p = PathBuf::from(raw);
    if let Some(parent) = p.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    std::fs::write(&p, &bytes).map_err(|e| format!("写入失败：{e}"))?;
    Ok(clean_path(p))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PathInfo {
    path: String,
    name: String,
    ext: String,
    is_dir: bool,
    is_file: bool,
    size: u64,
    /// 目录下是否存在 config.json（用于判断拖入的文件夹是不是模型目录）
    has_config: bool,
}

/// 批量探测拖入路径的类型（文件 / 文件夹 / 扩展名 / 大小）
#[tauri::command]
fn probe_paths(paths: Vec<String>) -> Vec<PathInfo> {
    paths
        .into_iter()
        .take(200)
        .map(|raw| {
            let p = PathBuf::from(raw.trim().trim_matches('"'));
            let meta = std::fs::metadata(&p).ok();
            let is_dir = meta.as_ref().map(|m| m.is_dir()).unwrap_or(false);
            let is_file = meta.as_ref().map(|m| m.is_file()).unwrap_or(false);
            let name = p.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
            let ext = p.extension().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
            PathInfo {
                path: clean_path(p.clone()),
                name,
                ext,
                is_dir,
                is_file,
                size: meta.map(|m| m.len()).unwrap_or(0),
                has_config: is_dir && p.join("config.json").is_file(),
            }
        })
        .collect()
}

#[derive(Serialize, Clone)]
struct BackendStatus {
    ok: bool,
    port: u16,
    root: String,
    /// 后端是否由本桌面进程托管（false = 复用已在运行的实例或启动失败）
    managed: bool,
    python: String,
    log: String,
}

/// 定位 PillowSinger 项目根目录（含 server/main.py）：
/// 1) 环境变量 PILLOWSINGER_ROOT；2) 可执行文件向上逐级查找；3) 默认 E:\PillowSinger；4) 当前目录
fn project_root() -> PathBuf {
    if let Ok(r) = std::env::var("PILLOWSINGER_ROOT") {
        let p = PathBuf::from(r);
        if p.join("server").join("main.py").exists() {
            return p;
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        let mut dir = exe.parent().map(|p| p.to_path_buf());
        while let Some(d) = dir {
            if d.join("server").join("main.py").exists() {
                return d;
            }
            dir = d.parent().map(|p| p.to_path_buf());
        }
        // 安装版：资源由 Tauri 释放到 <exe 目录>\resources\ 或 \_up_\（取决于打包方式）
        if let Some(exe_dir) = exe.parent() {
            for sub in [r"resources", r"_up_"] {
                let d = exe_dir.join(sub);
                if d.join("server").join("main.py").exists() {
                    return d;
                }
            }
        }
    }
    let fallback = PathBuf::from(r"E:\PillowSinger");
    if fallback.join("server").join("main.py").exists() {
        return fallback;
    }
    std::env::current_dir().unwrap_or_else(|_| fallback)
}

/// 运行环境是否已就绪（首次启动引导生成的 runtime\）
fn runtime_ready(root: &PathBuf) -> bool {
    root.join(r"runtime\Scripts\python.exe").exists() || root.join(r"runtime\python.exe").exists()
}

/// 首次启动引导：调用 tools\bootstrap_runtime.ps1 安装便携 Python 与依赖（同步，可能耗时较长）
fn run_bootstrap(root: &PathBuf) -> bool {
    let script = root.join(r"tools\bootstrap_runtime.ps1");
    if !script.is_file() {
        eprintln!("[ps] 缺少引导脚本：{}", script.display());
        return false;
    }
    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"])
        .arg(&script)
        .arg("-Root")
        .arg(root)
        .current_dir(root)
        .env("PYTHONUTF8", "1")
        .env("PYTHONIOENCODING", "utf-8")
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    match cmd.status() {
        Ok(s) => {
            eprintln!("[ps] 引导脚本退出码：{:?}", s.code());
            runtime_ready(root)
        }
        Err(e) => {
            eprintln!("[ps] 无法启动引导脚本：{e}");
            false
        }
    }
}

/// 找 Python 解释器：环境变量 PILLOWSINGER_PYTHON → 安装目录 runtime\ → 项目/常见 venv → PATH 中的 python
fn find_python(root: &PathBuf) -> String {
    if let Ok(p) = std::env::var("PILLOWSINGER_PYTHON") {
        if PathBuf::from(&p).exists() {
            return p;
        }
    }
    for c in [
        root.join(r"runtime\Scripts\python.exe"),
        root.join(r"runtime\python.exe"),
        root.join(r"workenv311\Scripts\python.exe"),
        PathBuf::from(r"E:\workenv311\Scripts\python.exe"),
        root.join(r".venv\Scripts\python.exe"),
        root.join(r"venv\Scripts\python.exe"),
    ] {
        if c.exists() {
            return c.to_string_lossy().to_string();
        }
    }
    "python".to_string()
}

fn port_open(port: u16) -> bool {
    let addr = format!("127.0.0.1:{port}");
    match addr.parse() {
        Ok(sa) => TcpStream::connect_timeout(&sa, Duration::from_millis(250)).is_ok(),
        Err(_) => false,
    }
}

/// 若 7865 端口无人监听则拉起后端（server/main.py），返回是否由本进程托管
fn ensure_backend(root: &PathBuf) -> bool {
    if port_open(PORT) {
        return BACKEND.lock().map(|g| g.is_some()).unwrap_or(false);
    }
    let py = find_python(root);
    let log_dir = root.join("work");
    let _ = std::fs::create_dir_all(&log_dir);
    let log_path = log_dir.join("desktop_backend.log");
    let out = OpenOptions::new().create(true).append(true).open(&log_path).ok();
    let err = OpenOptions::new().create(true).append(true).open(&log_path).ok();

    let mut cmd = Command::new(&py);
    cmd.args(["-u", "server/main.py", "--port", &PORT.to_string()])
        .current_dir(root)
        .env("PYTHONUTF8", "1")
        .env("PYTHONIOENCODING", "utf-8");
    match out {
        Some(f) => {
            cmd.stdout(Stdio::from(f));
        }
        None => {
            cmd.stdout(Stdio::null());
        }
    }
    match err {
        Some(f) => {
            cmd.stderr(Stdio::from(f));
        }
        None => {
            cmd.stderr(Stdio::null());
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    match cmd.spawn() {
        Ok(child) => {
            #[cfg(windows)]
            {
                if !backend_job::attach(&child) {
                    eprintln!("[ps] 无法把后端进程加入 Job 对象（退出清理将只依赖正常关闭路径）");
                }
            }
            if let Ok(mut g) = BACKEND.lock() {
                *g = Some(child);
            }
            true
        }
        Err(e) => {
            eprintln!("[ps] 启动后端失败（{py}）：{e}");
            false
        }
    }
}

fn stop_backend() {
    if let Ok(mut g) = BACKEND.lock() {
        if let Some(mut child) = g.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

/// Windows Job 对象：给 Python 后端设置 KILL_ON_JOB_CLOSE。
/// 外壳无论正常退出还是被任务管理器 / taskkill 强制结束，Job 句柄随进程关闭，后端及其子进程都会被系统回收，
/// 不会留下孤儿 Python 占着 7865 端口和显存。
#[cfg(windows)]
mod backend_job {
    use std::os::windows::io::AsRawHandle;
    use std::process::Child;
    use std::sync::OnceLock;

    type Handle = *mut core::ffi::c_void;
    type Bool = i32;

    #[repr(C)]
    struct BasicLimitInformation {
        per_process_user_time_limit: i64,
        per_job_user_time_limit: i64,
        limit_flags: u32,
        minimum_working_set_size: usize,
        maximum_working_set_size: usize,
        active_process_limit: u32,
        affinity: usize,
        priority_class: u32,
        scheduling_class: u32,
    }

    #[repr(C)]
    struct IoCounters {
        read_operation_count: u64,
        write_operation_count: u64,
        other_operation_count: u64,
        read_transfer_count: u64,
        write_transfer_count: u64,
        other_transfer_count: u64,
    }

    #[repr(C)]
    struct ExtendedLimitInformation {
        basic: BasicLimitInformation,
        io: IoCounters,
        process_memory_limit: usize,
        job_memory_limit: usize,
        peak_process_memory_used: usize,
        peak_job_memory_used: usize,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateJobObjectW(attrs: *mut core::ffi::c_void, name: *const u16) -> Handle;
        fn SetInformationJobObject(job: Handle, info_class: u32, info: *mut core::ffi::c_void, len: u32) -> Bool;
        fn AssignProcessToJobObject(job: Handle, process: Handle) -> Bool;
        fn CloseHandle(h: Handle) -> Bool;
    }

    /// JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    const KILL_ON_JOB_CLOSE: u32 = 0x0000_2000;
    /// JobObjectExtendedLimitInformation
    const EXTENDED_LIMIT_INFO_CLASS: u32 = 9;

    static JOB: OnceLock<usize> = OnceLock::new();

    fn job_handle() -> Option<Handle> {
        let h = *JOB.get_or_init(|| unsafe {
            let job = CreateJobObjectW(std::ptr::null_mut(), std::ptr::null());
            if job.is_null() {
                return 0;
            }
            let mut info: ExtendedLimitInformation = std::mem::zeroed();
            info.basic.limit_flags = KILL_ON_JOB_CLOSE;
            let ok = SetInformationJobObject(
                job,
                EXTENDED_LIMIT_INFO_CLASS,
                &mut info as *mut _ as *mut core::ffi::c_void,
                std::mem::size_of::<ExtendedLimitInformation>() as u32,
            );
            if ok == 0 {
                CloseHandle(job);
                return 0;
            }
            job as usize
        });
        if h == 0 { None } else { Some(h as Handle) }
    }

    pub fn attach(child: &Child) -> bool {
        let Some(job) = job_handle() else { return false; };
        unsafe { AssignProcessToJobObject(job, child.as_raw_handle() as Handle) != 0 }
    }
}

/// 前端可查询的本地后端地址
#[tauri::command]
fn backend_url() -> String {
    format!("http://127.0.0.1:{PORT}/")
}

/// 前端可查询的后端运行状态（端口监听、根目录、是否托管、日志路径）
#[tauri::command]
fn backend_status() -> BackendStatus {
    let root = project_root();
    BackendStatus {
        ok: port_open(PORT),
        port: PORT,
        root: root.to_string_lossy().to_string(),
        managed: BACKEND.lock().map(|g| g.is_some()).unwrap_or(false),
        python: find_python(&root),
        log: root.join(r"work\desktop_backend.log").to_string_lossy().to_string(),
    }
}

/// 手动重启由外壳托管的 Python 后端（供调试或后端异常退出后恢复）
#[tauri::command]
fn restart_backend() -> BackendStatus {
    stop_backend();
    std::thread::sleep(Duration::from_millis(300));
    let root = project_root();
    ensure_backend(&root);
    backend_status()
}

/// 极简本机 HTTP GET（仅用于启动阶段轮询 /api/health，避免额外依赖）
fn http_get(port: u16, path: &str) -> Option<String> {
    use std::io::{Read, Write};
    let addr: std::net::SocketAddr = format!("127.0.0.1:{port}").parse().ok()?;
    let mut s = TcpStream::connect_timeout(&addr, Duration::from_millis(400)).ok()?;
    let _ = s.set_read_timeout(Some(Duration::from_secs(2)));
    let _ = s.set_write_timeout(Some(Duration::from_secs(2)));
    let req = format!("GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n");
    s.write_all(req.as_bytes()).ok()?;
    let mut buf = Vec::new();
    let _ = s.read_to_end(&mut buf);
    Some(String::from_utf8_lossy(&buf).to_string())
}

fn main() {
    // WebView2（Chromium）的渲染/工具进程沙箱在一些受限环境（嵌套沙箱、部分管理员/远程会话）里初始化失败，
    // 表现为主窗口能弹出但页面永远空白、所有 IPC 不可用。本应用只加载 http://127.0.0.1:7865 本机页面，
    // 因此默认给 WebView2 追加 --no-sandbox；需要恢复沙箱时可设环境变量 PS_WEBVIEW_SANDBOX=1。
    // 已有 WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS 时保留用户参数（如 --remote-debugging-port=9333）并追加。
    if std::env::var("PS_WEBVIEW_SANDBOX").map(|v| v != "1").unwrap_or(true) {
        let cur = std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").unwrap_or_default();
        if !cur.split_whitespace().any(|a| a == "--no-sandbox") {
            let merged = if cur.trim().is_empty() { "--no-sandbox".to_string() } else { format!("{cur} --no-sandbox") };
            std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", merged);
        }
    }
    let root = project_root();
    let log_path_text = root.join(r"work\desktop_backend.log").to_string_lossy().to_string();
    // 先拉起后端（端口已监听则直接复用）。运行环境未就绪时交给 setup 线程里的首次引导处理，
    // 不再在这里阻塞等端口：立即进入事件循环显示 splash 启动画面，后台线程等端口就绪后再把 main 窗口导航到工作台。
    if runtime_ready(&root) {
        ensure_backend(&root);
    }

    // 首次启动时命令行 / 文件关联传入的 .psproj（如 `pillowsinger-studio.exe 某工程.psproj`）
    let cwd0 = std::env::current_dir().map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
    push_project_args(std::env::args(), &cwd0);

    let mut builder = tauri::Builder::default();
    // 单实例插件必须是第一个注册的插件（v2.tauri.org.cn/plugin/single-instance）：
    // 第二次启动时聚焦已有窗口，并把新实例携带的工程文件路径转发给前端打开
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            push_project_args(args, &cwd);
            focus_main(app);
            let _ = app.emit("ps://open-project", ());
        }));
    }
    // 原生文件 / 文件夹 / 另存为对话框（v2.tauri.org.cn/plugin/dialog）
    builder = builder.plugin(tauri_plugin_dialog::init());

    let handle = builder
        .invoke_handler(tauri::generate_handler![
            backend_url,
            backend_status,
            restart_backend,
            take_project_arg,
            ps_diag,
            pick_files,
            pick_save_path,
            reveal_path,
            open_path,
            read_local_file,
            write_local_file,
            probe_paths
        ])
        .setup(move |app| {
            // 桌面外壳启动流程：splash 窗口已由 tauri.conf.json 立即显示；这里在后台等本地引擎端口就绪，
            // 然后导航隐藏的 main 窗口（about:blank）到工作台并显示，最后关闭 splash。
            {
                let h = app.handle().clone();
                let root_c = root.clone();
                std::thread::spawn(move || {
                    // 0) 首次启动：安装包不含 Python 依赖，先跑引导脚本准备好 runtime\
                    if !runtime_ready(&root_c) {
                        if let Some(sp) = h.get_webview_window("splash") {
                            let _ = sp.eval("window.__bs && window.__bs({step:'runtime',state:'active',detail:'安装中…',status:'正在准备运行环境（首次启动需联网）',msg:'下载 Python 与依赖，约 1-3 GB，请保持网络连接',bar:16});");
                        }
                        let ok = run_bootstrap(&root_c);
                        if let Some(sp) = h.get_webview_window("splash") {
                            let js = if ok {
                                "window.__bs && window.__bs({step:'runtime',state:'done',detail:'已就绪',bar:38});"
                            } else {
                                "window.__bs && window.__bs({step:'runtime',state:'err',detail:'安装失败',status:'运行环境安装失败',msg:'请查看安装目录下 work\\\\bootstrap.log（多为网络中断或缺少 Visual Studio 生成工具）',bar:16,err:true});"
                            };
                            let _ = sp.eval(js);
                        }
                        if !ok {
                            return;
                        }
                        ensure_backend(&root_c);
                    }
                    // 1) 等本地引擎端口就绪（启动画面即时可见，显示原版启动图与进度）
                    let t0 = Instant::now();
                    let mut port_ok = false;
                    while t0.elapsed() < Duration::from_secs(180) {
                        if port_open(PORT) { port_ok = true; break; }
                        std::thread::sleep(Duration::from_millis(200));
                    }
                    if !port_ok {
                        eprintln!("[ps] 等待本地引擎超时：请查看 {log_path_text} 后重新打开应用");
                        if let Some(sp) = h.get_webview_window("splash") {
                            let _ = sp.eval("window.__bs && window.__bs({step:'server',state:'err',detail:'启动失败',status:'本地引擎启动失败',msg:'请查看 work 目录下的 desktop_backend.log 后重新打开应用。',err:true})");
                            let _ = sp.set_always_on_top(false);
                        }
                        return;
                    }
                    if let Some(sp) = h.get_webview_window("splash") {
                        let _ = sp.eval(
                            "window.__bs && window.__bs({step:'server',state:'done',detail:'已就绪'});\
                             window.__bs && window.__bs({step:'plugins',state:'done',detail:'已完成'});\
                             window.__bs && window.__bs({step:'engine',state:'active',detail:'载入中…',status:'正在载入音色模型…',bar:62});",
                        );
                    }
                    // 2) 等引擎完成加载（/api/health 的 engine.loaded），让工作台直接以可用状态出现
                    let t1 = Instant::now();
                    let mut eng_loaded = false;
                    while t1.elapsed() < Duration::from_secs(180) {
                        if let Some(raw) = http_get(PORT, "/api/health") {
                            if raw.contains("\"loaded\":true") || raw.contains("\"loaded\": true") {
                                eng_loaded = true;
                                break;
                            }
                        }
                        std::thread::sleep(Duration::from_millis(300));
                    }
                    if let Some(sp) = h.get_webview_window("splash") {
                        let js = if eng_loaded {
                            "window.__bs && window.__bs({step:'engine',state:'done',detail:'已就绪'});\
                             window.__bs && window.__bs({step:'ready',state:'done',detail:'进入工作区',status:'准备就绪',bar:100});"
                        } else {
                            "window.__bs && window.__bs({step:'engine',state:'warn',detail:'载入较慢',status:'先行进入工作区…',bar:92});"
                        };
                        let _ = sp.eval(js);
                    }
                    std::thread::sleep(Duration::from_millis(260));
                    // 3) 打开隐藏的工作台窗口（?desktop=1 让前端跳过内置启动屏，不再出现黑底启动卡片），再关闭 splash
                    if let Some(w) = h.get_webview_window("main") {
                        match tauri::Url::parse(&format!("http://127.0.0.1:{PORT}/?desktop=1")) {
                            Ok(u) => { let _ = w.navigate(u); }
                            Err(e) => eprintln!("[ps] 无法解析本地引擎地址：{e}"),
                        }
                        let _ = w.show();
                        let _ = w.unminimize();
                        let _ = w.set_focus();
                    }
                    std::thread::sleep(Duration::from_millis(180));
                    if let Some(sp) = h.get_webview_window("splash") {
                        let _ = sp.close();
                    }
                });
            }
            // 桌面外壳自检（仅当环境变量 PS_SELFTEST 指定了目录时运行）：在真实的打包壳里调用
            // probe_paths / read_local_file / write_local_file，把结果写入 <目录>/selftest.json。
            if let Ok(dir) = std::env::var("PS_SELFTEST") {
                let d = PathBuf::from(&dir);
                let mut items: Vec<String> = vec![clean_path(d.clone())];
                if let Ok(rd) = std::fs::read_dir(&d) {
                    for e in rd.flatten().take(20) {
                        items.push(clean_path(e.path()));
                    }
                }
                items.push("E:/__no_such_path_for_selftest__".to_string());
                let probe = probe_paths(items.clone());
                let note = d.join("selftest-note.txt");
                let _ = std::fs::write(&note, "桌面外壳自检 hello-pillowsinger");
                let read_res = match read_local_file(clean_path(note.clone()), Some(1024)) {
                    Ok(lf) => serde_json::json!({
                        "name": lf.name, "size": lf.size,
                        "text": String::from_utf8_lossy(&lf.bytes).to_string()
                    }),
                    Err(e) => serde_json::json!({ "err": e }),
                };
                let out_path = d.join("selftest-out").join("回声.txt");
                let write_res = match write_local_file(clean_path(out_path.clone()), "写回:桌面自检".as_bytes().to_vec()) {
                    Ok(p) => serde_json::json!({ "path": p, "readBack": std::fs::read_to_string(&out_path).unwrap_or_default() }),
                    Err(e) => serde_json::json!({ "err": e }),
                };
                let report = serde_json::json!({
                    "probe": probe, "read": read_res, "write": write_res,
                    "version": app.package_info().version.to_string(),
                });
                let rp = d.join("selftest.json");
                let _ = std::fs::write(&rp, serde_json::to_string_pretty(&report).unwrap_or_default());
                eprintln!("[ps] 自检完成：{}", rp.display());
            }
            // 主窗口由 tauri.conf.json 的 windows[0] 自动创建（Tauri 自己把创建请求投递到事件循环）。
            // 不要自己用 run_on_main_thread + WebviewWindowBuilder::build()：tauri-runtime-wry 的
            // 创建流程本身会同步等待主线程事件循环，在主线程回调里再等会死锁（窗口空白、IPC 不可用）。
            if std::env::var("PS_SELFTEST").is_ok() {
                // 自检模式：等主窗口出现并加载完成后，从 Rust 侧 eval 诊断脚本，让前端把 Tauri 能力状态回传给 ps_diag
                let h = app.handle().clone();
                std::thread::spawn(move || {
                    let t0 = Instant::now();
                    let mut win = None;
                    while t0.elapsed() < Duration::from_secs(180) {
                        if let Some(w) = h.get_webview_window("main") {
                            if w.is_visible().unwrap_or(false) {
                                win = Some(w);
                                break;
                            }
                        }
                        std::thread::sleep(Duration::from_millis(300));
                    }
                    let Some(w) = win else {
                        eprintln!("[ps] 自检：未找到主窗口");
                        return;
                    };
                    std::thread::sleep(Duration::from_secs(4));
                    let js = r#"(()=>{try{const P=window.__PillowSinger||{};const T=window.__TAURI__||{};const d={href:location.href,ready:!!window.__PillowSinger,isTauri:!!P.isTauri,hasGlobal:!!window.__TAURI__,globalKeys:Object.keys(T),internals:!!window.__TAURI_INTERNALS__,ua:navigator.userAgent.slice(0,140),pill:(document.querySelector('#enginePill')||{}).textContent||'',bodyCls:document.body.className,hasDropOverlay:!!document.querySelector('#dropOverlay')};const invoke=(window.__TAURI_INTERNALS__&&window.__TAURI_INTERNALS__.invoke)||(T.core&&T.core.invoke);if(invoke){invoke('ps_diag',{json:JSON.stringify(d)}).catch(e=>console.error('ps_diag',e));}else{console.error('no invoke',d);}}catch(e){console.error('diag err',e);}})()"#;
                    let _ = w.eval(js);
                    std::thread::sleep(Duration::from_secs(2));
                    let js2 = r#"(()=>{try{const P=window.__PillowSinger||{};const out={};for(const k of ['nativePick','nativeSaveDialog','nativeSaveLink','nativeReveal','handlePaths','handleDropPaths','handleDroppedFiles','uploadAudioPath','importMidiFromPath','addAudioFromTool','invokeTauri']){out[k]=typeof P[k];}const inv=(window.__TAURI_INTERNALS__&&window.__TAURI_INTERNALS__.invoke)||null;if(inv){inv('ps_diag',{json:JSON.stringify({funcs:out})}).catch(()=>{});} }catch(e){}})()"#;
                    let _ = w.eval(js2);
                });
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("构建 PillowSinger Studio 失败");

    handle.run(|_app_handle, event| {
        if let tauri::RunEvent::Exit = event {
            stop_backend();
        }
    });
}
