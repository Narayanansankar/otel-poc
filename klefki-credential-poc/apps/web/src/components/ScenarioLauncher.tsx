import React from 'react';
import { SCENARIOS, type IssueRequest } from '@klefki-poc/contracts';
import styles from './ScenarioLauncher.module.css';

interface Props {
  disabled: boolean;
  activeScenarioId?: string;
  onLaunch: (scenarioId: string, req: IssueRequest) => void;
}

const SCENARIO_DESCRIPTIONS: Record<string, { title: string; badge: string; badgeColor: string; desc: string }> = {
  'happy-path': {
    title: 'Happy Path',
    badge: 'SUCCESS (200)',
    badgeColor: 'var(--accent-green)',
    desc: 'All 4 services succeed on attempt 1. Zero triage logs.',
  },
  'restricted-rpc': {
    title: 'Restricted RPC',
    badge: 'ABORT (403)',
    badgeColor: 'var(--accent-red)',
    desc: '403 Access Denied. Aborts immediately on attempt 1.',
  },
  'congested-rpc': {
    title: 'Congested RPC',
    badge: 'RETRY (503)',
    badgeColor: 'var(--accent-cyan)',
    desc: '503 timeout on attempt 1 -> auto-retry succeeds.',
  },
  'rate-limited-rpc': {
    title: 'Rate-Limited RPC',
    badge: 'RETRY (429)',
    badgeColor: 'var(--accent-cyan)',
    desc: '429 Rate limited -> auto-retry succeeds.',
  },
  'chain-down': {
    title: 'Chain RPC Down',
    badge: 'ESCALATE (503)',
    badgeColor: 'var(--accent-yellow)',
    desc: 'RPC unavailable. Retries 3x, then escalates to human.',
  },
  'transient-carrier': {
    title: 'Transient Carrier',
    badge: 'RETRY (503)',
    badgeColor: 'var(--accent-cyan)',
    desc: 'Notify carrier 503 -> auto-retry succeeds on attempt 2.',
  },
  'fixable-amount': {
    title: 'Fixable Amount (-25)',
    badge: 'RETRY WITH FIX',
    badgeColor: 'var(--accent-purple)',
    desc: 'Amount -25 -> triage applies Math.abs(amount) fix.',
  },
  'monarcha-decline': {
    title: 'Issuer Declined',
    badge: 'ESCALATE (402)',
    badgeColor: 'var(--accent-yellow)',
    desc: 'Issuer policy declined -> immediate escalate.',
  },
  'template-retired': {
    title: 'Retired Template',
    badge: 'ESCALATE (409)',
    badgeColor: 'var(--accent-yellow)',
    desc: 'Template retired/invalid -> escalate to human.',
  },
  'attempt-cap': {
    title: 'Attempt Cap Exceeded',
    badge: 'ESCALATE (CAP)',
    badgeColor: 'var(--accent-yellow)',
    desc: 'Permanent carrier failure -> 3 attempts then escalate.',
  },
};

export const ScenarioLauncher: React.FC<Props> = ({ disabled, activeScenarioId, onLaunch }) => {
  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h3 className={styles.title}>Requirement 9 Scenarios</h3>
        <span className={styles.subtitle}>Click any preset to trigger parallel issue & triage</span>
      </div>
      <div className={styles.grid}>
        {SCENARIOS.map((s) => {
          const meta = SCENARIO_DESCRIPTIONS[s.id] ?? {
            title: s.id,
            badge: 'TEST',
            badgeColor: 'var(--accent-primary)',
            desc: '',
          };
          const isActive = activeScenarioId === s.id;

          return (
            <button
              key={s.id}
              className={`${styles.card} ${isActive ? styles.active : ''}`}
              disabled={disabled}
              onClick={() => onLaunch(s.id, s.request)}
            >
              <div className={styles.topRow}>
                <span className={styles.cardTitle}>{meta.title}</span>
                <span className={styles.badge} style={{ borderColor: meta.badgeColor, color: meta.badgeColor }}>
                  {meta.badge}
                </span>
              </div>
              <p className={styles.cardDesc}>{meta.desc}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
};
