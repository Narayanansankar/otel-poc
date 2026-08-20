import { IsString } from 'class-validator';

export class MintDto {
  @IsString()
  orderId!: string;

  @IsString()
  walletAddress!: string;
}
