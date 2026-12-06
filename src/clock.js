// The system clock, with an optional offset used only by the test clock.
// Once set, test time keeps running forward from the chosen moment.

let offsetMs = 0;

export function now() {
  return new Date(Date.now() + offsetMs);
}

export function setNow(date) {
  offsetMs = date.getTime() - Date.now();
}

export function resetClock() {
  offsetMs = 0;
}

export function isOverridden() {
  return offsetMs !== 0;
}
