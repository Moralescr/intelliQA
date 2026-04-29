import * as vscode from 'vscode';
import { IntelliQA } from './intelliQA';
import { RpgReportProvider } from './reportProvider';

let linter: IntelliQA;
let diagnosticCollection: vscode.DiagnosticCollection;
let reportProvider: RpgReportProvider;

export function activate(context: vscode.ExtensionContext) {
  console.log('RPG IBM I Linter activado');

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
        vscode.window.showInformationMessage('✅ Análisis RPG completado. Revisa los problemas en el panel inferior.');
      } else {
        vscode.window.showWarningMessage('⚠️ El archivo actual no es un archivo RPG.');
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
        vscode.window.showWarningMessage('⚠️ Abre un archivo RPG para ver el reporte.');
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
        vscode.window.showInformationMessage('🔧 Correcciones automáticas aplicadas.');
      }
    })
  );

  // Analyze already open RPG files when the extension is activated
  vscode.workspace.textDocuments.forEach((doc) => {
    if (isRpgFile(doc)) {
      linter.analyze(doc);
    }
  });

  // Clean up diagnostics when the RPG file is closed
  context.subscriptions.push(
    vscode.workspace.onDidCloseTextDocument((doc) => {
      diagnosticCollection.delete(doc.uri);
    })
  );
}

function isRpgFile(doc: vscode.TextDocument): boolean {
  const rpgExtensions = ['.rpgle', '.sqlrpgle', '.rpg', '.RPGLE', '.SQLRPGLE', '.RPG'];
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
