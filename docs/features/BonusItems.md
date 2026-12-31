# Bonus Items

Status: all three stages are built, with stage 3 ready to play-test and tune. See the [feature index](../Features.md).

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

- **How many:** a "Bonus Item Balloons" setting on the first setup page, from 0 (off) to 8, and 3 by default. The game starts with that many.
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
| Points | Extra points straight away. | 20 |
| Drain opponents | Takes health from every other player still in the game. | 10 each |
| Heavy shot | Your next shot does more damage, with a bigger explosion and crater. It flies the same way, so aiming doesn't change. | 1.5 times |

A bonus that would be no use gives **10 points** instead:

- **In the last round**, a heavy shot has no next shot to load for. As that round starts, any heavy shot balloons still in the sky change to a small star, worth 10 points, and no new ones appear. The same goes for the stage 2 bonuses that are used later.
- **At full health**, a health balloon gives the 10 points. It can't change in advance, as it depends on who wins it.

Each kind is equally likely, apart from never replacing a balloon with the same kind. CPU players don't aim for balloons, but win any their shots touch.

### Rules to build to

- **Touching:** the missile's path passes within 30px of the balloon's centre, which makes it slightly bigger than a base. Explosions don't count, only the missile.
- **Who wins:** if two shots would touch the same balloon, the player who locked in first gets it.
- **Order within a shot:** the bonus counts when the balloon is touched, before the shot lands. So health won mid-flight is there before any damage the shot does to its own player.
- **Order within a round:** everything one shot does, bonuses included, counts before the next shot is worked out, as now.
- **Heavy shot:** loads for the next shot the player fires, never the one that won it. Teleporting or missing a round keeps it. Winning more gives more heavy shots, one per shot fired.
- **Heavy damage:** direct hits, blasts and the points for them are all 1.5 times. A direct hit then does at most 53, so nobody at full health is destroyed by one hit. Falls aren't multiplied, but the bigger crater can make them longer.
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
- **Won:** the balloon pops, and text such as "+25 health" floats up from it, green for something good for the winner and red for draining opponents. Draining also shows the usual damage number over each base. The text stays on screen as the camera follows the missile, so a fast shot doesn't leave it behind.
- **Drift:** balloons glide to their new places as planning starts. New ones rise into view, and lost ones fade out.
- **Lean:** balloons lean downwind with the crate trailing behind, more in stronger wind. This shows the current wind, which affects shots, where the drift follows the wind of the round just played. Moving balloons during planning or playback was considered and left out: when a shot launches in the playback depends on everyone else's, so nobody could judge where a moving balloon would be.
- **Heavy shot loaded:** the FIRE button says HEAVY instead. The missile and its trail are drawn bigger, which leaves room for a cluster shot to look like several missiles in stage 2.
- **Round summary:** a line such as "Pat won +25 health", after the lines for hits on opponents. Draining is one line, not listed as separate hits. The three-line limit stays, and lines about the human are still kept first.
- **[How to Play pages](HowToPlay.md):** the Bonuses tab shows every balloon and what it does.
- **Before round 1:** the camera sweeps the landscape, so players see where the balloons are before the planning clock starts.
- **In the replay:** the camera is always on the human's shot as it wins a balloon, zoomed in so that high balloons aren't behind the panels. Nothing else lands around then. Hits you score from get the same treatment. It shows other players' pickups only when nothing else is going on and they are close by. `src/replayPlan.js` decides all of this.

### How it works

- The rules are in `src/core/bonusItems.js`. `rounds.js` moves and replaces balloons in `startRound`, before the wind changes, and gives out bonuses in `resolveRound`.
- `src/balloons.js` draws the balloons, and `src/bonusIcons.js` their icons.
- Balloons don't slow or turn a missile, so flight and CPU aiming don't change.
- **Bonuses happen mid-flight.** Each `bonus` event has the `step` along the shot's path where it shows.
- **A later shot could seem to reach a balloon first,** as launches overlap on screen. Shots record balloons they passed that had already been won (`missedBalloons`), and playback launches them late enough to arrive after the pop.
- **Health is shown as changes,** added and subtracted as they appear, because overlapping shots can show in a different order from the one they were worked out in.

### To watch when play-testing

- **Finding balloons on a phone:** the screen shows only part of the world, so some balloons are out of view until you scroll. The sweep before round 1 helps, but later rounds don't have one. If they still get missed, arrows at the screen edge could point to them.
- **Whether 20 points is worth it** beside a typical hit. It was 25, which was too generous once destroying an opponent came down to 15.
- **Whether luck gives CPU players too many**, or too few to feel like a race.

## Stage 2

Built, in the four parts below. The game is heading for online multiplayer, so these are designed for people playing each other. CPU players win them by luck, as in stage 1, and don't get any cleverer.

### 1. How often each kind appears

Each kind has a weight, set in one table in `src/core/bonusItems.js` so it is easy to tune.

| Kinds | Weight |
|---|---|
| Heavy shot, points | 4 |
| Health, drain opponents, cluster shot, free teleport | 2 |
| Two shots, teleport the leader | 1 |

How likely a game is to show at least one balloon of a kind depends mostly on its length, as only balloons that are won or lost get replaced. From simulated games of 4 CPU players with 3 balloons, so these are approximate:

| Rounds | Balloons seen | Won | Heavy shot or points | Health, drain, cluster or free teleport | Two shots or teleport the leader |
|---|---|---|---|---|---|
| 3 | 4 | 1.4 | 60% each | 40% each | 20% each |
| 6 | 5 | 2.5 | 75% each | 45% each | 25% each |
| 10 | 7 | 4 | 75% each | 60% each | 30% each |
| 20 | 10 | 6 | 90% each | 65% each | 50% each |

- Health falls from 25% of balloons in stage 1 to about 11%. Check that in play-testing.

### 2. Cluster shot

- Loads for the next shot, like a heavy shot, and the button says CLUSTER.
- The missile splits into three at the top of its arc. The middle one carries on along the normal path, so aiming doesn't change. The others spread to either side, landing about 70px away. A shot that never climbs splits after half a second, and one that lands before it can split hits as a single normal shot.
- Each has 80% of the usual damage, explosion and crater. It is more forgiving of a near miss than a normal shot, where a heavy shot rewards accuracy.
- We compared at least 3,000 shots by CPU players for each setting, each fired as every kind. At the 60% first planned, a cluster shot did no more damage overall than a normal one, so it was raised:

| | Normal | Cluster at 60% | Cluster at 80% | Heavy |
|---|---|---|---|---|
| Damage per shot, levels 1 to 3 | 3.5 | 3.9 | 6.3 | 6.9 |
| Damage per shot, levels 4 and 5 | 8.8 | 8.6 | 13.7 | 16.1 |
| Shots that hurt somebody, levels 4 and 5 | 53% | 63% | 68% | 66% |

- Each of the three can win balloons.
- **Several special shots loaded:** they are used one per shot, in the order they were won. The button shows the next one.

### 3. Teleport the leader

- Can happen to anyone, including the human: a CPU can win this by luck now, and other people will win it once the game is online.
- Moves the player with the most points, leaving out whoever won the bonus, to a random free base at least 15 slots (600px) away. If several are level, one of them is picked at random.
- It happens after the round's results and before the next round's planning starts, so everyone aims at the new position. The leader is worked out then, from the scores at the end of the round, and has to be still in the game.
- The camera shows the move after the round summary, then goes to the player's own base before the planning clock starts, so being moved costs no planning time.
- The messages depend on who is watching: "Teleported by Pat!" floats over a base that isn't yours, and "Pat teleported you!" over your own. Working that out from the viewer, rather than assuming the human is player 1, means it carries over to multiplayer.
- The rule itself is one event from `src/core`, holding who won it, who moved and where to, so a server can decide it and every player sees the same move.
- Landing does no damage. The new base is chosen at random, so it can turn out better or worse. Without a minimum distance, about 1 move in 6 was 10 slots or fewer, which could look as if nothing had happened.
- If two are won in one round, the second moves the leader again, or the next player if it was the leader who won it.
- A CPU that is moved forgets its aim corrections and starts finding its range again, as a person would have to.

### 4. Double points

Replaced by two shots in stage 3, and no longer in the game. How it worked:

- The next shot that damages an opponent scores double, including any points for destroying them. Misses don't use it up.
- It works with any kind of shot. The action panel shows "×2" while it is waiting.

### Shared changes

- **Last round:** cluster shot, free teleport, two shots and teleport the leader change to small stars, as heavy shots do, because none of them does anything until a later shot or round. New balloons are then only points, health or drain opponents.
- **Icons and messages when won:**

| Kind | Icon | Message at the balloon | Round summary |
|---|---|---|---|
| Cluster shot | Three black balls | Cluster shot loaded | Pat won a cluster shot |
| Teleport the leader | A blue crown over a two-way arrow | Teleport the leader (in red, like drain opponents) | Pat teleported Hal |
| Two shots | A green ×2 | Two shots loaded | Pat won two shots |
| Free teleport | A blue base with an arrow curving over from it | Free teleport loaded | Pat won a free teleport |

### Left out

- **CPU players aiming for balloons:** they are there to make up the numbers. If anything changes, it will be how well each level aims.
- **Shield:** health already does a similar job.
- **Moving an opponent of your choice:** replaced by teleport the leader, which needs no choosing and helps close up a game.
- **Doubling the planning time:** planning ends when the human fires, and it does nothing for CPU players.

## Stage 3: more than one action in a round

Built. Two bonuses that let a player do more in one round, on the same groundwork.

### 1. A list of actions for each player

- `lockedActions` holds a list for each player, in the order they chose them. Planning ends when they have nothing left to do, which `actionsLeft` in `src/core/rounds.js` works out from the list and their bonuses.
- Each shot keeps the base it was aimed from (`fromSlot`), so moving afterwards doesn't change it.
- The order of play stays the same: every teleport first, then every shot in the order it was locked in.

### 2. Two shots

- **Replaces double points.** Two shots gives the player something to decide, where double points only waits for their next hit, and the payoff is easier to see. Swapping them also keeps the number of kinds down, so the others don't get rarer.
- **Takes over the ×2 icon**, and the ×2 badge on the FIRE button, where it now means "fire twice". The message when won is "Two shots loaded".
- Loads for the next round. The player aims and fires, then aims and fires again, and both shots play out in the replay.
- **Both are planned without seeing where the first one lands**, unlike firing in two rounds. That makes it good for two different targets, for a target and a balloon, or for covering a doubtful aim with two attempts.
- After the first shot, its aim stays on screen as a faint line and the aim carries over, so a small adjustment is quick. The button says which shot is next, such as "FIRE 1 OF 2", over two lines. A second press within 0.4 seconds is ignored, so a double tap doesn't fire both.
- Each shot takes its own place in the firing order, so somebody else's shot can land between them.
- If time runs out after the first shot, the second fires with the aim showing, as long as the player has changed it since. Otherwise only the first is fired.
- **Use it or lose it:** firing the first shot uses up the bonus, so a second shot that isn't fired doesn't carry over to the next round.
- **With other bonuses:** each shot uses the next special shot loaded, so a heavy and a cluster can both go in one round. A special shot won by the first can't be used by the second.
- A round where the player doesn't fire at all, because they teleport or run out of time, keeps the two shots for a later round, as with other special shots.
- CPU players can win it, but never use it.
- **How often:** weight 1, taking double points' place. Two full shots can do twice the damage of one, more than a heavy shot's 1.5 times.
- **Replay length:** each one adds a shot to the replay, so check that it doesn't drag.
- It changes to a small star in the last round.

### 3. Free teleport

- The TELEPORT button says FREE TELEPORT, over two lines. Using it doesn't end the player's planning: they choose a new base, then aim and fire from there in the same round. Their base moves straight away and the ground there is levelled, with a faint base left where it was.
- As with other teleports, the move happens before any shots. Consider if it's possible to allow "FIRE" and "TELEPORT" in either order within the planning time?
  - Yes, either order works. A player who fires and then teleports has moved by the time any shots land, and their own shot still leaves from the old base. The faint base stays there in the replay until the shot has gone.
  - After firing, the button says DONE, to finish and keep the free teleport for a later round. If time runs out, it is kept as well.
  - An aim set before moving only fires on running out of time if the player adjusts it at the new base.
- If someone else takes the selected spot first, the landscape should be updated immediately and the player can choose another spot. This should only be an issue in future multiplayer online games since CPU players never teleport.
  - **To build with multiplayer**, as it can't happen before then. If it did, the player would stay put, fire from there and keep the bonus. **To decide then:** showing a spot as taken while others are still planning also tells them where to aim. It could be marked as taken only when somebody tries to choose it.
  - The ground stays level at the spot they chose, as whoever blocked them has their base there or right beside it.
- With two shots as well, the player can move and fire twice in one round.
- CPU players can win it, but never use it.
- It changes to a small star in the last round, like the other bonuses for a later round.
