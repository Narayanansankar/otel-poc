import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import { Response } from 'express';
import { extractTraceId } from '@otel-poc/contracts';
import { JsonRpcRequest, RpcNodeService } from './rpc.service';

@Controller()
export class RpcController {
  constructor(@Inject(RpcNodeService) private readonly rpc: RpcNodeService) {}

  @Get('health')
  health(): { ok: true } {
    return { ok: true };
  }

  @Get('chain/blocks')
  blocks() {
    return this.rpc.listBlocks();
  }

  @Post('rpc/:apiKey')
  @HttpCode(200)
  async rpcCall(
    @Param('apiKey') apiKey: string,
    @Body() body: JsonRpcRequest,
    @Res() res: Response,
    @Headers('traceparent') traceparent?: string,
  ): Promise<void> {
    const result = await this.rpc.handle(apiKey, body, extractTraceId(traceparent));
    res.status(result.httpStatus).json(result.payload);
  }
}
