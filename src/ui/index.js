// index.js
// Main UI module exports

export { createBasePanel, addPanelText, positionPanel, setupPanelInputDismissal } from './panelFactory.js';
export { createEnvironmentPanel } from './environmentPanel.js';
export { createPlayerStatsPanel } from './playerStatsPanel.js';
export { playResultsSequence } from './resultsSequence.js';
export { createBaseSelectionPanel, hideBaseSelectionPanel, showBaseSelectionPanel } from './baseSelectionPanel.js';
export { 
    createAimingInstructionsPanel, 
    hideAimingInstructionsPanel, 
    showAimingInstructionsPanel,
    showAimingInstructionsIfNeeded
} from './aimingInstructionsPanel.js';
export { launchUiScene, uiSceneConfig } from './uiScene.js';
export { createActionPanel } from './actionPanel.js';
