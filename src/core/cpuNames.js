// core/cpuNames.js
// First names for CPU players: robots, computers and characters (mostly villains) from sci-fi
// books, comics, films and TV, plus a few joke names. Each is 10 characters or fewer so the
// panels stay tidy. Each name carries a skill level from 1 to 5, judged by how menacing the
// character is, and a CPU plays at its name's level.
// Plain JavaScript with no Phaser or browser dependencies.

/** @typedef {{ name: string, level: 1 | 2 | 3 | 4 | 5 }} CpuName */

/**
 * CPU player names, shown after the robot emoji (for example "🤖 Hal"), grouped by skill level.
 * @type {CpuName[]}
 */
export const CPU_NAMES = [
    // 1: harmless, comic or friendly
    { name: 'Toaster', level: 1 },
    { name: 'Kettle', level: 1 },
    { name: 'Clippy', level: 1 },
    { name: 'Furby', level: 1 },
    { name: 'Roomba', level: 1 },
    { name: 'Tamagotchi', level: 1 },
    { name: 'R2D2', level: 1 },
    { name: 'C3PO', level: 1 },
    { name: 'Baymax', level: 1 },
    { name: 'Rosie', level: 1 },
    { name: 'Eve', level: 1 },

    // 2: helpful or bumbling robots and sidekicks
    { name: 'Microwave', level: 2 },
    { name: 'BeepBoop', level: 2 },
    { name: 'Satnav', level: 2 },
    { name: 'Captcha', level: 2 },
    { name: 'Marvin', level: 2 },
    { name: 'Eddie', level: 2 },
    { name: 'Kryten', level: 2 },
    { name: 'K9', level: 2 },
    { name: 'Robby', level: 2 },
    { name: 'Astro', level: 2 },
    { name: 'Klara', level: 2 },
    { name: 'Daneel', level: 2 },
    { name: 'Chappie', level: 2 },
    { name: 'Bumblebee', level: 2 },
    { name: 'Zaphod', level: 2 },
    { name: 'Multivac', level: 2 },
    { name: 'Zurg', level: 2 },

    // 3: ambiguous, or menacing but limited
    { name: 'Ash', level: 3 },
    { name: 'Bishop', level: 3 },
    { name: 'Roy', level: 3 },
    { name: 'Sonny', level: 3 },
    { name: 'Ava', level: 3 },
    { name: 'Wintermute', level: 3 },
    { name: 'Ender', level: 3 },
    { name: 'Optimus', level: 3 },
    { name: 'Bender', level: 3 },
    { name: 'Krang', level: 3 },
    { name: 'Printer', level: 3 },
    { name: 'NotABot', level: 3 },
    { name: 'Loki', level: 3 },
    { name: 'Grievous', level: 3 },

    // 4: serious villains and dangerous machines
    { name: 'Hal', level: 4 },
    { name: 'Ming', level: 4 },
    { name: 'Megatron', level: 4 },
    { name: 'Zod', level: 4 },
    { name: 'Khan', level: 4 },
    { name: 'Magneto', level: 4 },
    { name: 'Doom', level: 4 },
    { name: 'Smith', level: 4 },
    { name: 'Feyd', level: 4 },
    { name: 'Maul', level: 4 },
    { name: 'Gort', level: 4 },
    { name: 'Colossus', level: 4 },

    // 5: top-tier, galaxy-level villains
    { name: 'Palpatine', level: 5 },
    { name: 'Vader', level: 5 },
    { name: 'Thanos', level: 5 },
    { name: 'Skynet', level: 5 },
    { name: 'Ultron', level: 5 },
    { name: 'Davros', level: 5 },
    { name: 'Brainiac', level: 5 },
    { name: 'Skeletor', level: 5 },
];
