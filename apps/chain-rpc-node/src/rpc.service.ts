import { createHash, randomBytes } from 'crypto';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Block, BlockDocument, Receipt, ReceiptDocument } from './schemas';

export const RESTRICTED_API_KEY = 'restricted-key';

export interface JsonRpcRequest {
  jsonrpc: string;
  method: string;
  params?: unknown;
  id: number | string;
}

@Injectable()
export class RpcNodeService {
  constructor(
    @InjectModel(Block.name) private readonly blocks: Model<BlockDocument>,
    @InjectModel(Receipt.name) private readonly receipts: Model<ReceiptDocument>,
  ) {}

  async listBlocks() {
    const receipts = await this.receipts.find().sort({ created_at: -1 }).limit(50).lean();
    const blocks = await this.blocks.find().sort({ number: -1 }).limit(50).lean();
    return { blocks, receipts };
  }

  isValidAddress(walletAddress: string): boolean {
    return /^0x[0-9a-fA-F]{40}$/.test(walletAddress);
  }

  async handle(apiKey: string, body: JsonRpcRequest, traceId?: string): Promise<{
    httpStatus: number;
    payload: unknown;
  }> {
    if (apiKey === RESTRICTED_API_KEY) {
      return {
        httpStatus: 403,
        payload: {
          jsonrpc: '2.0',
          id: body.id,
          error: {
            code: -32003,
            message: 'API key is not permitted to call this endpoint',
          },
        },
      };
    }

    const params = (Array.isArray(body.params) ? body.params[0] : body.params) as {
      orderId?: string;
      walletAddress?: string;
    } | undefined;
    const walletAddress = params?.walletAddress ?? '';
    const orderId = params?.orderId ?? '';

    if (walletAddress === 'congested-rpc-wallet') {
      await new Promise((r) => setTimeout(r, 5000));
    }

    if (walletAddress === 'invalid-wallet-format' || !this.isValidAddress(walletAddress)) {
      return {
        httpStatus: 200,
        payload: {
          jsonrpc: '2.0',
          id: body.id,
          error: {
            code: -32602,
            message: 'invalid wallet address: expected 0x-prefixed 20-byte hex',
          },
        },
      };
    }

    const txHash =
      '0x' +
      createHash('sha256')
        .update(`${orderId}:${walletAddress}:${randomBytes(8).toString('hex')}`)
        .digest('hex');

    const last = await this.blocks.findOne().sort({ number: -1 }).lean();
    const number = (last?.number ?? 0) + 1;
    const blockHash = '0x' + createHash('sha256').update(txHash + String(number)).digest('hex');
    const created_at = new Date();
    await this.blocks.create({ number, hash: blockHash, created_at });
    await this.receipts.create({
      txHash,
      orderId,
      walletAddress,
      blockNumber: number,
      trace_id: traceId,
      created_at,
    });

    return {
      httpStatus: 200,
      payload: {
        jsonrpc: '2.0',
        id: body.id,
        result: { txHash, blockNumber: number, blockHash },
      },
    };
  }
}
