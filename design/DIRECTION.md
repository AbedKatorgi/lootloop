# LootLoop menus: visual direction (Phases A–B)

Status: **Phase B, round 2, for review.** Home and Results are redesigned. Wardrobe, Achievements, Settings, Pause and the
first-heist finish screen still use the old styles; they are Phase C, after this review.
Gameplay, difficulty, controls, currency rules, prices, achievements, records and saves are unchanged.

Comparison: [compare.html](compare.html) (12 pairs: 4 states × 375×667, 390×844, 430×932).

## Round 2 (after your review: "feels like a PowerPoint")

- **Display lettering** (`src/ui/lettering.ts`):
  - A hand-built chunky, rounded stroke alphabet: A–Z, 0–9 and a few signs.
  - Drawn as SVG with a dark rim, drop shadow, a light top and a thin gloss. "Busted!" and "New best!" are slanted and bounce letter by letter.
  - Used for Play, Try again, Wardrobe, Achievements, the headline, the banked score and the Token total. Body text stays in the system face.
  - No font files; screen readers get plain text.
- **Game buttons:** a raised plate with a dark rim and a thick lip that the button sinks onto when pressed. Gold for the main action, dark ink for the rest. On Results, Home is a square icon button beside Try again.
- **The stamp is gone.** Results now opens on an illustrated moment (`src/rendering/caught.ts`) that plays once in about a second, then stops drawing:
  - The guard (cap, badge, moustache, a hand up) swings a flashlight onto the thief.
  - The thief hops, throws their hands up and breaks into a sweat.
  - The bag drops and coins roll toward the guard's boots. The number of coins grows with the loot lost.
  - The frame behind the thief is empty.
  - Reduced motion shows the final frame only.
- **Headline and copy:**
  - The headline is "Busted!", or "New best!" in gold.
  - One line written for the situation, e.g. "Three steps from the portal. So close." or "Caught empty-handed in Modern Art, room 2."
  - Banked and the Token total count up in about half a second. Each achievement row shows what it was for.
- The "incident report" card, dashed rules and stamp were removed.

## Phase A: audit (before)

| Screen | Problems found |
|---|---|
| Home | The live game board was drawn behind the title, competing with the text. A pulsing "Tap to play" pill with no real button (the whole screen started a run). A gradient wordmark with a drop shadow. Three equal buttons, with Settings as loud as Wardrobe. The slogan and control help were always shown. |
| Results | The room was still drawn behind a translucent layer. "Caught carrying 145." repeated "Loot lost 145". "Best 0" was shown as a headline. Five equally loud centred numbers. A bordered token box plus a glowing button, and the Open Sesame +40 appeared twice. A generic "Escape with loot…" line on every loss. A permanent focus ring on Try again after touch. The room name was a headline. In the scripted run it showed "The portal was undefined steps away." |
| Shared | Rounded display font for everything. Uppercase, widely spaced labels. A translucent card for every block. Emoji-like glyphs (★ ◆ ✓) as icons. Gold glows on buttons. |

## Visual system

- **Colour:**
  - Ink background `#0c0b0a`, surface `#161411`, raised `#221f1a`.
  - Text: ivory `#f4ecd8`, secondary `#c4baa4`, tertiary `#8e8573`.
  - One gold accent `#f2c14e` (main action, Tokens, records).
  - Red `#ec5d63` only for capture and loss. Green `#8ad3a0` for success, always alongside an icon or words, never colour alone.
  - The night scene's ice-blue is the in-game portal colour, so the skylight reads as the way in.
- **Type:**
  - One face: the system UI face (SF Pro on iPhone), in weights 400, 600 and 800.
  - Uppercase only for the small "Incident report" kicker and the stamp.
- **Spacing:** 4, 8, 12, 16, 24, 32, 48.
- **Radii:** 10 for controls and 16 for sheets. Circles are used only for badges.
- **Buttons:**
  - One flat gold "plate" for the main action. It has a top highlight and a bottom lip, and no glow.
  - Quiet raised ink for secondary actions; transparent for tertiary ones (Home).
  - Pressing gives a 1 px sink.
  - Focus ring on `:focus-visible` only. Focus moves to the main action only when the player is using a keyboard.
- **Icons:** one hand-drawn SVG set on a 24 px grid with a 1.8 stroke and round ends (`index.html` `<symbol>`s): coin with a keyhole (Token), hanger, medal, sliders, home, star, bag, chevron and check. No emoji.
- **Wordmark:** "LootLoop" in rounded geometric strokes, drawn as SVG paths so it doesn't depend on any font. The "oo" of *Loop* is one continuous gold loop.
- **Motion:**
  - Screens rise 6 px and fade in over 180 ms.
  - Unlock rows reveal 60 ms apart.
  - Button press feedback.
  - On Home, a slow searchlight sweep (18 s) and the thief hitching up the bag every 7 s.
  - Nothing pulses or floats, and nothing blocks input.
  - Reduced motion: Home is drawn once as a still image, and the CSS animations are off.

## Home

1. **Wordmark** at the top, over plain sky.
2. **Scene** (`src/rendering/home.ts`): a museum rooftop at night.
   - The equipped thief crouches with a hand on a glowing skylight. Outfit colours, head style, scarf or cape, and the equipped bag are all reflected.
   - Behind: a pediment, a cornice, a few city blocks, the moon and a searchlight. A rope coil and a vent are the only props.
   - The lower roof is near-flat dark tar, so the controls sit on a quiet surface.
3. **Play**: one gold button in thumb reach. Only this button starts a run; tapping the scene does nothing.
4. **Wardrobe** and **Achievements** below Play, as secondary buttons.
5. **Settings** as a discreet icon at top right.
6. **Wallet** at top left, and **best score / highest room** above Play.

A first-time player sees "Your first heist is a short practice room." instead of a best line. The welcome-gift note shows on the first visit only. The permanent slogan and control help are gone; the first heist teaches the controls.

## Results: incident report

- **Header:** "Incident report" and room · museum as a small line, with a compact red **Caught** stamp.
- **Main result:**
  - **Banked** is the one big number.
  - Then personal-best context, only when useful. "Best 0" is never shown.
  - Then **Loot lost** as a labelled line, red with a bag icon.
  - One short aside when relevant: "The portal was open, 3 steps away."
- **Tokens earned** shows a single total, laid out like a receipt:
  - With only heist Tokens: one source line, for example "Heist earnings from 3 escapes".
  - With a single achievement: the total plus that achievement's row, with no second "+40".
  - With mixed sources: itemised rows. Heist earnings are always kept separate from achievement rewards.
  - Each unlock appears once. More than three unlocks collapse behind "Show N more achievements".
  - Prestige outfits show their real drawing.
  - Wallet in small type.
- **Contextual tip:** shown only after an early loss with nothing banked (fewer than 5 earlier runs). It explains banking.
- **Run details** (collapsed): treasures stolen, escapes, highest room, biggest escape, legendaries, personal best and case number (the run seed). Records are marked with a star plus screen-reader text.
- **Actions** are pinned at the bottom, outside the scrolling report:
  - **Try again**, behind the existing fresh-input guard.
  - A quiet **Home** button.
  - The report scrolls on its own, and fades at the bottom when there is more.

## Other changes

- The game board is no longer drawn behind Home or Results; the canvas is cleared once.
- The Home scene draws only while Home is visible, at up to about 30 fps.
- The simulation already stopped outside play; that is unchanged.
- "Awards" is now **Achievements** in the interface (button, screen title, save summary). Internal ids are unchanged.
- Interface font is now the system face everywhere, including the HUD.

## Assets and provenance

There are no image files. Everything below is drawn by code written for this project:

- the rooftop scene (`src/rendering/home.ts`, canvas);
- the wordmark and icons (inline SVG in `index.html`);
- the outfit previews (the existing `drawIcon`).

No third-party art or fonts are used.

## Tests

| Check | Kind | Result |
|---|---|---|
| Type check and 286 unit tests | A | pass |
| Release build plus `LootLoop.html` share build, no dev strings | A | pass (186.7 KB) |
| Screenshots of 4 states × 3 sizes (`node scripts/shots.mjs <dir>`) | B (desktop Chrome, emulated) | captured; reviewed by eye |
| Tapping the Home scene starts nothing; Play pressed twice starts exactly one run | B | pass |
| Home → Wardrobe / Achievements / Settings and back | B | pass |
| Equipped cosmetics unchanged after a Wardrobe round trip | B | pass |
| Try again ignores a press with no fresh input, and works after one | B | pass |
| Board pixel behind Results is the plain background (nothing drawn) | B | pass |
| Home scene animates normally and stays still with Reduced motion | B | pass |
| Every visible Home/Results button is at least 44 × 44 and not covered by another layer | B | pass |
| Keyboard Tab shows a focus ring; touch leaves none | B | pass |
| Results totals in the scripted runs | B | Banked 114 = 38 + 47 + 29. Tokens 62 + 60 + 80 = 202. Wallet 60 + 202 + 37 earlier = 299. |
| Physical phone | P | **not tested** |

## Known limitations and open points

- Not checked on a real iPhone: safe-area insets (notch and home bar), Safari's changing toolbar height, real touch feel and frame rate.
- The thief is simple flat shapes. It reads as a character, but it is not hand-illustrated art.
- On tall phones (430×932) there is a lot of open sky between the wordmark and the roof. This is intentional, but worth your eye.
- Phase C will apply the same system to Wardrobe, Achievements, Settings, Pause, Save data and the first-heist finish screen. Until then those screens look like the old design.

## Round 3 (2026-12-30): Wardrobe, body font, device range

- **Body font:** Nunito (SIL OFL 1.1, Latin subset, 39.8 KB), downloaded from Google Fonts with the user's approval and bundled in `src/assets/fonts/` (see the README there). It is inlined into the single-file build, so it works offline. It is used for all regular text and the in-game floating numbers. Display words still use the game's own lettering.
- **Run details:** "Case number" (the run's internal random seed, only useful for debugging) is removed. "Personal best" shows only once there is one.
- **Wardrobe:** an opaque dressing room. The thief is on a lit pedestal (outfits and bags in the same drawn style as Home; trails show a dash), with a small "In game" inset at real play size (tap it to change the museum floor). Under it: name, description and one game button (Equip / Buy + price / locked price, with how many Tokens are still needed). Then a segmented Outfits · Bags · Trails control and a grid of tiles. Status is shown with an icon plus words (✓ Wearing, coin + price, ★ Prestige), never colour alone. Buying keeps its confirmation sheet, now a bottom sheet with the item icon.
- **Devices:** layouts were checked at 320×568, 360×640, 375×667, 390×844, 412×915, 430×932, 768×1024, 1024×1366 and 1180×820. On tablets the Home hero scales up, and the Wardrobe splits into stage (left) and picker (right). Gameplay keeps its portrait board, centred on wide screens.
- **Tested:** A (286 tests), B (desktop Chrome with mobile emulation and the browser pane). Not tested on a physical phone or tablet.
