import type { Channel } from 'amqplib';
import type { config } from '../../config/env.js';

type Topology = Pick<
  typeof config,
  | 'MQ_TOPOLOGY_MODE'
  | 'MQ_QUEUE'
  | 'MQ_DLQ'
  | 'MQ_EVENTS_EXCHANGE'
  | 'MQ_ROUTING_KEY'
  | 'MQ_RETRY_EXCHANGE'
  | 'MQ_DLX'
  | 'MQ_RETRY_DELAYS_MS'
>;

export function retryTarget(settings: Topology, delay: number) {
  const shared = settings.MQ_TOPOLOGY_MODE === 'shared';
  const queue = settings.MQ_QUEUE + (shared ? '.retry' : '.retry.' + delay);
  return { queue, routingKey: shared ? settings.MQ_QUEUE : queue };
}

export async function declareTopology(channel: Channel, settings: Topology) {
  const queue = settings.MQ_QUEUE;
  await channel.assertExchange(settings.MQ_EVENTS_EXCHANGE, 'topic', { durable: true });
  await channel.assertExchange(settings.MQ_RETRY_EXCHANGE, 'direct', { durable: true });
  await channel.assertExchange(settings.MQ_DLX, 'direct', { durable: true });
  await channel.assertQueue(queue, {
    durable: true,
    ...(settings.MQ_TOPOLOGY_MODE === 'shared'
      ? {
          arguments: {
            'x-dead-letter-exchange': settings.MQ_DLX,
            'x-dead-letter-routing-key': queue,
          },
        }
      : {}),
  });
  await channel.bindQueue(queue, settings.MQ_EVENTS_EXCHANGE, settings.MQ_ROUTING_KEY);
  await channel.assertQueue(settings.MQ_DLQ, { durable: true });
  await channel.bindQueue(settings.MQ_DLQ, settings.MQ_DLX, queue);
  for (const delay of new Set(settings.MQ_RETRY_DELAYS_MS)) {
    const retry = retryTarget(settings, delay);
    await channel.assertQueue(retry.queue, {
      durable: true,
      arguments: {
        'x-message-ttl': delay,
        'x-dead-letter-exchange': '',
        'x-dead-letter-routing-key': queue,
      },
    });
    await channel.bindQueue(retry.queue, settings.MQ_RETRY_EXCHANGE, retry.routingKey);
  }
}
