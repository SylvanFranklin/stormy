// One transparent token per expert, in the order of data/experts.csv.
#import "../lib/experts.typ": experts, render-expert-token
#set page(width: 1.25in, height: 1.25in, margin: 0pt, fill: rgb(0, 0, 0, 0))
#for item in experts {
  page(align(center + horizon, render-expert-token(item)))
}
