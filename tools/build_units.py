"""构建离散单元质心表, 供 UnitNgramEmbedding 在线量化使用。

把 ContentVec(768 维) 特征用 k-means 聚成 K 个"伪音素单元",
模型推理/训练时用最近质心把连续特征量化成单元 id, 再做 n-gram 查表。

用法: python tools/build_units.py [K]
输出: pretrain/units_k{K}.npy  (K, 768) float32
"""
import glob
import os
import sys

import faiss
import numpy as np
import torch

K = int(sys.argv[1]) if len(sys.argv) > 1 else 128
SAMPLE = 200000
OUT = "pretrain/units_k%d.npy" % K

files = sorted(glob.glob("dataset/44k/*/*.soft.pt"))
if not files:
    raise SystemExit("找不到 dataset/44k/*/*.soft.pt, 请先确认预处理产物")
print("特征文件数:", len(files))

per = max(8, SAMPLE // max(len(files), 1))
rng = np.random.RandomState(1234)
bufs = []
for i, p in enumerate(files):
    try:
        t = torch.load(p, map_location="cpu", weights_only=True)
    except Exception as e:
        print("skip", p, e)
        continue
    a = (t[0] if t.dim() == 3 else t).numpy().T.astype("float32")
    if a.shape[0] > per:
        a = a[rng.choice(a.shape[0], per, replace=False)]
    bufs.append(a)
    if (i + 1) % 300 == 0:
        print("  读取 %d/%d" % (i + 1, len(files)))

X = np.concatenate(bufs, 0)
print("聚类样本:", X.shape, "| K =", K)

km = faiss.Kmeans(768, K, niter=25, verbose=True, seed=1234, min_points_per_centroid=20)
km.train(np.ascontiguousarray(X))
C = km.centroids.astype("float32")
os.makedirs("pretrain", exist_ok=True)
np.save(OUT, C)
print("已保存", OUT, C.shape)
