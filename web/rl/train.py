"""PPO training for Stormy Seas bots on actor workers (rl/SPEC.md "Version 2"). The target is to win.

Usage (from web/):  rl/.venv/bin/python rl/train.py --name smoke --minutes 10 --workers 6
See rl/README.md for the options, the log fields and the alarm.

Loop: r = rollout_wait(); set_policy(0, newest weights); rollout_async(n); update on r. The workers (env.ActorPool)
run the policy themselves and play the next rollout while this process does the update on the last one.
Rollouts stay numpy arrays. A trajectory is the decisions of one (env, game, seat); its open tail (the last decision,
whose reward is not known yet) carries into the next rollout. GAE runs per trajectory, vectorized over trajectories.
Reward (default 'rank'): at the end of a game +1 first .. -1 last on true final fame (ties shared), plus a shaping
term coef x change of relative fame (own minus mean of the others) with coef annealed over the run. A truncated or
stalled game pays no seat: the stall seat scores last, the others keep at most 0 and lose their positive shaping.
"""
from __future__ import annotations

import argparse
import collections
import json
import math
import os
import random
import signal
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import torch

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from model import Policy  # noqa: E402

END_COMPLETE, END_STALLED, END_TRUNCATED = 1, 2, 3
KIND_SELF, KIND_POOL, KIND_BOTS = 0, 1, 2
OWNER_CURRENT, OWNER_BOT = -1, -2


def parse_args(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a = p.add_argument
    a('--name', default='run')
    a('--env', choices=['real', 'fake'], default='real', help='fake: rl/fake_env.py FakeActorPool (no JS)')
    a('--fake-dims', default='', help=argparse.SUPPRESS)   # fake env: STATE,ACTION dims (e.g. 1555,289 for memory tests)
    # Actor workers
    a('--workers', type=int, default=14, help='actor worker processes')
    a('--envs-per-worker', type=int, default=16)
    a('--seed', type=int, default=0)
    a('--bot-share', type=float, default=0.25, help='share of the envs that play against built-in bots (a bot game costs ~5x a self-play game)')
    a('--bot-agent-seats', type=int, default=1, help='current-policy seats in a bot game (random seats per game)')
    a('--bot-difficulty', type=int, default=4)
    a('--bot-difficulties', default='2,3,4', help='each bot seat of a bot game draws its difficulty from this list (empty: --bot-difficulty for all)')
    a('--pool-prob', type=float, default=0.3, help='self-play games with 1 to 3 seats given to a pool snapshot')
    a('--max-actions', type=int, default=256)
    a('--max-decisions', type=int, default=2000, help='agent decisions after which a game is truncated')
    # Reward
    a('--reward', choices=['rank', 'relative', 'fame'], default='rank',
      help='rank (default): +1 first .. -1 last at the end plus annealed relative-fame shaping; '
           'relative: change of own fame minus the mean of the others; fame: change of own fame')
    a('--shaping-start', type=float, default=0.01, help='rank: shaping per point of relative fame at the start')
    a('--shaping-end', type=float, default=0.002, help='rank: shaping after --shaping-updates')
    a('--shaping-updates', type=int, default=1300, help='rank: updates of the linear anneal from start to end')
    a('--reward-norm', choices=['auto', 'on', 'off'], default='auto',
      help='divide rewards by the running std of the discounted return; auto: off for rank (bounded rewards), on otherwise')
    a('--no-reward-norm', action='store_true', help='same as --reward-norm off (old flag)')
    a('--score-truncated', choices=['stall', 'normal'], default='stall', help=argparse.SUPPRESS)  # normal: the old bug, for tests
    a('--stall-penalty', type=float, default=0.5, help='rank: the stall seat of a truncated game scores -1 minus this (below last place)')
    # Opponent pool
    a('--pool-size', type=int, default=12, help='spaced snapshots kept as opponents (0: no pool)')
    a('--pool-every', type=int, default=10, help='updates between snapshots')
    a('--pool-best', type=int, default=3, help='also keep this many snapshots with the best eval lower bound')
    a('--pfsp-power', type=float, default=2.0, help='slot weight = (1 - p)^power + 0.02, p = score against the slot')
    # PPO
    a('--rollout', type=int, default=49152, help='recorded decisions per rollout (per update)')
    a('--minibatch', type=int, default=8192, help='fixed minibatch size (decisions)')
    a('--epochs', type=int, default=3)
    a('--lr', type=float, default=3e-4)
    a('--lr-end', type=float, default=1e-4)
    a('--lr-warmup', type=int, default=5, help='updates of linear warmup')
    a('--lr-updates', type=int, default=2600, help='updates of the linear decay from --lr to --lr-end (then constant)')
    a('--gamma', type=float, default=1.0, help='1.0: the game is finite and only the end counts (see README)')
    a('--lam', type=float, default=0.95)
    a('--clip', type=float, default=0.2)
    a('--ent', type=float, default=0.01, help='entropy bonus at the start')
    a('--ent-end', type=float, default=0.003)
    a('--ent-updates', type=int, default=2000)
    a('--vf', type=float, default=0.5)
    a('--max-grad', type=float, default=0.5)
    a('--target-kl', type=float, default=0.03, help='stop the epochs of an update when an epoch mean KL passes this (0: never)')
    # Model (sizes only; the family is fixed, see SPEC.md)
    a('--hidden', type=int, default=1024)
    a('--emb', type=int, default=256)
    a('--layers', type=int, default=3)
    # Run control
    a('--device', default='auto', help='training device: auto (mps when present: 3-4x faster updates with fixed shapes), mps or cpu')
    a('--threads', type=int, default=4, help='torch CPU threads')
    a('--minutes', type=float, default=0, help='stop after this time (0: no limit)')
    a('--updates', type=int, default=0, help='stop after this many updates in this process (0: no limit)')
    a('--save-every', type=int, default=10)
    a('--keep-every', type=int, default=100, help='also keep a numbered checkpoint this often')
    a('--resume', default='', help='checkpoint .pt to continue from')
    a('--log-games', type=int, default=400, help='games in the moving averages')
    # Evaluation in the loop (rl/eval.ts in the background)
    a('--eval-every', type=int, default=40, help='updates between evaluations (0: none)')
    a('--eval-games', type=int, default=400)
    a('--eval-jobs', type=int, default=3)
    a('--eval-seed', type=int, default=9001, help='fixed: every evaluation plays the same deals')
    a('--eval-difficulty', type=int, default=0, help='bot difficulty in the eval (0: --bot-difficulty)')
    args = p.parse_args(argv)
    if args.no_reward_norm:
        args.reward_norm = 'off'
    if args.reward_norm == 'auto':
        args.reward_norm = 'off' if args.reward == 'rank' else 'on'
    return args


def linear(start, end, length, step):
    if length <= 0:
        return end
    return start + (end - start) * min(1.0, step / length)


class RunningStd:
    def __init__(self):
        self.n, self.mean, self.m2 = 1e-4, 0.0, 1.0

    def update(self, xs):
        xs = np.asarray(xs, np.float64)
        if not len(xs):
            return
        n, mean, var = len(xs), xs.mean(), xs.var()
        d, tot = mean - self.mean, self.n + n
        self.mean += d * n / tot
        self.m2 += var * n + d * d * self.n * n / tot
        self.n = tot

    @property
    def std(self):
        return math.sqrt(max(self.m2 / self.n, 1e-8))


# ---------------------------------------------------------------------------------------------------------------------
# Scoring

def rank_scores(final):
    """final[G, 4] -> [G, 4]: +1 first .. -1 last among the 4 seats, ties shared."""
    f = final[:, :, None]
    g = final[:, None, :]
    beat = (f > g).sum(2) + 0.5 * (f == g).sum(2) - 0.5   # minus self (counted as a tie)
    return 2 * beat / 3 - 1


def win_shares(final):
    """final[G, 4] -> [G, 4]: share of the win of each seat (ties split)."""
    top = final == final.max(1, keepdims=True)
    return top / top.sum(1, keepdims=True)


def exit_stats(info):
    """Per-update rates across completed seats played by the current policy."""
    seats = info.get('exitSeats')
    if seats is None:
        return {}
    choices, exits = info['exitChoices'], info['exits']
    return dict(exit_seats=seats, exit_choices=choices, exits=exits,
                exit_choice_rate=choices / seats if seats else None,
                exit_rate=exits / seats if seats else None)


def stall_adjusted(final, reason, stall):
    """Fame for win statistics: the stall seat of a truncated game counts as last."""
    f = final.astype(np.float64).copy()
    g = np.nonzero((reason == END_TRUNCATED) & (stall >= 0))[0]
    f[g, stall[g]] = -1e9
    return f


def potential(mode, fame, seat):
    """Shaped value of the seat in each fame row: fame[N, 4], seat[N]."""
    n = np.arange(len(seat))
    own = fame[n, seat].astype(np.float64)
    if mode == 'fame':
        return own
    return own - (fame.sum(1) - own) / 3


def terminal_reward(mode, final, reason, stall, seat, coef, gamma=1.0, stall_penalty=0.5):
    """Reward added at the last decision of each ended trajectory (final[N, 4], reason[N], stall[N], seat[N]).

    Shaping rewards are coef x (gamma x phi' - phi), so their discounted sum telescopes to coef x (gamma^T phi_end - phi_0).
    rank: the rank score. A truncated or stalled game gives no seat a gain: the stall seat gets -1 - stall_penalty
    (worse than last place, so stalling never beats losing), every other seat min(0, rank); and every seat gives back
    its positive shaping (coef x gamma x max(0, phi_end)), which cancels it exactly.
    fame / relative: no terminal reward, except in a truncated or stalled game: every seat gives back its positive
    shaped fame, and the stall seat also loses 50 fame.
    """
    n = np.arange(len(seat))
    bad = reason != END_COMPLETE
    is_stall = bad & (stall == seat)
    phi_end = potential(mode, final, seat)
    if mode == 'rank':
        rank = rank_scores(final)[n, seat]
        out = np.where(bad, np.minimum(rank, 0.0), rank)
        out = np.where(is_stall, -1.0 - stall_penalty, out)
        return out - np.where(bad, coef * gamma * np.maximum(phi_end, 0.0), 0.0)
    out = -np.where(bad, gamma * np.maximum(phi_end, 0.0), 0.0)
    return out - np.where(is_stall, 50.0, 0.0)


# ---------------------------------------------------------------------------------------------------------------------
# Trajectories: rollout arrays -> trainable decisions with advantages

DEC_FIELDS = ('env', 'game', 'seat', 'state', 'n_legal', 'action', 'logp', 'value', 'fame', 'version')


def ragged_index(starts, lens):
    """Row indices of the ragged blocks [starts[i], starts[i] + lens[i])."""
    total = int(lens.sum())
    if total == 0:
        return np.zeros(0, np.int64)
    offs = np.repeat(starts - (np.cumsum(lens) - lens), lens)
    return offs + np.arange(total)


class Trajectories:
    """Links decisions to trajectories (env, game, seat) across rollouts and computes rewards and GAE."""

    def __init__(self, mode, gamma, lam, stall_penalty=0.5, score_truncated='stall'):
        self.mode, self.gamma, self.lam, self.stall_penalty = mode, gamma, lam, stall_penalty
        self.score_truncated = score_truncated
        self.carry = None             # dict of arrays: the open tails, plus 'actions' rows
        self.ret = {}                 # running discounted return per open trajectory key (for reward normalization)

    @staticmethod
    def keys(env, game, seat):
        return (env.astype(np.int64) << 36) | (game.astype(np.int64) << 4) | seat.astype(np.int64)

    def ingest(self, r, coef, rms, use_norm):
        """Returns dict of trainable arrays (state, actions, n_legal, action, logp, adv, ret, value, version)."""
        new = {f: getattr(r, f) for f in DEC_FIELDS}
        new['actions'] = r.actions
        c = self.carry
        if c is not None and len(c['env']):
            D = {f: np.concatenate([c[f], new[f].astype(c[f].dtype, copy=False)]) for f in DEC_FIELDS}
            D['actions'] = np.concatenate([c['actions'], new['actions']])
        else:
            D = {f: np.asarray(new[f]) for f in DEC_FIELDS}
            D['actions'] = new['actions']
        n_all = len(D['env'])
        starts = np.cumsum(D['n_legal'], dtype=np.int64) - D['n_legal']
        key = self.keys(D['env'], D['game'], D['seat'])
        order = np.argsort(key, kind='stable')
        k = key[order]
        same_next = np.zeros(n_all, bool)
        if n_all > 1:
            same_next[:-1] = k[:-1] == k[1:]
        last = ~same_next
        # Ends of games: (env, game) -> row of the end record
        G = len(r.end_env)
        gkey = (r.end_env.astype(np.int64) << 36) | (r.end_game.astype(np.int64) << 4)
        gsort = np.argsort(gkey)
        dkey = k & ~np.int64(15)
        pos = np.searchsorted(gkey[gsort], dkey) if G else np.zeros(n_all, np.int64)
        pos = np.minimum(pos, max(G - 1, 0))
        ended = (gkey[gsort][pos] == dkey) if G else np.zeros(n_all, bool)
        end_row = gsort[pos] if G else pos
        term = last & ended
        ready = same_next | term
        so = order                                   # sorted -> combined index
        seat = D['seat'][so].astype(np.int64)
        fame = D['fame'][so]
        value = D['value'][so].astype(np.float64)
        phi = potential(self.mode, fame, seat)
        scale_c = coef if self.mode == 'rank' else 1.0
        reward = np.zeros(n_all)
        nv = np.zeros(n_all)
        idx = np.nonzero(same_next)[0]
        reward[idx] = scale_c * (self.gamma * phi[idx + 1] - phi[idx])
        nv[idx] = value[idx + 1]
        idx = np.nonzero(term)[0]
        if len(idx):
            er = end_row[idx]
            final = r.final_fame[er]
            phi_end = potential(self.mode, final, seat[idx])
            reward[idx] = scale_c * (self.gamma * phi_end - phi[idx]) + terminal_reward(
                self.mode, final, r.end_reason[er].astype(np.int64) if self.score_truncated == 'stall' else np.ones(len(er), np.int64), r.stall_seat[er].astype(np.int64), seat[idx], coef,
                self.gamma, self.stall_penalty)
        # Trajectory layout: [T, L] matrix of sorted rows
        first = np.ones(n_all, bool)
        if n_all > 1:
            first[1:] = k[1:] != k[:-1]
        tid = np.cumsum(first) - 1
        tstart = np.nonzero(first)[0]
        col = np.arange(n_all) - tstart[tid]
        T, L = (int(tid[-1]) + 1, int(col.max()) + 1) if n_all else (0, 0)
        # Running return (normalization), forward within each trajectory, from the carried value.
        rr = np.where(ready, reward, 0.0)
        R0 = np.array([self.ret.get(int(kk), 0.0) for kk in k[tstart]]) if T else np.zeros(0)
        M = np.zeros((T, L)); M[tid, col] = rr
        Rm = np.zeros((T, L)); acc = R0.copy()
        for j in range(L):
            acc = acc * self.gamma + M[:, j]
            Rm[:, j] = acc
        run_ret = Rm[tid, col]
        if use_norm:
            rms.update(run_ret[ready])
        scale = 1.0 / rms.std if use_norm else 1.0
        # GAE backward.
        g, lam = self.gamma, self.lam
        delta = np.where(ready, reward * scale + g * nv * same_next - value, 0.0)
        cont = (same_next & ready).astype(np.float64) * g * lam
        Dm = np.zeros((T, L)); Dm[tid, col] = delta
        Cm = np.zeros((T, L)); Cm[tid, col] = cont
        Am = np.zeros((T, L)); acc = np.zeros(T)
        for j in range(L - 1, -1, -1):
            acc = Dm[:, j] + Cm[:, j] * acc
            Am[:, j] = acc
        adv = Am[tid, col]
        # Carry: the open tails; keep their running return.
        open_ = last & ~term
        new_ret = {}
        for i in np.nonzero(open_)[0]:
            # the return before the open decision's reward: the value after the previous ready decision
            new_ret[int(k[i])] = float(Rm[tid[i], col[i] - 1]) if col[i] > 0 else float(R0[tid[i]])
        self.ret = new_ret
        ci = so[open_]
        self.carry = {f: D[f][ci] for f in DEC_FIELDS}
        self.carry['actions'] = D['actions'][ragged_index(starts[ci], D['n_legal'][ci].astype(np.int64))]
        ri = so[ready]
        out = dict(state=D['state'][ri], n_legal=D['n_legal'][ri].astype(np.int64), action=D['action'][ri].astype(np.int64),
                   logp=D['logp'][ri].astype(np.float32), value=D['value'][ri].astype(np.float32),
                   adv=adv[ready].astype(np.float32), version=D['version'][ri],
                   reward=reward[ready].astype(np.float32))
        out['ret'] = (out['adv'] + out['value']).astype(np.float32)
        out['actions'] = D['actions'][ragged_index(starts[ri], out['n_legal'])]
        out['carried'] = int(open_.sum())
        out['scale'] = scale
        return out


# ---------------------------------------------------------------------------------------------------------------------
# PPO update with fixed tensor shapes

def bucket(m):
    """Round m up to one of 8 sizes per octave, so the action-row count takes few distinct values."""
    if m <= 1024:
        return 1024
    base = 1 << (int(m).bit_length() - 1)
    step = base // 8
    return base + step * -(-(m - base) // step)


class Batcher:
    """Builds fixed-shape minibatches: B decisions (+1 dummy state), action rows padded to a bucket, K = max_actions."""

    def __init__(self, data, B, K, dev):
        self.d, self.B, self.K, self.dev = data, B, K, dev
        self.starts = np.cumsum(data['n_legal']) - data['n_legal']

    def get(self, idx):
        return self.to_device(self.prepare(idx))

    def prepare(self, idx):
        """Numpy arrays of one minibatch (runs in a helper thread while the device computes the previous one)."""
        d, B, K = self.d, self.B, self.K
        lens = d['n_legal'][idx]
        rows = ragged_index(self.starts[idx], lens)
        m = len(rows)
        mb = bucket(m)
        seg = np.full(mb, B, np.int64)
        seg[:m] = np.repeat(np.arange(B), lens)
        pos = np.arange(mb, dtype=np.int64) % K
        pos[:m] = np.arange(m) - np.repeat(np.cumsum(lens) - lens, lens)
        act = np.zeros((mb, d['actions'].shape[1]), np.float32)
        np.take(d['actions'], rows, axis=0, out=act[:m])
        state = np.zeros((B + 1, d['state'].shape[1]), np.float32)
        np.take(d['state'], idx, axis=0, out=state[:B])
        return dict(state=state, act=act, seg=seg, pos=pos, action=d['action'][idx], logp=d['logp'][idx], adv=d['adv'][idx],
                    ret=d['ret'][idx], rows=m, mb=mb)

    def to_device(self, mb):
        return {k: (torch.from_numpy(v).to(self.dev) if isinstance(v, np.ndarray) else v) for k, v in mb.items()}


PREP = ThreadPoolExecutor(1)


def ppo_update(model, opt, data, args, ent_coef, dev, rng):
    n = len(data['action'])
    if n == 0:
        return dict(samples=0)
    a = data['adv']
    data['adv'] = ((a - a.mean()) / (a.std() + 1e-8)).astype(np.float32)   # over the whole batch
    B = args.minibatch
    nb = max(1, round(n / B))
    batcher = Batcher(data, B, args.max_actions, dev)
    sums = collections.defaultdict(float)
    steps, epochs, kl_first = 0, 0, None
    shapes = set()
    t_prep = 0.0
    plan = []
    for _ in range(args.epochs):
        perm = rng.permutation(n)
        if len(perm) < nb * B:
            perm = np.concatenate([perm, rng.integers(0, n, nb * B - len(perm))])
        plan.append([np.sort(perm[i * B:(i + 1) * B]) for i in range(nb)])
    flat = [idx for epoch in plan for idx in epoch]
    pending = PREP.submit(batcher.prepare, flat[0])
    for e in range(args.epochs):
        ekl = []
        for i in range(nb):
            t0 = time.time()
            mbt = batcher.to_device(pending.result())   # numpy gathers of the next minibatch overlap this one's compute
            k_next = e * nb + i + 1
            pending = PREP.submit(batcher.prepare, flat[k_next]) if k_next < len(flat) else None
            t_prep += time.time() - t0
            shapes.add(mbt['mb'])
            logits, v = model(mbt['state'], mbt['act'], mbt['seg'], mbt['pos'], args.max_actions)
            logits, v = logits[:B], v[:B]
            logprobs = torch.log_softmax(logits, -1)
            lp = logprobs.gather(1, mbt['action'][:, None]).squeeze(1)
            p = logprobs.exp()
            ent = -(p * logprobs.masked_fill(torch.isinf(logits), 0.0)).sum(-1).mean()
            log_ratio = lp - mbt['logp']
            ratio = torch.exp(log_ratio)
            adv = mbt['adv']
            pi_loss = -torch.min(ratio * adv, ratio.clamp(1 - args.clip, 1 + args.clip) * adv).mean()
            v_loss = 0.5 * ((v - mbt['ret']) ** 2).mean()
            loss = pi_loss + args.vf * v_loss - ent_coef * ent
            opt.zero_grad(set_to_none=True)
            loss.backward()
            gn = torch.nn.utils.clip_grad_norm_(model.parameters(), args.max_grad)
            opt.step()
            with torch.no_grad():
                kl = ((ratio - 1) - log_ratio).mean()
                stats = torch.stack([pi_loss.detach(), v_loss.detach(), ent.detach(), kl, gn.detach().to(kl.dtype),
                                     ((ratio - 1).abs() > args.clip).float().mean()]).cpu().numpy()
            for name, val in zip(('pi_loss', 'v_loss', 'entropy', 'kl', 'grad_norm', 'clipfrac'), stats):
                sums[name] += float(val)
            if kl_first is None:
                kl_first = float(stats[3])
            ekl.append(float(stats[3]))
            steps += 1
        epochs += 1
        if args.target_kl and np.mean(ekl) > args.target_kl:
            break
    if pending is not None:
        pending.result()
    out = {k: round(v / steps, 5) for k, v in sums.items()}
    ret, val = data['ret'], data['value']
    var = float(np.var(ret))
    out['explained_var'] = round(1 - float(np.var(ret - val)) / var, 4) if var > 0 else 0.0
    out.update(samples=n, epochs_done=epochs, minibatches=steps, kl_first=round(kl_first or 0.0, 5),
               prep_s=round(t_prep, 2), row_shapes=len(shapes))
    return out


# ---------------------------------------------------------------------------------------------------------------------
# Opponent pool

class Pool:
    """Snapshots as pool slots. Spaced ages (drop the snapshot in the densest part of the log-age scale), plus the best
    ones by eval lower bound. Win statistics per snapshot (decayed) give PFSP-like slot weights."""

    def __init__(self, size, best, power, decay=0.97):
        self.size, self.best, self.power, self.decay = size, best, power, decay
        self.entries: list[dict] = []    # {slot, update, sd, protected, eval_lo, w, n, games}

    def free_slot(self):
        used = {e['slot'] for e in self.entries}
        s = 1
        while s in used:
            s += 1
        return s

    def add(self, sd, update, protected=False, eval_lo=None):
        e = dict(slot=self.free_slot(), update=update, sd=sd, protected=protected, eval_lo=eval_lo, w=0.0, n=0.0, games=0)
        self.entries.append(e)
        return e

    def prune(self, now):
        """Entries to drop so that at most size unprotected snapshots stay; returns the dropped entries."""
        dropped = []
        while True:
            free = sorted([e for e in self.entries if not e['protected']], key=lambda e: e['update'])
            if len(free) <= self.size or len(free) < 3:
                break
            ages = np.log1p(np.array([max(0, now - e['update']) for e in free], float))
            # Candidates: all but the oldest and the newest; drop the one whose neighbors are closest in log age.
            gaps = ages[:-2] - ages[2:]
            j = int(np.argmin(gaps)) + 1
            dropped.append(free[j])
            self.entries.remove(free[j])
        return dropped

    def protect_best(self):
        """Keep the 'best' flag on the top entries by eval lower bound; returns entries now unprotected and pruned later."""
        scored = sorted([e for e in self.entries if e['eval_lo'] is not None], key=lambda e: -e['eval_lo'])
        top = {id(e) for e in scored[:self.best]}
        for e in self.entries:
            e['protected'] = id(e) in top

    def record(self, slot, score):
        for e in self.entries:
            if e['slot'] == slot:
                e['w'] += score; e['n'] += 1; e['games'] += 1

    def decay_all(self):
        for e in self.entries:
            e['w'] *= self.decay; e['n'] *= self.decay

    def p(self, e):
        return (e['w'] + 1) / (e['n'] + 2)

    def weights(self):
        return {e['slot']: round((1 - self.p(e)) ** self.power + 0.02, 4) for e in self.entries}

    def state(self):
        return [{k: v for k, v in e.items()} for e in self.entries]

    def load(self, items, update):
        self.entries = []
        for it in items:
            if isinstance(it, dict) and 'sd' in it:
                e = dict(it); e['slot'] = self.free_slot() if any(x['slot'] == e.get('slot') for x in self.entries) else e.get('slot', self.free_slot())
                self.entries.append(e)
            else:   # version 1 checkpoints: a list of state dicts
                self.add(it, update)


# ---------------------------------------------------------------------------------------------------------------------
# Evaluation in the background

class Evaluator:
    def __init__(self, args, base):
        self.args, self.base = args, base
        self.proc = None
        self.meta = None

    def busy(self):
        return self.proc is not None

    def start(self, config, sd, update, env_info):
        from export import export_state
        a = self.args
        out = self.base + '-eval.json'
        export_state(config, sd, out, update, None, env_info)
        self.out_path = self.base + '.eval-out'
        self.err_path = self.base + '.eval-err'
        cmd = ['node', 'rl/eval.ts', '--policy', out, '--games', str(a.eval_games), '--rotate', '--sample',
               '--seed', str(a.eval_seed), '--jobs', str(a.eval_jobs), '--json',
               '--difficulty', str(a.eval_difficulty or a.bot_difficulty)]
        self.fo, self.fe = open(self.out_path, 'w'), open(self.err_path, 'w')
        self.proc = subprocess.Popen(cmd, cwd=WEB, stdout=self.fo, stderr=self.fe, stdin=subprocess.DEVNULL)
        self.meta = dict(update=update, sd={k: v.detach().cpu().clone() for k, v in sd.items()}, started=time.time())

    def poll(self):
        """None while running (or idle); else (meta, result dict or None, error text)."""
        if self.proc is None or self.proc.poll() is None:
            return None
        code = self.proc.returncode
        self.fo.close(); self.fe.close()
        self.proc = None
        meta, self.meta = self.meta, None
        result, err = None, ''
        try:
            text = open(self.out_path).read()
            start = text.find('{')
            result = json.loads(text[start:text.rfind('}') + 1]) if start >= 0 else None
        except (OSError, ValueError) as e:
            err = str(e)
        if result is None:
            try:
                err = (err + ' ' + open(self.err_path).read()[-400:]).strip()
            except OSError:
                pass
            err = f'eval exit {code}: {err}'
        meta['seconds'] = round(time.time() - meta['started'], 1)
        return meta, result, err

    def kill(self):
        if self.proc is not None and self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.proc.kill()


def eval_fields(res):
    """JSONL fields from eval.ts --json (missing fields stay None)."""
    g = lambda *names: next((res[n] for n in names if res.get(n) is not None), None)
    return dict(eval_games=g('games'), eval_win=g('winRate'), eval_win_lo=g('winLo'), eval_win_hi=g('winHi'),
                eval_complete_win=g('completeWinRate'), eval_complete=g('complete'), eval_truncated=g('truncated'),
                eval_stalled=g('stalled'), eval_agent_fame=g('agentFame'), eval_bot_fame=g('botFame'),
                eval_decisions_per_game=g('decisionsPerGame'), eval_margin=g('margin'), eval_margin_se=g('marginSE'),
                eval_complete_margin=g('completeMargin'))


def wilson(p, n, z=1.96):
    if not n:
        return None, None
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return max(0.0, c - h), min(1.0, c + h)


# ---------------------------------------------------------------------------------------------------------------------

def rss_mb(pid):
    try:
        return round(int(subprocess.run(['ps', '-o', 'rss=', '-p', str(pid)], capture_output=True, text=True).stdout.strip()) / 1024, 1)
    except (ValueError, OSError):
        return None


def make_pool(args, log):
    if args.env == 'fake':
        from fake_env import FakeActorPool as ActorPool
        if args.fake_dims:
            sd, ad = (int(x) for x in args.fake_dims.split(','))
            return ActorPool(n_workers=args.workers, envs_per_worker=args.envs_per_worker, seed=args.seed, bot_share=args.bot_share,
                             bot_agent_seats=args.bot_agent_seats, pool_prob=args.pool_prob, max_actions=args.max_actions,
                             max_decisions=args.max_decisions, state_dim=sd, action_dim=ad)
    else:
        from env import ActorPool
    return ActorPool(n_workers=args.workers, envs_per_worker=args.envs_per_worker, seed=args.seed, bot_share=args.bot_share,
                     bot_agent_seats=args.bot_agent_seats, bot_difficulty=args.bot_difficulty, pool_prob=args.pool_prob,
                     max_actions=args.max_actions, max_decisions=args.max_decisions, log=log,
                     bot_difficulties=[int(x) for x in args.bot_difficulties.split(',') if x.strip()])


def numpy_sd(model):
    return {k: v.detach().cpu().float().numpy().copy() for k, v in model.state_dict().items()}


def save(path, model, opt, rms, update, decisions, games, pool, args, env_info, extra):
    tmp = path + '.tmp'
    torch.save(dict(config=model.config, model={k: v.cpu() for k, v in model.state_dict().items()}, optimizer=opt.state_dict(),
                    rms=dict(rms.__dict__), update=update, decisions=decisions, games=games, pool=pool.state(),
                    args=vars(args), env=env_info, train=extra), tmp)
    os.replace(tmp, path)


def main(argv=None):
    args = parse_args(argv)
    torch.set_num_threads(args.threads)
    random.seed(args.seed); np.random.seed(args.seed); torch.manual_seed(args.seed)
    rng = np.random.default_rng(args.seed + 17)
    os.makedirs(os.path.join(HERE, 'runs'), exist_ok=True)
    # Workers save the rooms of stalled or truncated games here (rl/worker.ts), to find rule loops.
    os.environ.setdefault('STORMY_RL_DUMP_DIR', os.path.join(HERE, 'runs', args.name + '-dumps'))
    os.makedirs(os.path.join(HERE, 'checkpoints'), exist_ok=True)
    log_path = os.path.join(HERE, 'runs', args.name + '.jsonl')
    base = os.path.join(HERE, 'checkpoints', args.name)
    ckpt_path = base + '.pt'

    ck = torch.load(args.resume, map_location='cpu', weights_only=False) if args.resume else None
    actors = make_pool(args, None)
    state_dim, action_dim = actors.state_dim, actors.action_dim
    env_info = dict(state_dim=state_dim, action_dim=action_dim, action_types=list(actors.action_types))
    hero_names = list(getattr(actors, 'hero_names', []))

    rms = RunningStd()
    update, total_decisions, total_games = 0, 0, 0
    pool = Pool(args.pool_size, args.pool_best, args.pfsp_power)
    extra = dict(best_lo=None, best_update=None, dpg_base=None, truncated=0, stalled=0, eval_history=[])
    if ck:
        cfg = ck['config']
        if cfg['state_dim'] != state_dim or cfg['action_dim'] != action_dim:
            actors.close()
            sys.exit(f"checkpoint dims {cfg['state_dim']}/{cfg['action_dim']} do not match the env {state_dim}/{action_dim}: the encoder changed")
        model = Policy(**cfg)
        model.load_state_dict(ck['model'])
        rms.__dict__.update(ck.get('rms', {}))
        update, total_decisions, total_games = ck.get('update', 0), ck.get('decisions', 0), ck.get('games', 0)
        pool.load(ck.get('pool', []), update)
        extra.update(ck.get('train', {}) or {})
        print(f'resumed {args.resume} at update {update} ({len(pool.entries)} pool snapshots)', flush=True)
    else:
        model = Policy(state_dim, action_dim, args.hidden, args.emb, args.layers)
    if args.device == 'auto':
        args.device = 'mps' if torch.backends.mps.is_available() else 'cpu'
    dev = torch.device(args.device)
    model.to(dev)
    opt = torch.optim.Adam(model.parameters(), lr=args.lr, eps=1e-5)
    if ck and ck.get('optimizer'):
        try:
            opt.load_state_dict(ck['optimizer'])
        except (ValueError, KeyError) as err:
            print(f'optimizer state not loaded ({err})', flush=True)
    del ck
    n_params = sum(p.numel() for p in model.parameters())
    print(f"model {model.config} params {n_params:,} device {dev} | {actors.num_envs} envs on {args.workers} workers", flush=True)

    # Policy slots: 0 = current; pool snapshots on their slots.
    actors.set_policy(0, model.config, numpy_sd(model), update)
    for e in pool.entries:
        actors.set_policy(e['slot'], model.config, {k: v.numpy() for k, v in e['sd'].items()}, e['update'])
    evaluator = Evaluator(args, base)

    stats = {key: collections.deque(maxlen=args.log_games) for key in
             ('self_fame', 'bot_agent_fame', 'bot_bot_fame', 'bot_win', 'bot_win_complete', 'pool_win',
              'game_decisions', 'self_game_decisions', 'truncated', 'stalled', 'bot_truncated')}
    hero_stats: dict[str, dict] = {}

    def hero_stat(name, key, value):
        if name not in hero_stats:
            hero_stats[name] = {k: collections.deque(maxlen=args.log_games) for k in
                                ('self_fame', 'self_win', 'bot_fame', 'bot_win', 'bot_win_complete')}
        hero_stats[name][key].append(value)

    def game_stats(r):
        G = len(r.end_env)
        if not G:
            return dict(games_now=0)
        reason = r.end_reason.astype(np.int64)
        stall = r.stall_seat.astype(np.int64)
        final = r.final_fame.astype(np.float64)
        adj = stall_adjusted(final, reason, stall)
        share = win_shares(adj)
        rank = rank_scores(adj)
        complete = reason == END_COMPLETE
        for g in range(G):
            own, kind = r.owners[g], int(r.kind[g])
            cur = own == OWNER_CURRENT
            stats['game_decisions'].append(int(r.end_decisions[g]))
            stats['truncated'].append(float(reason[g] == END_TRUNCATED))
            stats['stalled'].append(float(reason[g] == END_STALLED))
            heroes = r.heroes[g]
            if kind == KIND_BOTS and cur.any():
                bots = own == OWNER_BOT
                win = float(share[g, cur].sum()) if complete[g] else 0.0
                stats['bot_win'].append(win)
                stats['bot_truncated'].append(float(not complete[g]))
                if complete[g]:
                    stats['bot_win_complete'].append(win)
                stats['bot_agent_fame'].append(float(final[g, cur].mean()))
                if bots.any():
                    stats['bot_bot_fame'].append(float(final[g, bots].mean()))
                for s in np.nonzero(cur)[0]:
                    h = int(heroes[s])
                    if 0 <= h < len(hero_names):
                        w = float(share[g, s]) if complete[g] else 0.0
                        hero_stat(hero_names[h], 'bot_fame', float(final[g, s]))
                        hero_stat(hero_names[h], 'bot_win', w)
                        if complete[g]:
                            hero_stat(hero_names[h], 'bot_win_complete', w)
            elif kind == KIND_POOL:
                slots = set(int(x) for x in own if x >= 1)
                score = (float(rank[g, cur].mean()) + 1) / 2 if cur.any() else 0.5
                stats['pool_win'].append(score)
                for sl in slots:
                    pool.record(sl, score)
                stats['self_game_decisions'].append(int(r.end_decisions[g]))
            else:
                stats['self_fame'].append(float(final[g].mean()))
                stats['self_game_decisions'].append(int(r.end_decisions[g]))
                for s in range(4):
                    h = int(heroes[s])
                    if 0 <= h < len(hero_names):
                        hero_stat(hero_names[h], 'self_fame', float(final[g, s]))
                        hero_stat(hero_names[h], 'self_win', float(share[g, s]))
        extra['truncated'] = extra.get('truncated', 0) + int((reason == END_TRUNCATED).sum())
        extra['stalled'] = extra.get('stalled', 0) + int((reason == END_STALLED).sum())
        return dict(games_now=G, truncated_now=round(float((reason == END_TRUNCATED).mean()), 4),
                    stalled_now=round(float((reason == END_STALLED).mean()), 4),
                    decisions_per_game_now=round(float(r.end_decisions.mean()), 1))

    # Clock of a resumed run continues from its log.
    time_offset = 0.0
    if args.resume and os.path.exists(log_path):
        with open(log_path) as f:
            for line in f:
                try:
                    time_offset = float(json.loads(line).get('time', time_offset))
                except (ValueError, AttributeError):
                    pass
    logf = open(log_path, 'a')
    stop_requested = []
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, lambda *_: stop_requested.append(True))

    traj = Trajectories(args.reward, args.gamma, args.lam, args.stall_penalty, args.score_truncated)
    start = time.time()
    start_update = update
    run_decisions = 0
    actors.rollout_async(args.rollout, pool.weights() or None)
    pid = os.getpid()
    t_cycle = time.time()
    while True:
        t0 = time.time()
        r = actors.rollout_wait()
        wait_s = time.time() - t0
        # The workers play the next rollout with the newest weights while this process updates.
        actors.set_policy(0, model.config, numpy_sd(model), update)
        actors.rollout_async(args.rollout, pool.weights() or None)
        step = update   # schedules run on the update count (also across resumes)
        coef = linear(args.shaping_start, args.shaping_end, args.shaping_updates, step)
        lr = linear(args.lr, args.lr_end, args.lr_updates, step) * min(1.0, (step - start_update + 1) / max(1, args.lr_warmup))
        ent_coef = linear(args.ent, args.ent_end, args.ent_updates, step)
        for group in opt.param_groups:
            group['lr'] = lr
        t1 = time.time()
        gs = game_stats(r)
        data = traj.ingest(r, coef, rms, args.reward_norm == 'on')
        t_ingest = time.time() - t1
        t2 = time.time()
        model.train()
        metrics = ppo_update(model, opt, data, args, ent_coef, dev, rng)
        if dev.type == 'mps':
            torch.mps.synchronize()
        update_s = time.time() - t2
        update += 1
        total_decisions += len(r.env)
        run_decisions += len(r.env)
        total_games += gs['games_now']
        pool.decay_all()
        # Pool snapshots.
        if args.pool_size and update % args.pool_every == 0:
            e = pool.add({k: v.detach().cpu().clone() for k, v in model.state_dict().items()}, update)
            actors.set_policy(e['slot'], model.config, {k: v.numpy() for k, v in e['sd'].items()}, update)
            for d in pool.prune(update):
                actors.drop_policy(d['slot'])
        # Evaluation.
        row_eval = {}
        done = evaluator.poll()
        if done:
            meta, res, err = done
            if res is None:
                print(f'eval of update {meta["update"]} failed: {err}', flush=True)
                row_eval = dict(eval_error=err[:300], eval_update=meta['update'])
            else:
                row_eval = eval_fields(res)
                if row_eval['eval_win_lo'] is None and row_eval['eval_win'] is not None and row_eval['eval_games']:
                    row_eval['eval_win_lo'], row_eval['eval_win_hi'] = wilson(row_eval['eval_win'], row_eval['eval_games'])
                row_eval.update(eval_update=meta['update'], eval_seconds=meta['seconds'])
                lo = row_eval['eval_win_lo']
                extra['eval_history'] = (extra.get('eval_history') or [])[-500:] + [dict(update=meta['update'], lo=lo, win=row_eval['eval_win'])]
                if lo is not None and (extra.get('best_lo') is None or lo > extra['best_lo']):
                    extra['best_lo'], extra['best_update'] = lo, meta['update']
                    m2 = Policy(**model.config); m2.load_state_dict(meta['sd'])
                    save(base + '-best.pt', m2, opt, rms, meta['update'], total_decisions, total_games, pool, args, env_info, extra)
                    from export import export_state
                    export_state(model.config, meta['sd'], base + '-best.json', meta['update'], total_decisions, env_info)
                    print(f'new best: eval win lower bound {lo:.3f} at update {meta["update"]}', flush=True)
                if args.pool_size and lo is not None and args.pool_best:
                    have = next((x for x in pool.entries if x['update'] == meta['update']), None)
                    if have is None:
                        have = pool.add(meta['sd'], meta['update'], eval_lo=lo)
                        actors.set_policy(have['slot'], model.config, {k: v.numpy() for k, v in have['sd'].items()}, meta['update'])
                    have['eval_lo'] = lo
                    pool.protect_best()
                    for d in pool.prune(update):
                        actors.drop_policy(d['slot'])
                by_hero = res.get('byHero') or {}
                for name, h in by_hero.items():
                    row_eval.setdefault('eval_heroes', {})[name] = dict(games=h.get('games'), win=h.get('winRate'), fame=h.get('fame'))
        if args.eval_every and update % args.eval_every == 0 and not evaluator.busy():
            try:
                evaluator.start(model.config, model.state_dict(), update, env_info)
            except Exception as err:  # noqa: BLE001
                print(f'eval start failed: {err}', flush=True)
        # Log.
        now = time.time()
        cycle_s = now - t_cycle
        t_cycle = now
        mean = lambda key: (round(float(np.mean(stats[key])), 4) if stats[key] else None)
        info = dict(getattr(r, 'info', {}) or {})
        dpg = mean('game_decisions')
        if extra.get('dpg_base') is None and len(stats['game_decisions']) >= min(args.log_games, 200):
            extra['dpg_base'] = dpg
        trunc_share = mean('truncated')
        alarms = []
        if trunc_share is not None and len(stats['truncated']) >= 50 and trunc_share > 0.02:
            alarms.append(f'truncated share {trunc_share:.1%} > 2%')
        if extra.get('dpg_base') and dpg and dpg > 2 * extra['dpg_base']:
            alarms.append(f"decisions per game {dpg:.0f} > 2 x {extra['dpg_base']:.0f} at the start")
        row = dict(update=update, time=round(time_offset + now - start, 1), decisions=total_decisions, games=total_games,
                   dps=round(run_decisions / max(1e-9, now - start), 1), rollout_decisions=len(r.env),
                   samples=metrics.pop('samples'), carried=data['carried'], wait_s=round(wait_s, 2), ingest_s=round(t_ingest, 2),
                   update_s=round(update_s, 2), cycle_s=round(cycle_s, 2),
                   worker_busy=info.get('worker_busy'), policy_share=info.get('policy_share'), rejected=info.get('rejected'),
                   rss_mb=rss_mb(pid), mps_mb=(round(torch.mps.driver_allocated_memory() / 2**20, 1) if dev.type == 'mps' else None),
                   lr=round(lr, 7), ent_coef=round(ent_coef, 5), shaping=round(coef, 5) if args.reward == 'rank' else None,
                   reward_std=round(rms.std, 4),
                   self_fame=mean('self_fame'), bot_agent_fame=mean('bot_agent_fame'), bot_bot_fame=mean('bot_bot_fame'),
                   bot_win=mean('bot_win'), bot_win_complete=mean('bot_win_complete'), bot_truncated=mean('bot_truncated'),
                   pool_win=mean('pool_win'), game_decisions=dpg, self_game_decisions=mean('self_game_decisions'),
                   truncated_share=trunc_share, stalled_share=mean('stalled'),
                   truncated=extra.get('truncated', 0), stalled=extra.get('stalled', 0), **gs, **metrics)
        row.update(exit_stats(info))
        row.update(row_eval)
        row['heroes'] = {name: {key: (round(float(np.mean(d)), 4) if d else None) for key, d in hs.items()}
                         | {'self_games': len(hs['self_fame']), 'bot_games': len(hs['bot_fame'])}
                         for name, hs in sorted(hero_stats.items())}
        for name, h in (row_eval.get('eval_heroes') or {}).items():
            row['heroes'].setdefault(name, {}).update(eval_games=h['games'], eval_win=h['win'], eval_fame=h['fame'])
        row.pop('eval_heroes', None)
        w = pool.weights()
        row['pool'] = [dict(slot=e['slot'], update=e['update'], p=round(pool.p(e), 3), games=e['games'], weight=w[e['slot']],
                            best=e['protected']) for e in sorted(pool.entries, key=lambda e: e['update'])]
        if alarms:
            row['alarm'] = '; '.join(alarms)
        logf.write(json.dumps(row) + '\n'); logf.flush()
        f = lambda v, d=1: '-' if v is None else f'{v:.{d}f}'
        ev = f" | EVAL u{row_eval['eval_update']} win {f(row_eval.get('eval_win'), 3)} [{f(row_eval.get('eval_win_lo'), 3)}, {f(row_eval.get('eval_win_hi'), 3)}]" if row_eval.get('eval_win') is not None else ''
        print(f"u{update} t{row['time']:.0f}s dec {total_decisions} games {total_games} dps {row['dps']:.0f} "
              f"(wait {row['wait_s']}s upd {row['update_s']}s busy {f(row['worker_busy'], 2)} rss {row['rss_mb']}MB) "
              f"| vs bots win {f(row['bot_win'], 3)} complete {f(row['bot_win_complete'], 3)} fame {f(row['bot_agent_fame'])}/{f(row['bot_bot_fame'])} "
              f"| trunc {f(trunc_share, 3)} dpg {f(dpg, 0)} | pool {f(row['pool_win'], 3)} "
              f"| pi {metrics.get('pi_loss', 0):.3f} v {metrics.get('v_loss', 0):.3f} ent {metrics.get('entropy', 0):.2f} "
              f"kl {metrics.get('kl', 0):.4f} ev {metrics.get('explained_var', 0):.2f}{ev}", flush=True)
        if alarms:
            print(f"ALARM u{update}: {row['alarm']}", flush=True)
        if update % args.save_every == 0:
            save(ckpt_path, model, opt, rms, update, total_decisions, total_games, pool, args, env_info, extra)
        if args.keep_every and update % args.keep_every == 0:
            save(f'{base}-u{update}.pt', model, opt, rms, update, total_decisions, total_games, pool, args, env_info, extra)
        if stop_requested:
            print('stop requested: saving', flush=True)
            break
        if args.minutes and time.time() - start > args.minutes * 60:
            break
        if args.updates and update - start_update >= args.updates:
            break
    save(ckpt_path, model, opt, rms, update, total_decisions, total_games, pool, args, env_info, extra)
    print(f'saved {ckpt_path}', flush=True)
    try:   # the JSON weights the TypeScript policy (rl/policy.ts) reads
        from export import export
        print(f'exported {export(ckpt_path)}', flush=True)
    except Exception as err:  # noqa: BLE001
        print(f'export failed: {err}', flush=True)
    evaluator.kill()
    try:   # the rollout in flight (env.ActorPool.close during a rollout makes the workers print EPIPE traces)
        actors.rollout_wait()
    except Exception:  # noqa: BLE001
        pass
    actors.close()
    logf.close()


if __name__ == '__main__':
    main()
