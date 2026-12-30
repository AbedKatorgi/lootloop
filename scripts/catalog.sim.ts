// Writes CATALOG.md from the code, so the item and award reference can never drift from the game.
//   npm run catalog
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { CATALOG, COLLECTIONS } from '../src/cosmetics/catalog';
import { ACHIEVEMENTS, ACHIEVEMENT_TOKENS, ECONOMY } from '../src/cosmetics/economy';

it('write CATALOG.md', () => {
  const L: string[] = [];
  const purchasable = CATALOG.filter((i) => i.price).reduce((a, i) => a + i.price!, 0);
  L.push('# LootLoop item and award catalog', '', '_Generated from `src/cosmetics/catalog.ts` and `src/cosmetics/economy.ts` by `npm run catalog`. Do not edit by hand._', '');
  L.push(`Slots: outfit, loot bag, dash trail. Cosmetics never change gameplay. Purchasable total: **${purchasable.toLocaleString()} Tokens**.`, '');
  for (const c of COLLECTIONS) {
    L.push(`## ${c.name}`, '', '| Item | Slot | Price | Description | Id |', '|---|---|---|---|---|');
    for (const i of CATALOG.filter((x) => x.collection === c.id))
      L.push(`| ${i.name} | ${i.slot} | ${i.price ? `${i.price.toLocaleString()} Tokens` : i.prestige ? `★ Prestige: ${i.prestige.condition}` : 'Free (starter)'} | ${i.desc} | \`${i.id}\` |`);
    L.push('');
  }
  L.push('## Awards', '', '| Award | Condition | Reward | Id |', '|---|---|---|---|');
  for (const a of ACHIEVEMENTS) L.push(`| ${a.name} | ${a.desc} | ${a.reward ? `${a.reward} Tokens` : `Outfit: \`${a.item}\``} | \`${a.id}\` |`);
  L.push('', `Token awards total **${ACHIEVEMENT_TOKENS} Tokens**; one-time welcome grant **${ECONOMY.welcomeGrant} Tokens**.`, '');
  L.push('## Tokens per escape', '');
  L.push(
    ECONOMY.formula === 'perRoom'
      ? `Each escape pays ⌊${ECONOMY.perRoom.sqrtCoef}√(loot banked from that room)⌋ + ${ECONOMY.perRoom.base} + min(room − 1, ${ECONOMY.perRoom.depthMax}), credited and saved at the escape. Being caught pays nothing more. See ECONOMY.md.`
      : `Run total F(B, E) = ⌊${ECONOMY.sqrtCoef}√B⌋ + ${ECONOMY.escapeBonus}E, each escape paying the increase.`,
  );
  writeFileSync('CATALOG.md', L.join('\n') + '\n');
});
