"""Export a training checkpoint to JSON for policy.ts (pure TypeScript inference).

Usage (from web/):  rl/.venv/bin/python rl/export.py rl/checkpoints/NAME.pt [--out rl/checkpoints/NAME.json]
Tensors are base64 little-endian float32, row-major ([out, in] for Linear weights). The JSON also holds a test
case (random inputs with the logits and value PyTorch gives) that 'node --import tsx rl/eval.ts --check' compares.
train.py calls export_state() directly for the weights of its in-loop evaluations.
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import sys

import numpy as np
import torch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from model import Policy  # noqa: E402


def b64(t: torch.Tensor) -> str:
    return base64.b64encode(t.detach().cpu().float().contiguous().numpy().astype('<f4').tobytes()).decode()


def export_state(config: dict, state_dict: dict, out_path: str, update=None, decisions=None, env=None) -> str:
    """Write the JSON weights of a model given by its config and state dict (tensors on any device)."""
    model = Policy(**config)
    model.load_state_dict({k: v.detach().cpu() for k, v in state_dict.items()})
    model.eval()
    rng = np.random.default_rng(0)
    k = 5
    state = torch.from_numpy(rng.uniform(-1, 1, (1, config['state_dim'])).astype(np.float32))
    act = torch.from_numpy(rng.uniform(-1, 1, (k, config['action_dim'])).astype(np.float32))
    with torch.no_grad():
        logits, value = model(state, act, torch.zeros(k, dtype=torch.long), torch.arange(k), k)
    doc = dict(format='stormy-policy-1', config=config, update=update, decisions=decisions, env=env,
               tensors={name: dict(shape=list(t.shape), data=b64(t)) for name, t in model.state_dict().items()},
               test=dict(state=b64(state[0]), actions=b64(act), logits=logits[0].tolist(), value=float(value[0])))
    tmp = out_path + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(doc, f)
    os.replace(tmp, out_path)
    return out_path


def export(ckpt_path: str, out_path: str | None = None) -> str:
    ck = torch.load(ckpt_path, map_location='cpu', weights_only=False)
    out_path = out_path or os.path.splitext(ckpt_path)[0] + '.json'
    return export_state(ck['config'], ck['model'], out_path, ck.get('update'), ck.get('decisions'), ck.get('env'))


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('checkpoint')
    p.add_argument('--out')
    a = p.parse_args()
    path = export(a.checkpoint, a.out)
    print(f'wrote {path} ({os.path.getsize(path) / 1e6:.2f} MB)')
