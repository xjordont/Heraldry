# RC530 figure check: figures to redraw or relabel

**Status:** review only, 2026-12-27. No figure, caption, or manuscript change was made. Owner request: Claude project thread, 2026-12-27 ("Add to branch"). Exported from the Claude Doc "Heraldry RC530: figures to update" (revision 6). Figure ids are registry ids (`figures/out/FIG-NN.svg`). Patch ids are those in `editorial/history/RC530.json`.

## Summary

17 of the 72 figures in sections RC530 rewords need work before the next book build: 3 redraws and 14 label or caption changes. The other 55 still match the new text.

- **72 is right.** The repo’s figure dependency check (config/figure\_dependencies.json) gives a changed source hash for exactly 72 of the 77 figures between RC529 and RC530 (branch rc530-rules-clarifications, commit ed11e0e).
- **Most changes are wording.** None of the redraws moves a whole layout: one map fill, one map passage length, and one panel that gains a box.
- **Figure ids** are the registry ids used in the repo (figures/out/FIG-NN.svg). Printed figure numbers in the book can differ, since the composer numbers them in reading order.
- Nothing in the manuscript, the figures or the game build was changed, and nothing was merged.

## Figures that need work

Redraws come first, then label and caption changes in figure order. Patch ids are the RC530 patch ids in editorial/history/RC530.json.

| Figure | Section | Fix | What no longer matches | What it should show | Patch |
| --- | --- | --- | --- | --- | --- |
| FIG-77 Stacking and precedence | 7.4 | Redraw | 7.4 now has nine bullets. The caption says “The eight stacking and precedence rules”, circled 5 to 8 are off by one, and the new AV rule is missing. | Add a new circled 5 in panel A: “AV bonuses from equipped locations add together into one item bonus. A consumable’s AV bonus replaces that total if it is higher.” Renumber 6 to 9, caption “nine”. Add the tie-break to the illegal-space box: the controller chooses among equally near spaces; a Monster uses Random Determination. | B-20, E-22 |
| FIG-28 Ashlands 2, The Guardian’s Test | 10.4 | Redraw (fill only) | The Gateway’s archway is drawn as an open gap, matching RC529’s “archway of Open Terrain”. | Draw the archway as Blocking at setup: “an archway of Blocking Terrain in its centre. The archway becomes Open Terrain when the Gateway opens.” A short note to that effect would help. Positions stay. | H-13 |
| FIG-37 Undermarches 5, The Shadowed Under Passage | 10.4 | Redraw (your call) | The winding passage runs about 45" along its centre line. RC530 now says “about 36” long” (RC529 said 18"). | Cut the two side jogs from about 8" to 3" or 4" to bring it near 37", and move the Fonts, the Heart and Group 2 with it. Drop the logged ambiguity that quotes “about 18””. | H-12 |
| FIG-09 Forced movement and Collision | 4.4.6 | Relabel | Caption: “stops at the last legal position”. Panel B: “The target stops at the last legal position and suffers a Collision”. RC530 deleted the move-as-far-as-possible rule. | “The controller of the effect chooses the distance, up to the listed maximum, and each square.” Collision happens when terrain or a combatant stops the target before that distance is spent. The ledge panel stays. | C-12 |
| FIG-10 Monster Group wake-up | 9.4 | Relabel | Trigger 2 covers only an enemy who “enters” LOS within 12". | Add the new check: “At the start of the Monster Phase, also wake each Resting group that has a visible enemy in its LOS within 12”.” | A-20 |
| FIG-11 Standard Monster AI Script | 9.5 C | Relabel | Step 3 allows an attack without Engagement only against a Knocked Out target. | Add the second case: a standing Primary Target already within melee distance that no legal route lets the Monster Engage. | REACH-01 |
| FIG-12 Primary Target and Blocked Route | 9.5 F | Relabel | Footer item (3): “from which the Monster can attack or threaten the target”. | “from which they can attack the target. If the target is not Knocked Out, that position must leave the Monster Engaged with the target.” Panel C’s geometry already fits. | A-10 |
| FIG-13 Party deployment I | 10.4 | Relabel (footnote) | The footnote lists The Mire 6 among scenarios with no stated depth. | List “The Mire 3 and 5” only. Mire 6 now says “within 6” of their edge and more than 6" from the Sinkhole Pool”. | G-35 |
| FIG-15 The Chasm Crossing | 10.4 | Relabel | Panel C step 6: “Any carried items, including the Survey Map, fall into the Chasm and are lost.” | “Carried objectives, including the Survey Map, scenario rewards, and unbanked rewards that combatant holds fall into the Chasm and are lost. Equipment is not lost.” Add: a Knocked Out Hero instead marks 1 Wound, with no Injuries Roll, and is removed as Defeated. | D-45, G-15 |
| FIG-18 Learn to Play setup | A.11 | Relabel | The inset puts each wolf exactly 2" from the Satchel, with a stated-distance tick. | Each wolf is “within 2” of the Dispatch Satchel” to its side, “outside the centre ruin”. Use the within ring, or mark the positions as one legal arrangement. The Round 1 arithmetic stays. | H-11 |
| FIG-56 The Mire 6, The Serpent’s Sunken Hoard | 10.4 | Relabel and caption | Zone labels read “6” default”; the caption calls 6" “the 10.1 default” and says “outside the Sinkhole area”. | Drop “default” and rewrite the caption: within 6" of opposite short edges and more than 6" from the Sinkhole Pool. The drawn zones already comply. | G-35 |
| FIG-57 10.1 template | 10.1 | Relabel | The note “No general battlefield-edge or deployment-zone clearance band applies” now contradicts step 9. Step 7 leaves out Secondary Objective terrain. | Step 9: alternately placed Groups “must be at least 8” from every deployment zone”; limit the no-clearance note to terrain. Step 7: “the terrain the scenario and each Secondary Objective require”. Optional: the Roll-off loser places first (step 8). | D-58, H-28, D-57 |
| FIG-63 Concealment and Hidden | 2.8.5 | Relabel | Card 3: “Ordinary end conditions in 5.9 do not trigger this.” | “Spot, Search, and any other rule that names Hidden or Invisible and ends it trigger this restriction; the other end conditions in 5.9 do not.” | C-31 |
| FIG-65 Initiative Phase | 3.2 | Relabel | Third tie-breaker: “Roll off again.” | “Both sides roll Initiative again.” | E-09 |
| FIG-67 Timing and simultaneous effects | 3.6 | Relabel | Step 4: “Terrain, weather, hazard, and scenario effects in the order listed by the relevant rule.” | “Terrain effects, then weather, then hazards, then scenario effects. Effects from one rule resolve in the order that rule lists them.” Worth adding: an effect belongs to the side or Group of the combatant it is on, and is checked before it resolves. | C-37, C-36 |
| FIG-68 Reactions | 4.5 | Relabel | Box 3 reads as if anyone may declare at any point before the roll. | Add: “Each side, in 3.6 order, declares all its Reactions to the source before the next side declares, and cannot add one after its turn has passed.” | C-01 |
| FIG-70 Push and Trip | 5.6 | Relabel | Trip: “Already Prone: no additional effect”. Push shows a fixed 2". | Trip: “Already Prone or cannot be made Prone: a successful Trip has no effect unless a rule says otherwise.” Push: “up to 2””, the pusher choosing the distance (4.4.6). | E-13, C-12 |

## Calls for you

- **Reach of the new 8" Group rule (D-58, step 9).** I read “Normal alternating scenario placement follows step 8, and each Group must be at least 8” from every deployment zone” as covering only Groups placed that way, which matches ruling R-264 (“Alternating Group placement”). Only Undermarches 4 Group 2 uses that phrase, and FIG-36 draws it 20" from both zones, so the maps are fine. Read as covering every Group, about 25 maps would break, for example FIG-23 (Groups 2.5" from a zone) and FIG-37 (0.9"). If you want the narrow reading beyond doubt, the sentence could open “In normal alternating scenario placement, each Group...”. That last wording is my suggestion, not a ruling.
- **FIG-37 passage length.** “About 36” long” leaves slack, the map prints no length, and a winding passage can’t run exactly 36" edge to edge. Keeping the drawing is defensible; shortening the jogs is the closer match.
- **FIG-70 Push distance.** 5.6.1’s own line “Push the target 2” directly away from you” is unchanged. The change comes from 4.4.6, which now lets the pusher choose up to the maximum. Relabelling to “up to 2”” is the consistent choice, but the figure copies 5.6.1 word for word today.

### Optional additions

These figures are not wrong, but RC530 adds a rule a reader might expect to see in them.

- **FIG-06 Reflex Attack:** a Monster’s AI movement now counts as a Move for the trigger (A-01). The drawn example is party against party.
- **FIG-08 shared rolls, panel E:** a helping modifier applies only if it holds for every target; a hindering one, Cover included, applies if it holds for any target (B-02).
- **FIG-11 step 1:** a “full Speed toward” AI Step is valid only if its attack can then be made (D-34).
- **FIG-60:** a limited-use benefit written without “may” is not optional (C-16).
- **FIG-64:** different rules may each reroll the same roll once, and each new result replaces the last (C-08).
- **FIG-68 panels B and D:** a \[0 AP\] effect used in response to a trigger is a Reaction (B-04); commit-only-if-damaged Reactions (C-14).
- **FIG-71 Agile:** the trait now covers another weapon from the same entry (A-11), but the 5.7 sentence the footer copies is unchanged.

### Notes behind the figures that are now out of date

These are not printed, but the figure review will trip on them: the ambiguity or setup notes for FIG-13, FIG-35 (“erupts from a wall section”), FIG-36 (who places Group 2, now settled), FIG-37 (“about 18””), FIG-56 (“6” depth applies because the scenario states none”), FIG-65 and FIG-77. If FIG-57 or a map gains a glyph for the 8" Group band, FIG-20’s key needs a matching swatch.

### Already wrong in RC529

- FIG-09 panel B lists Impassable Terrain and another combatant as stoppers, but not Blocking Terrain.
- FIG-18’s board wolves sit west, east, south-west and south-east of the Satchel, so none is north as A.11 places them.
- FIG-62’s Terrain Check card leaves out “even if that effect creates or alters terrain”.
- FIG-68 panel B leaves “misses” out of the list after “pay their costs immediately”.

## Figures that still match

55 of the 72 need nothing. In each, the RC530 changes in its sections touch rules the figure doesn’t draw, or leave the drawn wording, numbers and order the same.

| Figures | Why they still hold |
| --- | --- |
| FIG-01 to FIG-05, FIG-07, FIG-08 (core rules diagrams) | The new Reaction, shared-roll, measurement and size wording isn’t drawn. FIG-03’s damage examples give the same totals under the new shield AV order (C-38). FIG-08’s 7-square line still fits the new centreline rule (C-26). |
| FIG-06 Engagement and Reflex Attack | The example is party against party, so the new Monster AI trigger (A-01) doesn’t change it. See the optional additions. |
| FIG-14, FIG-16, FIG-17, FIG-19, FIG-20 (setup, campaign, Basic Mode, map key) | The deployment, Warden, Town checklist and Basic Mode wording they draw is unchanged. FIG-20’s chasm glyph still holds, since a pit stays Impassable with no Cover. |
| 33 deployment maps: FIG-21 to FIG-27, FIG-29 to FIG-36, FIG-38 to FIG-55 | No map prints “Boss Deployment” (now “Monster Deployment”), draws Secondary Objective terrain, or shows who places first. Each scenario’s own changes are to rules text, not to placement, distances or edges. |
| FIG-58, FIG-60, FIG-62, FIG-64, FIG-66, FIG-69, FIG-71, FIG-75, FIG-76 (section-end figures) | Their new sentences add cases the figures don’t show; the quoted lines are unchanged. FIG-60, FIG-64 and FIG-71 have optional additions above. |

The five figures outside the 72 (FIG-59, FIG-61, FIG-72, FIG-73, FIG-74) have no RC530 change in their sections. I gave them a quick check anyway, and they still match.

## How the check was done

Each figure was compared against every RC530 patch that lands in its own source sections, plus any patch elsewhere that removes words the figure prints. For the maps, that meant the scenario’s own lines plus the shared setup, measurement and terrain rules.

- **What was read:** each figure’s drawing (rendered from its SVG), every visible label, its printed caption, and the RC530 text around each patch.
- **Rendering limit:** the renders used a stand-in font, so some text looked clipped or overlapped. Labels were checked against the SVG text, not the picture. The real check is the next book render.
- **Source:** branch rc530-rules-clarifications at commit ed11e0e, 430 patches (editorial/history/RC530.json), against RC529.

## Addendum, 27 December: maps touched by the game build follow-ups

RC530 then gained 59 more patches from the game build's printed oddities and design notes (ids ODD-, GA-, GB-, GC-). These change scenario text that a deployment map may draw. Check each map against its new text:

- **The Chasm Crossing (FIG-15):** the Chest alcoves are rock and the rest of the board is Open Terrain (ODD-b-01); a combatant with no Ledge space goes Prone beside the Chasm (GA-06).
- **The Quake:** each Collapsed Tunnel edge is a 1" strip of Blocking Terrain until opened, and no other edge is an Exit (ODD-b-02).
- **The Shadowed Under Passage (FIG-37):** Party A's edge no longer depends on the Heart (ODD-b-05).
- **Frozen Laboratory:** the buildings have Blocking walls, open doorways, and Open floors (ODD-b-06).
- **Obsidian Dais (Sun-Drowned 6):** the Dais is 6"×6" and 2" high (ODD-b-10).
- **The Mire 1:** Group 2 starts in Shallow Water outside the mound (ODD-b-11).
- **The Bandit's Toll:** the Barricade is as long as the Trail is wide, and the Monsters deploy on Wagon 2's side (ODD-a-21, ODD-a-22).
- **The Fallen Observatory:** Unstable Floor sections are 2"×2" (ODD-a-23).
- **The Whispering Grove:** Group 1 starts near one Standing Stone (ODD-a-20).
- **Courier's Strongbox (B.6) and the Chest Hunt Finale:** "midline" is the line halfway between the deployment edges (ODD-b-16, ODD-c-01).
- **The Shifting Sands of Time:** the game build reports that the figure draws the Unstable Ground zones 8" to 9" from the Ruin, while the text puts them within 3" ("near"). Redraw the zones.
