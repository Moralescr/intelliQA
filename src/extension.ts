import * as vscode from 'vscode';
import { IntelliQA, sessionIgnores } from './intelliQA';
import { RpgReportProvider } from './reportProvider';
import { IntelliQACodeActionProvider } from './codeActions';
import { registerChatParticipant } from './chatParticipant';
import { runIBMiAnalysis } from './services/ibmiService';
import { getAllDiagnostics, exportDiagnosticsToExcel } from './exporter';

let linter: IntelliQA;
let diagnosticCollection: vscode.DiagnosticCollection;
let reportProvider: RpgReportProvider;

export function activate(context: vscode.ExtensionContext) {
  console.log('IntelliQA activado');

  diagnosticCollection = vscode.languages.createDiagnosticCollection('intelliQA');
  context.subscriptions.push(diagnosticCollection);

  linter = new IntelliQA(diagnosticCollection);
  reportProvider = new RpgReportProvider();

  function shouldGroupOnAutoAnalyze(doc: vscode.TextDocument): boolean {
    const existing = diagnosticCollection?.get(doc.uri);
    if (existing && existing.length > 0) {
      return existing.some(d => d.relatedInformation && d.relatedInformation.length > 0);
    }
    return false;
  }

  // Analyze when RPG file is opened
  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((doc) => {
      if (shouldAutoAnalyze(doc)) {
        linter.analyze(doc, false);
      }
    })
  );

  // Analyze RPG file when it is saved
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (shouldAutoAnalyze(doc)) {
        linter.analyze(doc, false); // Always flat when saving/editing
      }
    })
  );

  // Analyze when content changes (with debounce)
  let debounceTimer: NodeJS.Timeout;
  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (shouldAutoAnalyze(event.document)) {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          linter.analyze(event.document, false); // Always flat when actively editing
        }, 800);
      }
    })
  );

  // Analyze when the active text editor changes (e.g., when a file is newly opened/focused)
  // Always use flat mode so individual errors are visible when the user opens a file
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (editor && shouldAutoAnalyze(editor.document)) {
        linter.analyze(editor.document, false);
      }
    })
  );

  // Analyze when visible text editors change (e.g., side-by-side or layout updates)
  // Always use flat mode so individual errors are visible
  context.subscriptions.push(
    vscode.window.onDidChangeVisibleTextEditors((editors) => {
      editors.forEach(editor => {
        if (shouldAutoAnalyze(editor.document)) {
          linter.analyze(editor.document, false);
        }
      });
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

  // Command: Show report (single file or multi-file source file report)
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.showReport', () => {
      const allItems = getAllDiagnostics(diagnosticCollection);
      if (allItems.length === 0) {
        vscode.window.showWarningMessage('No hay problemas para generar el reporte.');
        return;
      }

      const fileCount = new Set(allItems.map(i => i.uri.toString())).size;
      const editor = vscode.window.activeTextEditor;

      if (fileCount > 1 || !editor || !isRpgFile(editor.document)) {
        reportProvider.showGlobalReport(diagnosticCollection, context.extensionPath);
      } else {
        const diagnostics = diagnosticCollection.get(editor.document.uri) || [];
        reportProvider.showReport(editor.document, Array.from(diagnostics), context.extensionPath);
      }
    })
  );

  // Command: Export all problems in Problems tab to Excel
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.exportExcel', async () => {
      const items = getAllDiagnostics(diagnosticCollection);
      await exportDiagnosticsToExcel(items);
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

  // Command: Analyze IBM i source physical file
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.analyzeIBMiSourceFile', async (node?: any) => {
      await runIBMiAnalysis(node, linter, diagnosticCollection);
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

  // Analyze already open RPG files after extension activation completes
  setImmediate(() => {
    vscode.workspace.textDocuments.forEach((doc) => {
      if (shouldAutoAnalyze(doc)) {
        linter.analyze(doc);
      }
    });
  });

  // Clean up session ignores when the RPG file is closed
  context.subscriptions.push(
    vscode.workspace.onDidCloseTextDocument((doc) => {
      const relPath = vscode.workspace.asRelativePath(doc.uri);
      sessionIgnores.delete(relPath);
    })
  );

  // Register the Chat Participant
  registerChatParticipant(context);
}



function isRpgFile(doc: vscode.TextDocument): boolean {
  const rpgExtensions = ['.rpgle', '.sqlrpgle', '.clle', '.pf', '.lf', '.prtf', '.dspf', '.txt',
    '.RPGLE', '.SQLRPGLE', '.CLLE', '.PF', '.LF', '.PRTF', '.DSPF', '.TXT'];
  const fileName = doc.fileName.toLowerCase();
  return rpgExtensions.some(ext => fileName.endsWith(ext.toLowerCase())) ||
    doc.languageId === 'rpgle';
}

function shouldAutoAnalyze(doc: vscode.TextDocument): boolean {
  if (linter && linter.isBatchAnalyzing) {
    return false;
  }
  if (!isRpgFile(doc)) {
    return false;
  }
  // If it's a remote member, only auto-analyze if it's visible in a text editor to avoid background noise
  if (doc.uri.scheme === 'member') {
    return vscode.window.visibleTextEditors.some(e => e.document.uri.toString() === doc.uri.toString());
  }
  return true;
}

export function deactivate() {
  if (diagnosticCollection) {
    diagnosticCollection.clear();
    diagnosticCollection.dispose();
  }
}
