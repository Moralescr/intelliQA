import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';
import { getSeverity } from '../helpers';

const copyPattern = /^\s*\/(copy|include)\s+([^/\s,]+)\//i;

export const copyLibraryRule: Rule = {
  name: 'CPY-001',
  configKey: 'rules.copyLibrary',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    
    // Original implementation didn't check for comments, but we can keep it as is
    // actually, /copy could be inside a comment block? No, it's a compiler directive.
    
    const match = line.text.match(copyPattern);
    if (match) {
      const directive = match[1]; // copy o include
      const library = match[2];

      if (library.toUpperCase() !== '*LIBL') {
        const severity = getSeverity(config.get<string>('severity.copyLibrary', 'warning'));
        const directiveIndex = line.text.toLowerCase().indexOf(`/${directive.toLowerCase()}`);
        const afterDirective = line.text.substring(directiveIndex + directive.length + 1);
        const libraryIndex = directiveIndex + directive.length + 1 + afterDirective.indexOf(library);

        results.push({
          line: line.index,
          column: libraryIndex,
          endColumn: libraryIndex + library.length,
          message: `⚠️ REGLA CPY-001: No se permite una librería diferente a *LIBL en la definición de un /${directive.toLowerCase()}. Librería encontrada: "${library}".`,
          rule: 'CPY-001',
          severity,
          fix: {
            label: `Cambiar '${library}' por '*LIBL'`,
            replacement: '*LIBL',
            startCol: libraryIndex,
            endCol: libraryIndex + library.length
          }
        });
      }
    }

    return results;
  }
};
