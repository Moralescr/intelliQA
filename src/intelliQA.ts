import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata, Statement } from './types';
import { isComment, parseStatements, isRpgFile, isCFile, computeModifiedLines } from './helpers';
import { FilterScope, isLineMatchingFilter, isFilterScopeMatching } from './projectFilter';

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
import { unusedSubfieldsRule } from './rules/unusedSubfields';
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
import { cUnsafeFunctionsRule } from './rules/cUnsafeFunctions';

export { LintResult };

const RE_CL_TAG = /\bCL\d{2,3}\b/i;
const baselineClTagCache = new WeakMap<string[], boolean>();
const C_COMPATIBLE_RULES = new Set(['C-001', 'CPY-002', 'TAG-001']);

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
  unusedSubfieldsRule,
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
  requireChangeTagRule,
  cUnsafeFunctionsRule
];

export class IntelliQA {
  public isBatchAnalyzing: boolean = false;
  public sessionModifiedLines = new Map<string, Set<number>>();
  public originalDocumentLines = new Map<string, string[]>();
  private sessionIgnores = new Map<string, Set<string>>();
  private diagnosticCollection: vscode.DiagnosticCollection;
  private config!: vscode.WorkspaceConfiguration;
  private allRules: Rule[];
  private lastAnalyzedMap = new Map<string, { version: number }>();
  private activeFilters = new Map<string, FilterScope>();
  private diagnosticsFilterByUri = new Map<string, FilterScope | undefined>();
  private lastUriByFilterKey = new Map<string, vscode.Uri>();
  private batchProjectFilter?: FilterScope;
  public lastActiveFilter?: FilterScope;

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
            this.analyze(doc, true);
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

  private getFilterKey(uri: vscode.Uri): string {
    if (uri.scheme === 'member' && typeof uri.path === 'string') {
      return `member:${uri.path.toLowerCase()}`;
    }
    return uri.toString().toLowerCase();
  }

  // Active Project Filters
  getActiveFilter(uri: vscode.Uri): FilterScope | undefined {
    return this.activeFilters.get(this.getFilterKey(uri));
  }

  setActiveFilter(uri: vscode.Uri, filter?: FilterScope, updateLastActive: boolean = true): void {
    const key = this.getFilterKey(uri);
    if (filter && filter.type !== 'ALL') {
      this.activeFilters.set(key, filter);
      if (updateLastActive) {
        this.lastActiveFilter = filter;
        if (this.batchProjectFilter && !isFilterScopeMatching(filter, this.batchProjectFilter)) {
          this.batchProjectFilter = undefined;
        }
      }
    } else {
      this.activeFilters.delete(key);
      if (updateLastActive) {
        this.batchProjectFilter = undefined;
        this.lastActiveFilter = undefined;
      }
    }
  }

  getBatchFilter(): FilterScope | undefined {
    return this.batchProjectFilter;
  }

  setBatchFilter(filter?: FilterScope): void {
    if (filter && filter.type !== 'ALL') {
      this.batchProjectFilter = filter;
      this.lastActiveFilter = filter;
    } else {
      this.batchProjectFilter = undefined;
      this.lastActiveFilter = undefined;
    }
  }

  resetAllFilters(): void {
    this.activeFilters.clear();
    this.diagnosticsFilterByUri.clear();
    this.lastUriByFilterKey.clear();
    this.lastAnalyzedMap.clear();
    this.batchProjectFilter = undefined;
    this.lastActiveFilter = undefined;
  }

  /**
   * Clears previous analysis diagnostics and project filters so a new manual
   * single-file analysis focuses strictly on the target source file.
   */
  startFreshFileAnalysis(uri: vscode.Uri, filter?: FilterScope): void {
    this.diagnosticCollection.clear();
    this.resetAllFilters();
    if (filter && filter.type !== 'ALL') {
      this.setActiveFilter(uri, filter);
    }
  }

  getDiagnosticsFilter(uri: vscode.Uri): FilterScope | undefined {
    return this.diagnosticsFilterByUri.get(this.getFilterKey(uri));
  }

  doesUriMatchFilter(uri: vscode.Uri, targetFilter?: FilterScope): boolean {
    const key = this.getFilterKey(uri);
    const uriFilter = this.diagnosticsFilterByUri.get(key) ?? this.activeFilters.get(key);
    if (!targetFilter || targetFilter.type === 'ALL') {
      return !uriFilter || uriFilter.type === 'ALL';
    }
    return isFilterScopeMatching(uriFilter, targetFilter);
  }

  clearActiveFilter(uri: vscode.Uri): void {
    const key = this.getFilterKey(uri);
    if (!(this.batchProjectFilter && this.doesUriMatchFilter(uri, this.batchProjectFilter))) {
      this.activeFilters.delete(key);
    }
    if (!this.batchProjectFilter && this.activeFilters.size === 0) {
      this.lastActiveFilter = undefined;
    }
    this.sessionModifiedLines.delete(uri.toString());
    this.originalDocumentLines.delete(uri.toString());
    this.clearSessionIgnores(uri);
  }

  updateBaseline(uri: vscode.Uri, lines: string[]): void {
    const key = uri.toString();
    this.originalDocumentLines.set(key, [...lines]);
    this.sessionModifiedLines.delete(key);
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

  analyze(document: vscode.TextDocument, force: boolean = false, filter?: FilterScope): LintResult[] {
    const uriStr = document.uri.toString();
    if (filter) {
      this.setActiveFilter(document.uri, filter);
    }
    const filterKey = this.getFilterKey(document.uri);
    const last = this.lastAnalyzedMap.get(uriStr);
    if (!force && !filter && last && last.version === document.version && this.lastUriByFilterKey.has(filterKey)) {
      return [];
    }
    this.lastAnalyzedMap.set(uriStr, { version: document.version });

    const rawLines: string[] = [];
    for (let i = 0; i < document.lineCount; i++) {
      rawLines.push(document.lineAt(i).text);
    }

    // Save baseline snapshot when the document is first analyzed in session
    if (!this.originalDocumentLines.has(uriStr)) {
      this.originalDocumentLines.set(uriStr, [...rawLines]);
    }

    return this.analyzeLines(document.uri, rawLines, filter);
  }

  analyzeTextContent(uri: vscode.Uri, contentText: string, filter?: FilterScope): LintResult[] {
    if (filter) {
      this.setActiveFilter(uri, filter, !this.isBatchAnalyzing);
    }
    const rawLines = contentText.split(/\r?\n/);
    return this.analyzeLines(uri, rawLines, filter);
  }

  private analyzeLines(uri: vscode.Uri, rawLines: string[], filter?: FilterScope): LintResult[] {
    this.updateConfig();

    if (!this.config.get<boolean>('enable', true)) {
      this.diagnosticCollection.delete(uri);
      this.diagnosticsFilterByUri.delete(this.getFilterKey(uri));
      return [];
    }

    const results: LintResult[] = [];
    const linesMetadata: LineMetadata[] = [];
    const filename = vscode.workspace.asRelativePath(uri);
    const isCSource = isCFile(filename);

    // Filter active rules and separate by type
    const activeRules = this.allRules.filter(rule => {
      if (!this.config.get<boolean>(rule.configKey)) {
        return false;
      }
      if (isCSource && !C_COMPATIBLE_RULES.has(rule.name.toUpperCase())) {
        return false;
      }
      return true;
    });
    if (activeRules.length === 0) {
      this.diagnosticCollection.delete(uri);
      this.diagnosticsFilterByUri.delete(this.getFilterKey(uri));
      return [];
    }

    const lineRules = activeRules.filter(r => r.checkLine);
    const documentRules = activeRules.filter(r => r.checkDocument);

    for (let i = 0; i < rawLines.length; i++) {
      const text = rawLines[i];
      linesMetadata.push({
        index: i,
        text,
        isComment: isComment(text, filename),
        upperText: text.toUpperCase()
      });
    }

    // Load configured and temporary session ignores
    const fileIgnoredRules = new Set<string>();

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

    // Parse statements once and share across all document rules
    const cachedStatements = parseStatements(linesMetadata);
    const uriKey = uri.toString();
    const activeFilterForDoc = filter || this.getActiveFilter(uri);

    // TAG-001 optimization: check if the BASELINE (original document at session start)
    // had any CL tags (cached via WeakMap per baseline array instance).
    // Also compute LCS line diff lazily only when TAG-001 will actually run.
    const baselineLines = this.originalDocumentLines.get(uriKey);
    let baselineHasClTags = false;
    if (baselineLines) {
      const cachedHasTags = baselineClTagCache.get(baselineLines);
      if (cachedHasTags !== undefined) {
        baselineHasClTags = cachedHasTags;
      } else {
        baselineHasClTags = baselineLines.some(l => RE_CL_TAG.test(l));
        baselineClTagCache.set(baselineLines, baselineHasClTags);
      }
    }

    let modifiedLinesForDoc: Set<number> | undefined;
    if (baselineHasClTags && documentRules.some(r => r.name === 'TAG-001')) {
      modifiedLinesForDoc = this.sessionModifiedLines.get(uriKey);
      if (baselineLines) {
        const diffModified = computeModifiedLines(rawLines, baselineLines);
        if (modifiedLinesForDoc && modifiedLinesForDoc.size > 0) {
          modifiedLinesForDoc = new Set<number>([...modifiedLinesForDoc, ...diffModified]);
        } else {
          modifiedLinesForDoc = diffModified;
        }
      }
    }

    for (const rule of documentRules) {
      if (rule.checkDocument) {
        // Skip TAG-001 for documents whose baseline had no CL tags
        if (rule.name === 'TAG-001' && !baselineHasClTags) {
          continue;
        }
        try {
          results.push(...rule.checkDocument(linesMetadata, this.config, filename, cachedStatements, activeFilterForDoc, modifiedLinesForDoc));
        } catch (err) {
          console.error(`Error executing rule ${rule.name}:`, err);
        }
      }
    }

    if (lineRules.length > 0) {
      for (const line of linesMetadata) {
        for (const rule of lineRules) {
          if (rule.checkLine) {
            try {
              results.push(...rule.checkLine(line, this.config, filename));
            } catch (err) {
              console.error(`Error executing rule ${rule.name}:`, err);
            }
          }
        }
      }
    }

    const activeFilter = filter || this.getActiveFilter(uri);
    const fileScopeRules = new Set(
      activeRules.filter(r => r.fileScope).map(r => r.name.toUpperCase())
    );

    const multilineStmtByStartLine = new Map<number, Statement>();
    const lowerFilename = filename.toLowerCase();
    const isSemicolonBasedSource =
      !lowerFilename.endsWith('.pf') &&
      !lowerFilename.endsWith('.lf') &&
      !lowerFilename.endsWith('.dspf') &&
      !lowerFilename.endsWith('.prtf') &&
      !lowerFilename.endsWith('.clle') &&
      !lowerFilename.endsWith('.txt');

    if (isSemicolonBasedSource && activeFilter && activeFilter.type !== 'ALL' && !activeFilter.tags.has('CL00')) {
      for (const stmt of cachedStatements) {
        if (
          stmt.endLine > stmt.startLine &&
          stmt.endLine - stmt.startLine <= 50 &&
          stmt.text.trimEnd().endsWith(';') &&
          !/^\s*\*\*FREE\b/i.test(stmt.startLineText) &&
          !multilineStmtByStartLine.has(stmt.startLine)
        ) {
          multilineStmtByStartLine.set(stmt.startLine, stmt);
        }
      }
    }

    // Filter results using ignore maps and project filter
    const filteredResults = results.filter(result => {
      const ruleName = result.rule.toUpperCase();
      const line = result.line;

      if (fileIgnoredRules.has('*') || fileIgnoredRules.has(ruleName)) {
        return false;
      }

      if (activeFilter && activeFilter.type !== 'ALL') {
        if (ruleName === 'TAG-001' || fileScopeRules.has(ruleName)) {
          return true;
        }
        const lineText = linesMetadata[line]?.text || '';
        if (isLineMatchingFilter(lineText, activeFilter)) {
          return true;
        }
        if (multilineStmtByStartLine.size > 0) {
          const stmt = multilineStmtByStartLine.get(line);
          if (stmt) {
            for (let k = stmt.startLine; k <= stmt.endLine; k++) {
              const meta = linesMetadata[k];
              if (meta && !meta.isComment && isLineMatchingFilter(meta.text, activeFilter)) {
                return true;
              }
            }
          }
        }
        return false;
      }

      return true;
    });

    const diagnostics = this.formatDiagnostics(filteredResults);
    const filterKey = this.getFilterKey(uri);
    const prevUri = this.lastUriByFilterKey.get(filterKey);
    if (prevUri && prevUri.toString() !== uri.toString()) {
      this.diagnosticCollection.delete(prevUri);
    }
    this.lastUriByFilterKey.set(filterKey, uri);
    this.diagnosticCollection.set(uri, diagnostics);
    this.diagnosticsFilterByUri.set(
      filterKey,
      activeFilter && activeFilter.type !== 'ALL' ? activeFilter : undefined
    );
    return filteredResults;
  }

  private formatDiagnostics(filteredResults: LintResult[]): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];

    // Flat list of diagnostics — each error gets its own individual diagnostic entry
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

    return diagnostics;
  }
}

