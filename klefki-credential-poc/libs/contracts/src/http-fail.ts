import { HttpException } from '@nestjs/common';

export function serviceFail(status: number, error: string, detail?: string): never {
  throw new HttpException(
    { ok: false, error, detail, message: detail ?? error },
    status,
  );
}
