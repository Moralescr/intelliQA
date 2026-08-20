import * as vscode from 'vscode';
import { FilterScope } from './projectFilter';

// Shared types between all linter rules

export interface LintResult {
  line: number;
  column: number;
  endColumn: number;
  message: string;
  rule: string;
  severity: vscode.DiagnosticSeverity;
}

export interface LineMetadata {
  index: number;
  text: string;
  isComment: boolean;
  upperText: string;
}

export interface RuleContext {
  lines: LineMetadata[];
  config: vscode.WorkspaceConfiguration;
  filename: string;
  statements: Statement[];
  activeFilter?: FilterScope;
  sessionModifiedLines?: Set<number>;
}

export interface Rule {
  name: string;
  configKey: string;
  fileScope?: boolean;
  checkLine?: (line: LineMetadata, config: vscode.WorkspaceConfiguration, filename?: string) => LintResult[];
  checkDocument?: (
    lines: LineMetadata[],
    config: vscode.WorkspaceConfiguration,
    filename?: string,
    statements?: Statement[],
    activeFilter?: FilterScope,
    sessionModifiedLines?: Set<number>
  ) => LintResult[];
}

export interface Statement {
  startLine: number;
  endLine: number;
  text: string;
  rawText: string;
  startLineText: string;
}

