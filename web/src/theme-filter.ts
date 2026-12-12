import type { Room } from '../contracts.ts';
import { isThemeImplemented } from './theme-implementation.ts';
import completed from './implemented-circulation.json' with { type: 'json' };
import { expertName } from './experts.ts';
import { shuffle } from './random.ts';

// Keep removed cards in the room so the testing filter can be reversed.
export function filterImplementedThemes(room: Room) {
  if (!room.excludeImplementedThemes || !room.decks) return;
  filterCompletedHospitalityAndExperts(room);
  if (!room.decks.theme) return;
  const removed = room.excludedThemeCards ??= [];
  const remove = (cards: string[], protectedCard: (card: string) => boolean = () => false) => {
    for (let i=cards.length-1; i>=0; i--) if (isThemeImplemented(cards[i]) && !protectedCard(cards[i])) removed.push(...cards.splice(i,1));
  };
  remove(room.decks.theme.draw);
  remove(room.decks.theme.discard);
  for (const [color,player] of Object.entries(room.game?.players || {})) remove(player.themeHand || [], card => color === 'yellow' && (card === room.game?.startingMasterShipwork || card.endsWith('-night-attack.webp')));
}

export function setExcludeImplementedThemes(room: Room, enabled: boolean) {
  room.excludeImplementedThemes = enabled;
  if (enabled) filterImplementedThemes(room);
  else {
    if (room.excludedThemeCards?.length && room.decks?.theme) {
      room.decks.theme.draw.push(...room.excludedThemeCards.splice(0));
      shuffle(room, room.decks.theme.draw);
    }
    if (room.excludedHospitalityCards?.length && room.decks?.hospitality) {
      room.decks.hospitality.draw.push(...room.excludedHospitalityCards.splice(0));
      shuffle(room, room.decks.hospitality.draw);
    }
    if (room.excludedExpertTokens?.length && room.decks?.experts) {
      room.decks.experts.draw.push(...room.excludedExpertTokens.splice(0));
    }
  }
}

// Held cards and tokens already aboard remain in play until returned to a pile.
function filterCompletedHospitalityAndExperts(room: Room) {
  const cards = room.decks.hospitality;
  if (cards) for (const pile of [cards.draw, cards.discard]) {
    for (let i = pile.length - 1; i >= 0; i--) if (completed.hospitality.includes(pile[i])) (room.excludedHospitalityCards ??= []).push(...pile.splice(i, 1));
  }
  const experts = room.decks.experts;
  if (experts) for (const pile of [experts.draw, experts.discard]) {
    for (let i = pile.length - 1; i >= 0; i--) if (completed.experts.includes(expertName(pile[i]) || '') && expertName(pile[i]) !== room.game?.encounter?.expert) (room.excludedExpertTokens ??= []).push(...pile.splice(i, 1));
  }
}
