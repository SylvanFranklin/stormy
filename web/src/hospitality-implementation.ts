import cards from './hospitality-data.json' with { type: 'json' };
import completed from './implemented-circulation.json' with { type: 'json' };

/** Only known hospitality cards absent from the checked coverage list are partial. */
export function isHospitalityPartial(path: string | null | undefined): boolean {
  return !!path && Object.hasOwn(cards, path) && !completed.hospitality.includes(path);
}
