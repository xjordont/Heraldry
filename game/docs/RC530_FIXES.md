# Heraldry game: fixes to make after the release

**Done in version 1.1.0 (28 December 2026).** The game now plays RC531, which holds these rulings; see `docs/PROGRESS.md`.

Written 26 December 2026 for the game build in game/, to start once tonight's release is out. Source: the owner-approved Claude Doc "Heraldry RC529: draft wording for the open rulings" (https://claude.ai/artifact/MWD9tj9KnwctHS8EGiTH1v).

## 1. Take in RC530

RC530 applies 489 exact patches to RC529 (`editorial/history/RC530.json`; the reasons are in `editorial/proposals/rc530-rules-clarifications.md`). After the game release, follow game/README.md, "When the manuscript changes": npm run extract, npm run pack-data, npm run coverage, then correct each entry whose text changed, with its test and a second auditor's signature. Update docs/RULINGS.md, READINGS.md, and OWNER_QUESTIONS.md so that each settled entry cites the RC530 wording, and close owner questions 1 to 30.

## 2. Rulings the book already answers, but the game reads otherwise

These need no rulebook change. The game should follow the text.

### Rulings R-30 to R-334
- **R-32 Bridges over passable ground:** 2.9.1 (884) lets a supporting surface control its squares "without replacing terrain below it".
- **R-36 Base dice:** dice a rule grants as "additional base damage dice" are base dice (1501, 2732); only plain "additional XdY damage" is bonus dice.
- **R-51 Learn to Play hand swaps:** A.3 (16171) allows a 0 AP swap before any action or Reaction, even when something in hand would do.
- **R-66 Smash:** 4.6 (1459) adds no LOS requirement, so Smash may be aimed at an unseen enemy.
- **R-90 Several coatings:** 7.14.1 (4318) lets coatings stay together; each attack picks one.
- **R-97 Shadow Teleportation:** it lists no LOS requirement, so none applies (1355).
- **R-103 Leviathan Ink:** Wallcrawlers do cling (7776), so the Ink makes them fall and go Prone.
- **R-106 Death Angel Ichor:** it blocks only being "returned to play" (resurrection) this round; Injuries results that restore HP still apply (5801, 1817).
- **R-145 Deep Elf Magic:** no Empower options (5360, 17476).
- **R-172 Pack Tactics:** any other allied combatant counts (7752).
- **R-177 Miasma Cloud:** an Aura moves with its source (716).
- **R-186 Arcane Rebound:** by 2.1 (461) a "1 combatant" target cannot be the caster, so as written the mishap only replays helpful self Powers. Fix at 5411: replace "If its unempowered effect could legally target the caster, resolve that effect against the caster." with "If the Power is harmful and chooses combatant targets, resolve its unempowered effect against the caster as its only target, ignoring its target restrictions."
- **R-192 Ending an ongoing Power effect:** Temporary HP and conditions a Power applied both count (3408).
- **R-208 Teleporting beside an enemy:** "enemy" is the caster's (461). If you want the moved combatant's enemy instead, write "adjacent to one of their enemies" at 6406, 6469, 6639, 7257, and 7477.
- **R-219 Mind Link:** an unqualified "ignore Cover" also ignores Darkness Cover (812), as in Q3.
- **R-224 Deep Shadow:** Darkvision does not help; only a **Light Source** allows LOS there (13258, 13331).
- **R-250 Elevation and Cover:** a combatant crossing the sight line gives Cover at any elevation (955).
- **R-255 Flying over Impassable Terrain:** a flyer cannot end movement overlapping it (937), except on a stable upper surface.
- **R-265 North:** the Setup Roll-off winner sets the axis on a short edge (11099, 11101).
- **R-271 Two same-named instances:** one applies at a time, and the other waits (500).
- **R-277 Checks against a Hero for Luck:** a Casting Check aimed at the source counts (971).
- **R-284 Luck rerolls:** bonus dice are rerolled too (973).
- **R-286 Stunned and Sleeping:** no 0 AP actions or paid uses either (1972, 1986).
- **R-287 Summons placed outside an activation:** if no activation is in progress, they activate right after the Power resolves (5342).
- **R-323 Summon kills:** they earn no Coin Value (590 beats 7564). Change 7564's "party-controlled combatant" to "party-controlled Hero or Hireling" so the two lines agree.

### Readings D-1 to D-1116
- **Core:** D-22 a dropped marker stays in its own space (590). D-39 allies cannot target a Hidden ally either (1890). D-89 AP spent on Reactions counts for 1075. D-129 to D-131 the controller orders flat mitigation when the order matters (1509). D-158 being Knocked Out does not end Hidden (1906 to 1914). D-322, D-1073, D-1079 Pull and Push are "up to" (1363).
- **Heroes:** D-191 the shared-control stand-in applies only when the Leader's player is absent (2026). D-205 Animal Companions are Hirelings (3256). D-219 the +2 takes the bonus die's damage type. D-227 Performer's 1 comes off the final damage. D-251 Savvy also excludes extraction and scenario scoring (2650). D-299 Quick Cast loses no NRG when no spell is declared, and applies to \[2 AP\] Reaction spells. D-305 Psychic Echo needs no LOS, so Hidden enemies may be chosen. D-318, D-333 the once-per-activation reset is the holder's own. D-319 companions make Infernal Bolt's Check.
- **Equipment:** D-327 no Ritual scrolls exist (4456). D-346 shared-roll penalties need any target. D-364 Oil of Light stays with the item. D-395 a carried objective may still be carried (11025). D-403 Hollowheart applies to a Boss as written (10165). D-445 Magic Circle's Slide is forced movement. D-454 setting a Lantern down in your own space is a free drop (1201). D-455 doors are not locked unless marked (1238). D-464 passive shield effects keep working while Knocked Out. D-469 the Aegis penalty applies to the whole shared roll. D-482 "ignore Cover" ignores Darkness Cover. D-485 scroll use is not casting an Arcane Spell. D-511 Vane's Notes are applied at setup. D-512 the Grimoire's HP loss comes after any Arcane Mishap.
- **Powers:** D-515 Vane's Formula may spend the last HP. D-523 any Check a hostile Power instructs counts for 5288. D-533, D-554 a ban on casting does not stop scrolls. D-539 Arcane Salvo assigns at declaration (5517). D-544 Dispel's effect is chosen at declaration. D-575 "cannot have their AP reduced" does not cover NRG. D-583 ignore Cover includes Darkness. D-597 a Shift passing through range triggers. D-610, D-619, D-715 ends movement includes forced movement. D-616 a 0 AP attack stays legal under 7286. D-628 collapsing terrain wakes a Group by itself (7626).
- **Monsters:** D-644 Stalwart cancels Fatal's larger dice (7762). D-663, D-869 Resting Bandits can make granted free attacks. D-667 Binding Roots changes the space only on a failure (7793). D-676 Grave Bolt reaches 18" (7665). D-684 a Light Source does not stop Transparent's Hidden (8807). D-688 Surface Ambush burrows only if a Burrow route makes the whole move. D-694 an invalid Form the Line step lets the script go on (7681). D-704 Reach does not change Engagement (3593). D-726 an area rolls once (752).
- **Scenarios:** D-813 near means within 3". D-815 the Crumbling Ice Archway is Open Terrain (857). D-824, D-840 the rolling party designates objective terrain (11181). D-847 a natural 1 also applies the Failure result (523). D-854 the gust line rolls once. D-864 Stones are placed before Monsters (11112, 11113). D-866 adjacent includes diagonals (17965). D-867 scrolls do not trigger Wild Magic Flux. D-887, D-992, D-998 only real attacks trigger "attacked" rules. D-906, D-979 "moves within" is the combatant's own Move or Shift. D-936 the Commander's Darkness does not block LOS (797). D-983 the Sandwyrm uses the nearest placement to the chosen point. D-1009 the second Sprout Group arrives Awake (11033). D-1097 only the Satchel carrier may leave (1374). D-1109 the later markers keep 4" from the fourth.
- **Campaign:** D-1028, D-1029 a Costly Victory does not cut coins already banked (Q20). D-1037 the recovering Hero chooses which items to take (15171). D-1052 an ignored condition is never gained (15316).

### Newest entries (R-335 to R-343, D-1117 to D-1143)
- **D-979 Pressure Plate (14005):** only a Hero's own Move or Shift counts as moving within 1", flight included; a Push or a teleport does not. The build's R-325 and R-327 need the same change.
- **R-337 Etherealness (4263):** the nearest legal space may be a pit floor for anyone; the build's limit is not printed.
- **D-1133 Sorcery previews (5309):** the Casting Check also decides a Critical Cast and Sorcerous Backlash, so the preview should show both.
- **D-690 Dominate (8977):** RC530 skips Knocked Out Heroes; the game's revised reading picks them.
- **Owner question 29, Cursed and full cures:** both the Potion of Vitality and the Scroll of Heal restore HP before ending conditions, so a Cursed target regains no HP from either.

### Follow-ups added 27 December

- **Q10 Reach Monsters (9.5 C, step 3):** RC530 now lets a Reach Monster attack a standing Primary Target that is already within its melee distance when no legal route makes it Engaged this activation. The frozen game does not attack there.
- **Rampage (Gnoll):** RC530 Shifts toward the nearest enemy above 0 HP. The frozen game finds the downed Hero nearest and does not Shift.
- **Scrolls and Range (R-198):** a scroll applies the rules about its Power's effect, so a scroll that teleports another combatant keeps the destination within the scroll's printed Range and the user's LOS. The frozen game applies the limit to Powers only.

### Found in the finished build (27 December)

The game's readings below differ from RC530. RC530 holds unless the owner decides otherwise.

- **Sealed Gateway (The Guardian's Test):** the archway is Blocking Terrain until the Gateway opens; the game treats it as Open Terrain.
- **Activation options (R-06):** a Monster uses the option whenever it is legal; the game chooses randomly between it and the normal attack.
- **Relentless Assault inside Command the Moment (D-85):** the Boss acts before the outer activation resumes; the game waits until it ends.
- **Free attacks (D-373):** only attacks the text calls free; the game also treats "for 0 AP" attacks as free.
- **A party that is down (R-44):** every Hero Defeated; the game keeps a party in while something could still heal it.
- **Searing Blood when the caster falls:** the outer Sorcery stops (5.8); the game resolves it.
- **Boss restrictions from zones and Auras (D-718):** 9.7 gives the Boss its penalty whenever an enemy effect would restrict it, zones and Auras included; the game spares it the penalty for those. The owner chose the book on 2026-12-28, so the game should apply the penalty.
- **The Bandit's Toll Barricade:** it now spans the Trail; the game leaves the rest of the Trail open beside it.
- **Creature types:** the Great Forest Boar, Broodmother Spider, Great Swamp Serpent, and Giant Leech Swarm are Beasts, and the Old Growth Treant is a Plant (so it is immune to Poisoned and Bleeding).
- **The other follow-ups** (ids ODD-, GA-, GB-, GC- in `editorial/history/RC530.json`) mostly write down what the game already does. Check each changed ledger entry after the re-parse.
