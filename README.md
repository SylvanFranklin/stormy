<h1 align="center">Stormy Seas</h1>

<p align="center"><em>A tabletop voyage across the eastern Mediterranean in search of Helen</em></p>

<p align="center">
  <img src="web/public/assets/arrival.webp" width="900" alt="Crews ready their ships at a timber quay under a clear blue sky">
</p>

Choose **Odysseus, Menelaos, Talthybius, or Paris** and take command of a ship. You have four weeks each voyage to reach a palace. Do you press on through a storm, or make for a nearer harbor with enough time to repair your hull?

<p align="center">
  <img src="web/public/assets/storm-scene.webp" width="32%" alt="A lone sail disappears between towering waves">
  <img src="web/public/assets/harbor-arrival.webp" width="32%" alt="A ship approaches a palace above a turquoise harbor">
  <img src="web/public/assets/ship-repair.webp" width="32%" alt="Shipwrights fit planks to a hull on shore">
</p>

## At the palace

<img align="right" src="web/public/assets/helen-search.webp" width="29%" alt="Helen looks out between red palace columns">

The gifts you bring ashore can help you win an ally. Accept hospitality, try your hand at diplomacy, or sack the palace. Then consult the oracle, repair your ship, and pick up the trail of Helen.

The tabletop game and its playable web prototype share card data, illustrations, and layouts. The web game supports up to four players and includes bots.

<br clear="right">

## Play locally

With [Node.js](https://nodejs.org/) and [Bun](https://bun.sh/) installed, run these commands from the repository root.

```sh
cd web
bun install
bun run dev
```

Open the Vite address printed in the terminal. Host a game and share the invite link with players who can reach your server.

## Explore the game

| Directory | Contents |
| --- | --- |
| [Web game](web/) | Board, room server, bot simulations, and tests |
| [Print designs](typst/) | Typst layouts for cards, tokens, and player sheets |
| [Game data](data/) | Card text, gifts, and artwork mappings |
| [Export scripts](scripts/) | Tools for turning print designs into game assets |

The web game includes rendered assets. Rebuilding the print designs requires separately maintained source artwork.
