"""Checks of the actor workers (version 2) against PyTorch, and a smoke check of VecEnv (version 1).

Run from web/:  rl/.venv/bin/python rl/check_actor.py [--weights CHECKPOINT.pt] [--decisions N]
Prints one JSON line and exits non-zero when a check fails. web/tests/rl-actor.test.js runs it.

Checks: logp and value of every recorded decision agree with model.py on the same weights (tolerance 1e-3);
recorded action indexes lie inside n_legal; decisions and game ends link by (env, game); pool seats are not recorded;
a dropped and replaced slot keeps working; the same seed gives the same rollout; VecEnv reset/step still work.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys

import numpy as np
import torch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env import ActorPool, VecEnv, load_weights  # noqa: E402
from model import Policy  # noqa: E402

TOL = 1e-3


def torch_eval(config: dict, tensors: dict, r) -> tuple[np.ndarray, np.ndarray]:
    """logp of the played action and value, recomputed by model.py."""
    model = Policy(**config)
    model.load_state_dict({k: torch.from_numpy(v) for k, v in tensors.items()})
    model.eval()
    d = len(r.env)
    seg = np.repeat(np.arange(d), r.n_legal)
    pos = np.arange(len(seg)) - np.repeat(r.offsets[:-1], r.n_legal)
    k = int(r.n_legal.max())
    with torch.no_grad():
        logits, value = model(torch.from_numpy(r.state), torch.from_numpy(r.actions), torch.from_numpy(seg), torch.from_numpy(pos), k)
        logp = torch.log_softmax(logits.double(), -1)[torch.arange(d), torch.from_numpy(r.action).long()]
    return logp.numpy(), value.numpy()


def check(weights: str | None, decisions: int) -> dict:
    out: dict = {}
    fails: list[str] = []
    pool = ActorPool(n_workers=2, envs_per_worker=4, seed=5, bot_share=0.25, pool_prob=0.6, max_decisions=600,
                     log=subprocess.DEVNULL, work_ahead=False)
    try:
        config, tensors = load_weights(weights, 64, 32, 2, 1, pool.state_dim, pool.action_dim)
        other_cfg, other = load_weights(None, 64, 32, 3, 2, pool.state_dim, pool.action_dim)
        pool.set_policy(0, config, tensors, 7)
        pool.set_policy(2, other_cfg, other, 1)
        rolls = []
        for i in range(3):
            if i == 1:  # drop the pool slot, then load it again with other weights
                pool.drop_policy(2)
                pool.set_policy(2, config, tensors, 3)
            pool.rollout_async(decisions, {2: 1.0})
            rolls.append(pool.rollout_wait())
        st = pool.stats()
    finally:
        pool.close()
    worst_logp = worst_value = 0.0
    seen_end, last_game = set(), {}
    for r in rolls:
        if not len(r.env):
            fails.append('empty rollout')
            continue
        lp, v = torch_eval(config, tensors, r)
        worst_logp = max(worst_logp, float(np.abs(lp - r.logp).max()))
        worst_value = max(worst_value, float(np.abs(v - r.value).max()))
        if (r.action < 0).any() or (r.action >= r.n_legal).any():
            fails.append('action index outside n_legal')
        if (r.n_legal < 2).any():
            fails.append('a recorded decision with fewer than 2 legal actions')
        if (r.version != 7).any():
            fails.append('version')
        if len(r.actions) != int(r.n_legal.sum()):
            fails.append('rows do not match n_legal')
        # Ends of earlier rollouts: no decision of those games may follow.
        for e, g in zip(r.env.tolist(), r.game.tolist()):
            if (e, g) in seen_end:
                fails.append(f'decision after its game end {(e, g)}')
                break
            last_game[e] = max(last_game.get(e, -1), g)
        for e, g in zip(r.end_env.tolist(), r.end_game.tolist()):
            if (e, g) in seen_end:
                fails.append(f'game end twice {(e, g)}')
            seen_end.add((e, g))
        # A recorded seat is a current-policy seat (owner -1) in its game.
        for j in range(len(r.end_env)):
            mine = (r.env == r.end_env[j]) & (r.game == r.end_game[j])
            seats = set(r.seat[mine].tolist())
            if any(r.owners[j, s] != -1 for s in seats):
                fails.append('a pool or bot seat was recorded')
            if r.end_reason[j] == 3 and r.stall_seat[j] < 0:
                fails.append('truncated game without stall_seat')
    # Every game before the newest of its env has ended (and has its end record).
    for e, g in last_game.items():
        for old in range(g):
            if (e, old) not in seen_end:
                fails.append(f'missing end record {(e, old)}')
                break
    kinds = np.concatenate([r.kind for r in rolls]) if rolls else np.zeros(0)
    owners = np.concatenate([r.owners for r in rolls]) if rolls else np.zeros((0, 4))
    bot_agent_seats = sorted({int(np.flatnonzero(o == -1)[0]) for o, k in zip(owners, kinds) if k == 2})
    if worst_logp > TOL or worst_value > TOL:
        fails.append(f'PyTorch mismatch logp {worst_logp:.2e} value {worst_value:.2e}')
    if st.get('poolDecisions', 0) <= 0:
        fails.append('pool slot never played')
    out.update(decisions=int(sum(len(r.env) for r in rolls)), games=len(seen_end), kinds=np.bincount(kinds.astype(int), minlength=3).tolist(),
               bot_agent_seats=bot_agent_seats, pool_decisions=st.get('poolDecisions'), rejected=st.get('rejected'),
               logp_diff=worst_logp, value_diff=worst_value, weights=os.path.basename(weights) if weights else 'random 64x2/32')

    # Same seed, same weights, no work ahead: the same rollout.
    def one():
        p = ActorPool(n_workers=2, envs_per_worker=3, seed=9, pool_prob=0.5, log=subprocess.DEVNULL, work_ahead=False)
        try:
            p.set_policy(0, config, tensors)
            p.set_policy(1, other_cfg, other)
            p.rollout_async(200)
            return p.rollout_wait()
        finally:
            p.close()
    a, b = one(), one()
    same = all(np.array_equal(getattr(a, f), getattr(b, f)) for f in ('env', 'game', 'seat', 'action', 'state', 'actions', 'logp', 'end_env', 'final_fame'))
    if not same:
        fails.append('same seed gave another rollout')
    out['deterministic'] = same

    # Version 1 still works.
    v = VecEnv(n_workers=2, envs_per_worker=2, seed=3, log=subprocess.DEVNULL)
    try:
        bt = v.reset()
        rng = np.random.default_rng(0)
        for _ in range(50):
            bt = v.step((rng.random(v.num_envs) * bt.n_legal).astype(np.int64))
        if not (bt.mask.sum(1) == bt.n_legal).all() or bt.state.shape != (4, v.state_dim):
            fails.append('VecEnv batch')
    finally:
        v.close()
    out['vecenv'] = 'ok'
    out['fails'] = fails
    return out


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--weights', default=None, help='checkpoint .pt; default small random weights')
    ap.add_argument('--decisions', type=int, default=300)
    a = ap.parse_args()
    torch.set_num_threads(2)
    res = check(a.weights, a.decisions)
    print(json.dumps(res))
    sys.exit(1 if res['fails'] else 0)
