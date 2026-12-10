let current = null;
const listeners = new Set();

export function publishBadgeProjection(stage, pose) {
  current = { stage, ...pose };
  for (const listener of listeners) listener(current);
}

export function clearBadgeProjection(stage) {
  if (current?.stage !== stage) return;
  current = null;
  for (const listener of listeners) listener(null);
}

export function watchBadgeProjection(listener) {
  listeners.add(listener);
  listener(current);
  return () => listeners.delete(listener);
}
