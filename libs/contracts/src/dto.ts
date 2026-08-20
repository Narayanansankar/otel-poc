import { IsInt, IsNumber, IsString, Min } from 'class-validator';
import type { CheckoutRequest } from './types';

export class CheckoutRequestDto implements CheckoutRequest {
  @IsString()
  sku!: string;

  @IsInt()
  @Min(1)
  quantity!: number;

  /** Intentionally no range check — payment-service owns amount validation. */
  @IsNumber()
  amount!: number;

  @IsString()
  cardNumber!: string;

  @IsString()
  notifyChannel!: string;

  @IsString()
  recipient!: string;

  @IsString()
  orderId!: string;

  @IsString()
  walletAddress!: string;
}
