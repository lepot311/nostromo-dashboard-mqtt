import { existsSync } from 'node:fs';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import Fastify from 'fastify';
import { registerApi } from './api';
import { bus } from './bus';
import { config } from './config';
import { history } from './db';
import { backfillSlots } from './libraries';
import { mqttService, type MqttStatus, type TopicState } from './mqtt';

const app = Fastify({ logger: true });

await app.register(fastifyWebsocket);

/** Live updates: topic values as they arrive, plus 'changed' and 'status' notices. */
app.get('/ws', { websocket: true }, (socket) => {
  const send = (message: unknown) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  };
  const onTopic = (state: TopicState) => send({ type: 'topic', ...state });
  const onStatus = (status: MqttStatus) => send({ type: 'status', status });
  const onChanged = () => send({ type: 'changed' });

  mqttService.on('topic', onTopic);
  mqttService.on('status', onStatus);
  bus.on('changed', onChanged);
  socket.on('close', () => {
    mqttService.off('topic', onTopic);
    mqttService.off('status', onStatus);
    bus.off('changed', onChanged);
  });
});

registerApi(app);

if (existsSync(config.webDist)) {
  await app.register(fastifyStatic, { root: config.webDist });
  app.setNotFoundHandler((request, reply) => {
    if (request.method !== 'GET' || request.url.startsWith('/api') || request.url.startsWith('/libs')) {
      return reply.code(404).send({ error: 'Not found' });
    }
    return reply.sendFile('index.html');
  });
} else {
  app.log.warn(`No frontend build at ${config.webDist}; API only`);
}

backfillSlots();
mqttService.start();
history.start();

// Write any queued samples before the container stops.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    mqttService.saveValues();
    history.stop();
    process.exit(0);
  });
}

// Inside the container we listen on every interface. Compose decides which host address is published.
await app.listen({ port: config.port, host: '0.0.0.0' });
