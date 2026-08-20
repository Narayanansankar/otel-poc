import type { SpanRecord } from '@otel-poc/contracts';
import styles from './SpanWaterfall.module.css';

export function SpanWaterfall(props: { spans: SpanRecord[] }) {
  if (props.spans.length === 0) {
    return (
      <div>
        <h2>Span waterfall</h2>
        <p>Select an order.</p>
      </div>
    );
  }
  const times = props.spans.map((s) => new Date(s.timestamp).getTime());
  const min = Math.min(...times);
  const maxDur = Math.max(...props.spans.map((s) => s.duration_ms), 1);
  const window = Math.max(
    Math.max(...times) - min + maxDur,
    maxDur,
    1,
  );

  return (
    <div>
      <h2>Span waterfall</h2>
      <div className={styles.chart}>
        {props.spans.map((s) => {
          const offset = ((new Date(s.timestamp).getTime() - min) / window) * 100;
          const width = Math.max((s.duration_ms / window) * 100, 2);
          return (
            <div key={s.span_id} className={styles.row}>
              <span className="mono">
                {s.service}
                <br />
                {s.endpoint}
              </span>
              <div>
                <div
                  className={styles.bar}
                  style={{ marginLeft: `${offset}%`, width: `${width}%` }}
                />
              </div>
              <span className={`${styles.meta} mono`}>
                {s.status_code} · {s.duration_ms}ms
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
