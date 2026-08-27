import { IsArray, IsBoolean, IsNumber, IsOptional, IsString } from 'class-validator';
import type { BulkIssueRequest, IssueRequest, RectifiedStudentRecord } from './types';

export class IssueRequestDto implements IssueRequest {
  @IsOptional()
  @IsString()
  batchId?: string;

  @IsOptional()
  @IsString()
  sku?: string;

  @IsString()
  credentialTemplateId!: string;

  @IsOptional()
  @IsNumber()
  quantity?: number;

  @IsNumber()
  amount!: number;

  @IsString()
  holderEmail!: string;

  @IsString()
  notifyChannel!: string;

  @IsString()
  recipient!: string;

  @IsString()
  orderId!: string;

  @IsString()
  walletAddress!: string;

  @IsOptional()
  @IsBoolean()
  mintVc?: boolean;
}

export class BulkIssueRequestDto implements BulkIssueRequest {
  @IsOptional()
  @IsString()
  batchId?: string;

  @IsOptional()
  @IsString()
  credentialTemplateId?: string;

  @IsArray()
  students!: RectifiedStudentRecord[];
}
