# Cinderloom

**Kindle the Loom. Turn the Sundial. Claim the Shrines.**

Cinderloom is an original tactical fantasy card game for the browser. You
battle an AI Warden across three Shrines, and every card in your hand gives you
a choice: play it, or burn it to grow your power. It's a single-page React app.
The rules engine is fully tested and the art and audio are generated in code,
so it ships with no image or sound files.

---

## Core mechanics

### The Three Shrines and Triad Convergence
The battlefield has three Shrines: **Verdant Cairn**, **Crown Spire** and
**Cinder Vault**. Each side has two slots at every Shrine, a **Vanguard** in
front and a **Sanctum** behind. At the end of your turn you **control** each
Shrine where your total unit Power is strictly higher than your rival's. Each
controlled Shrine gives **+1 Radiance** and triggers its Blessing (*Mend*,
*Surge* or *Scorch*). Control **all three** at once to trigger a **Triad
Convergence** for a bonus Radiance. The first player to **24 Radiance** wins.

### Dual-use cards: Kindling and the Loom
Every card is two cards. You can **play** it for its Loom cost, or **Kindle**
it once per turn. Kindling a card gives you:
- **+1 max Loom** (your mana, capped at 8) plus 1 Loom to spend right away,
- **+1 Attunement** in the card's Order, which unlocks stronger cards that need it,
- the card's **Kindle Echo**, the ember strip printed on every card, which resolves immediately.

Each turn you choose between tempo now and power later.

### The Sundial
A shared dial moves forward one phase every round, from **Dawn** to **Zenith**
to **Eclipse** and back to Dawn:
- **Dawn**: at the end of your turn, each of your Sanctum units gains +1 max Vitality and heals 1.
- **Zenith**: the active player's Strikes deal +1 damage.
- **Eclipse**: spells cost 1 less, and every Claim gives +1 extra Radiance.

Some cards turn the Dial themselves, and cards tagged with a phase are strongest in that phase.

### Vanguard and Sanctum combat
Each unit takes one action per turn. A Vanguard can **Strike** (both units deal
damage equal to their Power) or **Claim** an undefended Shrine for 1 Radiance. A
Sanctum unit can **Channel** to empower its Vanguard. Any unit can **March** to
another slot. Six keywords add tactical depth:

| Keyword | Effect |
| --- | --- |
| **Swift** | Can act on the turn it is deployed |
| **Volley** | Deals damage equal to its Power to any enemy at the same Shrine, with no counter-damage |
| **Quickblade** | Strikes first, so it takes no counter-damage if the defender dies |
| **Armor N** | Reduces incoming damage by N |
| **Aegis** | Prevents the first instance of damage, then breaks |
| **Stalwart** | Cannot be Frozen, moved or returned to hand by enemy effects |

### Expansion: Embers of the Long Eclipse
The catalog is the 60-card **Core** set plus an 18-card expansion: 3 to 4 cards
per Order, 3 Unbound cards and 2 Mythics. The expansion adds two mechanics:

| Mechanic | Effect |
| --- | --- |
| **Tether** | While in a Sanctum, takes the damage meant for the friendly Vanguard at its Shrine (its own Armor and Aegis apply) |
| **Resonance:** | Triggers at the end of your turn if you control that unit's Shrine, after the Shrine scores |

Expansion cards carry an eclipsed-sun mark. The Deck Workshop's **Set** filter
shows Core or expansion cards only.

The in-game **Field Guide** (the ? button, or *Field Guide* on any screen) has
the full illustrated rules.

---

## Game modes

- **Quick Battle**: pick one of five curated decks (or a saved deck), pick one
  of five AI Wardens from *Standard* to *Master*, and start the match. Two
  clicks from the title screen.
- **Sanctum Draft**: choose an Order pairing, then take one pair from three
  pedestals for 12 rounds. Rounds 6 and 12 are **Mythic Convergences**. You
  always end with a legal 24-card deck that you can take into battle or save.
- **Deck Workshop**: browse all 78 cards with Order, type, cost, phase and
  set filters, tune a starter list or build your own, check the cost curve, and
  share decks as `CL1-` deck codes.
- **Sanctum Trial**: a roguelite gauntlet. Take a starter, saved or freshly
  drafted deck through five bouts: Vaelen, then two of Sera, Oren and Morwen,
  then Malakor, then an *Ascendant* Malakor who starts with 3 Radiance and an
  extra card. After each win, pick one of three Boons: recruit a card, remove a
  card, **Gild** a card (units +1 Power, spells cost 1 less), or take one of ten
  Relics. A single loss ends the run unless you spend your one Ember of Second
  Chance to replay the bout. Runs save automatically and can be resumed from the
  Hub.

Saved decks, your match history, the Wardens you have defeated, your Trial run
and your best Trial result are stored in `localStorage`.

---

## Playing / Deploys

- **Play (stable):** https://celestiallemon.github.io/cinderloom/main/
- **Play (dev):** https://celestiallemon.github.io/cinderloom/dev/

Both are on GitHub Pages and rebuild automatically. Every push to `main` or
`dev` runs `.github/workflows/pages.yml`, which typechecks, tests and builds
the branch, then `.github/scripts/pages.sh` puts `dist/` into that branch's
folder on the `gh-pages` branch. Each pull request from this repo also gets a
preview at `/cinderloom/pr-<number>/`, linked in a comment on the PR and
removed when it closes. `.github/workflows/ci.yml` runs typecheck, tests and
the build on every push and PR to `main` and `dev`.

Branch policy: work lands on `dev`, and `dev` is promoted to `main` when it's
stable.

---

## Quickstart

```bash
npm install
npm run dev        # http://localhost:5173
```

## Verification

```bash
npm test           # Vitest: engine rules, AI, draft, chronicle and art unit tests
npm run typecheck  # tsc --noEmit
npm run sim        # headless AI-vs-AI simulation (e.g. `npm run sim -- 192`)
npm run sim -- 512 --bots   # every AI tier vs scripted bots (rush, wall, kindler, blitz), both seats
npm run build      # production build (code-split, no chunk-size warnings)
npm run e2e        # Playwright end-to-end run against the built app
                   # SCREENSHOT_DIR=/abs/dir npm run e2e also saves 10 screenshots
```

`npm run e2e` serves `dist/` with `vite preview` and drives a cached headless
Chromium through `playwright-core`. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`
if your browser is installed somewhere else. Run `npm run build` first.

## Project layout

```
src/engine/   pure TypeScript rules engine, 78-card catalog, AI, draft, Trial, simulator
src/art/      procedural SVG card art, order emblems, Warden portraits, icons
src/audio/    Web Audio sound engine
src/ui/       React screens (Hub, Draft, Workshop, Trial, Battlefield) and shared components
scripts/      Playwright end-to-end suite
```

Built with React 19, Vite, Tailwind CSS 4 and TypeScript.
