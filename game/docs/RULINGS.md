# Rulings

Readings of RC529 where the text leaves a gap or an ambiguity. Each one is a single constant or function in the code, so the owner can change it in one place. Line numbers are lines of `source/Heraldry_RC529.md`.

Status: **seed** came with the brief and must be checked against the text by the gate that builds it. **checked** has been compared with the text and implemented.

| ID | Lines | Question | Reading used | Status |
|---|---|---|---|---|
| R-01 | 1707, 1164, 1301 | Does a Monster's AI movement trigger **Reflex Attack**? | Yes. It is voluntary movement up to Speed, which 1301 calls a Move. This affects every melee: put it first in the final report | seed |
| R-02 | 1104, 7621 | When does a Resting Group wake? | At once when its trigger occurs, checked again at the start of the Monster Phase | seed |
| R-03 | 2626, 7729 and others | "In a straight line" on a grid | One unbroken run in one of 8 directions, with every step closer to the target where the rule says "toward" | seed |
| R-04 | 1896, 6868 | Is a damaging Power an "attack"? | No, unless a rule names Powers or says so | seed |
| R-05 | 1776, 10171 | A Hero Knocked Out during their own activation | Relentless Assault still triggers: 1776 cancels effects at the end of the activation, and the Boss acts after it | seed |
| R-06 | 7787, 7653 | An attack listed as an option with no trigger (Acid Spit, 10155) | When both it and the normal attack are legal, choose by Random Determination | seed |
| R-07 | 7681, 8345 | An AI Step whose attack or target is not legal | Not valid. Go on to the next instruction | seed |
| R-08 | 8033, 10305 | Free attacks granted to Resting allies | Awake Monsters only | seed |
| R-09 | 500, 8326 | Two reductions of maximum HP with the same name | Keep the larger | seed |
| R-10 | 5686, 6931 | Conjured walls | Blocking Terrain, placed along squares that nobody occupies. "Touching" means entering a square beside the wall | seed |
| R-11 | 5666, 6513 | Damage triggered by spending AP, against Monsters | Never triggers | seed |
| R-12 | 7011, 7123 | Whose "enemy" in Powers that steer Monsters | 7123: the Monster's, as worded, which can be the caster's own party. 7011 (Monster Lure): an enemy of the caster that the Monster may also attack, so in PvE there is usually none, and the Group uses its normal AI. Say so before the Power is cast | seed |
| R-13 | 5832, 7129 | Whom a controlled Monster may attack | Its allegiance does not change, so only its own enemies | seed |
| R-14 | 4359, 4441 | "If the target has any AP remaining", against Monsters | False. Unconditional AP loss does use the substitute at 7582 | seed |
| R-15 | 2625, 3598 | A Versatile weapon used in two hands | Uses the higher die, but is not a two-handed weapon for Talents | seed |
| R-16 | 3595 | **Sweep** when a modifier applies to only one target | Apply to the shared roll only what holds for every target | seed |
| R-17 | 3421, 3424 | Bonus AV from several items | Equipped-location bonuses stack as printed (3424). A consumable's AV bonus does not add to another *item bonus*: use the higher. Chest AD, printed flat AV, and AV from Powers, Talents, and conditions always add (1622) | seed |
| R-18 | 4878, 5091 | [0 AP] responses with no label | Treat as Reactions, with every limit | seed |
| R-19 | 2840 | **Pickpocket** against Monsters | Not legal. They list no items or coins | seed |
| R-20 | 14841 | When is a Secondary Objective "completed"? | When the party first gains any of its listed Reward. Two list no Reward (11736, 11745): they are hazards, and count as completed | seed |
| R-21 | 14793 | "Primary Objective marker" for the Collapse clock | The markers named in that scenario's Solo/Co-op Objective | seed |
| R-22 | 11943 to 12000 | "Not in Cover" when no attacker is named | Not standing in Cover Terrain | seed |
| R-23 | 13106, 14061 and others | "Near", with no distance | Within 3" | seed |
| R-24 | 12333, 11260 | May Monsters target escorted NPCs? | Only where a rule says so. Area effects still reach them | seed |
| R-25 | 12432, 12799 | "Touches" an object | Uses Interact on it or carries it | seed |
| R-26 | 2645 | Does the player know where a Hidden Hero stands? | Yes. Hidden limits targeting, not knowledge. Mark the piece clearly | seed |
| R-27 | Silent | What may a party know about the opposing party? | Everything on the table and on the Hero sheets: HP, AP, NRG, Luck, conditions, equipment, items, and known Powers. Secret: face-down tokens, simultaneous choices until revealed, standing orders, the rival's style and plans, and all future dice | seed |
| R-28 | 3331, 14709 | How is a one-off PvE party above Level 1 built? | By 6.17: free Levels, starting coins pooled and spent at list price, and the rest discarded. No Hirelings, because no Town Phase comes first | seed |
| R-29 | 14877, 15220 | Rival campaign sides have different numbers of living Heroes | Both field the lower number that adventure. A side with no Hero, and no way to recruit or resurrect one, loses the campaign | seed |
| R-30 | 16403 to 16545 | The worked example places wolves where a 1" grid cannot | The test fixture shifts wolves and blocks squares. The engine is not changed to fit | seed |
| R-31 | 5870, 4.2 | Do Monsters use an Arcane Gate? | No. Their script (9.5) names no such step, and a gate is not a movement mode | seed |
| R-32 | 2.9.9, 890s | Passable ground beneath a bridge, platform, or upper floor | One standing surface for each square. Generated maps never put walkable ground beneath another walkable surface | seed |
| R-33 | 9316 and similar | "Separate an enemy" with a wall | The straight line between the two centres crosses the wall | seed |
| R-34 | 4.5, 5.5.4 | Does a combatant see each Reaction one at a time? | Each side, in 3.6 order, declares one Reaction at a time until it declines. Redirection comes first | seed |
