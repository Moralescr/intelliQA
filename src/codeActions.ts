import * as vscode from 'vscode';

export class IntelliQACodeActionProvider implements vscode.CodeActionProvider {
  public static readonly providedCodeActionKinds = [
    vscode.CodeActionKind.QuickFix
  ];

  public provideCodeActions(
    document: vscode.TextDocument,
    range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext,
    token: vscode.CancellationToken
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
