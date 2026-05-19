import * as vscode from 'vscode';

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
  return trimmed.startsWith('//') || /^.{6}\*/.test(line);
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
