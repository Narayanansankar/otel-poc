import { DEFAULT_ISSUE, type IssueRequest } from './types';

export interface Scenario {
  id: string;
  request: IssueRequest;
}

export const SCENARIOS: Scenario[] = [
  { id: 'happy-path', request: { ...DEFAULT_ISSUE } },
  {
    id: 'restricted-rpc',
    request: { ...DEFAULT_ISSUE, walletAddress: 'restricted-rpc-wallet' },
  },
  {
    id: 'congested-rpc',
    request: { ...DEFAULT_ISSUE, walletAddress: 'congested-rpc-wallet' },
  },
  {
    id: 'rate-limited-rpc',
    request: { ...DEFAULT_ISSUE, walletAddress: 'rate-limited-wallet' },
  },
  {
    id: 'chain-down',
    request: { ...DEFAULT_ISSUE, walletAddress: 'chain-down-wallet' },
  },
  {
    id: 'transient-carrier',
    request: { ...DEFAULT_ISSUE, recipient: 'always-fail@test.local' },
  },
  {
    id: 'fixable-amount',
    request: { ...DEFAULT_ISSUE, amount: -25.0 },
  },
  {
    id: 'monarcha-decline',
    request: { ...DEFAULT_ISSUE, holderEmail: 'declined@example.com' },
  },
  {
    id: 'template-retired',
    request: { ...DEFAULT_ISSUE, credentialTemplateId: 'tmpl-retired-badge' },
  },
  {
    id: 'attempt-cap',
    request: { ...DEFAULT_ISSUE, recipient: 'permanently-fails@test.local' },
  },
];
