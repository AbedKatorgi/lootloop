# LootLoop item and award catalog

_Generated from `src/cosmetics/catalog.ts` and `src/cosmetics/economy.ts` by `npm run catalog`. Do not edit by hand._

Slots: outfit, loot bag, dash trail. Cosmetics never change gameplay. Purchasable total: **11,460 Tokens**.

## Starter kit

| Item | Slot | Price | Description | Id |
|---|---|---|---|---|
| Classic Thief | outfit | Free (starter) | Black beanie, blue scarf, no regrets. | `classic` |
| Canvas Sack | bag | Free (starter) | Holds a surprising amount of history. | `canvas` |
| Clean Getaway | trail | Free (starter) | A quick blue blur. Subtle, like you. | `clean` |

## The Classic Caper

| Item | Slot | Price | Description | Id |
|---|---|---|---|---|
| Night Shift | outfit | 120 Tokens | Warm wool and a teal scarf for the first big job. | `night-shift` |
| Velvet Getaway | outfit | 600 Tokens | Burgundy velvet tails. Leave the way you arrived: unhurried. | `velvet-getaway` |
| Midnight Tailor | outfit | 1,800 Tokens | Pinstripes, a bowler and a watch that was never yours. | `midnight-tailor` |
| Brass Satchel | bag | 400 Tokens | Polished leather, a brass clasp, and room for a crown. | `brass-satchel` |
| Gold Stitch | trail | 900 Tokens | Your dash, hemmed in brass thread. | `gold-stitch` |
| The Untouchable | outfit | ★ Prestige: Escape three rooms in one run without paying a gate | An ivory dinner jacket. Not a single gate paid for. | `the-untouchable` |

## The Museum Insider

| Item | Slot | Price | Description | Id |
|---|---|---|---|---|
| After Hours | outfit | 120 Tokens | A cardigan, a staff pass, and nowhere to be. | `after-hours` |
| Restoration Crew | outfit | 600 Tokens | Overalls, apron and loupe. Just here to fix the lighting. | `restoration-crew` |
| Private Viewing | outfit | 1,800 Tokens | An emerald frock coat for the guest list of one. | `private-viewing` |
| Archive Case | bag | 400 Tokens | Acid-free, properly labelled, entirely stolen. | `archive-case` |
| Blueprint | trail | 900 Tokens | Every dash drawn to scale. | `blueprint` |
| Master Curator | outfit | ★ Prestige: Reach Room 10 in one run | Tweed, a beret, and every key to every room. | `master-curator` |

## The Midnight Collection

| Item | Slot | Price | Description | Id |
|---|---|---|---|---|
| Moonrunner | outfit | 120 Tokens | A charcoal tracksuit, cut for sprinting. | `moonrunner` |
| Silver Lining | outfit | 600 Tokens | A short cape lined in violet. Every heist has one. | `silver-lining` |
| Grand Finale | outfit | 1,800 Tokens | Top hat, starry cape, and a disappearing act. | `grand-finale` |
| Crescent Pouch | bag | 400 Tokens | An indigo drawstring pouch with a silver moon. | `crescent-pouch` |
| Moonwake | trail | 900 Tokens | Little silver moons where you were a moment ago. | `moonwake` |
| Crown Thief | outfit | ★ Prestige: Bank five legendary treasures in one run | An ermine-edged cape and a crown taken on the way out. | `crown-thief` |

## Awards

| Award | Condition | Reward | Id |
|---|---|---|---|
| First Getaway | Complete your first escape | 20 Tokens | `first-getaway` |
| Back for More | Complete five escapes across all runs | 30 Tokens | `back-for-more` |
| Open Sesame | Pay your way through a gate | 40 Tokens | `open-sesame` |
| Double Shift | Escape twice in one run | 60 Tokens | `double-shift` |
| A Good Night | Bank 50 loot in one run | 80 Tokens | `good-night` |
| Legendary Exit | Escape a room after stealing a legendary treasure | 100 Tokens | `legendary-exit` |
| Repeat Offender | Complete 25 escapes across all runs | 120 Tokens | `repeat-offender` |
| Museum Regular | Escape from each of the five museums | 150 Tokens | `museum-regular` |
| Career Thief | Bank 1,000 loot across all runs | 200 Tokens | `career-thief` |
| The Untouchable | Escape three rooms in one run without paying a gate | Outfit: `the-untouchable` | `untouchable` |
| Master Curator | Reach Room 10 in one run | Outfit: `master-curator` | `master-curator` |
| Crown Thief | Bank five legendary treasures in one run | Outfit: `crown-thief` | `crown-thief` |

Token awards total **800 Tokens**; one-time welcome grant **60 Tokens**.

## Tokens per escape

Each escape pays ⌊2√(loot banked from that room)⌋ + 8 + min(room − 1, 4), credited and saved at the escape. Being caught pays nothing more. See ECONOMY.md.
