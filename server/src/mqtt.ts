import { readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import mqtt, { type MqttClient } from 'mqtt';
import { config } from './config';
import { numericSample, parsePayload } from './detect';

export const HISTORY_LIMIT = 100;

export interface TopicState {
  topic: string;
  payload: string;
  json: unknown;
  lastSeen: number;
  count: number;
  /** Numeric fields of this message, or null when it had none. */
  sample: Record<string, number> | null;
}

export interface HistoryRow {
  t: number;
  [field: string]: number;
}

export interface MqttStatus {
  connected: boolean;
  error: string | null;
}

/** Holds the MQTT connection and the latest value of every topic seen. Emits 'topic' and 'status'. */
export class MqttService extends EventEmitter {
  readonly topics = new Map<string, TopicState>();
  readonly history = new Map<string, HistoryRow[]>();
  status: MqttStatus = { connected: false, error: null };
  private client?: MqttClient;

  start(): void {
    this.client = mqtt.connect(config.mqttUrl, {
      username: config.mqttUsername,
      password: config.mqttPassword,
      ca: config.mqttCaFile ? readFileSync(config.mqttCaFile) : undefined,
      rejectUnauthorized: !config.mqttTlsInsecure,
      reconnectPeriod: 5000,
      clientId: `dashboard-${Math.random().toString(16).slice(2, 10)}`,
    });

    this.client.on('connect', () => {
      this.setStatus(true, null);
      this.client?.subscribe(config.mqttTopicFilters, (err) => {
        if (err) this.setStatus(false, err.message);
      });
    });
    this.client.on('error', (err) => this.setStatus(false, err.message));
    this.client.on('close', () => this.setStatus(false, this.status.error));
    this.client.on('message', (topic, buffer) => this.onMessage(topic, buffer.toString('utf8')));
  }

  publish(topic: string, payload: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.client) return reject(new Error('MQTT client not started'));
      this.client.publish(topic, payload, { qos: 1 }, (err) => (err ? reject(err) : resolve()));
    });
  }

  private onMessage(topic: string, payload: string): void {
    const previous = this.topics.get(topic);
    const json = parsePayload(payload);
    const state: TopicState = {
      topic,
      payload,
      json,
      lastSeen: Date.now(),
      count: (previous?.count ?? 0) + 1,
      sample: numericSample(json, payload),
    };
    this.topics.set(topic, state);
    if (state.sample) {
      const rows = this.history.get(topic) ?? [];
      rows.push({ t: state.lastSeen, ...state.sample });
      if (rows.length > HISTORY_LIMIT) rows.shift();
      this.history.set(topic, rows);
    }
    this.emit('topic', state);
  }

  private setStatus(connected: boolean, error: string | null): void {
    this.status = { connected, error };
    this.emit('status', this.status);
  }
}

export const mqttService = new MqttService();
