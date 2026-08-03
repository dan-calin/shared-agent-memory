'use strict';

// Secret detection is deliberately dependency-free so the guarded memory server
// can be copied beside the store and run without installing another package.
// Findings contain only a category and structural path; never echo the candidate.

const PATTERNS = [
  ['private key', /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/g],
  ['private key', /-----BEGIN PGP PRIVATE KEY BLOCK-----/g],
  ['OpenAI/Anthropic-style API key', /\bsk-[A-Za-z0-9_-]{20,}\b/g],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g],
  ['GitLab token', /\bglpat-[A-Za-z0-9_-]{20,}\b/g],
  ['AWS access key ID', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['Google OAuth client secret', /\bGOCSPX-[0-9A-Za-z_-]{20,}\b/g],
  ['Slack token', /\bxox[baprs]-[0-9A-Za-z-]{20,}\b/g],
  ['Stripe secret key', /\b(?:sk|rk)_(?:live|test)_[0-9A-Za-z]{16,}\b/g],
  ['npm token', /\bnpm_[0-9A-Za-z]{20,}\b/g],
  ['PyPI token', /\bpypi-[0-9A-Za-z_-]{40,}\b/g],
  ['SendGrid key', /\bSG\.[0-9A-Za-z_-]{16,}\.[0-9A-Za-z_-]{20,}\b/g],
  ['JWT or session token', /\beyJ[0-9A-Za-z_-]{8,}\.eyJ[0-9A-Za-z_-]{8,}\.[0-9A-Za-z_-]{8,}\b/g],
  ['authorization credential', /\b(?:Bearer|Basic)\s+[0-9A-Za-z._~+/-]{16,}={0,2}\b/gi],
  ['credential-bearing URL', /\b[a-z][a-z0-9+.-]*:\/\/[^/\s:@]+:[^/\s@]{8,}@/gi],
  ['signed URL credential', /[?&](?:sig|signature|token)=[0-9A-Za-z%_+/=-]{16,}/gi],
];

const ASSIGNMENT_RE =
  /\b(?:[a-z0-9]+[_-])*(?:api[_-]?key|secret(?:[_-]?key)?|token|password|passwd|pwd|client[_-]?secret|access[_-]?key|private[_-]?key|authorization|credential|cookie|session|connection[_-]?string|database[_-]?url)\b\s*[:=]\s*(?:"([^"\r\n]+)"|'([^'\r\n]+)'|([^\s,;}]+))/gi;

const OPAQUE_TOKEN_RE = /[A-Za-z0-9_+/=-]{40,}/g;

function isPlaceholder(value) {
  const normalized = String(value)
    .trim()
    .replace(/^["']|["']$/g, '')
    .toLowerCase();
  if (!normalized) return true;
  if (/^\*+$/.test(normalized) || /^x{4,}$/.test(normalized)) return true;
  if (/^\$\{[a-z_][a-z0-9_]*\}$/i.test(normalized)) return true;
  if (/^[<[]\s*(?:redacted|masked|hidden|unset|example|sample|dummy|your[-_ ].*|replace[-_ ].*)\s*[>\]]$/i.test(normalized)) {
    return true;
  }
  return /^(?:redacted|masked|hidden|unset|not[-_ ]?set|null|none|example|sample|dummy|fake|test|changeme|your[-_ ].*|replace[-_ ].*)$/i
    .test(normalized);
}

function entropy(text) {
  const counts = new Map();
  for (const char of text) counts.set(char, (counts.get(char) || 0) + 1);
  let result = 0;
  for (const count of counts.values()) {
    const p = count / text.length;
    result -= p * Math.log2(p);
  }
  return result;
}

function looksLikeOpaqueSecret(token) {
  if (isPlaceholder(token)) return false;
  if (/^[a-f0-9]+$/i.test(token)) return false; // commit IDs and checksums
  if (/^[A-Z0-9_]+$/.test(token)) return false; // constants / long env names
  const classes = [
    /[a-z]/.test(token),
    /[A-Z]/.test(token),
    /[0-9]/.test(token),
    /[_+/=-]/.test(token),
  ].filter(Boolean).length;
  return classes >= 3 && entropy(token) >= 4.3;
}

function scanString(text, path) {
  const findings = [];
  const value = String(text);

  for (const [type, regex] of PATTERNS) {
    regex.lastIndex = 0;
    if (regex.test(value)) findings.push({ type, path });
  }

  ASSIGNMENT_RE.lastIndex = 0;
  let assignment;
  while ((assignment = ASSIGNMENT_RE.exec(value)) !== null) {
    const candidate = assignment[1] || assignment[2] || assignment[3] || '';
    if (!isPlaceholder(candidate)) {
      findings.push({ type: 'credential assignment', path });
      break;
    }
  }

  OPAQUE_TOKEN_RE.lastIndex = 0;
  let opaque;
  while ((opaque = OPAQUE_TOKEN_RE.exec(value)) !== null) {
    if (looksLikeOpaqueSecret(opaque[0])) {
      findings.push({ type: 'high-entropy credential', path });
      break;
    }
  }

  return findings;
}

function scan(value) {
  const findings = [];
  const seen = new WeakSet();

  function visit(current, path) {
    if (typeof current === 'string') {
      findings.push(...scanString(current, path));
      return;
    }
    if (!current || typeof current !== 'object') return;
    if (seen.has(current)) return;
    seen.add(current);

    if (Array.isArray(current)) {
      current.forEach((item, index) => visit(item, `${path}[${index}]`));
      return;
    }

    for (const [key, item] of Object.entries(current)) {
      findings.push(...scanString(key, `${path}.{key}`));
      visit(item, `${path}.${key}`);
    }
  }

  visit(value, '$');
  const unique = new Map();
  for (const finding of findings) {
    unique.set(`${finding.type}\0${finding.path}`, finding);
  }
  return [...unique.values()];
}

function summary(findings) {
  const types = [...new Set((findings || []).map((finding) => finding.type))];
  return types.join(', ');
}

module.exports = {
  scan,
  scanString,
  summary,
  isPlaceholder,
  looksLikeOpaqueSecret,
};
