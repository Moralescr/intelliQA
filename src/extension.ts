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
        linter.analyze(doc, shouldGroupOnAutoAnalyze(doc));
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
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (editor && shouldAutoAnalyze(editor.document)) {
        linter.analyze(editor.document, shouldGroupOnAutoAnalyze(editor.document));
      }
    })
  );

  // Analyze when visible text editors change (e.g., side-by-side or layout updates)
  context.subscriptions.push(
    vscode.window.onDidChangeVisibleTextEditors((editors) => {
      editors.forEach(editor => {
        if (shouldAutoAnalyze(editor.document)) {
          linter.analyze(editor.document, shouldGroupOnAutoAnalyze(editor.document));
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

  // Command: Analyze IBM i source physical file
  context.subscriptions.push(
    vscode.commands.registerCommand('intelliQA.analyzeIBMiSourceFile', async (node?: any) => {
      await runIBMiAnalysis(node);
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
    if (shouldAutoAnalyze(doc)) {
      linter.analyze(doc);
    }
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

async function runIBMiAnalysis(node: any) {
  const codeForIBMiExtension = vscode.extensions.getExtension('halcyontechltd.code-for-ibmi');
  if (!codeForIBMiExtension) {
    vscode.window.showErrorMessage('La extensión Code for IBM i no está instalada o activa.');
    return;
  }

  const api = codeForIBMiExtension.exports;
  if (!api || !api.instance) {
    vscode.window.showErrorMessage('No se pudo acceder a la API de Code for IBM i.');
    return;
  }

  const connection = api.instance.getConnection();
  if (!connection) {
    vscode.window.showErrorMessage('No hay ninguna conexión activa a IBM i. Conéctate primero.');
    return;
  }

  const content = connection.getContent();
  if (!content) {
    vscode.window.showErrorMessage('No se puede acceder al gestor de contenidos de IBM i.');
    return;
  }

  let library: string | undefined;
  let sourceFile: string | undefined;

  // Resolve target node details
  if (node) {
    library = node.library || node.object?.library || node.libraryName;
    const rawSourceFile = node.name || node.object?.name || (typeof node.label === 'string' ? node.label : node.label?.label) || node.path;
    sourceFile = rawSourceFile;

    // If sourceFile is a qualified QSYS path, extract the actual file name
    if (sourceFile && sourceFile.includes('/')) {
      const parts = sourceFile.split('/');
      const filePart = parts.find(p => p.endsWith('.FILE'));
      if (filePart) {
        sourceFile = filePart.substring(0, filePart.indexOf('.'));
      } else {
        sourceFile = parts[parts.length - 1];
      }
    }
  } else {
    // If command is invoked from command palette/editor context, try to resolve from active editor URI
    const editor = vscode.window.activeTextEditor;
    if (editor && editor.document.uri.scheme === 'member') {
      const pathParts = editor.document.uri.path.split('/');
      if (pathParts.length >= 3) {
        library = pathParts[1];
        sourceFile = pathParts[2];
      }
    }
  }

  if (!library || !sourceFile) {
    vscode.window.showWarningMessage('Por favor, selecciona un archivo físico de fuentes en el explorador de IBM i o abre un miembro remoto.');
    return;
  }

  // Retrieve members
  let membersToAnalyze: { library: string, file: string, name: string, extension: string }[] = [];

  try {
    // Analyze a single source file
    await vscode.window.withProgress({
      location: vscode.ProgressLocation.Notification,
      title: `Buscando miembros en ${library}/${sourceFile}...`,
      cancellable: false
    }, async () => {
      const members = await content.getMemberList({ library: library!, sourceFile: sourceFile! });
      membersToAnalyze = members.map((m: any) => ({
        library: library!,
        file: sourceFile!,
        name: m.name,
        extension: m.extension || m.type || ''
      }));
    });
  } catch (err: any) {
    vscode.window.showErrorMessage(`Error al obtener miembros de IBM i: ${err.message || err}`);
    return;
  }

  // Filter supported extensions
  const supported = ['rpgle', 'sqlrpgle', 'clle', 'pf', 'lf', 'prtf', 'dspf', 'txt'];
  const membersFiltered = membersToAnalyze.filter(m => {
    const extRaw = m.extension || '';
    if (!extRaw) {
      const nameParts = m.name.split('.');
      if (nameParts.length > 1) {
        const nameExt = nameParts[nameParts.length - 1].toLowerCase();
        return supported.includes(nameExt);
      }
      return false;
    }
    const ext = extRaw.toLowerCase();
    const cleanExt = ext.startsWith('.') ? ext.slice(1) : ext;
    return supported.includes(cleanExt);
  });

  if (membersFiltered.length === 0) {
    const sample = membersToAnalyze.slice(0, 5).map(m =>
      `${m.name} (ext: ${m.extension || 'none'}, type: ${(m as any).type || 'none'})`
    ).join(', ');

    const detail = ` El archivo de fuentes '${library}/${sourceFile}' resolvió un total de ${membersToAnalyze.length} miembros.`;

    // Debugging serialization
    const nodeKeys = node ? Object.keys(node) : [];
    const safeNode: any = {};
    if (node) {
      for (const key of nodeKeys) {
        try {
          const val = node[key];
          if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean' || val === null || val === undefined) {
            safeNode[key] = val;
          } else if (Array.isArray(val) && val.every(v => typeof v === 'string')) {
            safeNode[key] = val;
          } else if (typeof val === 'object') {
            safeNode[key] = `{keys: ${Object.keys(val).join(',')}}`;
          }
        } catch (e) { }
      }
    }
    const debugInfo = `[resolvedLibrary: ${library}, resolvedSourceFile: ${sourceFile}, nodeKeys: ${nodeKeys.join(',')}, nodeValues: ${JSON.stringify(safeNode)}]`;

    vscode.window.showInformationMessage(
      `No se encontraron miembros con extensiones soportadas (.rpgle, .sqlrpgle, .clle, .pf, .lf, .prtf, .dspf, .txt) para analizar.${detail}` +
      (sample ? ` Muestras encontradas: ${sample}` : ' No se encontró ningún miembro.') +
      ` | Depuración: ${debugInfo}`
    );
    return;
  }

  // Clear previous remote diagnostics to avoid cluttering the Problems panel
  diagnosticCollection.forEach((uri) => {
    if (uri.scheme === 'member') {
      diagnosticCollection.delete(uri);
    }
  });

  // Run analysis in block with progress notification
  let analyzedCount = 0;
  let errorCount = 0;
  const total = membersFiltered.length;

  await vscode.window.withProgress({
    location: vscode.ProgressLocation.Notification,
    title: "Analizando miembros...",
    cancellable: true
  }, async (progress, token) => {
    for (let i = 0; i < total; i++) {
      if (token.isCancellationRequested) {
        break;
      }
      const member = membersFiltered[i];
      progress.report({
        message: `${member.name}.${member.extension} (${i + 1}/${total})`,
        increment: (1 / total) * 100
      });

      try {
        const ext = member.extension;
        const cleanExt = ext.startsWith('.') ? ext : `.${ext}`;
        const uri = vscode.Uri.parse(`member:/${member.library}/${member.file}/${member.name}${cleanExt}`);
        const doc = await vscode.workspace.openTextDocument(uri);
        linter.analyze(doc, true);
        analyzedCount++;
      } catch (err) {
        console.error(`Error al analizar miembro ${member.name}:`, err);
        errorCount++;
      }
    }
  });

  vscode.window.showInformationMessage(
    `Análisis finalizado: ${analyzedCount} miembros analizados con éxito.${errorCount > 0 ? ` ${errorCount} errores al cargar.` : ''}`
  );
}

function isRpgFile(doc: vscode.TextDocument): boolean {
  const rpgExtensions = ['.rpgle', '.sqlrpgle', '.clle', '.pf', '.lf', '.prtf', '.dspf', '.txt',
    '.RPGLE', '.SQLRPGLE', '.CLLE', '.PF', '.LF', '.PRTF', '.DSPF', '.TXT'];
  const fileName = doc.fileName.toLowerCase();
  return rpgExtensions.some(ext => fileName.endsWith(ext.toLowerCase())) ||
    doc.languageId === 'rpgle';
}

function shouldAutoAnalyze(doc: vscode.TextDocument): boolean {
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
