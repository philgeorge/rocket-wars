# Sound effects

Status: implemented. See the [feature index](../Features.md).

Short, optional sounds for the main moments of a round. Every sound is made in code, so there is nothing to download or license.

## Goals

- **Optional.** Most people are expected to play with sound off, so it starts off and nothing depends on it.
- **Easy to turn on and off**, before a game and during one.
- **Tells you something.** Each sound marks a moment that matters. There is no music, and the only buttons with a sound are those that lock something in, as the replay often starts with somebody else.
- **Never annoying.** Sounds are short, and several at once don't get too loud or distort.

## The sounds

| Moment | Sound |
|---|---|
| Shot locked in | **Armed:** three quick rising notes, up an octave, as the player presses FIRE. Not when time runs out, as that has the ting |
| Teleport locked in | **Teleport armed:** the same without the middle note, as the player chooses where to go. A free teleport happens straight away, so it uses Shimmer instead |
| Base placed at the start | The same as Teleport armed for the player's own base, then once more quietly as the CPU players' all appear |
| Launch | **Whoosh:** a deep rush of air that swells quickly, then trails off |
| Missile about to land | **Whistle:** falls from high to low, following the missile's height, and fades in slowly over the last 2 seconds. If the missile is still climbing when it hits, it rises instead |
| Ground explosion | **Rumble:** longer when the missile lands faster |
| Direct hit | **Deep crack** |
| Base destroyed | **Power down:** six soft falling notes, after the explosion that did it |
| Balloon won | **Pop and chime:** a pop, then two rising notes |
| Teleport | **Shimmer:** quick, light notes as the base appears in its new place |
| Clock running low | **Soft tick**, speeding up over the last 12 seconds, then a **ting** if time runs out |
| Results: health added | **Blips:** a soft one for each point of the biggest bonus, rising an octave as they go |
| Results: order changes | **Brrrr:** a low, gentle flutter, if anybody changes places. It has a soft higher note in it too, as phones can hardly play the low one |
| Winner | **Gentle:** four soft rising notes as the trophy appears, whoever wins |

Armed, Power down, the ting and Gentle share the same soft tone.

### Bonuses

Winning any balloon sounds the same, so it is easy to recognise. The text on screen says what it gave. Three bonuses also have something of their own:

| Bonus | Extra sound |
|---|---|
| Heavy shot | Its whoosh and its explosion are deeper, longer and louder than a normal shot's |
| Cluster shot | A quick triple crackle as it splits |
| Drain | A soft, low falling slide of nearly a second, after the balloon's sound, as opponents lose health |

The rest are covered already: two shots are two launches, and both kinds of teleport use Shimmer. When a balloon is won too late to be any use, there is only the pop.

### Clock running low

| Time left | What plays |
|---|---|
| 12 to 8 seconds | A tick each second |
| 8 to 4 seconds | A tick each second, with a lower tock half way between |
| 4 seconds to 0 | The same tick-tock at double speed |
| 0 | The ting |

The ticks are a little quieter than the other sounds. They stop as soon as the player has finished their turn, and the ting only plays if time runs out.

## Turning it on and off

- **Setup page:** a **Sound: Off** or **Sound: On** button under the sliders. Turning it on plays a sample of just over 2 seconds: a normal shot landing on a base, with the whoosh, whistle and deep crack but without the quiet middle of the flight. It lets players check their volume. Turning sound off or leaving the page stops it.
- **During a game, or watching the last one:** a small speaker button under the round and wind panel, which appears with it once the opening look around has finished. Pressing it doesn't skip the replay. It is `src/ui/soundButton.js`.
- The choice is saved with the other settings, and either button changes it.
- There is no keyboard shortcut, as any key skips the replay.
- The Controls page of How to Play has one line about the speaker button.

## During the replay

- **Slow motion:** sounds start when their moment is seen, and play at normal speed. The whistle goes by real time, so it always lasts 2 seconds, or the whole of a shorter flight, and ends at the impact, as if the missile flew at full speed. A rising one gets to its top note just before the impact, so the explosion doesn't cut it short.
- **Several missiles at once:** every missile has its launch, whistle and explosion, which adds to the sense of action. The ones the camera isn't following sound at most half as loud, fading to a fifth as loud from 2,000 pixels away. That is about a third of the volume and less, as halving the volume only makes something sound a little quieter. A whistle's volume changes smoothly if the camera moves to or from its missile.
- **Cluster shots:** one whoosh at launch, the crackle as it splits, one whistle for the whole cluster, as three nearly the same would clash, and an explosion for each piece. Any that land together are played very slightly apart, so three are heard.
- **Base destroyed:** the notes start half a second after the explosion, as the base fades and any fall ends.
- **Skipping:** whatever is playing stops, and nothing that was skipped is heard.
- **Watch Last Game:** the same sounds, as it uses the same playback and results.

The blips and the brrrr in the results are quieter than the sounds in a round. If the results are skipped, only the winner's notes play, as the finished results appear.

Leaving a game, or switching to another tab or app, stops all sound.

## In the code

- **`src/soundEffects.js`**: how each sound is made from oscillators and noise. Any sound can be played deeper, longer or louder, which is how heavy shots are made from the normal ones.
- **`src/sound.js`**: turns sound on and off, plays a sound by name, runs the whistles, and stops everything. It is the only code that touches the browser's audio. There is one audio context for the whole visit, created by the first tap, click or key press after sound is on, as browsers require. A limiter keeps several sounds at once from distorting. It needs about 0.2 seconds to settle after audio starts, so the first sound waits for that.
- **`src/core/settings.js`:** a `sound` setting, off by default, saved by `src/storage.js` like the others.
- **`src/replayPlan.js`:** works out the real time until a missile lands, slow motion included, for the whistle. It has no Phaser, so it can be tested.
- **`src/resolutionPlayback.js`:** plays each sound where it already shows that moment.
- **`src/clockSounds.js`:** which sound the clock makes, if any. The ticks are worked out each frame from the planning time left, not scheduled in advance, so they stay right when test mode pauses the clock or sound is turned on part way through.
- **Phaser's own audio** is turned off with `audio: { noAudio: true }`. We don't use it, and it could log a harmless "AudioContext closed" error when a game was closed.

## Changing or adding sounds

Open the game with `?test` on the address and press **Sound Test** on the setup page (`src/soundTest.js`). It plays the game's own sounds: whole shots with their whistles, every sound on its own, and some as the game changes or combines them.

To compare options, add each one to `SOUND_EFFECTS` in `src/soundEffects.js` with its own name. They appear on the page without any other change. Once one is chosen, remove the rest.

## Checking it

- **Unit tests:** the saved setting, which ticks play when, and the time until a missile lands, with and without slow motion.
- **In the browser, at phone and desktop sizes:** both buttons, skipping, leaving a game part way through, and Watch Last Game.
- **By ear, on a laptop and an Android phone:** the balance between sounds, and whether any gets tiresome over a whole game.

## Not included

- **Recorded sounds:** richer, but they need licences and add to the download, and don't suit the 1980s look as well.
- **A volume slider:** devices have their own volume control.
- **Music, clicks for other buttons, and engine noise:** more to get tired of, for little gain.
