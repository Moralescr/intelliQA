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
      }
    };
  }
  return originalRequire.apply(this, arguments as any);
};
