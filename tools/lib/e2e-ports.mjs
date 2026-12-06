/**
 * The ports a managed E2E runner is about to use, and whether they are free.
 *
 * A stale server on the chosen port must be a loud refusal rather than a quiet
 * reuse: a run that attached to the old process would exercise code the branch
 * no longer has and still read as a pass. `listeners(port)` is injected so the
 * guard can be exercised without opening a socket.
 */

export function busyPorts(ports, listeners) {
  return ports.filter(({ port }) => listeners(port).length > 0);
}

export function assertPortsFree(ports, listeners) {
  const busy = busyPorts(ports, listeners);
  if (busy.length === 0) return;

  const named = busy.map(({ label, port }) => `${label} ${port}`).join(", ");
  throw new Error(`Critical E2E ports must be free before launch (${named}).`);
}
