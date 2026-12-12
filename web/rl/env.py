"""Vectorized Stormy Seas environments for PyTorch training (see rl/SPEC.md, rl/protocol.md).

VecEnv starts n_workers Node processes (node rl/worker.ts, cwd web; Node strips the types). Each holds
envs_per_worker games. A step sends every worker its choices first, then reads every reply, so the
workers run in parallel. Replies are binary frames read straight into preallocated numpy buffers.

Batch arrays are reused: a Batch stays valid until two more reset()/step() calls (double buffering).
Copy what you keep longer (for example in a rollout buffer).
"""
from __future__ import annotations

import json
import os
import queue
import socket
import struct
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

import numpy as np

WEB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CMD_INIT, CMD_RESET, CMD_STEP, CMD_CLOSE, CMD_STATS = 1, 2, 3, 4, 5
END_NONE, END_COMPLETE, END_STALLED, END_TRUNCATED = 0, 1, 2, 3


@dataclass
class Batch:
    state: np.ndarray        # float32[N, state_dim], seen by the deciding seat (seats relative to it)
    actions: np.ndarray      # float32[N, max_actions, action_dim], zero padded
    mask: np.ndarray         # bool[N, max_actions]
    seat: np.ndarray         # int64[N], absolute seat index (0..3) that decides now
    fame: np.ndarray         # float32[N, 4], current fame by absolute seat (true fame, Helen included)
    done: np.ndarray         # bool[N], the previous game ended at this step; state is already a new game
    final_fame: np.ndarray   # float32[N, 4], final fame of the ended game (valid where done)
    agent_mask: np.ndarray   # bool[N, 4], agent-controlled seats (of the ended game where done)
    n_legal: np.ndarray      # int64[N], legal actions kept (<= max_actions)
    end_reason: np.ndarray   # int8[N], where done: 1 complete, 2 stalled, 3 truncated (fame as it was)
    game_index: np.ndarray   # int64[N], game number of the env (counts from 0)
    heroes: np.ndarray       # int8[N, 4], where done: hero of each seat in the ended game, index into VecEnv.hero_names (-1 unknown)


def _batch(n: int, sd: int, ad: int, ma: int) -> Batch:
    return Batch(
        state=np.zeros((n, sd), np.float32), actions=np.zeros((n, ma, ad), np.float32), mask=np.zeros((n, ma), bool),
        seat=np.zeros(n, np.int64), fame=np.zeros((n, 4), np.float32), done=np.zeros(n, bool),
        final_fame=np.zeros((n, 4), np.float32), agent_mask=np.zeros((n, 4), bool), n_legal=np.zeros(n, np.int64),
        end_reason=np.zeros(n, np.int8), game_index=np.zeros(n, np.int64), heroes=np.full((n, 4), -1, np.int8))


SOCKET_BUFFER = 4 << 20


class _Worker:
    def __init__(self, index: int, cfg: dict, node: str, log, nonblocking: bool = False):
        # A socket pair, not pipes: its large buffers let a worker write a whole reply without waiting for
        # this process to read (macOS pipes hold 16-64 KB, and draining them in turn serialized the workers).
        ours, theirs = socket.socketpair(socket.AF_UNIX, socket.SOCK_STREAM)
        for s in (ours, theirs):
            for opt in (socket.SO_SNDBUF, socket.SO_RCVBUF):
                try:
                    s.setsockopt(socket.SOL_SOCKET, opt, SOCKET_BUFFER)
                except OSError:
                    pass
        if nonblocking:  # actor workers poll for commands while they play ahead (the flag is on the shared open file)
            theirs.setblocking(False)
        # The worker reads and writes frames on this inherited descriptor (RL_FD). Node leaves it blocking,
        # where it would make its own stdin and stdout non-blocking.
        self.proc = subprocess.Popen([node, 'rl/worker.ts'], cwd=WEB, stdin=subprocess.DEVNULL,
                                     stdout=log if log is not None else sys.stderr, stderr=log,
                                     pass_fds=(theirs.fileno(),), env={**os.environ, 'RL_FD': str(theirs.fileno())})
        theirs.close()
        self.sock = ours
        self.k = cfg['envs']
        self.head = bytearray(4)
        self._send(bytes([CMD_INIT]) + json.dumps(cfg).encode())
        self.info = json.loads(self._read_small())

    def _send(self, payload: bytes):
        self.sock.sendall(struct.pack('<I', len(payload)) + payload)

    def _read_into(self, mv: memoryview):
        got, n = 0, len(mv)
        while got < n:
            r = self.sock.recv_into(mv[got:])
            if not r:
                raise RuntimeError(f'rl worker exited (code {self.proc.poll()})')
            got += r

    def _read_small(self) -> bytes:
        self._read_into(memoryview(self.head))
        body = bytearray(struct.unpack('<I', self.head)[0])
        self._read_into(memoryview(body))
        return bytes(body)

    def setup(self, sd: int, ad: int, ma: int, meta: int):
        k = self.k
        self.fixed = k * meta * 4 + 2 * k * 16 + k * sd * 4
        self.buf = bytearray(self.fixed + k * ma * ad * 4)
        self.mv = memoryview(self.buf)
        self.meta = np.frombuffer(self.buf, np.int32, k * meta, 0).reshape(k, meta)
        self.fame = np.frombuffer(self.buf, np.float32, k * 4, k * meta * 4).reshape(k, 4)
        self.final = np.frombuffer(self.buf, np.float32, k * 4, k * meta * 4 + k * 16).reshape(k, 4)
        self.state = np.frombuffer(self.buf, np.float32, k * sd, k * meta * 4 + 2 * k * 16).reshape(k, sd)
        self.actions = np.frombuffer(self.buf, np.float32, k * ma * ad, self.fixed).reshape(k * ma, ad)

    def read_batch(self):
        self._read_into(memoryview(self.head))
        n = struct.unpack('<I', self.head)[0]
        if n > len(self.buf):
            raise RuntimeError(f'rl worker frame too large: {n}')
        self._read_into(self.mv[:n])


class VecEnv:
    def __init__(self, n_workers: int = 16, envs_per_worker: int = 8, seed: int = 0,
                 agent_seats: str | list[int] = 'all', bot_difficulty: int = 4, max_actions: int = 256,
                 max_decisions: int = 4000, max_steps: int = 40000, node: str = 'node', log=None):
        """log: where worker stderr goes (None: this process's stderr; subprocess.DEVNULL to hide)."""
        self.n_workers, self.k = n_workers, envs_per_worker
        self.num_envs = n_workers * envs_per_worker
        self.max_actions = max_actions
        seats = 'all' if agent_seats == 'all' else [int(s) for s in agent_seats]
        self.workers: list[_Worker] = []
        for w in range(n_workers):
            cfg = dict(envs=envs_per_worker, seed=seed, envOffset=w * envs_per_worker, numEnvs=self.num_envs,
                       agentSeats=seats, botDifficulty=bot_difficulty, maxActions=max_actions,
                       maxDecisions=max_decisions, maxSteps=max_steps)
            self.workers.append(_Worker(w, cfg, node, log))
        info = self.workers[0].info
        self.state_dim, self.action_dim, self.meta = info['stateDim'], info['actionDim'], info['meta']
        self.action_types: list[str] = info['actionTypes']
        self.hero_names: list[str] = info.get('heroes', [])
        for wk in self.workers:
            wk.setup(self.state_dim, self.action_dim, max_actions, self.meta)
        self._batches = [_batch(self.num_envs, self.state_dim, self.action_dim, max_actions) for _ in range(2)]
        self._rows = [np.zeros(self.num_envs, np.int64) for _ in range(2)]  # rows written last time, per buffer
        self._flip = 0
        self._step_head = bytes([CMD_STEP, 0, 0, 0])
        self._frame_len = struct.pack('<I', 4 + 4 * envs_per_worker)
        self._choices = np.zeros(self.num_envs, np.int32)

    def _collect(self) -> Batch:
        self._flip ^= 1
        b, rows = self._batches[self._flip], self._rows[self._flip]
        k = self.k
        for w, wk in enumerate(self.workers):
            wk.read_batch()
            lo, hi = w * k, (w + 1) * k
            meta = wk.meta
            np.copyto(b.state[lo:hi], wk.state)
            np.copyto(b.fame[lo:hi], wk.fame)
            np.copyto(b.final_fame[lo:hi], wk.final)
            b.seat[lo:hi] = meta[:, 0]
            b.n_legal[lo:hi] = meta[:, 1]
            b.done[lo:hi] = meta[:, 2] != 0
            b.end_reason[lo:hi] = meta[:, 3]
            bits = meta[:, 5]
            for s in range(4):
                b.agent_mask[lo:hi, s] = (bits >> s) & 1
            b.game_index[lo:hi] = meta[:, 6]
            if self.meta > 9:
                packed = meta[:, 9]
                for s in range(4):
                    b.heroes[lo:hi, s] = ((packed >> (4 * s)) & 15) - 1
            off = 0
            for j in range(k):
                i, n, prev = lo + j, int(meta[j, 1]), int(rows[lo + j])
                b.actions[i, :n] = wk.actions[off:off + n]
                if prev > n:
                    b.actions[i, n:prev] = 0
                    b.mask[i, n:prev] = False
                b.mask[i, :n] = True
                rows[i] = n
                off += n
        return b

    def reset(self) -> Batch:
        for wk in self.workers:
            wk._send(bytes([CMD_RESET]))
        return self._collect()

    def step(self, choices: np.ndarray) -> Batch:
        c = self._choices
        c[:] = choices
        k = self.k
        for w, wk in enumerate(self.workers):
            wk.sock.sendall(self._frame_len + self._step_head + c[w * k:(w + 1) * k].tobytes())
        return self._collect()

    def stats(self) -> dict:
        """Counters summed over workers: games, complete, stalled, truncated, decisions, capped, gameMs, encodeMs..."""
        for wk in self.workers:
            wk._send(bytes([CMD_STATS]))
        total: dict = {}
        for wk in self.workers:
            for key, value in json.loads(wk._read_small()).items():
                total[key] = total.get(key, 0) + value
        return total

    def close(self):
        for wk in self.workers:
            try:
                wk._send(bytes([CMD_CLOSE]))
                wk.sock.close()
            except (BrokenPipeError, OSError):
                pass
        for wk in self.workers:
            try:
                wk.proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                wk.proc.kill()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


# ---------- Version 2: actor workers (the workers hold the policy and play alone) ----------
CMD_SET_POLICY, CMD_DROP_POLICY, CMD_ROLLOUT = 6, 7, 8
ROLLOUT_HEADER = 8


@dataclass
class Rollout:
    """Recorded decisions of slot-0 seats (D), their action rows (M = sum of n_legal) and ended games (G). See SPEC.md."""
    env: np.ndarray            # int32[D] global env index
    game: np.ndarray           # int32[D] game number in that env (from 0)
    seat: np.ndarray           # int8[D] absolute seat that decided
    state: np.ndarray          # float32[D, state_dim]
    n_legal: np.ndarray        # int32[D]
    actions: np.ndarray        # float32[M, action_dim], rows of decision 0, then decision 1, ...
    action: np.ndarray         # int32[D] index of the played action in the decision's rows
    logp: np.ndarray           # float32[D] log probability of that action (temperature 1)
    value: np.ndarray          # float32[D] value output of the policy that chose
    fame: np.ndarray           # float32[D, 4] true fame of the 4 absolute seats at the decision (reward only)
    version: np.ndarray        # int32[D] version of the slot-0 policy that decided
    end_env: np.ndarray        # int32[G]
    end_game: np.ndarray       # int32[G]
    end_reason: np.ndarray     # int8[G] 1 complete, 2 stalled, 3 truncated
    final_fame: np.ndarray     # float32[G, 4]
    owners: np.ndarray         # int8[G, 4] -1 current policy, -2 built-in bot, k >= 1 pool slot k
    heroes: np.ndarray         # int8[G, 4] index into hero_names, -1 unknown
    end_decisions: np.ndarray  # int32[G] agent decisions in the game (all slots)
    stall_seat: np.ndarray     # int8[G] truncated game: seat with the most of the last 200 decisions; else -1
    kind: np.ndarray           # int8[G] 0 self-play, 1 self-play with pool opponents, 2 bot game
    info: dict                 # worker_busy, policy_share, rejected, capped, ... (see ActorPool.rollout_wait)

    @property
    def offsets(self) -> np.ndarray:
        """int64[D + 1]: rows of decision i are actions[offsets[i]:offsets[i + 1]]."""
        return np.concatenate([[0], np.cumsum(self.n_legal, dtype=np.int64)])


_ROLLOUT_COLUMNS = [  # (name, dtype on the wire, per-row count key, width, output dtype)
    ('env', np.int32, 'D', 1, np.int32), ('game', np.int32, 'D', 1, np.int32), ('seat', np.int32, 'D', 1, np.int8),
    ('n_legal', np.int32, 'D', 1, np.int32), ('action', np.int32, 'D', 1, np.int32), ('version', np.int32, 'D', 1, np.int32),
    ('logp', np.float32, 'D', 1, np.float32), ('value', np.float32, 'D', 1, np.float32), ('fame', np.float32, 'D', 4, np.float32),
    ('state', np.float32, 'D', 'S', np.float32), ('actions', np.float32, 'M', 'A', np.float32),
    ('end_env', np.int32, 'G', 1, np.int32), ('end_game', np.int32, 'G', 1, np.int32), ('end_reason', np.int32, 'G', 1, np.int8),
    ('end_decisions', np.int32, 'G', 1, np.int32), ('stall_seat', np.int32, 'G', 1, np.int8), ('kind', np.int32, 'G', 1, np.int8),
    ('owners', np.int32, 'G', 4, np.int8), ('heroes', np.int32, 'G', 4, np.int8), ('final_fame', np.float32, 'G', 4, np.float32),
]


def _parse_rollout(buf: memoryview) -> tuple[dict, dict]:
    head = np.frombuffer(buf, np.int32, ROLLOUT_HEADER, 0)
    sizes = dict(D=int(head[0]), M=int(head[1]), G=int(head[2]), S=int(head[3]), A=int(head[4]))
    off, cols = ROLLOUT_HEADER * 4, {}
    for name, dt, rows, width, _ in _ROLLOUT_COLUMNS:
        w = sizes[width] if isinstance(width, str) else width
        n = sizes[rows] * w
        a = np.frombuffer(buf, dt, n, off)
        cols[name] = a.reshape(-1, w) if w > 1 else a
        off += n * 4
    info = json.loads(bytes(buf[off:off + int(head[5])])) if head[5] else {}
    return cols, info


def pack_policy(config: dict, tensors: dict, update=None, env=None) -> bytes:
    """Binary policy for the workers (policy.ts policyFromBinary): u32 header length, JSON header, pad to 4, float32 data."""
    names = list(tensors)
    arrays = [np.ascontiguousarray(np.asarray(tensors[k].detach().cpu().numpy() if hasattr(tensors[k], 'detach') else tensors[k],
                                              dtype='<f4')) for k in names]
    head = dict(config={k: int(v) for k, v in config.items()}, tensors=[dict(name=k, shape=list(a.shape)) for k, a in zip(names, arrays)])
    if update is not None:
        head['update'] = update
    if env is not None:
        head['env'] = env
    hb = json.dumps(head).encode()
    pad = (-(4 + len(hb))) % 4
    return b''.join([struct.pack('<I', len(hb)), hb, b'\0' * pad] + [a.tobytes() for a in arrays])


class ActorPool:
    """Actor workers (SPEC.md "Version 2"): each Node worker holds the policy weights of every slot, plays its games
    alone with the TypeScript forward pass and returns whole trajectories.

    Loop: r = pool.rollout_wait(); pool.set_policy(0, ...); pool.rollout_async(n); train on r.
    set_policy and drop_policy may be sent while a rollout runs: the workers apply them after it.
    """

    def __init__(self, n_workers: int = 14, envs_per_worker: int = 16, seed: int = 0, bot_share: float = 0.25,
                 bot_agent_seats: int = 1, bot_difficulty: int = 4, pool_prob: float = 0.3, max_actions: int = 256,
                 max_decisions: int = 2000, max_steps: int = 40000, log=None, node: str = 'node', work_ahead: bool = True,
                 bot_difficulties: list[int] | None = None):
        """log: where worker stderr goes (None: this process's stderr; subprocess.DEVNULL to hide).
        work_ahead: between a reply and the next rollout command a worker plays on (up to one quota) with the policies it
        holds then; those decisions go into the next rollout (info['ahead'] counts them; version tells their policy).
        Set False for exact replays: then the games depend only on the seed, the weights and the rollout calls."""
        if not 1 <= bot_agent_seats <= 4:
            raise ValueError('bot_agent_seats must be 1 to 4')
        self.n_workers, self.k = n_workers, envs_per_worker
        self.num_envs = n_workers * envs_per_worker
        self.max_actions = max_actions
        self.workers: list[_Worker] = []
        try:
            for w in range(n_workers):
                cfg = dict(mode='actor', envs=envs_per_worker, seed=seed, envOffset=w * envs_per_worker, numEnvs=self.num_envs,
                           botShare=bot_share, botAgentSeats=bot_agent_seats, botDifficulty=bot_difficulty, poolProb=pool_prob,
                           maxActions=max_actions, maxDecisions=max_decisions, maxSteps=max_steps, workAhead=work_ahead)
                if bot_difficulties:
                    cfg['botDifficulties'] = list(bot_difficulties)
                self.workers.append(_Worker(w, cfg, node, log, nonblocking=work_ahead))
        except Exception:
            self.close()
            raise
        info = self.workers[0].info
        self.state_dim, self.action_dim = info['stateDim'], info['actionDim']
        self.action_types: list[str] = info['actionTypes']
        self.hero_names: list[str] = info.get('heroes', [])
        self.slots: dict[int, int] = {}        # loaded slot -> version
        self._pool = ThreadPoolExecutor(max_workers=n_workers, thread_name_prefix='rl-actor')
        self._futures = None
        self._t_send = 0.0
        self._bufs = [bytearray(1 << 20) for _ in range(n_workers)]
        self._totals = dict(busy=0.0, wait=0.0)
        # One writer thread per worker: a 22 MB policy frame waits in the queue until the worker reads it (after its
        # running rollout), so set_policy never blocks the trainer. Frames keep their order per worker.
        self._outq = [queue.Queue() for _ in range(n_workers)]
        self._writers = [threading.Thread(target=self._writer, args=(i,), daemon=True, name=f'rl-writer-{i}') for i in range(n_workers)]
        self._write_error: BaseException | None = None
        for t in self._writers:
            t.start()

    def _writer(self, i: int) -> None:
        q, wk = self._outq[i], self.workers[i]
        while True:
            frame = q.get()
            try:
                if frame is None:
                    return
                if self._write_error is None:
                    wk.sock.sendall(frame)
            except BaseException as e:  # noqa: BLE001 - reported by the next call
                self._write_error = e
            finally:
                q.task_done()

    def _post(self, frame: bytes) -> None:
        if self._write_error is not None:
            raise RuntimeError(f'rl worker write failed: {self._write_error!r}')
        for q in self._outq:
            q.put(frame)

    def _flush(self) -> None:
        for q in getattr(self, '_outq', []):
            q.join()
        if getattr(self, '_write_error', None) is not None:
            raise RuntimeError(f'rl worker write failed: {self._write_error!r}')

    # -- policies --
    def set_policy(self, slot: int, config: dict, tensors: dict, version: int = 0) -> None:
        """Load weights into a slot of every worker. slot 0: the current policy (recorded); 1..: pool opponents.
        tensors: state_dict names -> float32 arrays (torch tensors work too). Packed once, sent to all workers."""
        if config.get('state_dim', self.state_dim) != self.state_dim or config.get('action_dim', self.action_dim) != self.action_dim:
            raise ValueError(f'policy dims {config.get("state_dim")}/{config.get("action_dim")} do not match the encoder {self.state_dim}/{self.action_dim}')
        body = pack_policy(config, tensors)
        frame = struct.pack('<I', 12 + len(body)) + struct.pack('<BxxxII', CMD_SET_POLICY, slot, version) + body
        self._post(frame)
        self.slots[slot] = version

    def drop_policy(self, slot: int) -> None:
        """Unload a slot. Games that already use a dropped pool slot play its seats with slot 0 (not recorded)."""
        frame = struct.pack('<I', 8) + struct.pack('<BxxxI', CMD_DROP_POLICY, slot)
        self._post(frame)
        self.slots.pop(slot, None)

    # -- rollouts --
    def rollout_async(self, decisions: int, slot_weights: dict[int, float] | None = None) -> None:
        """Every worker plays on until it has ceil(decisions / n_workers) recorded decisions, then replies.
        slot_weights: chance of each pool slot when a game gets a pool opponent (default: equal over loaded slots)."""
        if self._futures is not None:
            raise RuntimeError('rollout_async: a rollout is running; call rollout_wait first')
        if 0 not in self.slots:
            raise RuntimeError('rollout_async: set_policy(0, ...) first')
        quota = max(1, -(-int(decisions) // self.n_workers))
        weights = []
        if slot_weights:
            weights = [0.0] * (max(slot_weights) + 1)
            for s, w in slot_weights.items():
                weights[s] = float(w)
        body = struct.pack('<BxxxII', CMD_ROLLOUT, quota, len(weights)) + np.asarray(weights, '<f4').tobytes()
        frame = struct.pack('<I', len(body)) + body
        self._t_send = time.perf_counter()
        self._post(frame)
        # One reader per worker: a slow worker does not hold up reading the others, and the workers never block on a full socket.
        self._futures = [self._pool.submit(self._read_reply, i) for i in range(self.n_workers)]

    def _read_reply(self, i: int):
        wk = self.workers[i]
        wk._read_into(memoryview(wk.head))
        n = struct.unpack('<I', wk.head)[0]
        if len(self._bufs[i]) < n:
            self._bufs[i] = bytearray(max(n, 2 * len(self._bufs[i])))
        mv = memoryview(self._bufs[i])[:n]
        wk._read_into(mv)
        return mv, time.perf_counter()

    def rollout_wait(self) -> Rollout:
        """Wait for every worker's reply and join them into one Rollout (decisions grouped by worker, each env in play order).
        info: worker_busy (share of the workers' wall time spent playing, summed over workers), policy_share (share of
        that time in the forward pass), encode_share, wall_s, decisions_per_s, games, rejected, capped, ..."""
        if self._futures is None:
            raise RuntimeError('rollout_wait: no rollout running')
        futures, self._futures = self._futures, None
        replies = [f.result() for f in futures]
        t_end = time.perf_counter()
        parsed = [_parse_rollout(mv) for mv, _ in replies]
        out = {}
        for name, _, _, _, odt in _ROLLOUT_COLUMNS:
            parts = [cols[name] for cols, _ in parsed]
            out[name] = np.concatenate(parts).astype(odt, copy=False) if len(parts) > 1 else np.array(parts[0], dtype=odt)
        infos = [info for _, info in parsed]
        info: dict = {}
        for inf in infos:
            for key, value in inf.items():
                if isinstance(value, (int, float)):
                    info[key] = info.get(key, 0) + value
        busy, wait = info.get('busyMs', 0.0), info.get('waitMs', 0.0)
        wall = t_end - self._t_send
        info.update(
            worker_busy=round(busy / (busy + wait), 4) if busy + wait else None,
            policy_share=round(info.get('forwardMs', 0) / busy, 4) if busy else None,
            encode_share=round(info.get('encodeMs', 0) / busy, 4) if busy else None,
            wall_s=round(wall, 4), decisions_per_s=round(len(out['env']) / wall, 1) if wall else None,
            reply_spread_s=round(max(t for _, t in replies) - min(t for _, t in replies), 4),
            join_s=round(time.perf_counter() - t_end, 4),
            worker_busy_each=[round(i['busyMs'] / (i['busyMs'] + i['waitMs']), 3) if i.get('busyMs', 0) + i.get('waitMs', 0) else None for i in infos])
        self._totals['busy'] += busy
        self._totals['wait'] += wait
        return Rollout(info=info, **out)

    def stats(self) -> dict:
        """Counters summed over workers since the start (games, complete, stalled, truncated, decisions, recorded, rejected,
        capped, busyMs, waitMs, forwardMs, ...). During a rollout it waits for the replies first; rollout_wait still returns them."""
        if self._futures is not None:
            for f in self._futures:
                f.result()
        self._flush()
        for wk in self.workers:
            wk._send(bytes([CMD_STATS]))
        total: dict = {}
        for wk in self.workers:
            for key, value in json.loads(wk._read_small()).items():
                total[key] = total.get(key, 0) + value
        b, w = self._totals['busy'], self._totals['wait']
        total['worker_busy'] = round(b / (b + w), 4) if b + w else None
        return total

    def close(self) -> None:
        if getattr(self, '_futures', None) is not None:
            for f in self._futures:
                f.cancel()
        for q in getattr(self, '_outq', []):
            q.put(None)
        for t in getattr(self, '_writers', []):
            t.join(timeout=10)
        for wk in self.workers:
            try:
                wk._send(bytes([CMD_CLOSE]))
                wk.sock.shutdown(socket.SHUT_RDWR)
                wk.sock.close()
            except (BrokenPipeError, OSError):
                pass
        for wk in self.workers:
            try:
                wk.proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                wk.proc.kill()
        if hasattr(self, '_pool'):
            self._pool.shutdown(wait=False, cancel_futures=True)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


def load_weights(path: str | None, hidden: int = 256, emb: int = 128, layers: int = 2, seed: int = 0, state_dim: int = 0, action_dim: int = 0):
    """(config, tensors as float32 arrays): from a checkpoint .pt (its 'model' and 'config'), or random weights of model.py."""
    import torch
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from model import Policy
    if path:
        ck = torch.load(path, map_location='cpu', weights_only=False)
        config, sd = ck['config'], ck['model']
    else:
        torch.manual_seed(seed)
        config = dict(state_dim=state_dim, action_dim=action_dim, hidden=hidden, emb=emb, layers=layers)
        sd = Policy(**config).state_dict()
    return config, {k: v.detach().cpu().float().numpy() for k, v in sd.items()}


def actor_benchmark(n_workers: int, envs_per_worker: int = 16, seconds: float = 30.0, decisions: int = 8192, weights: str | None = None,
                    hidden: int = 256, emb: int = 128, layers: int = 2, seed: int = 0, bot_share: float = 0.25, pool_prob: float = 0.0,
                    max_decisions: int = 2000, work_ahead: bool = True):
    """Back-to-back rollouts (rollout_async right after rollout_wait, as the trainer does); the first rollout is warm-up."""
    pool = ActorPool(n_workers=n_workers, envs_per_worker=envs_per_worker, seed=seed, bot_share=bot_share, pool_prob=pool_prob,
                     max_decisions=max_decisions, log=subprocess.DEVNULL, work_ahead=work_ahead)
    try:
        config, tensors = load_weights(weights, hidden, emb, layers, seed, pool.state_dim, pool.action_dim)
        pool.set_policy(0, config, tensors, 1)
        if pool_prob > 0:
            pool.set_policy(1, config, tensors, 0)
        pool.rollout_async(decisions)
        pool.rollout_wait()
        pool.rollout_async(decisions)
        t0, dec, games, rows, busy, wait, fwd, enc, n = time.perf_counter(), 0, 0, 0, 0.0, 0.0, 0.0, 0.0, 0
        while True:
            r = pool.rollout_wait()
            done = time.perf_counter() - t0 >= seconds
            if not done:
                pool.rollout_async(decisions)
            dec += len(r.env); games += len(r.end_env); rows += len(r.actions); n += 1
            busy += r.info['busyMs']; wait += r.info['waitMs']; fwd += r.info['forwardMs']; enc += r.info['encodeMs']
            if done:
                break
        dt = time.perf_counter() - t0
        st = pool.stats()
    finally:
        pool.close()
    return dict(mode='actor', n_workers=n_workers, envs=pool.num_envs, net=f"{config['hidden']}x{config['layers']}/{config['emb']}",
                weights=os.path.basename(weights) if weights else 'random', rollouts=n, seconds=round(dt, 1),
                decisions_per_s=round(dec / dt), games_per_s=round(games / dt, 2), rows_per_decision=round(rows / max(dec, 1), 2),
                worker_busy=round(busy / (busy + wait), 3), policy_share=round(fwd / busy, 3), encode_share=round(enc / busy, 3),
                all_decisions=st['decisions'], recorded=st['recorded'], truncated=st['truncated'], stalled=st['stalled'],
                rejected=st['rejected'], capped=st['capped'], errors=st['errors'], ahead=st.get('ahead'), work_ahead=work_ahead)


def random_choices(batch: Batch, rng: np.random.Generator) -> np.ndarray:
    return (rng.random(len(batch.n_legal)) * batch.n_legal).astype(np.int64)


def benchmark(n_workers: int, envs_per_worker: int = 8, seconds: float = 20.0, agent_seats='all', seed: int = 0):
    rng = np.random.default_rng(seed)
    env = VecEnv(n_workers=n_workers, envs_per_worker=envs_per_worker, seed=seed, agent_seats=agent_seats, log=subprocess.DEVNULL)
    try:
        b = env.reset()
        t0, steps, games = time.perf_counter(), 0, 0
        py = 0.0
        while time.perf_counter() - t0 < seconds:
            ch = random_choices(b, rng)
            t1 = time.perf_counter()
            b = env.step(ch)
            steps += 1
            games += int(b.done.sum())
        dt = time.perf_counter() - t0
        st = env.stats()
    finally:
        env.close()
    decisions = steps * env.num_envs
    work = st['gameMs'] + st['encodeMs']
    return dict(n_workers=n_workers, envs=env.num_envs, seconds=round(dt, 1), decisions_per_s=round(decisions / dt),
                games_per_s=round(games / dt, 2), games=games, stalled=st['stalled'], truncated=st['truncated'],
                capped=st['capped'], encode_share=round(st['encodeMs'] / work, 4) if work else None,
                worker_busy=round(work / 1000 / dt / n_workers, 3))


if __name__ == '__main__':
    import argparse
    ap = argparse.ArgumentParser(description='Benchmarks. Default: VecEnv (version 1) with random legal choices. '
                                             '--actor: ActorPool (version 2), the workers run the policy.')
    ap.add_argument('--actor', action='store_true', help='benchmark ActorPool instead of VecEnv')
    ap.add_argument('--workers', type=int, nargs='*', default=None, help='worker counts (default 1 8 16; --actor: 4 8 14)')
    ap.add_argument('--envs-per-worker', type=int, default=None, help='default 8 (VecEnv), 16 (--actor)')
    ap.add_argument('--seconds', type=float, default=20.0)
    ap.add_argument('--agent-seats', default='all', help="VecEnv: 'all' or comma list such as 0 or 0,2")
    ap.add_argument('--decisions', type=int, default=8192, help='--actor: recorded decisions per rollout')
    ap.add_argument('--weights', default=None, help='--actor: checkpoint .pt (its model and config); default random weights')
    ap.add_argument('--net', nargs='*', default=['256x2/128'], help='--actor, random weights: sizes HIDDENxLAYERS/EMB')
    ap.add_argument('--bot-share', type=float, default=0.25)
    ap.add_argument('--pool-prob', type=float, default=0.0)
    ap.add_argument('--max-decisions', type=int, default=2000)
    ap.add_argument('--no-work-ahead', action='store_true', help='--actor: workers wait for each rollout command')
    a = ap.parse_args()
    if a.actor:
        for n in a.workers or [4, 8, 14]:
            for net in ([None] if a.weights else a.net):
                h, l, e = (256, 2, 128)
                if net:
                    hl, e = net.split('/')
                    h, l = map(int, hl.split('x'))
                    e = int(e)
                print(json.dumps(actor_benchmark(n, a.envs_per_worker or 16, a.seconds, a.decisions, a.weights, h, int(e), l,
                                                 bot_share=a.bot_share, pool_prob=a.pool_prob, max_decisions=a.max_decisions,
                                                 work_ahead=not a.no_work_ahead)), flush=True)
    else:
        seats = 'all' if a.agent_seats == 'all' else [int(s) for s in a.agent_seats.split(',')]
        for n in a.workers or [1, 8, 16]:
            print(json.dumps(benchmark(n, a.envs_per_worker or 8, a.seconds, seats)), flush=True)
