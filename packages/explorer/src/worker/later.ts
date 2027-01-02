/**
 * Runs what a worker or a page does in steps: each comes after the messages that wait. A message
 * channel is not slowed down when it repeats or its tab is out of sight, as a timeout is.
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
