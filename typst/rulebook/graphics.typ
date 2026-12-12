// Use paths that start at the repository root.
#let game-figure(file, caption, alt: none, width: 100%) = figure(
  image(file, width: width, alt: alt),
  caption: caption,
)
