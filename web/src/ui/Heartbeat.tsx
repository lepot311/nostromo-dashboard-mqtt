import { useEffect, useState } from 'react';
import { useDashboard } from '../state/DashboardContext';

/** Seconds of message traffic the heartbeat shows. */
const WINDOW = 60;
const WIDTH = 600;
const HEIGHT = 44;
const PAD = 5;

/**
 * The MQTT bus as a heartbeat line: messages received in each of the last 60 seconds. It draws only the
 * line and a glowing head, with no ticks or labels, so it stays a pulse rather than a chart.
 */
export function Heartbeat() {
  const { messageCount } = useDashboard();
  const [samples, setSamples] = useState<number[]>(() => new Array<number>(WINDOW).fill(0));

  useEffect(() => {
    let last = messageCount.current;
    const timer = window.setInterval(() => {
      const now = messageCount.current;
      const delta = now - last;
      last = now;
      setSamples((previous) => [...previous.slice(1), delta]);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [messageCount]);

  // The scale floors at 2 messages a second, so quiet spells still move without exaggerating single messages.
  const peak = Math.max(2, ...samples);
  const step = WIDTH / (WINDOW - 1);
  const ys = samples.map((value) => HEIGHT - PAD - (value / peak) * (HEIGHT - PAD * 2));
  // Stepped: each second holds its height across, then jumps to the next second's height.
  const path = ys
    .map((y, i) => (i === 0 ? `M 0 ${y.toFixed(1)}` : `H ${(i * step).toFixed(1)} V ${y.toFixed(1)}`))
    .join(' ');
  const headX = (WINDOW - 1) * step;
  const headY = ys[ys.length - 1];

  return (
    <div className="header-heartbeat" role="img" aria-label="MQTT messages per second over the last minute">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
        <line className="heartbeat-base" x1={0} x2={WIDTH} y1={HEIGHT - PAD} y2={HEIGHT - PAD} />
        <path className="heartbeat-line" d={path} vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="heartbeat-head" style={{ left: `${(headX / WIDTH) * 100}%`, top: `${(headY / HEIGHT) * 100}%` }} />
    </div>
  );
}
