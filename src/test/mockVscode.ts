import Module = require('module');

// Intercept require calls for 'vscode' and return a mock implementation
const originalRequire = Module.prototype.require;
Module.prototype.require = function (id: string) {
  if (id === 'vscode') {
    return {
      DiagnosticSeverity: {
        Error: 0,
        Warning: 1,
        Information: 2,
        Hint: 3
      },
      Position: class {
        line: number;
        character: number;
        constructor(line: number, character: number) {
          this.line = line;
          this.character = character;
        }
      },
      Range: class {
        start: any;
        end: any;
        constructor(start: any, end: any) {
          this.start = start;
          this.end = end;
        }
      },
      Location: class {
        uri: any;
        range: any;
        constructor(uri: any, range: any) {
          this.uri = uri;
          this.range = range;
        }
      },
      Diagnostic: class {
        range: any;
        message: string;
        severity: number;
        source?: string;
        code?: any;
        relatedInformation?: any[];
        constructor(range: any, message: string, severity: number) {
          this.range = range;
          this.message = message;
          this.severity = severity;
        }
      },
      DiagnosticRelatedInformation: class {
        location: any;
        message: string;
        constructor(location: any, message: string) {
          this.location = location;
          this.message = message;
        }
      },
      workspace: {
        getConfiguration: () => ({
          get: (key: string, defaultVal: any) => defaultVal ?? true
          get: (_key: string, defaultVal: any) => defaultVal ?? true
        }),
        onDidChangeConfiguration: () => ({ dispose: () => {} }),
        asRelativePath: (uri: any) => uri?.fsPath || uri?.toString() || 'test.rpgle'
      },
      window: {
        visibleTextEditors: []
      }
    };
  }
  return originalRequire.apply(this, arguments as any);
};
