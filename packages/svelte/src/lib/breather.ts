/** How long work may go on before the page gets a turn: less than a frame, in milliseconds. */
const SPELL = 12;

/**
 * For work that takes long but can pause between its steps. Awaiting the result lets the page
 * scroll, draw and answer, if it has been waiting for a while.
 */
export function createBreather(): () => Promise<void> {
  let since = performance.now();
  return async () => {
    // Nobody waits for a page they can't see, and browsers slow down its timers.
    if (document.hidden || performance.now() - since < SPELL) return;
    await new Promise((resume) => setTimeout(resume));
    since = performance.now();
  };
}
