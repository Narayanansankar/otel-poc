import type { CheckoutRequest } from './types';
import { DEFAULT_CHECKOUT, DECLINED_CARD } from './types';

export interface ScenarioDef {
  id: string;
  title: string;
  summary: string;
  request: CheckoutRequest;
}

export const SCENARIOS: ScenarioDef[] = [
  {
    id: 'happy-path',
    title: 'Happy path',
    summary: 'In-stock SKU, Luhn-valid card, ordinary mailbox, valid wallet — every step succeeds on attempt 1.',
    request: { ...DEFAULT_CHECKOUT, orderId: 'ord_happy' },
  },
  {
    id: 'restricted-rpc',
    title: 'Restricted RPC — immediate stop',
    summary: 'walletAddress restricted-rpc-wallet → ABORT on attempt 1, no retry.',
    request: {
      ...DEFAULT_CHECKOUT,
      orderId: 'ord_restricted',
      walletAddress: 'restricted-rpc-wallet',
    },
  },
  {
    id: 'congested-rpc',
    title: 'Transient RPC congestion',
    summary: 'congested-rpc-wallet → RETRY_AS_IS then escalate at the attempt cap.',
    request: {
      ...DEFAULT_CHECKOUT,
      orderId: 'ord_congested',
      walletAddress: 'congested-rpc-wallet',
    },
  },
  {
    id: 'greylist-mail',
    title: 'Transient carrier/mail outage',
    summary: 'always-fail@test.local greylist — deferred once, accepted on retry.',
    request: {
      ...DEFAULT_CHECKOUT,
      orderId: 'ord_greylist',
      recipient: 'always-fail@test.local',
    },
  },
  {
    id: 'fixable-amount',
    title: 'Fixable bad input',
    summary: 'amount -25.00 → RETRY_WITH_FIX, then succeeds with Math.abs.',
    request: {
      ...DEFAULT_CHECKOUT,
      orderId: 'ord_fix_amount',
      amount: -25.0,
    },
  },
  {
    id: 'card-decline',
    title: 'Ambiguous decline',
    summary: 'Issuer-decline test PAN (Luhn-valid 4000…0002) → 402, ESCALATE_TO_HUMAN, exactly 1 call.',
    request: {
      ...DEFAULT_CHECKOUT,
      orderId: 'ord_decline',
      cardNumber: DECLINED_CARD,
    },
  },
  {
    id: 'stock-shortage',
    title: 'Ambiguous stock shortage',
    summary: 'sku-limited-hoodie seeded at 0 → 409, ESCALATE_TO_HUMAN.',
    request: {
      ...DEFAULT_CHECKOUT,
      sku: 'sku-limited-hoodie',
      orderId: 'ord_oos',
    },
  },
  {
    id: 'attempt-cap',
    title: 'Attempt cap',
    summary: 'permanently-fails@test.local — retry until cap, then escalate.',
    request: {
      ...DEFAULT_CHECKOUT,
      orderId: 'ord_cap',
      recipient: 'permanently-fails@test.local',
    },
  },
];
