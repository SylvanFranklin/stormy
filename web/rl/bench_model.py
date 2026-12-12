"""Time the PPO update of train.py (fixed-shape minibatches) on synthetic batches with the real game's dimensions.

Usage (from web/):
  rl/.venv/bin/python rl/bench_model.py --device cpu --threads 4 --sizes 512x3/256 1024x3/256 --updates 5
  rl/.venv/bin/python rl/bench_model.py --device mps --sizes 512x3/256 --updates 300 --vary   # leak check
Prints one JSON line per update: seconds, process RSS, MPS driver memory. --vary changes the batch size and the
legal-list lengths every update (as real rollouts do), so new shapes would show up as slower updates and growing memory.
"""
import argparse
import json
import os
import sys
import time

import numpy as np
import torch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from model import Policy  # noqa: E402
import train  # noqa: E402


def batch(rng, n, S, A, mean_legal):
    k = np.clip(rng.geometric(1 / mean_legal, n), 1, 256)
    k[rng.random(n) < 0.001] = 256
    M = int(k.sum())
    state = np.zeros((n, S), np.float32)
    state[:, :200] = rng.uniform(-1, 1, (n, 200))
    act = np.zeros((M, A), np.float32)
    act[:, :8] = rng.uniform(-1, 1, (M, 8))
    return dict(state=state, n_legal=k.astype(np.int64), actions=act, action=(rng.random(n) * k).astype(np.int64),
                logp=-np.log(k).astype(np.float32), value=rng.normal(0, .3, n).astype(np.float32),
                adv=rng.normal(0, 1, n).astype(np.float32), ret=rng.normal(0, .5, n).astype(np.float32))


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--device', default='cpu')
    p.add_argument('--threads', type=int, default=4)
    p.add_argument('--sizes', nargs='*', default=['512x3/256'])
    p.add_argument('--updates', type=int, default=4)
    p.add_argument('--decisions', type=int, default=49152)
    p.add_argument('--minibatch', type=int, default=8192)
    p.add_argument('--epochs', type=int, default=3)
    p.add_argument('--mean-legal', type=float, default=8.3)
    p.add_argument('--state-dim', type=int, default=1555)
    p.add_argument('--action-dim', type=int, default=289)
    p.add_argument('--vary', action='store_true')
    a = p.parse_args()
    torch.set_num_threads(a.threads)
    dev = torch.device(a.device)
    rng = np.random.default_rng(0)
    for size in a.sizes:
        hl, emb = size.split('/')
        hidden, layers = map(int, hl.split('x'))
        model = Policy(a.state_dim, a.action_dim, hidden, int(emb), layers).to(dev)
        opt = torch.optim.Adam(model.parameters(), lr=1e-5, eps=1e-5)
        args = train.parse_args(['--minibatch', str(a.minibatch), '--epochs', str(a.epochs), '--target-kl', '0'])
        data = batch(rng, a.decisions, a.state_dim, a.action_dim, a.mean_legal)
        times = []
        for u in range(a.updates):
            if a.vary:
                data = batch(rng, int(a.decisions * rng.uniform(0.9, 1.15)), a.state_dim, a.action_dim, a.mean_legal * rng.uniform(0.8, 1.2))
            d = dict(data)
            t = time.time()
            out = train.ppo_update(model, opt, d, args, 0.01, dev, rng)
            if dev.type == 'mps':
                torch.mps.synchronize()
            dt = time.time() - t
            times.append(dt)
            print(json.dumps(dict(size=size, device=a.device, threads=a.threads, update=u, seconds=round(dt, 3),
                                  prep_s=out['prep_s'], shapes=out['row_shapes'], n=out['samples'],
                                  params=sum(x.numel() for x in model.parameters()), rss_mb=train.rss_mb(os.getpid()),
                                  mps_mb=round(torch.mps.driver_allocated_memory() / 2**20, 1) if dev.type == 'mps' else None)), flush=True)
        print(json.dumps(dict(size=size, device=a.device, threads=a.threads, median_s=round(float(np.median(times[1:] or times)), 3))), flush=True)


if __name__ == '__main__':
    main()
