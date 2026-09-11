import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';
import { FilterScope, isLineMatchingFilter } from '../projectFilter';

/**
 * Rule TAG-001: Warns when a line was edited in the current active session
 * but does not contain a change control tag (CLxx).
 * 
 * - When a project filter is active: Enforces the specific active project tag (e.g. CL03).
 * - In automatic mode (no filter): Alerts that the line was modified without documenting any CLxx tag.
 */
export const requireChangeTagRule: Rule = {
  name: 'TAG-001',
  configKey: 'rules.requireChangeTag',
  fileScope: true,
  checkDocument(
    lines: LineMetadata[],
    config: vscode.WorkspaceConfiguration,
    _filename?: string,
    _statements?: any,
    activeFilter?: FilterScope,
    sessionModifiedLines?: Set<number>
  ): LintResult[] {
    const results: LintResult[] = [];

    if (!sessionModifiedLines || sessionModifiedLines.size === 0) {
      return results;
    }

    const severity = getSeverity(config.get<string>('severity.requireChangeTag', 'warning'));
    const hasActiveFilter = !!(activeFilter && activeFilter.type !== 'ALL' && activeFilter.tags.size > 0);

    for (const lineIdx of sessionModifiedLines) {
      if (lineIdx >= 0 && lineIdx < lines.length) {
        const line = lines[lineIdx];
        if (!line.text.trim()) continue;

        // Check if the line is a comment (user may have commented out code)
        if (line.isComment) {
          if (hasActiveFilter) {
            if (!isLineMatchingFilter(line.text, activeFilter)) {
              const targetTag = [...activeFilter!.tags][0] || activeFilter!.label;
              results.push({
                line: line.index,
                column: 0,
                endColumn: line.text.length,
                message: `REGLA TAG-001: La línea ${line.index + 1} fue comentada en esta sesión pero no contiene la etiqueta '${targetTag}' del proyecto activo.`,
                rule: 'TAG-001',
                severity
              });
            }
          } else {
            const hasAnyClTag = /\bCL\d{2,3}\b/i.test(line.text);
            if (!hasAnyClTag) {
              results.push({
                line: line.index,
                column: 0,
                endColumn: line.text.length,
                message: `REGLA TAG-001: La línea ${line.index + 1} fue comentada en esta sesión sin documentar la etiqueta de cambio (CLxx).`,
                rule: 'TAG-001',
                severity
              });
            }
          }
          continue;
        }

        if (hasActiveFilter) {
          // Filter mode alerts only if the line does not match the active project tag
          if (!isLineMatchingFilter(line.text, activeFilter)) {
            const targetTag = [...activeFilter!.tags][0] || activeFilter!.label;
            results.push({
              line: line.index,
              column: 0,
              endColumn: line.text.length,
              message: `REGLA TAG-001: La línea ${line.index + 1} fue modificada en esta sesión pero no contiene la etiqueta '${targetTag}' del proyecto activo.`,
              rule: 'TAG-001',
              severity
            });
          }
        } else {
          // Automatic mode alerts only if the line does not have any CLxx tag
          const hasAnyClTag = /\bCL\d{2,3}\b/i.test(line.text);
          if (!hasAnyClTag) {
            results.push({
              line: line.index,
              column: 0,
              endColumn: line.text.length,
              message: `REGLA TAG-001: La línea ${line.index + 1} fue modificada en esta sesión sin documentar la etiqueta de cambio (CLxx).`,
              rule: 'TAG-001',
              severity
            });
          }
        }
      }
    }

    return results;
  }
};


