interface SequencedAction { sequence: number }
interface Acknowledgement { reset?: boolean; flipAck?: number; swapAck?: number }

/** Reconcile each independent prediction queue with its own server acknowledgement. */
export function reconcilePendingActions<T extends SequencedAction, S extends SequencedAction>(
  message: Acknowledgement, gifts: T[], swap: S | null,
): {gifts: T[]; swap: S | null} {
  if (message.reset) return {gifts:[], swap:null};
  return {
    gifts: Number.isSafeInteger(message.flipAck) ? gifts.filter(action => action.sequence > message.flipAck!) : gifts,
    swap: swap && message.swapAck === swap.sequence ? null : swap,
  };
}
