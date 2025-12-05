export type Listener<T> = (payload: T) => void;

type EventMap = Record<string, unknown>;

type EventListener<Events extends EventMap, K extends keyof Events> =
  Events[K] extends void
    ? () => void
    : Listener<Events[K]>;

/**
 * A tiny strongly typed event emitter that works in both browser and node environments.
 */
export class SimpleEventEmitter<Events extends EventMap> {
  private listeners: Map<keyof Events, Set<Listener<unknown>>> = new Map();

  on<K extends keyof Events>(event: K, listener: EventListener<Events, K>): () => void {
    const normalized = listener as Listener<unknown>;
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(normalized);
    return () => this.off(event, listener);
  }

  once<K extends keyof Events>(event: K, listener: EventListener<Events, K>): () => void {
    const normalized = listener as Listener<unknown>;
    const wrap = (payload: unknown) => {
      this.off(event, listener);
      normalized(payload);
    };
    return this.on(event, wrap as EventListener<Events, K>);
  }

  off<K extends keyof Events>(event: K, listener: EventListener<Events, K>): void {
    const normalized = listener as Listener<unknown>;
    const bucket = this.listeners.get(event);
    if (!bucket) {
      return;
    }
    bucket.delete(normalized);
    if (bucket.size === 0) {
      this.listeners.delete(event);
    }
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const bucket = this.listeners.get(event);
    if (!bucket) {
      return;
    }
    bucket.forEach((listener) => {
      try {
        (listener as Listener<Events[K]>)(payload);
      } catch (error) {
        // Do not crash the emitter because a listener threw.
        setTimeout(() => {
          throw error;
        });
      }
    });
  }

  removeAllListeners(): void {
    this.listeners.clear();
  }
}
