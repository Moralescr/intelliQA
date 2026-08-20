import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from './types';
import { isComment, parseStatements, isRpgFile, computeModifiedLines } from './helpers';
import { FilterScope, isLineMatchingFilter } from './projectFilter';

// Rules
import { requireFreeRule } from './rules/requireFree';
import { namingConventionsRule } from './rules/namingConventions';
import { deprecatedOpcodesRule } from './rules/deprecatedOpcodes';
import { indicatorLiteralRule } from './rules/indicatorLiteral';
import { copyLibraryRule } from './rules/copyLibrary';
import { sqlInjectionRule } from './rules/sqlInjection';
import { ctlOptAzRule } from './rules/ctlOptAz';
import { fileUsageRule } from './rules/fileUsage';
import { fileOpenCloseRule } from './rules/fileOpenClose';
import { unusedDefinitionsRule } from './rules/unusedDefinitions';
import { selectAsteriskRule } from './rules/selectAsterisk';
import { bifAssignmentRule } from './rules/bifAssignment';
import { unusedSubroutinesRule } from './rules/unusedSubroutines';
import { noKdsRule } from './rules/noKds';
import { requireInzRule } from './rules/requireInz';
import { copyrightCommentRule } from './rules/copyrightComment';
import { unusedProceduresRule } from './rules/unusedProcedures';
import { blankLiteralRule } from './rules/blankLiteral';
import { requireSelectOtherRule } from './rules/requireSelectOther';
import { nestingDepthRule } from './rules/nestingDepth';
import { blockLengthRule } from './rules/blockLength';
import { requireIfElseRule } from './rules/requireIfElse';
import { arithmeticOverflowRule } from './rules/arithmeticOverflow';
import { sqlMaxJoinsRule } from './rules/sqlMaxJoins';
import { avoidDynamicSqlRule } from './rules/avoidDynamicSql';
import { sqlSetOptionDatfmtRule } from './rules/sqlSetOptionDatfmt';
import { requireChangeTagRule } from './rules/requireChangeTag';

export { LintResult };

export const DEFAULT_RULES: Rule[] = [
  requireFreeRule,
  namingConventionsRule,
  deprecatedOpcodesRule,
  indicatorLiteralRule,
  copyLibraryRule,
  sqlInjectionRule,
  ctlOptAzRule,
  fileUsageRule,
  fileOpenCloseRule,
  unusedDefinitionsRule,
  selectAsteriskRule,
  bifAssignmentRule,
  unusedSubroutinesRule,
  noKdsRule,
  requireInzRule,
  copyrightCommentRule,
  unusedProceduresRule,
  blankLiteralRule,
  requireSelectOtherRule,
  nestingDepthRule,
  blockLengthRule,
  requireIfElseRule,
  arithmeticOverflowRule,
  sqlMaxJoinsRule,
  avoidDynamicSqlRule,
  sqlSetOptionDatfmtRule,
  requireChangeTagRule
];

export class IntelliQA {
  public isBatchAnalyzing: boolean = false;
  public sessionModifiedLines = new Map<string, Set<number>>();
  public originalDocumentLines = new Map<string, string[]>();
  private sessionIgnores = new Map<string, Set<string>>();
  private diagnosticCollection: vscode.DiagnosticCollection;
  private config!: vscode.WorkspaceConfiguration;
  private allRules: Rule[];
  private lastAnalyzedMap = new Map<string, { version: number; groupByRule: boolean }>();
  private activeFilters = new Map<string, FilterScope>();

  constructor(diagnosticCollection: vscode.DiagnosticCollection, rules: Rule[] = DEFAULT_RULES) {
    this.diagnosticCollection = diagnosticCollection;
    this.allRules = [...rules];
    this.updateConfig();
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('intelliQA')) {
        this.updateConfig();
        this.lastAnalyzedMap.clear();
        // Re-analyze visible RPG editors to update diagnostics immediately
        vscode.window.visibleTextEditors.forEach(editor => {
          const doc = editor.document;
          if (isRpgFile(doc)) {
            const existing = this.diagnosticCollection.get(doc.uri);
            const shouldGroup = existing && existing.length > 0 && existing.some(d => d.relatedInformation && d.relatedInformation.length > 0);
            this.analyze(doc, shouldGroup, true);
          }
        });
      }
    });
  }

  private updateConfig() {
    this.config = vscode.workspace.getConfiguration('intelliQA');
  }

  // Session Ignores Encapsulation (H3)
  addSessionIgnore(uriOrPath: vscode.Uri | string, ruleId: string): void {
    const filename = typeof uriOrPath === 'string' ? uriOrPath : vscode.workspace.asRelativePath(uriOrPath);
    let fileIgnores = this.sessionIgnores.get(filename);
    if (!fileIgnores) {
      fileIgnores = new Set<string>();
      this.sessionIgnores.set(filename, fileIgnores);
    }
    fileIgnores.add(ruleId.toUpperCase());
  }

  hasSessionIgnore(uriOrPath: vscode.Uri | string, ruleId: string): boolean {
    const filename = typeof uriOrPath === 'string' ? uriOrPath : vscode.workspace.asRelativePath(uriOrPath);
    const fileIgnores = this.sessionIgnores.get(filename);
    return fileIgnores ? fileIgnores.has(ruleId.toUpperCase()) : false;
  }

  clearSessionIgnores(uriOrPath: vscode.Uri | string): void {
    const filename = typeof uriOrPath === 'string' ? uriOrPath : vscode.workspace.asRelativePath(uriOrPath);
    this.sessionIgnores.delete(filename);
  }

  // Baseline Document Content for precise session change tracking
  setOriginalLines(uri: vscode.Uri, lines: string[]): void {
    this.originalDocumentLines.set(uri.toString(), [...lines]);
  }

  updateOriginalLines(uri: vscode.Uri, lines: string[]): void {
    this.originalDocumentLines.set(uri.toString(), [...lines]);
    this.sessionModifiedLines.delete(uri.toString());
  }

  clearOriginalLines(uri: vscode.Uri): void {
    this.originalDocumentLines.delete(uri.toString());
  }

  // Active Project Filters
  getActiveFilter(uri: vscode.Uri): FilterScope | undefined {
    return this.activeFilters.get(uri.toString());
  }

  setActiveFilter(uri: vscode.Uri, filter?: FilterScope): void {
    if (filter && filter.type !== 'ALL') {
      this.activeFilters.set(uri.toString(), filter);
    } else {
      this.activeFilters.delete(uri.toString());
    }
  }

  clearActiveFilter(uri: vscode.Uri): void {
    this.activeFilters.delete(uri.toString());
    this.sessionModifiedLines.delete(uri.toString());
    this.originalDocumentLines.delete(uri.toString());
    this.clearSessionIgnores(uri);
  }

  trackModifiedLine(uri: vscode.Uri, lineIndex: number): void {
    const key = uri.toString();
    let set = this.sessionModifiedLines.get(key);
    if (!set) {
      set = new Set<number>();
      this.sessionModifiedLines.set(key, set);
    }
    set.add(lineIndex);
  }

  adjustModifiedLines(uri: vscode.Uri, afterLine: number, delta: number): void {
    const key = uri.toString();
    const set = this.sessionModifiedLines.get(key);
    if (!set || set.size === 0 || delta === 0) return;

    const newSet = new Set<number>();
    for (const line of set) {
      if (line > afterLine) {
        const shifted = line + delta;
        if (shifted >= 0) {
          newSet.add(shifted);
        }
      } else {
        newSet.add(line);
      }
    }
    this.sessionModifiedLines.set(key, newSet);
  }

  analyze(document: vscode.TextDocument, groupByRule: boolean = false, force: boolean = false, filter?: FilterScope): LintResult[] {
    const uriStr = document.uri.toString();
    if (filter) {
      this.setActiveFilter(document.uri, filter);
    }
    const last = this.lastAnalyzedMap.get(uriStr);
    if (!force && !filter && last && last.version === document.version && last.groupByRule === groupByRule) {
      return [];
    }
    this.lastAnalyzedMap.set(uriStr, { version: document.version, groupByRule });

    const rawLines: string[] = [];
    for (let i = 0; i < document.lineCount; i++) {
      rawLines.push(document.lineAt(i).text);
    }

    // Save baseline snapshot when the document is first analyzed in session
    if (!this.originalDocumentLines.has(uriStr)) {
      this.originalDocumentLines.set(uriStr, [...rawLines]);
    }

    return this.analyzeLines(document.uri, rawLines, groupByRule, filter);
  }

  analyzeTextContent(uri: vscode.Uri, contentText: string, groupByRule: boolean = false, filter?: FilterScope): LintResult[] {
    const rawLines = contentText.split(/\r?\n/);
    return this.analyzeLines(uri, rawLines, groupByRule, filter);
  }

  private analyzeLines(uri: vscode.Uri, rawLines: string[], groupByRule: boolean = false, filter?: FilterScope): LintResult[] {
    this.updateConfig();

    if (!this.config.get<boolean>('enable', true)) {
      this.diagnosticCollection.delete(uri);
      return [];
    }

    const results: LintResult[] = [];
    const linesMetadata: LineMetadata[] = [];

    // Filter active rules and separate by type
    const activeRules = this.allRules.filter(rule => !!this.config.get<boolean>(rule.configKey));
    if (activeRules.length === 0) {
      this.diagnosticCollection.delete(uri);
      return [];
    }

    const lineRules = activeRules.filter(r => r.checkLine);
    const documentRules = activeRules.filter(r => r.checkDocument);

    const filename = vscode.workspace.asRelativePath(uri);
    for (let i = 0; i < rawLines.length; i++) {
      const text = rawLines[i];
      linesMetadata.push({
        index: i,
        text,
        isComment: isComment(text, filename),
        upperText: text.toUpperCase()
      });
    }

    // Parse ignore comments and configuration
    const fileIgnoredRules = new Set<string>();
    const lineIgnoredRules = new Map<number, Set<string>>();

    // Load ignores from configuration settings
    const ignoreList = this.config.get<Record<string, string[]>>('ignoreList', {});
    const fileIgnores = ignoreList[filename] || [];
    for (const item of fileIgnores) {
      if (!item.includes(':')) {
        fileIgnoredRules.add(item.toUpperCase());
      }
    }

    // Load ignores from temporary session ignores
    const tempIgnores = this.sessionIgnores.get(filename) || new Set<string>();
    for (const item of tempIgnores) {
      if (!item.includes(':')) {
        fileIgnoredRules.add(item.toUpperCase());
      }
    }

    for (let i = 0; i < linesMetadata.length; i++) {
      const line = linesMetadata[i];
      if (line.isComment) {
        // File-level ignore: // intelliqa-ignore: rule-1, rule-2
        const fileMatch = line.text.match(/^\/\/(\s*)intelliqa-ignore(?::\s*([a-z0-9_,\s*-]+))?/i);
        if (fileMatch) {
          if (fileMatch[2]) {
            const parts = fileMatch[2].split(',').map(s => s.trim().toUpperCase());
            for (const part of parts) {
              if (part.includes('-')) {
                fileIgnoredRules.add(part);
              }
            }
          } else {
            fileIgnoredRules.add('*');
          }
        }

        // Next-line ignore: // intelliqa-ignore-next-line: rule-1, rule-2
        const nextLineMatch = line.text.match(/^\/\/(\s*)intelliqa-ignore-next-line(?::\s*([a-z0-9_,\s*-]+))?/i);
        if (nextLineMatch) {
          const ignored = lineIgnoredRules.get(i + 1) || new Set<string>();
          if (nextLineMatch[2]) {
            const parts = nextLineMatch[2].split(',').map(s => s.trim().toUpperCase());
            for (const part of parts) {
              ignored.add(part);
            }
          } else {
            ignored.add('*');
          }
          lineIgnoredRules.set(i + 1, ignored);
        }

        // Current-line ignore: // intelliqa-ignore-line: rule-1, rule-2
        const inlineMatch = line.text.match(/\/\/(\s*)intelliqa-ignore-line(?::\s*([a-z0-9_,\s*-]+))?/i);
        if (inlineMatch) {
          const ignored = lineIgnoredRules.get(i) || new Set<string>();
          if (inlineMatch[2]) {
            const parts = inlineMatch[2].split(',').map(s => s.trim().toUpperCase());
            for (const part of parts) {
              ignored.add(part);
            }
          } else {
            ignored.add('*');
          }
          lineIgnoredRules.set(i, ignored);
        }
      }
    }

    // Parse statements once and share across all document rules
    const cachedStatements = parseStatements(linesMetadata, filename);
    const activeFilterForDoc = filter || this.activeFilters.get(uri.toString());

    // Determine modified lines using line diff against original document baseline
    let modifiedLinesForDoc = this.sessionModifiedLines.get(uri.toString());
    if (this.originalDocumentLines.has(uri.toString())) {
      const orig = this.originalDocumentLines.get(uri.toString())!;
      const diffModified = computeModifiedLines(rawLines, orig);
      if (modifiedLinesForDoc && modifiedLinesForDoc.size > 0) {
        modifiedLinesForDoc = new Set<number>([...modifiedLinesForDoc, ...diffModified]);
      } else {
        modifiedLinesForDoc = diffModified;
      }
    }

    for (const rule of documentRules) {
      if (rule.checkDocument) {
        results.push(...rule.checkDocument(linesMetadata, this.config, filename, cachedStatements, activeFilterForDoc, modifiedLinesForDoc));
      }
    }

    if (lineRules.length > 0) {
      for (const line of linesMetadata) {
        for (const rule of lineRules) {
          if (rule.checkLine) {
            results.push(...rule.checkLine(line, this.config, filename));
          }
        }
      }
    }

    const activeFilter = filter || this.activeFilters.get(uri.toString());

    // Filter results using ignore maps and project filter
    const filteredResults = results.filter(result => {
      const ruleName = result.rule.toUpperCase();
      const line = result.line;

      if (fileIgnoredRules.has('*') || fileIgnoredRules.has(ruleName)) {
        return false;
      }

      const ignoredOnLine = lineIgnoredRules.get(line);
      if (ignoredOnLine) {
        if (ignoredOnLine.has('*') || ignoredOnLine.has(ruleName)) {
          return false;
        }
      }

      if (activeFilter && activeFilter.type !== 'ALL') {
        if (ruleName === 'TAG-001') {
          return true;
        }
        const lineText = linesMetadata[line]?.text || '';
        if (!isLineMatchingFilter(lineText, activeFilter)) {
          return false;
        }
      }

      return true;
    });

    const diagnostics = this.formatDiagnostics(uri, filteredResults, groupByRule);
    this.diagnosticCollection.set(uri, diagnostics);
    return filteredResults;
  }

  private formatDiagnostics(uri: vscode.Uri, filteredResults: LintResult[], groupByRule: boolean): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];

    if (groupByRule) {
      // Group filteredResults by rule to avoid flooding the VS Code Problems panel
      const groupedByRule: Record<string, LintResult[]> = {};
      filteredResults.forEach(r => {
        const rule = r.rule;
        if (!groupedByRule[rule]) groupedByRule[rule] = [];
        groupedByRule[rule].push(r);
      });

      Object.entries(groupedByRule).forEach(([_ruleCode, resultsList]) => {
        if (resultsList.length === 0) return;

        const first = resultsList[0];
        const range = new vscode.Range(
          new vscode.Position(first.line, first.column),
          new vscode.Position(first.line, first.endColumn)
        );
        const diagnostic = new vscode.Diagnostic(range, first.message, first.severity);
        diagnostic.source = 'IntelliQA';
        diagnostic.code = first.rule;

        if (resultsList.length > 1) {
          const related: vscode.DiagnosticRelatedInformation[] = [];
          for (let i = 1; i < resultsList.length; i++) {
            const res = resultsList[i];
            const resRange = new vscode.Range(
              new vscode.Position(res.line, res.column),
              new vscode.Position(res.line, res.endColumn)
            );
            related.push(new vscode.DiagnosticRelatedInformation(
              new vscode.Location(uri, resRange),
              `Línea ${res.line + 1}: ${res.message}`
            ));
          }
          diagnostic.relatedInformation = related;
        }

        diagnostics.push(diagnostic);
      });
    } else {
      // Flat list of diagnostics (default behavior for single files)
      filteredResults.forEach(result => {
        const range = new vscode.Range(
          new vscode.Position(result.line, result.column),
          new vscode.Position(result.line, result.endColumn)
        );
        const diagnostic = new vscode.Diagnostic(range, result.message, result.severity);
        diagnostic.source = 'IntelliQA';
        diagnostic.code = result.rule;
        diagnostics.push(diagnostic);
      });
    }

    return diagnostics;
  }
}

