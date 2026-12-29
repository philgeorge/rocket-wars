# How to Play pages

Status: implemented. See the [feature index](../Features.md).

Somewhere for players to find out what the aim of the game is, how to score, what each balloon does and how the controls work. It replaced a single Game Controls page.

## Goals

- **Optional.** It never opens by itself. The game should be easy to pick up without it.
- **Quick to read.** Each page answers one question in under a minute, and leaves out anything obvious from playing.
- **Easy to look things up.** A player wondering what an icon means can go straight to it.
- **Never out of date.** Numbers and pictures come from the game itself, not from copies.

## How it works for the player

- A **How to Play** button on the first setup page opens them.
- There is one panel with three tabs across the top: **The Game**, **Bonuses** and **Controls**. It starts on The Game.
- Any tab can be opened at any time, and **Back** always returns to the setup page. The tabs and Back stay in view when a page is long enough to scroll.
- Tapping or clicking a tab changes page. With a keyboard, Tab and Enter work as on any button, the left and right arrows change tab, and Esc goes back.

### Why tabs rather than a series of pages

Clicking through pages with Next suits something everyone reads once, in order. This is mostly for looking things up, so a player who wants to know about one balloon shouldn't have to pass the rules to get there. Tabs also show at a glance that there are only three short pages.

Also considered:

- **One long page:** simplest, but a lot of scrolling on a phone, and it looks like more reading than it is.
- **Tips during the first game:** good for teaching, but they interrupt, use up planning time, and are much more work. See Later ideas.

## The pages

- **The Game:** the aim, what happens in a round, scoring, staying alive and winning.
- **Bonuses:** each balloon with its name and what it does.
- **Controls:** aiming, firing or teleporting, looking around, and turning sound on or off. The wording follows the device: "Tap" or "Click", and keyboard controls only where they are useful.

The wording is in `index.html`, and in `src/helpText.js` for anything that uses numbers from the rules.

### Pictures on The Game and Controls

Each picture explains a rule, so it can replace words rather than add to the page. They use the game's own bases, balloons and colours, so players recognise them when they start.

| Page | Picture | What it shows | Moves? |
|---|---|---|---|
| The Game | A shot flying over a hill | It wins a balloon on the way, then hits an opponent: "Long shot, +30 points" | Yes, a loop of about 5 seconds |
| The Game | One base at four levels of health | Cracks and missing chunks are how you see damage, ending with "Out!" | No |
| Controls | Dragging the aiming line | The barrel, angle and power follow the drag, and dots show the last shot. A finger on a touch screen, or a pointer with a mouse | Yes, slowly back and forth |
| Controls | The panel at the bottom of the screen | What TELEPORT and FIRE do | No |

- Only one picture moves on each page, so it draws the eye without distracting from the text.
- Players whose device asks for less motion see a still picture, with the whole flight path drawn.
- Each picture has a text description for screen readers.
- Everything in the pictures is also in the text, which is trimmed where a picture says it better.
- Pictures are kept short, so most of the page still fits on a phone screen.

Screenshots or video were considered, but they would go out of date whenever the game's look changes, and add to the download.

## In the code

- **Pages:** HTML in `index.html`, like the setup forms, rather than drawn by Phaser. The text wraps, scrolls and can be read by screen readers without extra work. The tabs use the standard `tablist`, `tab` and `tabpanel` roles.
- **`src/howToPlay.js`:** opens and closes the panel, changes tab, and keeps the pictures moving only while their page is showing.
- **`src/helpText.js`:** the bonus names and descriptions, and other numbers from the rules, so tuning the game updates the help. It has no Phaser, so a test checks that every bonus is explained.
- **`src/helpPictures.js`:** the pictures. Bases, balloons and missiles come from the game's own `drawBase`, `drawBalloon` and `drawMissile`, so a changed icon changes here too. The scenes around them, including the labelled panel, are drawn separately, so check them if the panel's layout changes.
- **`src/canvasGraphics.js`:** a stand-in for Phaser's `Graphics` that draws on an ordinary canvas, as no game is running on the setup page. It only has the methods the drawing code uses, so add to it if that code starts using another.
- **Touch and keyboard:** keyboard lines are hidden only when the main pointer is a finger, so a laptop with a touch screen still shows them.

## Later ideas

Not part of this feature:

- **Opening it during a game:** the most likely moment to wonder what a balloon does is while looking at one. It isn't simple, as the planning clock is running and can't be paused in an online game. Tapping a balloon to show its name and description may work better than opening the pages.
- **Online play:** the wording for how a game ends will need another look, as other people carry on when one player is destroyed.
