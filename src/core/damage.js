// core/damage.js
// Damage rules for Rocket Wars: direct hits, blast (area of effect) damage, explosion sizes,
// and applying damage to players. Plain JavaScript with no Phaser or browser dependencies.

/** Distance from a turret's centre within which a projectile counts as a direct hit, in pixels. */
export const TURRET_HIT_RADIUS = 25;

/** Direct hit damage range. */
export const DIRECT_HIT_MIN_DAMAGE = 20;
export const DIRECT_HIT_MAX_DAMAGE = 50;

/** Blast damage range, from the edge of the explosion to its centre. */
export const BLAST_MIN_DAMAGE = 3;
export const BLAST_MAX_DAMAGE = 15;

/**
 * Straight-line distance between two points.
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @returns {number}
 */
export function distanceBetween(x1, y1, x2, y2) {
    return Math.hypot(x2 - x1, y2 - y1);
}

/**
 * Projectile speed as a fraction of full speed, from 0 to 1.
 * @param {number} speed - Speed in pixels per second
 * @returns {number}
 */
export function velocityFactor(speed) {
    /** Projectile speed (pixels per second) that counts as full speed for damage and explosion size. */
    const FULL_SPEED = 1500;

    if (!(speed > 0)) return 0;
    return Math.min(1, speed / FULL_SPEED);
}

/**
 * Explosion radius for an impact: faster projectiles make bigger explosions.
 * @param {'terrain'|'turret'} kind - What the projectile hit
 * @param {number} speedFactor - Result of velocityFactor(), 0 to 1
 * @param {number} [strength=1] - More than 1 for a heavy shot
 * @returns {number}
 */
export function explosionRadius(kind, speedFactor, strength = 1) {
    /** Explosion radius ranges in pixels, from a slow projectile to one at full speed. */
    const EXPLOSION_RADIUS = {
        terrain: { min: 75, max: 150 },
        turret: { min: 90, max: 180 }
    };

    const { min, max } = EXPLOSION_RADIUS[kind];
    return (min + (max - min) * speedFactor) * strength;
}

/**
 * Radius of the crater an impact digs. It is smaller than the explosion looks, and smaller again
 * for a direct hit, where the turret takes most of the blast.
 * @param {'terrain'|'turret'} kind - What the projectile hit
 * @param {number} speedFactor - Result of velocityFactor(), 0 to 1
 * @param {number} [strength=1] - More than 1 for a heavy shot
 * @returns {number}
 */
export function craterRadius(kind, speedFactor, strength = 1) {
    /** Crater size as a share of the explosion on terrain. */
    const CRATER_SHARE = 0.4;
    /** A direct hit's crater, as a share of one from the same shot hitting terrain. */
    const DIRECT_HIT_SHARE = 0.55;

    const radius = CRATER_SHARE * explosionRadius('terrain', speedFactor, strength);
    return kind === 'turret' ? radius * DIRECT_HIT_SHARE : radius;
}

/**
 * Damage for a direct hit on a turret. Accuracy counts for 60% and speed for 40%.
 * The square root makes accuracy fall off gently, so near misses still hurt.
 * @param {number} distance - Distance from the projectile to the turret's centre
 * @param {number} speedFactor - Result of velocityFactor(), 0 to 1
 * @returns {number} Whole-number damage from DIRECT_HIT_MIN_DAMAGE to DIRECT_HIT_MAX_DAMAGE
 */
export function directHitDamage(distance, speedFactor) {
    const accuracy = Math.sqrt(Math.max(0, 1 - distance / TURRET_HIT_RADIUS));
    const combined = 0.6 * accuracy + 0.4 * speedFactor;
    return Math.round(DIRECT_HIT_MIN_DAMAGE + (DIRECT_HIT_MAX_DAMAGE - DIRECT_HIT_MIN_DAMAGE) * combined);
}

/**
 * Find the turret a projectile has hit directly, if any: the nearest one within TURRET_HIT_RADIUS.
 * @template {{x:number, y:number}} T
 * @param {number} x - Projectile position
 * @param {number} y
 * @param {T[]} turrets
 * @returns {{turret: T, distance: number} | null}
 */
export function findDirectHit(x, y, turrets) {
    let best = null;
    for (const turret of turrets) {
        const distance = distanceBetween(x, y, turret.x, turret.y);
        if (distance < TURRET_HIT_RADIUS && (!best || distance < best.distance)) {
            best = { turret, distance };
        }
    }
    return best;
}

/**
 * Blast damage for every turret within an explosion. Damage falls off in a straight line
 * from BLAST_MAX_DAMAGE at the centre to BLAST_MIN_DAMAGE at the edge.
 * @template {{x:number, y:number}} T
 * @param {number} x - Explosion centre
 * @param {number} y
 * @param {number} radius - Explosion radius
 * @param {T[]} turrets
 * @returns {Array<{turret: T, damage: number, distance: number}>}
 */
export function blastDamage(x, y, radius, turrets) {
    const affected = [];
    for (const turret of turrets) {
        const distance = distanceBetween(x, y, turret.x, turret.y);
        if (distance <= radius) {
            const closeness = 1 - distance / radius;
            const damage = Math.round(BLAST_MIN_DAMAGE + (BLAST_MAX_DAMAGE - BLAST_MIN_DAMAGE) * closeness);
            affected.push({ turret, damage, distance });
        }
    }
    return affected;
}

/**
 * Apply damage to a player's health, recording the death and kill when it is fatal.
 * @param {Record<string, any>} gameState - Game state holding player1, player2 and so on
 * @param {string} playerKey - Player taking damage, e.g. 'player3'
 * @param {number} damage - Damage amount (0-100)
 * @param {string|null} [attackerKey=null] - Player whose shot caused the damage, if any. Gets the
 *   kill credit when this damage is fatal. Null for none, and no kill is
 *   credited when players destroy themselves.
 */
export function applyDamage(gameState, playerKey, damage, attackerKey = null) {
    const victim = gameState[playerKey];
    // Already destroyed (turrets stay on screen until the turn ends): don't count the death twice
    if (!victim || victim.health <= 0) {
        return;
    }

    victim.health = Math.max(0, victim.health - damage);

    if (victim.health <= 0) {
        victim.deaths++;
        if (attackerKey && attackerKey !== playerKey && gameState[attackerKey]) {
            gameState[attackerKey].kills++;
        }
    }
}
