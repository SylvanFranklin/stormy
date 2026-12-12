"""Policy and value network over a variable set of legal actions.

state  -> state encoder MLP -> h (hidden)
action -> action encoder MLP -> a (emb), one per legal action
logit(state, action) = q(h) . a / sqrt(emb)  +  w . relu(p(h) + a) + b
value(state) = MLP(h): the deciding seat's (normalized) return, i.e. its final fame.

Actions are ragged: act[M, action_dim] holds the legal actions of all B states, seg[M] names the state of each
row and pos[M] its place in that state's legal list. policy.ts repeats this forward pass in TypeScript; keep the
two in step (export.py writes the weights by the names below).
"""
from __future__ import annotations

import math

import torch
from torch import nn


def mlp(sizes, last_act=False):
    layers = []
    for i in range(len(sizes) - 1):
        layers.append(nn.Linear(sizes[i], sizes[i + 1]))
        if i < len(sizes) - 2 or last_act:
            layers.append(nn.ReLU())
    return nn.Sequential(*layers)


class Policy(nn.Module):
    def __init__(self, state_dim: int, action_dim: int, hidden: int = 256, emb: int = 128, layers: int = 2):
        super().__init__()
        self.config = dict(state_dim=state_dim, action_dim=action_dim, hidden=hidden, emb=emb, layers=layers)
        self.state_net = mlp([state_dim] + [hidden] * layers, last_act=True)
        self.action_net = mlp([action_dim, emb, emb])
        self.query = nn.Linear(hidden, emb)
        self.join = nn.Linear(hidden, emb)
        self.score = nn.Linear(emb, 1)
        self.value_net = mlp([hidden, hidden, 1])
        self.scale = 1 / math.sqrt(emb)
        for m in self.modules():
            if isinstance(m, nn.Linear):
                nn.init.orthogonal_(m.weight, math.sqrt(2))
                nn.init.zeros_(m.bias)
        nn.init.orthogonal_(self.score.weight, 0.01)
        nn.init.orthogonal_(self.query.weight, 0.01)
        nn.init.orthogonal_(self.value_net[-1].weight, 1.0)

    def forward(self, state, act, seg, pos, k: int):
        """state[B,S], act[M,A], seg[M], pos[M] (long), k = longest legal list. Returns logits[B,k] (-inf padded), value[B]."""
        h = self.state_net(state)
        a = self.action_net(act)
        q = self.query(h)[seg]
        p = self.join(h)[seg]
        s = (q * a).sum(-1) * self.scale + self.score(torch.relu(p + a)).squeeze(-1)
        logits = torch.full((state.shape[0], k), float('-inf'), device=state.device, dtype=s.dtype)
        logits[seg, pos] = s
        return logits, self.value_net(h).squeeze(-1)

    def value(self, state):
        return self.value_net(self.state_net(state)).squeeze(-1)


def ragged(actions, mask):
    """Padded numpy actions[N,K,A] and mask[N,K] -> flat rows act[M,A], seg[M], pos[M], k."""
    import numpy as np
    seg, pos = np.nonzero(mask)
    k = int(pos.max()) + 1 if len(pos) else 1
    return actions[seg, pos], seg, pos, k
