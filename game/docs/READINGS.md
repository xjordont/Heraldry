# Readings of single entries

> Where this file and `OWNER_RULINGS.md` differ, the owner's ruling holds.

`RULINGS.md` holds the settled readings, and it wins over this file. This list is the working record beneath it: each reading of a line of the manuscript that an author or an auditor reported while an entry was built, in the order of the manuscript. A later audit can have replaced one. Where two disagree, the entry's test and its ledger row say what the game does.

| No. | Lines | Question | Reading |
|---|---|---|---|
| D-1 | 10.5.9 (rule.10-5-9) |  | A Hero who carries something and has a way out sees 'Leave the battlefield' greyed, with the reason, when it is too far for one Move. |
| D-2 | Brief section 10, difficulty table (Captain looks to the Monster Phase, Warlord to the next round) |  | The table calls its numbers a starting point. Captain now looks to the end of its own activation, and Warlord to the reply, because that brings the steps into the target range. |
| D-3 | game/docs/BRIEF.md section 10 (budgets in nodes; line number not noted) |  | A node is one position judged on a copy: an activation planned from it, or a score at the horizon. The budget is a soft stop; the test allows 3.5 times the level's number. |
| D-4 | 11.2.4, 11.3 | What is public about the other party? I found no passage in chapter 11 that says so. | Conservative: recruits, deaths, returns, retirements, lost Hirelings, Components with the printed price of the next one, and Veterans. Never Coins, Storage, commissions, contracts, or plans. Party 0 hears of party 1's Town Phase one adventure later, because party 1 goes second. |
| D-5 | R-15 (docs) |  | Heavy Strike (2625): a Versatile weapon held in both hands is not a two-handed weapon. |
| D-6 | game/docs/BRIEF.md section 15 (balance targets; line number not noted) |  | I left Warlord at 59% and did not weaken Captain further. Looking through the Monster Phase cost nearly twice as much and won 52% (15 pairs). |
| D-7 | 2.6 with classes.41 |  | A combatant larger than one square stands in Cover Terrain when any square of their footprint is in it, so a teleport "into Cover Terrain" may end partly outside it. |
| D-8 | Task text: every decision legal over 60 full games at each level |  | Counted from the final ladder, where an illegal answer marks the game bad: at least 118 games per level, 0 bad. The unit test plays 6, 6, 1, and 1 games by default; HS_RIVAL_GAMES=60 plays the full count, and I did not run that. |
| D-9 | 407-417, 502, 652, 656-660 | How does the digital game treat rules about physical supplies, bookkeeping tokens, moved miniatures, and dice that stand for other dice? | The saved state replaces the tokens, record sheets, and Declared State. The game always keeps the maker and end of each ongoing effect. The seeded generator rolls d2, d3, and d100 directly with the same chances. Only Grid Mode is played, on 36 by 36 squares except for the two teaching maps of 24 by 24. |
| D-10 | 461, 1766, 3221, 6123, 6201 | Does a Monster's or Summon's natural attack count as a weapon attack for Circle of Protection and Benediction? | Yes for Monsters and Summons (1766). No for a Hero in a form (3221). |
| D-11 | 461, 1791 |  | Knocked Out Heroes count as enemies or allies, so "each enemy within X" affects them, as an area does. (Already in the engine.) |
| D-12 | 461, 1791 | Does "each enemy within X" (or "each ally within X") include a Knocked Out Hero? | Yes, unless the rule requires someone who can act or whom a Monster could choose. 461 names any combatant not on your side, and 1791 says what damage does to a Knocked Out Hero. R-144 and R-172 stay as exceptions for engagement and Pack Tactics. |
| D-13 | 500 |  | Several copies of the same "next" effect on one combatant are all used up by the same event (2.1.2). |
| D-14 | 500 |  | Triggers of same-named Auras, zones, and `within` abilities of several holders run once for each combatant they affect: the strongest instance, then the longest, then the latest. What an ability does for its own holder, and what somebody may choose to do, stays separate. A spent copy does not make room for another. An entry with an Aura goes by its printed name. |
| D-15 | 500 | Do triggers of same-named Auras, zones, and abilities of different holders count as same-named ongoing effects, so that a Hero who starts an activation within two Terror Auras makes one Check? | Yes. The Aura is the ongoing effect, and only one instance applies to a combatant at a time: one Check, or one loss of HP. The strongest instance is used, then the one with the longest duration, then the most recent. |
| D-16 | 500 | When are two same-named copies comparable, if their numbers are dice or limits? | Dice compare by their average. For a limit or distance of which the lowest counts, such as Max Speed or sight, the lower one is stronger. Copies without any number are not comparable, so the most recent one applies. |
| D-17 | 500, 1027, 2648, 14751 | Do bonuses to the Initiative roll of a side from several combatants add up? | Bonuses with different names add up. Each name counts once for the side, with the strongest number, whoever on the battlefield has it, in PvE and in competitive play. A swallowed combatant is off the battlefield and gives nothing. |
| D-18 | 506, 1199 | Can a Summon without ability scores Push or Trip? | No. No rule gives it a modifier for the Check, unless its own rule allows the action (`may:push`, `may:trip`). Climb and Jump keep their +0. |
| D-19 | 506, 1199 | May a Summon without ability scores take Push with a modifier of +0? | No. 1199 asks for a rule that explicitly allows the action and gives a modifier. The +0 of 506 applies when such a combatant must make a Check, not when it chooses an action that needs one. |
| D-20 | 558, 816, 761 | Does Cover give Disadvantage to a damaging Special Ability that is neither a weapon attack nor a Power? | No. Lines 558 and 816 name only ranged weapon attacks, thrown weapon attacks, and non-area damaging ranged Powers, and 547 says that the table is complete for the core rules. The engine did the opposite at first, and followed this reading at my last run. |
| D-21 | 566, 2724 | An Off-Hand Weapon attack always rolls exactly 1 base damage die. What happens when it has Advantage or Disadvantage? | It has 1 base die, which no additional-die rule can raise. Advantage or Disadvantage still adds one die and ignores one, so exactly 1 is kept. The engine does this, and it is tested. |
| D-22 | 590 | Does a marker that a Summon receives and drops at once count as picked up, and where does it land? | It does not count as a pickup. It lands on the Summon's own square, or on the nearest free square if another object already lies there. |
| D-23 | 590, 7564 | Does a Summon that defeats a Monster earn its party the CV, although it cannot contribute Coin Value? | Yes, as the scenario code does it: a Summon is a party-controlled combatant (7564). The ban in 590 is read as one on treasure, objectives, and extraction. |
| D-24 | 608, 735, 739 | For an Aura around a Large or Huge source, must one source square satisfy both the distance and the open sight line? | No. 735 and 739 each say "at least one source square" on their own, and they are more specific than 608. A square is affected when some source square is within the distance and some source square, perhaps another, has an open line. |
| D-25 | 608, 806 |  | Darkness is weighed for each pair of squares, and the legal pair with the least Cover counts. (Already in the engine.) |
| D-26 | 608, 806 | If only some squares of a Large target are in Darkness, does the target have Cover? | No, if a lit square is in range, in LOS, and without other Cover. That pair gives the least Cover, so it is the target square of 806. |
| D-27 | docs/BRIEF.md 613 (G3) |  | The brief does not say which zoom the phone picture uses. I used the view that the game chooses by itself on the first Hero's turn (35.5 pixels a square), and placed all 32 pieces inside it. At the whole-map zoom the code draws no state marks on single-square pieces. |
| D-28 | 631 | Does someone who becomes Small while holding Heavy equipment have to stow it? | No. 631 says only that they cannot equip it, so what is already equipped stays. |
| D-29 | 633 |  | Only a granted rule can change a Size, because a place has to be found at the moment of the change. |
| D-30 | 633 | What becomes of the cost, and of the rest of the effect, when no nearest placement is legal? | The rule that would change the Size is not applied at all, including everything else in that same rule. The action and its cost stay spent, and separate effects of the same action still resolve. An entry can refuse the action beforehand with `self.fits(n)`. |
| D-31 | 633, 905 | Is a change of Size movement: does it provoke Reactions, enter zones, or set off Dangerous Terrain under the new footprint? | No. It is no movement, so it provokes nothing and enters nothing. What depends on position alone does follow at once: Burning ends in water, and a Resting Group nearby may wake. |
| D-32 | 650 | A Reaction slows a mover below the length of the declared path that is left. Do they walk on as far as the new Speed allows? | No. The remaining path is illegal, so the Move ends at the trigger point. If what is left still fits the lower Speed, they finish it. |
| D-33 | 650, 1313, 1980 |  | If the Speed of a mover drops during a Move, the rest of the path must fit the new Speed, or the Move ends there. (Already in the engine.) |
| D-34 | 650, 1313, 1980 | If a Reaction lowers a mover's Speed during a Move, does the verified path still stand? | The remaining path is legal only within the current Speed, counted from the start of the Move. If it is longer, the movement ends at the point of the trigger, and no AP is refunded. |
| D-35 | 650, 1321, 1465 | Where does a mover stop when an interruption ends the movement in a space that belongs to another combatant? | At the last legal position of the path already travelled, which can be the starting square. The remaining path is judged with the costs that apply after the interruption, such as crawling or a lower Speed. |
| D-36 | 684, 692 | Does the body of a Blocking platform block the sight line of someone who stands two or more squares in from its edge? | Yes. Only the part directly beneath the footprint is ignored, and every other part of the feature applies normally, so from the far square of a platform 2 squares wide the ground beyond the near edge is out of sight. The engine does this, and it is tested. Read literally, the same sentence would also block two combatants on the same roof with a square between them. The text does not say so outright, so please confirm that sight across a flat upper surface stays open. I did not test that case. |
| D-37 | 734, 735 | Does a line 2" wide affect the two squares directly beside its origin square? | Yes. Their centres lie exactly on the corners of the rectangle, and ties are rounded outward. A line of 4" by 2" from one combatant covers 14 squares besides the origin. The engine does this, and it is tested. |
| D-38 | 735, 739 |  | An Aura covers a square that is within the distance of one source square and has an open line from any source square. 608 does not demand the same square for both. (Already in the engine.) |
| D-39 | 762, 1896 | May allies target a Hidden ally with a Power or an ability that requires LOS? | Yes. Hidden is treated as protection from enemies only, and unseen() in src/engine/space.ts never applies it between allies. Line 1896, read alone, makes no such exception. |
| D-40 | 783, 793 | Does a Light Source remove Magical Darkness? | Yes. Magical Darkness is Darkness, and 783 removes Darkness within the light; the only stated exception for Magical Darkness is ordinary Darkvision. The golden test expects this. One line decides it: `lamp` in darkMap, src/engine/space.ts. |
| D-41 | 783, 793, 18528 | Does an ordinary Light Source remove Magical Darkness within its Aura? | Yes, read literally: Magical Darkness is Darkness, a Light Source removes Darkness, and the only stated exception is ordinary Darkvision. The engine currently says no. |
| D-42 | 791, 801, 806, 608 | Line 806 judges a target on several squares by the selected target square for Cover Terrain only. Does the same hold for Darkness and for areas that provide Cover, or does a Large target have Cover as soon as one of its squares is in the area? | The same holds. The pair of squares that grants the least Cover is used (608), as the engine already does for fog. A Large target that is partly lit is shot without Cover. |
| D-43 | 801, 13855 | Does an area that moves with a combatant and gives Cover act like a fixed cloud? | It gives Cover to combatants who occupy it, against non-adjacent enemies. Whoever ignores the Cover of areas, or reaches the target with Blindsight, ignores it, as with a fixed cloud. I found no entry with an area that blocks LOS and also moves with a combatant, so the engine still does not support that combination. |
| D-44 | 812, 2639, 6446, 6696, 6755, 7228 (R-156 and R-219) | Does "ignore Cover" also ignore the Cover that Darkness provides? R-219 says no for Powers, and R-156 says yes for Marksman, because all Cover is the same state. Line 812 says that a source of Cover that is ignored provides none. | R-219, as the engine does now: "ignore Cover" leaves the Cover of Darkness, unless the entry names Darkness. My test follows it. Marksman keeps R-156, because it speaks of Disadvantage from Cover. One answer for both would be better. |
| D-45 | 816, 18043 | A non-area attack or Power has several targets, and only some have Cover. Does the one Casting Check or shared damage roll have Disadvantage? | Yes, as soon as one enemy among the chosen targets has Cover, because the roll is then made against a target in Cover. This differs from R-16, where a Sweep's shared roll takes only what holds for every target, so the two should be confirmed together. |
| D-46 | 816, 3595 (R-16) | One roll of a ranged Power against several targets, of whom only some have Cover: is it rolled with Disadvantage? R-16 applies to a shared Sweep roll only what holds for every target. | Disadvantage as soon as one enemy among the chosen targets has Cover. Line 816 speaks of a roll "against a target in Cover". The engine does this, and the ruling of rule.2-8-4 records it. |
| D-47 | 816, 5281 | Does Cover count for the Casting Check of a Power with a very short range, such as 1"? | Yes. It still requires LOS, so Cover counts, for example past the corner of a low wall. Only Range Self, Global, areas, and entries that ignore LOS are exempt. |
| D-48 | 816, 5281, 5282 | Against whom is a harmful Reaction Power cast when its entry has a Trigger and a Range but no Target line? | Against the combatant whose attack or effect it answers, so that combatant's Cover counts for the Casting Check and for the damage dice. A Power with Range: Self needs no LOS and meets no Cover. When the Power is used for somebody else (such as Nature's Intercept 6979 and Psychic Reversal 7491), that person is its target, and the source's Cover does not count. |
| D-49 | 816, 5297, 18043 | Is the Casting Check of a harmful Power that requires LOS one of the "Checks made by the caster against the covered target", although the casting steps at 5297 do not mention Cover? | Yes, for every harmful Power that requires LOS and is not an area. A damaging Power then has Disadvantage on both its Casting Check and its base damage dice, because 816 states the two separately. |
| D-50 | 816, 558, 547 | Does Cover give Disadvantage on the damage of abilities and items that are neither weapon attacks nor Powers? | No. Only weapon attacks, Powers, and scrolls suffer it, since 816 and the table at 558 name only attacks and Powers. The golden tests at 547 and 1641 agree. |
| D-51 | 824 | With both Hidden and Invisible, may an adjacent enemy, or one that ignores Invisible, target the combatant? | Yes. Invisible alone governs targeting while both last, so Hidden does not refuse the target as well. The caster also does not get the Hidden benefit while Invisible (1896). |
| D-52 | 824, 1928 | May an enemy that ignores Invisible, or is adjacent, target a combatant who is both Hidden and Invisible? | Yes. While both apply, only Invisible governs targeting. With Hidden alone, the enemy may not. |
| D-53 | 826 | Which endings of Hidden or Invisible count as an explicit removal that bars regaining it until the end of the round? | Every rule whose effect names the condition and ends it, including one a combatant applies to themselves. The ordinary endings, such as after an attack, do not count. |
| D-54 | 826 | Which removals count as a rule that "explicitly removes" Hidden or Invisible? | Every effect whose text names the condition and ends it, Spot included. The end conditions listed in 5.9, such as attacking, damage, lost Cover, and an enemy within the Hide distance, do not count. |
| D-55 | 826, 7674 |  | Search removes Hidden explicitly, as Spot does, so the combatant cannot regain it until the end of the round. |
| D-56 | 832, 844, 876, 939 | May a combatant stand on top of a low wall or a similar obstacle? | Only where the map identifies a stable upper surface before play, as a square with the height and type of its top. A square that is simply marked Impassable can be crossed by a Climb or a Jump, but not stood on. |
| D-57 | 905 | Does a Move that starts and ends inside the same Dangerous feature set it off again? | Yes, once for that Move, because the combatant ends movement in it. The same holds for forced movement, and for Dangerous Terrain made during play: a collapse marker (14793), and the Elemental Spill (5433). |
| D-58 | 905, 915 | Does a movement still end in a hazard when a Slide or another movement took the mover away from its last square? | No. The movement that came between resolves the hazard where it ends, so each hazard is set off once. |
| D-59 | 915 | What is "any legal Slide" when Random Direction decides? | A direction in which the combatant can slide at least one square. If there is none, nothing is rolled. The engine agrees. |
| D-60 | 915 | What is the direction of travel when a Reaction knocks a mover Prone on ice between two steps? | The direction of the step that was interrupted. If no step is pending, the direction of the last step taken. Forced movement by the same Source comes first, as before. |
| D-61 | 915, 11981 | One effect pushes a combatant onto ice and then knocks them Prone. Does the finished push still give the direction of the Slide? | Yes: the direction of the push made by the same Source. The engine has done this since today (src/engine/unit.ts), and my test accepts both readings. |
| D-62 | 927 | What happens to a Prone combatant who moves into Deep Water? | They stop being Prone, because a swimming combatant cannot be Prone. The engine agrees. |
| D-63 | 967, 15299 | May Luck be spent on a Check during Journey Home? | Yes, with the Luck Points left after the battle, because Luck refreshes only at the next adventure. |
| D-64 | 969, 755, 4315 | The extra damage of a poison on a weapon is rolled during mitigation, after the Luck window of the attack has closed. Is it a damage roll that Luck may reroll? | No: it is a part of the attack's damage, and the window closes when defence or mitigation begins. The engine offers no Luck there. The Poisoned condition at the end of an activation is a damage roll of its own, and Luck is offered (tested). |
| D-65 | 973 |  | A reroll keeps every limited modifier, the Advantage, and the Disadvantage of the first roll. Bonus dice on the Check, such as the 1d4 of 11468, are rolled once and kept. |
| D-66 | 981 |  | After Luck is spent the new roll counts, so the log labels the first roll as not counting. |
| D-67 | 1025, 7766 | Does a swallowed Hero refresh AP? | Yes. 7766 lets them spend AP in their activation, and the refresh is where AP come from. |
| D-68 | 1025, 7766 | Does a swallowed combatant, who has been removed from the battlefield, refresh AP at the start of the round? | Yes, as the engine does now. 7766 keeps them eligible to activate and lets them spend 1 AP on a Check to escape, which needs AP in every round. |
| D-69 | 1027, 14751, 2648 | Whose bonuses count for a side's Initiative roll? | Every bonus granted to the party counts once, whoever on the battlefield grants it, in competitive and PvE rolls alike. Instances with the same name do not stack. |
| D-70 | 1027, 15420 | When a side may roll Initiative twice, is it asked which roll it keeps? | In solo and cooperative play yes, when the two rolls give different phase orders. In competitive play the engine takes the higher roll without asking. |
| D-71 | 1029 | Does a Knocked Out Party Leader who still lies on the battlefield provide the Initiative modifier? | Yes. They are still on the battlefield. |
| D-72 | 1029 | Does a Knocked Out Party Leader who still lies on the battlefield provide the modifier? | Yes. Only a Leader who is not on the battlefield is replaced. |
| D-73 | 1029 | Does a side with no Hero on the battlefield also lose other bonuses to its Initiative roll? | No. It loses only the ability modifiers. |
| D-74 | 1029, 1031-1033 |  | The interface picks the Initiative roller without asking: the highest INT + SPI, then DEX. |
| D-75 | 1035 | What does "roll off again" repeat? | The whole roll of both sides, with INT and SPI and the DEX tie-breaker, until one side wins. |
| D-76 | 1035 | What is rolled again when Initiative is still tied? | The whole roll of both sides, with INT, SPI, and the DEX tie-breaker. |
| D-77 | 1039, 1041 | Does an effect that lasts until the start of a round still count in that round's AP refresh and Initiative roll? | Yes. It ends after Initiative is determined. |
| D-78 | 1039, 1130, 1134, 7766 |  | What a swallowed Hero wears or holds works at the start and the end of a round, for them alone. Optional abilities ("may") are refused. A party waits for them only if what they wear can restore them. |
| D-79 | 1039, 1130, 1134, 7766 | Does what a swallowed Hero wears or holds work at the start and the end of a round? | Yes. 1130 says all rules, 1134 names item effects, and 7766 lists what a swallowed Hero cannot do without naming worn items. The engine does not do this yet. |
| D-80 | 1039, 1134, 1938 | Do effects at the start or end of a round work when their holder is Knocked Out? | Yes, while the holder lies on the battlefield. Knocked Out forbids Special Abilities and says nothing about worn items, conditions, or Auras. |
| D-81 | 1055, 1988 | When can a Stunned or Sleeping combatant not spend AP? | During their own activation they can pay no AP cost at all, including costs of effects at its start and end. Costs of 0 AP and costs in HP or NRG are not blocked by this. |
| D-82 | 1059 | When does a Summon that no Power created activate? | It becomes an eligible combatant, offered at its side's next opportunity, and never acts out of turn. Once its side has Passed, it waits until the next round. |
| D-83 | 1059, 5340, 5342, 4598 | Which Summons activate right after the current activation? | Those made by a Power, or by a scroll, since the summoning scrolls name the Summon Power Standard. Any other Summon becomes eligible at its side's next opportunity, unless its own rule says otherwise. Only a new casting of the same Power removes the caster's earlier Summons from it. |
| D-84 | 1059, 5342 | Which Summons activate at once? | Only those whose own rule says so, and only if their side has not yet Passed this round. After the Pass they wait until the next round. |
| D-85 | 1059, 5342, 10171 | When does a Summon activate if its Power was cast inside a granted activation, and who goes first among several? | Right after the caster's own activation ends, even if an outer activation goes on. If the caster is not acting, after the current activation. The controller chooses among their own Summons, and different sides follow the order of 3.6. A Relentless Assault waits until no activation is open. |
| D-86 | 1059, 5342, 7519 | When a Summon Power is cast inside an activation that another combatant granted, after which activation does the Summon activate? | After the caster's own activation, because 5342 names "the caster's activation". The activation that granted it continues afterwards. |
| D-87 | 1067 | Do AP spent on a Reaction during one's own activation count as AP spent in that activation? | The engine counts them. The text does not decide it. |
| D-88 | 1067, 1074 | What happens when the only actions still possible cost 0 AP? | The combatant may take them and may end the activation at any time without spending AP. The 1 AP is owed only while an action that costs AP is legal. Dropping an item does not count as an action here. |
| D-89 | 1067, 1075 | Does AP spent on a Reaction during one's own activation satisfy "at least 1 AP"? | No, only AP spent on actions counts, and an action that costs 0 AP does not. The Reaction part is not tested. |
| D-90 | 1067, 1075, 1086 | Does AP spent on a Reaction during one's own activation count as the 1 AP that must be spent before the activation can end? | Yes, as the engine does now: 1075 asks only that the combatant has spent at least 1 AP. The stricter reading is that 1067 asks for AP spent to perform actions, so a Reaction would not count. |
| D-91 | 1067, 1075, 1427 | Does AP that a combatant spends on a Reaction during their own activation count as the 1 AP they must spend before the activation may end? | Yes, as the engine does now. 1427 calls a Reaction an action and allows it during the combatant's own activation, and 1075 asks only that the combatant "has spent at least 1 AP". |
| D-92 | 1068, 1776 | Does an activation that a rule ends still resolve its end-of-activation effects? | Yes. Only a fall to 0 HP skips them. The engine skipped them before. |
| D-93 | 1069, 1071 | Do end-of-activation effects see the combatant as having activated already? | No. Step 5 (the mark) comes after step 4. |
| D-94 | 1069, 1134, 1787 | Does an effect still resolve if an earlier effect at the same moment ended it, or removed its holder? | No. Each effect is checked again just before it resolves. |
| D-95 | 1071 to 1078, 7519 |  | A combatant's activation inside another one of theirs interrupts it. The first goes on afterwards with its own chain, spent AP, and limits. What lasts until its end (Poisoned included) waits for its own end. A fall ends both. A Summon made in the inner one does not wait for the outer one. |
| D-96 | 1071-1078, 7519 | If a combatant who is already acting is granted another activation inside their own, what happens to the first one? | It is interrupted and goes on afterwards as an ordinary activation with all its limits: Multiple Attacks, Reflex Attacks, and the end at 0 HP. A fall ends both. The engine lets it go on, but without those limits. |
| D-97 | 1104, 7625 | Does HP loss that is not damage, such as Bleeding, wake a Resting Group? | No. The text says "suffers damage", so only damage of 1 or more after mitigation wakes the Group. |
| D-98 | 1104, 7625, 1574, 5.4.2 | What counts as a Group that suffers damage? | At least 1 damage after mitigation to any member, also when Temporary HP absorb it. HP loss is not damage and does not wake the Group. |
| D-99 | 1116, 16374 | Does the number order of the Dire Wolves apply outside Learn to Play? | No. 16374 says "In this teaching game". Everywhere else 1116 uses Random Determination. |
| D-100 | 1116, 16374 | Which Groups activate in number order without dice? | Only those in Learn to Play, the one place where I found a rule that sets such an order. |
| D-101 | 1134, 1039, 1938, 4821 | Do worn items and other passive effects of a Knocked Out Hero still resolve at the start and the end of the round? | Yes. 1938 forbids activating, actions, moves, attacks, Powers, Special Abilities, and Reactions. An item that restores HP at the end of each round is none of these, and 1785 ends Knocked Out when HP rises above 0. |
| D-102 | 1149 | How does the game decide which of two simultaneous effects is more specific? | It does not judge this in general. An entry that states its own time or order is implemented and tested with that entry. |
| D-103 | 1149 | How is it decided which of two conflicting rules is more specific? | The engine has no general test. Each exception is written into its own rule. |
| D-104 | 1151 | To which side does an effect belong when effects are ordered? | To the side of the combatant who holds it. An effect that nobody holds, including the area of a Power, belongs to step 4. |
| D-105 | 1151, 1152 | To which side does an effect belong? | To the side or Monster Group of the combatant that holds it. An effect that nobody holds belongs to step 4. |
| D-106 | 1154, 1160 | In what order do separate rules of the world, such as weather and a scenario, resolve? | By Random Determination between the rules, when the order could matter. Effects of one rule keep their printed order. |
| D-107 | 1154, 1160 | In what order do two separate world rules resolve, such as weather and a scenario? | The text gives an order only within one rule. Between separate rules, use Random Determination. |
| D-108 | 1154, 1160 | In which order do two separate world or scenario rules resolve at the same moment? | By Random Determination. |
| D-109 | 1158, 1160 | When must simultaneous effects of one side be ordered by a player or by dice? | Only when the order could change something: two different effects can reach the same combatant, and they differ in kind (harm, help, or other). Two effects that only harm, or only help, resolve in list order without a question. |
| D-110 | 1250, 1251 | Does an enemy within the Hide distance prevent Hide when that enemy has no LOS, while another enemy has LOS through Cover? | Yes, literally: "no enemy is within your Hide distance" has no LOS condition. The rule for losing Hidden later (5.9) does name LOS, so the two differ. |
| D-111 | 1267 | Which ability does Spot use when only one of them has Disadvantage? | The one with the higher modifier. Advantage and Disadvantage decide only between equal modifiers. |
| D-112 | 1303, 1393, 1395, 1397 | What does a Climb cost in Grid Mode when the top is the next square: only 2" for each 1" of height, or the 1" for the horizontal square as well? | The text gives only the cost of the height. The engine adds the square, so a 2" climb costs 5" and not 4". I recorded the engine's cost as the ruling, and my tests hold under either reading: they check 2" more for each 1" more of height, not possible with Speed 3", and possible with Speed 5". |
| D-113 | 1321, 1331 | May a combatant walk over or stop on a marker that an Interact action could resolve but has not yet resolved? | No. The marker closes its square until it is picked up, claimed, or removed, unless its own rule allows overlap. This is the engine's behaviour and the stricter reading. I adopted it after a first, looser reading failed. |
| D-114 | 1325, 1355 | A combatant who can fly may teleport into empty air. What happens then, since no rule lets anyone stay in the air between Moves? | The destination is legal, and the combatant then falls, because flight ends without a supporting surface (1325). The interface should warn about the fall before the choice is confirmed. |
| D-115 | 1325, 1355 | What happens when a flyer teleports into empty air over a pit? | It is a legal destination for someone who can fly. They stand at the height of the rim, and then fall unless they hover. Monsters and automatic choices never take empty air. |
| D-116 | 1361, 1363, 1369 | Does Push or Pull run in one straight direction, or may the controller choose every square, so that the path bends? | Every square is chosen separately, as 1369 says, provided that each one is farther from the source, or nearer to it for a Pull. If "directly away" is meant to keep the path straight, the failing test should be withdrawn. |
| D-117 | 1369, 1371, 1373 | When the controller picks every square of a Push or Pull, may they bend the way in order to aim at an obstacle for a Collision? | Each square must be legal and lead farther from the source (or nearer). The way may turn at any square. It ends when the distance is used up, where it runs straight on into terrain or a combatant (Collision), or where no legal square is left (a Collision if terrain or a combatant is the cause). |
| D-118 | 1371, 1373 | When a Pull brings the target up against the combatant who pulls, before the full distance is used, is that a Collision? | Yes. Another combatant caused the early stop. The engine labels it so. It matters only for effects that name Collision damage, and I wrote no separate test for it. |
| D-119 | 1377, 1417 | May the controller choose to send the target over an edge, and when is the landing square chosen? | Yes, at any square of the way that borders an edge. The way and the place below it are one choice, because the same controller chooses among equally near points. |
| D-120 | 1433, 2621 | When a Reaction that ignores forced movement or Prone was committed to a damaging source, how much of that source does it stop? | Only the first forced movement or application of Prone that would affect the combatant. A later one from the same source resolves normally, because the text says 'that forced movement or application of Prone'. |
| D-121 | 1433, 4473 |  | A committed scroll is the one scroll of that round until its commitment is released. |
| D-122 | 1437, 1709, 1791 | Does a Reflex Attack that was already paid for still strike a shooter who has been Knocked Out meanwhile? | Yes, if the shooter is still on the battlefield and within melee distance. |
| D-123 | 1439, 1647, 1649 | When one use of an effect deals damage several times, does one Block cover all of it? | Yes, as one pool. The shield is rolled once, and the shield AV that is left goes on to the next damage effect of the same use. |
| D-124 | 1439, 1649, 1653 | One Power or item use has several separate physical damage effects. Does one Block cover all of them? | Yes. The shield is rolled once, and its AV is one pool that is spent across the effects in order. Chest AD and flat AV still apply to each effect anew (1622). The engine uses the Block on the first effect only. |
| D-125 | 1439, 1649, 1653, 1558, 1559 | One Block of a use with several damage effects: what is spent first, and how much of the shield is gone when a Critical Hit halves AV or the attacker ignores part of it? | Chest and flat AV apply to each effect anew and go first. The shield is rolled once, and its AV is the pool. Spent is the smallest amount of shield AV that was needed for the damage stopped, including what the halving or the ignored AV took off it. An effect that ignores all AV, or that is not physical, spends nothing. |
| D-126 | 1443 | What does a Monster pay for a Reaction that a rule allows it? | No AP, because Monsters do not spend AP (1122). |
| D-127 | 1457, 4566, 6000 |  | The target chosen after a rejection is a target of the same attack. Whoever guards it answers the declaration too, once. The rejected combatant cannot take the attack back with a Reaction. |
| D-128 | 1457, 4566, 6000 | What happens after a failed Check rejects a target? | The rejected target stays ineligible for that attack. Other targets of the same attack remain (R-200). If none remains, the attacker must choose another legal target, and without one the attack is lost and its cost is not refunded. |
| D-129 | 1509 | Must the game ask the controller for the order of flat mitigation? | No. The engine applies the order that leaves the least damage, without a question. |
| D-130 | 1509 | The affected combatant's controller chooses the order of other flat mitigation. Must the game ask? | The game does not ask. It applies the order that leaves the least damage. |
| D-131 | 1509 | Who orders the flat reductions after AV? | The engine does, without asking. The reduction that fits the fewest of the damage types present goes first. Among equals, passive reductions go before those of Reactions. |
| D-132 | 1541, 1558, 1559 |  | The blunt Critical Hit effect and the attacker's own after-attack Shift both follow the attack. I kept the engine's order (Shift first); the log now names the cause of Prone or of the lost AP. |
| D-133 | 1546, 1547, 1562 | With a wider critical range, does a die that scores a Critical Hit below its maximum also explode? | No. It scores the Critical Hit and its riders, but 1547 gives a bonus die only for a die at its maximum. The engine agrees. |
| D-134 | 1547, 1562 | With a wider critical range, does a die below its maximum value explode? | No. It is a Critical Hit with its riders, but only a die at its maximum explodes, because 1547 speaks only of the maximum value. |
| D-135 | 1559, 1691 | Does the rider of a blunt Critical Hit (lose 1 AP, or become Prone) apply after a successful Parry? | Yes. Unlike the slashing rider, it states no damage requirement, so it is an effect that does not require the attack to damage the target. |
| D-136 | 1559, 1691 | Does the rider of a blunt Critical Hit still take 1 AP (or make the target Prone) after a successful Parry? | Yes. The rider does not require damage, and 1691 lets such effects resolve. |
| D-137 | 1559, 1776 | Does a Hero whom a blunt Critical Hit fells, or who is already Knocked Out, lose 1 AP to its rider? | Yes. The rider asks only whether AP remain, and a Knocked Out Hero keeps unspent AP. The Prone half changes nothing, because the Hero is already Prone. |
| D-138 | 1576, 1655, 1668 | May damage that comes after the attack resolves be Blocked or Dodged, and does it reach a combatant that Dodged the attack? | Yes to both. It is a separate source with its own Reaction window, not a delayed effect in the sense of 1668. Conditions and forced movement in the same trigger still belong to the attack, so a successful Dodge covers them. |
| D-139 | 1582 | May a combatant pay an HP cost equal to all of their current HP? Does a loss they did not choose come off Temporary HP? | Yes to both. 1582 asks only for enough current HP, so the payer falls to 0 HP. A loss from a condition, a trigger, or a failed Check comes off Temporary HP first (1584). |
| D-140 | 1582 | May a combatant pay an HP cost equal to their current HP, and so fall to 0 HP? | Yes. The text asks only for enough current HP to pay it, and any stricter limit must come from the effect itself. The engine refuses. |
| D-141 | 1582 | May a combatant pay an HP cost equal to their current HP? | Yes. The text asks only for enough current HP. The payer falls to 0 HP and loses all Temporary HP. The ability they paid for still resolves. |
| D-142 | 1582, 1584 | Which HP losses count as chosen, and so skip Temporary HP? | Costs, Blood Price, a loss inside an ability that the combatant used, and a loss they picked in a choice or accepted in an offer. A loss from a condition, an automatic trigger, a failed Check, a table, or the other branch of a declined offer comes off Temporary HP first. |
| D-143 | 1582, 1584, 5437, 6334, 18009 | Does Temporary HP absorb Blood Price? | Yes. 6334 calls it HP loss, it is not chosen, and it is owed even when the caster cannot afford it, so 1584 applies. The engine now treats it as a cost that bypasses Temporary HP (src/engine/cast.ts near line 167). It belongs to section 8, so I wrote no failing test. |
| D-144 | 1622, 3775 | Does Enchanted +X help Chest armour that has flat AV and no AD, such as the Fur Coat (3719)? | No. The quality adds to AD rolls, and that armour rolls none. |
| D-145 | 1624, 3403, 3411 |  | A shield's AV is described as counting only when Block is used. |
| D-146 | 1641, 1657 | When does a source roll no damage dice, so that a Dodge against it resolves when declared? | When nothing known at the declaration gives it a damage die: its own dice, bonus dice, Empower, and a Critical Cast are all counted. Dice that a later trigger adds are not foreseen. |
| D-147 | 1645, 1655, 1668, 1576 | May the target react to damage that the attacker's rule deals after the attack resolves? | Yes. It is a separate source with its own Reaction window. The failing test uses Block, because 1668 could be read to forbid Dodge against a delayed effect. |
| D-148 | 1663 | What is a delayed part that a successful Dodge does not cover? | A granted rule that does nothing except wait for the start or end of a round, a phase, or an activation. A granted rule that also changes numbers or gives actions is covered by the Dodge. |
| D-149 | 1671 | Does harm that cannot be Dodged protect the whole Power or ability, or only that part? | The whole source, because 1671 speaks of a source whose entry says that it cannot be Dodged. |
| D-150 | 1709, 1437, 1776, 1791, 639 to 655 | Two enemies answer the same shot or the same Move with a Reflex Attack, and the first one fells the Hero. Does the second still happen? | Against a shot, yes: its AP was paid at declaration, and a Knocked Out Hero is a legal target. Against a Move, both triggers occur at the same point, so the second enemy may still declare it, as the engine allows now. The engine drops the attack against a shot. |
| D-151 | 1709, 1437, 1791 | Two enemies have paid for a Reflex Attack against one shot, and the first fells the shooter. Does the second still strike? | Yes. It has been paid for, and a Knocked Out Hero is a legal target, so the attack is made and adds a Wound if it damages. |
| D-152 | 1709, 3594 | May a Reflex Attack be made with two Light weapons, and does the same hold for other attacks that a rule grants? | Yes for the Reflex Attack: "one melee attack" with two Light weapons is one attack, for 1 AP, with Disadvantage on both rolls. For other granted attacks nothing was changed: they still use a single weapon until this is ruled. |
| D-153 | 1709, 3594 | May a Reflex Attack be made with two Light weapons? | Yes. It is one melee attack, and the trait calls the pair one attack for Reaction limits. Both weapons must be legal, and both rolls have the Disadvantage of the Reflex Attack. |
| D-154 | 1719, 3597, 3638 | Does a Hero with empty hands wield Unarmed Combat for Trip? | Yes. The profile lists Trip, and the trait would otherwise do nothing. |
| D-155 | 1719, 3638 | When may a Hero Trip with bare hands? | When Unarmed Combat is available as an attack: both hands free, with no weapon, no shield, and no natural attack. |
| D-156 | 1745 | May Trip be declared against an immune target? | The game may refuse it at declaration, at no cost, because it could have no effect. The engine does this, and the test accepts either form as long as the target does not become Prone. |
| D-157 | 1745 | May the game refuse Trip against an immune target at declaration, instead of taking the AP and doing nothing? | Yes. It refuses at no cost, because the action could have no effect. |
| D-158 | 1775, 1906 to 1914, 1938 | Does a Hidden Hero lose Hidden when HP loss, such as Bleeding, takes their last HP? HP loss alone does not end Hidden (1908), and Knocked Out is not in the list. | The engine ends Hidden with Knocked Out. By the letter, they would stay Hidden while they have Cover and no enemy is within their Hide distance. I kept the engine's reading and wrote no red test. |
| D-159 | 1776 | What stops when a Hero is reduced to 0 HP during their own activation, if the Injuries Table puts them back on their feet? | Everything under way stops where it is: the Move or Shift, an attack before its damage roll, a Cleave, a cast before its Casting Check, and an ability before it takes effect. Reactions go on, and so does what begins after the fall. |
| D-160 | 1776, 1069 | Bleeding fells a Hero at the end of their activation. Do the other end-of-activation effects still trigger? | No. What has not triggered yet does not, and a Poisoned skipped in this way remains for the next activation. |
| D-161 | 1791, 1773 | One source deals damage in two parts. The first part reduces a Hero to 0 HP. Does the second part give another Wound? | Yes, literally: 1 Wound for the fall (1773 to 1779) and 1 for the damage suffered while Knocked Out (1791). If the Injuries Roll put the Hero back at 1 HP, the second part is a new fall with its own Wound and roll. 'Once per source' limits only damage to a Hero who is already Knocked Out. The engine does this and a test marked '(ruling)' holds it, but it is harsh, so the owner should confirm it. |
| D-162 | 1809, 1829 | Which item stays in hand when a Mangled Arm no longer allows both? | The Primary Weapon stays, a Versatile one in one Hand with its one-handed die. Everything else is stowed for 0 AP. |
| D-163 | 1811 | Does a Hero with all 17 lingering injuries still suffer the rest of a rolled result, such as returning to 1 HP on a 16? | The text says only 'apply no additional lingering injury'. The test checks only that none is added. The engine stops there and leaves the Hero Knocked Out and Prone. The owner should confirm that. |
| D-164 | 1811, 1781 | What happens if a modifier makes every injury the Hero does not have yet unreachable? | No injury is added, as for a Hero who has all 17. |
| D-165 | 1811, 1821 | A Hero who already has all 17 lingering injuries rolls 3 to 19: do they stay Knocked Out, or does the band of the result still apply (9 to 14: Prone at 1 HP, 15 to 19: standing at 1 HP)? | The engine leaves them Knocked Out, because no result is applied. The text only says "apply no additional lingering injury", so returning to 1 HP on 9 to 19 is also possible. |
| D-166 | 1827 |  | Only potions carry an Item Tier on the Source. |
| D-167 | 1827 | Does Severed Bowel also kill a Hero who has left the battlefield before the end of the adventure? | Yes. The death comes after the result is settled, so it changes nothing in it, and what they extracted stays secured. |
| D-168 | 1827, 1809 | Does Perforated Bowel kill a Hero who is still Knocked Out when the adventure ends? | Yes. The death belongs to the result itself, and is not an ongoing modifier that waits for the Hero to stand. |
| D-169 | 1829 | Can a Hero with a Mangled Arm use a Versatile weapon in both Hands? | No. |
| D-170 | 1829, 1809 | Mangled Arm on a Hero who holds a Versatile weapon in both Hands: is the weapon stowed? | No. It is still legal in one Hand, so it stays there with its one-handed die for 0 AP. A two-handed weapon and a shield are stowed. |
| D-171 | 1844, 1809 | Is the half of Max HP of Adrenaline Surge counted with the lingering injuries? | Yes, with the Max HP that the Hero has once standing: 20 with Lacerated is 18, so 9 HP. |
| D-172 | 1850 | A second Frightened comes from another source and would last longer. Whose fear is it? | Only the duration changes. The existing condition, with its source, stays unless the new rule says it replaces it. The engine disagrees (E-6). |
| D-173 | 1850, 1852 |  | Unchanged: "keep the existing condition" with the longer duration. The first applier therefore decides whether the immunity of 1852 follows. The auditor would let the copy with the kept duration decide. |
| D-174 | 1850, 1852 | A condition from a neutral source is on a combatant, and an enemy applies the same condition for a longer time. Does the immunity of 1852 follow when it ends? | The engine keeps the first applier, so no immunity follows, even though the duration that counted came from the enemy. The conservative reading is that the copy whose duration is kept decides. |
| D-175 | 1852 | Does the immunity after an enemy's condition also block the same condition from an ally or from no combatant? | No. The text says 'from enemy effects', so conditions from allies, from oneself, and from no combatant still apply, and they leave no immunity behind. The engine agrees. |
| D-176 | 1852, 1868, 1946, 1988 | What is the 'next activation' for a condition or immunity that starts during that combatant's own activation? | The following activation, not the current one. The same holds for Poisoned gained during an activation. The engine agrees. |
| D-177 | 1862 | Does healing that restores nothing, at full HP, end Bleeding? | No. Bleeding ends when the combatant regains HP, and none was regained. No test covers this, but heal() in the engine returns before it ends Bleeding. |
| D-178 | 1874 | Can someone who already stands in water become Burning? The text only says that Burning ends when they enter water. | The engine refuses Burning while they stand in water, and I kept that reading. By the letter, they would burn until they enter another space of water. |
| D-179 | 1884 | When is "while it is in LOS" asked for a Frightened combatant? | Where each step begins. Their own teleport is willing movement, and is judged from where it begins. (From lane close-rules-6.) |
| D-180 | 1884 | Which Checks are 'against the source' of Frightened? | Spot, Push, Trip, a Check to resist the source's effect, and the user's own Check in an ability aimed at the source. A Casting Check is not: it is made against 12, whoever the target is. |
| D-181 | 1884 | Which Checks of a Frightened combatant are made against the source? | A Check for an ability whose only target is that enemy, and a Check that the enemy asks for. A Casting Check is made against 12, so it is not one. |
| D-182 | 1884, 1309, 1353 | May a Frightened combatant choose to teleport closer to the source? 4.4.1 lists Teleportation as a Movement Type, but calls it "placement", without moving through the space between. | The conservative reading is no: choosing to teleport closer is willingly moving closer. The engine allows it. I left no red test for this, because the text can be read either way. |
| D-183 | 1884, 1353 |  | A Frightened combatant may not choose to teleport closer to the source. The engine already does this. I read the code and wrote no test. |
| D-184 | 1892 | Does an ally who moves through the space of a Hidden combatant end Hidden? | Yes. The sentence says "A combatant that moves through", while the sentence before it says "An enemy". The engine now does this only for enemies (A6-9). |
| D-185 | 1896 | How does Hidden work with an attack inside an ability, and with a failed Casting Check? | The attack uses its own benefit, and a failed Casting Check does not end Hidden. This is how the engine already worked. |
| D-186 | 1899 | Is a Casting Check a Check that 'the acting combatant makes', for the Hidden benefit? | Yes. A Hidden caster of a harmful Power with no base damage dice makes the Casting Check with Advantage. With base damage dice, only the dice have it. |
| D-187 | 1899 | Is a Casting Check a Check that the Hidden combatant makes? | Yes. A Hidden caster of a harmful Power without base damage dice makes it with Advantage. |
| D-188 | 1900 (RC531 1963) | Which Check of a target has Disadvantage against a Hidden user, and how many? | Each target makes its own first such Check with Disadvantage, and only that one. A Dodge is a Check of the target like any other, so it can be that first one. |
| D-189 | 1916 | Does a Reaction that finishes in the middle of an enemy's Move count as a moment to lose Hidden? | No. The check waits until that movement ends. (From lane close-rules-6.) |
| D-190 | 1938, 4474 | Do the Auras of a Knocked Out Hero go on? They cannot use Special Abilities, but an Aura is not "used". | The engine lets passive Auras go on while the Hero is on the board, and stops them at death. Nothing in 5.8 or 5.9 ends them, so I kept that. |
| D-191 | 2022, 2024, 2026 |  | While the Party Leader is off the battlefield, the player of the nominated stand-in decides for the side. Without a stand-in, the player of the Leader does. |
| D-192 | 2024, 2026 | From the auditor: when does the stand-in for shared-control decisions act? | When the Party Leader's player takes no part, not when the Leader has left the battlefield. The auditor says the code already does this, and I did not check it. |
| D-193 | 2042 | May starting coins be spent before the first adventure of a campaign? | No. They all go to the Treasury, so a quick Hero keeps the starting package as printed, without the builder's purchases. |
| D-194 | 2061, 2736, 3386 | Which score is an item's requirement read against? | The score that lasts: the record, permanent bonuses, and other equipped items. The item's own bonus never counts, and neither does a passing effect such as a potion (R-95). |
| D-195 | 2063 |  | Every combination of ancestry, background, and class (3,360) leaves at least one legal chosen package, so no exception is needed. |
| D-196 | 2092, 1827 to 1843 | Do Lingering Injuries change the numbers on the Hero sheet? | Yes, for as long as the Hero has them: Max HP, Max NRG, and Speed, with the printed minimums. |
| D-197 | 2132 |  | A Hero without an NRG pool rolls again for Channel Energy, Resist Power, and Sharp Mind, which do nothing without NRG. Other Talents are kept. |
| D-198 | 2142 |  | Matched play rolls no bonus dice at all, trinkets and Gnome items included. The random tables themselves may be used. |
| D-199 | 2157, 2490, 4646 |  | The Artisan's Hammer is adventuring gear, so it cannot take the Masterwork or Elven quality. |
| D-200 | 2157, 3684 | From the auditor, still open: when a rolled Elf or Dwarf picks "3 Throwing Knives", is one knife improved, or the set? | The code improves one knife. I did not change it. |
| D-201 | 2164, 2166, 2168 |  | Only the first item of the rolled pair is Masterwork. |
| D-202 | 2172 |  | Human Trinkets can be sold, but cannot be bought or commissioned. |
| D-203 | 2178 | How does a scenario say that a death cannot be reversed? | With the existing word `noRise` on the dead Hero. The Glyph then cannot be used on them, so neither AP nor the item is lost. |
| D-204 | 2178 | In what state, and where, does the Hero return? | At 1 HP, Prone, with 2 Wounds, without old conditions and temporary effects. They stand where they fell, or in the nearest free space if that is taken (Random Determination among equals). |
| D-205 | 2179 | Do companions count as Hirelings, and does a Total Miss use up the bonus? | Companions do not count. A Total Miss does not use it: each Hireling's first attack in the round that is not a Total Miss gets +1. |
| D-206 | 2179 | Is an attack made more than 12" from the Immortal Candle, or before it was lit, the first attack of the round? | Yes. The first attack each round that is not a Total Miss is counted wherever it is made, so a later one in range gains nothing. |
| D-207 | 2179, 3256 | Does the Immortal Candle help Animal Companions? | Yes, by R-164. The author's earlier ruling in the ledger said no, and is replaced. |
| D-208 | 2180 | Awakening Bell: is the distance of 12" measured when the bell rings or when the Monster chooses? | When the bell rings, the Hero gets the effect until the end of the round. The 12" and Awake are tested when each Monster selects its Primary Target. |
| D-209 | 2182 | Strange Slippers: a fall of 6" or less that ends where no legal space lies below, so that the Hero is moved to the nearest legal space | Not a landing in a legal standing space: HP loss and Prone apply. |
| D-210 | 2183 | Is a 6 remembered for the Hero or for the object? | For the object, whoever holds the Key. The object facts `locked` and `magic` say what the Key can open. |
| D-211 | 2186, 5340 | Does a second Demon's Horn remove the first Imp? | No. 5340 speaks of Powers. Only the limit of 2 allied Summons in 2.5.1 applies. |
| D-212 | 2201, 2241, 2458 | "While in Cover": from whom? | Cover from the enemy whose distance is being compared, by 2.8.4, without Cover that comes only from a sight line crossing a combatant, which never counts for Hidden. R-22 (standing in Cover Terrain) is for entries with no observer. |
| D-213 | 2203, 2354, 768 to 793 | When is a Hero "in Light"? | Whenever no square of their space is in Darkness. The battlefield starts in Light, so Sunlight Sensitivity applies in every scenario that does not set Darkness. A combatant partly in Darkness is not in Light. |
| D-214 | 2273, 2474, 2638 | Does "a Move" include movement granted by a rule, or a Shift? | Only the Move action. A Shift is never a Move. "Completing" (2273) means that the declared path was finished, not stopped by a Reaction, a failed Check, or being Knocked Out. |
| D-215 | 2305 | Nimble Escape: when does it happen, and is it optional? | After the attack has finished resolving, as an option, in any direction in which a Push from the attacker could move the Goblin. If no such square is free, nothing happens, and the use of the round is not spent. |
| D-216 | 2305 | Which squares are "directly away" in Grid Mode? | Those of a Push (1369): every square that increases the grid distance, with a diagonal counting 1.5" (604). The player chooses among them. |
| D-217 | 2321 | Aggressive: several enemies equally near | The controller chooses one of them, and each step must bring the Orc closer to it. The movement ends if the Orc becomes Engaged only when the controller stops. |
| D-218 | 2321 | Does a Hidden or Invisible enemy count as the nearest enemy in LOS for Aggressive? | Yes. Spot (1265) chooses a Hidden enemy within Line of Sight, so Hidden does not break LOS, and moving closer chooses no target. |
| D-219 | 2322 | Does a melee Critical Hit include Powers? | No, melee attacks only. The +2 has the attack's primary damage type. |
| D-220 | 2322 | Savage Attacks: type of the +2, and an attack that crits without an exploding die | The +2 has the type of the exploding die. Without an exploding bonus die (a die below its maximum that counts as a Critical Hit) there is no +2. |
| D-221 | 2338, 2724 |  | The Ratkin's Teeth are a melee weapon, but not a Primary Weapon. |
| D-222 | 2339 | Pack Hunter: does a Knocked Out ally, or the attacker, count as engaging the target? | No. Only another ally on the board that is not Knocked Out and is adjacent to the target when the attack is declared. A Summon or Hireling counts as an ally. |
| D-223 | 2355 |  | A cost of 0 NRG or 0 AP set by the rule is not changed by other cost modifiers. |
| D-224 | 2355 | Deep Elf Magic: a chosen Tier 1 spell that is a Reaction, or has Empower options | A Reaction spell keeps its own window and trigger and costs 1 AP and 1 Luck. Empower costs its extra NRG as printed, so it is possible only for a Hero with NRG. The Luck is spent even if the Casting Check fails. |
| D-225 | 2371 | Does "enemy" in Cruel Insight apply to Frightened as well? | Only to the effects that force movement or choices. Frightened counts from anybody. |
| D-226 | 2434 | Nomad: do falls, Collisions, and hazards made by a Power count as terrain? | Only terrain, weather, and hazards of the map or scenario, with no combatant behind them. Falls and Collisions are not included, nor areas made by Powers. |
| D-227 | 2482 |  | The 1 less is taken from the weapon's damage before its coating joins, for each target of the attack. |
| D-228 | 2482 | Performer: is "that enemy's next attack" used up by an attack that misses or is Dodged? | Yes. The next attack that is declared this round carries the reduction, whatever its result. A damaging Power is not an attack (R-04). |
| D-229 | 2483 | Does damaging an enemy who drops to 0 HP use Performer's round? | No, they have no next attack. |
| D-230 | 2498 | Scholar: is an unnamed object magical? | Non-magical unless its entry says magical, enchanted, or arcane, or names a Power or a magical effect. |
| D-231 | 2499 | Does Scholar cover Checks about a beast, a Monster, or a wound? | No, they are none of the four things named. |
| D-232 | 2530 | Hermit: does a Knocked Out ally within 4" count? | Yes. A Knocked Out Hero is still an ally on the board, so the Advantage is lost. Dead and extracted allies do not count. |
| D-233 | 2539 | Is Dark Devotion's once per round used when the Hero is at full HP? | Yes, the first enemy reduced to 0 HP uses it. |
| D-234 | 2546 | Shepherd: may the other combatant be Hidden or Knocked Out? | No. It must be an enemy of that Monster whom it could choose: visible, not Hidden, not Invisible, and not Knocked Out. Otherwise the Monster would be left without a target. |
| D-235 | 2547 | Two Shepherds equally far from the Monster? | Neither hides behind the other, so the Monster keeps a target. |
| D-236 | 2562 |  | The Noble's coins go to the Treasury as they are, after the accounts are settled. |
| D-237 | 2562 | Noble: which APL, and does a Noble who extracted count? | The APL of that party for this adventure. A Noble who left by extraction survived and was not Knocked Out, so they count. |
| D-238 | 2570, 6334 | Pauper: is the use spent when the roll is 1 to 3, and does it work against Blood Price? | The use is spent when the die is rolled, whatever it shows. It works against Blood Price, which is HP loss and only rules out Reactions and damage reduction. |
| D-239 | 2622 | Vicious: which Push? | Only the universal Push action, whose Check succeeded. Forced movement by weapons, Powers, and other rules does not count. |
| D-240 | 2624 | Counter Attack: AP and the use of the round when the attack does no damage | Both are spent when it is declared, because the entry has no pending trigger ("after the triggering attack resolves, if it damaged you" is part of the effect). HP lost to Graze is not damage. |
| D-241 | 2627 | Topple after several enemies were damaged? | The Hero picks one. |
| D-242 | 2628 | Does Weapon Specialist work on attacks outside your activation? | No, only attacks during your own activation. |
| D-243 | 2628 | Weapon Specialist: is the first qualifying attack used up by a Total Miss? | Yes. The first qualifying attack of the activation takes the bonus, whatever it rolls. For a pair of Light weapons, each roll qualifies by its own weapon. |
| D-244 | 2639, 795 to 830 | Marksman: is Cover from Darkness or an area included? | Yes. All Cover is the same state. Range penalties and an Invisible target stay. |
| D-245 | 2640 | Dodge Roll: is it possible after Dodging an area whose Source still has targets? | The Shift waits until the whole Source has finished, and only if the Hero can still Shift then. |
| D-246 | 2641 | Surprise Attack: an enemy that arrives or wakes during the activation | A Resting Monster has LOS as any other, so only LOS counts. A combatant that was not on the board at the start had no LOS, so the bonus applies. Each attack gets it, not only the first. |
| D-247 | 2645 | What does knowing a Hidden or Invisible enemy's space need? | Nothing: the board already shows it (R-26). |
| D-248 | 2646 | What is a Check 'involving Monsters'? | One about a Monster, or one that a Monster calls for. |
| D-249 | 2647, 2652, 2659 | "Once per round, when one ally ...": must the first occasion be used? | The holder's controller may decline, so that the use stays for a later ally in the round. |
| D-250 | 2650 | Savvy: what are the "consequences" of a failure? | Everything that the entry lists for a failure. The Check stays failed, the AP is spent, and the success effect does not happen. |
| D-251 | 2650 | Which Interacts are non-scoring for Savvy? | Any that is not about an objective, a chest, a wound, or a creature. |
| D-252 | 2653 | Sharp Mind: does a scroll count as "the next Power you cast", and what of a Power that costs 1 AP? | Scrolls do not count. The next Power uses up the discount even if it costs 1 AP and gets nothing. |
| D-253 | 2663 | Resist Power: is the Reaction legal when the condition depends on a failed Check or an Empower option? | Yes, if the chosen form of the Power could impose it on anyone. An Empower option that was not chosen does not count. |
| D-254 | 2665 | Intercessor: what does "from a source you can see" ask for? | LOS from the reactor to the combatant that made the attack or effect, who is not Hidden or Invisible to them. The new target must be legal for the attacker at that moment. |
| D-255 | 2667 | Which Hirelings are 'yours'? | Those you command (15556). The same reading applies to Tutelage (2647). |
| D-256 | 2724 | Which weapon is the Primary Weapon when two one-handed weapons are equipped? | The one in the main hand. The choice is made and changed only by what is put in which hand. |
| D-257 | 2732 | Does Martial Supremacy add a die to Unarmed Combat (3638)? | Yes. The engine counts it as a weapon attack. |
| D-258 | 2733, 3590 | Hybrid Martial Supremacy with two Light weapons: do both rolls get the extra die? | Only the Primary Weapon's roll. The other is not an Off-Hand attack, but it is not made with the Primary Weapon either. |
| D-259 | 2764, 2815, 1497, 1766 | Is the attack of a Monster a "weapon attack" for Shield Drill and Last Stand? | Yes. 1497 and 1766 speak of the weapon attacks of Monsters and Summons. Only the Beast Form attack is taken out, by 3221. |
| D-260 | 2771, 1733 to 1755 | Relentless: is the attack made when the Check succeeds or after the Push or Trip has resolved? After a 2" Push the target is out of reach of a normal weapon. | After the action has resolved. The attack must then be legal, so after a Push it usually needs Reach or a wall behind the target; after a Trip the target is Prone. |
| D-261 | 2772 | Is a Casting Check a STR, DEX, or SPI Check for Iron Discipline, and when is its AP committed? | A Casting Check counts, unless a rule says non-Casting (R-278). The AP is committed when a damaging effect is declared (1433), and released if no such Check fails. |
| D-262 | 2779, 5.5.4 | Killing Pursuit: does it answer a Shift, a teleport, or forced movement during the enemy's activation? | Any voluntary way of leaving, Move, Shift, or teleport, because the trigger names no action. Not forced movement. |
| D-263 | 2800 | May Hewing Strike hit the rival Hero just reduced to 0 HP, who stays on the board? | No. They are not "another enemy". |
| D-264 | 2800, 2926, 3111, 3212 | "Take this action immediately after" an attack, a kill, or a cast: a button or a prompt? | A prompt right after that attack or casting has resolved, with its printed cost. If declined, the chance is gone. Only during the user's own activation. |
| D-265 | 2802 | Reckless Charge with a Sweep: which targets get the 2 damage? | Each target that the straight Move led at least 3" toward. |
| D-266 | 2809 | Smash: must the enemy be within some distance, and is it a Move for Reckless Charge? | Any visible enemy that a straight run of up to 6" can approach. The movement is not the Move action, so talents that need "using Move" do not apply. |
| D-267 | 2810 | Whirlwind: does "within 2\"" extend the reach of the weapon? | Yes, for its attacks only: each target within 2" is legal for the chosen melee weapon. |
| D-268 | 2814, 2889, 2927, 2928, 2991 | "The first melee weapon attack you make during each activation" with a condition (half HP, Hidden): the first attack of all, or the first that meets the condition? | The first of the activation. If the condition does not hold for it, the bonus is lost for that activation. For Backstab (2837), Marked for Death (2874), Hunter's Mark (2912), Death Mark (2888), and Fatal Misdirection (3118), which say "first ... against" such a target, it is the first attack against such a target. |
| D-269 | 2838, 2845 | Do Shifts and moves granted by other rules count as "after you Move, Shift, or Interact"? | No. Only the universal actions named in bold count. The free Hide of Fade from Sight is the Hide action, so Quick Step answers it. |
| D-270 | 2840 | Pickpocket: from whom, what counts as consumable, and when is the Shift? | Heroes and Hirelings only, not Monsters or Summons. Potions, poisons, scrolls, Bandages, Waterskin, and the three special items labelled Consumable. Shift 2" only after a success. A Dodge stops the theft. |
| D-271 | 2847 | Is Scatter Caltrops a harmful ability that ends Hidden? | No. Placing the marker is not harmful. |
| D-272 | 2853, 2883 | Leap from Shadows and Shadow Jump: how long does Hidden last after the move? | Until the next action or movement by anyone (R-72). |
| D-273 | 2874, 2912 | Does marking with Marked for Death or Hunter's Mark end Hidden? | No. Choosing a mark is not harmful. |
| D-274 | 2883, 1916 | Shadow Jump: "You remain Hidden" when the new space is within an enemy's Hide distance or adjacent to one? | The teleport itself does not end Hidden. The normal check applies again from the next action or movement, by anyone, onward. |
| D-275 | 2884 | Cloak Killer: is the movement and the attack one purchase? | One button for 1 AP: move up to 3", then a weapon attack. |
| D-276 | 2888 | Death Mark: what if the first attack against the mark is not made from Hidden? | Nothing comes of it in that activation (R-68). |
| D-277 | 2912, 2915, 3595 | Hunter's Mark and Monster Hunter when one roll affects several targets | The +2 goes only to the marked target, or for Monster Hunter to each Beast or Monster that the first such attack or Power affects, before mitigation, through the per-target addition and not the shared roll. |
| D-278 | 2915 | Monster Hunter: what is provoked, and which Beasts are neutral? | Targeting or damaging one Beast ends the indifference of its whole Group. A Beast in a Group that is hostile to all is not neutral. |
| D-279 | 2919, 2921, 2928 | Do thrown attacks count as ranged weapon attacks? | Yes. |
| D-280 | 2920, 2.9.5 | Trailblazer ignores "additional movement costs" from Slippery Terrain, but 2.9.5 gives Slippery Terrain no cost, only a DEX Check | The clause changes only the cost of squares that are also Difficult Terrain. The DEX Check stays. |
| D-281 | 2950 | Healing Hands: is a scroll's healing included? | Yes, as a Power. |
| D-282 | 2950, 2952, 3199 | Do Healing Hands and Protective Prayer include the Hero? | No. They say "allies". Nature's Recovery says "each target", so it includes the Druid as a target. |
| D-283 | 2951 | Do optional rules, such as Sacred Champion and Zealous Smite, count in the odds? | No, just as Reactions and Luck are left out. Only what happens without a choice counts. A Monster's optional rule counts if it costs nothing, because Monsters always use it. |
| D-284 | 2951 | Does a zone of a Power that deals holy damage to the same combatant in a later round bring the 2 of Wrath of Faith again? | No. R-77 names 2951 and gives a flat bonus once for each Power and combatant, on the first damage. If the casting itself has given somebody the 2, its zone does not give it again. A new casting does. |
| D-285 | 2951 (also 3066, 3144, and 3211) | Does R-77 (a flat bonus once for each Power and combatant, on the first damage) also cover a zone that hurts the same combatant again in a later round? | Taken literally, yes: the bonus comes once. The engine adds it each time for Wrath of Faith, which I saw in a test run. From the code, Burning Soul (3144) does the same; I did not check 3066 and 3211. I changed nothing, and the new test covers only the first damage to each combatant. |
| D-286 | 2951, 3066, 3144, 3211 | A flat bonus to an effect or Power that rolls more than once | Once for each attack or Power and each combatant affected, on the first damage of the right type, not once for each roll. |
| D-287 | 2952, 3036, 3042, 5.5.2 | Is a Dodge against a Power a "Check made to resist" it? | No. Dodge avoids the damage. Checks that the Power itself requires count. |
| D-288 | 2957 | Battle Theurge: how is 'may add SPI instead' applied? | SPI replaces STR or DEX only when it is higher. |
| D-289 | 2959 | Blessed Weapon: does 'they deal +2 holy damage' need the attack to have been made holy? | No. All weapon attacks against Undead or Fiend enemies get it, following the grammar of the first sentence. The narrower reading would be only attacks changed to holy; the owner may prefer it. |
| D-290 | 2965 | Final Benediction: may the ally's own Reaction, already declared, stay? | The trigger is "before the affected ally declares a Reaction", so it is not offered once that ally has reacted to the Source. |
| D-291 | 2995, 18127 | An ally who is already Frightened comes within the Aura of Courage. What happens? | Their Frightened ends, because an Immune combatant cannot suffer it. |
| D-292 | 2996 | Holy Retribution: is the cost released if the Source does not damage the Paladin? | No. The trigger is the declaration, so 1 AP and 1 NRG are spent at once, and only the damage depends on the result. |
| D-293 | 2998, 3002, 3029, 3033, 3035 | Does "once during each activation" mean once in anybody's activation, or once from one of the holder's activations to the next? | From one of the holder's activations to the next (the narrower reading, as 1753 tracks such things). |
| D-294 | 3002 | Which attack uses Crusader's Charge, and who is pushed by a multi-target attack? | The first qualifying melee weapon attack is the use, even if it does no damage. Only the enemy moved toward is pushed. |
| D-295 | 3003 | Does Beacon of the Just need LOS to the ally? | No, the text names none. |
| D-296 | 3028 | Counterspell against a scroll | Not legal. The trigger is "the casting of a Power", and reading a scroll is a different action (4.3.4). |
| D-297 | 3033 | Does a first cantrip whose Casting Check fails use Empowered Cantrip? | Yes, it was the first one cast. |
| D-298 | 3034 |  | Empower on an echoed Power costs its own NRG. A failed echo still counts as cast with Spell Echo. Only Powers whose Casting Check succeeded in this activation qualify. |
| D-299 | 3035 | When is Quick Cast's NRG paid, and does it cover scrolls? | In the Wizard's own activation it is a button pressed before choosing the spell, and the NRG is lost if no spell follows. Scrolls are not covered (R-81). A Reaction spell gets only the +1. |
| D-300 | 3040 | Is Overchannel's "may reroll each" chosen die by die? | One yes or no for all the 1s and 2s of a roll. |
| D-301 | 3042 | Is a Power that an enemy casts from a scroll an enemy Power? | Yes. |
| D-302 | 3064 | Mental Shield: does any Power count, or only one that deals arcane or psychic damage? | Only a Power or other source that deals arcane or psychic damage. |
| D-303 | 3065 | Is Kinetic Push a Power? | No. Mind Spear, Force Blast, and Master Telekinetic add nothing to it. |
| D-304 | 3066, 3144, 3211 | Does the zone of a Power give the flat bonus again to somebody whom the casting itself, or an earlier roll of the zone, has already hurt? | No. By R-77 it is once for each casting and combatant, and the zone belongs to its casting. A new casting gives it anew. |
| D-305 | 3071 | Whom may Psychic Echo choose? | An enemy within 6" of any damaged target, without LOS, but not a Hidden or Invisible one (1890). |
| D-306 | 3071, 3078-3080 | Are Tier 0 Psychic Techniques Psychic Abilities? | Yes, as 3033 calls a Cantrip a Tier 0 Arcane Spell. |
| D-307 | 3072 | "You may Slide them 2\"" | Up to 2", or not at all (1365). |
| D-308 | 3073 | Iron Mind: is the reroll a Reaction? | No label and no cost, so it is not. It is offered after the d20 and before Luck, once a round. |
| D-309 | 3073 | Is an INT Casting Check an INT Check for Iron Mind? | Yes, and it may be rerolled. |
| D-310 | 3074, 4419, 2996 |  | Damage that another rule adds inside an attack or a Power is no damage roll of that attack or Power: no bonus, no Critical Hit, no coating. It never sets off the trigger that dealt it. |
| D-311 | 3103 | Arcane Gambit: must they Shift to become Hidden? | No. After damage they become Hidden where they can, whether they Shift or stay. |
| D-312 | 3105 | Smoke and Mirrors: do Cantrips count, and what does declining the Shift do? | Any arcane Power counts, Cantrips too. Declining declines the whole use, which is kept. |
| D-313 | 3112 | Is one merely inside an area targeted, and are Monster attacks weapon attacks? | Not targeted (R-191). Monster attacks are weapon attacks (R-131). |
| D-314 | 3118 | What does "cannot see you" cover? | Hidden, Invisible, no LOS, or beyond a Blinded enemy's sight. |
| D-315 | 3141 | Which damage type does Blood Surge add? | The Sorcery's own type, or fire with Burning Soul. No HP is asked for when no enemy is still affected. |
| D-316 | 3148 | Which Imps count against Infernal Familiar? | Only one that this Talent created. |
| D-317 | 3148, 2.5.1 | Infernal Familiar when 2 Summons are already in play | Legal. The party then dispels one, which may be the new Imp. |
| D-318 | 3155 | What is 'once during each activation'? | Once in each activation, anybody's. |
| D-319 | 3171 | Do companions and NPCs check or burn from Infernal Bolt? | No: only Heroes, Hirelings, and Summons check, and Monsters burn. |
| D-320 | 3196 | Does a form that is not a Wild Shape Form, such as a polymorph, block Wild Shape? | No. |
| D-321 | 3197 | Verdant Ward, Shield of Faith, and Shield Drill: is an ally inside an area "chosen as the target"? | No. Only a combatant that was chosen (src.tg). Each target of a Sweep is chosen. Oath of Protection (2989), which says "would deal damage to", does cover areas. |
| D-322 | 3198 | May Thornwhip Pull less than 2 inches? | No: all of it or nothing. |
| D-323 | 3203 | Stormcaller, when the Ritual affects several enemies: whose odds show the 1d8? | Nobody's, when a person has to choose the enemy, because the choice is still open. With one enemy it counts in full. If the engine picks at random, each enemy has an equal share. |
| D-324 | 3203 | When a Ritual rolls separately for each target, which roll gets the Stormcaller die? | The first. The die is given at the first damage roll, and the player may then choose any enemy whom the Ritual affects. |
| D-325 | 3203, 3141, 3149, 3078 | "Choose one enemy affected by that roll" when that enemy has dodged | Not legal: a combatant whose Dodge succeeded is no longer affected. A Dodge that has not been rolled yet does not matter. |
| D-326 | 3204 | Packspeaker: which Beasts does a Druid control? | Beast Summons of the Druid and Animal Companions that belong to the Druid. Not a Beast Form, and not Monsters under a control Power. |
| D-327 | 3211 | Does a Ritual cast from a scroll get the +3 damage? | Yes, it is a Druidic Ritual. |
| D-328 | 3212 | Circle Renewal: "All allied combatants within 6\" of you", with or without the Druid? | Without the Druid, as for "allies" elsewhere. |
| D-329 | 3212 | Do Minor Rituals allow Circle Renewal? | Yes, a Ritual of any Tier. |
| D-330 | 3217 | May Hands, Chest, or shield items be changed while in a form? | No. |
| D-331 | 3230 | Does a Knocked Out adjacent ally count for the Wolf's Bite? | Yes. |
| D-332 | 3232 | Great Eagle: when is a combatant "using Fly"? | Only while the flying Move is in progress. After landing, Cover applies normally. |
| D-333 | 3236 | Is 'the first Pounce each activation' only in the Druid's own activation? | No: any activation, so a Reflex Attack counts. |
| D-334 | 3256, 3268 | Do rules about Hirelings include Animal Companions (2179, 2647)? | Yes. An Animal Companion is a subtype of Hireling, so authors test `it.hireling // it.companion`. |
| D-335 | 3411, 4639, 4651 | Do the Bell and the Snare end at the end of the round, having no printed duration? | No. They last until triggered, since their removal is the stated end. |
| D-336 | 3475 |  | When the second result is again an artifact that the party controls, the party gains the coins of that result and half the artifact's price, rounded down. This also holds if it is a different artifact that the party controls. |
| D-337 | 3475, 3476 |  | A Treasure roll is rerolled at most once, even when both artifact rules apply to it. The reroll repeats the whole d100, with the same Advantage or Disadvantage. |
| D-338 | 3476, 4144 |  | The Tier 5 Enhanced Shield Table is rerolled under the limit only when it lands on The Aegis or Wall of the World. The substitute is Tier 4 Special Armour and Shields. |
| D-339 | 3582, 3608, 3688 | Do the knives of one set of Throwing Knives count together as "this weapon" for Agile? | Yes, kept as it was: the second knife thrown from a set has no Disadvantage. The set is one entry with one row of traits, and each knife can be thrown only once in an activation, so counted singly Agile could never help a thrown knife. Separate items, such as two Javelins, each have their own count. The strict reading of 3608 is possible, so the lead should confirm. |
| D-340 | 3583, 3588 | Does Cleave follow a target that Graze's HP loss reduces to 0 HP? | Yes: Cleave says 'reducing a target to 0 HP', not 'damaging'. The engine does so after a Dodge and after a Total Miss, in one place, and no weapon has a rule of its own for it any more. One attack brings one offer, however many targets it fells, and each further attack, of the same Action or of the Cleave itself, brings its own (3583). |
| D-341 | 3583, 3588, 3405 | Does Cleave follow when the Graze of a Total Miss reduces the target to 0 HP? | Yes, for a paid attack and for a free attack that Cleave itself made, one offer each. Any other free attack brings no Cleave (3405). |
| D-342 | 3590 | May two Light weapons attack together in different ways, such as a thrown knife with a Hand Crossbow? | No. One declaration has one way of attacking: both in melee, both thrown, or both shot. |
| D-343 | 3590, 1709, 2624, 2765 | When a rule other than Reflex Attack grants "one melee weapon attack" (Counter Attack, No Escape, and similar), may two Light weapons make it together as one attack? | Yes would be consistent: 3590 says it is one attack for Reaction limits and Multiple Attacks. The engine allows it for Reflex Attack only, and offers single weapons for the others until this is decided. |
| D-344 | 3590, 2624, 2765 |  | Two Light weapons may make a granted "one melee weapon attack" together, as one attack. Both must meet what the granting rule asks of the weapon. |
| D-345 | 3592, 3688-3691 | May Throwing Knives, Javelin, Net, and Lasso make melee attacks? They are in the ranged table but lack Ranged. | Yes, as the engine does: only the Ranged trait forbids melee. |
| D-346 | 3595 (R-16) |  | In a shared roll, a modifier with a condition about the target applies only when every target meets it. If its amount differs between targets, the one nearest to zero counts. |
| D-347 | 3609 | When the held one of several Handaxes carried as one entry is lost, is the next one in hand? | No. The Hero has to equip it. It has not been thrown yet, so it may be thrown in the same activation. |
| D-348 | 3733 |  | Full Plate: of several exploding dice, the highest one is discarded. |
| D-349 | 3733, 3734 with 3974, 3979, 3980, 4107, 4108, 4115, 4116, 4118, 4119, 4120 |  | Oddity, kept as printed: ten enhanced rows do not match the armour table. Every other row follows one price pattern from its base cost. The Full Plate rows fit a base of 56c, and 7.10 prints 52c. The Steel Lamellar rows fit 60c, and 7.10 prints 64c. |
| D-350 | 3742 |  | An item with a second, granted quality that has no listed value keeps its value before the last quality: a Masterwork Longsword that is also Silvered stays at 18c. |
| D-351 | 3769 | No printed shield has a flat AV and no AD die. What does the flat-AV clause cover? | Implemented for any such shield, and tested by altering a Round Shield profile in the test. |
| D-352 | 3770, 3771, 4711, 4718, 4808, 4822-4824, 4927 | Does the attacker still suffer the retaliation when the attack Knocked the holder Out or killed them? | No. The rule belongs to the one who wears the item, and a combatant at 0 HP uses no equipment rules. This is also what `collect` does. |
| D-353 | 3770-3771 | Does a wearer dropped to 0 HP but put back up by the Injuries Roll before the attack ends still retaliate? | Yes, because they are not Knocked Out when the attack resolves. One who stays down does not (R-115). |
| D-354 | 3773 | Does Sacred +2 to AD apply to a flat +X AV Chest item, or to Powers that are not attacks? | No to both: it adds only to a rolled AD die, against attacks. |
| D-355 | 3780 | When is Adamantine's Critical Hit protection active? | Chest: any attack with blunt, piercing, or slashing damage. Shield: any attack that the wearer Blocks. |
| D-356 | 3791 and 3878, 3937 and 3948, 3936 and 3949 |  | Oddity, kept as printed: Enchanted +1 costs less than Masterwork for the Battleaxe (26c, 27c), Greataxe (44c, 54c), and Greatbow (34c, 39c). For the Brigandine both cost 21c (3961, 3971). |
| D-357 | 4164 | Is a thrown weapon attack a ranged weapon attack for the Kite Shield? | Yes (16746: Thrown makes a ranged attack). |
| D-358 | 4176, 4200, 4224, 4239, 4256, 4293, 4299; 4262, 4281, 4292, 4305; 17333 | Whom may a healing potion be used on, when the entry names no target? | No target named: the user only. "The target" (4262, 4281, 4292, 4305): the user or one adjacent ally. Basic Mode (17333) lets any of them be given to an adjacent ally, so the owner may want that in both modes. |
| D-359 | 4177 |  | "The same type of bonus" is read by damage type for damage bonuses, with no printed type meaning the primary type of the attack. A limited potion that is not the highest is used up beside the highest. |
| D-360 | 4180, 4318 | Several coatings on one weapon? | The newest replaces the old one, as the engine does now. |
| D-361 | 4189 | What lights when Alchemist's Tinder ignites a terrain feature? | The whole flammable piece, with Aura 4" around every square of it, or a flammable object. |
| D-362 | 4190 |  | All poison effects include Poisoned and conditions that a poison gave, not the poison on one's own weapon. |
| D-363 | 4194, 4246, 4252, 4266, 4276, 4545 | Does becoming Immune to Frightened end a Frightened condition that is already there? | No. It only prevents new ones (4576 ends it in separate words, and 18127 says only "ignores"). |
| D-364 | 4196 | Where is the Oil of Light's light if the item changes hands? | It goes with the Hero who oiled it. |
| D-365 | 4197 |  | An attack that is lost before its dice are rolled does not use up one of the 3 attacks of the oil. |
| D-366 | 4197 | Does an attack that misses use up one of the "next 3 attacks"? | Yes. Every attack made with it counts, whether or not it deals damage. |
| D-367 | 4200 | Who may a healing potion be used on? | The user only (R-88). |
| D-368 | 4213 | Are the book stacks of Ashlands 4 mundane wood that Gunpowder destroys? | No. 12691 allows "book stacks, shelves, or collapsed stone archives", so the material is not certain, and they stand. Carts, tables, and stakes are destroyed. |
| D-369 | 4215 | Where is the area, and what of adjacent combatants? | No range is printed, so it is centred on the user's own space (4179). No LOS at all, even between adjacent combatants, so nothing that needs LOS works in, into, out of, or through it. |
| D-370 | 4219 | Is its DEX Check in addition to the ordinary Check of Slippery Terrain? | No. It replaces the ordinary Check for that entry. |
| D-371 | 4221 | Does "involving environmental heat, cold, gas, or smoke" also limit weather? | No: all weather, plus hazards of those four kinds. Damage and conditions only, not HP loss. This follows the engine authors' model and is not the narrowest reading. |
| D-372 | 4226 and the other Strength potions (4249, 4267, 4297, 4298) | "+N STR for attacks and Checks": does anything else change? | A plain ability bonus to STR for damage and Checks. No carried weight, HP, or requirement changes. |
| D-373 | 4228 | Is Rampage's bonus attack a free attack for 3405? | Yes. |
| D-374 | 4230 | Is a coating part of the "next source of damage"? | Yes. The whole Source is halved, coating and riders included. |
| D-375 | 4238 | What may the Dragon Egg marker be placed on? | Any adjacent square that is not Impassable or Blocking, occupied or not. The explosion reaches everyone in the Aura, including the user, and counts as an Explosion. |
| D-376 | 4242, 4264, 4287 | Which armour does "Armour gains +X AV" mean? | The Chest armour that the user wears. Without any there is no effect, and the oil cannot be used. |
| D-377 | 4250 | Does Gaseous Form also bar scrolls, Reaction Powers, and Reflex Attacks? | Reaction Powers and Reflex Attacks, yes. Scrolls, no: 4250 does not name them (R-101 as amended). |
| D-378 | 4254 | Where must Cover Terrain be, and is LOS to the destination needed? | Both the user and the destination are in or adjacent to Cover Terrain. No exception from LOS is printed, so LOS is needed. |
| D-379 | 4255 | May the user stand on a ceiling? | No. They climb any surface without a Check, but end on a surface that holds them. |
| D-380 | 4264, 4287, 4300 | What is 'Critical Hit bonus damage'? | The exploding dice. No Critical Hit dice, riders, or effects apply, as for Adamantine. |
| D-381 | 4273 |  | Potion of Polymorph: the printed damage of the chosen melee attack comes with it, but Venom and other Special Abilities do not. Movement traits are Amphibious, Brachiation, Burrow, Climb, Earth Glide, Fly, Ice Glide, Standing Leap, Swim, and Wallcrawler. Forms without room for their Size are not offered (633). |
| D-382 | 4274 | Do "harmful ranged Powers" include areas? | No. Only Powers with a range that target the combatant individually. |
| D-383 | 4277, 4303 | Which targets give Advantage? | Hidden or Invisible ones (4277: within 18"). Under Truesight this includes those who were Hidden when it was drunk, although ignoring their Cover ends Hidden. Cover or Darkness alone gives no Advantage. |
| D-384 | 4288 | Does 'each ally within 6"' include the drinker? | No (17977: you are not your own ally). |
| D-385 | 4289 | Does 'ignore all terrain' let Levitation pass through walls, or allies? | No. It ignores terrain costs, Checks, and hazards, and passes through enemy spaces only. |
| D-386 | 4291 | What do 'LOS and within 12"' measure, and does the granted Power cost AP? | They measure to the ally, and any empty square adjacent to that ally will do. The [1 AP] Power costs no AP, but its NRG is paid. |
| D-387 | 4291, 4551 |  | The Power cast this way costs no AP, its NRG is paid as printed, and it cannot be a Reaction Power. |
| D-388 | 4294 | Does attacking also end the +3 AV? | No. Only the targeting ward ends; the AV lasts until the round ends. |
| D-389 | 4302 | What does "Detect all movement" give? | The position of every combatant within the distance: Hidden and Invisible give no benefit against the user. It does not give LOS through walls. |
| D-390 | 4303 |  | "Attack damage rolls against affected targets gain Advantage" is content: a `dmgAdv` with an `if`, and no new word. |
| D-391 | 4318, 4766 |  | One coating on a weapon at a time: a new one replaces the old one. Each weapon of a pair has its own. |
| D-392 | 4342 | Ashmoth Dust: 'cannot benefit from Hidden or Invisible' | Both conditions end and cannot be regained until the round ends. |
| D-393 | 4361 | What does 'be moved by allied effects' cover? | Allies' forced movement, granted movement, and teleportation. |
| D-394 | 4367, 4385, 4424, 4439, 4579, 4552 | Does "cannot cast Powers" stop scrolls, and does "Special Abilities" cover passive ones? | Scrolls are not stopped (4552 names both). Only activated abilities and AI Steps are stopped, not passive ones. |
| D-395 | 4372 | Does 'cannot contest objectives' stop carrying them? | Yes, as the engine's noContest does. |
| D-396 | 4373 | Which are the target's Power and Special Ability Checks? | Its Casting Checks, and Checks that its own Power or ability asks of it, not Checks forced by others. |
| D-397 | 4381 | What is "removed from play"? | As defeated: it counts as a defeat for objectives and rewards, and leaves no body. |
| D-398 | 4385 | Which Special Abilities are stopped? | Activated ones, AI Steps, and ability Reactions and triggers with a cost (R-101). Passive and item abilities go on. |
| D-399 | 4387 | Dragonbile: who chooses the item, and what counts? | The poisoner chooses. Special and enchanted items are not mundane. A stowed weapon or armour counts as carried. |
| D-400 | 4393, 4421 |  | A rule grants a bonus when a modifier helps, or when it has an act, a Reaction, or a trigger that no enemy made. Oils on a weapon in hand count, conditions do not. |
| D-401 | 4394 | What does "drop from climbing surfaces" do? | Nothing in play, because nobody ends movement on a climb. The rest of the entry applies. |
| D-402 | 4395, 4443, 4541, 4577, 1371 | "up to" for forced movement, and Slide "to a legal space": free path and free distance? | One straight run (R-03). The one who moves them may stop earlier, although 4.4.6 (1371) otherwise moves as far as possible. |
| D-403 | 4397 | Hollowheart Oil against a Boss | The engine's general rule applies: the Boss ignores the bar on granted walking movement and takes the 10165 penalty instead. |
| D-404 | 4399 | Does "no remaining NRG" include those who have no NRG pool? | Yes. |
| D-405 | 4409 | Do 'bonuses granted by allied abilities' include healing or ending a condition? | No. Temporary HP, AP, NRG, Luck, and other bonuses are refused. Allied items count too. |
| D-406 | 4414, 4418 | Does a Wound given by this attack count as 'already Wounded' or 'at least 1 Wound'? | No. |
| D-407 | 4415 | "cannot cast or be the target of beneficial Powers": are harmful Powers forbidden too? | No. The target cannot cast beneficial Powers, and cannot be the target of them. Harmful Powers are not affected. |
| D-408 | 4417 | Is 'the same amount' the die or what the target lost? | What the target really lost. |
| D-409 | 4419, 4438 | Whose enemies are "enemies within X\" of the target"? | Enemies of the attacker, without the target. |
| D-410 | 4432, 4443 | Does 'cannot move' or 'cannot willingly move' stop teleportation? | No. It stops movement and Shifts, not forced movement or teleportation. |
| D-411 | 4434 | What if the Injuries Roll itself gives HP back? | The Injuries Roll resolves first, and a result that restores HP does not do so in that round. |
| D-412 | 4435 | What are 'allied abilities' for targeting? | Allies' Powers and Special Abilities, not items. |
| D-413 | 4436 |  | "Power-based protection" is AV, AD, reductions, Resistance, Immunity to damage, and Disadvantage or penalties on attacks against the holder, when a Power or scroll gives them, Reaction Powers included. Temporary HP, immunity to conditions, and a Power that cancels an attack stay. |
| D-414 | 4436 | Does a Monster's printed AV count as armour? | No, it stays. |
| D-415 | 4447 |  | "One form change or transformation effect" is the form that they have taken, or else one timed effect that changes their Size. |
| D-416 | 4481 with 3.2 |  | A Hero who returns in a later round than the one of their death has no AP until the next round starts. One who returns in the same round keeps the AP they had. |
| D-417 | 4481, 1817 |  | A returned Hero has no condition but Prone. Lingering injuries stay, effects that are not yet over go on, and a tie for the space is rolled. |
| D-418 | 4487, 5517, 1439 (RC531 1491) |  | Dodge and Parry answer one damage instance. Block, like any other Reaction, may answer the whole use, once and from one pool, or one roll. A Reaction to the whole use counts against the limit for every roll of it. **RC532: one Dodge or Parry answers the whole use (1489, 1720), except where an entry makes each instance a separate effect, as Arcane Salvo does (5592).** |
| D-419 | 8.2, 4487 |  | The extra die of a Critical Cast belongs to the first of the separate rolls that is made. |
| D-420 | 4488, 4494, 4523, 4564, 4593, 4599, 4615, 4619, 4624, 4627; 3421 to 3424 | Is AV from a scroll an item bonus or a Power bonus? | An item bonus, as the engine has it (R-17). It therefore does not add to another item bonus of the same kind. |
| D-421 | 4489 | What is an eligible target for the Scroll of Mage Hand? | What the Mage Hand Power may touch: nothing locked, and no objective is completed. |
| D-422 | 4491 | Whom does "all targets" in Burning Hands include? | Everybody in the cone, allies too. |
| D-423 | 4497 | Does Grease's Slide replace the ordinary Slippery Terrain Check? | No. A voluntary entry is Slid and still checks; a forced entry is only Slid. |
| D-424 | 4501 | What is movement "toward enemies"? | No step may end closer to any enemy on the battlefield than the step began. |
| D-425 | 4505 | What is an unattended item? | A loose object that may be carried, or one that was dropped, that nobody holds and that is no objective. |
| D-426 | 4516, 4524 | What do Spellbreak and Dispel Magic reach? | 4516 cancels Powers only, not scrolls. 4524 ends one rule, zone, or Summon made by a Power or a special item, not a condition, a potion, or a scroll. |
| D-427 | 4524 | Does Dispel Magic need LOS? | Yes: within 12 inches and in LOS. It ends a rule, zone, or Summon of a Power or special item (R-110). |
| D-428 | 4527 | When is the reader 'chosen as the target' for Misty Step? | When they are among the chosen targets of an attack or harmful effect (atk.tg). |
| D-429 | 4530 | Does an adjacent attack use up Spectral Hand? | Yes: the next melee weapon attack uses it, whomever it is made against. |
| D-430 | 4531 | Does a flying combatant set off the Glyph on a surface? | No. |
| D-431 | 4539 |  | The 2 AP pay for no Reaction, Wait, Power, item, or scroll. Other AP stay free for those. |
| D-432 | 4540 | Is a Knocked Out ally 'willing' to be teleported? | No. |
| D-433 | 4545 | Does 'damage from Powers' include damage from a scroll? | Yes. 'Attacks made by special items' are attacks with a special item weapon. |
| D-434 | 4547 | Does Temporary HP protect against Power Word Kill? | No: the 10 HP test reads HP alone, and Temporary HP is taken with it. |
| D-435 | 4556 | One 3d6 roll for each Hero, or one for all? | One roll for all, as the engine already rolls for a scroll with several targets. |
| D-436 | 4567 | Create Water: which things are a fire or a vessel? None are printed. | Only an object marked as fire or vessel. An object within 6" counts as touched by the line. |
| D-437 | 4569, 4593 | Does '1 Hero' or '1 adjacent Hero' include an enemy Hero? | The user or an ally only, since it is a protective Reaction. |
| D-438 | 4576, 4601, 4616 | Does 'all Heroes' include another party's Heroes, and is LOS needed? | Every Hero within the distance, as printed. No LOS. |
| D-439 | 4578, 4474 | Does the light stay in place or move? | It moves with the user, because an Aura without a printed centre is centred on the user (4474). |
| D-440 | 4587, 4614, 4621, 4629, 4481 | What is the range of the resurrection scrolls? | None is printed, so anywhere on the battlefield, without LOS. |
| D-441 | 4595 | Frightened 'within range': whose range, and how many? | One combatant within 10", frightened by an Undead, Fiend, or Cursed enemy who is also within 10". |
| D-442 | 4596 | May the Hero who regains HP be the user? | Yes, 'One Hero'. HP lost is capped at current HP. |
| D-443 | 4599, 4615 | Farther than 4" or 6" from whom, and does reading a scroll end the ward? | From the protected ally. A scroll casts no Power (R-101, R-110), so the ward stays. Same for 4566. |
| D-444 | 4599, 4615 | Who is protected, if allies enter or leave later? | The allies who are within the distance when the scroll is read, wherever they go afterwards. |
| D-445 | 4603 | Is the Slide out of Magic Circle forced movement? | A placement in the nearest legal space outside. |
| D-446 | 4617 |  | Damage that AV or Immune stops completely was not about to be suffered, and does not use the scroll. |
| D-447 | 4626 | Who are the 'other' combatants of Divine Word? | All but the reader and those reduced to 0 HP, allies included. |
| D-448 | 4630 | Does 'until the end of the round' cover Blinded too? | Yes, for both Blinded and LOS 2". |
| D-449 | 4640 | Caltrops: does the marker act on later enemies too? | No. Only the first enemy that enters or is moved within 2" is stopped, but the marker stays until the end of the round without further effect. |
| D-450 | 4641 | What does removing or putting out a candle cost? | Interact [1 AP]. |
| D-451 | 4642 | Which Checks locate the chalked spot? | Interact Checks about search on the object in the marked square. |
| D-452 | 4644 | Which Checks does the Crowbar help? | STR Checks about force on a door, chest, or lock. |
| D-453 | 4646 | What may the Hammer break, and against what number? | Breakable terrain, with a STR Check against 12. Scenario objects keep their own procedures. |
| D-454 | 4652, 4653 | Is a Torch or Lantern taken in hand lit? What does setting a Lantern down cost? | It is lit and unhooded. Setting it down is Interact [1 AP]. |
| D-455 | 4654 | What counts as locked? | An object marked locked, and any closed door of the map. |
| D-456 | 4657 | Does a light bearer already standing in the oil ignite it by moving inside? | No (R-119). |
| D-457 | 4657 | What ignites the oil? | Fire damage dealt in the area, or a Burning combatant or a carried Light Source with a flame (Torch, Lantern, Candle) that enters it, before the end of the round. A Light Source that was already there does not count. |
| D-458 | 4658 | How far does the pole reach from the user? | Its end is placed on an adjacent square. |
| D-459 | 4660 | How is scenario-locked terrain recognised? | It has no mark. Hazardous terrain and terrain kept by an effect stay. |
| D-460 | 4664 |  | A Waterskin negates only rules tagged 'thirst', which are those whose entry names it. |
| D-461 | 4665 |  | "1 ice damage or less" is read for each time the climate deals damage; more than 1 is not reduced. |
| D-462 | 4685, 3733, 4717, 4807-4809, 4813 | Do named plate armours (Stormwrack, Sunforged, Frostheart, Thunderlord, Adamant Sentinel) also have Full Plate's rule of discarding one exploding die? | No. 4685 gives the mundane rules only to named Special Shields, and the data has no base for these armours. |
| D-463 | 4703, 4165, 4726 | Are a Monster's natural attacks weapon attacks for items that speak of ranged or melee weapon attacks, and are they magical? | They are weapon attacks (every attack that is not a Power or Special Ability), and they are not magical unless the profile says so. |
| D-464 | 4703, 4719 | Does a holder at 0 HP still protect allies? | No (R-115: at 0 HP a combatant uses no equipment rules). The aura needs own.hp > 0. |
| D-465 | 4710 | Which things are magic items? | Special items, scrolls, and potions, when used by an enemy. Enemy Powers count too. |
| D-466 | 4710, 4812, 4820, 4857 | Is a Dodge a "Check made to resist" an enemy Power? | No. A Dodge avoids the whole source. A Check to resist is one that the Power, item, or condition itself asks for. So the Spell-Guard Heater Shield, which names SPI and INT Checks, never helps a Dodge. |
| D-467 | 4719 |  | Bulwark of the Ancients: Cleave cannot choose a protected combatant, and an attack on a protected one gives no Cleave. |
| D-468 | 4719 | May the free attack of Cleave target an ally protected by Bulwark of the Ancients? | No. The free attack is part of Cleave. |
| D-469 | 4725 |  | The Aegis in a shared roll with Fatal: for the protected target alone, each die counts at most the size of the base die, and the other targets keep the full roll. |
| D-470 | 4726 | Does "made with non-magical weapons" also limit "weapon traits"? | No. It limits weapon attacks only, so Heavy and Trip never knock the holder Prone. |
| D-471 | 4736 |  | Trickster's Rapier: Parry against ranged attacks is for this weapon alone, not for another weapon in hand. |
| D-472 | 4737 | What is a target "2 inches away" on the grid? | One in the second band of Reach, meaning not adjacent (1479). |
| D-473 | 4753, 3626 | Does the Silvered Sabre have the Silvered trait as well as its printed bonus? | Only its printed bonus. The name alone gives no trait when the Traits column does not list it. |
| D-474 | 4764 | Assassin's Hand Crossbow treats a die as its maximum: is that a Critical Hit, and how many dice? | One retained base damage die counts as its maximum value for the total only. It does not score a Critical Hit and does not explode unless the die really shows its maximum. |
| D-475 | 4764 | Hidden, and every die shows 1? | Still a Total Miss. Otherwise the retained die's shortfall is added to the total, with no Critical Hit or explosion (R-117). |
| D-476 | 4769 | Does 'all enemies within 1 inch of the target' include the target? | No. Line 4765 says 'including you' when it means the anchor. |
| D-477 | 4781 | Do several Critical Hits of the Volcanic Greathammer reduce the same target's AV again and again? | No. Effects with the same name do not stack (500), so the reduction stays 1. |
| D-478 | 4783, 4768 | Do kills by other means count for the Baselard and the Scythe? | Only kills with that weapon. |
| D-479 | 4786, 4754 | What does 'a combatant that has NRG' mean? | Current NRG above 0, so the Scourge regains nothing from an empty target. |
| D-480 | 4792 | Is a target that Dodged barred from gaining HP? | No. A successful Dodge leaves the source no effect (16356). |
| D-481 | 4797 |  | The Returning Spear of Salttide is thrown and returns once in each activation, counted for each activation and not for each round. |
| D-482 | 4797 | Does 'ignore Cover' for thrown attacks also remove Darkness Cover, or let sight pass through Cover Terrain? | Neither. R-219 keeps Darkness, and 'still require LOS' keeps the Line of Sight rule for Cover Terrain. |
| D-483 | 4798 | How long do the 2d6 fire damage and the ban on Hidden and Invisible last? | The fire comes once, at the end of the round in which the chain Immobilized the target. The ban lasts while that Immobilized lasts, until the start of the holder's next activation. |
| D-484 | 4800 | "Reroll one natural 1" of Void-Weaver: how often? | One natural 1 for each Casting Check or damage roll that the sentence names, and the reroll must be kept. |
| D-485 | 4800 | What are 'Arcane Spells'? | Arcane Powers and Arcane scrolls. **Replaced by R-343: Powers only.** |
| D-486 | 4809, 4812 | Do 'Powers' include Powers cast from scrolls? | Yes. |
| D-487 | 4813, 4819 | Does 'cannot deal Critical Hit bonus damage' also stop exploding dice? | Yes, the same as the Adamantine material is read. |
| D-488 | 4815-4817, 4820, 1592-1660 | When Block is used against fire, holy, or other non-physical damage, does the shield's AV reduce that damage? | No. 5.4.3 says AV reduces only blunt, piercing, and slashing damage. The Block then gives only the printed Resistance. For Sacred Bulwark, physical damage from Undead, Fiends, and Cursed combatants is reduced by AV first and then halved. |
| D-489 | 4834 | Does the Gravebell Gorget act on a Critical Hit that is not from an attack? | No. It says 'that attack', so only attack Critical Hits. |
| D-490 | 4853 | How are 'illusions and disguise effects' handled? | No loaded effect of that kind blocks targeting, so nothing is written for them. Hidden and Invisible are handled within 36". |
| D-491 | 4856 |  | Only the condition that was lost cannot be regained. |
| D-492 | 4856 | May the lantern be used only to strip Hidden and Invisible, with no ongoing effect to end? And who cannot regain the condition? | It needs an effect within 18" to end, since the reveal comes after resolving it. Only those who lose a condition are barred from regaining that one. |
| D-493 | 4857 | Does 'each ally' include the holder? | No (line 461). |
| D-494 | 4859 |  | Forced movement causes Prone or Immobilized when the same Source moved the combatant, or when it comes through a fall. Conditions from another Source are not barred. |
| D-495 | 4859 | Does the Anklet of True Freedom stop Immobilized caused by a weapon or Power? | No. Only terrain, weather, and forced movement are named. |
| D-496 | 4859 | What counts as terrain, weather, or forced movement causing Prone or Immobilized, and as reducing Speed? | A fall, and any condition from a Source that moved the wearer first, count. Speed is protected against extra terrain cost and weather modifiers. |
| D-497 | 4860 |  | Of the weather, only its Disadvantage on damage rolls and its limits on LOS are visual. Cover and Speed still apply (follows R-122). |
| D-498 | 4860 | What are the "visual penalties" that the Lenses of Apex Mastery ignore? | Disadvantage, penalties, and shorter LOS caused by Darkness, fog, smoke, or weather. The Blinded condition, Hidden, Invisible, and Cover still apply. |
| D-499 | 4861 |  | A Luck reroll with the Charm has Advantage and drops every Disadvantage of the first roll. |
| D-500 | 4864, 13526 |  | Scenario rules that the author tags 'climate' (Intense Cold, fatigue) count as ambient weather. |
| D-501 | 4865 | Does a Jump of up to 10" with the Boots cost movement? | Yes, normal movement cost, and the total stays within Speed. Only the DEX Check and the usual limit of the distance are waived. |
| D-502 | 4890 | Does the Sigil's no-targeting sentence cover a Boss? | Yes. |
| D-503 | 4909 | Who does Imperial Command affect, and how far do they move? | Every Undead and Construct in 8", allies included, as far as they can in a straight line. |
| D-504 | 4913, 5014, 3386 | Does an item's own Carrying Cost (-1 or -2 SPI) count against its own requirement? | No. It does count against the requirements of other items, and automatic dressing never puts on an item that would make another equipped one illegal. |
| D-505 | 4931 | What are opposing pieces of terrain? | North and south, or east and west. |
| D-506 | 4937 | Cael's Vigil Blade compares with an earlier activation or round: what applies in the first one? | No bonus in the first activation, because there is nothing to compare with. |
| D-507 | 4943 | Is the Vigil Blade's first attack the first with any weapon? | Yes, and the bonus applies only if the blade makes it. |
| D-508 | 4953 |  | Saint Cael's Burning Seal: AD and Parry dice count as their maximum result. It is no cap on the size of a die. |
| D-509 | 4965 | May The Burning Bridge be invoked at a threshold in which somebody stands, or at a closed gate? | Yes: "any threshold, bridge, ford, gate, or archway". It is one use an adventure, whichever button is pressed. |
| D-510 | 4965 | What happens to an Undead or Fiend Monster whose path does not have to cross the threshold of The Burning Bridge? | Nothing. The AI treats the threshold as closed when it looks for a path. Only when the shortest legal path would cross it does the movement stop there and, for a non-Boss, the activation end. |
| D-511 | 4977 | How are Vane's Marginal Notes applied before the adventure? | A free action from the bag in round 1. |
| D-512 | 4987 |  | The Grimoire's 1d4 HP is lost at castDone or castFailed, and on a failure just before the Mishap. |
| D-513 | 4999 | When would 2d4 HP reduce you to 0? | The Tome is offered only above 8 HP. |
| D-514 | 4999, 5442 |  | An automatic Critical Cast is not undone by Chaotic Echo. |
| D-515 | 5012 | May Vane's Formula spend the last HP, and what counts as a spell effect? | Never the last HP. Effects and conditions ending at a counted moment count. |
| D-516 | 5018 |  | A Monster that is worth no Coin Value stays so. |
| D-517 | 5056 | How is a 50% Coin Value increase rounded? | Down. |
| D-518 | 5062 | Tithe-Bundle: does the effect end for everybody, and does a Reflex Attack or a damaging Power count as attacking? | It ends for the user as soon as they make any attack against a Monster, a Reflex Attack included. A damaging Power is not an attack (R-04), but it lets that one Monster target them again. |
| D-519 | 5068, 890 | Which terrain features are "a tree, stone, or natural landmark" for the Tithe-Bundle? | Any terrain piece, except one that the map labels as part of a building, a barrier, or furniture (door, wall, gate, bridge, stair, wagon, barricade, rubble, and the like), unless it is tagged Natural. The list of labels is mine. Recorded in the status row, not in docs/RULINGS.md. |
| D-520 | 5104 | "The staff grows cold until the end of the adventure": does the weapon lose its other rules? | No. Only Strike the Ground is spent, which the once-per-adventure limit already does. |
| D-521 | 5108 | What is attacking or targeting "through or past" the sealed place? | The line that is used for LOS crosses the sealed door or opening. |
| D-522 | 5281, 5586, 5733, 5740, 5790 | Must the additional targets of Lull, Sleep, Chain Spark, and Chain Lightning also be within the Power's Range and in the caster's LOS? | Yes. 5281 speaks of each target chosen for the Power. The distance to the previous target is an extra condition. |
| D-523 | 5288 |  | Only a Check that a target would roll to resist counts. The caster's own Checks and Terrain Checks give no Disadvantage. |
| D-524 | 5309 |  | Increases of a cost apply first. Then reductions apply one after another, the one with the highest minimum first, each no lower than its own minimum. A reduction never raises a cost that is lower already. |
| D-525 | 5315, 6826 |  | An area that the Weather or Cavern Condition itself has laid is part of the Weather. During a Weather Shift its Cover, limit of LOS, and rule rest and then resume, while terrain and Darkness that it made stay. An area with another maker is not affected. |
| D-526 | 5324 | Critical Cast +1 on a buff with several recipients: does the raised bonus reach all of them? | Only one of them (the smaller reading). The engine picks the first target without asking, and the test pins this. |
| D-527 | 5326 to 5328 | Critical Cast: "increase the Power's Range by 2"" after the targets have been declared. | It changes nothing any more, so it is not offered. One additional target must be legal within the printed Range. |
| D-528 | 5327, 1588 | Can a Critical Cast extend Temporary HP to the end of the following round (Mana Shield 5747, Beacon of Resolve 6102)? | No. 1588 says that Temporary HP always expires in step 2 of the End of Round. Such a Power gets no bonus unless it has another effect that lasts until the end of the round. |
| D-529 | 5338 |  | The Bonus AP Effect Limit covers effects printed on a Power or scroll, both AP gained and AP saved. Class abilities, items, and potions do not count for it. One effect that both saves and grants AP (6666) may do both. A part that the limit ignores is still used up. |
| D-530 | 5402 to 5445 |  | A natural 1 on a Casting Check is logged with the printed table name and the printed result for the tradition. |
| D-531 | 5411 | Arcane Rebound: which effects "could legally target the caster"? | By the letter, every Power whose Target line admits the caster: "1 combatant", "1 ally (or self)", and also "Target: Self" (Spark Ward, 5483). Area Powers and Powers with no Target line choose no combatant, so they fail with no further effect. The engine (cast.ts, 'arcane6') accepts only `t: 'unit'` specs, so it needs `t: 'self'` added if this reading stands. |
| D-532 | 5411, 5516 | How does a Power with several target choices rebound? | Every choice that may legally be the caster again is the caster, so Arcane Salvo deals all three instances. A choice that must be somebody else stays empty. |
| D-533 | 5417 | Silence of Faith: may the caster still read a Divine scroll that round? | No. Reading it casts a Divine Prayer. |
| D-534 | 5422 | Harsh Omen: may a Knocked Out ally be chosen? | The engine does not offer them. They make no Check, so choosing one would only waste the penalty. |
| D-535 | 5439 |  | The Physical Toll is part of the same Blood Price (5437 to 5440), so a reduction of the Blood Price covers it too. |
| D-536 | 5442 | Chaotic Echo: within 10" of what? | Of the square where the Sorcerer cast the echoing Sorcery. |
| D-537 | 5442 | Does the echo hold for rerolls of the same Casting Check? | Yes. It covers the whole Check, so a 2 rolled again with Luck fails too. The echo is used up when the Check is made. |
| D-538 | 5477 | What does Mage Hand 'lift or place' cover? | A carriable loot object that is no objective may be moved up to 8 inches along a legal path. Anything else is an Interact. |
| D-539 | 5517 |  | The INT points are shared out when the Power takes effect, before any Reaction is declared, not at the declaration before the Casting Check. A player without a human choice gets the most even split. |
| D-540 | 5541 | Force Push Critical Cast without a Collision? | It is a damaging Power: the extra die joins the Collision damage, and is lost without a Collision. |
| D-541 | 5557, 6139 | Is a combatant who is merely inside an area "targeted by a Power" or "chosen as the target"? | No. Only chosen targets count. Spell Shield and Aegis Intercession are offered before the damage dice (window `resolve` for Powers, `declare` for attacks), as other Reactions to damage are. |
| D-542 | 5593 | Does Shield Pulse's +1 AV count against the triggering source? | No. 'Then' starts it after that source has been reduced. |
| D-543 | 5673, 5299 | Does a Check that a zone will ask for later (Web Field) give Disadvantage on the Casting Check against a higher-Level Monster? | No. Only a Check that the Power demands when it resolves counts. |
| D-544 | 5675 |  | The effect to dispel is chosen when the Power resolves. Walls and zones count within range and LOS. |
| D-545 | 5675, 5809, 5898 | What is an "ongoing Power effect"? | A modifier, zone, or wall that a Power or a scroll of a Power created and that still lasts. Core conditions, Summons, Temporary HP, and finished changes of position or HP are not. A condition to which the Power itself gives a duration (for example Immobilized until the end of the round) is a doubtful case: leave it out. |
| D-546 | 5698 to 5701, 5817 to 5820 | Where is "the centre" of a 4"×4" area on the grid? | The chosen origin square, one of the four central squares (2.7.3). This is what `from: 'point'` does. A combatant on that square may be Pushed in any direction that leads away, and is not Pulled. |
| D-547 | 5700 | Shatter deals 3d8 + INT to unattended objects, but the book gives ordinary objects no HP. | It matters only for scenario objects with HP, or with a rule for damage. Doors, chests, and other objects without HP are not affected. |
| D-548 | 5725 | Does Aegis's +1 AV count against the triggering source? | No, only afterwards. |
| D-549 | 5733, 5282 | Does each secondary target of a chain have its own damage roll? | No. One roll for the first target, and one shared roll for all secondary targets, because their damage is a single expression. |
| D-550 | 5751, 1588 | Does a Critical Cast improve or extend Mana Shield? | No; Temporary HP always expires at round end. |
| D-551 | 5763 | Does Elemental Conversion reach scrolls and self-damage? | Yes, all your Arcane Spell damage. |
| D-552 | 5801 |  | While nothing may bring a Hero above 0 HP, the Injuries Roll is still made, but its result leaves them at 0 HP and Knocked Out. |
| D-553 | 5806 to 5807 | Time Break: which AP are "these AP"? | The gained AP count as spent first. At the end of the current activation, whatever remains of the 2 AP is lost. |
| D-554 | 5813, 6302 | Does reading a scroll of a Power count as casting that Power (Antimagic Zone, Edict of Silence)? | Yes. 5276 calls scroll use a method of casting. The Tier is that of the scroll's Power. |
| D-555 | 5832, 7129 |  | The user's choices replace the Monster's whole script: one movement, then one attack step (Multi-Attack, one listed attack, or an ability used in place of the attack), and no AI Steps. The user may leave out either. |
| D-556 | 5843 | How does Foresight meet 1433 for a Check after damage dice? | Declared before the dice, paid only if triggered; offered against damaging non-attacks that affect you, and attacks that cause conditions. |
| D-557 | 5851 | "Directly away from the line's centreline" for an enemy on the centreline of a 1" line. | At right angles to the centreline. If the enemy's square is centred on it, the caster chooses the side. |
| D-558 | 5888 | Does Dominion's 1d6 reach self-damage or scrolls? | Neither. |
| D-559 | 5898, 7525 |  | "On the target" means rules on it, not zones. "Affecting the target" includes zones that it stands in. |
| D-560 | 5908, 6147 | "A legal unoccupied space in LOS" for the teleport of someone else (Chrono Reversal, Holy Stride): whose LOS? | The caster's, because 5281 asks it for every point chosen for the Power. The distance is measured from the combatant who teleports. |
| D-561 | 5945 | Who decides Steadfast Word's Stand, and is it a Stand action? | The target's controller may Stand. Rules that bar Stand apply. It fires no Stand action triggers. |
| D-562 | 5979 | Do 'allies' include the caster (Blessing, Hymn of Courage, Consecrated Ground)? | No (461). |
| D-563 | 6000 | Sanctuary against a Sweep that also hits others. | One Check for the whole attack. On a failure only the warded ally is removed as a target. The other targets stay, and the attack is lost only if no target is left or can be chosen. |
| D-564 | 6002 | How are 'All Undead and Fiend combatants in range' chosen? | All those the caster can see within 6 inches are targets, allies included, but not the caster. |
| D-565 | 6008 | Does Censure answer a scroll, and can a Critical Cast improve -3? | Powers only, and a Critical Cast adds nothing. |
| D-566 | 6073 | Does Vow of Focus apply to a scroll of a Prayer? | No, only to a Prayer that is cast as a Power. |
| D-567 | 6115 to 6117, 5994, 6201 | Is "your next melee damage instance" or "next damage roll" used up by a Total Miss? | Yes. The roll was made, and it deals nothing. |
| D-568 | 6159, 5332 | Is Oath of Vengeance's added damage the Power's own damage roll? | Yes. It rolls after the triggering Source, can Critically Hit and explode, and takes the Critical Cast die. |
| D-569 | 6177 | How does the Luminous Wall block LOS, and what counts as passing through? | It blocks sight lines through it; a combatant standing in it sees out. Entering it, a Push included, counts, once per enemy. **RC532: somebody in the wall is also seen along it, through its other squares (6251).** |
| D-570 | 6225 | Do two Spirit Guardians hurt the same enemy twice in a round? | No. Same-named effects do not stack: once per enemy per round, whether starting or entering. |
| D-571 | 6225 | Spirit Guardians: does an enemy "enter" the Aura when the caster moves it onto them? | No. Only the enemy's own movement or placement into the Aura counts, and the start of their activation there. |
| D-572 | 6237 | Do healing bonuses add to Resurrection Light's 'set to 1 HP'? | Yes, because R-203 makes it a restoration of HP. An auditor may prefer exactly 1. |
| D-573 | 6237 | Is "set to 1 HP" by Resurrection Light a restoration of HP? | Yes. It does nothing for a Cursed target or one under Disintegrate. It is a healing Power for a Critical Cast (+1d6 HP). |
| D-574 | 6267 | When is an enemy's natural 20 'targeting you' for Atonement? | When you are a chosen target or the Check is made against you, not when only caught in an area (R-191). |
| D-575 | 6286, 7298 |  | noLose also spares NRG lost to backlash, and a Monster with it is not Shaken by lost AP. |
| D-576 | 6333, 6457, 6524, 6525 | Is "You lose 1 HP (2 HP) ... regardless of the Casting Check result" the Blood Price itself, or a loss in addition to it? | It is the Blood Price of that Power, charged once whatever the result, never twice after a failed Casting Check. |
| D-577 | 6361 | Chaos Bolt with no damage type chosen? | It deals arcane damage. |
| D-578 | 6394 | When are Scorch Step's enemies chosen? | With the destination, so that they can react. |
| D-579 | 6394, 6518, 6767, 7123, 7374, with 2.6 and 469 | Is a diagonal neighbour "within 1""? | No. "Within 1"" is grid distance, and a diagonal step is 1.5" (2.6), so diagonal squares count only where the text says adjacent. |
| D-580 | 6405 | Is 'teleported 3"' exact? | Up to 3" (1355). |
| D-581 | 6406, 6469, 6639, 7257, 7477 | Whose enemy is meant by "adjacent to an enemy", and whose LOS counts when the caster teleports an ally? | An enemy of the combatant that is moved. The destination must be in the caster's LOS. |
| D-582 | 6428, 6977, 7086, 7252, with 1425 to 1455 | When are the cost and the Casting Check of a Reaction with the trigger "after ... if it damaged you" due? | The Reaction is committed in the declaration window. Its cost is paid and its Casting Check made only if the source damaged you, and it resolves after the source has finished. |
| D-583 | 6446, 6696, 6755, 7228, with 2.8.3 and 2.8.4 | Does "ignore Cover" also ignore the Cover that Darkness provides? | Conservative: no, as space.ts does now (Cover by 'dark' is kept). The text of 2.8.4 gives Darkness no other source of Cover, but Mind Link (7228) names both Cover and Darkness, which would otherwise be idle. |
| D-584 | 6450 | Who is 'a combatant with NRG'? | One with at least 1 NRG now. |
| D-585 | 6457 |  | "You lose 1 HP regardless of the Casting Check" is the printed Blood Price taken after a success too, once in total and not in addition on a failure. Vital Surge (6524) is read the same way. |
| D-586 | 6457 | Does a 0 NRG Sorcery use up Wild Cast's discount? | Yes, it is the next Sorcery. |
| D-587 | 6572 | Does the caster count as 'any combatant' adjacent to Gravity Lash's target? | Yes, and may be the one chosen. |
| D-588 | 6577 | May Wicked Haste's '1 ally' be the caster? | No. Entries that allow it print 'or self'. |
| D-589 | 6597 | Does 'only once per round' survive the effect being ended early, and cover every Summon of that kind? | Yes to both. The same for Great Hawk (6998) and Carrion Hound (7107). |
| D-590 | 6656 | Is Time Fracture's limit of one activation removed per casting, or per target for longer? | Per casting. |
| D-591 | 6666 | Do scrolls count for Warp Communion's cheaper 'your Powers' and 'cast another Power'? | No. Only the caster's own Powers. |
| D-592 | 6735, 7010, 7016, 7122, 7128, with 453 and 7612 | What is a "neutral Monster Group", since default Groups are hostile to every party combatant? | Every Monster Group that no party controls and that is not marked hostile to all (7612 calls the default Groups neutral). |
| D-593 | 6755 | Does a ranged attack without Cover use up Falcon Eye? Does a miss use up River's Veil (6846)? | Yes to both: it is the next ranged attack. |
| D-594 | 6834 | When is the Sprite's 'within 6 inches' measured? | When the damage is dealt. |
| D-595 | 6870 | When does the Shift of Primal Reflex resolve? | At once on declaration (4.5). It may take the reactor out of the reach of the attack, and 4.6 then applies. |
| D-596 | 6874 | Do a Shift, forced movement, and a teleport "move within range"? | Only the enemy's own movement (Move or Shift) that enters or continues within the distance does. Forced movement and teleportation do not. Note that the window 'enter' now skips Shifts. |
| D-597 | 6874 | Does a Shift that only passes through range trigger Nature's Grasp? | Only a step of a Move within range, or a Shift that ends there. |
| D-598 | 6924, 7140 | Do two castings of Spike Growth or Wildfire Ring hurt the same enemy twice in a round? | No. One mark for each Power name (same-named effects count once). |
| D-599 | 6931, 7063, with 5686 | Do enemies that already stand beside a new wall "touch" it? | No. An enemy touches the wall when they enter a square beside it (R-10). |
| D-600 | 6937, 6943, with 1325 and 7562 | Does a reduction of Speed also reduce a listed Fly, Climb, Swim, or Burrow Speed? | Yes. The book lists them as Speeds and prints no exception, so a flier is not exempt. |
| D-601 | 6955, 6961, 7216, 7364, 7465 | Who keeps an effect on an area: those in it at resolution, or those in it at any later moment? | Pack Hunt, Spore Cloud, and Psychic Field affect those in the area at resolution. Mind Fortress and Psychic Veil move with the caster as Auras and affect whoever is inside. |
| D-602 | 7010, 7128 | Is a 'Monster Group of Beasts alone' judged on the Monsters still on the board? | Yes. Members who are gone do not count. |
| D-603 | 7011 | Monster Lure: nearest to whom, and does it also override a Monster's own Target Priority? | Each Monster takes the nearest to itself among the caster's enemies within 12" of any Monster in the Group. The lure outranks its printed Target Priority. |
| D-604 | 7017 | Does damage before the casting end or prevent Beast Pacification? | Only damage dealt after the casting ends it. |
| D-605 | 7025, 7143, 6921 |  | Damage of the zone or of a delayed effect of a Power is a damage roll of that Power, with its tier, tradition, bonuses, and Critical Hits. |
| D-606 | 7028 |  | The added healing die is rolled once for each healing roll and counts for every combatant that it heals. The +2 of 2950 is for each ally. |
| D-607 | 7051 | Who is 'non-flying' for Blizzard's -2" Speed, given that a Speed is read before anybody is in the air? | Whoever has no Fly Speed. A combatant with one keeps all of their Speeds. |
| D-608 | 7056 | Does Volcano Bloom burn the caster who stands in it? | Yes, 'all combatants' includes the caster. |
| D-609 | 7107 | Is the one-Bite limit only for the Hound's own activation? | It applies within any one activation. |
| D-610 | 7112 | Do Monsters make Galefront's DEX Check, and what counts as "ends movement"? | It is a Check required by a weather result, not a Terrain Check, so Monsters fail automatically (2.3) and become Prone. Only voluntary movement counts, not forced movement or teleportation. |
| D-611 | 7140, 7141 | Does Wildfire Ring move with the caster, and what is the centre of an area with an even side? | It stays where it was cast. An even square is centred on one of its central squares (2.7.3). |
| D-612 | 7141 | When does a Large enemy that stands across the edge of Wildfire Ring cross out of it? | When the last of its squares has left the area. |
| D-613 | 7152 | Which "Special Abilities" of a Monster does Nature's Silence stop? | Abilities that are used (AI Steps and activated abilities). Passive traits such as Fly, immunities, and sizes remain. |
| D-614 | 7173 | What may Telekinetic Hand handle, and adjacent to what is an item placed? | Levers, latches, doors, items, satchels, lights, and bells with no Check or lock. An item is placed adjacent to the caster. |
| D-615 | 7211 | Which Check does "one Check you make" mean? | The next Check you make, without a choice to save it. |
| D-616 | 7286 | Lapse: they "cannot spend AP on attacks". Does this also stop an attack that costs 0 AP? | The offered form, noUse 'attack reflex', takes away the attack actions and the Reflex Attack whatever they cost, so it is slightly stricter than the text for an attack that costs 0 AP. I did not test that case. |
| D-617 | 7334 | Clairvoyant Sweep: do those already seen stay visible beyond 12"? | No. They are seen only while within 12" of the caster, whatever Hidden or Invisible they regain. |
| D-618 | 7358 | Temporal Skew: is the one-activation limit per casting or per target? | Per casting. |
| D-619 | 7374 | What counts as "ends movement" for Counterthrust? | A Move or a Shift of the enemy that has ended, not forced movement or teleportation, and not a passage. |
| D-620 | 7384, 7447 |  | The controller chooses the path only when the target moves of itself, so an Engaged Monster that stays offers no choice. The path must go somewhere. If every legal path enters Dangerous Terrain, the target's own path stands. A declared exit from the battlefield is replaced. |
| D-621 | 7411 | Grav Shift: does 'each enemy leaves the area' cover enemies that entered after the casting? | Yes, any enemy that leaves this round takes the damage once. Slowed applies only to those in the area at casting. |
| D-622 | 7443 to 7447 |  | The Monster keeps its AI Steps and its script. Whoever steers it chooses among all legal targets, whatever the Target Priorities or "nearest" say. The placement of an area still follows the printed text, with only ties left to the controller. |
| D-623 | 7447 |  | On a Hero, the controller chooses the targets of attacks, Powers, and abilities, but not of scrolls, potions, Push, or Trip. A Sweep still takes every enemy within reach. |
| D-624 | 7447 | Mass Domination: does a Boss suffer the AI Step penalty without failing a Check? | It rolls as a Monster does, so it fails automatically, and the penalty follows only that failure. |
| D-625 | 7513 | Synaptic Flood: what counts as bonus AP? | Any AP gained, as Hollowheart Oil (4397) is already modelled. |
| D-626 | 7515 | Command the Moment: may a commanded target be commanded again in the same round? | No. |
| D-627 | 7525 | Astral Sever: do scroll effects and zones count? | Scroll effects count as Power effects, and zones that the target stands in count. |
| D-628 | 7626 |  | A loud effect is one with the tag `sound`; `speech` alone is not loud. An Explosion is the tag `explosion`. The 6" is measured from the squares that the effect touched, and for a sound from its user too. Collapsing terrain does not wake by itself: its author writes `{ op: 'wake', who: 'group', r: 6, at: 'point' }`. |
| D-629 | 7669, 7672 | Is a tie for Primary Target rolled when the Monster is already Engaged? | Only if something of theirs can ask for the Primary Target. Otherwise step 2 settles its own tie, and the extra die would change nothing. |
| D-630 | 7673 | Does a ranged Monster stop when an unseen enemy Engages them on the way? | Yes. They stop there and attack as in step 2, like a melee Monster. |
| D-631 | 7689 | Toward whom does an approach go that names several combatants? | The first by the usual priorities. Among those who are tied, the Primary Target, or else one by Random Determination. |
| D-632 | 7699, 7749, 10194 | Does a Monster with Reach on only one attack come close enough for the others? | No. The engine stops at the nearest position from which any attack is possible. The Void Dragon then bites from 2 squares away, and both Claws are skipped. This weakens such Monsters, so please confirm it. |
| D-633 | 7707, 1319 | May a Monster stand still because their Speed ends inside an ally's space on the shortest route? | No. They go around, to the reachable square with the shortest route still ahead. |
| D-634 | 7721 | Does a natural melee attack set off Acid Blood? | No. Only a melee weapon attack does. |
| D-635 | 7721, 8531, 9581 |  | A Monster that a blow reduces to 0 HP did suffer the damage, so its Acid Blood, Petrifying Blood, or Fire Form still answers that blow. |
| D-636 | 7724, 8724 | Does an enemy "enter" an Aura when the Aura moves over them? | No. Entering is the enemy's own movement or forced movement. An Aura that moves over them reaches them only through its other timings, such as the start of an activation. |
| D-637 | 7729, 7755 | With Multi-Attack, does the extra 1d6 of Charge, or Pounce, apply to every attack after the run? | Only to the first attack after the run: "then attacks that enemy, the attack deals" speaks of one attack. |
| D-638 | 7730 | Does the listed Climb Speed replace the Speed of the Move? | The engine uses only that a Climb Speed exists: climbing is cheap, sure, and possible on any surface, at the Speed of the Move. In all bestiary Monsters the two numbers are equal, and a test checks nine of them. |
| D-639 | 7733 | At what Speed does Earth Glide move? | At the Monster's own ground Speed, since none is printed. |
| D-640 | 7734 | When is a Monster with Echolocation unable to make sound? | Only while Silenced. |
| D-641 | 7745, 7748 | Do non-magical natural attacks count as non-magical weapon damage for Incorporeal and Lycanthrope? | Yes, as the engine already reads the worded Resistant lines. |
| D-642 | 7747, 779 | Light Aversion applies "while in Light". Is that the Visibility State, or only a Light Source's Aura? | The Monster is in Light whenever its space is not in Darkness: 2.8.1 has only these two states, and the battlefield starts in Light. |
| D-643 | 7752 | Do Knocked Out allies count for Pack Tactics? | No. Allies at 0 HP do not count. |
| D-644 | 7762 |  | Stalwart takes away the universal rider, Deadly, Heavy, and every 'on a Critical Hit' effect. The larger exploding die of Fatal stays, because exploding dice resolve normally. |
| D-645 | 7764, 8393, 8670, 8902, 9845 | What does "treat this Monster as scenery" stop while the Monster is Resting? | It does not wake its group by sight or by the 6" trigger, and counts as no enemy for rules that ask for one nearby. It can still be attacked and damaged, which ends the state. |
| D-646 | 7766, 10165 |  | Only carried objectives are dropped when somebody is swallowed. Hidden ends, a banished swallower lets everyone out, and a Boss is shaken instead of swallowed. |
| D-647 | 7771, 7726 |  | Tremorsense and Blindsight of a Monster make an enemy visible, but do not take away the attack benefit of Hidden. Only 8436 and 4302 say that, so only they get `noHiddenAdv`. |
| D-648 | 7773 | Unyielding Form names push, pull, and Prone. Does a Slide move the Monster? | Yes. Slide is a third kind of forced movement (4.4.6) and is not named. |
| D-649 | 7773 | What does Unyielding Form stop? | Push, Pull, and Prone, but not Slide (R-167). The engine has no transformation key, so an effect that transforms somebody must itself ask !has(tgt, 'sa.unyielding-form'). |
| D-650 | 7776 | What does the last clause of Wallcrawler do? | Nothing in Grid Mode (R-168). |
| D-651 | 7776, 7844 | Can a Wallcrawler cling to a wall or ceiling on the grid, and so be safe from Prone? | No position on a wall exists at the end of a movement in Grid Mode, so the clause has no effect. The Speed and Climb parts apply. |
| D-652 | 7786, 1972, 1986, 4385 |  | A Monster's own ability that resolves at the start of its activation counts as used, so Stunned, Sleeping, and "cannot use Special Abilities" stop it. Auras, mods, and other triggers go on. |
| D-653 | 7793 | To what does the default duration apply? | Only to granted effects. Every Condition has its own ending. |
| D-654 | 7864, 7732, 7665 | Does a Goblin see an enemy at exactly 10" in Darkness? | Yes, within the default 12" perception, but the enemy has the Cover of the Darkness. The older test name "sees 9\" in Darkness, and not 10\"" is misleading, since it measures at 21". I kept it, added a test at 10", and left the row audited. |
| D-655 | 7878 | Ravage: do both Claws stay on one enemy, and what if the first drops them? | Both go at the nearest adjacent enemy who was not Knocked Out when the activation began (a tie is settled as for any Monster). If the first downs a Hero, the second hits them again and marks a Wound. |
| D-656 | 7944 | Takedown says "moves at least 4"" without "in a straight line". Does any 4" of movement count? | Yes, any movement of at least 4" in this activation before the Bite. When the run was straight and Pounce applies, Takedown does not. |
| D-657 | 7944 | Takedown: what decides whether Pounce applies to the Bite? | Per R-166: at least 4 inches moved before the Bite, and no straight run of 4 inches or more toward the target. |
| D-658 | 7957 | Bloodlust: the lowest-HP visible enemy, or the lowest among those with a legal route? | The lowest current HP among visible enemies with a legal route. If none has one, the step is invalid. |
| D-659 | 7963 | Shield Wall: who counts as an allied Orc? | Any adjacent ally of the orc family (the tag 'orc'), not only the Orc profile. Only the Orc profile is tested. |
| D-660 | 7977 | After Lurk, may Ambusher (AI Step 2) resolve in the same activation? | No. By 7681, continuing goes to step 2 of the standard script, so Ambusher applies only to a Bugbear that begins the activation Hidden. The engine already does this. |
| D-661 | 7984 | Long-Limbed: how far is Reach? | 2 inches (the Reach trait, 1479). |
| D-662 | 8013 |  | Spiteful Hex is shown with its own text and no numbers, because its damage comes from the Hex Bolt attack, which has its own prompt. |
| D-663 | 8033 | Whose range does "within range" mean, and what if the nearest allied Bandit has nobody in range? | It means the range of that Bandit's own attacks. The nearest Awake allied Bandit (R-08) is taken, nothing happens if nobody is in range, and the Captain continues. |
| D-664 | 8098 | Charging Gore when the nearest visible enemy is Knocked Out? | The Bear runs at them, does not end Engaged, makes no attack, and the activation ends. |
| D-665 | 8098, 7681 | Is Charging Gore valid when something cuts the straight run short? | Only if the run uses up the Speed, as far as whole squares allow, or ends Engaged. Otherwise the step has no legal route, and the script goes on. |
| D-666 | 8123, 8370 | Does "the nearest other combatant adjacent" include the Monster's own allies, and does "other" mean other than the target? | Yes to both: any combatant except the target and the Monster itself, with ties settled by 7685 to 7690 (R-174 as amended). |
| D-667 | 8135 | Does the target's space become Difficult Terrain only on a failed STR Check, and how long does Immobilized last? | The space becomes Difficult Terrain until the end of the round whether or not the Check passes. Immobilized keeps its own printed duration. |
| D-668 | 8195 | Does Poison Breath's 'each affected combatant' include the Dragon's allies caught in the Cone? | Yes. Placement still covers the most enemies and then the fewest allies. |
| D-669 | 8288 | The Ember Skull attacks the two nearest visible enemies within range. What if only one qualifies? | Both Fire Rays go to that enemy (7749: multiple attacks may target the same enemy unless the sequence says otherwise). |
| D-670 | 8353 | Guardian Stance: how long does 'has not moved during their activation' last, and does forced movement count? | From the start of one of their activations to the next. Any change of square while they act ends it, forced movement too. |
| D-671 | 8405 | Guard Post: must the attack be made from within 3" of the ally, and what if it cannot be? | Yes. They end within 3" of the nearest allied Monster with an enemy in melee distance, or the step is not valid (R-07) and the normal script runs. |
| D-672 | 8474 | Deadeye: may they also draw LOS through Cover Terrain? | No. They ignore Cover from terrain, areas, and Darkness, but LOS is unchanged. |
| D-673 | 8513 | Counterthrust when the attacker is beyond Rapier reach? | No counterattack, because the Rapier cannot reach them. |
| D-674 | 8545 | Does a later hit by an ally replace the enemy who last damaged the Revenant? | No: the last enemy to damage them keeps the grudge. |
| D-675 | 8587 | Who is an affected combatant of Soul Blast, and may they Dodge? | Everyone in the area, including allies and the Lich; no Dodge, since the Check covers the whole effect (5.5.2). |
| D-676 | 8588 | Does Grave Bolt reach an enemy between 12" and 18"? | The engine requires a visible enemy within the Monster's perception (12" by default, 7661), so 18" matters only with longer senses. **RC532: a listed ranged attack extends perception to its range, for that attack only (7749).** |
| D-677 | 8662 | Is a Hidden or Invisible enemy below enough to make them activate? | Only one they can see: an adjacent Invisible enemy counts (Drop with Disadvantage, 1928); otherwise they stay inactive. |
| D-678 | 8662 | Is a Vaultfang removed after Plummet defeated (and worth CV)? | Removed as 'gone', not defeated. |
| D-679 | 8665 | May a Vaultfang make a Reflex Attack with Drop? | Only the core ranged-attack trigger, against somebody directly below; it does not remove them. |
| D-680 | 8669 |  | An overhead combatant who occupies no space still Engages an enemy adjacent to its ground position, because the manuscript prints no exception. |
| D-681 | 8699 | 'Moves their full Speed toward' with no straight line (also 8799). | They take the shortest route to where the attack reaches, and do not move farther. |
| D-682 | 8738 | Web states no escape. | Immobilized lasts its own duration (1924), to the end of the target's next activation. |
| D-683 | 8780 | "Disadvantage on their next attack's damage roll" has no duration. | It lasts until that roll or the end of the round, whichever comes first, as the Weakened of the similar Spiteful Hex (8013) does. |
| D-684 | 8807 | Do Engaged and Light Sources end a Transparent ooze's Hidden? | Engaged is an enemy being nearby, so it does not. A Light Source still does. |
| D-685 | 8821-8822 | Can Lurk lead into Ambush from Stone in the same activation? | No. A step that continues goes to step 2 of the script (7681). |
| D-686 | 8859 | Aura 3" round a point, and does Superior Darkvision see through it? | A burst of 3. It blocks LOS for everybody. |
| D-687 | 8958 | Does the STR Check or Prone after Surface Ambush need the Bite to do damage? | No. It follows any Bite of this step that is not Dodged, because the text does not say 'if damaged'. A Dodge leaves no target for the Check. |
| D-688 | 8958 | What does 'using Burrow if able' mean when walking would also reach? | A Monster with a Burrow Speed moves by Burrow only. It walks only if it has no Burrow Speed. A rule that bars burrowing while leaving that Speed is not covered. |
| D-689 | 8977 | May a dominated Hero use Reactions, and what if they have no ally on the battlefield? | Reactions are not taken away. Without an ally, or without a legal route, the replaced activation does nothing and ends. |
| D-690 | 8977 | What makes an enemy 'Engaged with this Monster' for Dominate? | Adjacent to it. This also passes over an adjacent Knocked Out Hero, although line 1475 says that a Knocked Out combatant is never Engaged. **Replaced by a later audit: Dominate does choose an adjacent Knocked Out Hero, because a Knocked Out combatant is never Engaged (1475).** |
| D-691 | 9092, 9147, 9204 | Which Monsters are "White Court Monsters"? | Those whose printed name begins with White Court (Guard, Archer, Sentinel, Executioner). The Frost Bailiff Magistrate does not count. |
| D-692 | 9142, 7661 | Does the Frostbow's 18 inch range extend the Archer's 12 inch perception? | No, as the engine does it: only a special sense, or a range in an AI Step or Special Ability, extends it, so the Archer does not pick a target beyond 12 inches on its own. **RC532: yes, and so does every listed ranged attack, for that attack only (7749).** |
| D-693 | 9163 | How is the 4" of Ember Trail measured, and how many hazards does one movement leave? | At least 4" in one unbroken straight run within a single movement. One hazard for each movement, on the last square left. |
| D-694 | 9195 | An allied White Court Monster is within 3 inches, but no enemy is within Greatshield Bash reach. | They neither move nor attack, and the step still ends the activation. **Replaced by a later audit: the step is then not valid, and the standard script goes on (7681, R-07).** |
| D-695 | 9195 | May Form the Line attack an Invisible enemy beside the Sentinel while a visible enemy is also in melee distance? | Yes. The first sentence says "nearest enemy", not "visible", and 1930 makes an adjacent Invisible enemy a legal target, with Disadvantage. The engine already does this. |
| D-696 | 9204 | When has the Sentinel 'not moved during their activation', while others act? | Judged by their latest activation: the Stance holds from the start of battle, ends when a move in their own activation finishes, and returns when their next activation starts. |
| D-697 | 9233 | Does "moves their full Speed toward" go past the target, and does it happen if no attack follows? | Shortest legal route to a position from which they can attack, as far as Speed allows. The step is valid even if they cannot reach. |
| D-698 | 9272 | Is the lowest HP taken over all visible enemies, or only those with a legal route? | Only those with a legal route. If they are out of reach this activation, the Executioner moves toward them and ends. |
| D-699 | 9293 | If Stoop cannot reach and attack, is the step still valid? | No. The step is invalid and the normal script runs, as with the Gargoyle model. |
| D-700 | 9316 | Which combatants count, and how are ties broken? Must a wall be made if it separates nobody? | Standing enemies the Fiend can see. Among equal placements, those cutting off the Primary Target win, then Random Determination. Any legal placement is used, even if it separates nobody. |
| D-701 | 9355 | Who is an "affected combatant" of Frost Breath? | Everyone in the Cone, allies included. Placement follows 7691. |
| D-702 | 9436 | Does Loping Gait need a straight line, and what is the first attack? | Any movement of 4" or more counts. Only the first attack declared in the activation gets Advantage, even if it rolls no damage. |
| D-703 | 9452 | Which enemy is "the nearest enemy" after Rampage, given that the one just downed is adjacent? | The nearest enemy above 0 HP. The Shift is an extra one of up to 3" and stops beside them. |
| D-704 | 9486 | Which allies count as Engaging the target? | Another allied Undead above 0 HP whose melee reach covers the target. **Replaced by a later audit: the ally has to be adjacent to the target, because Reach does not change Engagement (1173).** |
| D-705 | 9581 | Fire Form: how often per attack? | 1d6 fire once for each melee attack that damages them. |
| D-706 | 9651 | Hold the Seal: what is an objective marker, what does 'can be reached' and 'Move to' require, and is the step valid with nothing to do? | A marker is an object of kind 'objective' within 6". The Monster heads for its square, or to within 1" of an allied Undead reached by a legal route, as far as Speed allows. With no marker, allied Undead, or visible enemy, the step is invalid. |
| D-707 | 9694 | Sky Hunter: 'moves up to half their Fly Speed' gives no direction. | They fly up to 5" toward that enemy, stopping once they could attack. |
| D-708 | 9697 | Seen in the engine, for the lead to check against 7673: an unengaged Manticore with a firing position shoots from range instead of closing to use Claws. | Left as the standard script does it; the Multi-Attack shoots one Tail Spikes at each of up to three visible enemies. |
| D-709 | 9739 | Are allies in the Lightning Breath line affected? | Yes. Each combatant in the line is affected, as with the other Monster breaths; placement still favours the most enemies (7691). |
| D-710 | 9821 | What happens when a Stirge damages a target that is already Bleeding? | No second instance. The existing Bleeding continues with its own end. |
| D-711 | 9845 | Does noise (an Explosion or loud effect nearby) still wake a Resting Will-o'-Wisp? | Yes. Only the movement and visible-enemy triggers are excluded, as printed. |
| D-712 | 9884 | What does "while the target lacks LOS to them" mean, when Hidden does not block the sight line (686)? | The target cannot see them (not sees(tgt, self)): the +1d6 applies from Hidden unless the target sees through Hidden. A purely geometric reading would almost never let Ambush work. |
| D-713 | 9914 | Does the Bog Blessing's "allied Lizardfolk" include the Shaman? | No. It heals only another Lizardfolk, taking "ally" as line 461 defines it ("you are not your own ally"), though the same line also defines "allied" as simply on your side. |
| D-714 | 9933 | Does the Miasma Cloud follow the serpent? | No. The area stays where it was created until its stated end. |
| D-715 | 10085 | Does "ends their movement" include forced movement? | No. Only the end of the enemy's own Move or Shift. |
| D-716 | 10098 | Must Created Monsters be placed within LOS? (also 10214, 10258, 10281, 10305) | Yes, as the summon op places them. |
| D-717 | 10120 | How are the three Tentacle attacks of Drag Under shared out? | Each enemy in reach once before any twice, nearest first, preferring one who is not adjacent and can be Pulled. |
| D-718 | 10165 (RC531 10258) |  | A Boss is spared noMove, noAct, an unconditional noAttack, a Speed cap of 0, a changed target priority, and steering from an enemy effect, and takes the penalty of 9.7 instead. A Speed that only drops still counts. An enemy zone or Aura that would restrict the Boss so gives the same penalty: at the start of each of their activations while it reaches them, and when they walk into it during one (RC531, and the owner chose the book on 2026-12-28). |
| D-719 | 10165, 12353, 12437 | Does 'Boss Deployment' make the Reeve and the Treant Bosses? | No. Bosses are the LVL 10 capstone Monsters; these two follow the ordinary Monster rules, as the engine data has them. |
| D-720 | 10190, 500 | Do two Unmaking Breaths reduce Max HP by 6? | No. Same-named effects do not add up, so it stays at 3. The tests do not cover a second breath. |
| D-721 | 10190, 500 | Does a second Unmaking Breath lower Max HP by another 3? | No. It is an ongoing effect of the same name, so one instance counts. |
| D-722 | 10194, 10423 | Do the other wyrms ignore 0 HP enemies while one stands, as the Ancient Void Dragon does? | Yes, the same Multi-Attack sentence gets the same handling as in monsters-basic. |
| D-723 | 10194, 7705, 7749 | What does the Dragon do when the nearest visible enemy is Knocked Out and another stands farther away? | Its attacks may not target the Knocked Out one, so it changes its Primary Target to an enemy who stands (7705). An attack that cannot reach the nearest enemy who stands is skipped, even with a Knocked Out Hero adjacent. |
| D-724 | 10203 |  | The ward is not used by a condition that would not take hold anyway, such as one the Boss is Immune to. It is used by a condition whose Boss substitute would take hold. |
| D-725 | 10203, 10433, 10459, 10486, 10512, 10539, 10165 | When Unyielding Will ignores a Stunned, Sleeping, or Immobilized, does the Boss still take the substitute penalty? | No. The condition is ignored before it would be replaced, and the use for the round is spent. An effect whose only condition is one the Boss is Immune to (Silenced, Frightened) does not spend it. |
| D-726 | 10223 | Is Crown of Dust (and Strangling Spores, 10268) one damage roll for all, or one for each enemy? | One for each enemy, which is what the engine does for damage that is not from a Power. **Replaced by a later audit: one roll that everybody shares (2.7).** |
| D-727 | 10236 | Who is 'passed adjacent' in Seismic Stride, and what if the Colossus is already Engaged? | Those beside squares along the way, not only at the start or end square (the engine's reading). Engaged, the step is invalid. |
| D-728 | 10244 | Does the Colossus count among the 'other combatants' adjacent to the struck target? | No. It does not damage itself. |
| D-729 | 10245 | Is damage from no combatant (hazard, terrain) halved by Siege Frame? | No. Only damage that a combatant deals. |
| D-730 | 10259 | Does Entangling Field need an enemy who is not Immobilized, and must that enemy be visible? | The ground changes either way. The Check goes to the nearest visible enemy who is not Immobilized, if any. |
| D-731 | 10259, 10524 | What do Entangling Field and Rising Flood do to Impassable and Blocking Terrain in the area? | Nothing. Only Open and Cover Terrain take the new tag, because 2.9.2 (897) applies Difficult Terrain and water only to those types. |
| D-732 | 10262 | Does 'prioritizing any enemy not yet Immobilized' override the Engaged enemy with the lowest HP? | Yes. Not Immobilized first, then the nearest. |
| D-733 | 10293 | Which Monsters are "spiders" for Web Tyrant? | Giant Black Widow and Giant Tarantula. The Broodmother does not count herself. |
| D-734 | 10328 | Does a Dodged Final Judgement still bring Slowed? | No. A Dodged attack is not suffered, so it brings neither Immobilized nor Slowed. |
| D-735 | 10337, 10482 | Does "treats all terrain as Difficult Terrain" slow a flying combatant? | No. It costs extra on the ground only, as Difficult Terrain does. |
| D-736 | 10358 | Does Royal Authority give the Prince +1 AV? | No. The Prince is not their own ally. |
| D-737 | 10383 | When has Verdant Regeneration 'last resolved'? | Each start of a Monster Phase, whether or not it healed, so fire or acid stops one healing only. |
| D-738 | 10395 | What does 'instead' replace on a natural 1? | Both Frightened and the Pull: they only become Sleeping. |
| D-739 | 10404, 10405 | Does Chorus of the Lost have a range, and does Heard the Song stack? | No range: every Hero on the battlefield who has the condition. It does not stack: -1 SPI in all. |
| D-740 | 10445 | Which speed does Burrow Ambush use, and is it valid if it cannot surface adjacent? | The Burrow speed of 5 inches (7728: at the listed speed). The step is valid only if that Burrow reaches a square beside the lowest-HP enemy. |
| D-741 | 10471 | Who is an 'affected enemy' whose space becomes Difficult Terrain? | Every enemy within 4 inches, whether or not they pass the STR Check. |
| D-742 | 10535 | If the Pull cannot move an adjacent target, do they still count as ending it in water? | Yes. The square where the Pull leaves them is read. |
| D-743 | 11019, 12616 and the other Victory Conditions | Does "when all Heroes are defeated" mean one party or both? | The Heroes of both parties. One fallen party does not end the adventure; the other plays on until its own ending or the round limit. |
| D-744 | 11023, 14818 | What does it cost to leave through an edge? | A Hero on an edge square leaves with 1" more of a voluntary movement, at no other AP cost. A Shift may do it. Forced movement does not extract. An extraction zone needs only that they stand in it. |
| D-745 | 11027, 14820 | What happens to an NPC of the Core Scenario when its Hero leaves by a fallback edge? | It stays on the battlefield, no longer led, as a carried Core Scenario objective is dropped before leaving. |
| D-746 | 11031 | How is a scenario reward item or token represented, so that it takes no equipment location and is removed at the end of the adventure? | As a rule granted to the bearer until 'adventure', never as an item in the bag. An exception that persists would use until 'lasting'. |
| D-747 | 11037 | A Group that was held back arrives while six Groups are on the battlefield: may it try again? | No. The event fails and places nothing, so the Group is out for good and counts as no longer waiting. |
| D-748 | 11037 | Does the 2" limit, with the wait until the end of the next Monster Phase, also hold for markers and objectives that a rule places during play? | Yes, as the sentence names them. This was missing and is now built. Items that a user places, and objectives that a carrier drops (11023, nearest legal space), do not wait. |
| D-749 | 11037 | Which is the end of the next Monster Phase for a delayed placement? | That of the phase after the one in which it failed. |
| D-750 | 11037, 15452 | Is a Group of the setup that is deployed later a reinforcement spawn for the Hidden Ferry? | No. 11037 says that delayed deployment is not a reinforcement event, so nobody is asked and the ferry is kept. An event delayed for lack of room is asked about when it places its Monsters. |
| D-751 | 11037, 7600 | A Group has room for some of its Monsters only: what about the others? | The first needs room within 2" of the point, and the others within 3". Whoever has none tries once more at the end of the next Monster Phase, and is then gone. |
| D-752 | 11037, 7600 | How near must each Monster of an arriving Group stand? | The first needs room within 2" of the point, and the others within 3", as in 9.3. Whoever has no room waits. |
| D-753 | 11037, 7600 | Part of a held-back Group stands on the battlefield, and the others try again: how near must their place be? | Within 3" of the arrival point, as at the first try, because the 2" is for the first Monster of the Group. The it.fails test holds this. If the owner reads 2" for every second try, the code is right and the test has to go. |
| D-754 | 11169 |  | Competitive Matched Play has no weather, whatever was chosen before. The engine already did this; the briefing now says so and offers no change. |
| D-755 | 11200 |  | The holder decides before the dice. Nobody is asked about an AD bonus when they have no AD to roll or the damage ignores AV. Monsters always use an optional modifier. |
| D-756 | 11200 | What is a defensive Check, and does the Warding Charm give an AD Advantage too? | A Dodge or a Check against harm. The Check gets Advantage; an AD result gets +2. |
| D-757 | 11203 | After a failure, how are the contents taken? | With another Interact [1 AP] that needs no Check. The Snare does not trigger again. |
| D-758 | 11207 | What does looting without the procedure do? | A second button springs the Snare, then gives the contents. After a failed Check, R-233 applies. |
| D-759 | 11212 | Which Engaged ally may get the AP? | Any Engaged ally, at any distance. |
| D-760 | 11230 | When is the 1 piercing damage dealt? | At once, not when the Hero frees themselves. |
| D-761 | 11238 | May the Lean-To or Altar be tried again after a failure? | Yes. The Reward is paid once. |
| D-762 | 11240 | Does the d6 apply each time a trigger could be tested, or each time it happens? | Each separate event: once for each movement that ends or passes within 6", and once for each combatant that newly enters LOS within 12". Not again for standing still. |
| D-763 | 11241 | What is touching the Guardian? | A Push, a Trip, or a harmful Source aimed at it. |
| D-764 | 11242 | Who completed the Primary Objective in competitive play? | The winner of the adventure. |
| D-765 | 11248 | What fits in the other's footprint? | Only an identical footprint. Pieces with a hazard or fall of their own, or under an objective, stay. |
| D-766 | 11268 | What is a Move near a Wind Chime, and which is 'that chime'? | The Move action or a Monster's normal movement, not a Shift or movement granted by a rule such as Trample. 'That chime' is the one whose jingle gave the reward. |
| D-767 | 11273 | What is a simple hazard, and who bears the Guide? | Something tagged trap or hazard. The party chooses the Hero. |
| D-768 | 11279 | How is an ally attacked, and does the ring vanish on a success? | By its own button (weapon or natural attack), and no other target while the ally can be attacked. The ring vanishes on a failure only. |
| D-769 | 11283 | Has a Hero deployed in the quadrant entered it? | Yes. |
| D-770 | 11309 | When is the ritual decided? | Done the moment it reaches 3. No Disruptor gain if the adventure ends before Round 6. |
| D-771 | 11317-11319 | Can the Reliquary be opened in a later adventure? | No. Unopened at the end, it is kept only as goods to sell in Town for 4 x the unit at that adventure's APL. |
| D-772 | 11325 | Is the Chest looted by forcing the door? | No. Looting is a second Interact for 1 AP. |
| D-773 | 11330 | Is the Clockwork Heart carried? | No. It is paid as Coins to the party that defeats the Guardian. Examining the statue costs 1 AP. |
| D-774 | 11337 | What counts as moving onto a plate? | Walking, teleporting, or forced movement, also when it goes on beyond the plate (1359, R-327), and a flight or a fall that ends there. Flight above it does not. Arriving there does not. A failed disarm may be retried. |
| D-775 | 11342 | Areas, and no other valid target? | The Hero is not asked about an Area of Effect. With no other valid target, the attack is lost. |
| D-776 | 11344 | Can an Urn that nobody neutralized be looted? | No. Only a neutralized Urn yields the Treasure roll, and after the explosion there is nothing. |
| D-777 | 11348 | When is the neutralized Urn looted? | At once, by the Hero who neutralized it. |
| D-778 | 11352 | "Hostile to that party": what are they to the other party? | Neutral to it: they do not choose its combatants as targets, and become hostile to a party that attacks them. |
| D-779 | 11360, 11523, 11615 | What can a yes/no question to the opposing party reveal, when almost everything on the table is open (R-27)? | The party chooses one face-down marker, hidden place, or Resting Group, and learns its hidden face. If nothing is hidden, the question gives nothing beyond the coins. In solo and cooperative play use the printed replacement. |
| D-780 | 11362 | How often may the Oracle Head be asked? | Once per party (R-221 for what it reveals). |
| D-781 | 11374 | Must two different Heroes pull the levers? | No. The compartment is emptied with Interact [1 AP] by whoever reaches it. |
| D-782 | 11376 | What is "reach the Fallen Adventurer"? | A Hero is adjacent to the marker or enters its square. No AP. The reward is claimed at once. |
| D-783 | 11385 | Is a Hero who failed the next Hero again? | No. Each Hero checks once. The Bell's Luck Point is spent with the next SPI Check or Injuries Roll, used or not. |
| D-784 | 11394 | Is the Gemstone paid when the gas goes off? | Yes, as Coins. |
| D-785 | 11400 | Does a real Chest remain after a failure or blind looting? | No. On a success, the player chooses its square within 3". |
| D-786 | 11407 | Who chooses for the party that dug most? | Its Leader. |
| D-787 | 11413 | What is using the Skull? | Declaring a Power within 3", whether or not the casting succeeds. |
| D-788 | 11418, 15420, 533 | What happens if a side has both Advantage and two Initiative rolls? | Each of the two rolls is made with Advantage. |
| D-789 | 11419 | May a failed riddle, sarcophagus, or grave search be retried? | Yes (11191). Each failed riddle places another Guardian. |
| D-790 | 11429 | Once per party: per attempt or per success? | Per attempt, and each successful party is paid. |
| D-791 | 11433 | Who is chosen for the Sand Burial without a rival, and may a Knocked Out Hero be chosen? | One Hero by Random Determination. Only Heroes above 0 HP. |
| D-792 | 11447 | What happens to whoever stands on a crumbling bridge section, and which section goes? | A random section; they go to the nearest legal space, unhurt, since no depth is printed. |
| D-793 | 11452 | When do all Shards count as the matched 5c set? | One party holds every Shard of the depleted Geode at the end; otherwise 1c each. |
| D-794 | 11465 | May the +1d4 of an attuned Hero be added after seeing the d20? | No. It is declared before the roll, as every other optional bonus. |
| D-795 | 11474 | What is an Unstable Wall section? | 2 by 2 squares of rock, chosen by the open square in front of it, at least 6" from edges. |
| D-796 | 11484 | When is a Chest unattended, do Kobolds carry CV, and who wins with none defeated? | No Hero beside it; no CV; nobody is paid. |
| D-797 | 11492 | Where is 'behind the wire'? | The far side from whoever sets it off, starting on the wire square. |
| D-798 | 11496 | Is the hidden Monster of the Coin Lure worth CV? | No; the printed Reward is the Chest. Taking the Coins costs 1 AP. |
| D-799 | 11515 | Which Powers are necrotic or Darkness Powers? None in the Codex is printed as one. | Those whose damage is made necrotic, or whose text names it. |
| D-800 | 11540 | Which effects move stone or earth? | Only those tagged stone or tremor (none found in the current data), so in play Interact and Explosions wake the Guardians. |
| D-801 | 11542 | What is "the nearest hazard"? | The nearest Dangerous Terrain, else the nearest Deep Water that is not part of the flooded section, else the nearest battlefield edge. |
| D-802 | 11545 | What is navigating the tunnel without failed Checks? | A Hero gets through end to end while nobody of that party has failed. |
| D-803 | 11560, 11476, 11957, 11969 | Which effects are a tremor, a loud sound, or speech? | Only those whose rules text uses that word or one of the printed synonyms. Flavour lines and names do not count. |
| D-804 | 11562-11563 | Which way does the icicle line lie, when is the patch made, and who pays if both parties are hit? | Centred under the formation, east-west or north-south by die; the patch is made whenever they fall; one damage die; Random Determination if Heroes of both parties are hurt. |
| D-805 | 11568 | Can the Frozen Chest be opened through the ice? | No. The ice is broken first. |
| D-806 | 11573-11575 | Does damage wake the Guardians, how long does the Primary Target hold, and what are the chest and normal fire? | Only the three printed deeds wake them; the nearest Hero at waking stays their priority while seen; the chest is a scenario Treasure Chest within 4"; normal fire is Burning, torches, lanterns, and placed lights. |
| D-807 | 11582 | Does forced movement trigger a rune? | Any movement but flight does; a spotted rune is spotted for everybody; one die for the burst. |
| D-808 | 11594 | Who gets the cache? | The party that breaks the ice; otherwise it lies there for Interact [1 AP]. |
| D-809 | 11598 | How big is the guard tower? | A 2" x 2" site. |
| D-810 | 11613 | Who chooses the wall in solo and cooperative play? | Random Determination. |
| D-811 | 11619 | Does the shard remain after a success? | No. It cracks either way. |
| D-812 | 11625 | Is the cave spent after a success too? | Yes. |
| D-813 | 11635-11639 | What is near an edge, and which wolves give CV? | Within 2"; only the Alpha gives CV. |
| D-814 | 11647, 11651 |  | Whoever is immune to weather effects is also free of the rule of an area that the Weather laid. The Cover that this area gives still counts for everyone. |
| D-815 | 11654 | What terrain is the standing archway, and who is paid if a Monster fells it? | Cover; nobody is paid. |
| D-816 | 11671 | How is a shard crushed while Stunned, and when is it paid? | Offered on becoming Stunned and at the start of the activation; its Coins are counted on claiming and removed on crushing. |
| D-817 | 11674-11676 | What if the map has no suitable building, and what is a scenario-specific Monster? | A 4" x 4" ruin with a 2" x 2" study is built at the marker; a Core Scenario Monster that no Random Monster Table lists. |
| D-818 | 11693 | How near is 'near the centre', and what ground is the 'water feature'? | Within 3" of the centre; the Oasis is Shallow Water. |
| D-819 | 11698 | When is the Giant Scorpion "lured away" from the Nest? | While it is more than 3" from the Nest (as "near" in R-23). |
| D-820 | 11706 | Where does the plate go when no map has an archway, who knows of a spotted hazard, and can it be neutralized after it has triggered? | On ground that can be stood on, in a doorway, or in the gap in the wall of a ruin or tomb; on open ground where the map has neither; spotting counts for everybody; it can still be neutralized. |
| D-821 | 11715 | Does every successful attempt at the Monolith pay? | Yes, under the printed limits of once per Hero and three in all. |
| D-822 | 11717 | Is a natural 1 also a normal failure? | Yes: the Hero loses 1 AP and suffers 1d6 fire damage. |
| D-823 | 11724 | What is 'in sand', and how long does the Veil's Hide distance last? | Terrain marked sand or dune; until the bearer's next activation begins. |
| D-824 | 11727 | Who designates the Cursed Chest? | Random Determination. |
| D-825 | 11732 | Is the ambush marker a point or the 3" x 3" area? | The whole area. |
| D-826 | 11737 | What if the board has no Sand Dune? | A 4" x 4" dune is laid in open ground; otherwise the biggest dune is designated. |
| D-827 | 11743 | Are Monsters from a Cairn (or from the Sandcrawler, 11777) worth CV? | No: none is printed, so the default of 0 applies. |
| D-828 | 11745 | Is the marker on a Hero a combatant or terrain? | Neither. It blocks nothing, and only an adjacent ally may use Interact on it. If the Hero gets up or leaves, remove it without effect. |
| D-829 | 11748 | Is it 'the first time' for each Hero, or once? | Once in the adventure. |
| D-830 | 11760 | Does a failed search of the Tomb wake the dead? | Yes, searching is enough. |
| D-831 | 11788 | Which drinks count? | A Waterskin, or the Oasis of entry 2 or 15. A Core Scenario oasis would have to tally 'sundrink'. |
| D-832 | 11792 | How is the Map Piece held in a campaign? | 5 x the unit when the Chest is opened, plus a piece that sells only as a pair for 10 x more. |
| D-833 | 11792 | What does the completed map bring? | The worth of both Map Pieces, plus the additional 10 x (2 + 4 x APL) Coins of the later adventure. |
| D-834 | 11809 | Who collects a removed Swamp Leech? | The party of the Hero who removes it. |
| D-835 | 11812 | What if the board has no Deep or Shallow Water where an objective needs it (11812, 11884, 11915)? | The marker's squares are flooded. |
| D-836 | 11820 | How do the drift to the Light and the 4" attack combine? | With a Hero within 4" of the Light they go for and attack that Hero; otherwise they only drift. |
| D-837 | 11824 | Where is the Fossilized Bone in a 2x2 pit? | At the centre point, so only a Hero in the pit is beside it. |
| D-838 | 11832 | How are the 2" counted? | Distance adds up over the adventure, and that of forced movement counts as well (R-327). Flight above the maze and a teleport do not. |
| D-839 | 11837 | When is the potion d6 rolled, and what does drinking cost? | When drunk, for 1 AP; the finder keeps them. |
| D-840 | 11845 | Which water, and what is lifting and surviving? | The largest Shallow Water body; any removal of Cursed lifts it; survive means not dead. |
| D-841 | 11851 | Are Eggs, Bone, and Locket carried objectives? | No: they pay when claimed. |
| D-842 | 11866 | Where is the corpse when it explodes? | A passed drag brings it to the Hero; a failure leaves it, and it can be tried again. |
| D-843 | 11873 | Is oneself an allied Hero, and is a failed attempt a use of the marker? | Oneself is not (17977); any attempt uses the marker. |
| D-844 | 11876 | What does "avoids the trail completely" mean? | After the first successful Check, no Hero of that party moves within 1" of the other Fetish markers or of the fake treasure before the end of the adventure. Paid at the end. |
| D-845 | 11892 | What does 'attacks' mean for the Lizardfolk and the Crocodile (also 11919)? | An immediate free attack if in reach, else that combatant becomes their priority. The Ancient Crocodile lurks until damaged or triggered. |
| D-846 | 11893 | What does eating the Pollen cost, and when is it sold? | 1 AP; uneaten, it pays at the end of the adventure. |
| D-847 | 11927 | Does a failed Beacon attempt resolve it? | Yes. A natural 1 brings only the Critical Failure result. |
| D-848 | 11955 | Do Knocked Out Heroes make the round-end Check? | Yes: each Hero not in Cover. |
| D-849 | 11956 | What counts as taking an Attack action? | AP spent on attack in that activation. |
| D-850 | 11969 | Which entries rely on sound or speech? | Only those tagged sound or speech (R-235). No current entry carries either tag. |
| D-851 | 11981 | What is an icy surface? | Ice terrain. The extra Slide comes before Slippery Terrain's 2". |
| D-852 | 11982 | Does rime make features slippery? | No. Only the two listed effects. |
| D-853 | 11990 | What are subsequent rounds, and what does a Waterskin negate? | Round 2 on. It negates the exhaustion HP loss, not the first-activation AP loss. |
| D-854 | 11991 | One 1d3 for everybody, or one each? | One each. |
| D-855 | 11992 | Is the mirage's Cover general Cover? | Ranged attacks only, as Disadvantage. Aim that ignores Cover ignores it. |
| D-856 | 12002 | Does AD d10 Chest armour also remove the need to swat? | Yes. Such a Hero is not asked. |
| D-857 | 12004 | What is entering Difficult Terrain? | Moving from other ground into it, by any means but flight, water included. |
| D-858 | 12045, 12117, 10159 | Are the Boar and Warden Bosses, given the 'Boss Deployment' headings? | No: a Boss is LVL 10. |
| D-859 | 12060 | Does a Trample count as the straight move for Ferocious Charge? | Yes. |
| D-860 | 12060 | Must the Boar's 4" straight line lead toward its target? | No. Any straight 4" in the same activation counts, Trample included. |
| D-861 | 12062 | What if the Boar is healed above 25% before it bellows? | It still bellows at its next activation, once per adventure. |
| D-862 | 12080 to 12087 (scn.greenmark-1 Victory Conditions) |  | Chest coins are kept whatever the outcome, but decide the win only in a tie. The rival values them, but less than in scenarios that coins decide. |
| D-863 | 12083 | Is the consolation prize part of the Coin Value comparison? | No. It is paid once the winner is known, and only when the damage is not tied. |
| D-864 | 12101, 12139 | Which Stones stand when solo scaling places fewer than three? | Those nearest Group 1's mark, so it stays within 3" of a Stone. |
| D-865 | 12119 | What is 'forest Difficult Terrain'? | All natural terrain. |
| D-866 | 12135 | What counts as adjacent for the Warden's arrival? | Orthogonally beside the Stone (within 1"); it comes on the first attempt, pass or fail. |
| D-867 | 12151 | Do scrolls count as casting, and what does a 2 do to a Power with no target combatant? | Scrolls count. The Power is unchanged; with several targets, only the first is replaced. |
| D-868 | 12197, 12264 | Are the Captain and the Broodmother Bosses? | No (10159: a Boss is LVL 10), as for the Great Forest Boar. |
| D-869 | 12205 | Which Bandit, and may a Resting or Engaged one act? | Awake only (R-08), Random Determination among them; an Engaged one does not Shift. |
| D-870 | 12206 | Which attacks are parried, and when not? | Every melee attack of any damage type; not while Prone, nor against what cannot be Parried. Dice explode and fumble as in a core Parry. |
| D-871 | 12225 | Does 'immediately' bank the Coins? | Gained at once, not banked (10.5.11). |
| D-872 | 12232, 12303 | Do the Trade Route bonus and the Broodmother reward apply in solo play? | Yes, to a solo party that meets their terms. |
| D-873 | 12268 | Which Tarantulas are accompanying? | The two that start Awake beside her. |
| D-874 | 12276 | Is the Broodmother caught in her own Barrage? | No. |
| D-875 | 12276, 12289 | Does Web Barrage give the DEX Check of a Webbed Section as well? | No Check at creation: those in the area become Immobilized. The Check applies to entering, or to ending an activation there, later. |
| D-876 | 12289 | Is the web's DEX Check a Terrain Check? | Yes (529): Monsters succeed. |
| D-877 | 12299 | When does a section take fire damage? | Fire damage to a combatant in it, or an area of fire over its squares. |
| D-878 | 12301, 12303 | May Heroes without a Bundle escape? | Yes, by any edge. |
| D-879 | 12319, 12358 | With one Clue (solo, 1 Hero), where is Group 2's 'different Clue'? | It stands where the map puts it, near the unplaced second Clue. |
| D-880 | 12329 | Are the 'hidden' Chests face down or secret? | Ordinary visible Chests. |
| D-881 | 12351 | Where do the ordered Bandits move, and does a Resting Group obey? | Awake Groups only, moving toward their nearest enemy. With several eligible Groups, Random Determination picks one. |
| D-882 | 12367, 12369 | Is the Emissary Freed if the Reeve is merely pushed more than 3 inches away? | No. Only the Reeve's defeat or the end of their activation frees. Coming within 3 inches removes Freed. |
| D-883 | 12369, 12371 | May a Hero take the escort from somebody already escorting? | Plain escort only when nobody escorts. A takeover is only the opposing party's Contested Control. |
| D-884 | 12375 | How do escort and Emissary 'both reach' one edge? | When the escort ends a move on an edge, the Emissary walks to that edge if their Speed and the 2 inches allow. Leaving needs both on it. |
| D-885 | 12406 | Solo: is a ritual completed with fewer than 3 Ward Steps a loss? | Yes, at once, since no more Steps can be gained. |
| D-886 | 12410 | How does the SPI Check on entering the Grove work with movement cost? | The Grove is Difficult Terrain for a subject Hero during their activation until they pass. They check on each entry. |
| D-887 | 12432 | Does a harmful Power or ability count as attacking the Treant? | Yes, from anyone. It also forfeits a Protection Hero's party's Ward Steps. |
| D-888 | 12449 | Can one quiet round both end Guardian's Fury and advance the ritual? | Yes. The conditions are the same. |
| D-889 | 12455, 12461 | May a carrier of the Heartwood Shard leave in competitive play? | Yes, by any edge, as with the Totem. |
| D-890 | 12467 | Who gets the Treant's CV when they die early and the Totem stays? | The party with the most damage gets CV plus bounty instead of the killer. On a tie nobody is paid. This is settled at the end. |
| D-891 | 12519 | Does the platform alternate while the Sentinel is Engaged, and is the 1d6 shared? | It is chosen in the first Monster Phase and alternates every phase, also while Engaged, when it deals nothing. One roll applies to everybody struck (745). |
| D-892 | 12519, 13721, 14145, 12655, 13113 | Who chooses or rolls for "the party that lost the Setup Roll-off" in solo and cooperative play? | Random Determination for choices, and the game rolls (14762). |
| D-893 | 12532 | Does "ends movement in an Unstable Floor section" include forced movement? | Yes, every movement, once for each Hero in a round as printed. |
| D-894 | 12532 | Which movement can end in an Unstable Floor section? | A Move, a Shift, and forced movement (R-227). A teleport does not count. |
| D-895 | 12558 | Can a solo party open the Gateway with 2 Trial Points? | Yes (12608), but the objective needs 3 Trial Points, the open Gateway, and half the party out through it. |
| D-896 | 12578 | Does Arcane Slam push a target whose AV stops all the damage? | Yes: any hit that was not Dodged pushes. |
| D-897 | 12590 | What is combat within the Courtyard? | An attack, a harmful casting, or damage dealt by another combatant, where the source or the target (the first one, for an attack or casting) stands in the 15" square. |
| D-898 | 12591 | Which edges can Group 2 use, also in solo play? | East or West only. North and South are the printed deployment edges. |
| D-899 | 12634 | Which markers does Collapse count in scenario 3? | The Chests that appear (R-21). |
| D-900 | 12651 | Who picks the corners? | The Setup Roll-off winner, as the layer does by default. |
| D-901 | 12658 | May the minor hazard be Dodged? | No. A 5 to 6 forced by 12661 is not rolled. |
| D-902 | 12663 | What happens in solo and cooperative play? | A random Hero is checked; the effect and the Slide direction are random (14775). |
| D-903 | 12665 | Which edges may a competitive Hero with no looted Coins use? | The same two far edges (14822). In solo and cooperative play, any edge (12632). |
| D-904 | 12667 | Who wins, and what counts? | A party with an escaped Hero beats one without, on all its Coin Value. With nobody escaped the Victory Conditions name no winner, so the most total Coin Value wins, then the Tiebreaker (12015), without the 2 x coin bonus, which is competitive only. |
| D-905 | 12689 | Which Tablet Caches count for Collapse? | All three, since marking only the Greater would reveal it. |
| D-906 | 12731 | What counts as moving within 1"? | Entering or moving inside that area, by any means, for Heroes and Monsters. |
| D-907 | 12735 | Can the Codex be read after it is taken, or twice by one party? | No to both. |
| D-908 | 12747, 12821 | What is "total extracted Coin Value"? | Carried-out objectives and loot. Monster CV is only the Tiebreaker. In 12821 the Coins of a Ritual Step are "gained" and "earned", not extracted: their party keeps them, and they are not compared. |
| D-909 | 12797 | Which enemies can Condemning Gaze target? | The nearest enemy within 6" above 0 HP that the Revenant sees (LOS, not Hidden or Invisible). |
| D-910 | 12810 | May a Theft-role party perform the Ritual of Quiet? | Yes. No role limit is printed. |
| D-911 | 12821 | Who may leave the field in competitive Scenario 5? | Only a Hero carrying the Reliquary or a Bone Fragment, by any edge. |
| D-912 | 12850 | The door is Blocking Terrain. Where do the Binding Point tokens stand? | On the central Chamber square against their part of the door, not inside the wall. |
| D-913 | 12869, 13266, 13562, 14275 |  | Where "Fly 7"" is printed alone, the generated data gives the same number as ground Speed. I left it unchanged. |
| D-914 | 12876 | Do repeated failures against Leaking Touch add up? | No. It is one same-named effect, -1 SPI. |
| D-915 | 12907 | May Sealers attack a Binding Point? | Forcing it (Interact) is for Openers only. Attacking it is open to anyone, as with any object with HP. |
| D-916 | 12909 | Do Knocked Out Heroes make the opening and Vault Pressure Checks? | Yes, both: "each Hero on the battlefield" and "each Hero in the central Chamber" include them (R-268). |
| D-917 | 12917 | Do the Sealers win by re-sealing after the vault has opened, despite 'before the vault opens' (12833)? | Yes. The Victory Conditions ask only that every Point stay Sealed through the end of a round. |
| D-918 | 12948 | With only one Main Cavern Node after scaling, which cavern gets it? | The one nearer Group 1, so that Group stands within 4" of a Node. |
| D-919 | 12966 | Does the Hum activate with no enemy within 4"? | Yes. It activates whenever it is available, and is spent. |
| D-920 | 12968 | A Random Monster has spread onto the Lurker's square. | The two swap places, so the Lurker starts within 1" of the central Node. |
| D-921 | 12980 | Does the 2" LOS limit apply to Monsters, and to lit targets? | Yes to both: any combatant without a Light Source, unless Darkvision or a like rule says otherwise. |
| D-922 | 12988 | What does 'all Crystal Clusters have been secured' mean? | Every Node is harvested and no Cluster lies on the ground (each is carried or extracted). |
| D-923 | 13038 | When do the Chasm Stalkers appear, given that the markers are in plain sight on this map? | Literally, as soon as any standing Hero has LOS to the marker, often at once at the start. The map could hide them better, but it was not mine to change. |
| D-924 | 13052 | "Any carried items ... are lost": does a Hero who falls into the Chasm lose all equipment? | No. Only carried objectives, scenario rewards, and loot that is not banked. Equipment stays with the Hero for the campaign. |
| D-925 | 13052 | Is the removed Hero dead? | No, unless the Wound or the Injuries Roll kills them. They are Defeated and off the battlefield for the rest of the adventure. |
| D-926 | 13052 | What happens to a Knocked Out combatant carried into the Chasm? | They are removed, with no second reduction to 0 HP and no further Wound. |
| D-927 | 13054 |  | When several legal spaces are equally near for "the nearest legal space", Random Determination settles it. |
| D-928 | 13058 | Does losing the Map end the adventure, and what counts as placing it? | Play goes on to Round 8. A standing Hero placing it adjacent to the Stone delivers it, by the Stone's action or by Put down. |
| D-929 | 13102 | What is a wall section, and whose Heroes count as closest? | Any free 2x2 place touching Blocking Terrain. Only standing Heroes are measured. |
| D-930 | 13102, 13113 | Which comes first at the end of round 2, the Guardian or the aftershock? | The Guardian erupts first, in the order of the text, so the aftershock catches them. |
| D-931 | 13109 | Does 'within 3"' include exactly 3"? | Yes: opposing Heroes must be at least 3.5" apart. |
| D-932 | 13113 | Is the DEX Check of an Aftershock a Terrain Check for Monsters? | No. It is not caused by Climb, Jump, or a terrain tag, so Monsters fail it under 9.1 and fall Prone. |
| D-933 | 13113 | Which Collapsed Tunnel edge can become an Exit? | One that is still shut. |
| D-934 | 13119 | Both Collapsed Tunnel edges are equally near the centre. | Random Determination. |
| D-935 | 13123, 13125 | Nobody escapes with a Cluster. | Both Cluster values are 0, so the Tiebreaker decides. |
| D-936 | 13175 | Does the Commander's magical Darkness block sight, and what areas give Cover? | It blocks sight through it, as the Deep Elf Priest's does. The witchlight removes Cover from darkness and rule-made areas, not from terrain. |
| D-937 | 13205 | Are the Commander and the Guards one Group? | One Group (11033). |
| D-938 | 13216 | What is "any combat"? | The first attack, harmful Power, or damage between enemies anywhere on the battlefield. |
| D-939 | 13218 | What does picking up dropped Battle Plans cost? | The 2 AP is for taking them from the Tent. Dropped Plans follow 11023. |
| D-940 | 13222 | May Heroes without the Plans leave in competitive play? | No, only the carrier. |
| D-941 | 13227, 13228 | One party escapes with the Plans, and the Commander is killed afterwards by the other. | The killer gains 2 x coin and CV. The carrier gains no survival bonus. |
| D-942 | 13233, 13306, 13291 | In Deep Shadow or Deep Darkness, is there LOS between adjacent combatants, and does Darkvision help? | As printed there is no LOS to or from an unlit point, even when adjacent. Darkvision and Superior Darkvision ignore it to their distance, as they ignore Darkness; nothing else does. Shadow Meld and Shadow's Pull look only at whether the square is lit. |
| D-943 | 13258 | Are the side alcoves in Deep Shadow? The map's shadow area covers only the passage. | Yes. They branch off the Under Passage, so they are dark too. |
| D-944 | 13258, 13289, 13293 | Can the unlit Heart or an unlit Font be used by a Hero beside it? | No. The engine needs LOS to an object, and R-224 gives none to an unlit point. A Light Source or Darkvision is needed. |
| D-945 | 13275 | What does "move within LOS of a Hero outside Deep Shadow" mean? | The Shade's Hidden ends when a conscious Hero standing in light, or outside the area, has LOS to it at any point of its movement. Forced movement is movement (1359, R-327); a movement of the Hero is not the Shade's. |
| D-946 | 13278 | The map can put the Shade, or a random Monster laid first, so that the Shade is diagonal to the Heart. | Within 1 inch means an orthogonal neighbour. After deployment the Shade moves there, changing places with a Monster if needed. |
| D-947 | 13345 | What if Channel Ritual applies but no legal Shadow Bolt exists? | The step is invalid (R-07), and the normal script runs. |
| D-948 | 13380 | Does the Spirit's Target Priority beat an Engaged enemy? | No. It chooses the Primary Target only (7640). The engine's Engaged-enemy rule still comes first. |
| D-949 | 13396 | Where does the Shadow Brand Spectre appear? | In a legal square adjacent to the Hero, chosen by the player, when the offer at battle start is accepted. |
| D-950 | 13454 | When is a Magically Sealed Chest revealed? | As soon as a Hero who may contest stands adjacent, so always before anything is paid. |
| D-951 | 13460 | Do Knocked Out Heroes count as surviving, and which parties are compared? | They survive, so a party with one on the field has not all escaped. A party with an escaped Hero beats one without. With nobody escaped, 12015 decides: the most total Coin Value, then the Tiebreaker. |
| D-952 | 13486 | Are a Reagent Chest's rewards and its token one carried thing? | Yes, one bundle. |
| D-953 | 13498 | What is AV from metal armour? | The AV of metal Chest armour. |
| D-954 | 13507 | One damage type and roll for everyone? | Yes, one 1d4 and one shared damage roll. |
| D-955 | 13520 | What is entering icy ground, and what of the general check of 913? | Each step of a Move onto outdoor Slippery Terrain counts. The scenario check replaces 913's during Moves; a Shift keeps 913. |
| D-956 | 13526 | What gives heat? | A lit Torch or Lantern, a Burning combatant, or a fire or burning zone within 1". Indoors is a square with the indoors tag. |
| D-957 | 13528 | Who may leave, and is the outside Treasure Chest's loot carried? | Every Hero may leave by any edge, and that loot must be carried out. |
| D-958 | 13566 | Who counts as opening Sarcophagi? | A Hero who tried to open one in their latest activation. |
| D-959 | 13568 | Do the chains outlast an Immobilized that something else removed or prevented? | Removal ends the chains. Immunity to Immobilized does not stop the ice damage, which only breaking free ends. |
| D-960 | 13581 | Do the Restless Spirits form one Group each, and is room held for them under the six-Group limit? | They share one Group (11035). It and the Magistrate's Group are reserved (10.6.4), so at most 4 Random Groups. 'Engaged' means placed beside the opener, or the nearest legal space. |
| D-961 | 13595 | Is every Hero inside affected, both parties and the carrier included? | Every Hero inside at that moment, of both parties. The carrier has just left, and is not inside. |
| D-962 | 13595 | What is inside the mausoleum, and what is carrying an Heirloom past its wall? | Inside is the map's Mausoleum area. Each time a carrier goes from inside it to outside it counts, once for each Heirloom. |
| D-963 | 13635 | How does Whirring Blades strike several? | One attack with one roll against every Engaged enemy. In an erratic attack it strikes every other combatant beside the Guardian. |
| D-964 | 13653 | One 1d4 for all beside the Conduit, or one each? | One shared roll (745). |
| D-965 | 13655 | What uses up 'once per adventure', and what is the Guardian before the next round? | Any attempt, by either party, uses it. A repaired Guardian joins the party at once with 0 AP, gets 2 AP in each of the next 2 rounds, then forms its own Group hostile to all. |
| D-966 | 13724 | Who picks the Flash Freeze area in solo and cooperative play? | Random Determination among non-Slippery 3x3 areas that include a Hero (R-240). |
| D-967 | 13733 | Who gains the damage Coins when both parties dealt equal damage to the Ice Wyrm and nobody looted the Hoard? | Nobody. |
| D-968 | 13781, 14193 | Do walls and fire lines block their own Monsters? | Yes, everyone, unless a rule lets them pass. The creator gets no exception. |
| D-969 | 13785 | Where within 2" do the Bodyguards stand? | The nearest free squares to the Magistrate, not the map's Bodyguard marks, one of which gave 2.5". |
| D-970 | 13801 | When is a wall 'destroyed by fire damage' if damage has several types? | Fire is the type of the damage that took its last HP. |
| D-971 | 13809 | Is 'gains that item's Coin Value' a second payment besides extraction, and does the bonus apply in solo and cooperative play? | The extraction credit is the item's Coin Value; only 2 x (2 + 4 x APL) is added, and only in competitive play. |
| D-972 | 13833 | Does a solo victory pay the 8 x coin of line 13877, and when is the Wellspring control checked? | A solo victory pays it. The objective is met when the party holds the Wellspring at the end of any round with the Chieftain defeated, and the solo party then gets no 6 x or 3 x consolation. |
| D-973 | 13855 | Which ranged damage is traced through the sandstorm? | Any ranged damage whose sight line crosses, starts in, or ends in the area, including the Chieftain's own knives. The area gives Cover to those inside it. |
| D-974 | 13869 | How long does control last, and do Knocked Out Heroes count? | Control is settled at each round end and holds until the next. Knocked Out Heroes do not count (engine's controls()). |
| D-975 | 13920 | Is Cinder Burst one roll, and whom does it reach? | It targets the nearest visible, standing enemy. One roll for that target and everyone within 1 inch, friend or foe. |
| D-976 | 13934 | Who chooses where the Brazier appears? | The searching player, among empty squares adjacent to the Hero. |
| D-977 | 13941 | Within 2 inches of what, and what is a later activation? | Within 2 inches of the Hero carrying the Brazier, that Hero included, on one roll. At most one attempt per activation. |
| D-978 | 13971 | With a single Sarcophagus after scaling, which one is placed? | The one beside Random Group 1, so that 13998 still holds. The Tomb Herald then guards it. |
| D-979 | 14005 | What counts as moving within 1" of a Pressure Plate? | Any arrival of a Hero within that distance, whatever the height (955): a step, a flight above it or its landing, a Push, or a teleport (R-325). |
| D-980 | 14007 | Does a Desert King's Trinket count toward Coin Value? | No: it has no list price and was not gained from a Treasure roll (3458). It is kept only if its load is carried out. |
| D-981 | 14013 | Who wins the tomb if nobody has escaped? | The party with the most total Coin Value, then the Tiebreaker (12015). A party with a Hero who escaped beats one without. |
| D-982 | 14053 | Where does the marker go when the Sandwyrm sees no enemy (perception 12", Tremorsense 9")? | It stays where it is. |
| D-983 | 14053 | Which point may the losing party choose for the first emergence? | Any legal placement wholly inside the Shifting Sands Zone; if none is legal, the nearest legal placement to the zone's middle. |
| D-984 | 14068 | What does it mean that the opposing party makes the Hoard rolls? | Nothing in play: the engine rolls, there is no choice to make, and the loot goes to the looting party. |
| D-985 | 14125 | What is "a position above the Colossus", and where is the Rune once it walks? | On it, or at least 2" higher. The marker sits at the middle of one edge of its space. |
| D-986 | 14126 | What does climbing the animated, downed Colossus cost? | 1 AP (the 6" of one Move for 3" up) and a STR Check, Prone on a failure; whoever moves leaves it. |
| D-987 | 14126 | What is targeted while the Colossus is inert? | Every square of the statue; all share one HP store, and the damage counts for the Tiebreaker. |
| D-988 | 14145 | Does the Curse stop in solo play once the Heartstone is out? | Yes. |
| D-989 | 14193 | Where does the Cinder Wall start, and can a Jump cross it? | A line with its origin within 8". A Jump is normal movement and cannot cross it; flight can, and takes the 1d8. |
| D-990 | 14226 | May Party A attack Glyphic Stones? | Yes; the text grants it to Party B and forbids nobody. |
| D-991 | 14228 | Are Party B's Hirelings and Summons "Party B Heroes"? | No. An attack by one of them makes the Cinder Lord hostile to everyone who is not a Party B Hero, and the Boon stays open. |
| D-992 | 14228 | Is a damaging Power or ability an attack on the Cinder Lord? | Yes. |
| D-993 | 14228 | Is the Boon kept after a lost adventure? | It is banked with the primary reward. |
| D-994 | 14291, 14367 | Are Salttide's Shade and the Scale-Shaman Bosses, given their 'Boss Deployment' headings? | No. A Boss is LVL 10 (10159). |
| D-995 | 14300 | What is the water area that wakes Group 2? | All water joined to Group 2's mark, outside the Sanctum. A flying Hero does not enter it. |
| D-996 | 14306 | How far does Murky Water limit LOS? | Any sight line to or from a square of the flooded interior ends after 1 inch. |
| D-997 | 14308 | How is a dropped Reliquary taken up again? | By the same claim: 2 AP and a SPI Check. |
| D-998 | 14371 | When is the encampment attacked? | When a Hero attacks, casts a harmful Power at, or damages a Monster of the Shaman's Group or one standing in the encampment. |
| D-999 | 14386 | Do the Sunstone Pile's Amulet and Treasure count as Coin Value from the Offering Piles? | Yes. |
| D-1000 | 14391, 11035 | Does a Group placed Resting beside a Hero wake at once? | Yes, if the Hero is in its LOS within 12" and visible: check LOS when it is placed. The 6" trigger needs a movement. |
| D-1001 | 14420, 14495 | Does the heading 'Boss Deployment' make the Titan or the Treant a Boss? | No. A Boss is LVL 10, and these are capped at 9 and 8. |
| D-1002 | 14439 | May Sticky Tongue take a Hidden, Invisible, or out-of-sight enemy? | No. It takes the nearest enemy that the Titan can see. |
| D-1003 | 14439, 14440 | Does the tongue's Immobilized end when a swallowed Hero gets out? | No. It lasts until the 1 AP Check succeeds. |
| D-1004 | 14456, 14458 | Who may leave in competitive play, and does a Hunt party that escapes with half the Geodes end the adventure? | Any Geode carrier may leave, and no one else. Any party that escapes with half ends it. |
| D-1005 | 14493 | The map's Heartwood is Blocking Terrain, but the Heartwood has HP and must be attackable. | While it lives, its squares are open ground filled by its body, so it does not block LOS. |
| D-1006 | 14503 | How long does a Hero count as 'damaging or Interacting with the Heartwood'? | Through their latest activation. |
| D-1007 | 14505 | Can an Injuries Roll caused by the Spores restore HP, and what does a Dodge avoid? | No HP is regained, because the bar applies before the damage. A Dodge avoids both. |
| D-1008 | 14515 | Whom does Aura of Blight affect? | Every other living combatant, including its own Sprouts and other Monsters, but not the Treant. |
| D-1009 | 14517 | In what state does the second Sprout Group arrive? | Resting, and it wakes at once if R-247 applies. |
| D-1010 | 14531 | Is Party A paid if Party B destroys the Heartwood? | Yes. The text pays Party A if it is destroyed. |
| D-1011 | 14582 | Does Salttide's Pact also shield Party B from the Aura of Misfortune, the cloud, and the roots, and what does 'hostile to all' mean once it ends? | The Pact only stops Party B counting as a target, including when an area is placed. The Aura and any area they stand in still affect them. 'Hostile to all' means normal hostility to both parties again, not to other Monsters. |
| D-1012 | 14608 | Does the completed Curse Ritual matter in solo play, or without the Pact? | No. It ends nothing, and the adventure goes on. |
| D-1013 | 14612 | Which rounds count as "2 consecutive full rounds"? | Whole rounds from Round 1 on, so the Interact is possible from Round 3 at the earliest. Damage by any combatant of Party B, Summons and Hirelings included, starts the count again. |
| D-1014 | 14616 | Who may escape in competitive play? | Only the Hero carrying the Counting Stone. |
| D-1015 | 14620 | Which destroyed Effigies count for the Cursebreakers? | Only those their own party destroys. Any destroyed Effigy still breaks the ritual's majority and takes 1 AV from Salttide. |
| D-1016 | 14670 | Where in Deep Water does the Serpent appear? | Random Determination among unoccupied 2x2 spaces wholly in the Sinkhole Pool. |
| D-1017 | 14681 | How far is 'outside the immediate Sinkhole area'? | No Hero deploys within 6 inches of the pool, so the Serpent cannot rise before anyone moves. |
| D-1018 | 14691 | Does the killing-blow reward count in the Hoard comparison? | No. It counts only when no Chest was retrieved, as one of the other sources. |
| D-1019 | 14723, 15815 | Who chooses the Climate in a rival campaign, and is a repeated scenario rerolled there? | The Climate is rolled, and the single reroll applies only to solo and cooperative play. |
| D-1020 | 14764 | Is the conversion table for competitive scenarios needed? | No. All 36 Core Scenarios print a Solo/Co-op Objective, which is authoritative, so no converter was built. |
| D-1021 | 14793 | Is the fail threshold of Collapse looked at only when the clock advances, or also when an objective is picked up or dropped during a round? | Only when the clock advances, as the engine does. |
| D-1022 | 14794 | Are all Monster Groups Awake at the end of Round 8 when none is left on the battlefield? | Yes: none is Resting, so the allied side loses if the objective is not complete. This is harsh on a party that has defeated everything, so the lead may want to confirm it. |
| D-1023 | 14810 | Do reinforcement events outside a Monster Phase, or in competitive play, count toward the limit of 2? | No. The rule is for solo and cooperative play, and counts only events that resolve during the same Monster Phase. |
| D-1024 | 14812 | Do failed or delayed events count toward the 2 per Monster Phase? | Only events that resolve count, and a delayed retry does not count again. |
| D-1025 | 14812 | Does a placement that was delayed for want of room count toward the two reinforcement events of the Monster Phase at whose end it arrives? | No. It belongs to the event that sent it. |
| D-1026 | 14818 | Who is extracted by standing in a zone? | Heroes who stand in a legal extraction zone, not on an edge, when a solo or cooperative adventure ends, with what they carry. |
| D-1027 | 14829, 14840 | The primary objective is done, too few Heroes are extracted, and nobody is left: which grade? | Withdrawal, by the existing ruling R-55. The printed grade asks for an incomplete primary objective, so the text alone does not give this. I audited the row on the strength of R-55. |
| D-1028 | 14850 | Does the 3/4 of a Costly Victory also cut Coins that were banked immediately? | Yes: the text says total coin rewards. The engine does so. The other reading, that banked Coins are safe, is possible. |
| D-1029 | 14853, 14864, 14848 |  | Open question, nothing changed: on a Costly Victory, settle() in src/scenarios/judge.ts also cuts coins that were banked immediately (14685) to 3/4. Line 14853 says "total coin rewards", which supports that. Line 14864 says that they are reduced "before banking them", which speaks against it for coins already banked. The lead should settle it. |
| D-1030 | 14877 | What if a party has no Heroes when an adventure begins? | It has lost the campaign. In solo play that is a defeat. Rival sides field the lower of their two numbers. |
| D-1031 | 14938 | Which CV counts when a scenario's Monster is priced off the scale, such as the Toll Captain (12193: LVL = APL, but 2x)? | The printed CV of the profile. The entry calls such prices deliberate. |
| D-1032 | 14951 | Does a Journey result raise the number of Groups past the cap? | No. It is added first, and the cap is applied afterwards. |
| D-1033 | 14957 | Do repeated placement instructions copy an Awake start? | No. Extra Groups are Resting and copy no arrival or waking rule. |
| D-1034 | 15015 | The objective is complete, and too few Heroes are left to meet the extraction requirement: is the adventure over? | Not by that alone. It goes on until a Withdrawal, another loss condition, or the round limit. |
| D-1035 | 15151, 15277 | Which source does the ledger name for a chest or scenario effect that has only an engine name, such as core.chest? | The Core Scenario of that adventure. The book has no entry for the engine name, and the scenario is where the chest stood. |
| D-1036 | 15153 | Must unequipped items leave a Hero's pack between adventures? | An item in a Hero's pack counts as Storage assigned to that Hero, and can be moved freely in Town. |
| D-1037 | 15171 | How much does Recover Gear take, and when is it secured? | It takes everything at once. It is kept only if the recovering Hero has left by extraction, even in a scenario without an extraction route. |
| D-1038 | 15179 | How many Heroes may retire? | One in each Town Phase. |
| D-1039 | 15237 | Where does a recruit's starting item go if they cannot equip it, or if an ally recovers it after their death? | It stays in the recruit's pack, because personal issue may not enter Storage. If the recruit dies first, it is removed even when recovered. |
| D-1040 | 15263 | Is the peddler's purchase compulsory, and who is eligible? | The party may decline, and any Hero of the Active Party may carry the item. |
| D-1041 | 15264 | Do two effects of +1 Luck, 1 above the maximum, add up? | No. The limit is the maximum plus 1. |
| D-1042 | 15290 | Does a Severed Artery kill if the adventure ends before its time runs out? | No. |
| D-1043 | 15312 | What does 'farther forward' mean? | Up to 2" outside the deployment zone, and only toward the centre of the battlefield (in the patch for setup.ts). |
| D-1044 | 15313 | When may the shrine's Luck Point be used? | On the first SPI Check or the first Injuries Roll, whichever comes first. If it is not spent on that roll, it is lost. It counts toward the limit of 1 above the maximum. |
| D-1045 | 15315 | What is a purchase at the Grand Hall? | Something bought through Buy and Sell Goods. The 10c for a recruit is not a purchase. |
| D-1046 | 15322 | Is an equipped item 'carried'? | No. Only unequipped mundane items count, as the campaign vocabulary already had it. A Hero's single weapon is equipped automatically in battle, so it is never lost. |
| D-1047 | 15324 | What is a hidden hazard, and who sees it? | A hazard or trap with a hidden face. It is revealed to everybody. A blank token does not count. |
| D-1048 | 15336 | Whose first INT Check has Advantage? | One use for the whole party, on the first Interact with something locked or with a door. |
| D-1049 | 15339 | Is Relic Broker lost if the party takes another Grand Hall action first? | As built, no: it stays available for one sale until the Town Phase ends. This is the generous reading. The strict one is only the very next Grand Hall action. |
| D-1050 | 15340 | What is a curse-like affliction? | The condition Cursed, or an effect whose rule has the tag 'curse'. |
| D-1051 | 15411 | How is half price rounded, and where does the item go? | Rounded up, as 15157. The item goes to Storage, and the Pack Mule costs 8c. |
| D-1052 | 15413, 15426, 15436 | How often does 'the first time they would become X or Y' work, and what remains of the condition? | Once in the adventure for both conditions together. The condition is removed at once and leaves no immunity. A condition that the Hero already has is not gained again and uses nothing up. Because the engine cannot limit condition immunity to one use, the condition is applied for an instant first, so other rules that react to gaining it still see it. |
| D-1053 | 15415, 15449 | When are the up to 2 Heroes chosen? | While deploying, not on the way home, as camp-journey-2 ruled for 15375. |
| D-1054 | 15420, 14753 to 14754 | Which of two Initiative rolls is the preferred result? | In competitive play, the higher. In solo and cooperative play, the Party Leader's controller chooses, and is asked only if the two rolls give different phase orders. |
| D-1055 | 15422 | What is a carried objective, and what is lost with it after a Costly Victory? | An object that a Hero took off the battlefield, but not treasure. The party loses the account line with its name, that line's items, and Goods of that name. After a Costly Victory it loses only what the objective added to the sum after the 3/4. With an empty Treasury it cannot pay, so the objective is lost. |
| D-1056 | 15437 | Which Checks are made to cross water terrain? | STR or DEX Checks for terrain or slipping made while in water, and Jump Checks that pass over at least one square of water. |
| D-1057 | 15438 | What if the additional Core Scenario repeats the first one? | It is not rolled again, and there is nothing to choose. |
| D-1058 | 15445 | Does a Casting Check count as the first INT or SPI Check? | Yes. |
| D-1059 | 15446 | How long does the 0 TAP removal last? | For the very next Town Phase only (15297), once, for Chirurgeon's Care of that Hero. A Hero who dies of the Wound leaves nothing behind. |
| D-1060 | 15452 | When may the party ignore a reinforcement spawn, and what does ignoring cover? | It is asked once, at the first `arrive` event that would really resolve. Ignoring places nothing from that event, and declining uses the benefit up. Direct handler calls ignore automatically. A waiting Group that deploys is not such an event. |
| D-1061 | 15482, 15483 |  | Tier 1 and Tier 2 permanent special items need a commission. The open-market list does not name them, and the commission rule does. |
| D-1062 | 15482, 3432 to 3435 |  | Enhanced items below Rare are for sale at list price even when only the Tier 3 to 5 tables list them, as treasure.ts ware does. |
| D-1063 | 15482, 3433 |  | Enhanced items below Enchanted +3 are on the open market at list price whichever Enhanced table lists them, Adamantine included, because 7.5 gives a rarity only to +3, +4, and +5. The stricter reading of "Tier 1 and Tier 2 items" would leave Tier 3 to 5 Palesteel, Sacred, and Adamantine items with no way to be bought. One function to change: `rarityOf`. The owner should confirm this one. |
| D-1064 | 15483 | Does the Merchant's 90% apply to a Tier 4 commission with its 25% surcharge? | No, because it does not stack with another purchase modifier (15482). |
| D-1065 | 15483, 612 |  | The 25% added to a Very Rare commission is rounded down. |
| D-1066 | 15501, 15502, 15504 |  | Powers learned in the Town Phase do not count toward the number that the Levels give, but their tier must be open and the tradition the Hero's own. |
| D-1067 | 15517 | Can an item be sold if the Vault Reserve paid for its Masterwork Upgrade? | Yes, at its value before the upgrade, because an upgrade is not the purchase of an item. |
| D-1068 | 15524 | Who defeated a Monster Group when both parties took part? | It counts for a party only if that party defeated at least one of its Monsters and the rival party none. |
| D-1069 | 15525, 15528 | Does treasure that counts at once in competitive play allow a Salvage Writ? | No. Nobody carries it out, so it is not extracted. In competitive Hunt the Wild Beast only the Pelt can be extracted, so the term is rerolled unless a Secondary Objective brings something. |
| D-1070 | 15531 | What does the Map Room give in the solo Finale? | Advantage on the party's first Interact Check, because there is no Setup Roll-off. The engine has no separate kind of Check for a search. |
| D-1071 | 15539, 15615 | What happens to a companion received as a gift with 8 on the roster? | The party dismisses one to make room, or declines the gift. |
| D-1072 | 15554, 15639 | What must a replacement controller satisfy, and what counts as removed from play? | Min SPI only: the per-Hero limit is not checked again in battle. An extracted Hero counts as removed. A Knocked Out Hero does not, keeps command, and may take over. With several legal Heroes the party chooses. |
| D-1073 | 15570 | How do Drag and 'one' objective work for the Porter? | Drag moves any adjacent Knocked Out Hero exactly 2". 'One' means one carried at a time: a second one handed over falls at once. |
| D-1074 | 15571 | How far does the Torchbearer's light reach? | Aura 3", from the Light Source rule (781). |
| D-1075 | 15574, 15582, 15584 | Which Heroes can Remedy and Heal target? | Any Hero in reach or range, a Knocked Out one and one of another party included, but no Hireling. |
| D-1076 | 15575 | Is Steady Shot spent by a first shot at a target without Cover? | Yes. The first ranged attack of the round uses it up either way. |
| D-1077 | 15576 | What is an observation-based Interact Check? | One about sight, search, a clue, a track, or an inscription. |
| D-1078 | 15581 | Is the Arcane Dart a Spell? | Yes, a Tier 0 Arcane Spell without a Casting Check: it can be answered, warded, and forbidden as one. |
| D-1079 | 15626, 15629 | What does Stubborn stop? | Pushes of 1" by their base distance. A 2" Push moves it the full 2", and a Pull is not a Push. |
| D-1080 | 15626, 15633 | What is a Charge? | One unbroken straight run of 4" in any of the 8 directions within one Move of this activation. It adds to every attack after it in that activation. |
| D-1081 | 15627 | Does Low Profile cover Monsters' natural ranged attacks? | Yes, following R-131. |
| D-1082 | 15630, 15631 | When does Pounce ask for the Check? | After 4" of any movement and any hit, even at 0 damage, but not when the attack was dodged. The Lion's asks only after damage. |
| D-1083 | 15637-15639 | Are Specialist Hirelings reassigned when their commander dies? | No. The text speaks only of Animal Companions, so a specialist stays in play. |
| D-1084 | 15674 | Does a Vault completed during a Town Phase give its Reserve at once? | No, the first Reserve comes when the next Town Phase opens. A Veteran assigned to a Vault that was already working adds the extra 20c at once. |
| D-1085 | 15674 | Does the Vault Reserve pay for a new Hero, or for Powers and Talents? | Not for Recruit Hero, because a Hero is no equipment, item, Hireling, or service. Research, Transcribe, Retrain, and the Chapel are services, so it pays for them. |
| D-1086 | 15704 | Does the Apothecary stop a third Wound, the Injuries Roll, or a Wound from Journey Home? | None of them. Line 1783 says such a rule cannot prevent a third Wound, only the Wound itself is ignored, and Journey Home comes after the adventure has ended (15275). |
| D-1087 | 15779 | Does the Physician replace the Apothecary's own use? | No, it is in addition (15772). Each Hero's first Wound uses the Physician, and the party keeps its one other use. |
| D-1088 | 15781 | Is the Archmage's reroll once per round for each Hero or for the party? | For the party. |
| D-1089 | 15823-15828, 15875, 14789 | Does a Finale roll for a Pressure Clock? | No. The list of what a Finale uses is complete, it has no other limit, and it is no custom, replay, or future scenario. |
| D-1090 | 15833 | What if solid terrain leaves no room at the edge that the party chose? | A passage is opened, so that every edge of every ground can be the South edge. |
| D-1091 | 15842 | What gives way when the support Group has no room at both distances? | First the 6" from the Boss, then the 8" from the party. |
| D-1092 | 15865 | Does a failed Check count as having resolved a required scenario action? | Yes. Attacking an object does not count as a scenario action. |
| D-1093 | 15871 | Does a Hero count who leaves before the other Victory requirements are met? | No. That Hero has withdrawn. Afterwards only the North edge is a way out. |
| D-1094 | 15904, 15998, 16020, 16057 | Must the objects be destroyed or lit before the Boss is slain? | The order is not enforced between the objects and the Boss, only before the extraction. For the Ward-Pillars, the Boss's immunity enforces it. |
| D-1095 | 15945 | Must half the party also leave with the Artifact? | No. Extracting the Artifact by the North edge is enough. |
| D-1096 | 16094 | Do Civilians count for an Aura of the Boss, which has no placement to determine? | Yes. They are left out only where the Boss chooses an origin or a direction. Without a legal Hero, the Boss therefore places no area for Civilians alone, but may use an Aura. |
| D-1097 | 16249 | May a Hero without the Satchel leave the battlefield? | Left as built: any Hero may leave by any edge. Only the Satchel scores. |
| D-1098 | 16262 | Who counts as a surviving Hero in the tiebreaker? | Those above 0 HP. A Knocked Out Hero is out of the teaching game. |
| D-1099 | 16570 |  | In Basic Mode a Hero who is struck at 0 HP is removed from the game: the log and report use those words, not dies, and the concede text mentions no injuries. |
| D-1100 | 16630 |  | The rare ancestry limit is off in the Basic Mode draft only. One-off parties of 6.17 keep it (3341). |
| D-1101 | 16634 |  | Ready-made Heroes keep their printed Powers and equipment in Basic Mode. Outside of it, 15 of them know fewer Powers than 6.13 gives, and Crowwick's Scroll of Minor Illusion exists only on the profile. |
| D-1102 | 16722, 16945 |  | An optional rule that asks 'do you want to?' and then 'where to?' is shown as one question. The engine still receives both answers. |
| D-1103 | 16800 |  | The Pauper's chance stays in the odds, and the prompt names the rule. |
| D-1104 | 16800 | Do the odds against a Pauper show the chance to stay at 1 HP? | Yes, for both sides, as long as the state that the asker sees holds the Background and the unused roll. After the use in the adventure, the full chance to fall shows again. |
| D-1105 | 17300, 3064 | Does Mental Shield answer any Power, or only one that deals arcane or psychic damage? | Only arcane or psychic damage, as the existing tests of tal.psion.mental-shield have it. The sentence can also be read as 'a Power, or a source that deals ...', and RULINGS.md has no entry for it. |
| D-1106 | 17333 | R-88: who may be given a Healing Potion? | Only Gnawthought, whose sheet prints it, may give one to an adjacent ally, for 1 AP. Other holders drink their own. |
| D-1107 | 17632, 7685, 7788 | Sweeping Blow: who suffers it when two other combatants are equally near? | The one with the lowest current HP, then the one among the tied who hurt the Monster most recently, whoever else hurt it since (R-328), and only then a die. R-174 settles it so for every such tie. |
| D-1108 | 17639 | Can the parties place the terrain by hand while everybody is placed for them? | The briefing offers it only when the player places their own Heroes, because the game would otherwise answer every question itself. |
| D-1109 | 17665 | The fourth marker is placed first; what must it be 4 inches from? | Also from the default squares of the other three, which the app already shows. This is slightly narrower than the text. |
| D-1110 | 17675 |  | A marker removed after a failed identification is told as not being the real Strongbox. The objectives list the remaining markers until one is left. |
| D-1111 | 17685 | Is the carried Torch lit? | Yes, as any carried Torch is in the game. Its holder may put it out. |
| D-1112 | 17687 | After a member damages the Ogre, may that party pay again? | Yes. Damage ends the current bargain only. |
| D-1113 | 17687 | What does Ogre Toll mean without an Ogre? | Nothing, so choosing it switches Advanced Ogre on, and taking the Ogre away takes the toll away. |
| D-1114 | No manuscript line (default Luck order) |  | Under the default order, Luck is not offered for a failed Dodge against a trivial or harmless effect, or for a Knocked Out Hero whom it cannot hurt. |
| D-1115 | Task: set up through the hidden hook |  | The hook cannot set a state, and hook.ts was not mine to change. The hook starts the battle, the test replaces that battle's save with the crowded state, and the page reloads and opens it by the game's own route. |
| D-1116 | tests/unit/rival.test.ts, 'decides the same when the seed...' |  | I changed which tokens this test shuffles, so please review it. It also shuffled tokens that `viewFor` shows to everybody (a `secret` without `known`), which changes public facts. It now shuffles only tokens hidden from that side. The assertions are unchanged. |
| D-1117 | 7698, 529 |  | A Monster still prefers an equally short way round a thing whose Check it passes, because the thing still answers it. The audited tests expect this. |
| D-1118 | 11555 |  | The falling ceiling requires a Terrain Check, whether or not a Hero marked the area. The forewarning's SPI Check is none. |
| D-1119 | 12984, 11479, 11738 |  | The Crystal Node's cave-in, the echoing chasm, and the dune are placed things, so a Monster passes. |
| D-1120 | 11434, 11702, 11874, 12663, 12909, 13113 |  | No placed thing causes these Checks, so they are not Terrain Checks. A Monster fails an aftershock. |
| D-1121 | 12410 |  | The Sacred Grove tests whoever enters, so a failed Jump stops before it (R-331). A flight that lands in it is tested at the first step on its ground, as an existing audit test expects. |
| D-1122 | 12532, 11521 |  | An Unstable Floor is a hazard for a failed Jump, because that movement would end there. The guano platform is one while somebody else stands on it. |
| D-1123 | 11292, 11500, 11690, 11738, 11751, 13653 |  | What answers only at a moment of the round or the end of an activation is no hazard for a failed Jump: R-331 speaks of whoever enters. |
| D-1124 | 13520 |  | Slippery Terrain keeps its own core rule and is not treated as a placed hazard. |
| D-1125 | 11207, 11289 |  | The Snare and the roots are hazards of a placed thing, so their Checks are Terrain Checks (529, R-333). |
| D-1126 | 11497 |  | The Cryptstrangler's pull is a combatant's ability, so it is no Terrain Check (R-333). Its present kind, Interact Check, is left as it was. |
| D-1127 | 11866, 2257 |  | The Check against the explosion is a Check against poison, so Dwarven Resilience gives Advantage. The old kind, Interact Check, had suppressed that. |
| D-1128 | 11531 |  | Whoever comes down beside the Lodestone by a landing or a fall has become adjacent, and is held then. |
| D-1129 | 913, 915 (R-334) |  | Ice stays a hazard for a jumper who has already made this activation's DEX Check, because falling Prone there would still Slide them. It is no hazard to whoever ignores it. |
| D-1130 | 12289, 529 (R-333) |  | Cutting free is an Interact Check for everybody except a Monster, who passes without a roll because placed ground requires it. |
| D-1131 | 1321, 13012 |  | Somebody is down in a pit when everything under their footprint is pit, or a wall risen in it, and they are on its floor or below the rim. Whoever is above a pit, or partly on its rim, is not. |
| D-1132 | 13052 |  | Nobody is ever down in a pit whose own rule takes whoever falls in, such as the Chasm. Whoever is over it is in the air: a hoverer stays up, and anyone else falls. |
| D-1133 | 5241, 5300 |  | A Sorcery always takes effect. Its Casting Check decides only the Blood Price, and a natural 1 adds Sorcerous Backlash, so the preview shows no chance to cast it. |
| D-1134 | 5277 |  | Monsters fail the Check of a Power without a roll unless they are Immune, so the preview says so in words instead of showing 100%. |
| D-1135 | 17667 to 17671 |  | A preview says only that a face-down token may be a Trap, unless this party has already inspected it. It gives no odds. |
| D-1136 | 17679 |  | After setup, a Monster Entry marker matters only in the horde variants, so it is drawn only there. |
| D-1137 | 11706 |  | The 'Tomb Entrance archway' is an entrance that can be walked through: an open doorway, or the gap (at most 4" between the walls) of a ruin or tomb. On a map with neither, the plate goes on open ground (D-820, revised). |
| D-1138 | 11.5.1 (The allied party fields 1-4 Heroes) |  | A solo campaign may send fewer Heroes than it began with, for each adventure anew. The unattended party uses this. It is legal, but it means that its campaigns are mostly played with one or two Heroes, and not with the three that the book suggests for one player. |
| D-1139 | 11.5.4 (Eligibility: five Components and APL 9-10) |  | The unattended party waits until everybody who goes is Level 10. That is a choice of the player, not a rule. |
| D-1140 | 15875 (no round limit in the Finale) |  | The player treats a Finale without a limit as if 12 rounds were always left, and never withdraws, because leaving is a defeat. |
| D-1141 | 14126, 14794 (R-340) |  | The inert Cursed Colossus is terrain, and no Resting Monster Group. The Swarm clock never chooses it, nothing but its own rule wakes it, and it does not count among the Groups. It therefore does not hold off the loss at the end of Round 8, in line with D-1022 (none is Resting). This is the stricter reading for the party. Once animated, its Group is an ordinary Awake Group. Marked for review. |
| D-1142 | 7612, 8405, 9519, 15883 (R-341) |  | A Monster cannot choose a scenario object with HP, or an inert Monster, as a target. With only an object there, the step is not valid. An Area of Effect aimed at enemies still damages objects in it, and players may attack them as before. Marked for review. |
| D-1143 | 13577, 1355, 7675 | Must the Pale Court Magistrate see their Primary Target from the space to which they teleport? | No. The LOS runs from the space where they stand to the space where they arrive, as for every teleport with a listed LOS requirement (1355), and "nearest" is the plain distance to the Primary Target. So the nearest space can lie behind a wall from that target. If they then see no enemy, they return toward their Guard Point (7675), and do not attack in that activation. The text gives them no choice of a farther space with a better view. |
| D-1144 | 3690, 3837, 17078 (RC532) | "You may reroll one natural 1": is the player asked? | No. A reroll of a 1 is never lower, and the use returns each round, so the game takes it at the first 1. Declining would gain nothing. |
| D-1145 | 7850 (RC532) | Which items affect only a swallowed Hero? | Drinks, and what is applied to an item of their own. Whatever is thrown, fills an area, moves them, or reaches somebody else is refused, and so is a scroll, since they cannot cast. |
| D-1146 | 1237 (RC532) | May a Stunned or Sleeping combatant decide about an optional rule? | Yes, outside their own activation. In it, no. |
| D-1147 | 7749 (RC532) | What does "for that attack only" change for a Monster with a bow? | An enemy between 12" and the range of the bow may be their Primary Target, and they shoot. Their AI Steps and Special Abilities still see only as far as their own ranges. |
| D-1148 | 11111, 14935, 14939 (RC532; RC533 prints the last sentence) | When can an ally revive a Hero, so that the party is not yet defeated? | While somebody of the party stands on the battlefield with an act of their own that restores HP to others, and a Knocked Out Hero who can regain HP lies there, so not one who is Cursed (1937). Range, AP, and NRG are not checked. Once the last round is over, nobody can revive any more. |
| D-1149 | 11645 (RC532) | How is a crossing of the Flood that takes several Moves checked? | One STR Check on entering covers the whole crossing. The earlier failure of one Hero does not spoil the crossing of another. |
| D-1150 | 11625 (RC532) | Does calling into the Chasm wake Monsters? | No. The text describes no noise any more (replaces R-313 there). |
| D-1151 | 1237, 2049 (RC532) | May a Stunned combatant use, outside their own activation, a triggered ability that costs AP? | No. Whatever prints a cost is activated, and those are barred. Free ones still work. |
| D-1152 | 441, 3027 (RC532) | Is the Cleric asked before Miracle Worker lowers a cost? | No. It lowers the first Prayer whose cost it can lower, which saves the same 1 AP whenever it is used, and a Prayer whose cost it cannot lower does not spend it. |
| D-1153 | 772 (RC532; RC533 prints the "within 1"" part) | Whom does "each enemy within X" affect? | Whoever an Aura of that size from the source would reach, be the source a combatant, an object, or a square, so nobody behind Blocking Terrain. "Within 1"" still takes in every adjacent square, diagonal ones too (610). The nearest enemy within X, or a question whether one is there, is a plain distance. So is Storm Shelter's "each ally within 6" of that point" (7154), which says whose damage is reduced and is no effect from a source. |
| D-1154 | 11462, 11718 (RC532) | Oracle Head and Shard: which marker does "if there is none" mean? | One that this party has not looked at yet. A party that knows them all gets the Advantage instead. |
| D-1155 | 11643, 11645 (RC532) | How many STR Checks does one crossing of the flooded tunnel take? | One, however many Moves it needs. |
| D-1156 | 3213, 7854 (RC532) | Does Blood Vortex take 1 HP from a sleeping Monster with Still Form? | No. It makes enemies lose HP, which is neither an attack nor damage, and scenery is an enemy only for those. |
