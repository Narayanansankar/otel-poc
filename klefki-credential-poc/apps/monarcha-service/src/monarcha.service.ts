import { randomUUID } from 'crypto';
import { Injectable } from '@nestjs/common';
import { serviceFail } from '@klefki-poc/contracts';

/**
 * Klefki analog: KlefkiMonarchaClientService.createCredential
 * → POST {KLEFKI_MONARCH_CLIENT_BASE_URL}/credential/create
 */
@Injectable()
export class MonarchaService {
  create(body: {
    credentialTemplateId?: string;
    holderEmail?: string;
    mintVc?: boolean;
    amount?: number;
  }): { ok: true; credentialId: string; minted: boolean } {
    if (typeof body.amount === 'number' && body.amount <= 0) {
      serviceFail(
        400,
        'INVALID_AMOUNT',
        'amount must be a positive issuance fee; amount is invalid',
      );
    }

    const email = body.holderEmail ?? '';
    if (email.includes('declined@')) {
      serviceFail(
        402,
        'CREDENTIAL_CREATE_DECLINED',
        'issuer policy declined this credential create request',
      );
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      serviceFail(400, 'INVALID_HOLDER', 'holderEmail is not a valid email');
    }

    return {
      ok: true,
      credentialId: randomUUID(),
      minted: body.mintVc === true,
    };
  }
}
