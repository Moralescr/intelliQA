import * as vscode from 'vscode';

// ─────────────────────────────────────────────────────────────
// Funciones de utilidad compartidas entre las reglas
// ─────────────────────────────────────────────────────────────

/**
 * Determina si una línea es un comentario RPG.
 * Free format:  empieza con //
 * Fixed format: columna 7 = *
 */
export function isComment(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith('//') || /^.{6}\*/.test(line);
}

/**
 * Convierte un nivel de severidad en texto al enum de VS Code.
 */
export function getSeverity(level: string | undefined): vscode.DiagnosticSeverity {
  switch (level?.toLowerCase()) {
    case 'error':       return vscode.DiagnosticSeverity.Error;
    case 'warning':     return vscode.DiagnosticSeverity.Warning;
    case 'information': return vscode.DiagnosticSeverity.Information;
    case 'hint':        return vscode.DiagnosticSeverity.Hint;
    default:            return vscode.DiagnosticSeverity.Warning;
  }
}
