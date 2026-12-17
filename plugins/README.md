# PillowSinger 插件目录（v0.8）

把插件放进 `plugins/<id>/`，至少包含两个文件：

```
plugins/my_fx/
  manifest.json   # 元数据 + 类型 + 权限声明 + 参数定义
  main.py         # 入口函数（按 kind 决定）
```

也可以参考自带示例：

| 目录 | kind | 入口 | 权限 |
| --- | --- | --- | --- |
| `example_gain` | `effect` 效果器 | `process(audio, sr, params, ctx)` | `dsp.read`, `dsp.write`, `params`, `log` |
| `example_sub` | `generator` 生成器 | `generate(params, sr, ctx)` | `dsp.write`, `params`, `log` |
| `example_meter` | `analyzer` 分析器 | `analyze(audio, sr, params, ctx)` | `dsp.read`, `params` |

内置 8 个效果器（混响 / 延迟 / 合唱 / 均衡 / 压缩 / 限幅 / 噪声门 / 饱和）走同一套接口，权限为全部 7 项。

---

## 1. manifest.json

```json
{
  "id": "my_fx",
  "name": "我的效果器",
  "category": "扩展",
  "version": "1.0.0",
  "apiVersion": 1,
  "kind": "effect",
  "description": "一句话说明",
  "permissions": ["dsp.read", "dsp.write", "params", "log"],
  "params": [
    {"id": "amount", "label": "强度", "min": 0, "max": 1, "step": 0.01, "default": 0.5, "unit": ""}
  ]
}
```

| 字段 | 必需 | 说明 |
| --- | --- | --- |
| `id` | 建议 | 插件唯一标识，仅允许 `A-Za-z0-9_.-`；不得以 `_` 或 `builtin.` 开头（保留前缀）；缺省时取目录名并给出警告；与已加载插件重名 → `duplicate_id` 冲突，后扫描到的不会加载 |
| `name` | 建议 | 显示名；与其它插件重名 → `duplicate_name` 冲突（仅警告，仍加载） |
| `category` | 否 | 分组标签，默认 `扩展` |
| `version` | 否 | 插件版本号，默认 `1.0.0` |
| `apiVersion` | 否 | 插件 API 版本，当前仅支持 `1`；缺省按 `1` 并警告；非整数或超出范围 → 加载失败 |
| `kind`（或 `type`） | 否 | `effect`（默认）/ `generator` / `analyzer`；非法值 → 加载失败 |
| `description` | 否 | 说明文字 |
| `permissions` | 否 | 权限数组；缺省按 kind 自动给「必需权限 + `params` + `log`」；出现未知权限条目 → 加载失败；缺少该 kind 的必需权限 → 加载失败 |
| `params` | effect 必需 | 参数定义数组 `{id,label,min,max,step,default,unit}`；`effect` 必须非空；重复 id 会忽略并警告；`min > max` 自动交换；`default` 越界会被夹取 |

---

## 2. 三种插件类型（kind）

| kind | 入口函数签名 | 必需权限 | 返回 |
| --- | --- | --- | --- |
| `effect` | `process(audio, sr, params, ctx)` | `dsp.read` + `dsp.write` | 处理后的 `numpy` 音频（`(n, 2)` float32 或可广播形状） |
| `generator` | `generate(params, sr, ctx)` | `dsp.write` | 生成的音频 `(n, 2)` float32，长度自定 |
| `analyzer` | `analyze(audio, sr, params, ctx)` | `dsp.read` | `dict` 分析结果（如 `peak_db / rms_db / stereo_corr`） |

- `audio` 为 float32 `numpy` 数组，形状 `(n, 2)`；`sr` 为采样率；`params` 为已按 `min/max` 夹取、带默认值的参数字典。
- 入口函数缺失或与 kind 不匹配 → 加载失败，报错信息写明期望签名（例如「`main.py` 未定义入口函数 `analyze(audio, sr, params, ctx)`（kind=analyzer）」）。
- 示例（效果器）：

```python
import numpy as np

def process(audio, sr, params, ctx):
    g = 10.0 ** (float(params.get("gain_db", 0.0)) / 20.0)
    return (audio * g).astype(np.float32)
```

- 示例（生成器）：

```python
import numpy as np

def generate(params, sr, ctx):
    n = int(float(params.get("length", 2.0)) * sr)
    t = np.arange(n, dtype=np.float32) / sr
    sig = 0.35 * np.sin(2 * np.pi * 55.0 * t).astype(np.float32)
    return np.stack([sig, sig], axis=1)
```

---

## 3. 权限系统（7 项）

| 权限 | 含义 |
| --- | --- |
| `dsp.read` | 读取输入音频（effect / analyzer 必需） |
| `dsp.write` | 输出音频（effect / generator 必需） |
| `params` | 读取 / 调整参数 |
| `fs.read` | 经 `ctx["read_file"](相对路径)` 只读项目根目录内文件；越出项目目录会抛 `PermissionError` |
| `fs.temp` | 使用 `work/plugin_tmp/<id>/` 临时目录：`ctx["write_temp"](name, bytes)` / `ctx["tmpdir"]` |
| `net` | 经 `ctx["request"](url, data=None, headers=None, timeout=10)` 发起 http / https GET / POST 请求（非 http(s) 拒绝）；未声明时调用会抛 `PermissionError` |
| `log` | 经 `ctx["log"](...)` 在插件日志中输出（未声明时静默忽略） |

默认权限 = 该 kind 的必需权限 + `params` + `log`。未在 `permissions` 里声明的能力，调用 `ctx["require"]("<perm>")` 会抛 `PermissionError`（如「插件「X」未声明权限 net」）；`ctx["has"]("net")` 可先探测。`read_file` 越出项目目录会抛 `PermissionError`，`write_temp` 会把文件名清洗为纯文件名写入 `work/plugin_tmp/<id>/`。

> 说明：权限是「协作式守卫」—— 插件与后端同进程运行在 Python 解释器里，`ctx` 提供受控入口并在越权时拒绝，但无法从语言层阻止插件代码直接 `import os` 访问文件系统。请只安装可信来源的插件。

---

## 4. 运行时上下文 ctx

`ctx` 是一个普通 `dict`（用 `ctx["key"]` 或 `ctx.get("key")` 访问）：

| 键 | 说明 |
| --- | --- |
| `id` | 插件 id |
| `root` / `workdir` / `plugin_dir` | 项目根目录 / `work` 目录 / 插件自身目录 |
| `sample_rate` | 当前采样率 |
| `permissions` | 已声明的权限列表（排序后） |
| `has(perm)` | 是否声明了某权限 |
| `require(perm)` | 未声明则抛 `PermissionError` |
| `read_file(rel, max_bytes=8MB)` | 读取项目目录内文件字节（需 `fs.read`） |
| `write_temp(name, data)` | 写入插件临时目录 `work/plugin_tmp/<id>/` 并返回路径（需 `fs.temp`） |
| `tmpdir` | 插件临时目录路径；未声明 `fs.temp` 时为 `None` |
| `request(url, data=None, headers=None, timeout=10, max_bytes=2MB)` | HTTP(S) 请求（需 `net`） |
| `log(*args)` | 打印插件日志（需 `log`） |

若处理链调用时传入了外部 `ctx`（如渲染上下文），其中的键会合并覆盖到上面这些默认键之上。

---

## 5. 启动自检、冲突检测与加载状态

- 后端启动时及每次「重新扫描」都会重新加载 `plugins/` 并做自检；结果写入 `work/plugin_boot.log`（含汇总行与每个插件的 `[OK] / [WARN] / [FAIL] / [CONFLICT:<类型>]`）。
- 诊断结构（`diagnostics`）：`{checkedAt, durationMs, apiVersion, summary:{total, loaded, ok, warn, error, conflicts}, items[], conflicts[], permissions[], kinds[], dir}`。
- 每个插件状态 `status`：`ok` 正常 / `warn` 有警告但可用 / `error` 加载失败（`loaded=false`），附 `issues[]`、`warnings[]`、`conflicts[]`。
- 冲突类型：
  - `duplicate_id`：插件 id 重复（后者不加载）；
  - `duplicate_name`：显示名重复（仅警告，均加载）；
  - `reserved_id`：id 使用了 `_` 或 `builtin.` 保留前缀。
- 其它警告：缺少 `manifest.json`（跳过，warn）、缺少 `id` / `apiVersion`、参数 id 重复、`params` 为空（effect）。
- 失败原因示例：非法 `kind`、`apiVersion` 不受支持、权限列表非法或含未知权限、缺少必需权限、缺少 `main.py`、缺少入口函数。

---

## 6. 接口与界面入口

| 接口 | 说明 |
| --- | --- |
| `GET /api/plugins` | 插件列表（含 `kind / kindLabel / apiVersion / permissions / status / warnings / conflicts`）与 `diagnostics` |
| `POST /api/plugins/reload` | 热加载并重新自检，返回 `{ok, plugins, errors, diagnostics}` |
| `POST /api/plugins/selfcheck` | 同上，语义化自检入口 |
| `GET /api/plugins/permissions` | `{ok, apiVersion, permissions, defaultPermissions, kinds}` |
| `POST /api/plugins/test {id}` | 用示例信号试运行指定插件（effect / generator / analyzer 均可），返回 `{ok, id, kind, ms, detail, error}`；不存在返回 404 |

界面入口：

- 菜单 **工具 → 插件管理器（自检 / 权限 / 冲突）…**：查看启动自检汇总、每个插件的类型 / 权限 / 状态 / 问题明细、冲突列表、7 项权限清单与 3 种插件类型；每行可「试运行」，也可「重新扫描并自检」。
- 「插件与效果」面板：顶部显示自检摘要行与「插件管理器…」按钮；「插件」面板中点击「重新扫描插件」即可热加载并重新检测冲突，无需重启。
- 启动屏：启动流程会等待后端自检完成，「插件自检」一步显示 `N 个 · N 正常 · X ms`，有冲突 / 失败时在下方提示。
