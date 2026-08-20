import { IsString } from 'class-validator';

export class NotifyDto {
  @IsString()
  channel!: string;

  @IsString()
  recipient!: string;
}
