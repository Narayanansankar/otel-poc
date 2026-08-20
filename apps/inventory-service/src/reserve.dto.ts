import { IsInt, IsString, Min } from 'class-validator';

export class ReserveDto {
  @IsString()
  sku!: string;

  @IsInt()
  @Min(1)
  quantity!: number;
}
