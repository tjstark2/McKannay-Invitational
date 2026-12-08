// Sanity checks for typed round totals (free tournaments), matching what the
// database accepts - so a typo gets a clear sentence instead of "couldn't
// save". The common one: typing the back nine into the final box.

export function totalsProblem(input: {
  nine: boolean;
  front: number | null;
  gross: number | null;
}): string | null {
  const { nine, front, gross } = input;
  if (front != null && !nine && (!Number.isInteger(front) || front < 9 || front > 100)) {
    return "The front 9 is a whole number of strokes between 9 and 100.";
  }
  if (gross != null && (!Number.isInteger(gross) || gross < 18 || gross > (nine ? 100 : 200))) {
    return nine
      ? "A 9-hole score is a whole number of strokes between 18 and 100."
      : "The final gross is a whole number of strokes between 18 and 200.";
  }
  if (!nine && gross != null && front != null && gross < front + 9) {
    return `The final gross is all 18 holes, so with a front 9 of ${front} it's at least ${front + 9}. If ${gross} is the back nine, enter ${front + gross}.`;
  }
  return null;
}
