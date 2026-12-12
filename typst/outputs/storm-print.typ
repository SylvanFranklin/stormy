#import "../lib/storm-token.typ": storm-token
#import "../lib/round-sticker-utils.typ": round-sticker-pages

// Override with --input storm-count=N when more copies are needed.
#let storm-count = int(sys.inputs.at("storm-count", default: "1"))
#round-sticker-pages((storm-token(),) * storm-count)
