# STATION — MQTT dashboard

A LAN-only web dashboard for an MQTT broker. Every enabled topic becomes a widget, widgets are grouped into views, and the look is an 80s sci-fi starship console. Component libraries (starting with [Evangelion UI](https://www.ff.bio/ui/evangelion)) can be pasted in by URL and applied to the whole dashboard, to selected widgets, or one widget at a time.

## Run it

Set the variables in the [Configuration](#configuration) table in the environment that runs `docker compose`, such as your runner's variable settings or an exported shell. The project reads no `.env` file.

```sh
docker compose up -d --build
```

Open `http://<host-ip>:8080` from any device on the LAN.

## Configuration

| Variable | Purpose |
| --- | --- |
| `MQTT_URL` | `mqtt://host:1883` or `mqtts://host:8883` |
| `MQTT_USERNAME` / `MQTT_PASSWORD` | Broker credentials |
| `MQTT_CA_FILE` | CA certificate for `mqtts://`, placed in `./data` (mounted at `/data`) |
| `MQTT_TLS_INSECURE` | `true` skips certificate checks (self-signed brokers) |
| `MQTT_TOPIC_FILTER` | Comma-separated subscription filters, default `#`. Example: `zigbee2mqtt/#,cctvhome/#` |
| `HOST_PORT` / `HOST_BIND` | Host port and interface to publish on (default `8080`, `0.0.0.0`) |

All state (enabled topics, titles, views, groups, libraries) lives in `./data/dashboard.db`. Back up that directory.

## Security model

This is a trusted-LAN tool.

- The web UI and API have **no login** and speak plain HTTP. Do not port-forward it or expose it to the internet. Use `HOST_BIND` to limit it to one LAN interface if the host has several.
- Component libraries are third-party code. The server fetches and compiles them, and the browser runs them. The UI asks you to confirm trust before adding one. Only `https://` registry URLs and `github.com` repositories are accepted.
- MQTT TLS is optional and independent of the web UI.

## Widgets

Each topic is detected from its latest payload. Zigbee2mqtt-style JSON is recognised by its keys:

| Payload | Widget |
| --- | --- |
| `contact` boolean | Door/window contact (CLOSED / OPEN) |
| `occupancy`, `motion` or `presence` boolean | Motion (MOTION / CLEAR) |
| `temperature` and/or `humidity` | Climate |
| `state` + `power`/`energy`/`current`/`voltage` | Smart plug (toggle + power) |
| `state` + `brightness`/`color_temp` | Light |
| `state` | Switch |
| Plain number | Sensor |
| Anything else | Raw value |

Toggles publish `{"state":"ON"}` (JSON devices) or `ON` (plain devices) to `<topic>/set`, unless the widget has a custom command topic.

Override the detected type, system, title or library per topic in **Settings → Topics**.

## Views and groups

A view holds groups, and a group holds widgets. For example, a **Systems** view with groups POWER, CLIMATE, LIGHTING and SECURITY. **GENERATE SYSTEMS** builds that view from the detected systems. Use **EDIT** on the dashboard to move widgets between groups, rename or delete groups, and delete views.

## Component libraries

**Settings → Component libraries**:

1. Paste a shadcn registry item URL (for example `https://www.ff.bio/r/eva-all.json`) or a GitHub repository URL.
2. Tick the trust box and add it. The server downloads the source, installs its npm dependencies, and bundles it inside the container. No image rebuild is needed.
3. Map each slot (switch, meter, progress, stat tile, status plate, shell) to one of the library's exports. Matching names are filled in automatically (`EvaSwitch`, `EvaMeter`, and so on).
4. Choose the default library, or assign one per topic or to a selection in bulk.

Unmapped slots fall back to the built-in retro controls.

## Development

```sh
cd server && npm install && npm test          # detection and command tests
cd server && npm run dev                      # API on :8080 (set MQTT_URL)
cd web && npm install && npm run dev          # Vite on :5173, proxies /api, /ws and /libs to :8080
```

## Layout

```
server/src/mqtt.ts        MQTT connection, latest value per topic
server/src/detect.ts      payload → widget type, commands
server/src/db.ts          SQLite schema and prepared statements
server/src/api.ts         REST API and state snapshot
server/src/libraries.ts   registry / GitHub fetch, npm install, esbuild bundling
web/src/state/            live state (REST + WebSocket)
web/src/libs/             library loader and slot renderers
web/src/widgets/          widget panels and built-in retro controls
web/src/pages/            Dashboard and Settings
```
