fn main() {
    // 声明应用自定义命令，让 tauri-build 自动生成 allow-<command> / deny-<command> 权限；
    // 生产构建（custom-protocol）下本地页面来自 http://127.0.0.1:7865，属于远程来源，
    // 必须在 capabilities/default.json 里显式授予这些权限才能调用 Rust 命令。
    let attrs = tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "backend_url",
            "backend_status",
            "restart_backend",
            "take_project_arg",
            "ps_diag",
            "pick_files",
            "pick_save_path",
            "reveal_path",
            "open_path",
            "read_local_file",
            "write_local_file",
            "probe_paths",
        ]),
    );
    tauri_build::try_build(attrs).expect("failed to run tauri-build");
}
