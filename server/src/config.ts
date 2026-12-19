function env(name: string, fallback: string): string {
  const value = process.env[name];
  return value && value.trim() !== '' ? value : fallback;
}

export const config = {
  mqttUrl: env('MQTT_URL', 'mqtt://localhost:1883'),
  mqttUsername: process.env.MQTT_USERNAME || undefined,
  mqttPassword: process.env.MQTT_PASSWORD || undefined,
  mqttCaFile: process.env.MQTT_CA_FILE || undefined,
  mqttTlsInsecure: process.env.MQTT_TLS_INSECURE === 'true',
  mqttTopicFilter: env('MQTT_TOPIC_FILTER', '#'),
  port: Number(env('PORT', '8080')),
  dataDir: env('DATA_DIR', '/data'),
  webDist: env('WEB_DIST', '/app/web/dist'),
};
