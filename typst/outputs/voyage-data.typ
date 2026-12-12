#import "voyage.typ": voyage-cards, voyage-winds, has-storm
#metadata(voyage-cards.map(card => (
  season: card.season,
  priority: card.priority,
  winds: voyage-winds(card.season, card.priority - 1),
  storm: has-storm(card.season, card.priority),
))) <voyage-data>
