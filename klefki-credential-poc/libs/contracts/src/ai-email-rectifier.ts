import type {
  EmailRectificationResult,
  RectifiedStudentRecord,
  StudentUploadRecord,
} from './types';

/**
 * Known top email service provider domains.
 */
export const CANONICAL_DOMAINS: string[] = [
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'proton.me',
  'protonmail.com',
  'zoho.com',
  'aol.com',
  'mail.com',
  'live.com',
  'msn.com',
  'ymail.com',
];

/**
 * Direct mapping for frequent typographical errors in email domains.
 */
export const DIRECT_DOMAIN_TYPOS: Record<string, string> = {
  'gamil.com': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gmaik.com': 'gmail.com',
  'gmaul.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gmeil.com': 'gmail.com',
  'g-mail.com': 'gmail.com',
  'gmaio.com': 'gmail.com',
  'gamil.co': 'gmail.com',
  'gmail.cmo': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'gmail.coom': 'gmail.com',
  'gmail.cpm': 'gmail.com',
  'yhoo.com': 'yahoo.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yhaoo.com': 'yahoo.com',
  'yaoo.com': 'yahoo.com',
  'yaho.co': 'yahoo.com',
  'yahoo.cmo': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'outlok.com': 'outlook.com',
  'outloo.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'outlock.com': 'outlook.com',
  'otlook.com': 'outlook.com',
  'outlook.cmo': 'outlook.com',
  'outlook.con': 'outlook.com',
  'hotmial.com': 'hotmail.com',
  'hotmai.com': 'hotmail.com',
  'hotmaill.com': 'hotmail.com',
  'hotmil.com': 'hotmail.com',
  'homail.com': 'hotmail.com',
  'hotmail.cmo': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'icld.com': 'icloud.com',
  'iclod.com': 'icloud.com',
  'iclou.com': 'icloud.com',
  'icloud.cmo': 'icloud.com',
  'prton.me': 'proton.me',
  'protonmai.com': 'protonmail.com',
  'zho.com': 'zoho.com',
};

/**
 * Top Level Domain typo corrections.
 */
export const TLD_TYPOS: Record<string, string> = {
  cmo: 'com',
  con: 'com',
  cm: 'com',
  comm: 'com',
  coom: 'com',
  cpm: 'com',
  xom: 'com',
  ogr: 'org',
  orgg: 'org',
  eduu: 'edu',
  eud: 'edu',
  nett: 'net',
};

/**
 * Calculates Levenshtein edit distance between two strings.
 */
export function levenshteinDistance(a: string, b: string): number {
  const an = a ? a.length : 0;
  const bn = b ? b.length : 0;
  if (an === 0) return bn;
  if (bn === 0) return an;

  const matrix: number[][] = [];
  for (let i = 0; i <= bn; i++) matrix[i] = [i];
  for (let j = 0; j <= an; j++) matrix[0]![j] = j;

  for (let i = 1; i <= bn; i++) {
    for (let j = 1; j <= an; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i]![j] = matrix[i - 1]![j - 1]!;
      } else {
        matrix[i]![j] = Math.min(
          matrix[i - 1]![j - 1]! + 1, // substitution
          matrix[i]![j - 1]! + 1,     // insertion
          matrix[i - 1]![j]! + 1,     // deletion
        );
      }
    }
  }

  return matrix[bn]![an]!;
}

/**
 * Computes similarity ratio between 0.0 and 1.0 based on edit distance.
 */
export function stringSimilarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1.0;
  const dist = levenshteinDistance(a, b);
  return Math.max(0, 1 - dist / maxLen);
}

/**
 * AI & Heuristic Email Rectifier.
 * Detects domain typos, TLD misspellings, and syntax anomalies.
 */
export function rectifyEmail(rawEmail: string): EmailRectificationResult {
  const original = (rawEmail ?? '').trim();
  if (!original) {
    return {
      originalEmail: original,
      rectifiedEmail: original,
      isRectified: false,
      confidence: 0,
      changeReason: 'Empty email provided',
    };
  }

  // 1. Basic cleanup: lower-case, remove trailing/leading punctuation, spaces around @
  let cleaned = original.toLowerCase().replace(/\s+/g, '').replace(/[;,]+$/, '');
  cleaned = cleaned.replace(/@@+/g, '@');

  const atIndex = cleaned.lastIndexOf('@');
  if (atIndex <= 0 || atIndex === cleaned.length - 1) {
    return {
      originalEmail: original,
      rectifiedEmail: cleaned,
      isRectified: cleaned !== original,
      confidence: 0.3,
      changeReason: cleaned !== original ? 'Fixed email syntax' : 'Invalid email format',
    };
  }

  const username = cleaned.slice(0, atIndex);
  let domain = cleaned.slice(atIndex + 1);

  // 2. Check Direct Typo Map
  if (DIRECT_DOMAIN_TYPOS[domain]) {
    const targetDomain = DIRECT_DOMAIN_TYPOS[domain]!;
    const rectified = `${username}@${targetDomain}`;
    return {
      originalEmail: original,
      rectifiedEmail: rectified,
      isRectified: true,
      confidence: 0.98,
      changeReason: `Rectified domain typo: "${domain}" -> "${targetDomain}"`,
      suggestedDomain: targetDomain,
    };
  }

  // 3. Check TLD typo (e.g. domain.cmo -> domain.com)
  const parts = domain.split('.');
  if (parts.length >= 2) {
    const tld = parts[parts.length - 1]!;
    if (TLD_TYPOS[tld]) {
      const fixedTld = TLD_TYPOS[tld]!;
      parts[parts.length - 1] = fixedTld;
      domain = parts.join('.');
      if (DIRECT_DOMAIN_TYPOS[domain]) {
        domain = DIRECT_DOMAIN_TYPOS[domain]!;
      }
      const rectified = `${username}@${domain}`;
      return {
        originalEmail: original,
        rectifiedEmail: rectified,
        isRectified: true,
        confidence: 0.95,
        changeReason: `Rectified TLD typo: ".${tld}" -> ".${fixedTld}"`,
        suggestedDomain: domain,
      };
    }
  }

  // 4. Fuzzy Levenshtein matching against Canonical Domains
  let bestMatch: { domain: string; similarity: number; distance: number } | null = null;

  for (const canon of CANONICAL_DOMAINS) {
    const dist = levenshteinDistance(domain, canon);
    const sim = stringSimilarity(domain, canon);

    // Accept if edit distance is 1 or 2, and similarity > 0.72
    if ((dist <= 2 || sim >= 0.72) && (!bestMatch || sim > bestMatch.similarity)) {
      bestMatch = { domain: canon, similarity: sim, distance: dist };
    }
  }

  if (bestMatch && bestMatch.domain !== domain) {
    const rectified = `${username}@${bestMatch.domain}`;
    return {
      originalEmail: original,
      rectifiedEmail: rectified,
      isRectified: true,
      confidence: Math.round(bestMatch.similarity * 100) / 100,
      changeReason: `AI matched "${domain}" to "${bestMatch.domain}" (similarity ${Math.round(bestMatch.similarity * 100)}%)`,
      suggestedDomain: bestMatch.domain,
    };
  }

  // 5. No domain changes needed or matched
  const rectified = `${username}@${domain}`;
  const isChanged = rectified !== original;

  return {
    originalEmail: original,
    rectifiedEmail: rectified,
    isRectified: isChanged,
    confidence: isChanged ? 0.9 : 1.0,
    changeReason: isChanged ? 'Normalized whitespace and casing' : undefined,
  };
}

/**
 * Batch rectification of student records.
 */
export function rectifyStudentRecords(
  students: StudentUploadRecord[],
): RectifiedStudentRecord[] {
  return (students || []).map((st, idx) => {
    const res = rectifyEmail(st.emailAddress);
    return {
      ...st,
      id: st.id ?? `student-${idx + 1}-${Date.now()}`,
      rectifiedEmail: res.rectifiedEmail,
      isRectified: res.isRectified,
      confidence: res.confidence,
      changeReason: res.changeReason,
      selected: true,
    };
  });
}
