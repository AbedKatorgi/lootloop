# LootLoop saves: format, migration and guarantees

LootLoop is a browser game. All progress lives in this browser's `localStorage` on this device. There is no account and no server.

## Keys

| Key | Contents | Since |
|---|---|---|
| `greedlock.records.v1` | Personal bests: score, highest room, best escape, most stolen, most legendaries, runs | Greedlock |
| `greedlock.best` | Legacy best score, merged into records on load | Greedlock |
| `greedlock.settings.v1` | Controls, motion, audio, handedness, haptics | Greedlock |
| `greedlock.hints` | First-run hints already shown | Greedlock |
| `lootloop.progress.v1` | Tokens, cosmetics, awards, lifetime stats, run accounting (format v2, see below) | Phase 3 (v1), Phase 4 (v2) |
| `lootloop.progress.v1.bak` | The previous good copy of the progress save | Phase 4 |
| `lootloop.progress.v1.corrupt` | A damaged save, kept aside once for recovery | Phase 4 |
| `lootloop.progress.dev.v1` (+ `.bak`) | **Development mode only** (`?dev`): test Tokens, never mixed with real progress | Phase 3 |

Old keys are never renamed or deleted, so existing records and settings carry over unchanged.

## Progress format (v2)

The progress key stores `{"sum": <checksum>, "data": <Progress>}`. The checksum is FNV-1a over `data`, and it detects truncated or hand-edited saves.

`Progress` fields:

- `v`, `rev` (rises on every change)
- `wallet` (Tokens)
- `owned[]`, `equipped{outfit,bag,trail}`
- `welcome`, `migrated` (one-time flags)
- `ach[]` (unlocked award ids)
- `life{escapes, banked, payments, themes[]}`
- `run{id, escapes, banked, awarded, payments, legendsBanked, room}` (or `null`)
- `earned{runs, achievements, welcome}` (where Tokens came from)
- `newItems[]`

Item and award ids are stable and independent of display names (see `src/cosmetics/catalog.ts` and `src/cosmetics/economy.ts`).

**Validation on load:**

- Unknown items and awards are dropped.
- Numbers must be non-negative whole numbers.
- Starter items are always owned.
- An equipped item that isn't owned, or sits in the wrong slot, falls back to the starter.
- Themes must be one of the five museums.

## Migration

1. **Phase 3 save (v1, no checksum):** read and validated as-is; wallet, items and equipment are kept.
2. **Welcome grant:** 60 Tokens, once per profile, for new players and for players updating. Marked with `welcome: true`, so it never repeats on reload or update.
3. **Backfill from old records:** runs once (`migrated: true`) and only for awards the old records prove:

   | Award | Granted if |
   |---|---|
   | First Getaway | highest room ≥ 2 |
   | Double Shift | highest room ≥ 3 |
   | Master Curator | highest room ≥ 10 (also grants the prestige outfit) |
   | A Good Night | best score ≥ 50 (score = banked total) |

   Nothing else is backfilled. Lifetime escapes, loot banked, payments and museums escaped were never recorded, so they start at 0 instead of being guessed. Legendary awards aren't backfilled because old records count legendaries *stolen*, not *banked*.

## What is guaranteed, and how

| Requirement | How | Tested |
|---|---|---|
| A purchase never takes Tokens without granting the item | Charge and item are one value written in one `setItem` | A |
| Rewards are paid once | Each escape is keyed by run id and escape number. A duplicate, skipped or stale-run event is ignored. Each award is stored once. The welcome grant has its flag. | A |
| Game over pays nothing twice | Tokens are paid at each escape; game over only closes the run | A + B |
| Reload just before or after a reward or purchase | Everything is saved at the moment it happens; a reload reads the same value | A + B |
| Invalid equipment falls back | Validation on load | A |
| Corruption is handled | Checksum check. A bad main copy falls back to `.bak`; the bad text is kept in `.corrupt`; the title screen says what happened. | A |
| Storage failures are visible | Every write is read back. On failure nothing is credited, and the results screen or Wardrobe says progress couldn't be saved. If storage is blocked at startup, the title screen says so. | A |
| Two tabs can't silently overwrite each other | Every change re-reads storage, applies the change, then writes (no stale in-memory copy). The Wardrobe refreshes on the browser's `storage` event. | A |
| Export and import | Settings → Save data. A code (`LOOTLOOP1:…`) carries the checksum. Import validates the code, then **asks before replacing**, showing both summaries. | A + B |

## Limits of a browser-only save

- **Clearing browser data erases progress.** The same goes for private browsing windows and some browsers' storage cleanup after inactivity, such as Safari, which can delete a site's storage after about 7 days without a visit unless the game is added to the Home Screen. Settings → Save data says so and offers an export code.
- **Not tamper-proof.** Anyone can edit browser storage, and the checksum only catches accidents. That's acceptable only because Tokens buy nothing of real value and there are no real-money purchases.
- **Two tabs at the same instant:** `localStorage` writes are synchronous per page, and every change re-reads first, so a lost update needs two tabs writing within the same moment. This can't be fully excluded without a server or Web Locks. It wasn't seen in testing, but it isn't proven impossible.
- **Storage limit:** the save is about 1–2 KB, far below any browser's limit.
