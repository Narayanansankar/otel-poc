import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { bindRequestLogger } from '@otel-poc/contracts';
import { logStore } from './log-store';
import { mongoModuleOptions } from './mongo';
import { RpcController } from './rpc.controller';
import { RpcNodeService } from './rpc.service';
import { Block, BlockSchema, Receipt, ReceiptSchema } from './schemas';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MongooseModule.forRootAsync({ useFactory: mongoModuleOptions }),
    MongooseModule.forFeature([
      { name: Block.name, schema: BlockSchema },
      { name: Receipt.name, schema: ReceiptSchema },
    ]),
  ],
  controllers: [RpcController],
  providers: [RpcNodeService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(bindRequestLogger('chain-rpc-node', logStore)).forRoutes('*');
  }
}
