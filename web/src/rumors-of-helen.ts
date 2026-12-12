import type { HelenLook, PublicHelenToken } from '../contracts.ts';
import { palaceLand } from './palaces.ts';

const variants: Record<string, string[]> = {
  '/cards/hospitality/026-rumors-of-helen.webp': ['hatti','syria','cyprus'],
  '/cards/hospitality/027-rumors-of-helen.webp': ['phoenicia','philistia','cyprus'],
  '/cards/hospitality/028-rumors-of-helen.webp': ['libya','egypt','cyprus'],
};
// remaining includes the Helen currently being previewed until another is chosen.
export const rumorsLooksRemaining = (look: HelenLook) => Math.max(0, (look.remaining ?? 1) - (look.tokenId ? 1 : 0));
export const rumorsRegions = (path: string) => variants[path] || null;
export function rumorsRegion(palaceId: string | null | undefined) {
  const land = palaceLand(palaceId);
  return land?.startsWith('cyprus-') ? 'cyprus' : land;
}
export function canLookRumorsHelen(look: HelenLook | null | undefined, token: PublicHelenToken | null | undefined, helens: PublicHelenToken[]) {
  if (!look || look.source !== 'hospitality-rumors' || !token || token.owner || !token.palaceId) return false;
  const region=rumorsRegion(token.palaceId);
  if (!look.regions?.includes(region)) return false;
  // The current token can be requested again to restore the private reveal after reconnecting.
  if (look.tokenId === token.id) return true;
  const seen=[...(look.viewed || []),look.tokenId].filter(Boolean);
  return !seen.some(id => rumorsRegion(helens.find(item=>item.id===id)?.palaceId) === region);
}
