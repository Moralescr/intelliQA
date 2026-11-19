# IntelliQA RPG Linter

The **IntelliQA RPG Linter** VS Code extension empowers developers and QA teams to automate code standards review, modernize legacy patterns, and audit deliverables for **RPGLE (RPG Full Free)**, **CLLE**, and **C/C++** on **IBM i**. Designed to integrate seamlessly with the [Code for IBM i](https://marketplace.visualstudio.com/items?itemName=halcyontechltd.code-for-ibmi) ecosystem, IntelliQA provides instant inline diagnostics, project-based change filtering (`Qxxxx`/`CLxx`), interactive webview reporting, and an integrated AI assistant to keep your IBM i codebase clean, compliant, and modern.

* **Real-Time Linting:** Enforce 29 automated quality rules covering modern RPG Full Free syntax, SQL injection, arithmetic overflow, obsolete opcodes, unsafe C functions, and control flow limits.
* **Project & Task Filtering:** Filter diagnostics to focus exclusively on lines modified by your active project (`Qxxxx` / `CLxx`), with header change log parsing and zero-normalization.
* **Batch IBM i Audit:** Analyze all members of an IBM i Source Physical File (SPF) directly from the Code for IBM i Object Browser.
* **Interactive Reports:** Track session findings with quality scores, issue lifecycle statuses (*Open*, *In Review*, *Fixed*), and direct click-to-code navigation.
* **Export to CSV:** Export audit findings into a structured, Excel-compatible CSV (UTF-8 with BOM) with 14 pre-formatted columns for QA certification.
* **AI Assistant (`@intelliQA`):** Built-in chat participant to explain violations (`/explicar`), modernize legacy code (`/refactorizar`), and answer RPGLE queries (`/assistant`).
* **Configurable Severities:** Customize rule severity levels (`Error`, `Warning`, `Information`, `Hint`) and thresholds through an intuitive graphical settings UI.

 Check out the full rules manual and detailed documentation [here](docs/RULES_MANUAL.md)!