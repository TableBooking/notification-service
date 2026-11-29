import test from 'node:test';
import assert from 'node:assert/strict';
import type { Channel } from 'amqplib';
import { declareTopology, retryTarget } from '../src/infrastructure/messaging/topology.js';

test('shared topology redeclarations stay within the service account and match Infrastructure', async () => {
  const settings = {
    MQ_TOPOLOGY_MODE: 'shared' as const,
    MQ_QUEUE: 'notification.lifecycle.q',
    MQ_DLQ: 'notification.lifecycle.q.dlq',
    MQ_EVENTS_EXCHANGE: 'restaurant.events',
    MQ_ROUTING_KEY: 'booking.state-changed.v1',
    MQ_RETRY_EXCHANGE: 'restaurant.retry',
    MQ_DLX: 'restaurant.dlx',
    MQ_RETRY_DELAYS_MS: [5000, 5000, 5000],
  };
  const calls: { method: string; args: unknown[] }[] = [];
  const channel = Object.fromEntries(
    ['assertExchange', 'assertQueue', 'bindQueue'].map((method) => [
      method,
      async (...args: unknown[]) => {
        calls.push({ method, args });
      },
    ]),
  ) as unknown as Channel;
  await declareTopology(channel, settings);
  const queues = calls.filter((call) => call.method === 'assertQueue');
  assert.deepEqual(
    queues.map((call) => call.args[0]).sort(),
    [settings.MQ_QUEUE, settings.MQ_DLQ, settings.MQ_QUEUE + '.retry'].sort(),
  );
  assert.deepEqual(queues.find((call) => call.args[0] === settings.MQ_QUEUE)?.args[1], {
    durable: true,
    arguments: {
      'x-dead-letter-exchange': 'restaurant.dlx',
      'x-dead-letter-routing-key': settings.MQ_QUEUE,
    },
  });
  assert.deepEqual(retryTarget(settings, 5000), {
    queue: settings.MQ_QUEUE + '.retry',
    routingKey: settings.MQ_QUEUE,
  });
  assert.deepEqual(queues.find((call) => call.args[0] === settings.MQ_QUEUE + '.retry')?.args[1], {
    durable: true,
    arguments: {
      'x-message-ttl': 5000,
      'x-dead-letter-exchange': '',
      'x-dead-letter-routing-key': settings.MQ_QUEUE,
    },
  });
  assert.deepEqual(retryTarget({ ...settings, MQ_TOPOLOGY_MODE: 'standalone' }, 30000), {
    queue: settings.MQ_QUEUE + '.retry.30000',
    routingKey: settings.MQ_QUEUE + '.retry.30000',
  });
});
