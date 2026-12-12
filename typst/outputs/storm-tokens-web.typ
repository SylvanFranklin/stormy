#import "damage-tokens.typ": token-for, types
#set page(width: 1.25in, height: 1.25in, margin: 0pt, fill: rgb(0, 0, 0, 0))
#for name in ("heavy", "swept") {
  let row = types.find(row => lower(row.at(0).trim()) == name)
  assert(row != none, message: "Missing damage token: " + name)
  page(align(center + horizon, token-for(row)))
}
