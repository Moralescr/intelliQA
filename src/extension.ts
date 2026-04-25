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

  // Analizar al abrir un archivo RPG
  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((doc) => {
      if (isRpgFile(doc)) {
        linter.analyze(doc);
      }
    })
  );

  // Analizar al guardar
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (isRpgFile(doc)) {
        linter.analyze(doc);
      }
    })
  );

  // Analizar al cambiar contenido (con debounce)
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

  // Comando: Analizar archivo actual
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

  // Comando: Mostrar reporte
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

  // Comando: Aplicar correcciones automáticas
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.fixAll', async () => {
      const editor = vscode.window.activeTextEditor;
      if (editor && isRpgFile(editor.document)) {
        await linter.applyAutoFixes(editor);
        vscode.window.showInformationMessage('🔧 Correcciones automáticas aplicadas.');
      }
    })
  );

  // Analizar archivos ya abiertos al activar la extensión
  vscode.workspace.textDocuments.forEach((doc) => {
    if (isRpgFile(doc)) {
      linter.analyze(doc);
    }
  });

  // Limpiar diagnósticos al cerrar archivo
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
