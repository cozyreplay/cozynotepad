/** Wheel movement, in pixels, that changes the text size by one step. */
const STEP = 50;

/**
 * Turns Ctrl+wheel movement into text size steps. A mouse notch moves far enough
 * for one step at once; a trackpad sends small movements that have to add up.
 */
export function wheelZoom(remainder: number, delta: number) {
  // Changing direction starts afresh.
  const total = remainder * delta < 0 ? delta : remainder + delta;
  if (Math.abs(total) < STEP) return { step: 0, remainder: total };
  // Scrolling up (negative) makes the text larger.
  return { step: total < 0 ? 1 : -1, remainder: 0 };
}
