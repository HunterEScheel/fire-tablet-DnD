# Tabletop Sheets

A lightweight D&D character sheet built for **Amazon Fire HD 10** tablets (it also works on any tablet or phone).
It runs in the Silk browser as an installable web app. It has no framework, no build step, no web fonts, no
animations and no ads, and it works offline once loaded. This makes it much lighter than the sideloaded D&D Beyond app.

## Features
- **Both rulesets:** each character is set to **2014 (5e)** or **2024 (5.5e)**, and you can switch at any time. The ruleset changes:
  - spell slots for half casters (2024 Paladin/Ranger get slots at level 1; multiclass rounding differs)
  - exhaustion (2014: 6-step table with disadvantage, halved speed and halved HP max; 2024: −2 per level to d20 Tests and −5 ft speed per level)
  - long rest Hit Dice recovery (2014: half; 2024: all)
  - labels (Race vs Species, Inspiration vs Heroic Inspiration) and 2024-only fields (Origin feat, Weapon Mastery)
- **Full editing:** abilities, saves, skills (proficiency and expertise), HP and temp HP, death saves, conditions, attacks, spell slots and pact slots, spells, gear, coins, features and notes. Derived numbers recalculate as you type.
- **Tap to roll:** tap any ability, save, skill, initiative, attack or damage to roll. There is an Adv/Dis toggle, and 2014 exhaustion applies disadvantage automatically.
- **Load by link:**
  - **Share link:** the whole character is compressed into the URL (`#c=…`). Open the link on another tablet to load it. Nothing is uploaded.
  - **D&D Beyond link:** paste `dndbeyond.com/characters/12345678`. If D&D Beyond blocks the direct fetch, the app gives a 3-step copy/paste fallback. The character must be **Public**.
  - **JSON URL:** use `https://your-site/#url=https://…/character.json`, or paste any JSON link.
- **Saves instantly** to the tablet, and flushes when the app is backgrounded (Fire OS kills background tabs aggressively). Use ⋯ → Export backup for a file backup.

## Hosting (one time)
The tablets need a URL. Free option with GitHub Pages:
1. Merge this branch into `main`.
2. In the repo, go to **Settings → Pages → Build and deployment**, set Source to *Deploy from a branch* and pick `main` / `/ (root)`.
3. The site appears at `https://<user>.github.io/fire-tablet-DnD/`.

Any static host works (Netlify, Cloudflare Pages, a NAS). It must be **https** for offline mode.

## Install on each Fire HD 10
1. Open the URL in **Silk**.
2. Menu (⋮) → **Add to Home Screen**. It then launches full-screen like an app.
3. Open it once while online. After that it works offline.

## Make the Fire tablets themselves run better
- Turn off Alexa hands-free: **Settings → Alexa**.
- Turn off app auto-updates during play: **Appstore → Settings**.
- Reduce animations: tap **Settings → Device Options → About Fire Tablet → Serial Number** 7 times, then in **Developer Options** set all three *animation scale* settings to **0.5x** or **off**.
- Uninstall or disable apps you don't use (Settings → Apps & Notifications), and remove the sideloaded D&D Beyond app if you no longer need it.
- Clear Silk's cache if it gets sluggish: **Silk → Settings → Privacy → Clear browsing data**. Clear only **cache**: clearing "site data" deletes saved characters, so export a backup first.
- The lock-screen ads (Special Offers) don't affect app performance.

## Development
Plain ES modules. Run the tests with:
```bash
npm test
```
To preview it, serve the folder with any static file server and open `index.html`.

The D&D Beyond import is best-effort. AC and attack bonuses are approximate, so check them after importing.
