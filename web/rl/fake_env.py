"""Stand-ins for env.VecEnv (version 1) and env.ActorPool (version 2) with the same API and shapes (SPEC.md),
for testing train.py without the JS workers.

VecEnv:

Random states and legal actions, but learnable: action feature 0..3 hold a hidden "quality"; the fame a seat
gains from an action grows with that quality, so a working learner raises its mean final fame.
Games last about 500 decisions (all seats together). Built-in bot seats pick at random.
"""
from __future__ import annotations

import numpy as np

from types import SimpleNamespace


class VecEnv:
    def __init__(self, n_workers: int = 16, envs_per_worker: int = 8, seed: int = 0,
                 agent_seats='all', bot_difficulty: int = 4, max_actions: int = 256,
                 state_dim: int = 320, action_dim: int = 96, game_length: int = 500):
        self.num_envs = n_workers * envs_per_worker
        self.state_dim, self.action_dim, self.max_actions = state_dim, action_dim, max_actions
        self.agent_seats = list(range(4)) if agent_seats == 'all' else list(agent_seats)
        self.rng = np.random.default_rng(seed)
        self.game_length = game_length
        self.w = self.rng.normal(size=4).astype(np.float32)
        n = self.num_envs
        self.t = np.zeros(n, np.int64)
        self.length = np.zeros(n, np.int64)
        self.fame = np.zeros((n, 4), np.float32)
        self.seat = np.zeros(n, np.int64)
        self.k = np.zeros(n, np.int64)
        self.quality = np.zeros((n, max_actions), np.float32)
        self._actions = np.zeros((n, max_actions, action_dim), np.float32)
        self._state = np.zeros((n, state_dim), np.float32)
        self.agent_mask = np.zeros((n, 4), bool)
        self.agent_mask[:, self.agent_seats] = True

    def _new_game(self, i):
        self.t[i] = 0
        self.length[i] = self.rng.integers(self.game_length * 3 // 4, self.game_length * 5 // 4)
        self.fame[i] = 0

    def _bot_turns(self, i):
        """Built-in bot seats move until an agent seat decides (random choices: half the best gain)."""
        while True:
            seat = self.rng.integers(4)
            if seat in self.agent_seats:
                return seat
            self.fame[i, seat] += max(0.0, self.rng.normal(0.5, 1.0))
            self.t[i] += 1

    def _decision(self, i):
        self.seat[i] = self._bot_turns(i)
        k = int(min(self.max_actions, self.rng.choice([1, 2, 3, 5, 8, 12, 20, 40, 300])))
        if k == 1: k = 2
        self.k[i] = k
        a = self._actions[i]
        a[:] = 0
        a[:k] = self.rng.uniform(-1, 1, size=(k, self.action_dim))
        self.quality[i, :k] = a[:k, :4] @ self.w
        s = self._state[i]
        s[:] = self.rng.uniform(-1, 1, size=self.state_dim)
        s[:4] = self.fame[i] / 100
        s[4 + self.seat[i]] = 1
        s[8] = self.t[i] / self.game_length

    def _batch(self, done, final):
        mask = np.arange(self.max_actions)[None, :] < self.k[:, None]
        return SimpleNamespace(state=self._state.copy(), actions=self._actions.copy(), mask=mask, seat=self.seat.copy(),
                               fame=self.fame.copy(), done=done, final_fame=final, agent_mask=self.agent_mask.copy())

    def reset(self):
        for i in range(self.num_envs):
            self._new_game(i)
            self._decision(i)
        return self._batch(np.zeros(self.num_envs, bool), np.zeros((self.num_envs, 4), np.float32))

    def step(self, choices):
        n = self.num_envs
        done = np.zeros(n, bool)
        final = np.zeros((n, 4), np.float32)
        for i in range(n):
            c = int(choices[i])
            assert 0 <= c < self.k[i], (i, c, self.k[i])
            q = self.quality[i, :self.k[i]]
            # Gain 0..2 by the rank of the chosen action's quality.
            self.fame[i, self.seat[i]] += 2.0 * (q < q[c]).sum() / max(1, len(q) - 1)
            self.t[i] += 1
            if self.t[i] >= self.length[i]:
                done[i] = True
                final[i] = self.fame[i]
                self._new_game(i)
            self._decision(i)
        return self._batch(done, final)

    def close(self):
        pass


class FakeActorPool:
    """A stand-in for env.ActorPool (SPEC.md "Version 2") with the same API, for testing train.py without the JS workers.

    The "workers" play in a background thread with the slot weights (model.Policy on the CPU), so the trainer's update
    overlaps the next rollout as with the real pool. The game is learnable: action features 0..3 hold a hidden quality,
    and a seat gains fame by the rank of the quality it picks. Feature 4 marks a "loop" action: it gives no fame, the same seat decides
    again and the game cannot end on it, so a seat that leads near the end can loop until the decision cap and keep
    its lead (the freeze of the real game; after a loop the loop action stays on offer). A trainer that scores a
    capped game by the fame as it is (the old bug, train.py --score-truncated normal) learns to freeze. A trainer that scores the stall seat
    last must learn not to loop. freeze_prob of the games freeze from mid-game (one seat only has the loop action).
    Built-in bot seats take the better of two random actions. Each step every env has one decision.
    """

    HEROES = ['Odysseus', 'Menelaos', 'Talthybius', 'Paris', 'Agamemnon', 'Diomedes']

    def __init__(self, n_workers: int = 14, envs_per_worker: int = 16, seed: int = 0, bot_share: float = 0.25,
                 bot_agent_seats: int = 1, bot_difficulty: int = 4, pool_prob: float = 0.3, max_actions: int = 256,
                 max_decisions: int = 2000, max_steps: int = 40000, log=None,
                 state_dim: int = 320, action_dim: int = 96, game_length: int = 240, loop_share: float = 0.3,
                 freeze_prob: float = 0.01, **_):
        import threading
        self._threading = threading
        self.num_envs = n = n_workers * envs_per_worker
        self.state_dim, self.action_dim, self.max_actions = state_dim, action_dim, max_actions
        self.action_types = ['fake-%d' % i for i in range(8)]
        self.hero_names = list(self.HEROES)
        self.rng = np.random.default_rng(seed)
        self.w = np.random.default_rng(1234).normal(size=4).astype(np.float32)
        self.bot_agent_seats, self.pool_prob = bot_agent_seats, pool_prob
        self.max_decisions, self.game_length, self.loop_share = max_decisions, game_length, loop_share
        self.freeze_prob = freeze_prob
        self.looping = np.zeros(n, bool)          # the deciding seat looped last time: it may loop again
        self.frozen = np.full(n, -1, np.int64)    # a frozen game: this seat only loops (forced) from mid-game on
        # Bot envs spread over the "workers": every 1/bot_share-th env.
        nb = int(round(n * bot_share))
        self.is_bot = np.zeros(n, bool)
        if nb:
            self.is_bot[np.linspace(0, n - 1, nb).round().astype(int)] = True
        self.game = np.full(n, -1, np.int64)
        self.fame = np.zeros((n, 4), np.float32)
        self.t = np.zeros(n, np.int64)          # agent decisions in the game (all slots)
        self.steps = np.zeros(n, np.int64)      # all decisions (bots too): the game length
        self.length = np.zeros(n, np.int64)
        self.next_seat = np.zeros(n, np.int64)
        self.owners = np.zeros((n, 4), np.int8)
        self.heroes = np.zeros((n, 4), np.int8)
        self.kind = np.zeros(n, np.int8)
        self.recent = np.zeros((n, 200), np.int8)
        self.models: dict[int, object] = {}
        self.versions: dict[int, int] = {}
        self._thread = None
        self._result = None
        self._slot_weights = None
        self.rejected = self.capped = 0
        for e in range(n):
            self._new_game(e)

    # --- policies -------------------------------------------------------------------------------------------------
    def set_policy(self, slot: int, config: dict, tensors: dict, version: int = 0) -> None:
        import torch
        from model import Policy
        m = Policy(**config)
        m.load_state_dict({k: torch.from_numpy(np.asarray(v, np.float32)) for k, v in tensors.items()})
        self.models[slot] = m.eval()
        self.versions[slot] = version

    def drop_policy(self, slot: int) -> None:
        self.models.pop(slot, None)

    # --- games ----------------------------------------------------------------------------------------------------
    def _new_game(self, e):
        self.game[e] += 1
        self.fame[e] = 0
        self.t[e] = 0
        self.steps[e] = 0
        self.length[e] = self.rng.integers(self.game_length * 3 // 4, self.game_length * 5 // 4)
        self.next_seat[e] = self.rng.integers(4)
        self.heroes[e] = self.rng.permutation(len(self.HEROES))[:4]
        self.recent[e] = -1
        self.looping[e] = False
        self.frozen[e] = self.rng.integers(4) if self.rng.random() < self.freeze_prob else -1
        own = np.full(4, -1, np.int8)
        if self.is_bot[e]:
            own[:] = -2
            own[self.rng.permutation(4)[:self.bot_agent_seats]] = -1
            self.kind[e] = 2
        else:
            pool = [s for s in self.models if s >= 1]
            self.kind[e] = 0
            if pool and self.rng.random() < self.pool_prob:
                w = self._slot_weights or {}
                p = np.array([max(0.0, float(w.get(s, 1.0))) for s in pool])
                p = p / p.sum() if p.sum() > 0 else np.full(len(pool), 1 / len(pool))
                slot = int(self.rng.choice(pool, p=p))
                own[self.rng.permutation(4)[:self.rng.integers(1, 4)]] = slot
                self.kind[e] = 1
        self.owners[e] = own

    def _decisions(self):
        """New legal lists for every env: k, actions [N, K, A], state [N, S], quality [N, K]."""
        n, A = self.num_envs, self.action_dim
        k = self.rng.choice([2, 2, 3, 4, 5, 6, 8, 12, 20, 40], size=n)
        k[self.rng.random(n) < 0.002] = 300
        k = np.minimum(k, self.max_actions)
        K = int(k.max())
        act = self.rng.uniform(-1, 1, size=(n, K, A)).astype(np.float32)
        act[:, :, 4] = 0
        loop = (self.rng.random(n) < self.loop_share) | self.looping
        stuck = (self.frozen == self.next_seat) & (self.steps * 2 > self.length)
        k[stuck] = 1
        loop |= stuck
        act[loop, 0, 4] = 1.0
        mask = np.arange(K)[None, :] < k[:, None]
        act[~mask] = 0
        q = act[:, :, :4] @ self.w
        seat = self.next_seat
        st = self.rng.uniform(-1, 1, size=(n, self.state_dim)).astype(np.float32)
        rel = self.fame - self.fame.mean(1, keepdims=True)
        st[:, :4] = np.take_along_axis(rel, (seat[:, None] + np.arange(4)[None]) % 4, 1) / 50
        st[:, 4:8] = 0
        st[np.arange(n), 4 + seat] = 1
        st[:, 8] = self.steps / self.length
        return k, act, mask, st, q, seat

    def _choose(self, slot, st, act, k):
        import torch
        m = self.models[slot]
        n = len(k)
        K = act.shape[1]
        mask = np.arange(K)[None, :] < k[:, None]
        seg, pos = np.nonzero(mask)
        with torch.inference_mode():
            logits, v = m(torch.from_numpy(st), torch.from_numpy(act[seg, pos]), torch.from_numpy(seg), torch.from_numpy(pos), K)
            d = torch.distributions.Categorical(logits=logits)
            c = d.sample()
            return c.numpy(), d.log_prob(c).numpy(), v.numpy()

    def _play(self, want: int):
        import time
        t0 = time.time()
        n = self.num_envs
        rec = []           # per step: dict of arrays for the slot-0 decisions
        ends = []
        got, t_pol = 0, 0.0
        while got < want:
            k, act, mask, st, q, seat = self._decisions()
            owner = self.owners[np.arange(n), seat]
            choice = np.zeros(n, np.int64)
            logp = np.zeros(n, np.float32)
            value = np.zeros(n, np.float32)
            for o in np.unique(owner):
                rows = np.nonzero(owner == o)[0]
                if o == -2:
                    a = (self.rng.random(len(rows)) * k[rows]).astype(int)
                    b = (self.rng.random(len(rows)) * k[rows]).astype(int)
                    qa, qb = q[rows, a], q[rows, b]
                    choice[rows] = np.where(qa >= qb, a, b)
                    continue
                slot = 0 if o == -1 else int(o)
                if slot not in self.models:
                    slot = 0
                t1 = time.time()
                c, lp, v = self._choose(slot, st[rows], act[rows], k[rows])
                t_pol += time.time() - t1
                choice[rows], logp[rows], value[rows] = c, lp, v
            cur = np.nonzero((owner == -1) & (k > 1))[0]
            if len(cur):
                seg, pos = np.nonzero(mask[cur])
                rec.append(dict(env=cur.astype(np.int32), game=self.game[cur].astype(np.int32), seat=seat[cur].astype(np.int8),
                                state=st[cur], n_legal=k[cur].astype(np.int32), actions=act[cur][seg, pos],
                                action=choice[cur].astype(np.int32), logp=logp[cur], value=value[cur],
                                fame=self.fame[cur].copy(), version=np.full(len(cur), self.versions.get(0, 0), np.int32)))
                got += len(cur)
            # Apply the choices.
            qq = q[np.arange(n), choice]
            better = (q < qq[:, None]) & mask
            gain = 2.0 * better.sum(1) / np.maximum(1, k - 1)
            looped = act[np.arange(n), choice, 4] > 0
            gain = np.where(looped, 0.0, gain)
            self.fame[np.arange(n), seat] += gain
            self.recent[:, :-1] = self.recent[:, 1:]
            self.recent[:, -1] = seat
            agent = owner != -2
            self.t += agent
            self.steps += 1
            self.next_seat = np.where(looped, seat, (seat + 1) % 4)
            self.looping = looped
            done = (self.steps >= self.length) & ~looped
            trunc = self.t >= self.max_decisions
            for e in np.nonzero(done | trunc)[0]:
                reason = 3 if trunc[e] and not done[e] else 1
                stall = -1
                if reason == 3:
                    r = self.recent[e][self.recent[e] >= 0]
                    stall = int(np.bincount(r, minlength=4).argmax())
                    self.capped += 1
                ends.append((e, self.game[e], reason, self.fame[e].copy(), self.owners[e].copy(), self.heroes[e].copy(),
                             self.t[e], stall, self.kind[e]))
                self._new_game(e)
        cat = lambda key, dt=None: np.concatenate([r[key] for r in rec]) if rec else np.zeros(0, dt)
        R = {key: cat(key) for key in ('env', 'game', 'seat', 'state', 'n_legal', 'actions', 'action', 'logp', 'value', 'fame', 'version')}
        G = len(ends)
        col = lambda i, dt: np.array([x[i] for x in ends], dt) if G else np.zeros(0, dt)
        R.update(end_env=col(0, np.int32), end_game=col(1, np.int32), end_reason=col(2, np.int8),
                 final_fame=col(3, np.float32).reshape(G, 4), owners=col(4, np.int8).reshape(G, 4),
                 heroes=col(5, np.int8).reshape(G, 4), end_decisions=col(6, np.int32), stall_seat=col(7, np.int8), kind=col(8, np.int8))
        wall = time.time() - t0
        R['info'] = dict(worker_busy=1.0, policy_share=round(t_pol / max(wall, 1e-9), 3), rejected=self.rejected, capped=self.capped,
                         seconds=round(wall, 3))
        return SimpleNamespace(**R)

    def rollout_async(self, decisions: int, slot_weights: dict | None = None) -> None:
        assert self._thread is None, 'rollout already running'
        self._slot_weights = slot_weights
        def run():
            try:
                self._result = self._play(decisions)
            except BaseException as err:  # noqa: BLE001
                self._result = err
        self._thread = self._threading.Thread(target=run, daemon=True)
        self._thread.start()

    def rollout_wait(self):
        self._thread.join()
        self._thread = None
        r, self._result = self._result, None
        if isinstance(r, BaseException):
            raise r
        return r

    def stats(self) -> dict:
        return dict(capped=self.capped, rejected=self.rejected)

    def close(self) -> None:
        if self._thread is not None:
            self._thread.join()
            self._thread = None
