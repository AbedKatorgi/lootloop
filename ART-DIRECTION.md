# LootLoop art direction: a stylish, playful museum caper

This sheet guides every cosmetic and every new screen. It starts from the existing game; nothing here restyles the rooms.

You can see the full catalog live on the dev server at `/artreview.html`. That page is a desktop review only, not a phone test.

## Palette

| Role | Colours | Rule |
|---|---|---|
| Night and background | `#07080d`, the theme floors | Dark, quiet; light comes from exhibits. |
| Treasure | Gold `#ffcf4a`, highlight `#fff0a8`, legendary `#fff6d6` | **Only treasure (and the carried number) is bright gold.** A costume's main accent must stay ≥ 50 RGB from gold. |
| Gates | Red `#d8323f` / `#ff5a64` with hazard yellow | Reserved. No costume accent within 50 of gate red. |
| Portal | Sky cyan `#cdf6ff` | Reserved for the portal and its cues. |
| Guard | Navy `#1f3462`, peaked cap, gold badge, torch `#fff3c4` | No costume body may be closer to guard navy than Classic is (distance ≥ 56). No accent within 50 of the torch colour. No peaked caps, badges or torches. |
| Thief "signal" | Classic cyan `#2fb8ff`; each outfit picks one | The bright tail must reach ≥ 4.5:1 contrast on all ten floor colours. The rim must reach ≥ 3:1. |

## Typography

Keep the existing UI type (system sans, heavy caps for headings, tabular numbers for scores). Item names use title case; descriptions are one short sentence with a personality ("Pressed for the occasion.").

## Character proportions and silhouette

- **Gameplay size:** a tile is 37–45 px on supported phones, so the thief's body is about 18–22 px wide.
  - A costume gets **at most three colour zones plus one small detail** at this size.
  - Anything finer is for the Wardrobe preview only.
- **Fixed for every outfit:**
  - body ellipse (0.25 × 0.30 tile);
  - head (0.17 tile) with a dark mask and two white eyes facing the direction of travel;
  - feet;
  - the loot bag position;
  - a flowing tail behind.

  These shapes are what players read as "the thief".
- **Never changed:** collision (outfits live only in `src/rendering/`; a test checks that no rule or input module imports them).
- **Tail styles:** scarf (Classic), tailcoat with scarf (Classic Caper), short cape (Midnight).
  - A tail may reach up to 0.5 tile behind; while dashing it may stretch 1.4×.
  - It must never extend in front of the thief or cover the dash ring.
- **Guard contrast:** the guard is larger (0.27 × 0.36), shows skin and a navy cap, and carries a torch. The thief always has a dark masked head and a bright tail.

## Materials and lighting

Flat fills with one highlight shape on the shoulder and a 1.5 px+ rim light (the rim is what lifts the thief off dark floors). No gradients or glows on costumes. Metals are a flat brass or silver dot.

## Icon style

Wardrobe item icons use the same procedural drawing as gameplay, on a dark card, never a separate illustration style.

## Animation timing

Reuse the existing rhythms: stride 16 Hz × speed, scarf flutter 18 Hz while running / 4 Hz idle, idle breathing 3 Hz at 3.5%, dash stretch 1.18×.

Reduced motion stops flutter and breathing; costume details stay.

## Interface spacing

8 px grid; cards 14 px radius; one primary button per screen (gold). Wardrobe uses the existing panel style.

## Audio character

Short, wooden and metallic museum tones. Unlock and purchase sounds reuse the existing chime family. No new continuous sounds.

## Collections

| Collection | Visual language | Sample (for review) |
|---|---|---|
| A · The Classic Caper | Tailored, burgundy and brass, understated elegance | **Velvet Getaway**: burgundy velvet tailcoat with two coat tails, brass shoulder buttons, burgundy beanie with a brass band, blush silk scarf. |
| B · The Museum Insider | Curator and restorer, practical fabrics | **Restoration Crew**: sage work overalls, canvas apron straps crossing the back, tangerine headband and scarf, brass loupe pushed up on the head. |
| C · The Midnight Collection | Charcoal, indigo, silver, restrained theatre | **Silver Lining**: charcoal suit, short cape lined in violet and edged in silver, hood with a silver edge, silver crescent pin. |

Higher-priced items in a collection add a second costume detail or a more distinctive tail, **not** a recolour.

## Full catalog (Phase 3)

Each tier adds shape, not just colour: entry outfits change colours and the head, the 600 tier adds a different tail or a detail, and the 1,800 tier adds a hat or a second detail.

| Collection | Outfit 120 | Outfit 600 | Outfit 1,800 | Prestige outfit | Bag 400 | Trail 900 |
|---|---|---|---|---|---|---|
| Starter (free) | **Classic Thief**: beanie, blue scarf | | | | **Canvas Sack** (the original bag) | **Clean Getaway** (the original blue blur) |
| Classic Caper | **Night Shift**: espresso wool, brass-banded beanie, teal scarf | **Velvet Getaway** | **Midnight Tailor**: pinstripes, bowler with wine ribbon, apricot silk, watch chain | **The Untouchable**: ivory dinner jacket, black lapels, bowler, ice-blue silk | **Brass Satchel**: leather box, flap, brass clasp | **Gold Stitch**: brass running stitch with cross stitches |
| Museum Insider | **After Hours**: brown cardigan, staff lanyard and pass, lime scarf | **Restoration Crew** | **Private Viewing**: emerald frock coat, gold spectacles, lilac cravat | **Master Curator**: tweed, aubergine beret, striped scarf, ring of keys | **Archive Case**: grey archive box, paper label, metal corners | **Blueprint**: outline-only drafting ghosts with measuring ticks |
| Midnight | **Moonrunner**: charcoal tracksuit, silver side stripes, hood, lavender scarf | **Silver Lining** | **Grand Finale**: magician's tailcoat with starred magenta tails, top hat | **Crown Thief**: long plum cape with ermine edge, silver crown | **Crescent Pouch**: indigo drawstring pouch, silver moon | **Moonwake**: faint wake with small silver crescents |

- **Bags** keep the original growth rule: the radius grows with carried loot in the same position on the back, so the bag still shows how much you're carrying.
- **Trails** last 0.2 s, are drawn under both characters, and use low opacity or outlines, so they never cover the guard, gates or portal cues. With reduced motion they draw half the marks, fainter, with fewer accents.
- **Prestige items** can be previewed but never bought.

## Measured checks

These come from the automated tests (`tests/outfits.test.ts`) and the review page. All values are minimums over the ten floor colours. Draw costs are per call on a desktop (mean of 4,000), not on a phone.

| Outfit | Tail vs floors | Rim vs floors | Body vs guard navy | Draw cost |
|---|---|---|---|---|
| Classic Thief | 6.9:1 | 6.3:1 | 56 | 26.6 µs |
| Night Shift | 7.9:1 | 6.8:1 | 69 | 29.3 µs |
| Velvet Getaway | 9.1:1 | 7.0:1 | 78 | 30.3 µs |
| Midnight Tailor | 7.7:1 | 7.8:1 | 61 | 32.4 µs |
| The Untouchable | 10.0:1 | 14.5:1 | 290 | 30.5 µs |
| After Hours | 11.9:1 | 9.6:1 | 76 | 27.9 µs |
| Restoration Crew | 6.5:1 | 10.4:1 | 58 | 29.2 µs |
| Private Viewing | 9.5:1 | 11.3:1 | 62 | 30.5 µs |
| Master Curator | 6.0:1 | 11.2:1 | 107 | 33.2 µs |
| Moonrunner | 7.4:1 | 9.4:1 | 59 | 27.9 µs |
| Silver Lining | 12.8:1 | 10.7:1 | 57 | 29.6 µs |
| Grand Finale | 14.2:1 | 13.0:1 | 60 | 35.9 µs (measured with the earlier cape; it now uses tails) |
| Crown Thief | 15.4:1 | 12.3:1 | 57 | 35.0 µs |

Bags (thief plus bag) cost 19–40 µs. Trails cost 11–63 µs, and only on dash frames. Blueprint is the most expensive at 63 µs, about 0.4% of a 60 fps frame. None of these are phone measurements.

Colour fixes made because tests failed:

- Midnight Tailor's coral was within 42 of the bright gate red, so it became apricot.
- Private Viewing's emerald was closer to the guard's navy than Classic is, so it became lighter.
