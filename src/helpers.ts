import * as vscode from 'vscode';
import { Statement, LineMetadata } from './types';

// Shared utility functions used by the rules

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
  return trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*') || /^.{6}\*/.test(line);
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
export function parseStatements(lines: LineMetadata[], filename: string = ''): Statement[] {
  const statements: Statement[] = [];
  let currentStatementLines: LineMetadata[] = [];
  let accumulatedTextParts: string[] = [];
  let accumulatedRawParts: string[] = [];

  for (const line of lines) {
    if (line.isComment) continue;

    let codePart = line.text;
    if (filename.toLowerCase().endsWith('.clle')) {
      codePart = codePart.split('/*')[0];
    } else {
      codePart = codePart.split('//')[0];
    }

    const trimmed = codePart.trim();
    if (!trimmed) continue;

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
