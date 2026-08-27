import { randomBytes } from 'crypto';
import { Injectable } from '@nestjs/common';
import { serviceFail } from '@klefki-poc/contracts';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Real-looking ETH addresses that simulate specific RPC failure modes.
// These are used in the sample dataset so the CSV looks authentic.
const RATE_LIMITED_ADDRS = new Set([
  '0x5B38Da6a701c568545dCfcB03FcB875f56beddC4',
]);
const CONGESTED_ADDRS = new Set([
  '0xAb8483F64d9C6d1EcF9b849Ae677dD3315835cb2',
]);
const CHAIN_DOWN_ADDRS = new Set([
  '0x617F2E2fD72FD9D5503197092AC168c91465E7f2',
]);
const RESTRICTED_ADDRS = new Set([
  '0x4B20993Bc481177ec7E8f571ceCaE8A9e22C02db',
]);

@Injectable()
export class OnchainService {
  private readonly once = new Map<string, number>();

  reset(): { ok: true } {
    this.once.clear();
    return { ok: true };
  }

  async mint(orderId: string, walletAddress: string): Promise<{ ok: true; txHash: string }> {
    void orderId;

    await sleep(280 + Math.floor(Math.random() * 150));

    // Legacy magic strings (used by single-issue scenario buttons)
    if (walletAddress === 'restricted-rpc-wallet' || RESTRICTED_ADDRS.has(walletAddress)) {
      serviceFail(403, 'RPC endpoint access restricted for this API key — request denied by provider');
    }

    if (walletAddress === 'rate-limited-wallet' || RATE_LIMITED_ADDRS.has(walletAddress)) {
      const n = this.once.get(walletAddress) ?? 0;
      this.once.set(walletAddress, n + 1);
      if (n === 0) {
        serviceFail(429, 'rate limited by RPC provider — too many requests, try again later');
      }
      return { ok: true, txHash: this.txHash() };
    }

    if (walletAddress === 'congested-rpc-wallet' || CONGESTED_ADDRS.has(walletAddress)) {
      const n = this.once.get(walletAddress) ?? 0;
      this.once.set(walletAddress, n + 1);
      if (n === 0) {
        serviceFail(503, 'upstream RPC node timeout — request did not complete, chain state unknown');
      }
      return { ok: true, txHash: this.txHash() };
    }

    if (walletAddress === 'chain-down-wallet' || CHAIN_DOWN_ADDRS.has(walletAddress)) {
      serviceFail(503, 'chain RPC is down — upstream node unreachable');
    }

    if (walletAddress === 'invalid-wallet-format') {
      serviceFail(400, 'walletAddress is not a valid checksummed address');
    }

    if (walletAddress.startsWith('0x') && walletAddress.length === 42) {
      return { ok: true, txHash: this.txHash() };
    }

    serviceFail(400, 'walletAddress is not a valid checksummed address');
  }

  private txHash(): string {
    return `0x${randomBytes(16).toString('hex')}`;
  }
}
