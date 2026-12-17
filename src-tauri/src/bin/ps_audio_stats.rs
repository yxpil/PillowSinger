//! ps-audio-stats —— PillowSinger 的 Rust 优化组件（零第三方依赖）
//!
//! 用纯标准库解析 16-bit PCM WAV，输出与后端 `/api/audio/analyze` 同名的电平/波形指标：
//! `{ "duration", "sr", "channels", "frames", "peak_db", "rms_db", "peaks": [...] }`
//!
//! 用法：
//!   ps-audio-stats <input.wav> [--buckets N]
//!
//! 后端在需要大批量计算波形峰值时可选调用本程序（`work/ps_audio_stats.exe`），
//! 也比 Python 逐帧循环快一个数量级。

use std::env;
use std::fs;
use std::process::ExitCode;

fn read_u32(b: &[u8], o: usize) -> u32 {
    u32::from_le_bytes([b[o], b[o + 1], b[o + 2], b[o + 3]])
}
fn read_u16(b: &[u8], o: usize) -> u16 {
    u16::from_le_bytes([b[o], b[o + 1]])
}

struct Wav {
    sr: u32,
    channels: u16,
    bits: u16,
    data: Vec<u8>,
}

/// 解析 RIFF/WAVE：依次扫描 chunk，兼容 LIST / fact / JUNK 等附加块
fn parse_wav(bytes: &[u8]) -> Result<Wav, String> {
    if bytes.len() < 44 || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
        return Err("不是有效的 RIFF/WAVE 文件".into());
    }
    let mut pos = 12usize;
    let mut sr = 0u32;
    let mut channels = 0u16;
    let mut bits = 0u16;
    let mut data: Vec<u8> = Vec::new();
    while pos + 8 <= bytes.len() {
        let id = &bytes[pos..pos + 4];
        let size = read_u32(bytes, pos + 4) as usize;
        let body = pos + 8;
        let end = body.saturating_add(size).min(bytes.len());
        if id == b"fmt " && size >= 16 && body + 16 <= bytes.len() {
            let format = read_u16(bytes, body);
            if format != 1 && format != 0xFFFE {
                return Err(format!("仅支持 PCM WAV（format={format}）"));
            }
            channels = read_u16(bytes, body + 2);
            sr = read_u32(bytes, body + 4);
            bits = read_u16(bytes, body + 14);
        } else if id == b"data" {
            data.extend_from_slice(&bytes[body..end]);
        }
        pos = body.saturating_add(size).saturating_add(size & 1);
    }
    if channels == 0 || sr == 0 || data.is_empty() {
        return Err("WAV 缺少 fmt/data 块或数据为空".into());
    }
    Ok(Wav { sr, channels, bits, data })
}

fn db(amp: f64) -> f64 {
    if amp <= 1e-9 {
        -120.0
    } else {
        (20.0 * amp.log10() * 100.0).round() / 100.0
    }
}

fn main() -> ExitCode {
    let args: Vec<String> = env::args().collect();
    if args.len() < 2 {
        eprintln!("用法：ps-audio-stats <input.wav> [--buckets N]");
        return ExitCode::from(2);
    }
    let path = &args[1];
    let mut buckets = 420usize;
    let mut i = 2;
    while i + 1 < args.len() {
        if args[i] == "--buckets" {
            buckets = args[i + 1].parse::<usize>().unwrap_or(420).clamp(16, 4096);
            i += 2;
        } else {
            i += 1;
        }
    }
    let bytes = match fs::read(path) {
        Ok(b) => b,
        Err(e) => {
            eprintln!("读取失败：{e}");
            return ExitCode::from(1);
        }
    };
    let wav = match parse_wav(&bytes) {
        Ok(w) => w,
        Err(e) => {
            eprintln!("解析失败：{e}");
            return ExitCode::from(1);
        }
    };
    let bytes_per_sample = (wav.bits as usize / 8).max(1);
    let frame_bytes = bytes_per_sample * wav.channels as usize;
    let frames = wav.data.len() / frame_bytes;
    if frames == 0 {
        eprintln!("没有采样帧");
        return ExitCode::from(1);
    }
    let mut peak = 0f64;
    let mut sum_sq = 0f64;
    let mut peaks = vec![0f32; buckets];
    for f in 0..frames {
        let mut frame_max = 0f64;
        for c in 0..wav.channels as usize {
            let o = f * frame_bytes + c * bytes_per_sample;
            let v = match wav.bits {
                16 => i16::from_le_bytes([wav.data[o], wav.data[o + 1]]) as f64 / 32768.0,
                24 => {
                    let raw = (wav.data[o] as i32) | ((wav.data[o + 1] as i32) << 8) | ((wav.data[o + 2] as i8 as i32) << 16);
                    raw as f64 / 8388608.0
                }
                8 => (wav.data[o] as f64 - 128.0) / 128.0,
                _ => 0.0,
            };
            sum_sq += v * v;
            if v.abs() > frame_max {
                frame_max = v.abs();
            }
        }
        if frame_max > peak {
            peak = frame_max;
        }
        let b = (f * buckets / frames).min(buckets - 1);
        if (frame_max as f32) > peaks[b] {
            peaks[b] = frame_max as f32;
        }
    }
    let rms = (sum_sq / (frames * wav.channels as usize) as f64).sqrt();
    let dur = frames as f64 / wav.sr as f64;
    let pk_json = peaks.iter().map(|p| format!("{:.4}", p)).collect::<Vec<_>>().join(",");
    // 手写 JSON 输出，保持零依赖
    println!(
        "{{\"duration\":{:.3},\"sr\":{},\"channels\":{},\"bits\":{},\"frames\":{},\"peak_db\":{:.2},\"rms_db\":{:.2},\"peaks\":[{}]}}",
        dur, wav.sr, wav.channels, wav.bits, frames, db(peak), db(rms), pk_json
    );
    ExitCode::SUCCESS
}
