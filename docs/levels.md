# Level ideas

One sentence per level, written before the level was built. No two levels may share one.

New pieces come alone: an intro level offers only belts and the new piece. If it needs another machine, that machine is already bolted to the floor.

"Pieces" counts the smart layout, belts included. "Difficulty" is a guess from 1 to 5 by the person who built the levels, not a measurement.

## Hall 1: Machine hall (bottleneck and parallel machines)

| # | Level | New piece | The idea | Pieces | Difficulty |
|---|-------|-----------|----------|--------|------------|
| 1 | Warm-up | press | A machine needs a fixed time for each part, and that sets the pace of the whole line. | 4 | 1 |
| 2 | Wet paint | painter | A machine that is too slow gets a twin beside it. | 7 | 1 |
| 3 | Mind the gap | robot arm | An arm can reach across the aisle, and the short way over is not the straight one. | 6 | 1 |
| 4 | Take turns | | A belt cannot split, but an arm can take every other part off a passing belt. | 7 | 2 |
| 5 | Next in line | | Speed up the slowest step, and the next slowest takes its place. | 8 | 2 |

## Hall 2: Assembly hall (balancing and buffers)

| # | Level | New piece | The idea | Pieces | Difficulty |
|---|-------|-----------|----------|--------|------------|
| 6 | Coffee break | buffer | Parts saved while they come, in front of the first machine that cannot keep up, bridge the pause. | 5 | 2 |
| 7 | Put a lid on it | assembler | The same sheet can become the box or its lid, so one source feeds both halves. | 8 | 2 |
| 8 | Tight budget | | Change the order of the steps, and one fast machine can serve two slow ones. | 8 | 3 |
| 9 | Truck's away | | Where a machine stands decides where parts can wait, and only what waits at the dock gets on the truck. | 5 | 3 |
| 10 | One coat | | Join first and paint after, and one coat covers both halves. | 7 | 3 |

## Hall 3: Test hall (quality and sorting)

| # | Level | New piece | The idea | Pieces | Difficulty |
|---|-------|-----------|----------|--------|------------|
| 11 | Cracked | scanner | Bring the line to the scrap bin instead of building a line for the scrap. | 9 | 3 |
| 12 | Skip the queue | sorter | Parts that need no work can go around the busy machine. | 8 | 3 |
| 13 | Look before you paint | | Check before the slow machine, so it never wastes time on scrap. | 6 | 4 |
| 14 | Round again | | A part that failed can go back through the same machine. | 8 | 4 |
| 15 | Two for one | | Two products can share one machine if you sort them again afterwards. | 10 | 5 |

## Hall 4: Repair hall (planned stops)

Every stop is on the plan before the run: which machine, how long, how often, when first. Several machines of one kind are numbered from the top left, and their stops are shifted.

| # | Level | New piece | The idea | Pieces | Difficulty |
|---|-------|-----------|----------|--------|------------|
| 16 | Work ahead | | What a fast machine makes before its stop keeps the slow one behind it busy. | 3 | 3 |
| 17 | Stand-in | | Two machines that never rest together are one machine that never rests. | 8 | 3 |
| 18 | Catch up | | If the machine is faster than its supply, let the work wait in front of it and it catches up. | 4 | 3 |
| 19 | Rest together | | Two machines in a row should rest at the same time, so the line stops once and not twice. | 8 | 4 |
| 20 | One for two | | One spare machine can cover two lines, if both can reach it. | 17 | 5 |

## Decisions added in Phase 3

The first versions of these levels could be solved by trying spots at random.

- Level 3: two crossings. The straight one is two tiles wide and takes the arm twice as long, which is too slow. The narrow one costs a detour.
- Level 6: a painter waits behind the press. The obvious place for the buffer is in front of the painter, because that is the machine that waits. It changes nothing there: the press cannot make boxes fast enough during the short rush. The sheets have to be saved in front of the press.
- Level 9: the truck stays only 5 seconds. Sliding the press alone never gets past half of the order. Of the 25 straight lines with one press and at most one buffer, only one meets it.
- Level 12: the second layout no longer takes the same bypass by a longer road. It brings an old press in the far corner back to work, which is cheaper in money and costs more floor.
- Level 13: the cracked boxes no longer come exactly every third time. A source feeds its sides in turn, so three belts used to sort them without a scanner. The search found it.

## Decisions added in Phase 4

Levels 1 to 5 were gone through as a stranger who reads nothing. These were the three worst places to get stuck.

- Level 2: a second painter behind the first one looks like the right idea and changes nothing. The game used to say that both were busy all the time. That was true and misleading, because the second one only painted blue boxes again. Now it says so. This counts for presses too, in every level.
- Level 2: nobody can guess that the source hands out parts on every side. After a failed run its free sides light up until one of them is used.
- All levels: with a complete line on the floor, the display still asked to connect the source to the dock. Now it says what to do next.

## Rejected

- "Put a buffer behind the machine when the dock pauses." Too close to level 6. Level 9 teaches the position of the machine instead, and the buffer is only its more expensive answer.
- "One belt can bring both halves, as long as they take turns." First plan for level 7. It gives no advantage: an assembler fits exactly where two belts would merge.
- "Split two colours as late as possible." Too close to level 15, which merges and splits around a shared machine.
- "Check the lids before joining, or one cracked lid spoils a whole crate." Same thought as level 13.
- "A gap travels down the line and costs nothing if it arrives while the next machine rests." First plan for level 19. Over 700 timetables, the best spot won by one box at most, and sliding the press around found it.
- "Speed up only the branch the assembler waits for." Same thought as level 5.
