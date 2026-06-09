import * as vscode from 'vscode';
import { IntelliQA, sessionIgnores } from './intelliQA';
import { RpgReportProvider } from './reportProvider';
import { IntelliQACodeActionProvider } from './codeActions';
import { registerChatParticipant } from './chatParticipant';

let linter: IntelliQA;
let diagnosticCollection: vscode.DiagnosticCollection;
let reportProvider: RpgReportProvider;

export function activate(context: vscode.ExtensionContext) {
  console.log('IntelliQA activado');

  diagnosticCollection = vscode.languages.createDiagnosticCollection('intelliQA');
  context.subscriptions.push(diagnosticCollection);

  linter = new IntelliQA(diagnosticCollection);
  reportProvider = new RpgReportProvider();

  // Analyze when RPG file is opened
  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((doc) => {
      if (isRpgFile(doc)) {
        linter.analyze(doc);
      }
    })
  );

  // Analyze when RPG file is saved
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (isRpgFile(doc)) {
        linter.analyze(doc);
      }
    })
  );

  // Analyze when content changes (with debounce)
  let debounceTimer: NodeJS.Timeout;
  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (isRpgFile(event.document)) {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          linter.analyze(event.document);
        }, 800);
      }
    })
  );

  // Command: Analyze current RPG file
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.runAnalysis', () => {
      const editor = vscode.window.activeTextEditor;
      if (editor && isRpgFile(editor.document)) {
        linter.analyze(editor.document);
        vscode.window.showInformationMessage('Análisis RPG completado. Revisa los problemas en el panel inferior.');
      } else {
        vscode.window.showWarningMessage('El archivo actual no es un archivo RPG.');
      }
    })
  );

  // Command: Show report
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.showReport', () => {
      const editor = vscode.window.activeTextEditor;
      if (editor && isRpgFile(editor.document)) {
        const diagnostics = diagnosticCollection.get(editor.document.uri) || [];
        reportProvider.showReport(editor.document, Array.from(diagnostics));
      } else {
        vscode.window.showWarningMessage('Abre un archivo RPG para ver el reporte.');
      }
    })
  );

  // Command: Show Settings UI
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.showSettings', () => {
      import('./settingsUI').then(({ showSettingsUI }) => {
        showSettingsUI(context);
      });
    })
  );

  // Command: Apply auto fixes
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.fixAll', async () => {
      const editor = vscode.window.activeTextEditor;
      if (editor && isRpgFile(editor.document)) {
        await linter.applyAutoFixes(editor);
        vscode.window.showInformationMessage('Correcciones automáticas aplicadas.');
      }
    })
  );

  // Command: Ignore rule temporarily in-memory (per session/editor)
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.ignoreRule', async (uri: vscode.Uri, ruleId: string) => {
      const relPath = vscode.workspace.asRelativePath(uri);
      const ignoreTarget = ruleId.toLowerCase();
      
      let fileIgnores = sessionIgnores.get(relPath);
      if (!fileIgnores) {
        fileIgnores = new Set<string>();
        sessionIgnores.set(relPath, fileIgnores);
      }
      
      if (!fileIgnores.has(ignoreTarget)) {
        fileIgnores.add(ignoreTarget);
        vscode.window.showInformationMessage(`Ignorada regla ${ruleId} temporalmente para el archivo ${relPath} (se restablecerá al cerrar el archivo).`);
        
        // Re-analyze document to update diagnostics
        const doc = vscode.workspace.textDocuments.find(d => d.uri.toString() === uri.toString());
        if (doc) {
          linter.analyze(doc);
        }
      }
    })
  );

  // Register Code Actions Provider for RPGLE files (supporting all schemes like file, member, etc.)
  context.subscriptions.push(
    vscode.languages.registerCodeActionsProvider(
      { language: 'rpgle' },
      new IntelliQACodeActionProvider(),
      {
        providedCodeActionKinds: IntelliQACodeActionProvider.providedCodeActionKinds
      }
    )
  );

  // Analyze already open RPG files when the extension is activated
  vscode.workspace.textDocuments.forEach((doc) => {
    if (isRpgFile(doc)) {
      linter.analyze(doc);
    }
  });

  // Clean up diagnostics and session ignores when the RPG file is closed
  context.subscriptions.push(
    vscode.workspace.onDidCloseTextDocument((doc) => {
      diagnosticCollection.delete(doc.uri);
      const relPath = vscode.workspace.asRelativePath(doc.uri);
      sessionIgnores.delete(relPath);
    })
  );

  // Register the Chat Participant
  registerChatParticipant(context);
}

function isRpgFile(doc: vscode.TextDocument): boolean {
  const rpgExtensions = ['.rpgle', '.sqlrpgle', '.clle', '.RPGLE', '.SQLRPGLE', '.CLLE'];
  const fileName = doc.fileName.toLowerCase();
  return rpgExtensions.some(ext => fileName.endsWith(ext.toLowerCase())) ||
    doc.languageId === 'rpgle';
}

export function deactivate() {
  if (diagnosticCollection) {
    diagnosticCollection.clear();
    diagnosticCollection.dispose();
  }
}
