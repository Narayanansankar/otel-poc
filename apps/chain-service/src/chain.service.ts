import { HttpService } from '@nestjs/axios';
import { Inject, Injectable } from '@nestjs/common';
import { AxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';

const RPC_URL = process.env.CHAIN_RPC_URL ?? 'http://127.0.0.1:4104';
const DEFAULT_KEY = process.env.CHAIN_RPC_KEY ?? 'local-dev-key';
const RESTRICTED_KEY = 'restricted-key';

interface JsonRpcSuccess {
  result?: { txHash: string };
  error?: { message: string };
}

@Injectable()
export class ChainService {
  constructor(@Inject(HttpService) private readonly http: HttpService) {}

  async mint(orderId: string, walletAddress: string, traceparent?: string): Promise<{
    ok: true;
    txHash: string;
  } | {
    ok: false;
    error: string;
    status: number;
  }> {
    const apiKey =
      walletAddress === 'restricted-rpc-wallet' ? RESTRICTED_KEY : DEFAULT_KEY;

    try {
      const { data, status } = await firstValueFrom(
        this.http.post<JsonRpcSuccess>(
          `${RPC_URL}/rpc/${apiKey}`,
          {
            jsonrpc: '2.0',
            method: 'eth_mintReceipt',
            params: [{ orderId, walletAddress }],
            id: 1,
          },
          {
            timeout: 600,
            validateStatus: () => true,
            headers: traceparent ? { traceparent } : {},
          },
        ),
      );

      if (status === 403) {
        return {
          ok: false,
          status: 403,
          error:
            'RPC endpoint access restricted for this API key — request denied by provider',
        };
      }

      if (data.error) {
        return {
          ok: false,
          status: 400,
          error: 'walletAddress is not a valid checksummed address',
        };
      }

      if (data.result?.txHash) {
        return { ok: true, txHash: data.result.txHash };
      }

      return {
        ok: false,
        status: 502,
        error: 'upstream RPC node returned an empty result',
      };
    } catch (err) {
      const ax = err as AxiosError;
      const code = ax.code ?? '';
      const msg = ax.message ?? String(err);
      if (
        code === 'ECONNABORTED' ||
        /timeout/i.test(msg) ||
        /aborted/i.test(msg)
      ) {
        return {
          ok: false,
          status: 503,
          error:
            'upstream RPC node timeout — request did not complete, chain state unknown',
        };
      }
      return {
        ok: false,
        status: 503,
        error: msg,
      };
    }
  }
}
