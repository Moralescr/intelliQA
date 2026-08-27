import * as vscode from 'vscode';
import { Statement, LineMetadata } from './types';

// Shared utility functions used by the rules

function isCommentPrefix(prefix: string): boolean {
  const trimmed = prefix.trim();
  if (!trimmed) {
    return true;
  }
  const clean = trimmed
    .replace(/CL\d+/gi, '') // remove CLXX
    .replace(/\b(L\d|LR|LO|AN|OR)\b/gi, '') // remove Lxx, LR, LO, AN, OR
    .replace(/\d+/g, '') // remove digits
    .replace(/[^a-zA-Z0-9]/g, ''); // remove non-alphanumeric characters
  return clean.length === 0;
}

const RPG_SPECIAL_WORDS = /^\*(?:IN\b|IN\d+|INLR|INU[1-8]|INK[A-Z]|IN\s*\(|ON|OFF|NULL|BLANKS?|ZEROS?|HIVAL|LOVAL|ALL|ENTRY|LDA|PDA|SYS|ROUTINE|PROGRAM)\b/i;

/**
 * Determines if a line is an RPG comment.
 * Free format:  starts with //
 * Fixed format: column 7 = *
 */
export function isComment(line: string, filename: string = ''): boolean {
  const trimmed = line.trim();
  if (filename.toLowerCase().endsWith('.clle')) {
    return trimmed.startsWith('/*');
  }

  // Check if there is an inline comment indicator '//' or '/*'
  // and the prefix before it is a comment prefix
  const doubleSlashIndex = line.indexOf('//');
  if (doubleSlashIndex !== -1 && isCommentPrefix(line.substring(0, doubleSlashIndex))) {
    return true;
  }

  const cCommentIndex = line.indexOf('/*');
  if (cCommentIndex !== -1 && isCommentPrefix(line.substring(0, cCommentIndex))) {
    return true;
  }

  const asteriskIndex = line.indexOf('*');
  if (asteriskIndex !== -1 && isCommentPrefix(line.substring(0, asteriskIndex))) {
    const afterAsterisk = line.substring(asteriskIndex);
    if (RPG_SPECIAL_WORDS.test(afterAsterisk)) {
      return false;
    }
    return true;
  }

  if (/^.{6}\*/.test(line)) {
    const afterCol7 = line.substring(6);
    if (RPG_SPECIAL_WORDS.test(afterCol7)) {
      return false;
    }
    return true;
  }

  return trimmed.startsWith('//') || trimmed.startsWith('/*');
}

/**
 * Converts a severity level text to VS Code enum.
 */
export function getSeverity(level: string | undefined): vscode.DiagnosticSeverity {
  switch (level?.toLowerCase()) {
    case 'error': return vscode.DiagnosticSeverity.Error;
    case 'warning': return vscode.DiagnosticSeverity.Warning;
    case 'information': return vscode.DiagnosticSeverity.Information;
    case 'hint': return vscode.DiagnosticSeverity.Hint;
    default: return vscode.DiagnosticSeverity.Warning;
  }
}

/**
 * Parses lines into free-format statements terminated by a semicolon.
 */
export function parseStatements(lines: LineMetadata[]): Statement[] {
  const statements: Statement[] = [];
  let currentStatementLines: LineMetadata[] = [];
  let accumulatedTextParts: string[] = [];
  let accumulatedRawParts: string[] = [];

  for (const line of lines) {
    if (line.isComment) continue;

    let codePart = line.text.split('//')[0].split('/*')[0];

    const trimmed = codePart.trim();
    if (!trimmed) continue;

    // Ignore lines that only contain sequence numbers or control indicators before the comment
    if (/^(CL\d+|L\d|LR|LO|AN|OR|\d+)$/i.test(trimmed)) {
      continue;
    }

    // Ignore compiler directives (e.g. /copy, /include, /define, /if, /endif, /free, /end-free, etc.)
    if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/*')) {
      continue;
    }

    currentStatementLines.push(line);
    accumulatedTextParts.push(codePart.toUpperCase());
    accumulatedRawParts.push(codePart);

    if (trimmed.includes(';')) {
      const text = accumulatedTextParts.join(' ');
      const rawText = accumulatedRawParts.join(' ');
      statements.push({
        startLine: currentStatementLines[0].index,
        endLine: line.index,
        text,
        rawText,
        startLineText: currentStatementLines[0].text
      });
      currentStatementLines = [];
      accumulatedTextParts = [];
      accumulatedRawParts = [];
    }
  }

  if (currentStatementLines.length > 0) {
    const text = accumulatedTextParts.join(' ');
    const rawText = accumulatedRawParts.join(' ');
    statements.push({
      startLine: currentStatementLines[0].index,
      endLine: currentStatementLines[currentStatementLines.length - 1].index,
      text,
      rawText,
      startLineText: currentStatementLines[0].text
    });
  }

  return statements;
}

/**
 * Determines if a file path belongs to a copybook (/copy or /include).
 */
export function isCopybook(filename: string): boolean {
  const normalized = filename.replace(/\\/g, '/').toLowerCase();
  return (
    normalized.includes('qcopysrc') ||
    normalized.includes('qcpysrc') ||
    normalized.includes('qrpglecpy') ||
    normalized.includes('qincludesrc') ||
    normalized.includes('qincsrc') ||
    normalized.endsWith('.rpgleinc') ||
    normalized.includes('/copy/') ||
    normalized.includes('/include/') ||
    normalized.includes('/copys/') ||
    normalized.includes('copybook')
  );
}

/**
 * List of file extensions supported for RPG/CL analysis.
 */
export const SUPPORTED_EXTENSIONS = [
  'rpgle', 'sqlrpgle', 'clle', 'pf', 'lf', 'prtf', 'dspf', 'txt'
] as const;

/**
 * Determines if a document, Uri, or file path is an RPG/CL file supported by IntelliQA.
 */
export function isRpgFile(target?: vscode.TextDocument | vscode.Uri | string): boolean {
  if (!target) return false;

  let fileName: string;
  let languageId: string | undefined;

  if (typeof target === 'string') {
    fileName = target;
  } else if ('fileName' in target) {
    fileName = target.fileName;
    languageId = target.languageId;
  } else {
    fileName = target.fsPath || target.path || '';
  }

  if (languageId === 'rpgle') {
    return true;
  }

  const lowerName = fileName.toLowerCase();
  return SUPPORTED_EXTENSIONS.some(ext => lowerName.endsWith(`.${ext}`));
}

/**
 * Compares current document lines against original lines to accurately determine
 * which lines were inserted, edited, or modified in the current editing session.
 * 
 * Uses fast common prefix/suffix matching and LCS (Longest Common Subsequence) diffing.
 */
export function computeModifiedLines(currentLines: string[], originalLines?: string[]): Set<number> {
  const modified = new Set<number>();
  if (!originalLines || originalLines.length === 0) {
    return modified;
  }

  // Fast path: find common prefix
  let start = 0;
  while (start < originalLines.length && start < currentLines.length && originalLines[start] === currentLines[start]) {
    start++;
  }

  // Fast path: find common suffix
  let origEnd = originalLines.length - 1;
  let currEnd = currentLines.length - 1;
  while (origEnd >= start && currEnd >= start && originalLines[origEnd] === currentLines[currEnd]) {
    origEnd--;
    currEnd--;
  }

  if (start > currEnd) {
    // Only deletions occurred, no new/modified lines in currentLines
    return modified;
  }

  if (start > origEnd) {
    // Only insertions occurred between start and currEnd
    for (let i = start; i <= currEnd; i++) {
      modified.add(i);
    }
    return modified;
  }

  // For the middle range [start .. currEnd] vs [start .. origEnd], compute LCS
  const origSlice = originalLines.slice(start, origEnd + 1);
  const currSlice = currentLines.slice(start, currEnd + 1);

  if (origSlice.length * currSlice.length <= 250000) {
    const n = origSlice.length;
    const m = currSlice.length;
    const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = 1; i <= n; i++) {
      for (let j = 1; j <= m; j++) {
        if (origSlice[i - 1] === currSlice[j - 1]) {
          dp[i][j] = dp[i - 1][j - 1] + 1;
        } else {
          dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
        }
      }
    }

    // Forward traverse from (0, 0) to preserve top-down original line positions
    const unchangedInCurr = new Set<number>();
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (origSlice[i] === currSlice[j] && dp[i + 1][j + 1] === dp[i][j] + 1) {
        unchangedInCurr.add(start + j);
        i++;
        j++;
      } else if (dp[i][j + 1] >= dp[i + 1][j]) {
        j++;
      } else {
        i++;
      }
    }

    for (let k = start; k <= currEnd; k++) {
      if (!unchangedInCurr.has(k)) {
        modified.add(k);
      }
    }
  } else {
    // Fallback for huge slice
    for (let k = start; k <= currEnd; k++) {
      modified.add(k);
    }
  }

  return modified;
}


