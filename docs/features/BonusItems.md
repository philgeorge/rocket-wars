# Bonus Items

Status: stage 1 is built, ready to play-test and tune. Stage 2 is an outline. See the [feature index](../Features.md).

Crates hang from balloons in the sky. A shot that touches one on its way past wins what's inside, then carries on along the same path. This replaces two earlier ideas, landscape power-ups and special weapons, as a better weapon is just one kind of bonus.

## Why in the sky

A bonus on the ground costs a player their attack, because the shot explodes there. In the sky, one shot can win a bonus and still hit an opponent, if the player finds an arc that does both. That is the skill. The easy arc often misses the balloon, and going for both risks getting neither.

There is also a race: shots play out in the order players locked in, so the first shot to reach a balloon takes it.

We simulated random games of 2, 4 and 6 players, at default gravity with light wind, to check that this works. For a balloon above the peaks:

| Players | A player can reach it | A player can reach it and damage an opponent with the same shot |
|---|---|---|
| 2 | 98% | 55% |
| 4 | 90% | 57% |
| 6 | 85% | 65% |

With 4 or more players, somebody could nearly always do both.

## Agreed rules

- **How many:** a "Bonus Item Balloons" setting on the first setup page, from 0 (off) to 5, and 3 by default. The game starts with that many.
- **Height:** random, between the highest mountain peak and the top of the visible play area. When the peaks are tall, balloons can also start lower, between mountains, so there is always a reasonable depth of sky. The simulation found lower balloons just as easy to win.
- **Across:** random, between the outermost bases, so a genuine shot can reach them.
- **Contents:** an icon on each balloon always shows what's inside.
- **Drift:** after each round, balloons drift with the wind that round was played in. They stay still during planning and while shots play out.
- **Losing one:** a balloon that drifts into a mountain or out of the play area is gone.
- **Replacing:** a new balloon replaces each one that is won or lost, at the start of the next round. It is never the same kind as the one it replaces, and appears somewhere else, so it can't look as if the old one never went.
- **More than one:** a shot wins every balloon it touches.
- **Automatic:** there is nothing to store or choose. Health, points and damage to others count straight away. A special shot is used on the next shot.
- **Drain opponents:** never destroys anyone, as it always leaves at least 1 health, and earns no points.

To leave more sky, the tallest mountains now reach 70% of the world's height rather than 80%.

## Stage 1

Balloons, the setting for how many, and four bonuses. The amounts are starting points to tune by playing.

| Bonus | Effect | Amount |
|---|---|---|
| Health | Repairs some of your damage, up to full health. | 25 |
| Points | Extra points straight away, the same as for destroying someone. | 25 |
| Drain opponents | Takes health from every other player still in the game. | 10 each |
| Heavy shot | Your next shot does more damage, with a bigger explosion and crater. It flies the same way, so aiming doesn't change. | 1.5 times |

A bonus that would be no use gives **10 points** instead:

- **In the last round**, a heavy shot has no next shot to load for. As that round starts, any heavy shot balloons still in the sky change to a small star, worth 10 points, and no new ones appear. Stage 2 bonuses that are used in a later round should do the same.
- **At full health**, a health balloon gives the 10 points. It can't change in advance, as it depends on who wins it.

Each kind is equally likely, apart from never replacing a balloon with the same kind. CPU players don't aim for balloons in this stage, but win any their shots touch.

### Rules to build to

- **Touching:** the missile's path passes within 30px of the balloon's centre, which makes it slightly bigger than a base. Explosions don't count, only the missile.
- **Who wins:** if two shots would touch the same balloon, the player who locked in first gets it.
- **Order within a shot:** the bonus counts when the balloon is touched, before the shot lands. So health won mid-flight is there before any damage the shot does to its own player.
- **Order within a round:** everything one shot does, bonuses included, counts before the next shot is worked out, as now.
- **Heavy shot:** loads for the next shot the player fires, never the one that won it. Teleporting or missing a round keeps it. Winning more gives more heavy shots, one per shot fired.
- **Heavy damage:** direct hits, blasts and the points for them are all 1.5 times. A direct hit then does at most 75, so nobody at full health is destroyed by one hit. Falls aren't multiplied, but the bigger crater can make them longer.
- **Players destroyed earlier in the round:** their shot still wins points and still damages others, but health and heavy shots are lost.
- **Starting positions:** at least 160px from the top, to stay clear of the panels. At most 60px above the highest peak, or 360px from the top if that is lower down the screen. At least 80px above the ground below them and 120px from each other. Replacements also keep 300px from balloons that have just gone, if there is room between the bases. If no spot fits after 50 tries, the best one found is used.
- **Drift:** 4px for each unit of wind, sideways only. Light wind moves a balloon about 60px a round, and the strongest wind 400px.
- **Lost:** when the balloon's centre leaves the world, or comes within 40px of the ground.

### What the simulation says

We ran 450 games between CPU players with 3 balloons and these rules:

| Players | Balloons won per round, by luck | Chance for each shot |
|---|---|---|
| 2 | 0.40 | 20% |
| 4 | 0.36 | 9% |
| 6 | 0.40 | 7% |

So roughly one balloon goes every two or three rounds without anyone aiming for it, which leaves plenty for a player who tries. With wind variation at the default 30%, drifting costs a balloon about once in 30 rounds, and at 100% about once in 6.

Two shots touched the same balloon in 4% of wins. In about a fifth of those, the later shot would seem to get there first on screen, because launches overlap. See "Playing it back" below.

### On screen

- **Balloon:** cream, a colour no player uses, with the bonus's icon on it and a small crate below. The icons are a red heart (health), a gold star (points, smaller for 10 points), a purple lightning bolt (drain opponents) and a black bomb (heavy shot). It bobs slightly, just for show: shots are checked against its true position.
- **Won:** the balloon pops, and text such as "+25 health" floats up from it, green for something good for the winner and red for draining opponents. Draining also shows the usual damage number over each base.
- **Drift:** balloons glide to their new places as planning starts. New ones rise into view, and lost ones fade out.
- **Lean:** balloons lean downwind with the crate trailing behind, more in stronger wind. This shows the current wind, which affects shots, where the drift follows the wind of the round just played. Moving balloons during planning or playback was considered and left out: when a shot launches in the playback depends on everyone else's, so nobody could judge where a moving balloon would be.
- **Heavy shot loaded:** the FIRE button says HEAVY instead. The missile and its trail are drawn bigger, which leaves room for a cluster shot to look like several missiles in stage 2.
- **Round summary:** a line such as "Pat won +25 health", after the lines for hits on opponents. Draining is one line, not listed as separate hits. The three-line limit stays, and lines about the human are still kept first.
- **Game Controls page:** has a line about shooting through balloons.
- **Before round 1:** the camera sweeps the landscape, so players see where the balloons are before the planning clock starts.
- **In the replay:** the camera is always on the human's shot as it wins a balloon, zoomed in so that high balloons aren't behind the panels, and in slow motion. Nothing else lands around then. It shows other players' pickups only when nothing else is going on and they are close by. `src/replayPlan.js` decides all of this.

### How it works

- The rules are in `src/core/bonusItems.js`. `rounds.js` moves and replaces balloons in `startRound`, before the wind changes, and gives out bonuses in `resolveRound`.
- `src/balloons.js` draws the balloons, and `src/bonusIcons.js` their icons.
- Balloons don't slow or turn a missile, so flight and CPU aiming don't change.
- **Bonuses happen mid-flight.** Each `bonus` event has the `step` along the shot's path where it shows.
- **A later shot could seem to reach a balloon first,** as launches overlap on screen. Shots record balloons they passed that had already been won (`missedBalloons`), and playback launches them late enough to arrive after the pop.
- **Health is shown as changes,** added and subtracted as they appear, because overlapping shots can show in a different order from the one they were worked out in.

### To watch when play-testing

- **Finding balloons on a phone:** the screen shows only part of the world, so some balloons are out of view until you scroll. The sweep before round 1 helps, but later rounds don't have one. If they still get missed, arrows at the screen edge could point to them.
- **Whether 25 points is worth it** beside a typical hit.
- **Whether luck gives CPU players too many**, or too few to feel like a race before stage 2.

## Stage 2

Built next, before sound effects.

- **CPU players go after balloons**, and better ones try more. Low levels still win them only by luck, while higher levels increasingly look for a shot that wins one and still hits their target.
- **More bonuses**, to choose from:

| Bonus | Effect |
|---|---|
| Shield | Absorbs the next hit. |
| Cluster shot | Your next shot splits in flight. Loads like a heavy shot, and the button says CLUSTER. |
| Free teleport | Teleport and fire in the same round. The teleport button says FREE TELEPORT, over two lines. This changes how a round is planned. |
| Move an opponent | Teleports another player between rounds. |
| Double points | On your next hit. |

Doubling the planning time was considered and left out: planning ends when the human fires, and it does nothing for CPU players.
