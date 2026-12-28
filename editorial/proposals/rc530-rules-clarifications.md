# RC530 rules clarifications: the decision record

**Status:** applied as **RC530** (489 exact patches in `editorial/history/RC530.json`, from the batch `rc530-rules-clarifications.json` beside this file). Owner approval: Claude project thread, 2026-12-26 ("Answer all outstanding rules questions in the draft wording doc...", then "Ok fix all that", "Both", and "Keep working on this").

This is the owner-approved record of each decision, exported from the Claude Doc "Heraldry RC529: draft wording for the open rulings" at revision 19. It explains why each RC530 change was made. Line numbers cite RC529. Later sections override earlier ones where they revisit an item. Sections 8, the built-otherwise readings in 10, and the built-otherwise entries in 11 and 12 need no rulebook change; they are game fixes, listed in `game/docs/RC530_FIXES.md`.

Items left out of RC530: none. Two follow-ups were added on 2026-12-27 after the game showed their effect in play: Q10 lets a Reach Monster attack a standing target already in reach when it cannot become Engaged this activation (9.5 C step 3), and Rampage Shifts toward the nearest enemy above 0 HP, since under X2 the Hero just brought down would otherwise always be nearest. Two review choices differ from the wording below: the Tier 5 Enhanced Shield Table keeps its Tier 4 special shields (only the two Legendary Artifacts were removed), and the Town Phase news line in D-4 reads "When the Town Phase ends, both parties reveal any changes to their open information."

Dec 26, 2026

Draft wording for every ruling in the checked list, with each open question settled. Each choice favours the reading most consistent with the rest of the book, the shortest wording, and the least to track at the table. Nothing has gone into the manuscript or the build. Line numbers are RC529 lines.

Each entry gives where the text goes, the draft, and a note where it helps. **Add** means a new sentence after the quoted line. **Replace** means new text in place of the quoted text.

## 1. The two named first

**R-01 Reflex Attack from Monster movement.** 5.5.4, Trigger (1707). Add after the first sentence:

> A **Monster's** movement under **Monster AI** counts as a **Move** for this trigger unless the rule that moves them says otherwise.

Why: Monster movement is voluntary movement up to Speed (1301), and 5.5.4 lists no exception for it.

**R-04 Damaging Powers are not attacks.** 8.2, end of Powers and Critical Hits (5332). Add:

> A **Power** is not an attack unless its entry says so. A rule that refers only to attacks does not apply to **Powers**.

## 2. Open, where my pick differs from the build

**R-06 Acid Spit and other activation options.** 9.6, Interpreting Monster Special Abilities (7787). Add:

> If the activation option and the **Monster's** normal attack are both legal, the **Monster** uses the activation option.

Why: 9.5 A already says a Monster uses an optional ability whenever it can (7653), so no roll is needed. The Black Dragon breathes Acid Spit whenever an enemy is within 8".

**R-08 Free attacks for Resting allies.** 9.4, Resting (7618). Replace the bullet with:

> **Resting:** The group does not activate and only wakes when a wake-up rule is met. A **Resting Monster** can still make a free attack that another rule grants them. Making that attack does not wake their group unless a rule says so.

**R-10 What "touches" a conjured wall means.** 2.7.3, new paragraph after the area shapes:

> **Walls:** A **Power** that creates a wall places it only in spaces that no combatant occupies. A combatant touches a wall when the wall is created in a space adjacent to theirs, or when they enter a space adjacent to it. In **Grid Mode**, adjacent includes diagonal squares.

**R-12 Monster Lure.** Monster Lure, Effect (7011). Replace "the nearest enemy combatant within **12"**" with:

> the nearest visible enemy of that group within **12"**

Note: this keeps Lure usable in solo play, and adds the "visible" that 9.5 E has.

**R-22 "Not in Cover" when no attacker is named.** 2.8.4, new paragraph after 801:

> When a rule asks whether a combatant is in **Cover** and names no enemy, they are in **Cover** if they occupy **Cover Terrain** or an area that provides **Cover**.

And Ashfall Blackout (11954): replace "each combatant that is not in **Cover**" with "each combatant that does not occupy **Cover Terrain**". Otherwise its own Darkness puts everyone in Cover.

**Q10 Reach Monsters closing in.** 9.5 F, Movement Priorities item 3 (7699). Replace with:

> 3. ends in the nearest legal position from which they can attack the target. If the target is not **Knocked Out**, that position must leave the **Monster** **Engaged** with the target.

**Q18 Agile and throwing knives.** Agile (3582). Replace the trait's text with:

> The second weapon attack you make during an activation with this weapon, or with another weapon from the same entry, does not suffer **Disadvantage** from **Multiple Attacks**.

Why: Agile on Throwing Knives and Javelin then does what its printing promises, and each knife stays its own weapon for **Thrown** (3607).

**Q19 Critical Cast on a buff.** 8.2, Critical Casts, buff bullet (5325). Replace "Increase one printed **AV**, mitigation, **Check**, or **Speed** bonus by **+1**" with:

> Increase one printed **AV**, mitigation, **Check**, or **Speed** bonus by **+1** for every combatant that receives it

**Q22 What the Grand Hall sells.** Grand Hall, Buy and Sell Goods (15482). Replace its first two sentences with:

> Buy mundane weapons, armour, shields, adventuring gear, **Tier 1–2 consumables**, and enhanced items below **Rare** from any Enhanced table at list price. Permanent special items require **Commission Rare Item**.

Why: 7.5 already sets availability by rarity (3432 to 3435), so one test decides every item and nobody needs to know which table it came from. Tier 5 and Enchanted +5 stay barred by 15483.

Result: Palesteel, Sacred, and Adamantine items below +3 can be bought, and the build already does this. This replaces my earlier Tier 1 and 2 table reading.

**Q24 Burning in water.** 5.9, Burning (1874). Replace "**Burning** also ends when you enter water or a rule removes it." with:

> **Burning** also ends when you enter a space of water or a rule removes it. A combatant in **Shallow Water** or **Deep Water** cannot become **Burning**.

**Q26 Goblin Ambush Signpost.** Greenmark 4, Special Rules (11219). Replace the first sentence with:

> If a Hero fails the Check to read an active Signpost, or ends their activation within **2"** of an active Signpost that has not been read, mark that Signpost as triggered and place **1d3 Beastman** within **3"** of it, using the canonical bestiary entry.

Why: a Hero can walk up and read the Signpost in one activation, as the original sentence assumes. A failed read, or loitering beside an unread sign, springs it.

**Q28 Curse of the Drowned Spirit.** No change to the book. Only the build's panel is wrong: a lone Hero can lift the curse with a potion (4292, 4304).

## 3. Settled by the text, with optional clarifications

The build should follow the book here. These sentences only make the book harder to misread.

**R-19 Pickpocket.** Pickpocket (2840). Replace "Choose one visible enemy" with:

> Choose one visible enemy Hero or Hireling

Why: Monsters carry nothing to steal, and this stops Pickpocket being a cheap Shift 2" against them. The Shift stays as printed.

**Q3 Ignore Cover and Darkness.** No change needed (812 already says it).

**Q4 Temporary HP and Blood Price.** 5.4.2 (1582). Replace the first sentence with:

> An **HP** cost that a combatant chooses to pay is paid from current **HP** and cannot be absorbed by **Temporary HP**. **Blood Price** is not such a cost.

**Q8 Injuries with all 17 lingering injuries.** 5.8 (1811). Replace the last sentence with:

> If that Hero already has all **17** lingering injuries, apply no additional lingering injury, but resolve the rest of the rolled result normally.

**Q20 Costly Victory.** 10.5.11 (14851). Replace "multiply total coin rewards by **3/4**" with "multiply the total of these coin rewards by **3/4**". Coins a scenario banked at once are then plainly safe.

## 4. Open, where my pick agrees with the build

**R-02 Waking.** 9.4, after the wake-up list (7621). Add:

> A group wakes as soon as a wake-up rule is met. At the start of the **Monster Phase**, also wake each **Resting** group that has a visible enemy in its **LOS** within **12"**.

**R-03 Straight lines on the grid.** 4.4.3, add:

> In **Grid Mode**, movement in a straight line is a run of squares in one of the **8** directions. Movement toward a point must reduce the grid distance to that point with every square.

**R-12 Stampede.** No change needed with the Monster Lure fix above, but for parallel wording replace "the nearest enemy that Monster can see" with "the nearest visible enemy of that **Monster**" (7123).

**R-14 Losing all remaining AP.** 9.1, after 7582. Add:

> A rule that makes a combatant lose all remaining **AP** makes a **Monster** use this substitute. A rule that applies only if the target has **AP** remaining has no effect on a **Monster**.

Why: one test for every AP rule against Monsters. Any AP loss uses the substitute, and any condition on remaining AP is false.

**R-15 Versatile.** Versatile (3598). Replace with:

> If used two-handed, use the higher listed damage die. A **Versatile** weapon used two-handed is not a two-handed weapon for other rules.

**R-16, R-275, and Q2 Shared rolls.** 2.7.3, shared-roll procedure (after 744). Add:

> A modifier that helps the shared roll applies only if it holds for every target. A modifier that hinders it, including **Cover**, applies if it holds for any target.

**R-18 \[0 AP\] responses.** 4.5, add:

> A **\[0 AP\]** effect used in response to a trigger is a **Reaction**, even if its entry does not say so.

**R-20 Completing a Secondary Objective.** 10.5.10, add:

> A Secondary Objective is completed when the party first gains any reward that its entry prints. An entry that prints no reward is completed automatically.

Consolation rewards count too, such as the coins for a wrong Cairn in Nomad's Stash (11742). Any printed reward gained completes the objective.

**R-21 Collapse.** 10.5.7, Collapse (14793). Add:

> Primary Objective markers are the markers that the scenario's Solo/Co-op Objective requires.

**R-23 "Near".** Scenario field reference (near 11054). Add:

> "Near" means within **3"**.

**R-24 Escorted NPCs.** Section 10, add:

> **Monsters** do not choose a scenario NPC as a target unless a rule says so. An area that affects each combatant affects them; an area that affects each enemy does not.

**R-25 Touching an object.** Section 10, add:

> A Hero touches an object when they **Interact** with it or carry it.

**R-26 Hidden positions.** 5.9, Hidden (1890). Add:

> A **Hidden** combatant's position is known to every player.

And Observant (2645, 17299): replace everything after the first sentence with "Once during each of your activations, you may **Spot** for **0 AP**." Observant then still finds Hidden enemies faster, using a rule players already know.

**R-27 Open information.** 2.1, add:

> Everything on the battlefield and on each Hero record is open to every player unless a rule makes it secret.

**R-28 One-off solo parties above Level 1.** 10.5.1 (14709). Add:

> To start a one-off solo or cooperative adventure above Level 1, build the party with **6.17**, without Hirelings.

**R-29 Rival campaign, unequal Heroes.** 11.1 (15087). Replace with:

> A party may field **1, 2, 3, or 4 Heroes** in its Active Party. The default and competitive standard is **4 Heroes**. When the parties do not have the same number of Heroes able to adventure, both field the lower number.

Then add: "A party with no Hero able to adventure, and no way to recruit or resurrect one, loses the campaign." Without it, a side with no Heroes stalls the race.

**Q1 "Once during each activation".** Standardize talents to "Once during each of your activations", the wording of 4.1 (1195). Cataclysmic Pulse (3155) and Marked for Death (2874) are the first to change.

**Q6 "Each enemy within X".** 2.7.3, add:

> An effect that affects each enemy or combatant within a distance of its source is an **Aura** and rolls its damage once.

**Q11 Climbing one square over.** 4.4.8, add an Example:

> *Example: A Hero climbs a 2" wall to stand on the square beyond it. The climb costs 4" and the step onto the top square costs 1", for 5" in total.*

**Q21 Swarm clock.** 10.5.7, Swarm fail condition (14794). Replace "If all Monster Groups are **Awake** and" with "If Monster Groups remain, all of them are **Awake**, and". A party that destroys every Group has beaten the swarm.

## 5. Other errata from the check

- **Hide and losing Hidden (1251, 1910):** add "and has **LOS** to you" after "no enemy is within your **Hide distance**" (1251), so both rules match.
- **Subterranean Spring of Vigour (11462, 11463):** replace "4 total across both parties" with "no more drinks in total than there are Heroes in play, to a maximum of **4**", and "the fourth drink" with "the last drink". Any party size can then finish it.
- **Draining Touch (8326):** no change. Repeated drains from one Wraith don't add up, so there is one number to track.
- **Ice Prison and Frost Coffin (5666, 6513):** no change. Monsters are still Immobilized and simply ignore the AP rider, as 9.1 intends.
- **Blessed Weapon (2959):** no change. Its +2 holy damage working with Wrath of Faith is a natural pairing and adds nothing to track.

## 6. Five leftover questions from the first check

**R-17 A potion's AV against stacked item AV.** 7.4, after 3424. Add:

> **AV** bonuses from equipped locations add together into one item bonus. A consumable's **AV** bonus replaces that total if it is higher.

**R-21 Collapse markers in three scenarios (12612, 12922, 12988).** Extend the R-21 sentence to: "Primary Objective markers are the markers that the scenario's Solo/Co-op Objective requires, while they lie on the battlefield uncarried." With no markers yet, as in 12612, 14802 already covers the clock.

**Umbral Veil and Light (8859).** Add after "The area blocks **LOS** until the end of the round.":

> A **Light Source** removes the **Darkness** but not this **LOS** block.

Why: 2.8.2 (789) has Light remove Darkness "but not any other source of Cover", and the block is the area's own rule.

**Steering a Push into a Collision.** Settled by the Push wording in section 7 (R-108 and R-298): the controller picks the distance and each square, so they may steer the target into a wall for a **Collision**.

**Rally the Damned (10305).** Add after "make one free melee attack against the nearest enemy in range.":

> The placed **Forsaken Knights** also make this attack.

Why: a free attack is not an activation (R-08), and the Knights are allied Undead within 8".

**Two clashes with earlier entries, resolved.** Q24 now says a combatant in water cannot become Burning (R-307's reading, simpler at the table). Q4 stays: Temporary HP absorbs Blood Price, so the build's R-302 needs changing. Q1 stays: "Once during each activation" renews only in the holder's own activation, so the build's R-326 needs changing.

## 7. Rulings R-30 to R-334, settled

All 305 later rulings were checked against RC529. About 140 already match the book and need nothing, and 25 are answered by the book but built otherwise (section 8). The rest are settled below to the same standard, with rulings that ask the same question merged into one sentence. Each line gives where the text goes, then the wording.

### Core rules (chapters 2 to 5)

- **R-34 Reaction order (1431).** Replace "Use **3.6** when declaration order matters." with "Declarations are open. Each side, in **3.6** order, declares all its Reactions to the source before the next side declares, and cannot add one after its turn has passed."
- **R-40 Weakened and Powers (1992).** Replace "Your attack damage rolls are made with **Disadvantage**." with "Damage rolls of your attacks and damaging **Powers** are made with **Disadvantage**." Otherwise the Weakened backlashes (5419, 5439) do nothing to a caster.
- **R-47 Non-magical weapon damage (after 3404).** "**Non-magical weapon damage** is all damage dealt by an attack not made with a magical weapon, natural and Monster attacks included."
- **R-57 and R-223 Leaving the battlefield (after 1375).** "A combatant allowed to leave does so by spending **1"** of voluntary movement, a **Shift** included, past that edge from a position touching it. Forced movement and **Teleportation** never leave the battlefield unless their rule says so."
- **R-69 and R-131 Monster attacks (after 7572).** "Every attack in a **Monster's** or **Summon's** Attacks entry is a melee or ranged weapon attack by its range. It is not magical unless its profile says so."
- **R-77 Flat damage bonuses (after 1503).** "A flat damage bonus to an attack or **Power** applies once to each combatant it affects, however many damage rolls that source makes."
- **R-78 and R-130 Dodge is not resisting (after 529).** "A **Check made to resist** an effect is a Check that the effect itself requires. **Dodge** and other Reaction Checks are not."
- **R-82 Several rerolls (after 979).** "Different rules may each reroll the same roll once, in any order its controller chooses. Each new result replaces the last."
- **R-94 Becoming Immune (after 1632).** "**Immune** to a condition means the combatant cannot gain it. A combatant who becomes **Immune** to a condition they have loses it."
- **R-99 Ranged Powers (after 5281).** "A **ranged Power** is one with a **Range** other than **Self**, including an **Area of Effect** placed within that Range."
- **R-101, R-217, and R-318 Bans on Special Abilities (after 1205).** "A rule that stops a combatant from using **Special Abilities** stops their activated Special Abilities, their **AI Step** abilities, and any Special Ability that would resolve during their own activation. Passive Special Abilities, **Auras**, and abilities that trigger outside that activation still apply."
- **R-108 and R-298 Push and Pull (1371).** Replace "Move the target as far along the forced movement path as possible and stop them at the last legal position." with "The controller of the effect chooses the distance, up to the listed maximum, and each square. If **Impassable Terrain**, **Blocking Terrain**, or another combatant stops the target before that distance is spent, the target suffers a **Collision**."
- **R-112 and R-210 Who an effect "within X" reaches (after 743).** "An effect on combatants within a distance or in a placed area applies to those there when it resolves; they keep it if they move away. An **Aura** centred on a combatant moves with them and affects whoever is inside."
- **R-154 and R-205 Reactions that need damage (after 1433).** "A Reaction whose effect applies only if the source damaged you treats that as its pending trigger: commit its costs on declaration, and pay them only if the source damages you." Rewrite Counter Attack (2624) to match.
- **R-159 Uses without "may" (after 439).** "A limited-use benefit written without **may** is not optional: it applies at its first qualifying occasion."
- **R-169 and R-202 Entering an area (after 710).** "A combatant **enters** an area when they move, are moved, or are placed into it. An area moving onto a combatant does not make them enter it."
- **R-173 Default durations (7792).** Replace its second sentence with "Otherwise, if a Special Ability creates a condition or other ongoing effect and lists no duration, it lasts **until the end of the round**."
- **R-193 Centre of an even square (after 739).** "In **Grid Mode**, the centre of a placed square or rectangle is its origin square."
- **R-197 Pushing away from a line (after 1367).** "A **Push** directly away from a line moves the target at right angles to it. If the target's centre lies on the line, the controller of the effect chooses the side."
- **R-201 A Total Miss uses up "next" effects (after 1548).** "A **Total Miss** still uses up an effect that applies to the next attack, damage roll, or damage instance."
- **R-207 and R-236 "Moves within" a distance (after 1453).** "A combatant **moves within** a distance when their own **Move** or **Shift** enters or continues within it. Forced movement and **Teleportation** do not count." At 11241, roll once for each such movement and once for each enemy that newly becomes visible within **12"**.
- **R-212, R-213, and R-227 "Ends movement" (after 1359).** "A rule that triggers when a combatant **ends movement** applies when any **Move**, **Shift**, or forced movement ends. **Teleportation** is placement and never triggers it." The build's R-178 changes to match.
- **R-220 Speed reductions (after 1295).** "A rule that reduces, halves, or sets a combatant's **Speed** applies to every movement Speed they have, including **Fly**, **Climb**, **Swim**, and **Burrow**."
- **R-251 Cone and line directions (725).** Add to the Grid Mode row: "Its centreline runs from the centre of the origin square through the centre of another square."
- **R-252 Combatants on different floors (after 627).** "Two combatants' spaces overlap when their footprints overlap, unless a solid floor, roof, or platform lies between them."
- **R-256 Forced movement in the air (after 1379).** "A target moved while airborne keeps their elevation and ignores ground-based terrain costs and hazards."
- **R-258 Failed Jump over a street (after 1405).** "Lower ground between the takeoff point and the landing point counts as a gap, even where it could support the combatant."
- **R-270 Comparing same-named effects (500).** Replace "Apply the instance with the strongest numerical effect." with "Apply the instance with the strongest numerical effect, comparing dice by their highest possible result and limits by how far they restrict."
- **R-282 What locks out Hidden (826).** Replace its last sentence with "**Spot**, **Search**, and any other rule that names **Hidden** or **Invisible** and ends it trigger this restriction; the other end conditions in **5.9** do not."
- **R-283 Luck and poison damage (4315).** Add: "The poison's damage is part of the attack's damage roll; **Luck** cannot reroll it separately."
- **R-285 and R-115 Knocked Out Heroes (after 1938).** "Your conditions, worn items, **Auras**, and other ongoing effects continue, but your Special Abilities and item effects do not trigger." This means an item's retaliation does not fire when the attack Knocks you Out.
- **R-290 Falling at the end of an activation (1776).** Add after "...do not trigger;": "this also applies when an end-of-activation effect reduces the Hero to **0 HP**."
- **R-291 Simultaneous effects that end each other (after 1158).** "Before each effect resolves, check that it still applies. An effect that has ended, or whose holder has left play, does not resolve."
- **R-293 and R-294 Ordering simultaneous effects (1154).** Add after 1154: "An effect belongs to the side or Monster Group of the combatant it is on." Replace step 4 with "4. Terrain effects, then weather, then hazards, then scenario effects. Effects from one rule resolve in the order that rule lists them."
- **R-299 One Block against several damage effects (after 1649).** "Roll the shield once. For each effect in order, apply your other **AV** first; the shield's **AV** reduces what remains, and any unused amount carries to the next effect."
- **R-300 Damage after an attack resolves (1576).** Replace "is a separate source." with "is a separate source with its own **Reaction** window. It is not a delayed effect; a delayed effect resolves at a later timing, such as the end of the round."
- **R-303 Falling during your own action (1776).** Replace "skip the Hero's remaining actions" with "stop the action under way where it is, skip the Hero's remaining actions", and add "This holds even if the **Injuries Roll** returns them to their feet." A Sorcery whose Blood Price fells its caster therefore does not resolve.
- **R-305 Two copies of Frightened (1850).** Replace "keep the longer duration" with "keep the copy with the longer duration, including its source".
- **R-309 Item requirements (end of 3386).** "Check requirements against the Hero's recorded scores and other equipped items. Potions, Powers, conditions, and other temporary effects never help or hinder."
- **R-310 Damage riders (after 1576).** "Damage that another rule deals because of an attack or **Power** is not that source's damage roll: it gains none of that source's bonuses, **Critical Hit** effects, or coatings."
- **R-311 Ending an effect "on" a combatant (end of 3408).** "A rule that ends an effect **on** or **affecting** a combatant chooses among effects applied to that combatant or their held or equipped items, never an area they stand in."
- **R-330 and R-331 Hazards (905).** Replace "no more than once per movement or forced movement." with "no more than once per movement, forced movement, fall, or teleport." Then add: "A **hazard** is **Dangerous Terrain** or any area or marker whose rule harms, tests, or attacks a combatant who enters it, ends movement in it, or nears it, \*\*Slippery Terrain\*\* included."

### Heroes (chapter 6)

- **R-49 Versatile grip (3598).** Replace the trait text with "If your other hand is empty, you may use this weapon two-handed for an attack or **Parry**; it then uses the higher listed damage die." Keep the R-15 sentence after it.
- **R-63 Relentless (2771).** Replace "When you succeed on **Push** or **Trip**, you may make" with "After a successful **Push** or **Trip** resolves, you may make".
- **R-64 Killing Pursuit (2779).** Trigger: "During their activation, an enemy within your melee distance willingly leaves that distance by any means. Forced movement does not trigger this."
- **R-71 Fade from Sight (2845).** Replace "after you **Move**, **Shift**, or **Interact**" with "after you take the **Move**, **Shift**, or **Interact** action".
- **R-72 Shadow Jump (2883).** Replace "You remain **Hidden**." with "The teleport does not end **Hidden**; check it normally when this action finishes resolving."
- **R-74 Trailblazer (2920).** Replace "You ignore additional movement costs from" with "You ignore additional movement costs and movement **Checks** from".
- **R-85 Packspeaker (end of 3204).** "A **Beast** whose activation you direct with a Power counts as a Beast you control during that activation."
- **R-86 Great Eagle (3232, 17222).** Replace "While using **Fly**, you do not gain **Cover** from a terrain feature." with "After you use **Fly**, you do not gain **Cover** from a terrain feature until the end of the round."
- **R-140 "Completing a Move" (2273, 16945, 17095).** Replace "after completing a **Move**" with "after a **Move** ends at its declared final position".
- **R-141 Nimble Escape (2305, 16795).** "Once per round, after a melee or ranged attack that damaged you resolves, you may **Shift 1"** directly away from the attacker, using the **Push** direction in **4.4.6**."
- **R-142 Aggressive (2321, 16722, 16981).** Add after "before taking their first action.": "If several enemies are equally near, choose one; each **1"** of this movement must bring this Hero closer to it."
- **R-146 Nomad (after 2434).** "Terrain or hazards created by a Power, attack, item, or Special Ability do not count, nor does damage from **Falling** or a **Collision**."
- **R-148 Scholar (after 2498).** "An object, inscription, clue, or hazard is non-magical unless its rule calls it magical, enchanted, or arcane, or it creates a Power."
- **R-150 Shepherd (2546).** Replace "if they have **LOS** to another non-**Monster** combatant within **8"** of you that is no farther from that **Monster** than you are" with "if another non-**Monster** combatant within **8"** of you, whom that **Monster** could select, is no farther from that **Monster** than you are". Knocked Out combatants can be selected.
- **R-153 Vicious (2622, 16998).** Replace "When a target you successfully **Push** suffers a **Collision**" with "When a **Push** you cause makes a target suffer a **Collision**".

### Equipment (chapter 7)

- **R-37 What is used up (3400).** Replace the Consumables bullet with "Potions, poisons, scrolls, **Bandages**, and **Waterskins** are expended when used. Adventuring equipment that its use hangs, places, throws, or drives in is also expended; an item sold as a set, such as **Candles (5)**, holds that many uses."
- **R-38 Coating (4315).** Replace "A poison coats **one weapon**." with "A poison coats **one weapon** in your hands. A natural attack cannot be coated."
- **R-54 Unbanked treasure (after 3456).** "A Hero may equip or use an unbanked item normally. An item used up or lost before it is secured is not banked."
- **R-88 Healing potions with no target (after 4176).** "A potion that restores **HP** and names no target may be given to one adjacent ally to drink instead."
- **R-89 Armour oils (after 4176).** "In an oil entry, **Armour** means the Chest armour the user wears."
- **R-91 Oil of Arcane Stones (4197).** Replace "Its next **3** attacks" with "Its next **3** attacks that are not a **Total Miss**".
- **R-92 Oil of Darkness (4215).** Add after "The area does not block movement.": "It does not change adjacency or **Engagement**, and adjacent combatants may make melee attacks against each other."
- **R-93 Oil of Slipperiness (4219).** Add: "This Check replaces the **Slippery Terrain** Check for this area."
- **R-98 Spider Climb (4255).** Add: "You may end movement clinging to a wall or ceiling. If you are still clinging when this effect ends, resolve **Falling**."
- **R-100 Detect movement (4302).** Replace "Detect all movement within **14"**, even through walls, until the end of the round." with "Until the end of the round, you know the position of every combatant within **14"**, even through walls."
- **R-105 Hollow Moon Toxin (4415).** Replace "target cannot cast or be the target of beneficial Powers" with "target cannot cast **Powers** and cannot be the target of beneficial **Powers**".
- **R-109 Moving toward enemies (4501).** Replace "you cannot move toward enemies this activation" with "you cannot willingly move closer to any enemy in your **LOS** this activation".
- **R-110 Dispel and Summons (end of 3408).** "This can end a **Summon** that a Power or special item created, but not a condition, a potion effect, or a scroll effect."
- **R-117 Hidden shot dice (4764).** Replace "but does not explode." with "This does not score a **Critical Hit** or explode; only a die that shows its maximum value does."
- **R-119 Igniting oil (4657).** Replace "If the oil is ignited before the end of the round" with "If fire damage is dealt in the area, or a **Burning** combatant, a lit **Torch**, or a lit **Lantern** moves into it, before the end of the round".
- **R-120 Cael's Vigil Blade (after 4943).** "If you have not yet activated this adventure, you gain no bonus."
- **R-121 "Grows cold" (5104).** Replace "The staff grows cold until the end of the adventure." with "The use is spent."
- **R-122 Visual penalties (4860).** Replace "You ignore visual penalties" with "You ignore maximum **LOS** distances and other visual penalties from **Darkness**, including **Magical Darkness**, fog, smoke, weather, or similar visibility effects, but not **Cover**".
- **R-125 Targeting "through or past" (after 5114).** "A Monster targets through or past the feature when the sight line it uses for that target crosses the feature."
- **R-126 Boots of the Limitless Leap (4865).** Add: "Each **1"** jumped this way costs **1"** of movement."
- **R-128 The Burning Bridge (4965).** Add after "their movement ends before crossing it.": "The threshold does not change the Monster's route under **9.5 F**."
- **R-134 Tithe-Bundle (5068).** Replace "unless you attack them first. This effect ends immediately if you attack any Monster." with ". This effect ends after your first attack, harmful **Power**, harmful **Special Ability**, **Push**, or **Trip** against a Monster resolves."
- **R-136 Strange Slippers (2182).** Replace "if you land in a legal standing space." with "." Every fall already ends in a legal space (1417).

### Powers (chapter 8)

- **R-33 Walls that "separate" (9316, 13781).** Add after "...from this Monster." (13781: "...from the Magistrate."): "An enemy is **separated** when the wall blocks the sight line between them (**2.7.2**)."
- **R-185 Dominate's activation (8977).** Add after "That activation then ends.": "That combatant pays the normal **AP** for that Move and attack and keeps any other **AP**."
- **R-194 Shatter (5700).** Replace "to unattended objects in the area" with "to each object in the area that has **HP** and is not carried".
- **R-195 Time Break (5807).** Replace "These AP must be spent during your current activation." with "Spend these **AP** before your other AP; any of them left unspent are lost at the end of your current activation."
- **R-198 Teleporting someone else (after 1355).** "When a Power teleports another combatant, measure the distance from that combatant; the destination must also be within the Power's **Range** and in the caster's **LOS**."
- **R-199 Checks a zone asks for later (5297).** Add at the end of step 4: "Count only Checks the Power requires as it resolves, not Checks a zone or lasting effect requires later."
- **R-200 Sanctuary against a Sweep (6000).** Replace "On a failure, a non-Boss enemy must choose another legal target." with "On a failure, a non-**Boss** enemy drops the warded ally as a target; if no target remains, they must choose another legal target."
- **R-204 Fixed Blood Price (6457, 6524).** Replace "You lose N HP when you cast X, regardless of the Casting Check result. This HP loss is not reduced by AV." with "Pay its **Blood Price** whatever the **Casting Check** result."
- **R-209 Precognition (7211).** Replace "to one **Check** you make before the end of the round" with "to your next **Check** before the end of the round".
- **R-215 Beast Pacification (7017).** Replace "cannot make attacks unless it takes damage this round." with "cannot make attacks this round. The effect ends if any **Monster** in that group takes damage after the casting."

### Monsters (chapter 9)

- **R-31 Monsters and Powers' gates (7651).** Replace "or use battlefield interactions unless" with "use battlefield interactions, or use gates or other movement offered by a Power or item, unless".
- **R-168 and R-103 Wallcrawler (after 7776 and 7844).** "This **Monster** may end movement on a vertical or overhanging surface, which counts as legal support. In **Grid Mode**, it occupies the square beside or beneath that surface at its current elevation level."
- **R-171 Still Form and Deceptive Light (after 7764).** "While scenery, this **Monster** is not an enemy for any rule and does not wake its Group, but it still occupies its space and may be attacked or affected."
- **R-179 Unyielding Will and immune conditions (after 10165).** "A condition the **Boss** is **Immune** to still counts as one an effect would apply."
- **R-182 White Court Monsters (after 7797).** "A **White Court Monster** is a Monster whose name begins with **White Court**."
- **R-216 Neutral Monster Groups (after 7612).** "Any Monster Group that is not **hostile to all** is a **neutral Monster Group**, even while it is hostile to the parties." Change Wild Cry (5431) to "each such non-hostile Beast becomes hostile".
- **R-247 Groups placed Resting (after 7629).** "Placing a **Resting** group is not a wake-up trigger; it wakes only on a trigger that occurs after placement."
- **R-313 Loud effects (after 7629).** "Measure an **Explosion** or collapsing terrain from any part of its area, and a loud effect from the combatant or object that produces it. An effect is loud only if its rule says loud or names a roar, scream, wail, shout, or other loud sound."
- **R-315 Several combatants named (after 7689).** "When a Monster rule names several combatants to move toward or act on, choose the nearest of them, breaking ties by this hierarchy."
- **R-319 "Moves their full Speed toward" (after 7681).** "An AI Step that moves a Monster **their full Speed toward** a combatant uses **Movement Priorities**. Unless its attack is marked **if able**, the step is valid only if that attack can then be made."

### Scenarios and campaign (chapters 10 and 11)

- **R-44 When a party has fallen (14833, 14834).** Replace the bullets "all allied Heroes are dead," and "all allied Heroes are **Knocked Out** with no legal recovery remaining," with "every allied Hero is **Defeated**,".
- **R-45 When that end is checked (11019).** Add: "Check such a condition when the action or effect that defeated the last Hero finishes resolving, after any **Injuries Roll**."
- **R-53 Swarm and Collapse with no room (14794, 14800).** Swarm: "Wake one **Resting** Monster Group chosen by **Random Determination**. If none remain, the **Awake** Monster Group nearest to an allied Hero..." Collapse: compare only collapse markers "that have at least 1 legal adjacent placement", and "If none has, that advance has no effect."
- **R-55 Withdrawal after the objective (14829, 14843).** Replace "and the primary objective is incomplete" with "and the allied side has not met both its primary objective and its extraction requirement", and at 14843 "and the primary objective incomplete" with "and no victory".
- **R-58 No extraction route (14820).** Replace the sentence with "If the Core Scenario provides no extraction route, any battlefield edge is a legal extraction edge; drop all carried Core Scenario objectives before leaving by it. A route the scenario opens during play is not missing before it opens."
- **R-59 "All surviving Heroes have escaped" (11019).** Add: "This is met only once at least one of that party's Heroes has escaped and none of its living Heroes remains on the battlefield."
- **R-61 Placement in solo play (10.5.2 step 6).** Add: "The allied party makes every alternating placement, and its own zone is the only deployment zone."
- **R-221 The yes/no question (11362, 11525, 11618).** Replace "Ask the opposing party ... chosen by the allied side." with "Secretly look at one face-down marker on the battlefield, then return it face down. If there is none, this has no further effect." The same text serves solo play.
- **R-225 Chasm Fall (13052).** Replace "Any carried items, including the Survey Map, fall into the Chasm and are lost." with "Carried objectives, including the Survey Map, scenario rewards, and unbanked rewards that combatant holds fall into the Chasm and are lost. Equipment is not lost."
- **R-229 Fallen Adventurer (11378).** Replace "If Heroes reach the Fallen Adventurer" with "The first Hero to move adjacent to the Fallen Adventurer claims it for their party at once, at no **AP** cost. If this happens".
- **R-230 Giant Scorpion lured away (11704).** Replace "or lured away" with "or is more than **3"** from the Nest".
- **R-231 Nearest hazard (after 11546).** Covered by the R-331 definition of **hazard** above; no separate sentence needed.
- **R-233 Secret Cache after the Snare (11207).** Replace "Contents are still available after the hazard resolves." with "The Snare is then spent, and an adjacent Hero may take the contents with **Interact \[1 AP\]** and no Check."
- **R-234 Avoiding the trail (11878).** Replace the second sentence with "If no Hero of that party then reaches the end of the trail before the adventure ends, that party gains **2 × (2 + (4 × APL)) Coins** at the end of the adventure. A Hero reaches the end of the trail by moving adjacent to the fake treasure marker."
- **R-237 Grave Spirit (11358).** Add after "hostile to that party.": "They are not an enemy of any other party until a combatant of that party attacks or damages them."
- **R-238 Attuned +1d4 (11466).** Replace "they may add **+1d4** to one **d20** roll" with "before rolling one **d20**, they may declare that they add **+1d4** to it".
- **R-240 Losing-party rolls in solo play (14775).** Replace the last sentence with "Treat any choice a scenario assigns to the party that lost the **Setup Roll-off** as an opposing-party choice. The allied side makes any roll assigned to that party."
- **R-241 "Combat occurs" (after 11019).** "**Combat occurs** when a combatant attacks, deals damage to, or resolves a harmful Power against an enemy. A located trigger is met if either combatant is in that location."
- **R-244 Cinder Lord (14228).** Replace "Party B Hero" with "Party B combatant" in its three places.
- **R-248 Vulture Flock (after 11745).** "The marker moves with the Hero and does not block movement. If the Hero is no longer **Knocked Out**, or leaves the battlefield, before an ally drives off the vultures, remove the marker with no effect."
- **R-263 Who places first (11112).** Replace the sentence with "Whenever parties alternate placing markers, objectives, or Monster Groups and no rule names who starts, the party that lost the **Setup Roll-off** places first."
- **R-264 Alternating Group placement (end of step 9, 11113).** "**Normal alternating scenario placement** follows step 8, and each Group must be at least **8"** from every deployment zone."
- **R-321 Scenario reward items (end of 11031).** "It stays with the Hero who gained it, or the bearer its rule names, and cannot be dropped, passed, stolen, or stored."
- **R-322 Arriving Groups (11037).** Add after "...the placement fails.": "For a Monster Group, place each Monster within **3"** of the arrival point; a Monster with no legal space there waits until the end of the next **Monster Phase** and is not placed if there is still none."
- **R-332 Escaping with the most (after 12015).** "A party with no escaped Hero escapes with **0** Coin Value, and a tie, including one at **0**, names no winner. A bonus for the party that escapes goes to no one if no party escapes."

## 8. Rulings R-30 to R-334 the book already answers, built otherwise

No rulebook change is needed for these. The build should follow the text.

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

## 9. Further errata found in the second check

- **Within 1" on the grid (2.6):** add "A rule that says **within 1"** includes every adjacent square." Otherwise touch-range rules miss a diagonal enemy you can melee.
- **Defeated or escaped (11019):** for "when all Heroes are defeated", add "or when every Hero is **Defeated** or has escaped", so a game with no Heroes left on the table ends.
- **Sanctuary Aura and Mass Sanctuary (4599, 4615):** "allies" leaves out the reader (461). Write "you and all allies".
- **Critical Cast Range option (5326):** delete "increase the Power's Range by 2"", which never matters because targets are chosen before the Casting Check.
- **Primal Reflex (6870):** replace "then **Shift 2"**" with "After the triggering attack resolves, **Shift 2"**", so the AV bonus matters.
- **Allied (461):** replace "An **allied** combatant is on your side" with "An **allied** combatant is an ally".
- **Jumping terrain features (1409):** write "**Impassable Terrain** features" to agree with 844 and 937.
- **Unresolved markers (2.6):** state once that a marker blocks its square unless its rule says otherwise (1333).
- **Named armour (after 4685):** add "Named armour uses only its printed rules", so Sunforged and Frostheart "Full Plate" don't pick up Full Plate's rule.
- **Learn to Play wolves (16413 to 16422):** one Dire Wolf always lands inside the centre ruin; place the wolves "within 2" of the Satchel, outside the ruin".
- **Under Passage (13258):** "about 18" long" disagrees with running edge to edge on a 36" board; write "about 36" long" or shorten the run.
- **Sealed Gateway (12562):** the sealed archway is given Open Terrain; make it **Blocking Terrain** until it opens.
- **Push "up to" (1361 against 1371):** settled by the R-108 wording above.

## 10. The smaller readings (D-1 to D-1116), settled

All 1,116 readings in game/docs/READINGS.md were checked against RC529, holding every decision above as fixed. Most match the book, repeat a ruling already settled, or are about the build only. About 200 were open and are settled below. About 60 the book answers but the build does otherwise; they are listed at the end of this section.

One earlier entry changed as a result: Q22 now sells by rarity, as 7.5 sets availability, so the Tier 3 to 5 items below +3 can be bought.

### Core rules

- **D-24, D-38 Auras with several source squares (739).** Replace "An Aura with more than one source square affects the square if this sight line is unblocked from at least one source square." with "An Aura with more than one source square affects a square only if at least one source square is within the distance and has an unblocked sight line to it."
- **D-25, D-26, D-42 Cover areas on a large target (806).** Replace "determine whether they occupy **Cover Terrain**" with "determine whether they occupy **Cover Terrain**, **Darkness**, or another area that provides **Cover**".
- **D-28 Becoming Small (after 631).** "**Heavy** equipment already equipped when a combatant becomes **Small** stays equipped."
- **D-30 No room to change Size (633).** Replace "If none is legal, the size-changing effect cannot resolve." with "If none is legal, no part of the rule that changes Size resolves, and an action that would change Size cannot be declared."
- **D-36 Sight across a roof (after 684).** "A sight line between two combatants on the same stable upper surface ignores the feature supporting it."
- **D-58 Forced movement right after movement (after 905).** "If forced movement interrupts a movement or follows it at once, the combatant ends movement only where they come to rest, and a hazard there resolves once."
- **D-60 Prone on ice mid-move (915).** Add: "For a combatant who becomes **Prone** partway through a movement, the direction of travel is that of the last square they entered."
- **D-67, D-68 Swallowed combatants and AP (7766).** Replace "A swallowed combatant that uses AP remains eligible to activate" with "A swallowed combatant that uses AP refreshes AP in the **Initiative Phase** and remains eligible to activate".
- **D-75, D-76 Initiative ties (1035).** Replace "3. Roll off again." with "3. Both sides roll Initiative again."
- **D-78, D-79 A swallowed Hero's items (7766).** Add after "...cannot take **Reactions**.": "Their own conditions and item effects that affect only them still resolve. Effects that need a position, **LOS**, or another combatant do not."
- **D-85 Relentless Assault inside another activation (10171).** Add: "This applies even if that Hero's activation was taken inside another combatant's activation. The outer activation resumes afterwards."
- **D-95, D-96 Nested activations (7519).** Replace "even if they already activated this round." with "even if they already activated this round, but not while their own activation is in progress."
- **D-125 One Block across several effects (1439).** Add: "Count the combatant's other **AV** first; each effect spends only the damage the pool actually prevents."
- **D-156, D-157 Tripping what cannot fall (1743).** Replace "If the target is already **Prone**, **Trip** has no additional effect unless a rule says otherwise." with "If the target is already **Prone** or cannot be made **Prone**, a successful **Trip** has no effect unless a rule says otherwise."
- **D-162 Too much in hand after an injury (1809).** Add: "If the Hero holds more than a lingering injury allows, their controller chooses which items to stow."
- **D-167 Perforated Bowel (1827).** Add: "This death happens after the adventure ends, so anything the Hero extracted stays secured."
- **D-185 A failed harmful Power and Hidden (1902).** Add: "A harmful **Power** whose **Casting Check** fails still counts as resolved."
- **D-188 Hidden and several targets' Checks (1900).** Replace "the target makes the first such Check with **Disadvantage**" with "each target makes its first such Check with **Disadvantage**".
- **D-257 Flat-damage attacks (1540).** Add: "Rules that add base damage dice add none to such an attack."
- **D-271, D-273 What is a harmful Special Ability (after 1902).** "A **Special Ability** is harmful only if, as it resolves, it damages an enemy, imposes a condition on them, moves them, or makes them make a **Check**."
- **D-333 "First ... each activation" (after 1753).** "A limit of once during each activation, or of the first of something each activation, resets only at the start of each of that combatant's own activations."
- **D-365 Lost attacks (after 3405).** "An attack lost before its damage dice are rolled does not count toward a limited number of attacks."
- **D-373 Free attacks (3405).** Replace with "**Free attacks:** A free attack is an attack its rule calls a free attack. It cannot create another free attack unless a rule says it can."
- **D-410 "Cannot move" and teleporting (after 1309).** "A rule that says a combatant **cannot move** or **cannot willingly move** also bars teleportation they choose, but not forced movement or teleportation by another combatant."
- **D-418 Separate damage instances (after 1439).** "**Block**, **Dodge**, and **Parry** each answer one damage instance."
- **D-927 Equal nearest spaces (after 3427).** "When several legal spaces are equally near, the combatant's controller chooses among them; for a **Monster**, use **Random Determination**."

### Heroes

- **D-199 Artisan's Hammer (4646).** Add: "It is gear, not a weapon, and cannot gain an Item Quality."
- **D-200 Quality on a knife set (3684).** Add: "An Item Quality on a set applies to every knife in it."
- **D-201 Masterwork pairs (2164, 2168).** Write "a Masterwork Handaxe and a Ring Shirt" and "a Masterwork Spear and a Hide Cuirass".
- **D-204 Glyph of Resurrection (2178).** Replace "Return that Hero to play at **1 HP**" with "Return that Hero to play in that space at **1 HP**".
- **D-221 Ratkin Teeth (2338).** Add: "Teeth are never a **Primary Weapon** or **Off-Hand Weapon**."
- **D-223 Deep Elf Magic costs (2355).** Add: "Empower options and other cost modifiers apply to these costs normally."
- **D-229 Performer (2482).** Add: "An enemy reduced to **0 HP** by that damage does not use this rule."
- **D-233 Dark Devotion (2538).** Add: "If this restores no HP, the use is not spent."
- **D-235 Two Shepherds (2546).** Add: "Another combatant with this rule does not count as that combatant."
- **D-241 Topple (2627).** Add: "If it damaged more than one enemy, choose one."
- **D-265 Reckless Charge and Sweep (2802).** Add: "Against several targets, add it for each target that Move was toward."
- **D-278 Monster Hunter (2915).** Replace "Neutral **Beasts** ignore you unless you target or damage them." with "**Beasts** in neutral Monster Groups ignore you until you target or damage any **Beast** in that Group."
- **D-302, D-1105 Mental Shield (3064, 17300).** Replace "A Power or a source that deals" with "A Power or other source that deals".
- **D-311, D-312 Hidden after an optional Shift (after 3105).** "You may become **Hidden** in this way whether or not you take the **Shift**."
- **D-324 Stormcaller (3203).** Replace "after its damage is rolled" with "after its first damage roll".
- **D-331 Wolf Bite (3230).** Replace "adjacent to at least one of your allies" with "adjacent to at least one of your allies who is not **Knocked Out**".

### Equipment

- **D-335 Placed markers (3406).** Add: "A placed marker whose entry says when it is removed lasts until then."
- **D-336 to D-338 Treasure rerolls (3475, 3476).** In 3475, replace the second sentence with "If the reroll grants any **Legendary Artifact** that party already controls, gain the coins listed by that result and half that artifact's list price instead." Add after 3476: "A reroll repeats the whole **1d100** with the same **Advantage** or **Disadvantage**, and a Treasure roll is rerolled no more than once."
- **D-342 Two Light weapons (3590).** Add: "Both weapons make the same kind of attack, melee or ranged."
- **D-345 Throwing weapons in melee (after 3684).** "A weapon in this table without **Ranged** may also make melee attacks."
- **D-359 Potions of the same type (4177).** Replace with "If two potion effects would grant a bonus to the same value (damage, **AV**, Speed, one ability score, or Checks), apply only the highest. A lower limited bonus is still used up."
- **D-368 Mundane wood (after 4213).** "Mundane wood is any non-magical object or terrain piece plainly made of wood, such as a cart, table, stake, shelf, or wooden door."
- **D-371 Potion of Adaptation (4221).** Replace "caused by weather and non-attack terrain or scenario effects involving" with "caused by weather, or by non-attack terrain or scenario effects involving".
- **D-383 Blindsight and Truesight potions (4277, 4303).** Advantage goes to "a target that, without this potion, would be **Hidden** or **Invisible** or have **Cover** that this potion ignores."
- **D-385 Levitation (4289).** Replace "and ignore all terrain" with "and ignore terrain costs, Checks, and hazards. **Blocking Terrain** still blocks this movement."
- **D-386, D-387 Recall (4291).** "...one empty space adjacent to one allied combatant within **LOS** and **12"** of you. After teleporting, you may make one free attack or cast one non-Reaction **\[1 AP\]** Power without paying its AP."
- **D-392 Ashmoth Dust (4342).** "...and loses **Hidden** and **Invisible** and cannot gain them until the end of the round."
- **D-393 Seastrider (4361).** "...cannot **Shift** or be moved or teleported by allied effects..."
- **D-399 Dragonbile (4387).** Add: "The attacker chooses. An **Enchanted** or special item is not mundane."
- **D-400 Hexblood and Moonwell (4393, 4421).** Add: "An effect grants a bonus if it helps the target. Effects created by the target's enemies never do."
- **D-405, D-412 Nightmare and Eclipse Extract (4409, 4435).** "**Allied abilities** are Powers, scrolls, items, Talents, and Special Abilities used by an ally."
- **D-408 Void Leech (4417).** "...and the attacker gains the NRG the target lost."
- **D-413, D-414 Void Widow (4436).** Add: "A Monster's printed **AV**, **Temporary HP**, and condition **Immunity** still apply."
- **D-416, D-417 Returned Heroes (4481).** Add: "A returned Hero has **0 AP** until the next AP refresh and no conditions or ongoing effects except **Prone**. Lingering injuries remain."
- **D-430 Glyph of Warding (4553).** Add: "Flying over the surface does not enter it."
- **D-432 Scroll of Teleport (4540).** Add: "A **Knocked Out** ally may be brought."
- **D-301, D-433, D-486, D-551 Scrolls and Power rules (after 4477).** "Reading a scroll is not casting a Power, and a rule that changes Powers you cast does not apply to it. A rule about the damage or effect of a Power does apply to a scroll's effect. A rule that changes your Powers never applies to backlash or to damage a Power deals to you."
- **D-436 Create Water (4567).** Add: "A **fire** is a fire marker, burning terrain, or lit flame **Light Source**. The line must cross its space."
- **D-437, D-438, D-442 Heroes in scroll entries (after 4477).** "In a scroll entry, **Hero** means you or an allied Hero." At 4596, write "One allied Hero".
- **D-441 Dispel Evil and Good (4595).** "You may also end **Frightened** on any combatants within range whose source is an **Undead**, **Fiend**, or **Cursed** enemy."
- **D-448 Blinding Glory (4630).** "...becomes **Blinded**, and their **LOS** becomes **2"**, until the end of the round."
- **D-454 Torches and Lanterns (4652).** Add: "A Torch or Lantern is lit and unhooded when equipped unless its bearer says otherwise."
- **D-458 Pole (4658).** Add: "The pole's end is in a space adjacent to you."
- **D-461 Arctic Gear (4665).** "...of **1 ice damage or less** each time a climate effect deals it..."
- **D-478 Weapons that reward kills (after 4687).** "A rule that does not say **with this weapon** applies to any means while the weapon is equipped."
- **D-483 Maelthorn's Chain (4798).** "...and cannot become **Hidden** or **Invisible** while that **Immobilized** lasts."
- **D-494, D-496 Anklet (4859).** Add: "A condition the same effect applies alongside forced movement is not caused by it. Movement costs do not reduce **Speed**."
- **D-502 Sigil and Writ (4890, 4899).** Replace "The Monster cannot target you" with "A non-Boss Monster cannot target you".
- **D-503 Imperial Command (4912).** Replace "immediately moves up to their **Speed** directly away from you" with "is **Pushed** up to their **Speed**".
- **D-504 An item's own penalties (3386).** Add: "Penalties from that same item never stop the Hero from meeting its requirements."
- **D-513 Tome (4999).** "Use this only if your HP and **Temporary HP** together exceed **8**."
- **D-519 Tithe-Bundle terrain (5068).** Replace "at a terrain feature (a tree, stone, or natural landmark)" with "at a terrain feature with the **Natural** tag".

### Powers

- **D-524 Several cost changes (after 5307).** "Apply all increases and reductions to a cost together. The result cannot fall below the lowest minimum among the reductions that apply."
- **D-419 Critical Cast extra die (5323).** Add: "If the Power makes more than one damage roll, the caster chooses which before rolling any damage."
- **D-536 Chaotic Echo (5442).** Replace "For the next Power cast within **10"** this round" with "For the next Power that any combatant casts within **10"** of the Sorcerer this round".
- **D-538 Mage Hand (5481).** Add: "To lift or place an unsecured object, move it to another space within range and **LOS**. **Mage Hand** never puts an object into a combatant's possession."
- **D-555 Dominate Beast and Beast Commander (5832, 7129).** Add: "You choose one movement and then one **Multi-Attack**, listed attack, or ability used in place of an attack, and may skip either. The Monster resolves no other **AI Steps** that activation."
- **D-569 Luminous Wall (6177).** Replace "Blocks **LOS** until the end of the round." with "Until the end of the round, the wall blocks **LOS** as **Blocking Terrain** does, but ignore it within the source's and target's own spaces."
- **D-617 Clairvoyant Sweep (7334).** Delete "Combatants seen this way remain visible to you even if they would otherwise regain **Hidden** or **Invisible** this round."

### Monsters

- **D-635 Retaliation from a Monster at 0 HP (after 7785).** "A **Monster** reduced to **0 HP** is removed before their triggered Special Abilities resolve, unless the ability triggers on being reduced to **0 HP**."
- **D-655 Several attacks from one ability (after 7787).** "When a Special Ability makes more than one attack, select the target of each attack as it is made."
- **D-665 Straight-line Monster moves (after 7701).** "A **Monster** told to move a distance in a straight line moves until that distance is spent or the line is blocked. The instruction is valid if they can move at least **1"**."
- **D-669 Ember Skull (8288).** Replace "against the two nearest visible enemies within range" with "one against each of the two nearest visible enemies within range".
- **D-678 Vaultfang (8662).** Replace "and are then removed from play" with "and are then removed from play; this is not a defeat and yields no **CV**".
- **D-686 Umbral Veil and Superior Darkvision (8859).** Replace "The area blocks **LOS** until the end of the round." with "Until the end of the round, the area blocks **LOS** except within the range of **Superior Darkvision**." A **Light Source** still does not lift the block (section 6).
- **D-690 Dominate (8977).** Replace "that is not **Engaged** with this Monster" with "that is not **Knocked Out** or **Engaged** with this Monster".
- **D-700 Wall of Ice (9316).** Add after "from this Monster.": "Count every enemy combatant, as for an Area of Effect placement. Among tied placements, choose one that separates the **Primary Target**, then determine randomly."
- **D-706 Hold the Seal (9651).** Replace "within **6"** that can be reached" with "within **6"** that they can reach this activation".
- **D-707 Sky Hunter (9694).** Replace "then moves up to half their **Fly** Speed" with "then moves up to half their **Fly** Speed toward that enemy".
- **D-712 Ambush (9884).** Replace "from **Hidden** while the target lacks **LOS** to them" with "from **Hidden**".
- **D-716 Created Monsters (7654).** Replace "Place them in a legal unoccupied space;" with "Place them in a legal unoccupied space in the creating **Monster's** **LOS**;".
- **D-717 Drag Under (10120).** Add: "Each **Tentacle** attack targets a different enemy while one remains, those that can be **Pulled** first, then the nearest."
- **D-732 Multi-Attack targets (7749).** Replace "using the attack sequence's stated priority, or the normal Monster target priorities if none is stated" with "by the attack sequence's stated priority first, then by the normal Monster target priorities".
- **D-738 Sleeping instead of Frightened (10395).** Replace "instead becomes **Sleeping**" with "instead becomes **Sleeping** and is not **Pulled**".
- **D-740 Burrow Ambush (10445).** Replace "Uses **Burrow** to move their full Speed and surface adjacent to" with "Uses **Burrow (5")** to surface adjacent to", and add "This step is valid only if that movement can end adjacent to that enemy."
- **X2 "The nearest enemy" (after 7685).** "A Monster rule that names the nearest enemy means the nearest visible enemy. A **Knocked Out** enemy counts unless the rule says above **0 HP**."
- **X4 Target Priorities about actions (7640).** Add: "A priority for Heroes taking an action means Heroes who took it in their most recent activation."

### Scenarios

- **D-745 Escorted NPCs at the fallback edge (11027).** Replace "drop every other carried objective in the nearest legal space" with "drop every other carried objective in the nearest legal space and stop escorting every other escorted NPC".
- **D-756 Warding Charm (11200).** "...before that Hero rolls a **Dodge**, a **Check** to resist an effect, or an **AD**, they may consume the token: that **Dodge** or **Check** gains **Advantage**, or that **AD** result gains **+2**."
- **D-760 Snare damage (11230).** Replace "That Hero then suffers **1 piercing damage**." with "That Hero also suffers **1 piercing damage** at once."
- **D-761, D-789 Retrying a Secondary Objective (11191).** Add: "Unless the entry limits attempts, that Hero or another may attempt it again."
- **D-763 Touching the Forest Guardian (11241).** Replace "if they are touched, attacked, or damaged" with "if an enemy effect targets, moves, or damages them".
- **D-764 Completing the Primary Objective (after 11242).** "In competitive play, a party completes the Primary Objective by winning the adventure; in solo and cooperative play, by completing the **Solo/Co-op Objective**."
- **D-765 Swapping terrain (11248).** Add after "move neither piece.": "A piece may be rotated to fit. A piece that holds a combatant, marker, or objective cannot be chosen."
- **D-767 Guide (11273).** Replace "a simple hazard's own **Interact** procedure" with "a trap's or hazard's own **Interact** procedure", and add "That party chooses which of its Heroes bears it."
- **D-769 Entering territory (11283).** Replace "if no allied Hero entered the creature's territory before they were defeated" with "if no Hero of that party was in the creature's territory at any time before they were defeated".
- **D-770 The ritual (11309).** "The ritual is complete the moment it reaches 3 net successes. If it completes by the end of Round 6..." and "If it is not complete by the end of Round 6 or the end of the adventure..."
- **D-771 Reliquary (11317).** Replace "Once per adventure, the Hero may open" with "The Reliquary is kept after the adventure. Its bearer may open it", and "The Reliquary is then empty." with "It is then empty and cannot be sold."
- **D-775 Redirect (11342).** Add: "It cannot redirect an Area of Effect. If no other valid target exists, the attack is lost."
- **D-780 Oracle Head (11362).** "**Interact \[1 AP\]:** Once per party, ..." (with the R-221 peek wording).
- **D-783 Heard the Song (11385).** Replace "The next Hero to enter" with "The next Hero without **Heard the Song** to enter".
- **D-791 Choosing a Hero to bury (11433).** Replace "chooses one Hero from each party" with "chooses one Hero above **0 HP** from each party".
- **D-792 Rock Bridge (11447).** "a random **1"** section crumbles; a combatant on it moves to the nearest legal space. The final collapse is the loss of the last section or the reduction of the bridge to **0 HP**."
- **D-795 Cave wall breach (11474).** "a **2"** length of that wall, through its full thickness, becomes **Open Terrain**".
- **D-796 Kobold Chests (11483, 11484).** Write "nearest unlooted Treasure Chest" and "the party that defeated the most Kobolds, at least one, gains".
- **D-797 Tripwire (11492).** Add: "The line starts on the wire square that was crossed and runs **3"** in the direction of that movement."
- **D-799 Necrotic or Darkness Powers (11515).** "the next Power that deals necrotic damage or creates **Darkness**".
- **D-802 Flooded tunnel (11545).** "The first party whose Hero moves through the whole flooded section in one movement without failing a **Check**".
- **D-804 Icicles (11562 to 11565).** Line "centred beneath it along its length"; move the patch sentence out of Success as "After the **Checks**, the centre **1"×2"** of the line becomes **Difficult Terrain**."; tied first damage uses **Random Determination**.
- **D-805 Frozen Chest (11569).** "After the ice is destroyed, make a **DEX Check** with Lockpicks".
- **D-806 Normal fire (11574).** "end **Burning** and put out non-magical flames (Torches, Lanterns, Candles, and lit Oil) in **Aura 2"**".
- **D-808 Ice cache (11594).** Add: "The party whose combatant reduced the ice to **0 HP** claims the contents; otherwise an adjacent Hero claims them with **Interact \[1 AP\]**."
- **D-809, D-817, D-826, D-835 Missing terrain (after 11181).** "If the battlefield lacks a terrain feature that a Secondary Objective needs, the placing party first places one, **2"×2"** unless the entry gives a size."
- **D-811 Shard (11618).** Add: "The shard then cracks."
- **D-818 Oasis (11693).** Add: "The Oasis is **Shallow Water**."
- **D-820 Pressure Plate (11710).** Add: "A triggered Pressure Plate cannot be neutralized."
- **D-823 Veil in sand (11724).** "until the end of the round while in sand or dune terrain".
- **D-825 Ambush marker (11734).** "enters the **3"×3"** area of the true ambush marker".
- **D-832, D-833 Map Pieces (11792).** "Opening the Chest gains **5 × (2 + (4 × APL)) Coins**, and the party keeps the Map Piece as a token that occupies no equipment location."
- **D-836 Flickering Light (11820).** "While a Hero is within **4"** of that marker, they instead use normal Monster AI against the nearest such Hero."
- **D-837 Fossilized Bone (11824).** "A Hero in the Tar Pit may retrieve the Fossilized Bone."
- **D-839 Strange potions (11837).** "Roll **1d6** when each potion is drunk:"
- **D-840 Lifting the curse (11843).** Add: "Any effect that removes **Cursed** from that Hero also lifts the curse."
- **D-845 Water attackers (11892, 11919).** "immediately makes one listed attack, if able, against any combatant that enters".
- **D-846 Pollen (11893).** "or its bearer may eat it once during this adventure as **\[1 AP\]**", and "Uneaten Pollen pays at the end of the adventure."
- **D-851 Icy surfaces (11981).** "on **Slippery Terrain** of ice, snow, or frost", resolved after any **Slippery Terrain** Slide.
- **D-865 Forest Difficult Terrain (12119).** "ignores **Difficult Terrain** on **Natural** terrain".
- **D-867 Wild Magic Flux result 2 (12151).** "if the Power targets exactly one combatant, it targets a random valid combatant within **3"** of that target instead".
- **D-869 Command Raiders (12205).** "immediately **Shifts 1"** toward its **Primary Target** unless **Engaged**, then makes one attack".
- **D-874 Broodmother's Barrage (12276).** "Each other combatant in the area".
- **X1 Escaping empty-handed (after 11023).** "Any Hero may leave through a route that the scenario's **Escape Conditions** give to carriers, carrying an objective or not. Where the **Escape Conditions** are None, no Hero leaves in competitive play."
- **X3 Attacking scenario objects (after 11025).** "Any combatant may attack and damage a scenario object with HP unless its rule says otherwise. A party named in a rule's heading limits only the **Interact** actions under it."
- **D-877 Webbed Sections (12299).** Add: "A Webbed Section takes fire damage when fire damage is dealt to a combatant in it or by an area that includes any of its squares."
- **D-879 A different Clue (after 14955).** "If a placement names a different marker and none remains, use any marker of that kind."
- **D-880 Hidden Chests (12329).** Replace "hidden at least 8"" with "at least 8"".
- **D-881 Brutal Order (12351).** "each Monster in one allied Group within 6" that includes a **Bandit** or **Bandit Captain**, **Resting** or **Awake**, immediately moves up to their Speed toward the Forest-Road Reeve's **Primary Target**".
- **D-886 Sacred Grove (12410).** "until they pass a **SPI Check**, made each time they enter it. A pass lasts until they leave the Grove."
- **D-905 Tablet Caches and Collapse (12689).** "For **Collapse**, every Tablet Cache marker on the battlefield counts as a Primary Objective marker."
- **D-912 Binding Points (12850).** "Each marker occupies its door square. A Hero beside that square is adjacent to it."
- **D-913 Flying-only Speed (12869, 13266, 13562, 14275).** Write "7" (Fly 7")" and "6" (Fly 6")".
- **D-918 One Main Cavern Node (12948).** "If only one Main Cavern Node is placed, choose its cavern by **Random Determination**."
- **D-926 Knocked Out into the Chasm (13052).** "A **Knocked Out** Hero instead marks 1 Wound, with no **Injuries Roll**, and is removed as **Defeated**."
- **D-929 Wall sections (13102).** "are placed in a legal space adjacent to **Blocking Terrain**, chosen by".
- **D-934 Collapsed Tunnel (13119).** "one randomly determined Collapsed Tunnel edge that is still shut opens".
- **D-941 While the Commander survives (13228).** "if the Commander is alive when the adventure ends".
- **D-949 Shadow Brand Spectre (13396).** "during **Party Deployment** of any one future adventure, that Hero may place, in their deployment zone,".
- **D-950 Magically Sealed (13454).** "a Hero who declares a looting attempt reveals that state first and may then take back the declaration at no cost".
- **D-952 Reagent Chest (13519).** Add: "The rewards and the token are one carried bundle."
- **D-955 Slippery Ground (13520).** Add: "This Check replaces the Check of **2.9.5** for Heroes. A **Shift** makes no Slippery Ground Check."
- **D-956 Lit fire (13526).** Add: "A lit fire is a **Light Source** with a flame (Torch, Lantern, Candle, brazier, or campfire) or a **Burning** combatant."
- **D-959 Spectral Chains (13568).** "and, while **Immobilized** this way, suffers **1d4 ice damage** at the start of each of their activations. **Interact \[2 AP\]** breaks free and ends it."
- **D-960 Restless Spirits (13581, 14934).** "a scenario-specific Group that a repeated rule fills during play is reserved once; Random Monster Groups added during play are not reserved".
- **D-967 Ice Wyrm damage tie (13733).** "If that damage is tied, neither party gains this reward."
- **D-970 Wall of Ice and fire (13801).** "If a source that deals fire damage destroys a Wall of Ice".
- **D-974 Knocked Out and control (11025).** "A **Knocked Out** combatant cannot contest or control objectives."
- **D-985 Above the Colossus (14125).** "or while standing on the Colossus".
- **D-989 Cinder Wall (14193).** "treats it as **Impassable Terrain**, which a **Jump** or a flying **Move** may cross;".
- **D-996 Murky Water (14306).** "a sight line to or from a point in the Barrow's water reaches only **1"**".
- **D-1005 Heartwood (14493).** "It is **Impassable Terrain**."
- **D-1006 Heartwood priority (14503).** "Prioritize valid Heroes who damaged the Heartwood or used **Interact** on it during their most recent activation."
- **D-1011 Salttide placement (14582).** Add: "They do not count when Salttide determines the placement of an Area of Effect, but are still affected if the final area covers them."
- **D-1016 Serpent placement (14670).** "in **Deep Water** in the Sinkhole Pool, in a legal space chosen by the party that lost the **Setup Roll-off**,".
- **D-1017 Sinkhole deployment (14681).** "within **6"** of their edge and more than **6"** from the Sinkhole Pool".
- **D-1019 Choosing a Climate (after 11122).** "In competitive play, select a Climate or Core Scenario only if both parties agree; otherwise roll."
- **D-1021 Collapse threshold (14789).** Add: "A clock checks its fail threshold only when it advances."

### Campaign

- **D-4 What rivals know (after 15459).** "Each party's Roster, **Stronghold** Components, and **Legendary Veterans** are open information. Its **Treasury**, **Storage**, and pending commissions are not." Reveal both parties' news when the Town Phase ends.
- **D-1040 Peddler purchases (15263, 15319, 15411, 15446).** Replace "Immediately purchase" with "You may immediately purchase", and add after 15303: "A result that offers a purchase may be declined."
- **D-1042 Severed Artery (1826).** Add: "If the adventure ends first, the Hero survives."
- **D-1043 Deploying farther forward (15312, 15415, 15449).** "may deploy up to **2"** outside their normal deployment zone".
- **D-1045 Grand Hall purchase (15315).** "one item bought at the **Grand Hall**".
- **D-1047 Hidden hazards (after 15303).** "A hidden hazard is a hazard that must be spotted before it can be neutralized. Revealing it spots it for every party."
- **D-1049 Relic Broker (15339).** "Once during the next Town Phase, resolve one sale at the **Grand Hall** at **75%** of base value."
- **D-1050 Curse-like afflictions (15340).** "**Cursed** or another curse effect".
- **D-1056 Crossing water (15437).** "that a terrain rule asks of them while in or crossing water, including a **Jump** over water".
- **D-1068 Defeating a Monster Group (15524).** Add: "A party defeats a Monster Group when it defeats that Group's last Monster."
- **D-1071 A full roster (15539, 15615).** Add: "If the roster already holds **8** Hirelings, dismiss one or decline the companion."
- **D-1073 Drag (15570).** "Move one adjacent **Knocked Out** Hero up to **2"**".
- **D-1077 Observation Checks (15576).** "**Interact** **Checks** made to spot, search, track, or read".
- **D-1080 Companion Charge (15626, 15633).** "If the Boar has moved at least **4"** in a straight line this activation, its next attack deals" (likewise the Lion).
- **D-1084 Vault Reserve timing (15674).** "At the start of each **Town Phase**, gain a **Vault Reserve** of **20c**."
- **D-1085 What the Vault Reserve pays for (15674).** "on the Coin cost of any Town action".
- **D-1090 Triumph deployment (15833).** Add to step 5: "If terrain leaves too little room within **3"** of the **South** edge, deploy in the nearest legal spaces."
- **D-1091 Support Group spacing (15842).** Add: "If both distances cannot be kept, keep the **8"** from allied combatants."
- **D-1092 Required scenario actions (15865).** "resolved a required scenario action this round, including an **Interact** or attack against a required objective, whatever its result".
- **D-1094 Order of Triumph requirements (after 15871).** "In a Triumph Objective's **Victory** line, then orders only the extraction; the other requirements may be completed in any order."
- **D-1111 Night Skirmish Torch (17685).** "carried lit by one allied combatant of its choice".

### Readings the book already answers, built otherwise

No rulebook change is needed. The build should follow the text, or the fixed rulings above.

- **Core:** D-22 a dropped marker stays in its own space (590). D-39 allies cannot target a Hidden ally either (1890). D-89 AP spent on Reactions counts for 1075. D-129 to D-131 the controller orders flat mitigation when the order matters (1509). D-158 being Knocked Out does not end Hidden (1906 to 1914). D-322, D-1073, D-1079 Pull and Push are "up to" (1363).
- **Heroes:** D-191 the shared-control stand-in applies only when the Leader's player is absent (2026). D-205 Animal Companions are Hirelings (3256). D-219 the +2 takes the bonus die's damage type. D-227 Performer's 1 comes off the final damage. D-251 Savvy also excludes extraction and scenario scoring (2650). D-299 Quick Cast loses no NRG when no spell is declared, and applies to \[2 AP\] Reaction spells. D-305 Psychic Echo needs no LOS, so Hidden enemies may be chosen. D-318, D-333 the once-per-activation reset is the holder's own. D-319 companions make Infernal Bolt's Check.
- **Equipment:** D-327 no Ritual scrolls exist (4456). D-346 shared-roll penalties need any target. D-364 Oil of Light stays with the item. D-395 a carried objective may still be carried (11025). D-403 Hollowheart applies to a Boss as written (10165). D-445 Magic Circle's Slide is forced movement. D-454 setting a Lantern down in your own space is a free drop (1201). D-455 doors are not locked unless marked (1238). D-464 passive shield effects keep working while Knocked Out. D-469 the Aegis penalty applies to the whole shared roll. D-482 "ignore Cover" ignores Darkness Cover. D-485 scroll use is not casting an Arcane Spell. D-511 Vane's Notes are applied at setup. D-512 the Grimoire's HP loss comes after any Arcane Mishap.
- **Powers:** D-515 Vane's Formula may spend the last HP. D-523 any Check a hostile Power instructs counts for 5288. D-533, D-554 a ban on casting does not stop scrolls. D-539 Arcane Salvo assigns at declaration (5517). D-544 Dispel's effect is chosen at declaration. D-575 "cannot have their AP reduced" does not cover NRG. D-583 ignore Cover includes Darkness. D-597 a Shift passing through range triggers. D-610, D-619, D-715 ends movement includes forced movement. D-616 a 0 AP attack stays legal under 7286. D-628 collapsing terrain wakes a Group by itself (7626).
- **Monsters:** D-644 Stalwart cancels Fatal's larger dice (7762). D-663, D-869 Resting Bandits can make granted free attacks. D-667 Binding Roots changes the space only on a failure (7793). D-676 Grave Bolt reaches 18" (7665). D-684 a Light Source does not stop Transparent's Hidden (8807). D-688 Surface Ambush burrows only if a Burrow route makes the whole move. D-694 an invalid Form the Line step lets the script go on (7681). D-704 Reach does not change Engagement (3593). D-726 an area rolls once (752).
- **Scenarios:** D-813 near means within 3". D-815 the Crumbling Ice Archway is Open Terrain (857). D-824, D-840 the rolling party designates objective terrain (11181). D-847 a natural 1 also applies the Failure result (523). D-854 the gust line rolls once. D-864 Stones are placed before Monsters (11112, 11113). D-866 adjacent includes diagonals (17965). D-867 scrolls do not trigger Wild Magic Flux. D-887, D-992, D-998 only real attacks trigger "attacked" rules. D-906, D-979 "moves within" is the combatant's own Move or Shift. D-936 the Commander's Darkness does not block LOS (797). D-983 the Sandwyrm uses the nearest placement to the chosen point. D-1009 the second Sprout Group arrives Awake (11033). D-1097 only the Satchel carrier may leave (1374). D-1109 the later markers keep 4" from the fourth.
- **Campaign:** D-1028, D-1029 a Costly Victory does not cut coins already banked (Q20). D-1037 the recovering Hero chooses which items to take (15171). D-1052 an ignored condition is never gained (15316).

### More errata from the readings

- **Summon timing (1059):** replace "or activate immediately after the current activation ends if created by a Power" with "or activate as the **Summon Power Standard** directs if created by a Power or scroll".
- **Blood Price in Appendix C (18009):** replace "paid by" with "suffered by", to match Temporary HP absorbing it.
- **Party Leader (2024):** replace "Use the Initiative and shared-control substitutions below" with "Use the Initiative substitution below".
- **Glyph of Resurrection (15167):** it can only be used during the adventure, so drop it from the list of ways to return a dead Hero before the next adventure.
- **Allied in Appendix C (17975):** add "You are not allied with yourself unless a rule says so."
- **Boss Deployment field (11064 and others):** rename it **Monster Deployment**, since it heads non-Boss Monsters.
- **Sudden Sand Gusts (11958, 11991):** two weather results share this name; rename one.
- **Sealers objective (12833):** delete "before the vault opens", which 12896 and 12917 contradict.
- **Tier 5 Enhanced Shield Table (4126 to 4145):** it lists two Legendary Artifacts, which have their own table. Remove The Aegis and Wall of the World, and give their results to the Tier 4 shields as the Tier 4 table does: 16 to 17 Gorgon-Faced Wall Shield, 18 to 20 Bulwark of the Ancients. Tier 3 and Tier 4 also mix special shields with quality items, so those two stay.
- **Ego Lash (3072):** add "in any direction" to the Slide.
- **Enchanted +X on flat-AV armour (3775):** it does nothing on armour such as the Fur Coat; add "Enchanted armour must have an \*\*AD\*\* die." to 3775.
- **Frostbow (9142):** its 18" range can never be used past 12" (7665); add "This attack extends the Archer's perception to its range." to the Frostbow line, as 7665 allows.
- **Scroll of Arcane Salvo (4487):** deals 1d4 + 1 where the Power deals 1d4 + 2; no change; a scroll adds no INT, so the lower number fits.

## 11. The build's newest entries (to 26 December, 18:40 UTC)

The build kept running after the checks above. Its 38 newest entries are R-335 to R-342, D-1117 to D-1143, and revised R-331, D-820, and D-979. Most match the book or repeat a settled ruling. These are settled here.

### Settled

- **R-331 Hazards for a failed Jump.** The section 7 definition of **hazard** now also covers ending movement in it and **Slippery Terrain**, so it answers this.
- **R-335 Flight stopped over someone (1325).** Replace "If flight ends while the combatant has no legal supporting surface, resolve **Falling**." with "If flight ends where the combatant has no legal supporting surface, including above or inside another combatant's space, resolve **Falling** from that point, even at ground level."
- **R-336 Where a fall ends (1417).** Replace "place them at the nearest legal point below" with "place them at the nearest legal point no higher than the fall origin". The build's extra tie preferences can go.
- **R-339 Ground lost under part of a large combatant (after 1415).** "A combatant whose footprint is still partly over a supporting surface does not fall, but their next movement must end with their whole footprint supported."
- **D-820, D-1137 Missing archway (11706, 11111).** Place the feature instead of a fallback. In Step 7, replace "Place the terrain the scenario requires" with "Place the terrain the scenario and each Secondary Objective require". This is when the D-809 sentence in section 10 applies. A triggered plate still cannot be neutralized.
- **D-1126 Interact Checks (glossary, near 18325).** "**Interact Check:** A Check that an **Interact** action calls for to resolve it. A Check that its result then forces on a combatant, such as one to resist a trap, a pull, or an explosion, is not an **Interact Check**."
- **D-1128 The Lodestone (11531).** Replace the two sentences on being held with "A combatant who becomes adjacent to the Lodestone, by any means, is **Immobilized**. An AP-using non-Monster combatant ends it by spending **1 AP** to wrench free. A Monster wrenches free automatically at the end of their next activation."
- **D-1140 Leaving during the Finale (15868).** Add after "Conceding is a **Defeat** and ends the campaign under the same rules.": "If no Hero remains on the battlefield before the party wins, the party concedes."

### Answered by the book, built otherwise

- **D-979 Pressure Plate (14005):** only a Hero's own Move or Shift counts as moving within 1", flight included; a Push or a teleport does not. The build's R-325 and R-327 need the same change.
- **R-337 Etherealness (4263):** the nearest legal space may be a pit floor for anyone; the build's limit is not printed.
- **D-1133 Sorcery previews (5309):** the Casting Check also decides a Critical Cast and Sorcerous Backlash, so the preview should show both.

### More errata

- **Pit floors (878):** chasms and pits are **Impassable Terrain**, so nobody can stand on a pit floor, yet falls and pits assume one. Add "A pit's floor is a supporting surface for whoever falls or climbs into it."
- **Interrupted movement (2.6.1):** add "If that position is illegal, use the last legal position on the path, or for flight, resolve **Falling**."
- **Horde variants (17679 to 17683):** write "the **Monster Entry** marker nearest to the removed Monster's space".

## 12. The build's entries to 26 December, 21:30 UTC

The build added two owner questions (29 and 30) and R-343, and revised five readings (D-485, D-690, D-694, D-704, D-726). Most agree with the book or your earlier rulings: R-343 and question 30 follow the scroll ruling in section 10 (a bonus for casting an Arcane Spell does not help a scroll, but a defence against one still works), and the revised D-694, D-704, and D-726 follow the text. Two are settled here.

- **Question 29, Cursed and full cures (1878).** The Potion of Vitality and the Scroll of Heal both restore HP and then end negative conditions, and the build handles them in opposite orders. Use the printed order for both, so a **Cursed** target regains no HP from either but is freed. Add to 1878: "An effect that restores **HP** and ends conditions restores the **HP** first, so a **Cursed** target regains none."
- **D-690, Dominate (8977).** Read literally, a Knocked Out Hero is never Engaged, so Dominate would pick one beside the Monster, though that Hero takes no activation to replace. Skip them, so the step reaches a Hero it can affect. Replace "that is not **Engaged** with this Monster" with "that is neither **Knocked Out** nor **Engaged** with this Monster". The build's revision does the opposite.

## Follow-ups from the finished game build (27 December)

The game build finished version 1.0.0 on 27 December. Its extractor's list of printed oddities (`game/data/generated/oddities.json`, 95 items) and its design notes (`game/docs/`) were checked against RC530. Most were already settled. These 59 patches close the rest, each in the fewest words that settle it:

- **ODD-a-01** (2.7.3, Grid area table): Row label not bold like the others.
- **ODD-a-02** (2.7.3, Grid area table): Row label not bold like the others.
- **ODD-a-03** (7.13.1, Potion Use Rules): The tables are headed by Tier, not rarity.
- **ODD-a-04** (7.14, Poisons): The tables are headed by Tier, not rarity.
- **ODD-a-05** (7.15, Scroll rules): Four scrolls share a Power's name but not its tier or tradition; the game kept the table's.
- **ODD-a-06** (7.17.2, Permanent Special Item Rules): No Treasure result reaches Tier 5 Legendary Shields now that the Tier 5 Enhanced Shield Table drops The Aegis and Wall of the World.
- **ODD-a-07** (7.17.3, Saint Cael's Burning Seal): No scenario marks thresholds; The Burning Bridge already reads without the qualifier.
- **ODD-a-08** (7.17.3, Old Wode's Iron-Shod Staff): Ancient tree and natural landmark are undefined; use the Natural tag, as the Tithe-Bundle does.
- **ODD-a-09** (8, Angelic Bulwark): The duration is printed twice in one sentence.
- **ODD-a-10** (8, Blood Flicker): Match every other teleport.
- **ODD-a-11** (9.6, intro): Giant Black Widow's Web step shares a universal name; as written, 9.6 would override its printed text.
- **ODD-a-12** (9.8, The Broodmother Prime): No rule says who is a spider; the Broodmother's brood are Giant Black Widows.
- **ODD-a-13** (10, Great Forest Boar): A plain animal with no type escapes Beast rules.
- **ODD-a-14** (10, Broodmother Spider): A plain animal with no type escapes Beast rules.
- **ODD-a-15** (10, Old Growth Treant): A tree with no type escapes Plant rules.
- **ODD-a-16** (10, Great Swamp Serpent): A plain animal with no type escapes Beast rules.
- **ODD-a-17** (10, Giant Leech Swarm): A plain animal with no type escapes Beast rules.
- **ODD-a-18** (10.2, Interaction Template): Two entries print a Critical Failure field the template does not list; a natural 1 also applies Failure (D-847).
- **ODD-a-19** (10, Lizardfolk Offering Pole): The minimum can never apply.
- **ODD-a-20** (10, The Whispering Grove, Group 1): The three Stones form a triangle, so none is outer.
- **ODD-a-21** (10, The Bandit's Toll, battlefield): A 2 to 3" Barricade cannot lie across a 3 to 4" Trail.
- **ODD-a-22** (10, The Bandit's Toll, Monster Deployment): Behind is not defined; the game used Wagon 2's side.
- **ODD-a-23** (10, The Fallen Observatory, battlefield): Unstable Floor sections have no printed size.
- **ODD-a-24** (10, The Guardian's Test, Pedestals): Colon outside the bold label.
- **ODD-a-25** (10, The Guardian's Test, Pedestals): Colon outside the bold label.
- **ODD-a-26** (10, The Guardian's Test, Pedestals): Colon outside the bold label.
- **ODD-b-01** (Undermarches 2, The Chasm Crossing): The alcoves the Chests need contradict an all-Open board.
- **ODD-b-02** (Undermarches 3, The Quake): An edge has no area, and Emergency Clearance also opens these edges.
- **ODD-b-03** (Undermarches 3, Rock Elemental Guardian): Match the Speed notation of every other stat row.
- **ODD-b-04** (Undermarches 4, Outpost Commander): No tag or type defines Spider; name the Monsters.
- **ODD-b-05** (Undermarches 5, Under Passage deployment): Zones are set in step 7 before the Heart is placed, so the edge cannot depend on it.
- **ODD-b-06** (Pale City 2, Frozen Laboratory): Heroes, Monsters, and Chests go inside these buildings.
- **ODD-b-07** (Pale City 4, Clockwork Guardians): Every other stat row prints 0c for no Coins.
- **ODD-b-08** (Pale City 5, Ice Wyrm): Align the reminder with 9.6, which governs.
- **ODD-b-09** (Sun-Drowned 3, Tomb Herald): Align the reminder with 9.6, which governs.
- **ODD-b-10** (Sun-Drowned 6, Obsidian Dais): Height decides climbing and higher elevation; the game used 6" by 6" and 2".
- **ODD-b-11** (The Mire 1, Group 2): Murky Water is only inside the mound, and the sentence lacks a place.
- **ODD-b-12** (The Mire 3, Role Assignment): Say what a shared role does, as the other secret-choice scenarios do.
- **ODD-b-13** (Animal Companion Roster, Pack Mule): The Hide ban always holds, so it leads the cell as Porter's limit does.
- **ODD-b-14** (A.3 Learn-to-Play Parties): A.3 says use only printed traits, and the profiles do not say the bow takes two hands.
- **ODD-b-15** (B.4 Basic Mode profiles, Basic Venom): Match every other profile item label.
- **ODD-b-16** (B.6 Courier's Strongbox, Hidden Strongbox): A.11 uses centre line for the other axis, so say which line.
- **GA-01** (2.6, Grid Mode markers): A blanket block would stop anyone stepping onto a Pressure Plate or into an ambush marker's area.
- **GA-02** (4.5, end (moves within)): The two "move adjacent" objectives otherwise leave forced movement and teleports open to argument.
- **GA-03** (8.2, Arcane Mishaps, result 6): As printed, a "1 combatant" Power can never target its caster, so the mishap only replays helpful self Powers.
- **GA-04** (9.1, Monster Stat Profile, CV): "Party-controlled combatant" includes Summons, which 2.5.1 says cannot contribute Coin Value.
- **GA-05** (5.4.4, Immune): Read against the Immune definition, "cannot become" might be taken to strip a condition already held.
- **GA-06** (The Chasm Crossing, catching yourself): A Ledge is 1" wide, so a Large flyer or climber has no legal Ledge space to be placed in.
- **GB-01** (11.2.1 Expedition Event 8): "One random Monster Group" could mean a chosen Random Monster Group or a randomly determined one.
- **GB-02** (11.2.3 Step 3 Journey Home): Players cannot tell whether Luck left after the battle may reroll a Journey Check.
- **GB-03** (11.1.5 Retire): The book gives no TAP cost for retiring, unlike every other Town choice.
- **GB-04** (9.7 The Bestiary): Rules such as Press the Advantage name a Monster, and players may count similar names.
- **GB-05** (9.3 Monster Placement): A distance limit on a Group could be read from its starting point only.
- **GB-06** (10.6.3 Scenario APL): Secondary Objective and Weather Coin rewards do not say which party APL they use in competitive play.
- **GC-01** (3.3.1 Activating a Combatant): Time Fracture, Binding, and other rules end activations; the book only says what a fall to 0 HP skips, so tables guess whether Bleeding and other end effects still trigger.
- **GC-02** (5.1 Combat Basics, flat damage bonus): The game added '+X damage' bonuses to fixed damage such as damage equal to an amount reduced, but not '+X to damage rolls'; the book never says which bonuses reach fixed damage.
- **GC-03** (7.x rules interactions, illegal spaces): Scenario collapses and terrain changes can turn an occupied space into Blocking Terrain, and the book only covers an effect that places someone in an illegal space.
- **GC-04** (8.2 Power entry defaults, Targets): 8.2 says one roll for shared damage and healing, but not for a reduction such as Storm Shelter's 2d8 + SPI against each ally.
- **ODD-c-01** (Triumph Finale, Chest Hunt setup): Say which line.

**Owner decision, 2026-12-28 ("Keep the book"):** a Boss takes the 9.7 penalty whenever an enemy effect would restrict it, zones and Auras included. No exception is added.
