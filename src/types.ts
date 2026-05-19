import * as vscode from 'vscode';

// Shared types between all linter rules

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
  checkLine?: (line: LineMetadata, config: vscode.WorkspaceConfiguration, filename?: string) => LintResult[];
  checkDocument?: (lines: LineMetadata[], config: vscode.WorkspaceConfiguration, filename?: string) => LintResult[];
}
