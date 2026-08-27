import { Injectable } from '@nestjs/common';
import { serviceFail } from '@klefki-poc/contracts';

/**
 * Klefki analog: credential template lookup / “is this issue request valid
 * against a template”. Not a Klefki NestJS production module.
 */
@Injectable()
export class TemplateService {
  private templates: Record<string, { title: string; issuable: boolean }> = {
    'tmpl-classic-diploma': { title: 'Classic Diploma', issuable: true },
    'tmpl-retired-badge': { title: 'Retired Badge', issuable: false },
    'tmpl-workshop-cert': { title: 'Workshop Cert', issuable: true },
  };

  resolve(credentialTemplateId: string): { ok: true; title: string } {
    const tmpl = this.templates[credentialTemplateId];
    if (!tmpl) {
      serviceFail(404, 'TEMPLATE_NOT_FOUND', 'no credential template with that id');
    }
    if (!tmpl.issuable) {
      serviceFail(
        409,
        'TEMPLATE_NOT_ISSUABLE',
        'credential template is retired and cannot be issued',
      );
    }
    return { ok: true, title: tmpl.title };
  }
}
