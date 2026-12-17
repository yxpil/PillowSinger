"""Make an installed `fairseq` 0.12.2 importable on Python 3.11+, and make its
checkpoint loader work with torch >= 2.6.

Two independent problems are patched, both idempotently:

1. Python 3.11 raises ``ValueError: mutable default <class ...> for field ...``
   for dataclasses whose default is a non-hashable instance (fairseq uses
   ``cfg: FooConfig = FooConfig()`` everywhere). We give such classes an
   ``__hash__`` before ``dataclasses._get_field`` inspects them.

2. torch >= 2.6 flips ``torch.load(weights_only=...)`` to ``True`` by default,
   which rejects fairseq checkpoints. We force ``weights_only=False`` in
   ``fairseq.checkpoint_utils.load_checkpoint_to_cpu``.

Usage:
    python patches/fairseq_py311.py                # patch the active interpreter
    python patches/fairseq_py311.py --site E:/env/Lib/site-packages

Only files inside the installed ``fairseq`` package are touched; a ``.bak``
copy is made next to each edited file the first time.
"""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path

INIT_MARK = "# --- Python 3.11 compatibility shim (MOREVits) ---"
INIT_PATCH = '''
# --- Python 3.11 compatibility shim (MOREVits) ---
# dataclasses in 3.11 reject non-hashable instance defaults, fairseq relies on
# them heavily (`field: Cfg = Cfg()`). Hash-enable those classes on the fly.
import dataclasses as _mv_dc

_mv_orig_get_field = _mv_dc._get_field


def _mv_get_field(cls, a_name, a_type, default_kw_only):
    try:
        return _mv_orig_get_field(cls, a_name, a_type, default_kw_only)
    except ValueError as _err:
        if "mutable default" not in str(_err):
            raise
        _default = getattr(cls, a_name, _mv_dc.MISSING)
        if isinstance(_default, _mv_dc.Field):
            _default = _default.default
        _t = type(_default)
        if _t.__hash__ is None:
            _t.__hash__ = object.__hash__
            return _mv_orig_get_field(cls, a_name, a_type, default_kw_only)
        raise


_mv_dc._get_field = _mv_get_field
# --- end shim ---
'''

CKPT_NEEDLE = "torch.load(f, map_location=torch.device(\"cpu\"))"
CKPT_PATCHED = "torch.load(f, map_location=torch.device(\"cpu\"), weights_only=False)"


def patch_init(site: Path) -> str:
    path = site / "fairseq" / "__init__.py"
    if not path.exists():
        return f"skip (no {path})"
    text = path.read_text(encoding="utf-8", errors="ignore")
    if INIT_MARK in text:
        return "already patched"
    backup(path)
    path.write_text(INIT_PATCH + text, encoding="utf-8")
    return "patched"


def patch_checkpoint_utils(site: Path) -> str:
    path = site / "fairseq" / "checkpoint_utils.py"
    if not path.exists():
        return f"skip (no {path})"
    text = path.read_text(encoding="utf-8", errors="ignore")
    if "weights_only=False" in text:
        return "already patched"
    if CKPT_NEEDLE not in text:
        return "skip (call site not found, patch by hand if loading fails)"
    backup(path)
    path.write_text(text.replace(CKPT_NEEDLE, CKPT_PATCHED), encoding="utf-8")
    return "patched"


def backup(path: Path) -> None:
    bak = path.with_suffix(path.suffix + ".bak")
    if not bak.exists():
        shutil.copy2(path, bak)


def default_site() -> Path:
    import site as _site

    for p in _site.getsitepackages() + [_site.getusersitepackages()]:
        if Path(p, "fairseq").is_dir():
            return Path(p)
    return Path(next(iter(sys.path)))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", help="directory that contains the fairseq package")
    args = ap.parse_args()
    site = Path(args.site) if args.site else default_site()
    print(f"site-packages: {site}")
    print("fairseq/__init__.py          :", patch_init(site))
    print("fairseq/checkpoint_utils.py  :", patch_checkpoint_utils(site))


if __name__ == "__main__":
    main()
