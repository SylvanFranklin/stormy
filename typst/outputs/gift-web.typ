// Each pair is exported front then back, retaining the physical token pairing.
#import "../lib/gift-tokens.typ": gift-pairs, render-gift-pair-front, render-gift-pair-back
#set page(width: 1.25in, height: 1.25in, margin: 0pt, fill: rgb(0, 0, 0, 0))
#for pair in gift-pairs {
  page(align(center + horizon, render-gift-pair-front(pair)))
  page(align(center + horizon, render-gift-pair-back(pair)))
}
