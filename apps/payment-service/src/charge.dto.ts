import { IsNumber, IsString } from 'class-validator';

export class ChargeDto {
  @IsNumber()
  amount!: number;

  @IsString()
  cardNumber!: string;
}
