// The cosmetic catalog: three slots (outfit, loot bag, dash trail), three collections plus free starters.
// Ids are stable save keys; names and descriptions can change. Cosmetics never change gameplay.
// Prices are the specified design values (spec §4); the Phase 6 economy model kept them unchanged (ECONOMY.md).

export type Slot = 'outfit' | 'bag' | 'trail';
export type CollectionId = 'starter' | 'caper' | 'insider' | 'midnight';

export interface Item {
  id: string;
  slot: Slot;
  collection: CollectionId;
  name: string;
  desc: string;
  price?: number; // Tokens; absent for starters and prestige items
  prestige?: { achievement: string; condition: string }; // unlocked only by that achievement, never bought
}

export const COLLECTIONS: { id: CollectionId; name: string }[] = [
  { id: 'starter', name: 'Starter kit' },
  { id: 'caper', name: 'The Classic Caper' },
  { id: 'insider', name: 'The Museum Insider' },
  { id: 'midnight', name: 'The Midnight Collection' },
];

export const CATALOG: Item[] = [
  // Starter kit (free, always owned)
  { id: 'classic', slot: 'outfit', collection: 'starter', name: 'Classic Thief', desc: 'Black beanie, blue scarf, no regrets.' },
  { id: 'canvas', slot: 'bag', collection: 'starter', name: 'Canvas Sack', desc: 'Holds a surprising amount of history.' },
  { id: 'clean', slot: 'trail', collection: 'starter', name: 'Clean Getaway', desc: 'A quick blue blur. Subtle, like you.' },

  // A · The Classic Caper
  { id: 'night-shift', slot: 'outfit', collection: 'caper', name: 'Night Shift', desc: 'Warm wool and a teal scarf for the first big job.', price: 120 },
  { id: 'velvet-getaway', slot: 'outfit', collection: 'caper', name: 'Velvet Getaway', desc: 'Burgundy velvet tails. Leave the way you arrived: unhurried.', price: 600 },
  { id: 'midnight-tailor', slot: 'outfit', collection: 'caper', name: 'Midnight Tailor', desc: 'Pinstripes, a bowler and a watch that was never yours.', price: 1800 },
  { id: 'brass-satchel', slot: 'bag', collection: 'caper', name: 'Brass Satchel', desc: 'Polished leather, a brass clasp, and room for a crown.', price: 400 },
  { id: 'gold-stitch', slot: 'trail', collection: 'caper', name: 'Gold Stitch', desc: 'Your dash, hemmed in brass thread.', price: 900 },
  {
    id: 'the-untouchable',
    slot: 'outfit',
    collection: 'caper',
    name: 'The Untouchable',
    desc: 'An ivory dinner jacket. Not a single gate paid for.',
    prestige: { achievement: 'untouchable', condition: 'Escape three rooms in one run without paying a gate' },
  },

  // B · The Museum Insider
  { id: 'after-hours', slot: 'outfit', collection: 'insider', name: 'After Hours', desc: 'A cardigan, a staff pass, and nowhere to be.', price: 120 },
  { id: 'restoration-crew', slot: 'outfit', collection: 'insider', name: 'Restoration Crew', desc: 'Overalls, apron and loupe. Just here to fix the lighting.', price: 600 },
  { id: 'private-viewing', slot: 'outfit', collection: 'insider', name: 'Private Viewing', desc: 'An emerald frock coat for the guest list of one.', price: 1800 },
  { id: 'archive-case', slot: 'bag', collection: 'insider', name: 'Archive Case', desc: 'Acid-free, properly labelled, entirely stolen.', price: 400 },
  { id: 'blueprint', slot: 'trail', collection: 'insider', name: 'Blueprint', desc: 'Every dash drawn to scale.', price: 900 },
  {
    id: 'master-curator',
    slot: 'outfit',
    collection: 'insider',
    name: 'Master Curator',
    desc: 'Tweed, a beret, and every key to every room.',
    prestige: { achievement: 'master-curator', condition: 'Reach Room 10 in one run' },
  },

  // C · The Midnight Collection
  { id: 'moonrunner', slot: 'outfit', collection: 'midnight', name: 'Moonrunner', desc: 'A charcoal tracksuit, cut for sprinting.', price: 120 },
  { id: 'silver-lining', slot: 'outfit', collection: 'midnight', name: 'Silver Lining', desc: 'A short cape lined in violet. Every heist has one.', price: 600 },
  { id: 'grand-finale', slot: 'outfit', collection: 'midnight', name: 'Grand Finale', desc: 'Top hat, starry cape, and a disappearing act.', price: 1800 },
  { id: 'crescent-pouch', slot: 'bag', collection: 'midnight', name: 'Crescent Pouch', desc: 'An indigo drawstring pouch with a silver moon.', price: 400 },
  { id: 'moonwake', slot: 'trail', collection: 'midnight', name: 'Moonwake', desc: 'Little silver moons where you were a moment ago.', price: 900 },
  {
    id: 'crown-thief',
    slot: 'outfit',
    collection: 'midnight',
    name: 'Crown Thief',
    desc: 'An ermine-edged cape and a crown taken on the way out.',
    prestige: { achievement: 'crown-thief', condition: 'Bank five legendary treasures in one run' },
  },
];

export const STARTERS: Record<Slot, string> = { outfit: 'classic', bag: 'canvas', trail: 'clean' };
export const itemById = (id: string) => CATALOG.find((i) => i.id === id);
