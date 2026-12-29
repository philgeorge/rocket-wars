# Points Scoring

Status: implemented. The values are starting points, still to be tuned by play-testing. See the [feature index](../Features.md).

Ranking by remaining health often rewarded whoever nobody had shot at. Points reward attacking, while surviving still matters. The rules are in `src/core/scoring.js`, and `resolveRound` in `src/core/rounds.js` applies them.

## Rules

- **Damage:** 1 point for each point of health taken from another player, multiplied for long shots. Only health the victim had left counts.
- **Long shots:** ×1 up to 20 slots away, then 0.02 more for each slot, up to ×2 at 70 slots or more (45 slots gives ×1.5). Distance is measured between the two bases, and a slot is 40px. A full-power shot reaches about 69 slots at default gravity with no wind, and further in low gravity.
- **Kills:** 15 points, on top of the damage. The long shot multiplier doesn't apply. It was 25 until the most a normal direct hit can do came down to 35.
- **Falls:** damage from a fall belongs to the player whose shot dug the ground away, and so does the kill.
- **Hurting yourself:** scores nothing.
- **Shots from players destroyed earlier in the same round:** still score, as everyone locked in together.
- **Survivors:** a quarter of their remaining health is added at the end of the game. It was half at first, but in short games that outweighed the hits.
- **Ranking:** survivors first, then destroyed players, each by points. Equal points are split by health.

## On screen

- **Player panel:** each name sits on its health bar, with points to the right. Points are grey while a player is planning and bright green once they have locked in. They go up as each hit lands during playback, and include the survival bonus only once the game ends.
- **Long shots:** a hit with a multiplier of 1.1 or more shows "Long shot ×1.5" (or whatever it was) above the turret.
- **Round summary:** who destroyed or hit whom, with the points earned, such as "Bradley hit Eve: +12 points". Hits with a multiplier of 1.1 or more say "from distance", such as "Bradley hit Eve from distance: +31 points".
- **Results table:** final points, including the survival bonus. [Animated results](AnimatedResults.md) show the bonus being added.
