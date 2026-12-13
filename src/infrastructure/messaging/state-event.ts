import {
  EVENT_TYPES,
  createEventValidator,
  type BookingStateChangedEvent,
} from '@tablebooking/contracts';
import { createHash } from 'node:crypto';

export type StateEvent = BookingStateChangedEvent;
const validate = createEventValidator([EVENT_TYPES.STATE_CHANGED]);
export function parseEvent(value: unknown): StateEvent {
  if (!validate(value)) throw new Error('Invalid state event schema');
  return value as StateEvent;
}
function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  return (
    '{' +
    Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => JSON.stringify(k) + ':' + canonical(v))
      .join(',') +
    '}'
  );
}
export function eventHash(event: StateEvent) {
  return createHash('sha256')
    .update(
      canonical({
        aggregateId: event.aggregateId,
        aggregateVersion: event.aggregateVersion,
        data: event.data,
      }),
    )
    .digest('hex');
}
