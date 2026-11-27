/**
 * Animation tokens
 *
 * Reusable timing, spring configs and pre-built `withTiming` /
 * `withSpring` values. Components should reference these instead of
 * hardcoding duration / spring constants so the app feels consistent.
 *
 * All values are designed for Reanimated 3+ (`withTiming`, `withSpring`,
 * `withSequence`, `Easing`).
 */

// ─── Durations (ms) ────────────────────────────────────────────────

export const duration = {
  fast: 150,
  normal: 300,
  slow: 500,
} as const;

export type Duration = typeof duration;

// ─── Spring configs ────────────────────────────────────────────────

export const springConfig = {
  /** Snappy, button-like response (critically damped, zero bounce). */
  button: {
    damping: 26,
    stiffness: 320,
    mass: 0.7,
  } as const,

  /** Card and press feedback (smooth, solid, Apple HIG feel). */
  card: {
    damping: 24,
    stiffness: 240,
    mass: 0.8,
  } as const,

  /** Default — fluid UI transitions. */
  default: {
    damping: 28,
    stiffness: 280,
    mass: 0.8,
  } as const,

  /** Sheet and modal transitions (critically damped, velvet glide). */
  sheet: {
    damping: 32,
    stiffness: 280,
    mass: 0.9,
  } as const,

  /** Subtle overshoot for playful micro-confirmations. */
  bouncy: {
    damping: 18,
    stiffness: 220,
    mass: 0.6,
  } as const,
} as const;

export type SpringConfig = typeof springConfig;

// ─── Button press ───────────────────────────────────────────────────

/** Scale-down for interactive press feedback (2.5% compression). */
export const buttonPressScale = 0.975;

/** Scale-up on release (restores to resting 1.0 without rubber-banding). */
export const buttonReleaseScale = 1.0;

// ─── Card enter ─────────────────────────────────────────────────────

/** Starting opacity for a card that fades + slides in. */
export const cardEnterInitialOpacity = 0;

/** Starting Y-offset (translated downward before sliding up). */
export const cardEnterInitialTranslateY = 16;

// ─── Reusable keyframe presets ─────────────────────────────────────
// These are raw values — components construct `withTiming` / `withSpring`
// calls around them. Keeping them as plain objects avoids importing
// Reanimated in the constants module.

/** Fade: from transparent to opaque (or vice-versa when inverted). */
export const fade = {
  from: 0,
  to: 1,
} as const;

/** Slide up: from below the resting position. */
export const slideUp = {
  fromY: 20,
  toY: 0,
} as const;

/** Slide down: from above the resting position. */
export const slideDown = {
  fromY: -20,
  toY: 0,
} as const;

/** Slide from right. */
export const slideFromRight = {
  fromX: 20,
  toX: 0,
} as const;

/** Scale in from slightly smaller. */
export const scaleIn = {
  fromScale: 0.92,
  toScale: 1,
} as const;

export type AnimationTokens = {
  duration: Duration;
  springConfig: SpringConfig;
  buttonPressScale: number;
  buttonReleaseScale: number;
  cardEnterInitialOpacity: number;
  cardEnterInitialTranslateY: number;
  fade: typeof fade;
  slideUp: typeof slideUp;
  slideDown: typeof slideDown;
  slideFromRight: typeof slideFromRight;
  scaleIn: typeof scaleIn;
};

export default {
  duration,
  springConfig,
  buttonPressScale,
  buttonReleaseScale,
  cardEnterInitialOpacity,
  cardEnterInitialTranslateY,
  fade,
  slideUp,
  slideDown,
  slideFromRight,
  scaleIn,
} satisfies AnimationTokens;
