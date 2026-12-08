// Rating and slope turn a handicap index into strokes, so a typo here quietly
// changes who wins. Slope "13" for 131 handed a 20-handicap 2 strokes; a
// rating of "7.2" for 72 took 65 strokes off everyone. Catch the obvious ones.

/** USGA slope runs 55 to 155. */
export const SLOPE_MIN = 55;
export const SLOPE_MAX = 155;

/**
 * What's wrong with a rating / slope pair, or null if it looks right. Empty
 * values are the caller's business (some screens allow them).
 * `par` is the 18-hole par of the course the tee belongs to.
 */
export function ratingSlopeProblem(rating: number | null | undefined, slope: number | null | undefined, par = 72): string | null {
  if (slope != null && Number.isFinite(slope) && (slope < SLOPE_MIN || slope > SLOPE_MAX)) {
    return `Slope is always between ${SLOPE_MIN} and ${SLOPE_MAX} - ${slope} looks like a typo. It's on the scorecard next to the rating.`;
  }
  if (rating != null && Number.isFinite(rating)) {
    const p = par > 0 ? par : 72;
    if (rating < p - 15 || rating > p + 10) {
      return `A course rating of ${rating} on a par ${p} looks like a typo - it's usually within a few strokes of par (for example 71.4).`;
    }
  }
  return null;
}
