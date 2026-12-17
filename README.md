# ClashLab

ClashLab is an unofficial local battle lab for PokeClash League. Build two teams and test Mega forms, held items, ability ranks, TMs, team order, tactics, and type matchups. Play a match interactively or benchmark it across up to 500 seeds.

## Run locally

Serve the project root over HTTP, for example with `python3 -m http.server 8000`, and open http://localhost:8000. Vercel can deploy the root as a static project with no build step.

## Battle engine and visuals

Interactive battles use the public [PokeClash League](https://pokeclashleague.xyz/) canvas renderer, Clash Arena backdrop, sprite sheets, portraits, and battle effects. ClashLab loads these resources from the game site at runtime. The site must be reachable to load the arena and game data.

The local ruleset and team setup are shared with the benchmark worker. Clash Arena uses the engine's Arena opponent behavior and Arena level cap rules. League uses two controllable teams and its combined level-plus-item cap. Open Sandbox uses League-style combat with unrestricted effective battle levels. Each side can use up to six Pokémon.

Smart Auto Battle is enabled by default for both teams. It estimates damage and survival from engine stats, type multipliers, held items, abilities and TMs; chooses favorable swaps and replacement Pokémon; avoids wasting charged specials on known protection; and requests early Mega Evolution. It keeps the selected lead and respects the engine's swap cooldown. Turn Auto Battle off independently for manual swaps and early Mega activation; the separate Auto Special setting can still be used. The native Arena opponent remains controlled by the upstream game engine. Batch runs use the same local controller as interactive battles. The AI's matchup scores are heuristics, not guaranteed outcomes or a copy of official trainer AI. Both modes read the original sprite frame timings where available. Main-thread drawing and K.O. cards do not change the simulation tick rate or benchmark results for the same inputs.

This is an independent simulator. See the [PokeClash League asset credits](https://pokeclashleague.xyz/#credits) for the original art, including Pokémon sprites and portraits by [PMDCollab/SpriteCollab artists](https://github.com/PMDCollab/SpriteCollab) under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) and battle effects by [pixelfx](https://github.com/patch-gg/pixelfx) under MIT. Pokémon and associated marks belong to their respective owners.

## ClashDex

Open ClashDex to browse the live engine catalog. The scouting screen distinguishes original six-stat base values and BST from PokeClash's four converted battle stats (HP, ATK, DEF, SPD). A level preview shows unbuffed scaled stats; it excludes held items, TMs and ability modifiers. The list can rank original or combat stats separately, include Mega forms, and combine rarity, type, role, ability, TM, range, evolution stage, minimum stat and favorites filters. Profiles show actual engine type multipliers, ability ranks, move names, compatible TMs, item level bonuses and evolution links. Pin two entries to compare their stats. Roster replacement requires selecting an existing slot and confirming. Rankings are attribute rankings, not predicted battle results. Favorites remain in browser storage.

ClashDex also offers visible melee/ranged tabs with contextual counts, sortable stat tables, quick scouting presets, two simultaneous stat thresholds, offensive and defensive type filters, and separate profile sections. Attack range follows the native species role (including Mega forms). The optional bulk index is HP × DEF; attack-rate index is ATK divided by the unmodified engine cooldown, including the ranged 1.5× multiplier. Neither index predicts actual DPS, survivability, or wins.

### Native build projection and held-item forms

ClashDex includes the engine's held-item form records (Arceus plates, Genesect Drives, Dialga/Palkia/Giratina Origin Formes), in addition to base species and Megas. Their original six-stat values are inherited from the species where the upstream file only supplies combat overrides. The build preview invokes the native battle engine's makeMon, Mega Evolution, atkOf and defOf methods in a local read-only worker. It resolves item effects and level caps with EconCore, and displays the configured conditions, cooldowns, PvP synergy and critical/dodge probabilities. Sprite timings are fetched only for an explicitly requested species and may be unavailable. The idealized cycle is a lower-bound estimate excluding movement, interruptions, special use and Quick Claw. Applying a build updates its roster slot only; preview tactics, rule selection, current HP and hypothetical team synergy are not applied to the match. No live game/account APIs are used.

## December 17, 2026 engine sync

The animated arena and benchmark worker load the official browser engine directly. The verified live engine SHA-256 at release was `92f94aefbf34dd96118acb33d6a6af6234fbb26131aa6641357be1a8f2f8cf43`. White and Black Kyurem's Fire and Electric attack coverage, respectively, now appear in ClashDex and feed the team tools without changing their Dragon/Ice defense. The upstream engine owns Overdrive, burn, paralysis, and immunity rules. Team-building estimates do not model the full duration or effects of status conditions. No official account, ranked battle, or event controls are integrated.

## December 16, 2026 engine sync

The arena and benchmark worker now request the same official browser engine directly from PokeClash League. This replaces the December 12 pin at runtime, without republishing a new engine copy. At release, the live bytes were SHA-256 `1bb82f956b62c38faf5109905639b7ea0bb9c9919a8e38caec70c79d64139818`. The official site can change these bytes in the future; engine parity does not imply parity with the live server, accounts, or special event UI. This release includes the Assault Vest/Rocky Helmet range handling and held-item form lookup fixes. The team editor and ClashDex expose Deoxys’s separately selectable Attack, Defense and Speed Formes and native held-item stacking. Animated battles and benchmarks also pass the upstream Mega-specific held effects. The engine includes Winter Safari snowball logic; ClashLab does not expose the live event's snowball control.

## December 12, 2026 engine refresh

Animated battles and benchmarks both load the unmodified PokeClash League browser engine captured December 12 at 23:47 PHT from https://pokeclashleague.xyz/engine.js. The local snapshot pins the exact engine bytes (SHA-256: `a72eba5168a61b3b108abbdc683e858370e5056869848f5a6eb840b2c30cc8fc`), even if the official server changes its copy. Game data and visual assets still load from the official website. This refresh includes Metronome streak resets, Charge meter gains, Quick Draw and Rocky Helmet fixes, and the ranged Mega fix. The live game rolled back the melee timing experiment, restoring the original cooldown and a fixed 0.5-second base step-back. ClashDex and local attack-rate estimates reflect that rollback.

## December 8, 2026 engine refresh

Both the animated arena and benchmark worker request the same release-tagged upstream dependencies (including fusion.js, previously omitted). White and Black Kyurem can be selected for local tests; no official roster or purchase is changed. The release tag busts stale browser caches; it does not pin or guarantee the bytes served by the upstream website. The reference upload's engine SHA-256 starts `6069336ef8a3`; it was locally smoke-tested with Metronome and fused Kyurem. The native upstream remains the combat authority.

## Optional support

The header coffee button displays an optional Solana receiving address, a local QR code, copy action and compatible wallet payment links. It does not collect keys, connect wallets, charge automatically, or gate any simulator features. Tips support independent development, not PokeClash League or its asset creators.
