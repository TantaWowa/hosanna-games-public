/**
 * Development-time switches shared by the example games. These are plain
 * compile-time constants (no settings plumbing) so they work identically on
 * web and Roku builds.
 */

/**
 * Treats every level/course in every game as unlocked, bypassing persisted
 * progression (e.g. mini-golf's finish-to-unlock chain). Active for now while
 * the sample levels are under heavy iteration; set to false to restore the
 * normal unlock flow.
 */
export const DEBUG_UNLOCK_ALL_LEVELS = true;
