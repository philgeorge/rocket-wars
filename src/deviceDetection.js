// deviceDetection.js
// Device detection utilities for Rocket Wars

/**
 * Input method enumeration
 * @readonly
 */
const InputMethod = Object.freeze({
    MOUSE: 'mouse',
    TOUCH: 'touch',
    HYBRID: 'hybrid'
});

/** @typedef {typeof InputMethod[keyof typeof InputMethod]} InputMethodValue */

/**
 * Device category enumeration
 * @readonly
 */
const DeviceCategory = Object.freeze({
    DESKTOP: 'desktop',
    TABLET: 'tablet',
    MOBILE: 'mobile'
});

/** @typedef {typeof DeviceCategory[keyof typeof DeviceCategory]} DeviceCategoryValue */

/**
 * Detect if the current device has touch capabilities
 * @returns {boolean} True if device supports touch
 */
export function isTouchDevice() {
    // Check for touch support using multiple methods
    return ('ontouchstart' in window) ||
           (navigator.maxTouchPoints > 0) ||
           (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
}

/**
 * Detect if the device likely has a physical keyboard
 * @returns {boolean} True if device likely has a proper keyboard
 */
function hasPhysicalKeyboard() {
    // Desktop devices typically have keyboards
    if (!isTouchDevice()) {
        return true;
    }
    
    // Large tablets might have keyboards, small phones typically don't
    const screenWidth = window.innerWidth;
    const screenHeight = window.innerHeight;
    const minDimension = Math.min(screenWidth, screenHeight);
    
    // Tablets (iPad size and up) might have keyboards
    // iPhone/small Android phones typically don't
    return minDimension >= 768; // Tablet size threshold
}

/**
 * Detect the primary input method for the device
 * @returns {InputMethodValue} Primary input method
 */
function getPrimaryInputMethod() {
    // Check CSS media queries for pointer precision
    if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
        // Fine pointer = mouse/trackpad
        if (isTouchDevice()) {
            return InputMethod.HYBRID; // Laptop with touchscreen
        }
        return InputMethod.MOUSE;
    } else if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
        // Coarse pointer = finger/stylus
        return InputMethod.TOUCH;
    }
    
    // Fallback to touch detection
    return isTouchDevice() ? InputMethod.TOUCH : InputMethod.MOUSE;
}

/**
 * Whether players mainly use a finger, so there is no mouse or keyboard to explain. False for a
 * laptop with a touch screen, which has both.
 * @returns {boolean}
 */
export function isTouchMainInput() {
    return getPrimaryInputMethod() === InputMethod.TOUCH;
}

/**
 * Whether this is a phone, or another touch screen smaller than a tablet.
 * @returns {boolean}
 */
export function isSmallTouchScreen() {
    return isTouchMainInput() && getDeviceCategory() === DeviceCategory.MOBILE;
}

/**
 * Get device category based on size and capabilities
 * @returns {DeviceCategoryValue} Device category
 */
function getDeviceCategory() {
    const screenWidth = window.innerWidth;
    const screenHeight = window.innerHeight;
    const minDimension = Math.min(screenWidth, screenHeight);
    const _maxDimension = Math.max(screenWidth, screenHeight); // Unused presently; underscore to silence lint
    
    if (!isTouchDevice()) {
        return DeviceCategory.DESKTOP;
    }
    
    // Large screens are likely tablets or larger
    if (minDimension >= 768) {
        return DeviceCategory.TABLET;
    }
    
    // Small touch screens are mobile phones
    return DeviceCategory.MOBILE;
}

/**
 * Check if the device should show touch-optimized UI
 * @returns {boolean} True if touch UI should be used
 */
function shouldUseTouchUI() {
    const inputMethod = getPrimaryInputMethod();
    const deviceCategory = getDeviceCategory();
    
    // Always use touch UI for mobile devices
    if (deviceCategory === DeviceCategory.MOBILE) {
        return true;
    }
    
    // Use touch UI for tablets without keyboards
    if (deviceCategory === DeviceCategory.TABLET && !hasPhysicalKeyboard()) {
        return true;
    }
    
    // Use touch UI if primary input is touch (even on larger screens)
    return inputMethod === InputMethod.TOUCH;
}

/**
 * Check if device should use mobile-optimized positioning
 * @returns {boolean} True if mobile positioning should be used
 */
export function shouldUseMobilePositioning() {
    return getDeviceCategory() === DeviceCategory.MOBILE || 
           (getDeviceCategory() === DeviceCategory.TABLET && window.innerWidth < 750);
}

/**
 * Log device detection results for debugging
 */
import { info } from './logger.js';
export function logDeviceInfo() {
    info('🔍 Device Detection Results:');
    info(`  Touch Device: ${isTouchDevice()}`);
    info(`  Physical Keyboard: ${hasPhysicalKeyboard()}`);
    info(`  Primary Input: ${getPrimaryInputMethod()}`);
    info(`  Device Category: ${getDeviceCategory()}`);
    info(`  Use Touch UI: ${shouldUseTouchUI()}`);
    info(`  Use Mobile Positioning: ${shouldUseMobilePositioning()}`);
    info(`  Screen: ${window.innerWidth}x${window.innerHeight}`);
    info(`  Touch Points: ${navigator.maxTouchPoints || 0}`);
}
