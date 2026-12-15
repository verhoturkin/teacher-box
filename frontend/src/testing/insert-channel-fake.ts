import type { InsertChannel } from '@features/boards/to-board/board-insert';

type Listener = (event: { readonly data: unknown }) => void;

/**
 * In-memory `BroadcastChannel` bus for tests: messages posted to one channel are delivered to every
 * other open channel with the same name (matching the browser's BroadcastChannel semantics).
 */
export function fakeInsertChannels(): {
  readonly open: (name: string) => InsertChannel;
  readonly openCount: () => number;
} {
  const peers = new Set<{
    readonly name: string;
    readonly listeners: Set<Listener>;
  }>();

  return {
    openCount: () => peers.size,
    open: (name) => {
      const peer = { name, listeners: new Set<Listener>() };
      peers.add(peer);
      return {
        postMessage(data: unknown): void {
          for (const other of [...peers]) {
            if (other !== peer && other.name === name) {
              for (const listener of [...other.listeners]) {
                listener({ data });
              }
            }
          }
        },
        close(): void {
          peers.delete(peer);
          peer.listeners.clear();
        },
        addEventListener(_type: 'message', listener: Listener): void {
          peer.listeners.add(listener);
        },
        removeEventListener(_type: 'message', listener: Listener): void {
          peer.listeners.delete(listener);
        },
      };
    },
  };
}
