import { Injectable, Logger } from '@nestjs/common';
import {
  rectifyStudentRecords,
  type RectifiedStudentRecord,
  type StudentUploadRecord,
} from '@klefki-poc/contracts';
import { chatComplete, isAiConfigured } from './ai-client';

interface AiEmailResult {
  index: number;
  original: string;
  corrected: string;
  changed: boolean;
  reason: string;
}

const SYSTEM_PROMPT = `You are an email address validator for a university credential issuance system.
Your task is to detect and fix typos in student email addresses so credentials reach the right inbox.

Rules:
- Fix common domain typos: gamil.com→gmail.com, gmial.com→gmail.com, yahooo.com→yahoo.com, outlok.com→outlook.com, hotmial.com→hotmail.com, etc.
- Fix TLD typos: .cmo→.com, .con→.com, .comm→.com, .ogr→.org
- Normalize to lowercase, remove stray spaces
- If you are not confident the correction is right, keep the original
- Never invent a new email; only fix obvious typos

Respond ONLY with a JSON array, no extra text:
[{"index": 0, "original": "...", "corrected": "...", "changed": true, "reason": "..."}]`;

@Injectable()
export class AiEmailService {
  private readonly log = new Logger(AiEmailService.name);

  /**
   * AI-enhanced batch email rectification.
   * Falls back to the heuristic rectifier if AI is not configured or fails.
   */
  async rectifyStudentRecords(
    students: StudentUploadRecord[],
  ): Promise<RectifiedStudentRecord[]> {
    if (!isAiConfigured()) {
      this.log.log('AI not configured — using heuristic email rectifier only');
      return rectifyStudentRecords(students);
    }

    const heuristic = rectifyStudentRecords(students);

    try {
      const emailList = students.map((s, i) => ({ index: i, email: s.emailAddress }));

      const userPrompt = `Review and fix these ${students.length} student email address(es).
Return a JSON array with one entry per email.

Emails:
${JSON.stringify(emailList, null, 2)}`;

      const response = await chatComplete(
        [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
        { json: false, maxTokens: 800, timeoutMs: 20000, mini: false },
      );

      if (!response) {
        this.log.warn('AI returned null — using heuristic results');
        return heuristic;
      }

      const aiResults = JSON.parse(response.content) as AiEmailResult[];

      // Merge: use AI correction when it changed something AND is different from original
      // Keep heuristic for anything AI didn't cover or returned unchanged
      return heuristic.map((h, i) => {
        const ai = aiResults.find((r) => r.index === i);
        if (!ai || !ai.changed || ai.corrected === ai.original) return h;

        // AI found a fix — prefer it if it has higher confidence than heuristic (heuristic < 0.9)
        if (!h.isRectified || h.confidence < 0.9) {
          return {
            ...h,
            rectifiedEmail: ai.corrected,
            isRectified: ai.changed,
            confidence: 0.92,
            changeReason: `AI [${response.provider}]: ${ai.reason}`,
          };
        }

        return h;
      });
    } catch (err) {
      this.log.warn(`AI email rectification failed: ${err instanceof Error ? err.message : String(err)} — falling back to heuristic`);
      return heuristic;
    }
  }
}
