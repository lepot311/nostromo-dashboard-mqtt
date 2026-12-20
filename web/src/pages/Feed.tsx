import { useState } from 'react';
import { useDashboard } from '../state/DashboardContext';
import { UiButton, UiTabs } from '../ui/kit';
import type { FeedMessage } from '../types';

/** How many messages the feed lists. */
const SHOWN = 100;

type Scope = 'enabled' | 'all';

/** Live MQTT messages, newest first. Shows the enabled widgets' topics by default, or every topic. */
export function FeedPage() {
  const { state, feed } = useDashboard();
  const [scope, setScope] = useState<Scope>('enabled');
  // While paused the list keeps the messages it showed when paused; new ones still arrive and show on resume.
  const [frozen, setFrozen] = useState<FeedMessage[] | null>(null);
  if (!state) return <p className="ui-dim">ESTABLISHING LINK…</p>;

  const enabled = new Set(state.topics.filter((t) => t.enabled).map((t) => t.topic));
  const source = frozen ?? feed;
  const rows = source.filter((m) => scope === 'all' || enabled.has(m.topic)).slice(0, SHOWN);

  return (
    <div className="feed-page">
      <div className="feed-controls">
        <UiTabs
          items={[
            { value: 'enabled', label: 'ENABLED WIDGETS' },
            { value: 'all', label: 'ALL MESSAGES' },
          ]}
          value={scope}
          onChange={(next) => setScope(next as Scope)}
        />
        <UiButton variant="tab" active={frozen !== null} onClick={() => setFrozen(frozen ? null : feed)}>
          {frozen ? 'RESUME' : 'PAUSE'}
        </UiButton>
      </div>
      {rows.length === 0 ? (
        <p className="ui-dim">NO MESSAGES YET.</p>
      ) : (
        <ol className="feed-list">
          {rows.map((message, index) => (
            <li key={`${message.t}-${message.topic}-${index}`} className="feed-row">
              <time className="feed-time">{new Date(message.t).toLocaleTimeString()}</time>
              <span className="feed-topic">{message.topic}</span>
              <span className="feed-payload">{message.payload}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
