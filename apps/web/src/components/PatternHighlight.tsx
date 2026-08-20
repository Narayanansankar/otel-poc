import {
  FIXABLE_INPUT_PATTERNS,
  RESTRICTED_PATTERNS,
  TRANSIENT_PATTERNS,
} from '@otel-poc/contracts';
import styles from './PatternHighlight.module.css';

function highlight(text: string, source: string | null): { parts: string[]; match?: string } {
  if (!source) return { parts: [text] };
  try {
    const re = new RegExp(source, 'i');
    const found = text.match(re);
    if (!found || found.index === undefined) return { parts: [text] };
    const start = found.index;
    const end = start + found[0].length;
    return {
      parts: [text.slice(0, start), found[0], text.slice(end)],
      match: found[0],
    };
  } catch {
    return { parts: [text] };
  }
}

export function PatternHighlight(props: {
  errorMessage: string;
  matchedPattern: string | null;
}) {
  const known = [
    ...RESTRICTED_PATTERNS,
    ...TRANSIENT_PATTERNS,
    ...FIXABLE_INPUT_PATTERNS.map((f) => f.match),
  ];
  const source =
    props.matchedPattern && !props.matchedPattern.startsWith('status_code')
      ? props.matchedPattern
      : (known.find((p) => p.test(props.errorMessage))?.source ?? props.matchedPattern);

  const { parts } = highlight(props.errorMessage, source);

  return (
    <div className={`${styles.block} mono`}>
      {parts.length === 3 ? (
        <>
          {parts[0]}
          <mark>{parts[1]}</mark>
          {parts[2]}
        </>
      ) : (
        props.errorMessage
      )}
      {props.matchedPattern ? (
        <div style={{ marginTop: 6, color: 'var(--muted)' }}>
          matched: {props.matchedPattern}
        </div>
      ) : null}
    </div>
  );
}
