// bonusIcons.js
// The icon for each kind of bonus item, drawn on its balloon.

/** Icon colours, chosen to show up on the balloons' cream. */
const ICON_COLOURS = { health: 0xd9302c, points: 0xd99a00, smallPoints: 0xd99a00, drain: 0x6a35b8, heavy: 0x222222, cluster: 0x222222, twoShots: 0x23803a, freeTeleport: 0x1f6fc4, teleportLeader: 0x1f6fc4 };

/** The balloons' cream, which no player's colour is close to. */
export const BALLOON_COLOUR = 0xf4ead2;

/**
 * Draw a bonus's icon, about 24px across at a scale of 1: a heart for health, a star for points, a
 * lightning bolt for draining opponents, a bomb for a heavy shot, three balls for a cluster shot, ×2 for
 * two shots, a base with an arrow over it for a free teleport, and a crown over a two-way arrow for teleporting the leader.
 * @param {Phaser.GameObjects.Graphics} graphics
 * @param {import('./core/bonusItems.js').BonusKind} kind
 * @param {number} x - Centre
 * @param {number} y
 * @param {number} [scale=1]
 */
export function drawBonusIcon(graphics, kind, x, y, scale = 1) {
    /** @param {Array<[number, number]>} points */
    const shape = points => graphics.fillPoints(points.map(([px, py]) => new Phaser.Math.Vector2(x + px * scale, y + py * scale)), true);

    graphics.fillStyle(ICON_COLOURS[kind], 1);
    switch (kind) {
        case 'health': {
            // The classic heart curve
            /** @type {Array<[number, number]>} */
            const heart = [];
            for (let t = 0; t < Math.PI * 2; t += Math.PI / 20) {
                heart.push([
                    12 * Math.sin(t) ** 3,
                    -0.75 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))
                ]);
            }
            shape(heart);
            break;
        }
        case 'smallPoints':
            drawBonusIcon(graphics, 'points', x, y, scale * 0.55);
            break;
        case 'points':
            shape([[0, -12], [2.9, -4], [11.4, -3.7], [4.8, 1.5], [7.1, 9.7], [0, 5], [-7.1, 9.7], [-4.8, 1.5], [-11.4, -3.7], [-2.9, -4]]);
            break;
        case 'drain':
            shape([[3, -12], [-8, 2], [-1, 2], [-4, 12], [8, -3], [1, -3]]);
            break;
        case 'cluster':
            for (const [px, py] of [[0, -5.5], [-6.3, 5], [6.3, 5]]) graphics.fillCircle(x + px * scale, y + py * scale, 5.2 * scale);
            break;
        case 'twoShots': {
            /** @param {Array<[number, number]>} points */
            const stroke = points => graphics.strokePoints(points.map(([px, py]) => new Phaser.Math.Vector2(x + px * scale, y + py * scale)));
            graphics.lineStyle(3.2 * scale, ICON_COLOURS[kind], 1);
            stroke([[-11.5, -2.5], [-3.5, 6]]);
            stroke([[-3.5, -2.5], [-11.5, 6]]);
            stroke([[1.5, -5], [2.3, -8], [5, -9.6], [8, -9.2], [10, -7], [10, -4], [8, -0.5], [2, 7], [11.5, 7]]);
            break;
        }
        case 'freeTeleport':
            // A base, and an arrow curving over from it
            shape([[-12, 11], [-12, 6], [-10, 2.5], [-6.5, 1], [-3, 2.5], [-1, 6], [-1, 11]]);
            graphics.lineStyle(3 * scale, ICON_COLOURS[kind], 1);
            graphics.beginPath();
            graphics.arc(x + 0.5 * scale, y - 0.5 * scale, 7.5 * scale, Math.PI, Math.PI * 2);
            graphics.strokePath();
            shape([[2.5, 0], [13.5, 0], [8, 8]]);
            break;
        case 'teleportLeader':
            shape([[-10, 2], [-11, -9], [-5, -4], [0, -12], [5, -4], [11, -9], [10, 2]]);
            shape([[-12, 8], [-6, 4], [-6, 6.6], [6, 6.6], [6, 4], [12, 8], [6, 12], [6, 9.4], [-6, 9.4], [-6, 12]]);
            break;
        case 'heavy':
            graphics.fillCircle(x - scale, y + 2 * scale, 8.5 * scale);
            graphics.lineStyle(2 * scale, 0x8a6a3a, 1);
            graphics.lineBetween(x + 5 * scale, y - 4 * scale, x + 10 * scale, y - 8 * scale);
            graphics.fillStyle(0xff9933, 1);
            graphics.fillCircle(x + 11 * scale, y - 8 * scale, 2.6 * scale);
            break;
    }
}
