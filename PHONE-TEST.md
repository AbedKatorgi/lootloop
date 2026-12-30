# Phone test (Phase 6): what only a real phone can answer

Nothing in this file has been tested yet. It needs your phone and, ideally, one or two people who haven't played before.

## Open the game on your phone

The phone must be on the same Wi-Fi as this Mac, with the dev server running (`npm run dev`).

- Phone test address: `http://10.0.0.124:5173/?phonetest`. The Mac's address can change; check it with `ipconfig getifaddr en0`.
- Your phone keeps its own save, separate from this Mac.
- To see the intro again: **Settings → First heist → Replay**.

After each run, the results screen shows a **phone test log** with a **Copy** button. Paste it into the chat. It contains:

- touches, swipes, double-taps and near-misses;
- turns, payments and dashes;
- every run's length;
- frame timing (median, 95th percentile, slowest);
- this phone's lifetime Tokens per minute.

## What to check

| # | Check | How |
|---|---|---|
| 1 | The intro works without coaching | Hand the phone to someone new, say only "it's a heist game", and stay quiet. Do they pay through the gate and escape? Where do they hesitate? |
| 2 | Swipe and double-tap feel | Do turns go where you meant? Do dashes fire by accident, or fail to fire? (Log: near-miss double-taps, expired turns.) |
| 3 | Paying through gates | Does keep-pushing-to-pay feel deliberate? (Log: payments by momentum, cancelled.) |
| 4 | Sound | Does it play after the first tap? With the iPhone silent switch on and off? Is the award chime pleasant, and not too loud? |
| 5 | Haptics (Android) | Vibration on pickup, gate and capture, if turned on in Settings. |
| 6 | Smoothness | Frame interval median should be close to 16.7 ms (60 Hz) or 8.3 ms (120 Hz). The 95th percentile should stay under about 25 ms. |
| 7 | Readability | Tokens box, personal-best line and the outfit preview on the results screen, on the smallest phone you have. |
| 8 | **Run length and pace (economy)** | Play 3 sessions of about 15 minutes as you normally would. Send the log or the Awards line "Tokens per minute from runs". This replaces the bots' guess in [ECONOMY.md](ECONOMY.md). |

Label each result **P** (physical phone) in the test report, with the phone model and browser.
