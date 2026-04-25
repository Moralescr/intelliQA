import * as vscode from 'vscode';

// ─────────────────────────────────────────────────────────────
// Tipos compartidos entre todas las reglas del linter
// ─────────────────────────────────────────────────────────────

export interface AutoFix {
  label: string;
  replacement: string;
  startCol: number;
  endCol: number;
}

export interface LintResult {
  line: number;
  column: number;
  endColumn: number;
  message: string;
  rule: string;
  severity: vscode.DiagnosticSeverity;
  fix?: AutoFix;
}

export interface LineMetadata {
  index: number;
  text: string;
  isComment: boolean;
  upperText: string;
}

export interface Rule {
  name: string;
  configKey: string;
  checkLine?: (line: LineMetadata, config: vscode.WorkspaceConfiguration) => LintResult[];
  checkDocument?: (lines: LineMetadata[], config: vscode.WorkspaceConfiguration) => LintResult[];
}
