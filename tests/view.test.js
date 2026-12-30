import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WORLD_HEIGHT } from '../src/constants.js';
import {
    bottomPanelPosition, closeZoom, farZoom, fittedZoom, hasSidePanels, rotateTip, SIDE_ACTION_PANEL, SIDE_MARGIN, spacePastWorld
} from '../src/view.js';

const NO_EDGES = { left: 0, right: 0, top: 0, bottom: 0 };
const PHONE = { width: 412, height: 780 };
const SIDEWAYS = { width: 915, height: 340 };
const TABLET = { width: 1180, height: 750 };
const UNFOLDED = { width: 950, height: 700 };
const LAPTOP = { width: 1440, height: 900 };

describe('zoom', () => {
    it('fits the full height of the world, but never closer than 1', () => {
        for (const { height } of [PHONE, SIDEWAYS, TABLET, UNFOLDED]) assert.equal(height / fittedZoom(height), WORLD_HEIGHT);
        assert.equal(fittedZoom(LAPTOP.height), 1);
    });

    it('goes out to 0.6 for the replay, or further to fit the height', () => {
        assert.equal(farZoom(LAPTOP.height), 0.6);
        assert.equal(farZoom(SIDEWAYS.height), fittedZoom(SIDEWAYS.height));
    });

    it('moves in for big moments, but only part of the way on a short screen', () => {
        assert.equal(closeZoom(LAPTOP.height), 1);
        assert.equal(closeZoom(PHONE.height), 1);
        assert.equal(closeZoom(SIDEWAYS.height).toFixed(1), '0.7');
    });
});

describe('panels', () => {
    it('go down the sides only on short, wide screens', () => {
        assert.equal(hasSidePanels(SIDEWAYS.width, SIDEWAYS.height), true);
        for (const { width, height } of [PHONE, TABLET, UNFOLDED, LAPTOP]) assert.equal(hasSidePanels(width, height), false);
        assert.equal(hasSidePanels(320, 480), false);
    });

    it('puts bottom panels in the middle, or the right-hand corner when the panels are at the sides', () => {
        assert.deepEqual(bottomPanelPosition(400, 800, 300, 70), { x: 50, y: 710 });
        assert.deepEqual(bottomPanelPosition(900, 340, 192, 112), { x: 698, y: 218 });
    });

    it('lets each end of the world clear the panels at the sides', () => {
        const { width, height } = SIDEWAYS;
        const { left, right } = spacePastWorld(width, height, NO_EDGES);
        assert.equal(Math.round(left * fittedZoom(height)), 160);
        assert.equal(Math.round(right * fittedZoom(height)), SIDE_ACTION_PANEL.width + SIDE_MARGIN * 2);
        assert.deepEqual(spacePastWorld(LAPTOP.width, LAPTOP.height, NO_EDGES), { left: 0, right: 0 });
    });

    it('lets each end of the world clear the phone\'s camera as well', () => {
        const { width, height } = SIDEWAYS;
        const plain = spacePastWorld(width, height, NO_EDGES);
        const withCamera = spacePastWorld(width, height, { ...NO_EDGES, left: 66 });
        assert.equal(Math.round((withCamera.left - plain.left) * fittedZoom(height)), 66);
        assert.equal(withCamera.right, plain.right);
        assert.deepEqual(spacePastWorld(TABLET.width, TABLET.height, { ...NO_EDGES, left: 75 }), { left: 80, right: 0 });
    });
});

describe('rotateTip', () => {
    it('is shown on a phone, either way up', () => {
        assert.match(rotateTip(PHONE.width, PHONE.height), /see more/);
        assert.match(rotateTip(SIDEWAYS.width, SIDEWAYS.height), /zoom in/);
    });

    it('is not shown when rotating makes less difference', () => {
        for (const { width, height } of [TABLET, UNFOLDED]) {
            assert.equal(rotateTip(width, height), null);
            assert.equal(rotateTip(height, width), null);
        }
    });
});
