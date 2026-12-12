#import "../lib/round-sticker-utils.typ": round-sticker-paired-pages
#import "../lib/helens.typ": helen-front-tokens, helen-back-tokens
#import "../lib/combat-tokens.typ": combat-front-tokens, combat-back-tokens

#let fronts = helen-front-tokens + combat-front-tokens
#let backs = helen-back-tokens + combat-back-tokens

#round-sticker-paired-pages(fronts, backs, labels: false)
