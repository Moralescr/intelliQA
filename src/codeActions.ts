import * as vscode from 'vscode';

export class IntelliQACodeActionProvider implements vscode.CodeActionProvider {
  public static readonly providedCodeActionKinds = [
    vscode.CodeActionKind.QuickFix
  ];

  public provideCodeActions(
    document: vscode.TextDocument,
    range: vscode.Range | vscode.Selection,
    _context: vscode.CodeActionContext,
    _token: vscode.CancellationToken
  ): vscode.CodeAction[] {
    const codeActions: vscode.CodeAction[] = [];

    // Fetch all diagnostics for the document
    const activeDiagnostics = vscode.languages.getDiagnostics(document.uri);
    const cursorLine = range.start.line;

    // Filter diagnostics that belong to IntelliQA and are on the cursor's current line
    const lineDiagnostics = activeDiagnostics.filter(d =>
      d.source === 'IntelliQA' &&
      (d.range.start.line === cursorLine || d.range.end.line === cursorLine)
    );

    for (const diagnostic of lineDiagnostics) {
      const code = diagnostic.code;
      if (typeof code === 'string') {
        const ruleId = code.toUpperCase();

        if (ruleId === 'TAG-001') {
          const match = diagnostic.message.match(/etiqueta '([^']+)'/i);
          if (match) {
            const tagToInsert = match[1];
            const fixAction = new vscode.CodeAction(
              `Insertar etiqueta '${tagToInsert}' al inicio de la línea`,
              vscode.CodeActionKind.QuickFix
            );
            fixAction.isPreferred = true;
            fixAction.diagnostics = [diagnostic];

            const lineText = document.lineAt(cursorLine).text;
            const leadingSpacesMatch = lineText.match(/^(\s*)/);
            const indent = leadingSpacesMatch ? leadingSpacesMatch[1] : '';
            const trimmedLine = lineText.trimStart();

            const edit = new vscode.WorkspaceEdit();
            const lineRange = document.lineAt(cursorLine).range;
            edit.replace(document.uri, lineRange, `${indent}${tagToInsert}       ${trimmedLine}`);
            fixAction.edit = edit;
            codeActions.push(fixAction);
          }
        }

        // Action to ignore the entire rule temporarily
        const ignoreRuleAction = new vscode.CodeAction(
          `Ignorar regla ${code} temporalmente para este archivo`,
          vscode.CodeActionKind.QuickFix
        );
        ignoreRuleAction.diagnostics = [diagnostic];
        ignoreRuleAction.command = {
          title: `Ignorar regla ${code}`,
          command: 'intelliQA.ignoreRule',
          arguments: [document.uri, ruleId]
        };
        codeActions.push(ignoreRuleAction);
      }
    }

    return codeActions;
  }
}
