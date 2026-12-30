/**
 * Runs what a worker does in steps: each comes after the messages that wait. A message channel is
 * not slowed down when it repeats, as a zero timeout is.
 */
export function laterSteps(): (step: () => void) => void {
  const channel = new MessageChannel();
  let next: (() => void) | null = null;
  channel.port1.onmessage = () => {
    const step = next;
    next = null;
    step?.();
  };
  return (step) => {
    next = step;
    channel.port2.postMessage(null);
  };
}
