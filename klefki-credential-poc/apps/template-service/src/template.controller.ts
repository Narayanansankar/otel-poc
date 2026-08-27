import { Body, Controller, Get, Inject, Post } from '@nestjs/common';
import { TemplateService } from './template.service';

@Controller()
export class TemplateController {
  constructor(@Inject(TemplateService) private readonly templates: TemplateService) {}

  @Get('health')
  health(): { ok: true } {
    return { ok: true };
  }

  /** Analog of validating an issue request against a Klefki credential template. */
  @Post('resolve')
  resolve(@Body() body: { credentialTemplateId?: string }) {
    return this.templates.resolve(body.credentialTemplateId ?? '');
  }
}
