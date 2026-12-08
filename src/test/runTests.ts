import './mockVscode';
import * as assert from 'assert';
import { requireInzRule } from '../rules/requireInz';
import { fileUsageRule } from '../rules/fileUsage';
import { fileOpenCloseRule } from '../rules/fileOpenClose';
import { ctlOptAzRule } from '../rules/ctlOptAz';
import { requireFreeRule } from '../rules/requireFree';
import { namingConventionsRule } from '../rules/namingConventions';
import { indicatorLiteralRule } from '../rules/indicatorLiteral';
import { copyLibraryRule } from '../rules/copyLibrary';
import { sqlInjectionRule } from '../rules/sqlInjection';
import { selectAsteriskRule } from '../rules/selectAsterisk';
import { bifAssignmentRule } from '../rules/bifAssignment';
import { unusedDefinitionsRule } from '../rules/unusedDefinitions';
import { unusedSubfieldsRule } from '../rules/unusedSubfields';
import { unusedSubroutinesRule } from '../rules/unusedSubroutines';
import { deprecatedOpcodesRule } from '../rules/deprecatedOpcodes';
import { noKdsRule } from '../rules/noKds';
import { copyrightCommentRule } from '../rules/copyrightComment';
import { unusedProceduresRule } from '../rules/unusedProcedures';
import { blankLiteralRule } from '../rules/blankLiteral';
import { requireSelectOtherRule } from '../rules/requireSelectOther';
import { arithmeticOverflowRule } from '../rules/arithmeticOverflow';
import { sqlMaxJoinsRule } from '../rules/sqlMaxJoins';
import { avoidDynamicSqlRule } from '../rules/avoidDynamicSql';
import { sqlSetOptionDatfmtRule } from '../rules/sqlSetOptionDatfmt';
import { blockLengthRule } from '../rules/blockLength';
import { nestingDepthRule } from '../rules/nestingDepth';
import { requireIfElseRule } from '../rules/requireIfElse';
import { cUnsafeFunctionsRule } from '../rules/cUnsafeFunctions';
import {
  parseProjectChangeLog,
  resolveUserFilterInput,
  createForwardRangeFilter,
  isLineMatchingFilter,
  isFilterScopeMatching,
  findProjectInChangeLog
} from '../projectFilter';
import { IntelliQA } from '../intelliQA';
import { RpgReportProvider } from '../reportProvider';
import { isComment, isRpgFile, isCFile, parseStatements } from '../helpers';
import { LineMetadata } from '../types';
import { getAllDiagnostics } from '../exporter';
import { shouldAnalyzeSourceMember } from '../services/ibmiService';
import * as vscode from 'vscode';
import * as path from 'path';

function createMockConfig(overrides: Record<string, any> = {}) {
  return {
    get: (key: string, defaultValue: any) => {
      if (key in overrides) {
        return overrides[key];
      }
      return defaultValue;
    }
  } as any;
}

function createLineMetadata(code: string, filename: string = 'test.rpgle'): LineMetadata[] {
  return code.split('\n').map((lineText, index) => {
    return {
      index,
      text: lineText,
      isComment: isComment(lineText, filename),
      upperText: lineText.toUpperCase()
    };
  });
}

function testRequireInz() {
  console.log('  Running requireInz (VAR-001) tests...');
  const config = createMockConfig();

  // Test Case 1: Simple declared variable with INZ -> should pass
  {
    const code = `dcl-s myVar char(10) inz('test');`;
    const lines = createLineMetadata(code);
    const results = requireInzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should have no errors when variable has INZ');
  }

  // Test Case 2: Simple declared variable without INZ -> should fail
  {
    const code = `dcl-s myVar char(10);`;
    const lines = createLineMetadata(code);
    const results = requireInzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should find 1 error for missing INZ');
    assert.strictEqual(results[0].rule, 'VAR-001');
    assert.strictEqual(results[0].line, 0);
  }

  // Test Case 3: Multiline declared variable with INZ on next line -> should pass
  {
    const code = `dcl-s myVar char(10)
                    inz('test');`;
    const lines = createLineMetadata(code);
    const results = requireInzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should support multiline INZ');
  }

  // Test Case 4: Prototype declaration (DCL-PR) parameters -> should pass (no INZ needed)
  {
    const code = `
      dcl-pr myProc;
        param1 char(10);
      end-pr;
    `;
    const lines = createLineMetadata(code);
    const results = requireInzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Prototype parameters should not require INZ');
  }

  // Test Case 5: Allowed exceptions like LIKE, TEMPLATE, etc. -> should pass
  {
    const code = `
      dcl-s varLike like(otherVar);
      dcl-s varTemplate char(10) template;
      dcl-s varImport char(10) import;
    `;
    const lines = createLineMetadata(code);
    const results = requireInzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Allowed exceptions like LIKE/TEMPLATE/IMPORT should not require INZ');
  }

  // Test Case 6: Pointer variables -> should pass (no INZ needed)
  {
    const code = `
      dcl-s myPtr pointer;
      dcl-s procPtr pointer(*proc);
    `;
    const lines = createLineMetadata(code);
    const results = requireInzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Pointer variables should not require INZ');
  }

  // Test Case 7: Commented-out variable starting with CL01 prefix -> should pass
  {
    const code = `
      CL01   //dcl-s myVar char(10);
      dcl-s activeVar char(10) inz('active');
    `;
    const lines = createLineMetadata(code);
    const results = requireInzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should ignore commented-out variables starting with CL01');
  }

  // Test Case 8: Active variable following a commented-out variable starting with CL01 prefix -> should report error on the active line, not the commented line
  {
    const code = `
      CL01   //dcl-s myVar char(10);
      dcl-s activeVar char(10);
    `;
    const lines = createLineMetadata(code);
    const results = requireInzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should report 1 error for activeVar missing INZ');
    assert.strictEqual(results[0].line, 2, 'Should report the error on the active line (line 2)');
  }

  // Test Case 9: Variable with INZ and comment after it -> should pass
  {
    const code = `dcl-s vprm               char(1024) inz;   // For file AUPXM`;
    const lines = createLineMetadata(code);
    const results = requireInzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass when variable has INZ and comment after it');
  }

  // Test Case 10: Variable without INZ but with a comment after it -> should fail (warn about missing INZ) without crashing
  {
    const code = `dcl-s vprm               char(1024);   // For file AUPXM`;
    const lines = createLineMetadata(code);
    const results = requireInzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should report 1 error for missing INZ');
    assert.strictEqual(results[0].rule, 'VAR-001');
    assert.strictEqual(results[0].line, 0);
  }

  // Test Case 11: Copybook file (e.g. QCOPYSRC member or .rpgleinc file) -> should bypass requireInz check and pass even without INZ
  {
    const code = `dcl-s myUninitializedVar char(10);`;
    const lines = createLineMetadata(code);

    // QCOPYSRC path should pass
    const resultsQcopy = requireInzRule.checkDocument!(lines, config, 'member:/CONNECTION/LIBRARY/QCOPYSRC/MEMBER.MBR');
    assert.strictEqual(resultsQcopy.length, 0, 'Should bypass requireInz check for QCOPYSRC files');

    // .rpgleinc path should pass
    const resultsRpgleinc = requireInzRule.checkDocument!(lines, config, 'c:/projects/copy/myinc.rpgleinc');
    assert.strictEqual(resultsRpgleinc.length, 0, 'Should bypass requireInz check for .rpgleinc files');

    // Windows backslash path with \copy\ should pass
    const resultsWinCopy = requireInzRule.checkDocument!(lines, config, 'c:\\projects\\copy\\myinc.rpgle');
    assert.strictEqual(resultsWinCopy.length, 0, 'Should bypass requireInz check for Windows-style copybook paths');

    // standard rpgle path should NOT pass
    const resultsRpgle = requireInzRule.checkDocument!(lines, config, 'member:/CONNECTION/LIBRARY/QRPGLESRC/MEMBER.rpgle');
    assert.strictEqual(resultsRpgle.length, 1, 'Should NOT bypass requireInz check for standard rpgle files');
  }

  // Test Case 12: File with a /copy compiler directive followed by a dcl-s declaration -> should not merge or flag the /copy line
  {
    const code = `
      /copy QCOPYSRC,constantes
      dcl-s activeVar char(10);
    `;
    const lines = createLineMetadata(code);
    const results = requireInzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should find exactly 1 error for activeVar missing INZ');
    assert.strictEqual(results[0].line, 2, 'Should report the error on the dcl-s line (line 2), not on the /copy line (line 1)');
  }

  // Test Case 13: DCL-S declaration with DIM -> should pass (no INZ required)
  {
    const code = `dcl-s Files char(256) dim(150);`;
    const lines = createLineMetadata(code);
    const results = requireInzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass when variable definition has DIM keyword');
  }

  // Test Case 14: DCL-S declaration with VARCHAR -> should pass (no INZ required)
  {
    const code = `dcl-s wVar varchar(50);`;
    const lines = createLineMetadata(code);
    const results = requireInzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass when variable definition is VARCHAR without INZ');
  }

  // Test Case 15: String literals containing DCL-S or DCL-PR must not trigger VAR-001
  {
    const code = `
      snd-msg 'Error en DCL-S de variable';
      msg = 'DCL-PR sin END-PR';
    `;
    const lines = createLineMetadata(code);
    const results = requireInzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'String literals with DCL-S/DCL-PR must not trigger VAR-001');
  }

  // Test Case 16: CTDATA and OBJECT exemptions pass, while var named $inz or dim# without INZ still fails
  {
    const code = `
      dcl-s arrCt char(10) dim(5) ctdata;
      dcl-s objJava object(*java:'java.lang.String');
      dcl-s $inz char(10);
      dcl-s dim# packed(5:0);
    `;
    const lines = createLineMetadata(code);
    const results = requireInzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 2, 'CTDATA/OBJECT should pass, while $inz and dim# without INZ must flag VAR-001');
  }
}

function testFileUsage() {
  console.log('  Running fileUsage (FIL-001) tests...');
  const config = createMockConfig();

  // Test Case 1: Correctly declared file and used correctly -> should pass
  {
    const code = `
      dcl-f myFile usage(*input);
      read myFile;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should have no errors when file is used correctly');
  }

  // Test Case 2: File declared with update usage, but never updated -> should fail (unused update privilege)
  {
    const code = `
      dcl-f myFile usage(*input:*update);
      read myFile;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should find 1 error for unused update privilege');
    assert.ok(results[0].message.includes('pero no se encontró ninguna instrucción'), 'Message should indicate unused privilege');
  }

  // Test Case 3: File declared with input, but delete is performed -> should fail (invalid operation)
  {
    const code = `
      dcl-f myFile usage(*input);
      delete myFile;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 2, 'Should find 2 errors: invalid delete operation and unused input privilege');
  }

  // Test Case 4: Multiline declaration of file and usage -> should pass if used correctly
  {
    const code = `
      dcl-f myFile
        usage(*input:*update);
      read myFile;
      update myFile;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should handle multiline DCL-F and USAGE declarations');
  }

  // Test Case 5: File declared with update usage, but write is performed -> should fail (invalid operation)
  {
    const code = `
      dcl-f myFile usage(*update);
      chain myFile;
      update myFile;
      write myFile;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should find 1 error for invalid write operation');
    assert.ok(results[0].message.includes('no está permitida'), 'Message should indicate operation not allowed');
  }

  // Test Case 7: Logical file without RENAME (e.g. ADHCPL9) updated via base record format (RADHCP) -> should pass
  {
    const code = `
      dcl-f ADHCPL9 usage(*update) keyed;

      if %found(ADHCPL9);
        update RADHCP;
      endif;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should recognize base record format RADHCP for logical file ADHCPL9 without RENAME');
  }

  // Test Case 8: Combination of ADHCPL9 (unrenamed) and ADHCPL1 (renamed rAdhcp:rAdhcpl1) -> should pass for both
  {
    const code = `
      dcl-f ADHCPL9 usage(*update) keyed;
      dcl-f ADHCPL1 usage(*update) keyed rename(rAdhcp:rAdhcpl1);

      if %found(ADHCPL9);
        update RADHCP;
      endif;

      if %found(ADHCPL1);
        update rAdhcpl1;
      endif;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should handle both unrenamed LF (ADHCPL9) and renamed LF (ADHCPL1) without collision');
  }

  // Test Case 9: File usage justified by %equal(myFile) -> should pass for usage(*input)
  {
    const code = `
      dcl-f myFile usage(*input) keyed;
      if %equal(myFile);
        // do something
      endif;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should consider usage(*input) justified when %equal(myFile) is used');
  }

  // --- New tests for v1.0.0 improvements ---

  // Test Case 10 (FP-2): EXEC SQL DELETE FROM should NOT be treated as RPG DELETE opcode
  {
    const code = `
      dcl-f CLIENTES usage(*input);
      read CLIENTES;
      exec sql
        delete from CLIENTES where estado = 'INACTIVO';
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'FP-2: EXEC SQL DELETE FROM must not be treated as RPG DELETE opcode');
  }

  // Test Case 11 (FP-2): EXEC SQL UPDATE should NOT be treated as RPG UPDATE opcode
  {
    const code = `
      dcl-f CLIENTES usage(*input);
      read CLIENTES;
      exec sql
        update CLIENTES set nombre = 'TEST' where id = 1;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'FP-2: EXEC SQL UPDATE must not be treated as RPG UPDATE opcode');
  }

  // Test Case 12 (FP-1): Variable with same name as file used as search argument for ANOTHER file
  // must NOT falsely justify usage on the first file
  {
    const code = `
      dcl-f ESTADO usage(*input);
      dcl-f CLIENTES usage(*input);
      dcl-s ESTADO char(10);
      chain (ESTADO) CLIENTES;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    // CLIENTES was read via CHAIN (pass), but file ESTADO was never read (only variable ESTADO was used as key)
    assert.strictEqual(results.length, 1, 'FP-1: File ESTADO must report unused privilege even though variable ESTADO was in CHAIN statement');
    assert.ok(results[0].message.includes('ESTADO'), 'Error must refer to file ESTADO');
  }

  // Test Case 13 (FP-4): %found without explicit argument after READ should justify INPUT
  {
    const code = `
      dcl-f CLIENTES usage(*input) keyed;
      read CLIENTES;
      if %found;
        // do something
      endif;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'FP-4: Bare %found after READ should justify INPUT usage');
  }

  // Test Case 14 (FP-5): QUALIFIED file with dot-notation should be recognized
  {
    const code = `
      dcl-f CLIENTES usage(*input) qualified;
      read CLIENTES.RCLIENTES;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'FP-5: QUALIFIED file with dot-notation (READ CLIENTES.RCLIENTES) must be recognized');
  }

  // Test Case 15: CHAIN with keyed access using parenthesized key list -> should pass
  {
    const code = `
      dcl-f CLIENTES usage(*input:*update) keyed;
      chain (key1:key2) CLIENTES;
      update CLIENTES;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'CHAIN with parenthesized key list must correctly identify the file operand');
  }

  // Test Case 16: %OPEN alone does NOT justify USAGE(*INPUT) without an actual read operation
  {
    const code = `
      dcl-f CLIENTES usage(*input) usropn;
      if not %open(CLIENTES);
        open CLIENTES;
      endif;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, '%OPEN alone must not justify USAGE(*INPUT)');
    assert.ok(results[0].message.includes('pero no se encontró ninguna instrucción'), 'Message should indicate unused privilege');
  }

  // Test Case 17: CHAIN with single identifier key without parentheses (e.g. chain idCliente CLIENTES)
  {
    const code = `
      dcl-f CLIENTES usage(*input) keyed;
      chain idCliente CLIENTES;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'CHAIN with simple key without parentheses must correctly identify the file operand');
  }

  // Test Case 18: SETLL with figurative constant key (e.g. setll *loval CLIENTES)
  {
    const code = `
      dcl-f CLIENTES usage(*input) keyed;
      setll *loval CLIENTES;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'SETLL with *loval must correctly identify the file operand');
  }

  // Test Case 19: CHAIN with %KDS BIF (e.g. chain %kds(dsKey) CLIENTES)
  {
    const code = `
      dcl-f CLIENTES usage(*input) keyed;
      chain %kds(dsKey) CLIENTES;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'CHAIN with %KDS must correctly identify the file operand');
  }

  // Test Case 20: Opcode extender (N) No-Lock on READ (e.g. read(n) CLIENTES)
  {
    const code = `
      dcl-f CLIENTES usage(*input);
      read(n) CLIENTES;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'READ(N) must be recognized as valid INPUT usage');
  }

  // Test Case 21: Opcode extender (E) Error-handling on CHAIN (e.g. chain(e) idCliente CLIENTES)
  {
    const code = `
      dcl-f CLIENTES usage(*input) keyed;
      chain(e) idCliente CLIENTES;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'CHAIN(E) with simple key must be recognized as valid INPUT usage');
  }

  // Test Case 22: Opcode extender (E) on UPDATE (e.g. update(e) RCLIENTES)
  {
    const code = `
      dcl-f CLIENTES usage(*input:*update);
      read CLIENTES;
      update(e) RCLIENTES;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'UPDATE(E) must be recognized as valid UPDATE usage');
  }

  // Test Case 23: TEMPLATE file should be completely ignored (never flagged as unused)
  {
    const code = `
      dcl-f CLIENTES_T usage(*input) template;
      dcl-ds dsCliente likerec(CLIENTES_T.RCLIENTES);
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'TEMPLATE files must be ignored without reporting unused privileges');
  }

  // Test Case 24: File name with IBM i special character # (e.g. F#CLIE)
  {
    const code = `
      dcl-f F#CLIE usage(*input);
      read(n) F#CLIE;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'File names with # must be recognized correctly in DCL-F and opcodes');
  }

  // Test Case 25: String literal key with spaces and containing 'DCL-' substring
  {
    const code = `
      dcl-f CLIENTES usage(*input) keyed;
      chain 'DCL-01 SAN JOSE' CLIENTES;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Literal keys with spaces and DCL- substring must be recognized correctly');
  }

  // Test Case 26: CHAIN with nested parentheses and BIFs inside key list
  {
    const code = `
      dcl-f CLIENTES usage(*input) keyed;
      chain (%trim(k1) : %dec(k2:5:0)) CLIENTES;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'CHAIN with nested parentheses/BIFs in key list must be recognized');
  }

  // Test Case 27: CHAIN with array element and nested BIF outside outer parentheses
  {
    const code = `
      dcl-f CLIENTES usage(*input) keyed;
      dcl-f SUCURSALES usage(*input) keyed;
      chain arrClaves(i) CLIENTES;
      chain %subst(%trim(k):1:5) SUCURSALES;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'CHAIN with array element or nested BIF key must be recognized');
  }

  // Test Case 28: QUALIFIED file combined with RENAME and EXTDESC
  {
    const code = `
      dcl-f CLIENTES usage(*input) qualified rename(RCLI:RCLIENTES);
      dcl-f ADHCPL9 usage(*update) extdesc('MYLIB/ADHCP') extfile(*extdesc) keyed;
      read CLIENTES.RCLIENTES;
      if %found(ADHCPL9);
        update RADHCP;
      endif;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'QUALIFIED+RENAME and EXTDESC formats must be recognized');
  }

  // Test Case 29: String literal containing opcode/file name and DS subfield named like opcode must NOT trigger false positives
  {
    const code = `
      dcl-f CLIENTES usage(*input);
      dcl-s msg varchar(100);
      dcl-ds ds qualified;
        update int(10);
      end-ds;
      read CLIENTES;
      msg = 'Error en UPDATE CLIENTES';
      ds.update = 1;
    `;
    const lines = createLineMetadata(code);
    const results = fileUsageRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Strings with UPDATE CLIENTES and ds.update subfield must not trigger false positives');
  }

  console.log('    \x1b[32m✔ All fileUsage tests passed\x1b[0m');
}

function testCtlOptAz() {
  console.log('  Running ctlOptAz (CTL-001) tests...');
  const config = createMockConfig();

  // Test Case 1: Skip CLLE, PF, LF, PRTF, DSPF, and TXT files
  {
    const code = ``;
    const lines = createLineMetadata(code);
    const resultsClle = ctlOptAzRule.checkDocument!(lines, config, 'test.clle');
    assert.strictEqual(resultsClle.length, 0, 'Should skip analysis for .clle files');
    const resultsPf = ctlOptAzRule.checkDocument!(lines, config, 'test.pf');
    assert.strictEqual(resultsPf.length, 0, 'Should skip analysis for .pf files');
    const resultsLf = ctlOptAzRule.checkDocument!(lines, config, 'test.lf');
    assert.strictEqual(resultsLf.length, 0, 'Should skip analysis for .lf files');
    const resultsPrtf = ctlOptAzRule.checkDocument!(lines, config, 'test.prtf');
    assert.strictEqual(resultsPrtf.length, 0, 'Should skip analysis for .prtf files');
    const resultsDspf = ctlOptAzRule.checkDocument!(lines, config, 'test.dspf');
    assert.strictEqual(resultsDspf.length, 0, 'Should skip analysis for .dspf files');
    const resultsTxt = ctlOptAzRule.checkDocument!(lines, config, 'test.txt');
    assert.strictEqual(resultsTxt.length, 0, 'Should skip analysis for .txt files');
  }

  // Test Case 2: Missing CTL-OPT declaration -> should fail
  {
    const code = `dcl-s myVar int(10);`;
    const lines = createLineMetadata(code);
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should find 1 error for missing CTL-OPT');
    assert.strictEqual(results[0].rule, 'CTL-001');
  }

  // Test Case 3: CTL-OPT with all parameters -> should pass
  {
    const code = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*srcstmt)
        datfmt(*iso)
        actgrp(*caller)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
    `;
    const lines = createLineMetadata(code);
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass when all required parameters are present');
  }

  // Test Case 4: CTL-OPT missing copyright parameter -> should fail
  {
    const code = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*srcstmt)
        datfmt(*iso)
        actgrp(*caller);
    `;
    const lines = createLineMetadata(code);
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail when copyright parameter is missing');
    assert.ok(results[0].message.includes('COPYRIGHT'), 'Error should mention missing copyright');
  }

  // Test Case 5: CTL-OPT missing datfmt parameter in .sqlrpgle -> should fail
  {
    const code = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*srcstmt)
        actgrp(*caller)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 1, 'Should fail when datfmt parameter is missing on .sqlrpgle');
    assert.ok(results[0].message.includes('DATFMT'), 'Error should mention missing datfmt');
  }

  // Test Case 6: CTL-OPT missing datfmt parameter in standard .rpgle -> should pass
  {
    const code = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*srcstmt)
        actgrp(*caller)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
    `;
    const lines = createLineMetadata(code, 'test.rpgle');
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass when datfmt is missing on standard .rpgle');
  }

  // Test Case 7: CTL-OPT with ACTGRP(*NEW) -> should pass
  {
    const code = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*srcstmt)
        actgrp(*new)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
    `;
    const lines = createLineMetadata(code, 'test.rpgle');
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass when ACTGRP(*NEW) is specified');
  }

  // Test Case 9: AMxxxx programs (e.g. AM2600.rpgle) without dftactgrp and actgrp -> should pass
  {
    const code = `
      CTL-OPT
        alwnull(*usrctl)
        option(*srcstmt)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
    `;
    const lines = createLineMetadata(code, 'AM2600.rpgle');
    const results = ctlOptAzRule.checkDocument!(lines, config, 'AM2600.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass for AM2600 program without dftactgrp and actgrp parameters');
  }

  // Test Case 8: CTL-OPT missing both ACTGRP(*CALLER) and ACTGRP(*NEW) -> should fail
  {
    const code = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*srcstmt)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
    `;
    const lines = createLineMetadata(code, 'test.rpgle');
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail when activation group is missing');
    assert.ok(results[0].message.includes('ACTGRP'), 'Error should mention missing ACTGRP');
  }

  // Test Case 10: CTL-OPT with option(*nodebugio) instead of option(*srcstmt) -> should report disallowed option
  {
    const code = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*nodebugio)
        actgrp(*caller)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
    `;
    const lines = createLineMetadata(code, 'test.rpgle');
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail when option(*srcstmt) is replaced by *nodebugio');
    assert.ok(results[0].message.includes('*NODEBUGIO'), 'Error should mention *NODEBUGIO');
    assert.ok(results[0].message.includes('OPTION(*SRCSTMT)'), 'Error should mention OPTION(*SRCSTMT)');
    assert.ok(!results[0].message.includes('le faltan parámetros'), 'Error should not say parameters are missing when option() is present');
  }

  // Test Case 11: CTL-OPT with option(*srcstmt:*nodebugio) -> should tell user to remove *NODEBUGIO
  {
    const code = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*srcstmt:*nodebugio)
        actgrp(*caller)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
    `;
    const lines = createLineMetadata(code, 'test.rpgle');
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail when extra options like *nodebugio are added to option()');
    assert.ok(results[0].message.includes('*NODEBUGIO'), 'Error should mention *NODEBUGIO');
    assert.ok(results[0].message.includes('Elimínelas'), 'Error should tell user to remove disallowed options');
    assert.ok(results[0].message.includes('OPTION(*SRCSTMT)'), 'Error should mention OPTION(*SRCSTMT)');
    assert.ok(!results[0].message.includes('le faltan parámetros'), 'Error should not say parameters are missing');
  }

  // Test Case 12: CTL-OPT with any other extra value in option(*srcstmt:*nounref) -> should tell user to remove *NOUNREF
  {
    const code = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*srcstmt:*nounref)
        actgrp(*caller)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
    `;
    const lines = createLineMetadata(code, 'test.rpgle');
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail when any extra option is present in option()');
    assert.ok(results[0].message.includes('*NOUNREF'), 'Error should mention *NOUNREF');
    assert.ok(results[0].message.includes('OPTION(*SRCSTMT)'), 'Error should mention OPTION(*SRCSTMT)');
    assert.ok(!results[0].message.includes('le faltan parámetros'), 'Error should not say parameters are missing');
  }

  // Test Case 13: CTL-OPT with option(*nodebugio: *srcstmt) -> points to option() line and tells user to remove *NODEBUGIO
  {
    const code = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*nodebugio: *srcstmt)
        actgrp(*caller)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
    `;
    const lines = createLineMetadata(code, 'test.rpgle');
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail for option(*nodebugio: *srcstmt)');
    assert.strictEqual(results[0].line, 4, 'Should report directly on the option(...) line');
    assert.ok(results[0].message.includes('*NODEBUGIO'), 'Error should mention *NODEBUGIO');
    assert.ok(results[0].message.includes('Elimínelas'), 'Error should tell user to remove disallowed options');
    assert.ok(!results[0].message.includes('le faltan parámetros'), 'Error should not say parameters are missing');
  }

  // Test Case 14: CTL-OPT with invalid datfmt(*ymd) in .sqlrpgle vs completely missing option()
  {
    const invalidDatfmtCode = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*srcstmt)
        datfmt(*ymd)
        actgrp(*caller)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
    `;
    const invalidRes = ctlOptAzRule.checkDocument!(createLineMetadata(invalidDatfmtCode, 'test.sqlrpgle'), config, 'test.sqlrpgle');
    assert.strictEqual(invalidRes.length, 1, 'Should fail for datfmt(*ymd)');
    assert.ok(!invalidRes[0].message.includes('le faltan parámetros'), 'Present parameter with invalid value should not say missing');
    assert.ok(invalidRes[0].message.includes('DATFMT(*ISO)'), 'Error should reference expected DATFMT(*ISO)');

    const missingOptionCode = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        actgrp(*caller)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
    `;
    const missingRes = ctlOptAzRule.checkDocument!(createLineMetadata(missingOptionCode, 'test.rpgle'), config, 'test.rpgle');
    assert.strictEqual(missingRes.length, 1);
    assert.ok(missingRes[0].message.includes('le faltan parámetros'), 'Completely missing option() should still say parameters are missing');
  }
}

function testRequireFree() {
  console.log('  Running requireFree (FMT-001) tests...');
  const config = createMockConfig();

  // Test Case 1: First line starts with **FREE -> should pass
  {
    const code = `**FREE\nctl-opt dftactgrp(*no);`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => requireFreeRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Should have no errors when **FREE is present');
  }

  // Test Case 2: First line does not start with **FREE -> should fail
  {
    const code = `ctl-opt dftactgrp(*no);`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => requireFreeRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 1, 'Should find 1 error for missing **FREE');
    assert.strictEqual(results[0].rule, 'FMT-001');
  }

  // Test Case 3: Non-RPG files (dspf, clle, prtf, pf, lf) without **FREE -> should pass
  {
    const code = `A          R RECORD1`;
    const lines = createLineMetadata(code);
    const extensions = ['test.dspf', 'test.clle', 'test.prtf', 'test.pf', 'test.lf'];
    for (const ext of extensions) {
      const results = lines.flatMap(line => requireFreeRule.checkLine!(line, config, ext));
      assert.strictEqual(results.length, 0, `Should have no errors for ${ext} missing **FREE`);
    }
  }
}



function testNamingConventions() {
  console.log('  Running namingConventions (NOM-001) tests...');
  const config = createMockConfig();

  // Test Case 1: Uppercase constant -> should pass
  {
    const code = `dcl-c MY_CONSTANT 100;`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => namingConventionsRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Uppercase constant should pass');
  }

  // Test Case 2: Mixed case constant -> should fail
  {
    const code = `dcl-c myConstant 100;`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => namingConventionsRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 1, 'Mixed case constant should fail');
    assert.strictEqual(results[0].rule, 'NOM-001');
    assert.strictEqual(results[0].column, 6, 'Should identify exact start column of name');
  }
}

function testIndicatorLiteral() {
  console.log('  Running indicatorLiteral (IND-002) tests...');
  const config = createMockConfig();

  // Test Case 1: Indicator initialized with boolean native values -> should pass
  {
    const code = `
      dcl-s myInd ind inz(*off);
      myInd = *on;
    `;
    const lines = createLineMetadata(code);
    const results = indicatorLiteralRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass with proper boolean native indicators');
  }

  // Test Case 2: Indicator initialized with literal character '0' -> should fail
  {
    const code = `
      dcl-s myInd ind inz('0');
    `;
    const lines = createLineMetadata(code);
    const results = indicatorLiteralRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail when initialized with literal character');
    assert.strictEqual(results[0].rule, 'IND-002');
  }

  // Test Case 3: Indicator assigned with literal character '1' -> should fail
  {
    const code = `
      dcl-s myInd ind;
      myInd = '1';
    `;
    const lines = createLineMetadata(code);
    const results = indicatorLiteralRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail when assigned with literal character');
    assert.strictEqual(results[0].rule, 'IND-002');
  }

  // Test Case 4: Indicator assigned with unquoted number 0 or 1 -> should pass (syntax error in RPG compiler, ignored by IND-002)
  {
    const code = `
      dcl-s myInd ind inz(0);
      myInd = 1;
    `;
    const lines = createLineMetadata(code);
    const results = indicatorLiteralRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Unquoted numbers 0 or 1 should be ignored by IND-002');
  }

  // Test Case 5: System indicator *IN01 or *INLR assigned with string literals '0' or '1' -> should fail
  {
    const code = `
      *IN01 = '0';
      *INLR = '1';
    `;
    const lines = createLineMetadata(code);
    const results = indicatorLiteralRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 2, 'Should fail when system indicators are assigned string literals');
    assert.strictEqual(results[0].rule, 'IND-002');
    assert.strictEqual(results[1].rule, 'IND-002');
  }

  // Test Case 6: Indicator declared with version/change tag like CL04 -> should fail when assigned '1'
  {
    const code = `
CL04   dcl-s indx               IND;
CL04      indx = '1';
    `;
    const lines = createLineMetadata(code);
    const results = indicatorLiteralRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should detect assignment of 1 to indicator declared with change tag');
    assert.strictEqual(results[0].rule, 'IND-002');
  }
}

function testCopyLibrary() {
  console.log('  Running copyLibrary (CPY-001) tests...');
  const config = createMockConfig();

  // Test Case 1: Using *LIBL -> should pass
  {
    const code = `  /copy *libl/qrpglesrc,constantes`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => copyLibraryRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Should pass when using *LIBL library');
  }

  // Test Case 2: Using LIBFTP -> should pass
  {
    const code = `  /include libftp/qrpglesrc,ftp_api`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => copyLibraryRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Should pass when using LIBFTP library');
  }

  // Test Case 3: Hardcoded developer library -> should fail
  {
    const code = `  /copy DESARROLLO/qrpglesrc,constantes`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => copyLibraryRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 1, 'Should fail when using hardcoded library');
    assert.strictEqual(results[0].rule, 'CPY-001');
    assert.strictEqual(results[0].message.includes('DESARROLLO'), true);
  }

  // Test Case 4: Using CGIDEV2 -> should pass
  {
    const code = `  /copy cgidev2/qrpglesrc,prototypeb`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => copyLibraryRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Should pass when using CGIDEV2 library');
  }

  // Test Case 5: Directive /copy preceded by change tag CL01 -> should fail when hardcoded lib used
  {
    const code = `CL01   /copy MYLIB/qrpglesrc,constantes`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => copyLibraryRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 1, 'Should detect hardcoded library even when preceded by change tag CL01');
    assert.strictEqual(results[0].rule, 'CPY-001');
  }
}

function testSqlInjection() {
  console.log('  Running sqlInjection (SQL-001) tests...');
  const config = createMockConfig();

  // Test Case 1: EXECUTE IMMEDIATE -> should fail
  {
    const code = `exec sql execute immediate mySqlString;`;
    const lines = createLineMetadata(code);
    const results = sqlInjectionRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail for execute immediate');
    assert.strictEqual(results[0].rule, 'SQL-001');
  }

  // Test Case 2: SQL string concatenation with variable -> should fail
  {
    const code = `query = 'select * from users where id = ' + userId;`;
    const lines = createLineMetadata(code);
    const results = sqlInjectionRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail for concatenating sql statement strings with variables');
    assert.strictEqual(results[0].rule, 'SQL-001');
  }

  // Test Case 3: Safe SQL -> should pass
  {
    const code = `exec sql select username into :user from users where id = :userId;`;
    const lines = createLineMetadata(code);
    const results = sqlInjectionRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Safe SQL statements should pass');
  }

  // Test Case 4: Multi-line pure constant SQL literal concatenation with CL04 tag and '?' -> should pass
  {
    const code = [
      "CL04            SqlStr = 'DELETE FROM AZWFS WHERE WFHFEG < ? ' +",
      "CL04                     'AND WFHAPL = ? ';"
    ].join('\n');
    const lines = createLineMetadata(code);
    const results = sqlInjectionRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'Concatenating pure constant SQL string literals across lines should pass');
  }

  // Test Case 5: Single-line literal concatenation and += literal append -> should pass
  {
    const code = [
      "SqlStr = 'SELECT A ' + 'FROM T WHERE ID = ?';",
      "SqlStr += ' AND X = ?';"
    ].join('\n');
    const lines = createLineMetadata(code);
    const results = sqlInjectionRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'Single-line literal concatenation and += literal append should pass');
  }

  // Test Case 6: Multi-line concatenation with a variable or BIF -> should fail
  {
    const code = [
      "CL04            SqlStr = 'DELETE FROM AZWFS WHERE WFHFEG < ' +",
      "CL04                     %char(wFecha);"
    ].join('\n');
    const lines = createLineMetadata(code);
    const results = sqlInjectionRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 1, 'Multi-line concatenation with BIF/variable should trigger SQL-001');
    assert.strictEqual(results[0].rule, 'SQL-001');
  }

  // Test Case 7: Multi-line EXECUTE IMMEDIATE -> should fail
  {
    const code = [
      "exec sql",
      "  execute immediate :wSql;"
    ].join('\n');
    const lines = createLineMetadata(code);
    const results = sqlInjectionRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 1, 'Multi-line EXECUTE IMMEDIATE should trigger SQL-001');
    assert.strictEqual(results[0].rule, 'SQL-001');
    assert.strictEqual(results[0].line, 1);
  }

  // Test Case 8: UI/Log messages containing words UPDATE, SELECT, DELETE, INSERT, WHERE must NOT trigger SQL-001
  {
    const code = [
      "msg = 'Error en UPDATE del cliente ' + cliente;",
      "msg = 'Please select option ' + opcion;",
      "msg = 'Delete record ' + id + ' failed';",
      "msg = 'Where status is ' + errCode;"
    ].join('\n');
    const lines = createLineMetadata(code);
    const results = sqlInjectionRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'Log/UI messages with SQL English words must not trigger SQL-001');
  }

  // Test Case 9: EXECUTE IMMEDIATE in SQL comment (--) or string literal must NOT trigger SQL-001
  {
    const code = [
      "exec sql",
      "  -- execute immediate :wSql",
      "  select 1 into :wVar from sysibm.sysdummy1;",
      "msg = 'exec sql execute immediate ' + x;"
    ].join('\n');
    const lines = createLineMetadata(code);
    const results = sqlInjectionRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'Commented or string EXECUTE IMMEDIATE must not trigger SQL-001');
  }

  // Test Case 10: Arithmetic '+' in unrelated call argument alongside static SQL string -> should pass,
  // while dynamic concat on the SQL argument itself -> should fail
  {
    const code = [
      "ejecutar(i + 1 : 'SELECT * FROM USERS WHERE ID = ?');",
      "ejecutar(i + 1 : 'SELECT * FROM USERS WHERE ID = ' + %char(id));"
    ].join('\n');
    const lines = createLineMetadata(code);
    const results = sqlInjectionRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 1, 'Only dynamic concatenation on the SQL argument must trigger SQL-001');
    assert.strictEqual(results[0].line, 1);
  }
}

function testSelectAsterisk() {
  console.log('  Running selectAsterisk (SQL-002) tests...');
  const config = createMockConfig();

  // Test Case 1: SELECT * -> should fail
  {
    const code = `exec sql select * into :ds from myTable;`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => selectAsteriskRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 1, 'Should fail when using SELECT *');
    assert.strictEqual(results[0].rule, 'SQL-002');
  }

  // Test Case 2: Explicit fields select -> should pass
  {
    const code = `exec sql select field1, field2 into :ds from myTable;`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => selectAsteriskRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Should pass when fields are specified');
  }

  // Test Case 3: SELECT * inside string literal -> should pass
  {
    const code = `msg = 'Evite usar SELECT * en SQL';`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => selectAsteriskRule.checkLine!(line, config, 'test.sqlrpgle'));
    assert.strictEqual(results.length, 0, 'SELECT * inside string literal must not trigger SQL-002');
  }

  // Test Case 4: SQL comment (-- select *) and RPG SELECT *IN50 -> should pass
  {
    const code = [
      `  -- select * from myTable`,
      `  select *in50;`,
      `    when *on;`
    ].join('\n');
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => selectAsteriskRule.checkLine!(line, config, 'test.sqlrpgle'));
    assert.strictEqual(results.length, 0, 'SQL -- comments and RPG select *in50 must not trigger SQL-002');
  }

  // Test Case 5: SELECT DISTINCT * and SELECT DISTINCT a.* -> should fail
  {
    const code = [
      `exec sql select distinct * from myTable;`,
      `exec sql select distinct a.* from myTable a;`
    ].join('\n');
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => selectAsteriskRule.checkLine!(line, config, 'test.sqlrpgle'));
    assert.strictEqual(results.length, 2, 'SELECT DISTINCT * and SELECT DISTINCT a.* must trigger SQL-002');
  }
}

function testBifAssignment() {
  console.log('  Running bifAssignment (BIF-001) tests...');
  const config = createMockConfig();

  // Test Case 1: Assign %found -> should fail
  {
    const code = `foundVar = %found(myFile);`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => bifAssignmentRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 1, 'Should fail when assigning %found');
    assert.strictEqual(results[0].rule, 'BIF-001');
  }

  // Test Case 2: Assign %eof -> should fail
  {
    const code = `eofVar = %eof;`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => bifAssignmentRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 1, 'Should fail when assigning %eof');
  }

  // Test Case 3: Assign negated BIFs (not %eof, not %found, not %equal) -> should fail
  {
    const code = `
      notEofVar = not %eof;
      notFoundVar = NOT %found(myFile);
      notEqualVar = Not %Equal;
    `;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => bifAssignmentRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 3, 'Should fail when assigning negated BIFs (not %eof, NOT %found, Not %Equal)');
    assert.ok(results[0].message.includes('not %EOF'), 'Message should reference not %EOF');
    assert.ok(results[1].message.includes('not %FOUND'), 'Message should reference not %FOUND');
    assert.ok(results[2].message.includes('not %EQUAL'), 'Message should reference not %EQUAL');
  }

  // Test Case 4: direct use in logic -> should pass
  {
    const code = `
      if %equal(myFile);
      endif;
      if not %eof(myFile);
      endif;
    `;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => bifAssignmentRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Should pass when %equal or not %eof is used inside control structure directly');
  }

  // Test Case 5: Multiline conditional continuations (AND/OR), RETURN expressions, and call comparisons -> should pass
  {
    const code = `
      if condicionA = *on
        and flag = %found(myFile)
        or ok = not %eof(myFile);
      endif;
      return flag = %eof(myFile);
      assertOk(flag = %found(myFile));
    `;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => bifAssignmentRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'AND/OR continuations, RETURN, and call comparisons must not trigger BIF-001');
  }

  // Test Case 6: String literal containing '= %eof' -> pass, while real CLxx / eval / *in50 assignments -> fail
  {
    const code = `
      msg = 'Error: flag = %eof(myFile)';
      CL01 *in50 = %found(myFile);
      eval eofVar = %eof;
    `;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => bifAssignmentRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 2, 'Literal with = %eof must pass, while real CL01/*in50/eval assignments must trigger BIF-001');
  }
}

function testUnusedDefinitions() {
  console.log('  Running unusedDefinitions (DEF-001) tests...');
  const config = createMockConfig();

  // Test Case 1: Variables declared and used -> should pass
  {
    const code = `
      dcl-s myVar int(10);
      myVar = 5;
    `;
    const lines = createLineMetadata(code);
    const results = unusedDefinitionsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass when variable is used');
  }

  // Test Case 2: Unused variables declared -> should fail
  {
    const code = `
      dcl-s unusedVar int(10);
      dcl-c UNUSED_CONST 10;
    `;
    const lines = createLineMetadata(code);
    const results = unusedDefinitionsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 2, 'Should fail with two unused declarations');
    assert.strictEqual(results[0].rule, 'DEF-001');
    assert.strictEqual(results[1].rule, 'DEF-001');
  }

  // Test Case 3: Variable only used inside inline comment -> should fail
  {
    const code = `
      dcl-s myVar int(10) inz(0);
      // using myVar here
    `;
    const lines = createLineMetadata(code);
    const results = unusedDefinitionsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail when variable is only used inside comments');
    assert.strictEqual(results[0].rule, 'DEF-001');
  }

  // Test Case 4: .TXT files -> should ignore unused definitions
  {
    const code = `
      dcl-s unusedVar int(10);
      dcl-c UNUSED_CONST 10;
    `;
    const lines = createLineMetadata(code);
    const results = unusedDefinitionsRule.checkDocument!(lines, config, 'mySource.TXT');
    assert.strictEqual(results.length, 0, 'Should pass and ignore unused definitions for .TXT files');
  }

  // Test Case 5: Non-qualified DS with used subfield -> should pass (DS counts as used)
  {
    const code = `
      dcl-ds dsCliente;
        idCliente  packed(9:0);
        nomCliente char(50);
      end-ds;
      idCliente = 100;
    `;
    const lines = createLineMetadata(code);
    const results = unusedDefinitionsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Non-qualified DS should pass when a subfield is used');
  }

  // Test Case 6: Non-qualified DS where neither DS nor any subfield is used -> should fail
  {
    const code = `
      dcl-ds dsCliente;
        idCliente  packed(9:0);
        nomCliente char(50);
      end-ds;
      x = 10;
    `;
    const lines = createLineMetadata(code);
    const results = unusedDefinitionsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Non-qualified DS should fail when neither DS nor subfields are used');
    assert.strictEqual(results[0].rule, 'DEF-001');
  }

  // Test Case 7: Qualified DS accessed with ds.subfield -> should pass
  {
    const code = `
      dcl-ds dsCliente qualified;
        idCliente  packed(9:0);
        nomCliente char(50);
      end-ds;
      dsCliente.idCliente = 100;
    `;
    const lines = createLineMetadata(code);
    const results = unusedDefinitionsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Qualified DS should pass when accessed as ds.subfield');
  }

  // Test Case 8: External DS (EXTNAME) -> should pass (always treated as used)
  {
    const code = `
      dcl-ds dsExt extname('CLIENTES') end-ds;
    `;
    const lines = createLineMetadata(code);
    const results = unusedDefinitionsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'External DS (EXTNAME) should pass');
  }

  // Test Case 9: Variable referenced in DS subfield LIKE(...) -> should count as used
  {
    const code = `
      dcl-s refVar char(10);
      dcl-ds myDs;
        campo1 like(refVar);
      end-ds;
      campo1 = 'A';
    `;
    const lines = createLineMetadata(code);
    const results = unusedDefinitionsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Variable referenced in LIKE within DS should count as used');
  }

  // Test Case 10: Declarations inside inline comments or string literals -> should pass
  {
    const code = `
      dcl-s x int(10) inz(0); // dcl-s vieja char(10);
      dcl-s msg char(50) inz('dcl-s fake char(10);');
      x = 1;
      dsply msg;
    `;
    const lines = createLineMetadata(code);
    const results = unusedDefinitionsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Inline-commented or string-literal DCL statements must not trigger DEF-001');
  }

  // Test Case 11: Copybooks, TEMPLATE, PSDS, and EXPORT in AM*/AW* modules pass; unused EXPORT in AZ* fails
  {
    const templatePsdsCode = `
      dcl-ds cliente_t qualified template;
        id packed(9:0);
      end-ds;
      dcl-ds pgmSts psds;
        pgmName char(10) pos(1);
      end-ds;
      dcl-s exportVar char(1) inz(' ') export;
    `;
    assert.strictEqual(
      unusedDefinitionsRule.checkDocument!(createLineMetadata(templatePsdsCode), config, 'qcopysrc/hdr.rpgle').length,
      0,
      'Copybooks must be skipped by DEF-001'
    );
    assert.strictEqual(
      unusedDefinitionsRule.checkDocument!(createLineMetadata(templatePsdsCode), config, 'AM2700.rpgle').length,
      0,
      'TEMPLATE, PSDS, and AM* EXPORT definitions must pass DEF-001'
    );
    assert.strictEqual(
      unusedDefinitionsRule.checkDocument!(createLineMetadata(templatePsdsCode), config, 'AZ0100.rpgle').length,
      1,
      'Unused EXPORT variable in regular AZ* program must still report DEF-001'
    );
  }
}

function testUnusedSubfields() {
  console.log('  Running unusedSubfields (DEF-002) tests...');
  const config = createMockConfig();

  // Test Case 1: Non-qualified DS with an unused subfield -> should report DEF-002 on that subfield
  {
    const code = `
      dcl-ds dsCliente;
        idCliente  packed(9:0);
        nomCliente char(50);
      end-ds;
      idCliente = 10;
    `;
    const lines = createLineMetadata(code);
    const results = unusedSubfieldsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should report 1 unused subfield (nomCliente)');
    assert.strictEqual(results[0].rule, 'DEF-002');
    assert.ok(results[0].message.includes('nomCliente'), 'Message should name nomCliente');
  }

  // Test Case 2: Qualified DS with an unused subfield -> should report DEF-002 on that subfield
  {
    const code = `
      dcl-ds dsCliente qualified;
        idCliente  packed(9:0);
        nomCliente char(50);
      end-ds;
      dsCliente.idCliente = 10;
    `;
    const lines = createLineMetadata(code);
    const results = unusedSubfieldsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should report 1 unused subfield (nomCliente) on qualified DS');
    assert.strictEqual(results[0].rule, 'DEF-002');
  }

  // Test Case 3: DS used as a whole (e.g. CLEAR dsCliente;) -> should not flag any subfield
  {
    const code = `
      dcl-ds dsCliente qualified;
        idCliente  packed(9:0);
        nomCliente char(50);
      end-ds;
      clear dsCliente;
    `;
    const lines = createLineMetadata(code);
    const results = unusedSubfieldsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'DS used as a whole should not report unused subfields');
  }

  // Test Case 4: DS not used at all -> should not report subfields (DEF-001 reports the DS)
  {
    const code = `
      dcl-ds dsCliente qualified;
        idCliente  packed(9:0);
        nomCliente char(50);
      end-ds;
    `;
    const lines = createLineMetadata(code);
    const results = unusedSubfieldsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Unused DS should not duplicate errors on subfields');
  }

  // Test Case 5: External DS (EXTNAME) -> should pass
  {
    const code = `
      dcl-ds dsExt extname('CLIENTES') end-ds;
    `;
    const lines = createLineMetadata(code);
    const results = unusedSubfieldsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'External DS should not report subfields');
  }

  // Test Case 6: Subfield used as target in OVERLAY -> should not be flagged as unused
  {
    const code = `
      dcl-ds dsBuf;
        baseField   char(20);
        subPart1    char(10) overlay(baseField);
        subPart2    char(10) overlay(baseField: 11);
      end-ds;
      subPart1 = 'TEST';
    `;
    const lines = createLineMetadata(code);
    const results = unusedSubfieldsRule.checkDocument!(lines, config, 'test.rpgle');
    // baseField is target of OVERLAY, subPart1 is used, subPart2 is unused
    assert.strictEqual(results.length, 1, 'Should only report subPart2, not baseField');
    assert.ok(results[0].message.includes('subPart2'));
  }

  // Test Case 7: DS array with nested parentheses dsArr(%int(i)).campo1 and string literal ignoring 'campo2'
  {
    const code = `
      dcl-ds dsArr dim(10) qualified;
        campo1 packed(5:0);
        campo2 char(10);
      end-ds;
      dsArr(%int(i)).campo1 = 1;
      msg = 'campo2';
    `;
    const lines = createLineMetadata(code);
    const results = unusedSubfieldsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'dsArr(%int(i)).campo1 should mark campo1 used and report only campo2 (ignoring string literal)');
    assert.ok(results[0].message.includes('campo2'));
  }
}

function testUnusedSubroutines() {
  console.log('  Running unusedSubroutines (SUB-001) tests...');
  const config = createMockConfig();

  // Test Case 1: Subroutine defined and called -> should pass
  {
    const code = `
      exsr processData;
      begsr processData;
        x = 1;
      endsr;
    `;
    const lines = createLineMetadata(code);
    const results = unusedSubroutinesRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass when subroutine is called');
  }

  // Test Case 2: Subroutine defined and not called -> should fail
  {
    const code = `
      begsr unusedSr;
        x = 1;
      endsr;
    `;
    const lines = createLineMetadata(code);
    const results = unusedSubroutinesRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail when subroutine is unused');
    assert.strictEqual(results[0].rule, 'SUB-001');
  }

  // Test Case 3: System subroutines defined -> should pass (ignored)
  {
    const code = `
      begsr *inzsr;
        x = 1;
      endsr;
      begsr *pssr;
        x = 1;
      endsr;
    `;
    const lines = createLineMetadata(code);
    const results = unusedSubroutinesRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should ignore *inzsr and *pssr even if not explicitly called');
  }

  // Test Case 4: Subroutine defined inside inline comment starting with CL01 prefix -> should pass
  {
    const code = `
      CL01   //begsr fnddev;
      //endsr;
    `;
    const lines = createLineMetadata(code);
    const results = unusedSubroutinesRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should ignore commented-out subroutines starting with CL01');
  }
}

function testDeprecatedOpcodes() {
  console.log('  Running deprecatedOpcodes (OPC-001) tests...');
  const config = createMockConfig();

  // Test Case 1: Deprecated opcodes in code -> should fail
  {
    const code = `
      seton *in30;
      goto label;
    `;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => deprecatedOpcodesRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 2, 'Should fail when using seton and goto');
    assert.strictEqual(results[0].rule, 'OPC-001');
    assert.strictEqual(results[1].rule, 'OPC-001');
  }

  // Test Case 2: Forbidden keywords in comments -> should fail
  {
    const code = `// Este programa corre en AS400.`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => deprecatedOpcodesRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 1, 'Should fail when AS400 is in comments');
    assert.strictEqual(results[0].rule, 'OPC-001');
  }

  // Test Case 3: Allowed deprecated opcodes in comments -> should pass
  {
    const code = `// se removió la instrucción goto`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => deprecatedOpcodesRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Should pass when goto is only mentioned in comments');
  }

  // Test Case 4: Deprecated opcode inside inline comment -> should pass
  {
    const code = `CL01   //dcl-pr az0375 extpgm;`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => deprecatedOpcodesRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Should ignore deprecated opcodes inside inline comments');
  }

  // Test Case 5: COMP opcode in .lf -> should fail
  {
    const code = `  COMP value1 value2;`;
    const lines = createLineMetadata(code, 'test.lf');
    const results = lines.flatMap(line => deprecatedOpcodesRule.checkLine!(line, config, 'test.lf'));
    assert.strictEqual(results.length, 1, 'COMP opcode should fail in logical files (LF)');
    assert.strictEqual(results[0].rule, 'OPC-001');
  }

  // Test Case 6: COMP opcode in .pf -> should fail
  {
    const code = `  COMP value1 value2;`;
    const lines = createLineMetadata(code, 'test.pf');
    const results = lines.flatMap(line => deprecatedOpcodesRule.checkLine!(line, config, 'test.pf'));
    assert.strictEqual(results.length, 1, 'COMP opcode should fail in physical files (PF)');
    assert.strictEqual(results[0].rule, 'OPC-001');
  }

  // Test Case 7: COMP opcode in standard RPGLE -> should pass
  {
    const code = `  COMP value1 value2;`;
    const lines = createLineMetadata(code, 'test.rpgle');
    const results = lines.flatMap(line => deprecatedOpcodesRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'COMP opcode should pass in standard RPGLE');
  }

  // Test Case 8: COMP opcode in DSPF -> should pass
  {
    const code = `  COMP value1 value2;`;
    const lines = createLineMetadata(code, 'test.dspf');
    const results = lines.flatMap(line => deprecatedOpcodesRule.checkLine!(line, config, 'test.dspf'));
    assert.strictEqual(results.length, 0, 'COMP opcode should pass in DSPF files');
  }

  // Test Case 9: OVERLAY keyword in DSPF file -> should pass
  {
    const code = `  OVERLAY`;
    const lines = createLineMetadata(code, 'MYSCREEN.DSPF');
    const results = lines.flatMap(line => deprecatedOpcodesRule.checkLine!(line, config, 'MYSCREEN.DSPF'));
    assert.strictEqual(results.length, 0, 'OVERLAY keyword should pass in DSPF files');
  }

  // Test Case 10: OVERLAY keyword in RPGLE file -> should fail
  {
    const code = `  OVERLAY(subfield:1);`;
    const lines = createLineMetadata(code, 'MYPROG.RPGLE');
    const results = lines.flatMap(line => deprecatedOpcodesRule.checkLine!(line, config, 'MYPROG.RPGLE'));
    assert.strictEqual(results.length, 1, 'OVERLAY keyword should fail in RPGLE files');
    assert.strictEqual(results[0].rule, 'OPC-001');
  }

  // Test Case 11: DEBUG(*YES) keyword in RPGLE file -> should fail
  {
    const code = `ctl-opt DEBUG(*YES);`;
    const lines = createLineMetadata(code, 'MYPROG.RPGLE');
    const results = lines.flatMap(line => deprecatedOpcodesRule.checkLine!(line, config, 'MYPROG.RPGLE'));
    assert.strictEqual(results.length, 1, 'DEBUG(*YES) keyword should fail in RPGLE files');
    assert.strictEqual(results[0].rule, 'OPC-001');
  }

  // Test Case 12: DUMP opcode in RPGLE file -> should fail
  {
    const code = `dump;`;
    const lines = createLineMetadata(code, 'MYPROG.RPGLE');
    const results = lines.flatMap(line => deprecatedOpcodesRule.checkLine!(line, config, 'MYPROG.RPGLE'));
    assert.strictEqual(results.length, 1, 'DUMP opcode should fail in RPGLE files');
    assert.strictEqual(results[0].rule, 'OPC-001');
  }

  // Test Case 13: RPG identifiers with $, #, @ (e.g. #dump, $goto, seton$) -> should pass
  {
    const code = [
      `dcl-s #dump char(1) inz('N');`,
      `$goto = 1;`,
      `seton$ = *on;`,
      `@overlay = 'X';`
    ].join('\n');
    const lines = createLineMetadata(code, 'MYPROG.RPGLE');
    const results = lines.flatMap(line => deprecatedOpcodesRule.checkLine!(line, config, 'MYPROG.RPGLE'));
    assert.strictEqual(results.length, 0, 'RPG identifiers containing $, #, @ must not trigger OPC-001');
  }

  // Test Case 14: Literal containing 'https://' before real goto on same line -> should fail; SQL '--' comment -> should pass
  {
    const code = [
      `url = 'https://clai.com'; goto fin;`,
      `  -- goto fin`
    ].join('\n');
    const lines = createLineMetadata(code, 'MYPROG.SQLRPGLE');
    const results = lines.flatMap(line => deprecatedOpcodesRule.checkLine!(line, config, 'MYPROG.SQLRPGLE'));
    assert.strictEqual(results.length, 1, 'Real goto after https:// literal must trigger OPC-001, while -- goto must pass');
    assert.strictEqual(results[0].line, 0);
  }

  // Test Case 15: DB2 SQL OVERLAY(... PLACING ...) scalar function -> should pass
  {
    const code = `exec sql select overlay(col placing 'X' from 1 for 1) into :wRes from tabla;`;
    const lines = createLineMetadata(code, 'MYPROG.SQLRPGLE');
    const results = lines.flatMap(line => deprecatedOpcodesRule.checkLine!(line, config, 'MYPROG.SQLRPGLE'));
    assert.strictEqual(results.length, 0, 'SQL OVERLAY scalar function must not trigger OPC-001');
  }
}

function testNoKds() {
  console.log('  Running noKds (OPC-002) tests...');
  const config = createMockConfig();

  // Test Case 1: Search operation using %KDS -> should fail
  {
    const code = `chain %kds(dsKeys) myFile;`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => noKdsRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 1, 'Should fail when using %KDS in chain');
    assert.strictEqual(results[0].rule, 'OPC-002');
  }

  // Test Case 2: Search operation using explicit keys -> should pass
  {
    const code = `chain (key1: key2) myFile;`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => noKdsRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Should pass when keys are specified directly');
  }
}

function testCopyrightComment() {
  console.log('  Running copyrightComment (CPY-002) tests...');
  const config = createMockConfig();

  // Test Case 1: Valid copyright comment with year 1993 -> should pass (with various comment prefixes)
  {
    // 1a. Double slash prefix
    const codeDoubleSlash = `
      // AZ7 - Copyright CLAI Payments Technologies.(C) since 1993.
    `;
    const results1 = copyrightCommentRule.checkDocument!(createLineMetadata(codeDoubleSlash), config, 'test.clle');
    assert.strictEqual(results1.length, 0, 'Should pass with // prefix');

    // 1b. Asterisk prefix
    const codeAsterisk = `
      * AZ7 - Copyright CLAI Payments Technologies.(C) since 1993.
    `;
    const results2 = copyrightCommentRule.checkDocument!(createLineMetadata(codeAsterisk), config, 'test.clle');
    assert.strictEqual(results2.length, 0, 'Should pass with * prefix');

    // 1c. Block comment prefix
    const codeBlockComment = `
      /* AZ7 - Copyright CLAI Payments Technologies.(C) since 1993.*/
    `;
    const results3 = copyrightCommentRule.checkDocument!(createLineMetadata(codeBlockComment), config, 'test.clle');
    assert.strictEqual(results3.length, 0, 'Should pass with /* prefix');

    // 1d. Line number + Asterisk prefix
    const codeLineNoAsterisk = `
000100* AZ7 - Copyright CLAI Payments Technologies.(C) since 1993.
    `;
    const results4 = copyrightCommentRule.checkDocument!(createLineMetadata(codeLineNoAsterisk), config, 'test.clle');
    assert.strictEqual(results4.length, 0, 'Should pass with line numbers and * prefix');

    // 1e. Arbitrary characters on the left (e.g. **, // **, etc.)
    const codeArbitraryLeft = `
      // ** AZ7 - Copyright CLAI Payments Technologies.(C) since 1993.
    `;
    const results5 = copyrightCommentRule.checkDocument!(createLineMetadata(codeArbitraryLeft), config, 'test.clle');
    assert.strictEqual(results5.length, 0, 'Should pass with arbitrary prefix characters like **');
  }

  // Test Case 2: Missing copyright comment line -> should fail
  {
    const code = `
      // DCL-S myVar CHAR(10);
    `;
    const lines = createLineMetadata(code);
    const results = copyrightCommentRule.checkDocument!(lines, config, 'test.clle');
    assert.strictEqual(results.length, 1, 'Should fail when copyright comment is missing');
    assert.strictEqual(results[0].rule, 'CPY-002');
    assert.ok(results[0].message.includes('El programa debe incluir un bloque de comentarios de copyright'), 'Should explain missing copyright');
  }

  // Test Case 3: Invalid product name -> should fail
  {
    const code = `
      // UNKNOWNPROD - Copyright CLAI Payments Technologies.(C) since 1993.
    `;
    const lines = createLineMetadata(code);
    const results = copyrightCommentRule.checkDocument!(lines, config, 'test.clle');
    assert.strictEqual(results.length, 1, 'Should fail when product name is invalid');
    assert.strictEqual(results[0].rule, 'CPY-002');
    assert.ok(results[0].message.includes('producto válido'), 'Should complain about invalid product name');
  }

  // Test Case 4: Incorrect company name -> should fail
  {
    const code = `
      // AZ7 - Copyright CLAI Payments.(C) since 1993.
    `;
    const lines = createLineMetadata(code);
    const results = copyrightCommentRule.checkDocument!(lines, config, 'test.clle');
    assert.strictEqual(results.length, 1, 'Should fail when company name is CLAI Payments');
    assert.ok(results[0].message.includes('CLAI Payments Technologies'), 'Should request exact company name');
  }

  // Test Case 5: Another incorrect company name -> should fail
  {
    const code = `
      // AZ7 - Copyright CLAI Ltda.(C) since 1993.
    `;
    const lines = createLineMetadata(code);
    const results = copyrightCommentRule.checkDocument!(lines, config, 'test.clle');
    assert.strictEqual(results.length, 1, 'Should fail when company name is CLAI Ltda');
    assert.ok(results[0].message.includes('CLAI Payments Technologies'), 'Should request exact company name');
  }

  // Test Case 6: Verify only .clle, .txt, .prtf, .dspf, .pf, .lf are processed
  {
    const code = `
      // AZ7 - Copyright CLAI Payments Technologies.(C) since 1993.
    `;
    const lines = createLineMetadata(code);

    // .clle should pass if valid
    const resultsClle = copyrightCommentRule.checkDocument!(lines, config, 'test.clle');
    assert.strictEqual(resultsClle.length, 0, 'Should pass for valid .clle files');

    // .txt should pass if valid
    const resultsTxt = copyrightCommentRule.checkDocument!(lines, config, 'test.txt');
    assert.strictEqual(resultsTxt.length, 0, 'Should pass for valid .txt files');

    // .prtf should pass if valid
    const resultsPrtf = copyrightCommentRule.checkDocument!(lines, config, 'test.prtf');
    assert.strictEqual(resultsPrtf.length, 0, 'Should pass for valid .prtf files');

    // .dspf should pass if valid
    const resultsDspf = copyrightCommentRule.checkDocument!(lines, config, 'test.dspf');
    assert.strictEqual(resultsDspf.length, 0, 'Should pass for valid .dspf files');

    // .pf should pass if valid
    const resultsPf = copyrightCommentRule.checkDocument!(lines, config, 'test.pf');
    assert.strictEqual(resultsPf.length, 0, 'Should pass for valid .pf files');

    // .lf should pass if valid
    const resultsLf = copyrightCommentRule.checkDocument!(lines, config, 'test.lf');
    assert.strictEqual(resultsLf.length, 0, 'Should pass for valid .lf files');

    // Invalid .lf should fail
    const invalidCode = `
      // AZ7 - Copyright CLAI incorrect company name.(C) since 1993.
    `;
    const invalidLines = createLineMetadata(invalidCode);
    const resultsLfInvalid = copyrightCommentRule.checkDocument!(invalidLines, config, 'test.lf');
    assert.strictEqual(resultsLfInvalid.length, 1, 'Should fail for invalid .lf files');
  }

  // Test Case 7: Year other than 1993 -> should fail
  {
    const code = `
      // AZ7 - Copyright CLAI Payments Technologies.(C) since 2019.
    `;
    const lines = createLineMetadata(code);
    const results = copyrightCommentRule.checkDocument!(lines, config, 'test.clle');
    assert.strictEqual(results.length, 1, 'Should fail when year is not 1993');
    assert.strictEqual(results[0].rule, 'CPY-002');
    assert.ok(results[0].message.includes('1993'), 'Should mention that the year must be 1993');
  }

  // Test Case 8: Non-target extensions (e.g. .rpgle, .sqlrpgle) -> should be skipped (0 errors)
  {
    const codeWithoutCopyright = `
      ctl-opt dftactgrp(*no);
      dcl-s myVar char(10);
    `;
    const lines = createLineMetadata(codeWithoutCopyright);
    const resultsRpgle = copyrightCommentRule.checkDocument!(lines, config, 'MYPGM.rpgle');
    assert.strictEqual(resultsRpgle.length, 0, 'Should skip .rpgle files');

    const resultsSqlrpgle = copyrightCommentRule.checkDocument!(lines, config, 'MYPGM.sqlrpgle');
    assert.strictEqual(resultsSqlrpgle.length, 0, 'Should skip .sqlrpgle files');
  }
}

function testExporter() {
  console.log('  Running exporter tests...');
  const uri1 = { fsPath: '/path/to/AM2648.RPGLE', path: '/path/to/AM2648.RPGLE' } as any;
  const diag1 = {
    range: { start: { line: 0, character: 0 }, end: { line: 0, character: 10 } },
    message: 'REGLA CTL-001: Al programa le faltan parámetros...',
    severity: 0,
    code: 'CTL-001'
  } as any;

  const mockCollection = {
    forEach: (cb: (uri: vscode.Uri, diags: vscode.Diagnostic[]) => void) => {
      cb(uri1, [diag1]);
    }
  } as any;

  const items = getAllDiagnostics(mockCollection);
  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].fileName, 'AM2648.RPGLE');
  assert.strictEqual(items[0].severityText, 'Error');
  assert.strictEqual(items[0].rule, 'CTL-001');
}

function testIsComment() {
  console.log('  Running isComment helper tests...');
  assert.strictEqual(isComment('// comment'), true);
  assert.strictEqual(isComment('  // comment'), true);
  assert.strictEqual(isComment('* comment'), true);
  assert.strictEqual(isComment('CL01   // comment'), true);
  assert.strictEqual(isComment('CL01* comment'), true);
  assert.strictEqual(isComment('000100* comment'), true);
  assert.strictEqual(isComment('\uFFFD * comment'), true);
  assert.strictEqual(isComment('  dcl-s myVar;'), false);
  assert.strictEqual(isComment('eval x = y * 2;'), false);
  assert.strictEqual(isComment('dcl-s vprm               char(1024);   // For file AUPXM'), false);
  assert.strictEqual(isComment('CL04       *in51 = *on;   //green                          cview = 4'), false);
  assert.strictEqual(isComment('000100*in55 = *on;'), false);
  assert.strictEqual(isComment('       *inLR = *on;'), false);
  assert.strictEqual(isComment('*in01 = *off;'), false);
}

function testUnusedProcedures() {
  console.log('  Running unusedProcedures (PRC-001) tests...');
  const config = createMockConfig();

  // Test Case 1: Procedure defined but never called -> should fail
  {
    const code = `
      dcl-proc getname;
        // procedure logic
      end-dcl;
    `;
    const lines = createLineMetadata(code);
    const results = unusedProceduresRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Unused procedure should fail');
    assert.strictEqual(results[0].rule, 'PRC-001');
    assert.ok(results[0].message.includes('getname'));
  }

  // Test Case 2: Procedure defined and called -> should pass
  {
    const code = `
      dcl-proc getname;
        // procedure logic
      end-dcl;

      getname();
    `;
    const lines = createLineMetadata(code);
    const results = unusedProceduresRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Used procedure should pass');
  }

  // Test Case 3: AM* file with EXPORT procedure -> should pass (not marked as error)
  {
    const code = `
      dcl-proc getname export;
        // procedure logic
      end-proc;
    `;
    const lines = createLineMetadata(code);
    const results = unusedProceduresRule.checkDocument!(lines, config, 'AM2700.rpgle');
    assert.strictEqual(results.length, 0, 'AM* member with EXPORT procedure should pass');
  }

  // Test Case 4: Non-AM file with EXPORT procedure not called -> should fail
  {
    const code = `
      dcl-proc getname export;
        // procedure logic
      end-proc;
    `;
    const lines = createLineMetadata(code);
    const results = unusedProceduresRule.checkDocument!(lines, config, 'AZ0120.rpgle');
    assert.strictEqual(results.length, 1, 'Non-AM member with EXPORT procedure should fail if not called');
    assert.strictEqual(results[0].rule, 'PRC-001');
  }

  // Test Case 5: Procedure declared with CL04 change tag -> should be detected and marked if unused
  {
    const code = `
CL04   dcl-proc getname;
CL04     // procedure logic
CL04   end-dcl;
    `;
    const lines = createLineMetadata(code);
    const results = unusedProceduresRule.checkDocument!(lines, config, 'AZ0120.rpgle');
    assert.strictEqual(results.length, 1, 'Procedure declared with change tag CL04 should be detected if unused');
    assert.strictEqual(results[0].rule, 'PRC-001');
  }

  // Test Case 6: AW* file with EXPORT procedure -> should pass (not marked as error)
  {
    const code = `
      dcl-proc getname export;
        // procedure logic
      end-proc;
    `;
    const lines = createLineMetadata(code);
    const results = unusedProceduresRule.checkDocument!(lines, config, 'AW2677.rpgle');
    assert.strictEqual(results.length, 0, 'AW* member with EXPORT procedure should pass');
  }

  // Test Case 7: String literal containing dcl-proc and copybook files -> should pass
  {
    const code = `
      msg = 'dcl-proc fakeProc';
    `;
    const lines = createLineMetadata(code);
    assert.strictEqual(unusedProceduresRule.checkDocument!(lines, config, 'AZ0120.rpgle').length, 0, 'String literal dcl-proc must not trigger PRC-001');
    const copyProc = `dcl-proc helperProc; end-proc;`;
    assert.strictEqual(unusedProceduresRule.checkDocument!(createLineMetadata(copyProc), config, 'qcopysrc/procs.rpgle').length, 0, 'Copybooks must be skipped by PRC-001');
  }
}

function testBlankLiteral() {
  console.log('  Running blankLiteral (VAR-002) tests...');
  const config = createMockConfig();

  // Test 1: CHAR variable with INZ('') -> SHOULD flag
  const code1 = `dcl-s wNombre char(50) inz('');`;
  const lines1 = createLineMetadata(code1);
  const r1 = blankLiteralRule.checkDocument!(lines1, config);
  assert.strictEqual(r1.length, 1, 'VAR-002 T1: CHAR with INZ(\'\') should flag');

  // Test 2: CHAR variable with INZ(' ') -> SHOULD flag
  const code2 = `dcl-s wNombre char(50) inz(' ');`;
  const lines2 = createLineMetadata(code2);
  const r2 = blankLiteralRule.checkDocument!(lines2, config);
  assert.strictEqual(r2.length, 1, 'VAR-002 T2: CHAR with INZ(\' \') should flag');

  // Test 3: CHAR variable with INZ(*BLANKS) -> SHOULD PASS
  const code3 = `dcl-s wNombre char(50) inz(*blanks);`;
  const lines3 = createLineMetadata(code3);
  const r3 = blankLiteralRule.checkDocument!(lines3, config);
  assert.strictEqual(r3.length, 0, 'VAR-002 T3: CHAR with INZ(*BLANKS) should pass');

  // Test 4: VARCHAR variable with INZ('') -> SHOULD PASS
  const code4 = `dcl-s wNombre varchar(50) inz('');`;
  const lines4 = createLineMetadata(code4);
  const r4 = blankLiteralRule.checkDocument!(lines4, config);
  assert.strictEqual(r4.length, 0, 'VAR-002 T4: VARCHAR with INZ(\'\') should pass');

  // Test 5: VARCHAR variable with INZ(' ') -> SHOULD PASS
  const code5 = `dcl-s wNombre varchar(50) inz(' ');`;
  const lines5 = createLineMetadata(code5);
  const r5 = blankLiteralRule.checkDocument!(lines5, config);
  assert.strictEqual(r5.length, 0, 'VAR-002 T5: VARCHAR with INZ(\' \') should pass');

  // Test 6: CHAR assignment wVar = '' -> SHOULD FLAG
  const code6 = `dcl-s wNom char(10) inz(*blanks);
wNom = '';`;
  const lines6 = createLineMetadata(code6);
  const r6 = blankLiteralRule.checkDocument!(lines6, config);
  assert.strictEqual(r6.length, 1, 'VAR-002 T6: CHAR assignment = \'\' should flag');

  // Test 7: VARCHAR assignment wVar = '' -> SHOULD PASS
  const code7 = `dcl-s wNom varchar(10) inz(*blanks);
wNom = '';`;
  const lines7 = createLineMetadata(code7);
  const r7 = blankLiteralRule.checkDocument!(lines7, config);
  assert.strictEqual(r7.length, 0, 'VAR-002 T7: VARCHAR assignment = \'\' should pass');

  // Test 8: VARCHAR assignment wVar = *blanks -> SHOULD PASS
  const code8 = `dcl-s wNom varchar(10) inz(*blanks);
wNom = *blanks;`;
  const lines8 = createLineMetadata(code8);
  const r8 = blankLiteralRule.checkDocument!(lines8, config);
  assert.strictEqual(r8.length, 0, 'VAR-002 T8: VARCHAR assignment = *blanks should pass');

  // Test 9: VARCHAR with clear wVar; -> SHOULD PASS
  const code9 = `dcl-s wNom varchar(10) inz(*blanks);
clear wNom;`;
  const lines9 = createLineMetadata(code9);
  const r9 = blankLiteralRule.checkDocument!(lines9, config);
  assert.strictEqual(r9.length, 0, 'VAR-002 T9: VARCHAR clear should pass');

  // Test 10: STRING assignment wStr = '' -> SHOULD FLAG
  const code10 = `dcl-s wStr string inz(*blanks);
wStr = '';`;
  const lines10 = createLineMetadata(code10);
  const r10 = blankLiteralRule.checkDocument!(lines10, config);
  assert.strictEqual(r10.length, 1, 'VAR-002 T10: STRING assignment = \'\' should flag');
}

function testRequireSelectOther() {
  console.log('  Running requireSelectOther (SEL-001) tests...');
  const config = createMockConfig();

  // Test 1: SELECT without OTHER -> SHOULD FLAG
  const code1 = `Select;
When cond = 1;
  wVal = 10;
When cond = 2;
  wVal = 20;
Endsl;`;
  const lines1 = createLineMetadata(code1);
  const r1 = requireSelectOtherRule.checkDocument!(lines1, config);
  assert.strictEqual(r1.length, 1, 'SEL-001 T1: SELECT without OTHER should flag');
  assert.ok(r1[0].message.includes('SEL-001'), 'SEL-001 T1: message should include SEL-001');

  // Test 2: SELECT with OTHER but no logic -> SHOULD FLAG
  const code2 = `Select;
When cond = 1;
  wVal = 10;
Other;
  // Solo comentario sin logica
Endsl;`;
  const lines2 = createLineMetadata(code2);
  const r2 = requireSelectOtherRule.checkDocument!(lines2, config);
  assert.strictEqual(r2.length, 1, 'SEL-001 T2: OTHER without logic should flag');
  assert.ok(r2[0].message.includes('instrucciones'), 'SEL-001 T2: message should mention instructions/logic');

  // Test 3: SELECT with OTHER and logic -> SHOULD PASS
  const code3 = `Select;
When cond = 1;
  wVal = 10;
Other;
  snd-msg 'Error';
Endsl;`;
  const lines3 = createLineMetadata(code3);
  const r3 = requireSelectOtherRule.checkDocument!(lines3, config);
  assert.strictEqual(r3.length, 0, 'SEL-001 T3: SELECT with OTHER and logic should pass');

  // Test 4: SQL SELECT query -> SHOULD NOT FLAG (not an RPG SELECT block)
  const code4 = `exec sql select nom_cliente into :wNombre from clientes where id = :wId;`;
  const lines4 = createLineMetadata(code4);
  const r4 = requireSelectOtherRule.checkDocument!(lines4, config);
  assert.strictEqual(r4.length, 0, 'SEL-001 T4: SQL SELECT should be ignored');

  // Test 5: SELECT with prefixed indicator assignment inside OTHER -> SHOULD PASS
  const code5 = `CL04     select;
CL04     when tcpsty = 'C' and %subst(cmndev:1:2) = 'LS';
CL04       *in55 = *on;   //white                          cview = 1
CL04     when tcpsty = 'C' and %subst(cmndev:1:2) = 'RS';
CL04       *in50 = *on;   //blue                           cview = 2
CL04     when tcpsty <> 'C' and tcptyp = 'F';
CL04       *in52 = *on;   //light blue                     cview = 3
CL04     other;
CL04       *in51 = *on;   //green                          cview = 4
CL04     endsl;`;
  const lines5 = createLineMetadata(code5);
  const r5 = requireSelectOtherRule.checkDocument!(lines5, config);
  assert.strictEqual(r5.length, 0, 'SEL-001 T5: SELECT with indicator assignment in OTHER should pass');

  // Test 6: SELECT expr with WHEN-IS / WHEN(cond) and calls named exsr select / clear other -> SHOULD PASS
  const code6 = `
    exsr select;
    clear other;
    select wTipo;
      when-is 'A';
        wVal = 1;
      when(wTipo = 'B');
        wVal = 2;
      other;
        wVal = 0;
    endsl;
  `;
  const lines6 = createLineMetadata(code6);
  const r6 = requireSelectOtherRule.checkDocument!(lines6, config);
  assert.strictEqual(r6.length, 0, 'SEL-001 T6: SELECT expr with WHEN-IS/WHEN(cond) and clear other must pass');
}

function testArithmeticOverflow() {
  console.log('  Running arithmeticOverflow (ARI-001) tests...');
  const config = createMockConfig();

  // Test 1: Addition overflow -> target packed(5:2) receiving packed(5:2) + packed(5:2) -> SHOULD FLAG
  {
    const code = `
      dcl-s val1 packed(5:2);
      dcl-s val2 packed(5:2);
      dcl-s total packed(5:2);
      total = val1 + val2;
    `;
    const lines = createLineMetadata(code);
    const results = arithmeticOverflowRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'ARI-001 T1: Addition overflow should flag');
    assert.strictEqual(results[0].rule, 'ARI-001');
  }

  // Test 2: Multiplication overflow -> target packed(7:2) receiving packed(5:2) * packed(5:2) -> SHOULD FLAG
  {
    const code = `
      dcl-s precio packed(5:2);
      dcl-s cantidad packed(5:2);
      dcl-s total packed(7:2);
      total = precio * cantidad;
    `;
    const lines = createLineMetadata(code);
    const results = arithmeticOverflowRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'ARI-001 T2: Multiplication overflow should flag');
  }

  // Test 3: Sufficient capacity -> target packed(11:4) receiving packed(5:2) * packed(5:2) -> SHOULD PASS
  {
    const code = `
      dcl-s precio packed(5:2);
      dcl-s cantidad packed(5:2);
      dcl-s total packed(11:4);
      total = precio * cantidad;
    `;
    const lines = createLineMetadata(code);
    const results = arithmeticOverflowRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'ARI-001 T3: Sufficient capacity should pass');
  }

  // Test 4: String literals with + or / -> SHOULD BE IGNORED
  {
    const code = `
      dcl-s msg char(50);
      msg = 'Texto con + y / en cadenas';
    `;
    const lines = createLineMetadata(code);
    const results = arithmeticOverflowRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'ARI-001 T4: String literals should be ignored');
  }

  // Test 5: IF comparison with arithmetic -> SHOULD NOT FLAG (not an assignment)
  {
    const code = `
      dcl-s val1 packed(5:2);
      dcl-s val2 packed(5:2);
      dcl-s total packed(5:2);
      if val1 + val2 > total;
      endif;
    `;
    const lines = createLineMetadata(code);
    const results = arithmeticOverflowRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'ARI-001 T5: IF comparisons should not flag');
  }

  // Test 6: SQL statement with arithmetic -> SHOULD NOT FLAG
  {
    const code = `
      dcl-s val1 packed(5:2);
      dcl-s val2 packed(5:2);
      exec sql select val1 + val2 into :total from dual;
    `;
    const lines = createLineMetadata(code);
    const results = arithmeticOverflowRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'ARI-001 T6: SQL statements should not flag');
  }

  // Test 7: Self-referencing assignment (total = total + val1) with sufficient capacity -> SHOULD PASS
  {
    const code = `
      dcl-s val1 packed(3:0);
      dcl-s total packed(9:0);
      total = total + val1;
    `;
    const lines = createLineMetadata(code);
    const results = arithmeticOverflowRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'ARI-001 T7: Self-referencing with sufficient capacity should pass');
  }

  // Test 8: DCL-DS subfield -> SHOULD FLAG overflow on subfield assignment
  {
    const code = `
      dcl-ds myDs;
        campo1 packed(5:2);
        campo2 packed(5:2);
        resultado packed(5:2);
      end-ds;
      resultado = campo1 * campo2;
    `;
    const lines = createLineMetadata(code);
    const results = arithmeticOverflowRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'ARI-001 T8: DCL-DS subfield overflow should flag');
  }

  // Test 9: Literal integer overflow -> target packed(2:0) receiving 1000 -> SHOULD FLAG
  {
    const code = `
      dcl-s miVar packed(2:0);
      miVar = 1000;
    `;
    const lines = createLineMetadata(code);
    const results = arithmeticOverflowRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'ARI-001 T9: Literal integer overflow should flag');
    assert.ok(results[0].message.includes('1000'), 'ARI-001 T9 message should reference literal 1000');
  }

  // Test 10: Literal integer sufficient capacity -> target packed(5:0) receiving 100 -> SHOULD PASS
  {
    const code = `
      dcl-s miVar packed(5:0);
      miVar = 100;
    `;
    const lines = createLineMetadata(code);
    const results = arithmeticOverflowRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'ARI-001 T10: Literal with sufficient capacity should pass');
  }
}

function testSqlMaxJoins() {
  console.log('  Running sqlMaxJoins (SQL-003) tests...');
  const config = createMockConfig({ maxSqlJoins: 3 });

  // Test Case 1: 2 JOINs in .sqlrpgle with max 3 -> passes
  {
    const code = `
      **FREE
      exec sql
        select a.f1, b.f2, c.f3
          into :w1, :w2, :w3
          from tableA a
          join tableB b on b.id = a.id
          left join tableC c on c.id = a.id;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = sqlMaxJoinsRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, '2 JOINs should pass with maxSqlJoins=3');
  }

  // Test Case 2: 4 JOINs in .sqlrpgle with max 3 -> fails
  {
    const code = `
      **FREE
      exec sql
        select a.f1
          into :w1
          from tableA a
          inner join tableB b on b.id = a.id
          left outer join tableC c on c.id = a.id
          right join tableD d on d.id = a.id
          cross join tableE e;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = sqlMaxJoinsRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 1, '4 JOINs should fail with maxSqlJoins=3');
    assert.strictEqual(results[0].rule, 'SQL-003');
  }

  // Test Case 3: 4 JOINs in non-.sqlrpgle file (.rpgle) -> passes (scoped to .sqlrpgle)
  {
    const code = `
      **FREE
      exec sql
        select a.f1 into :w1 from tableA a
        join tableB b on b.id = a.id
        join tableC c on c.id = a.id
        join tableD d on d.id = a.id
        join tableE e on e.id = a.id;
    `;
    const lines = createLineMetadata(code, 'test.rpgle');
    const results = sqlMaxJoinsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should not report SQL-003 in non-sqlrpgle files');
  }

  // Test Case 4: 2 active JOINs + 2 commented JOINs (-- ...) with max 3 -> passes
  {
    const code = `
      **FREE
      exec sql
        select a.f1
          into :w1
          from tableA a
          join tableB b on b.id = a.id
          -- left join tableC c on c.id = a.id
          -- inner join tableD d on d.id = a.id
          left join tableE e on e.id = a.id;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = sqlMaxJoinsRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'Commented SQL JOINs (--) must not count toward maxSqlJoins');
  }

  // Test Case 5: 2 real JOINs + string literals containing 'JOIN' / 'LEFT JOIN' -> passes
  {
    const code = `
      **FREE
      exec sql
        select a.f1
          into :w1
          from tableA a
          join tableB b on b.id = a.id
          join tableC c on c.id = a.id
         where a.tipo = 'LEFT JOIN'
           and b.desc = 'INNER JOIN';
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = sqlMaxJoinsRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'JOIN keywords inside string literals must not count toward maxSqlJoins');
  }
}

function testAvoidDynamicSql() {
  console.log('  Running avoidDynamicSql (SQL-004) tests...');
  const config = createMockConfig();

  // Test Case 1: Simple PREPARE with host variable -> fails
  {
    const code = `
      **FREE
      dcl-s wSql varchar(500);
      exec sql prepare stmt1 from :wSql;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = avoidDynamicSqlRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 1, 'PREPARE with host variable should trigger SQL-004');
    assert.strictEqual(results[0].rule, 'SQL-004');
    assert.ok(results[0].message.includes('PREPARE'));
  }

  // Test Case 2: PREPARE with string literal -> fails
  {
    const code = `
      **FREE
      exec sql prepare stmt2 from 'SELECT * FROM CLIENTES WHERE ACTIVO = ?';
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = avoidDynamicSqlRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 1, 'PREPARE with literal should trigger SQL-004');
    assert.strictEqual(results[0].rule, 'SQL-004');
  }

  // Test Case 3: Multiline PREPARE -> fails
  {
    const code = `
      **FREE
      exec sql
        prepare dynStmt
        from :wQuerySql;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = avoidDynamicSqlRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 1, 'Multiline PREPARE should trigger SQL-004');
    assert.strictEqual(results[0].rule, 'SQL-004');
  }

  // Test Case 4: EXECUTE IMMEDIATE with variable -> fails
  {
    const code = `
      **FREE
      dcl-s wSql char(200);
      exec sql execute immediate :wSql;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = avoidDynamicSqlRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 1, 'EXECUTE IMMEDIATE with variable should trigger SQL-004');
    assert.strictEqual(results[0].rule, 'SQL-004');
    assert.ok(results[0].message.includes('EXECUTE IMMEDIATE'));
  }

  // Test Case 5: EXECUTE IMMEDIATE with literal -> fails
  {
    const code = `
      **FREE
      exec sql execute immediate 'DELETE FROM TEMP_TABLE';
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = avoidDynamicSqlRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 1, 'EXECUTE IMMEDIATE with literal should trigger SQL-004');
    assert.strictEqual(results[0].rule, 'SQL-004');
  }

  // Test Case 6: Static SQL (SELECT ... INTO ...) -> passes
  {
    const code = `
      **FREE
      dcl-s wNombre char(50);
      exec sql
        select nombre into :wNombre
          from clientes
         where id = :wId;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = avoidDynamicSqlRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'Static SQL SELECT INTO should pass');
  }

  // Test Case 7: Static SQL cursor (DECLARE cur CURSOR FOR SELECT ...) -> passes
  {
    const code = `
      **FREE
      exec sql
        declare c1 cursor for
          select id, nombre from clientes where activo = '1';
      exec sql open c1;
      exec sql fetch c1 into :wId, :wNombre;
      exec sql close c1;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = avoidDynamicSqlRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'Static SQL Cursor should pass');
  }

  // Test Case 8: Non-.sqlrpgle file (.rpgle) -> passes (scoped to .sqlrpgle)
  {
    const code = `
      **FREE
      exec sql prepare stmt from :wSql;
    `;
    const lines = createLineMetadata(code, 'test.rpgle');
    const results = avoidDynamicSqlRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Non-sqlrpgle files should be ignored by SQL-004');
  }

  // Test Case 9: Copybook file in qcopysrc -> passes
  {
    const code = `
      **FREE
      exec sql prepare stmt from :wSql;
    `;
    const lines = createLineMetadata(code, 'qcopysrc/headers.sqlrpgle');
    const results = avoidDynamicSqlRule.checkDocument!(lines, config, 'qcopysrc/headers.sqlrpgle');
    assert.strictEqual(results.length, 0, 'Copybook files should be ignored by SQL-004');
  }

  // Test Case 10: Commented dynamic SQL -> passes
  {
    const code = `
      **FREE
      // exec sql prepare stmt from :wSql;
      // exec sql execute immediate :wSql;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = avoidDynamicSqlRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'Commented dynamic SQL should pass');
  }

  // Test Case 11: SQL '--' comments containing PREPARE ... FROM / EXECUTE IMMEDIATE -> passes
  {
    const code = `
      **FREE
      exec sql
        -- prepare dynStmt from :wSql
        -- execute immediate :wSql
        select 1 into :wVal from sysibm.sysdummy1;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = avoidDynamicSqlRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'SQL -- comments with PREPARE/EXECUTE IMMEDIATE must not trigger SQL-004');
  }

  // Test Case 12: String literals mentioning PREPARE FROM or EXECUTE IMMEDIATE -> passes
  {
    const code = `
      **FREE
      exec sql
        insert into audit_log (msg)
        values ('Avoid PREPARE stmt FROM or EXECUTE IMMEDIATE in logs');
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = avoidDynamicSqlRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'String literals containing PREPARE FROM or EXECUTE IMMEDIATE must not trigger SQL-004');
  }
}

function testSqlSetOptionDatfmt() {
  console.log('  Running sqlSetOptionDatfmt (SQL-005) tests...');
  const config = createMockConfig();

  // Test Case 1: Program with CURRENT_DATE and SET OPTION DATFMT=*ISO -> passes
  {
    const code = `
      **FREE
      ctl-opt dftactgrp(*no) datfmt(*iso);
      exec sql set option datfmt = *iso;
      dcl-s wFecha date inz;
      exec sql select current_date into :wFecha from sysibm.sysdummy1;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = sqlSetOptionDatfmtRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'Should pass when SET OPTION DATFMT=*ISO is defined');
  }

  // Test Case 2: Program with CURRENT DATE without SET OPTION -> fails
  {
    const code = `
      **FREE
      ctl-opt dftactgrp(*no) datfmt(*iso);
      dcl-s wFecha date inz;
      exec sql select current date into :wFecha from sysibm.sysdummy1;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = sqlSetOptionDatfmtRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 1, 'Should fail when CURRENT DATE is used without SET OPTION');
    assert.strictEqual(results[0].rule, 'SQL-005');
  }

  // Test Case 3: Program with DATE() scalar function without SET OPTION -> fails
  {
    const code = `
      **FREE
      ctl-opt dftactgrp(*no);
      exec sql select date(campo_char) into :wFecha from tabla;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = sqlSetOptionDatfmtRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 1, 'Should fail when DATE() function is used without SET OPTION');
    assert.strictEqual(results[0].rule, 'SQL-005');
  }

  // Test Case 4: Host variable of type date used in SQL without SET OPTION -> fails
  {
    const code = `
      **FREE
      dcl-s wFechaInicio date;
      exec sql select saldo into :wSaldo from clientes where fecha_creacion = :wFechaInicio;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = sqlSetOptionDatfmtRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 1, 'Should fail when date host variable is used without SET OPTION');
    assert.strictEqual(results[0].rule, 'SQL-005');
  }

  // Test Case 5: Literal date 'YYYY-MM-DD' in SQL without SET OPTION -> fails
  {
    const code = `
      **FREE
      exec sql select count(*) into :wCount from transacciones where fecha >= '2026-01-01';
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = sqlSetOptionDatfmtRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 1, 'Should fail when date literal is used without SET OPTION');
    assert.strictEqual(results[0].rule, 'SQL-005');
  }

  // Test Case 6: Combined SET OPTION (commit=*none, datfmt=*iso) -> passes
  {
    const code = `
      **FREE
      exec sql set option commit = *none, datfmt = *iso, closqlcsr = *endmod;
      exec sql select current_timestamp into :wTs from sysibm.sysdummy1;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = sqlSetOptionDatfmtRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'Combined SET OPTION with DATFMT=*ISO should pass');
  }

  // Test Case 7: Normal SQL without dates or timestamps -> passes
  {
    const code = `
      **FREE
      dcl-s wNombre char(50);
      dcl-s wId int(10);
      exec sql select nombre into :wNombre from clientes where id = :wId;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = sqlSetOptionDatfmtRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'SQL without dates should pass without requiring SET OPTION');
  }

  // Test Case 8: Non-.sqlrpgle file (.rpgle) -> passes
  {
    const code = `
      **FREE
      exec sql select current_date into :wFecha from sysibm.sysdummy1;
    `;
    const lines = createLineMetadata(code, 'test.rpgle');
    const results = sqlSetOptionDatfmtRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Non-sqlrpgle files should be ignored');
  }

  // Test Case 9: Copybook file in qcopysrc -> passes
  {
    const code = `
      **FREE
      exec sql select current_date into :wFecha from sysibm.sysdummy1;
    `;
    const lines = createLineMetadata(code, 'qcopysrc/headers.sqlrpgle');
    const results = sqlSetOptionDatfmtRule.checkDocument!(lines, config, 'qcopysrc/headers.sqlrpgle');
    assert.strictEqual(results.length, 0, 'Copybook files should be ignored');
  }

  // Test Case 10: SET OPTION DATFMT = '*ISO' (with single quotes) -> passes
  {
    const code = `
      **FREE
      exec sql set option datfmt = '*ISO';
      exec sql select current_date into :wFecha from sysibm.sysdummy1;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = sqlSetOptionDatfmtRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, "SET OPTION DATFMT = '*ISO' with quotes must be accepted");
  }

  // Test Case 11: SQL '--' comments and string literals with date keywords -> passes
  {
    const code = `
      **FREE
      exec sql
        -- select current_date, date(x), '2026-01-01'
        insert into audit_log (msg)
        values ('CURRENT DATE YEAR(2026)');
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = sqlSetOptionDatfmtRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'SQL -- comments and text literals must not trigger SQL-005');
  }

  // Test Case 12: Inline-commented date var and host var with $/suffix (:wFecha$1) -> passes
  {
    const code = `
      **FREE
      x = 1; // dcl-s wFec date;
      dcl-s wFecha date inz;
      dcl-s wFecha$1 char(10) inz;
      exec sql select :wFec into :wOut from sysibm.sysdummy1;
      exec sql select :wFecha$1 into :wOut from sysibm.sysdummy1;
    `;
    const lines = createLineMetadata(code, 'test.sqlrpgle');
    const results = sqlSetOptionDatfmtRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'Inline-commented date var and :wFecha$1 must not falsely match wFecha');
  }
}

function testFileOpenClose() {
  console.log('  Running fileOpenClose (FIL-002) tests...');
  const config = createMockConfig();

  // Test 1: USROPN with OPEN and CLOSE -> should pass
  {
    const code = `dcl-f CLIENTES usage(*input) usropn;
open CLIENTES;
chain idCliente CLIENTES;
close CLIENTES;`;
    const lines = createLineMetadata(code);
    const results = fileOpenCloseRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should have no errors when USROPN file has OPEN and CLOSE');
  }

  // Test 2: USROPN without OPEN -> should fail with 1 error
  {
    const code = `dcl-f CLIENTES usage(*input) usropn;
chain idCliente CLIENTES;
close CLIENTES;`;
    const lines = createLineMetadata(code);
    const results = fileOpenCloseRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should find 1 error for missing OPEN');
    assert.ok(results[0].message.includes('OPEN'), 'Error should mention OPEN');
  }

  // Test 3: USROPN without CLOSE -> should fail with 1 error
  {
    const code = `dcl-f CLIENTES usage(*input) usropn;
open CLIENTES;
chain idCliente CLIENTES;`;
    const lines = createLineMetadata(code);
    const results = fileOpenCloseRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should find 1 error for missing CLOSE');
    assert.ok(results[0].message.includes('CLOSE'), 'Error should mention CLOSE');
  }

  // Test 4: USROPN without OPEN and CLOSE -> should fail with 2 errors
  {
    const code = `dcl-f CLIENTES usage(*input) usropn;
chain idCliente CLIENTES;`;
    const lines = createLineMetadata(code);
    const results = fileOpenCloseRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 2, 'Should find 2 errors for missing OPEN and CLOSE');
  }

  // Test 5: File without USROPN -> should pass (RPG auto-opens)
  {
    const code = `dcl-f CLIENTES usage(*input);
chain idCliente CLIENTES;`;
    const lines = createLineMetadata(code);
    const results = fileOpenCloseRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should have no errors when file has no USROPN');
  }

  // Test 6: WORKSTN with USROPN -> should be excluded
  {
    const code = `dcl-f PANTALLA workstn usropn;
open PANTALLA;
close PANTALLA;`;
    const lines = createLineMetadata(code);
    const results = fileOpenCloseRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should skip WORKSTN files');
  }

  // Test 7: PRINTER with USROPN -> should be excluded
  {
    const code = `dcl-f REPORTE printer usropn;
open REPORTE;`;
    const lines = createLineMetadata(code);
    const results = fileOpenCloseRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should skip PRINTER files');
  }

  // Test 8: Conditional OPEN/CLOSE (inside IF) -> should pass
  {
    const code = `dcl-f CLIENTES usage(*input) usropn;
if not %open(CLIENTES);
  open CLIENTES;
endif;
chain idCliente CLIENTES;
close CLIENTES;`;
    const lines = createLineMetadata(code);
    const results = fileOpenCloseRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should accept conditional OPEN/CLOSE');
  }

  // Test 9: Multiple files, one with USROPN missing CLOSE -> 1 error
  {
    const code = `dcl-f CLIENTES usage(*input) usropn;
dcl-f PRODUCTOS usage(*input);
open CLIENTES;
chain idCliente CLIENTES;`;
    const lines = createLineMetadata(code);
    const results = fileOpenCloseRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should find 1 error only for USROPN file missing CLOSE');
    assert.ok(results[0].message.includes('CLOSE'), 'Error should mention CLOSE');
    assert.ok(results[0].message.includes('CLIENTES'), 'Error should mention the file name');
  }

  // Test 10: CLOSE(E) *ALL with opcode extender should satisfy CLOSE for USROPN files
  {
    const code = `dcl-f CLIENTES usage(*input) usropn;
open(e) CLIENTES;
chain idCliente CLIENTES;
close(e) *all;`;
    const lines = createLineMetadata(code);
    const results = fileOpenCloseRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'OPEN(E) and CLOSE(E) *ALL must satisfy USROPN requirement');
  }

  // Test 11: TEMPLATE file with USROPN must be ignored
  {
    const code = `dcl-f CLIENTES_T usage(*input) usropn template;`;
    const lines = createLineMetadata(code);
    const results = fileOpenCloseRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'TEMPLATE file with USROPN must be ignored');
  }

  // Test 12: String literals containing DCL-F/USROPN or OPEN/CLOSE must not trigger false positives or false satisfactions
  {
    const code = `dcl-f CLIENTES usage(*input) usropn;
msg = 'dcl-f FAKE usage(*input) usropn';
msg = 'open CLIENTES; close CLIENTES;';`;
    const lines = createLineMetadata(code);
    const results = fileOpenCloseRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 2, 'Strings must not declare fake USROPN files nor satisfy real OPEN/CLOSE');
  }

  console.log('    \x1b[32m✔ All fileOpenClose tests passed\x1b[0m');
}

function testBlockLength() {
  console.log('  Running blockLength (BLK-001) tests...');
  const config = createMockConfig({ maxBlockLines: 15 });

  // Test 1: User's SELECT with multiple WHEN clauses inside IF -> should pass (each WHEN has <= 15 lines)
  {
    const code = `
      Clear TRACE;
      CHAIN (PRMSID:CMNAPL:CMNDEV) AZTCP;
      IF %FOUND(AZTCP);
        SELECT;
          WHEN TCPDIR = 'C';
            TRACE = TCPDIP;
          WHEN TCPDIR = 'S';
            TRACE = TCPDRC;
            IF TRACE = *BLANKS;
              EXSR ListTCP;
              TRACE2 = CMNFIL;
              TRACE = TRACE2;
            ENDIF;
        ENDSL;
        IF TRACE = *BLANKS;
          CRTMSG = %TRIM(UMSG(2));
          Err ='AWL0281';
        ENDIF;
      ENDIF;
    `;
    const lines = createLineMetadata(code);
    const results = blockLengthRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'BLK-001 T1: User snippet with multiple WHENs in IF should have no errors');
  }

  // Test 2: WHEN block with > 15 lines of code -> should flag BLK-001 on WHEN line
  {
    const code = `
      SELECT;
        WHEN cond = 'A';
          x1 = 1;
          x2 = 2;
          x3 = 3;
          x4 = 4;
          x5 = 5;
          x6 = 6;
          x7 = 7;
          x8 = 8;
          x9 = 9;
          x10 = 10;
          x11 = 11;
          x12 = 12;
          x13 = 13;
          x14 = 14;
          x15 = 15;
          x16 = 16;
        OTHER;
          x = 0;
      ENDSL;
    `;
    const lines = createLineMetadata(code);
    const results = blockLengthRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'BLK-001 T2: WHEN with 16 lines should flag');
    assert.strictEqual(results[0].rule, 'BLK-001');
    assert.ok(results[0].message.includes('WHEN'), 'Error message should mention WHEN block');
    assert.ok(results[0].message.includes('16 líneas'), 'Error message should mention 16 lines');
  }

  // Test 3: OTHER block with > 15 lines of code -> should flag BLK-001 on OTHER line
  {
    const code = `
      SELECT;
        WHEN cond = 'A';
          x1 = 1;
        OTHER;
          x1 = 1;
          x2 = 2;
          x3 = 3;
          x4 = 4;
          x5 = 5;
          x6 = 6;
          x7 = 7;
          x8 = 8;
          x9 = 9;
          x10 = 10;
          x11 = 11;
          x12 = 12;
          x13 = 13;
          x14 = 14;
          x15 = 15;
          x16 = 16;
      ENDSL;
    `;
    const lines = createLineMetadata(code);
    const results = blockLengthRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'BLK-001 T3: OTHER with 16 lines should flag');
    assert.strictEqual(results[0].rule, 'BLK-001');
    assert.ok(results[0].message.includes('OTHER'), 'Error message should mention OTHER block');
  }

  // Test 4: Nested SELECT inside WHEN -> proper scope isolation
  {
    const code = `
      SELECT;
        WHEN cond1 = 1;
          a = 1;
          SELECT;
            WHEN subcond = 2;
              b = 2;
            OTHER;
              b = 3;
          ENDSL;
          c = 4;
        WHEN cond1 = 2;
          d = 5;
      ENDSL;
    `;
    const lines = createLineMetadata(code);
    const results = blockLengthRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'BLK-001 T4: Nested SELECT should isolate scopes properly');
  }

  // Test 5: Multiline condition header (3 lines) + 14-line body and when(cond) without space -> should pass
  {
    const code = `
      if(cond1 = 1
        and cond2 = 2
        and cond3 = 3);
        x1 = 1;
        x2 = 2;
        x3 = 3;
        x4 = 4;
        x5 = 5;
        x6 = 6;
        x7 = 7;
        x8 = 8;
        x9 = 9;
        x10 = 10;
        x11 = 11;
        x12 = 12;
        x13 = 13;
        x14 = 14;
      endif;
      select;
        when(cond = 'A');
          x1 = 1;
        when(cond = 'B');
          x2 = 2;
        other;
          x3 = 3;
      endsl;
    `;
    const lines = createLineMetadata(code);
    const results = blockLengthRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'BLK-001 T5: Multiline IF header + 14 body lines and when(cond) must pass');
  }

  console.log('    \x1b[32m✔ All blockLength tests passed\x1b[0m');
}

function testNestingDepth() {
  console.log('  Running nestingDepth (NES-001) tests...');
  const config = createMockConfig({ maxNestingDepth: 4, maxLoopNesting: 3 });

  // Test 1: Combined depth <= 4 levels (FOR -> DOW -> IF -> IF) -> should pass
  {
    const code = `
      for i = 1 to 10;
        dow not %eof(FILE);
          if condA;
            if condB;
              x = 1;
            endif;
          endif;
        enddo;
      endfor;
    `;
    const lines = createLineMetadata(code);
    const results = nestingDepthRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'NES-001 T1: Depth of 4 should pass');
  }

  // Test 2: Combined depth 5 levels (FOR -> DOW -> IF -> IF -> IF) -> should flag NES-001
  {
    const code = `
      for i = 1 to 10;               // Nivel 1
        dow not %eof(FILE);          // Nivel 2
          if condA;                  // Nivel 3
            if condB;                // Nivel 4
              if condC;              // Nivel 5 -> Excede 4
                x = 1;
              endif;
            endif;
          endif;
        enddo;
      endfor;
    `;
    const lines = createLineMetadata(code);
    const results = nestingDepthRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'NES-001 T2: Depth of 5 should flag NES-001');
    assert.strictEqual(results[0].rule, 'NES-001');
    assert.ok(results[0].message.includes('Nivel actual: 5'), 'Message should indicate level 5');
    assert.ok(results[0].message.includes('Subrutinas'), 'Message should suggest subrutinas');
  }

  // Test 3: SELECT/WHEN and MONITOR inside IF -> should NOT be counted towards nesting depth
  {
    const code = `
      if cond1;                      // Nivel 1
        select;                      // Ignorado
          when tipo = 'A';           // Ignorado
            monitor;                 // Ignorado
              if cond2;              // Nivel 2
                x = 1;
              endif;
            on-error;                // Ignorado
              y = 2;
            endmon;                  // Ignorado
        endsl;                       // Ignorado
      endif;
    `;
    const lines = createLineMetadata(code);
    const results = nestingDepthRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'NES-001 T3: SELECT and MONITOR should not increment nesting depth');
  }

  // Test 4: Loop nesting > 3 loops (FOR -> DOW -> DOU -> FOR) -> should flag loop-specific NES-001
  {
    const code = `
      for i = 1 to 10;               // Bucle 1
        dow cond1;                   // Bucle 2
          dou cond2;                 // Bucle 3
            for j = 1 to 5;          // Bucle 4 -> Excede maxLoopNesting (3)
              x = i + j;
            endfor;
          enddo;
        enddo;
      endfor;
    `;
    const lines = createLineMetadata(code);
    const results = nestingDepthRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'NES-001 T4: 4 nested loops should flag loop nesting error');
    assert.strictEqual(results[0].rule, 'NES-001');
    assert.ok(results[0].message.includes('4 bucles'), 'Message should mention 4 loops');
    assert.ok(results[0].message.includes('rendimiento'), 'Message should mention performance/rendimiento');
  }

  // Test 5: Scope boundary isolation with BEGSR and DCL-PROC -> resets stack between routines
  {
    const code = `
      begsr RoutineA;
        if cond1;
          if cond2;
            if cond3;
              x = 1;
            endif;
          endif;
        endif;
      endsr;

      begsr RoutineB;
        if cond4;
          if cond5;
            y = 2;
          endif;
        endif;
      endsr;
    `;
    const lines = createLineMetadata(code);
    const results = nestingDepthRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'NES-001 T5: Subroutines should isolate nesting scopes cleanly');
  }

  // Test 6: Conditions without space if(cond); / dow(cond); and variables named like keywords -> should pass cleanly
  {
    const code = `
      if(cond1);
        dow(cond2);
          x = 1;
        enddo;
      endif;
      x = for + if;
      for-each item in lista;
        y = item;
      endfor;
    `;
    const lines = createLineMetadata(code);
    const results = nestingDepthRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'NES-001 T6: if(cond), dow(cond), for-each, and keyword-named variables must not false-positive');
  }

  console.log('    \x1b[32m✔ All nestingDepth tests passed\x1b[0m');
}

function testProjectFilter() {
  console.log('  Running projectFilter (Qxxxx / CLxx change filter) tests...');

  // Test Case 1: Parse change log from header comments
  {
    const headerCode = `
      //======================================================================
      // MODIFICACIONES REALIZADAS:
      // CL00  AZ7 2.0 - Creacion inicial    20-ENE-2020    Q000         //
      // CL01  Juan Perez                    15-MAR-2021    Q350         //
      // CL02  Maria Lopez                   10-NOV-2022    Q600         //
      // CL03  Adrian Morales Guadamúz       27-FEB-2023    Q868         //
      //======================================================================
      **FREE
      ctl-opt dftactgrp(*no) actgrp(*caller);
    `;
    const lines = headerCode.split('\n');
    const changeLog = parseProjectChangeLog(lines);

    assert.strictEqual(changeLog.length, 4, 'Should extract 4 change log entries from header');
    assert.strictEqual(changeLog[0].clTag, 'CL00');
    assert.strictEqual(changeLog[0].projectId, 'Q000');
    assert.strictEqual(changeLog[3].clTag, 'CL03');
    assert.strictEqual(changeLog[3].projectId, 'Q868');
    assert.ok(changeLog[3].description.includes('Adrian Morales Guadamúz'), 'Description should contain author info');
  }

  // Test Case 2: Resolve user filter input (Q868 -> CL03, CL03 -> CL03, ALL -> ALL)
  {
    const changeLog = [
      { clTag: 'CL01', clNumber: 1, description: 'Juan Perez', projectId: 'Q350', rawLine: '' },
      { clTag: 'CL02', clNumber: 2, description: 'Maria Lopez', projectId: 'Q600', rawLine: '' },
      { clTag: 'CL03', clNumber: 3, description: 'Adrian Morales', projectId: 'Q868', rawLine: '' }
    ];

    const scopeQ = resolveUserFilterInput('Q868', changeLog);
    assert.strictEqual(scopeQ.type, 'SINGLE_PROJECT');
    assert.ok(scopeQ.tags.has('CL03'), 'Q868 should resolve to CL03');

    const scopeCl = resolveUserFilterInput('CL03', changeLog);
    assert.strictEqual(scopeCl.type, 'SINGLE_PROJECT');
    assert.ok(scopeCl.tags.has('CL03'), 'CL03 should resolve to CL03');

    const scopeNum = resolveUserFilterInput('3', changeLog);
    assert.strictEqual(scopeNum.type, 'SINGLE_PROJECT');
    assert.ok(scopeNum.tags.has('CL03'), '3 should resolve to CL03');

    const scopeAll = resolveUserFilterInput('ALL', changeLog);
    assert.strictEqual(scopeAll.type, 'ALL');
  }

  // Test Case 3: Create forward-range filter (Desde CL02 en adelante)
  {
    const changeLog = [
      { clTag: 'CL01', clNumber: 1, description: 'Juan', projectId: 'Q350', rawLine: '' },
      { clTag: 'CL02', clNumber: 2, description: 'Maria', projectId: 'Q600', rawLine: '' },
      { clTag: 'CL03', clNumber: 3, description: 'Adrian', projectId: 'Q868', rawLine: '' }
    ];

    const forwardScope = createForwardRangeFilter(changeLog[1], changeLog);
    assert.strictEqual(forwardScope.type, 'FROM_TAG_FORWARD');
    assert.ok(forwardScope.tags.has('CL02'), 'Should include CL02');
    assert.ok(forwardScope.tags.has('CL03'), 'Should include CL03');
    assert.ok(!forwardScope.tags.has('CL01'), 'Should NOT include CL01');
  }

  // Test Case 4: Line matching filter
  {
    const filterCL03 = {
      type: 'SINGLE_PROJECT' as const,
      label: 'Q868',
      tags: new Set(['CL03']),
      projectId: 'Q868'
    };

    assert.ok(isLineMatchingFilter('CL03           clear hlpdsc;', filterCL03), 'Should match CL03 at start');
    assert.ok(isLineMatchingFilter('  CL03       *in51 = *on;', filterCL03), 'Should match CL03 with leading spaces');
    assert.ok(!isLineMatchingFilter('CL02           trace = *blanks;', filterCL03), 'Should NOT match CL02 for CL03 filter');
    assert.ok(!isLineMatchingFilter('       myVar = \'\';', filterCL03), 'Should NOT match untagged line');
  }

  // Test Case 5: End-to-End Linter Integration with Project Filtering
  {
    const mockCollection = {
      set: () => { },
      delete: () => { },
      get: () => []
    } as any;

    const linter = new IntelliQA(mockCollection);
    const mockUri = { toString: () => 'test_project.rpgle', scheme: 'file', fsPath: 'test_project.rpgle' } as any;

    const sourceCode = `
      // CL01  Juan Perez    15-MAR-2021    Q350   //
      // CL02  Adrian M.     27-FEB-2023    Q868   //
      **FREE
      ctl-opt dftactgrp(*no) alwnull(*usrctl) option(*srcstmt) datfmt(*iso) actgrp(*caller) copyright('AZ7 - Copyright CLAI Payments Technologies.(C) Since 1993.');
      
      // Untagged old error (VAR-002 blank literal)
      oldVar = '';
      
      // CL01 error (OPC-002 noKds)
      CL01       chain %kds(myKds) myFile;
      
      // CL02 error (IND-002 indicatorLiteral)
      CL02       *in50 = '0';
    `;

    // 1. Analyze with NO filter (ALL) -> Should detect all errors
    const allResults = linter.analyzeTextContent(mockUri, sourceCode, {
      type: 'ALL',
      label: 'Todo el archivo',
      tags: new Set()
    });
    assert.ok(allResults.length >= 3, `Expected at least 3 total errors without filter, got ${allResults.length}`);

    // 2. Analyze with filter Q868 (CL02) -> Should report the CL02 error (IND-002)
    //    PLUS file-scope rules (CTL-001, FMT-001, CPY-002, SQL-005) that always pass through
    const cl02Filter = resolveUserFilterInput('Q868', [
      { clTag: 'CL01', clNumber: 1, description: 'Juan', projectId: 'Q350', rawLine: '' },
      { clTag: 'CL02', clNumber: 2, description: 'Adrian', projectId: 'Q868', rawLine: '' }
    ]);
    const cl02Results = linter.analyzeTextContent(mockUri, sourceCode, cl02Filter);
    const cl02RuleNames = cl02Results.map(r => r.rule);
    assert.ok(cl02RuleNames.includes('IND-002'), 'CL02 filter should include IND-002');
    assert.ok(!cl02RuleNames.includes('OPC-002'), 'CL02 filter should NOT include CL01 errors (OPC-002)');
    // Untagged errors (like VAR-002 on line without CLxx) should be excluded
    const nonFileScopeNonCL02 = cl02Results.filter(r => {
      const FILE_SCOPE = new Set(['CTL-001', 'FMT-001', 'CPY-002', 'SQL-005']);
      return !FILE_SCOPE.has(r.rule) && r.rule !== 'IND-002';
    });
    assert.strictEqual(nonFileScopeNonCL02.length, 0, `Only IND-002 and file-scope rules should appear for CL02, but got extra: ${nonFileScopeNonCL02.map(r => r.rule).join(', ')}`);

    // 3. Analyze with filter Q350 (CL01) -> Should report the CL01 error (OPC-002)
    const cl01Filter = resolveUserFilterInput('Q350', [
      { clTag: 'CL01', clNumber: 1, description: 'Juan', projectId: 'Q350', rawLine: '' },
      { clTag: 'CL02', clNumber: 2, description: 'Adrian', projectId: 'Q868', rawLine: '' }
    ]);
    const cl01Results = linter.analyzeTextContent(mockUri, sourceCode, cl01Filter);
    const cl01RuleNames = cl01Results.map(r => r.rule);
    assert.ok(cl01RuleNames.includes('OPC-002'), 'CL01 filter should include OPC-002');
    assert.ok(!cl01RuleNames.includes('IND-002'), 'CL01 filter should NOT include CL02 errors (IND-002)');
  }

  // Test Case 6: parseProjectChangeLog edge cases
  {
    // File without any change header
    const noHeader = parseProjectChangeLog(['**FREE', 'ctl-opt dftactgrp(*no);', 'dcl-s x char(10);']);
    assert.strictEqual(noHeader.length, 0, 'File without header should return empty changelog');

    // Duplicate CL tags — only first should be kept
    const dupLines = [
      '// CL01  Juan Perez      10-ENE-2020    Q100   //',
      '// CL01  Pedro Lopez     15-MAR-2021    Q200   //',
    ];
    const dupResult = parseProjectChangeLog(dupLines);
    assert.strictEqual(dupResult.length, 1, 'Duplicate CL tags should be deduplicated');
    assert.strictEqual(dupResult[0].projectId, 'Q100', 'First occurrence should be kept');
  }

  // Test Case 7: resolveUserFilterInput with empty changelog (IBM i batch flow)
  {
    // When no changelog exists, Q868 falls to CUSTOM_TAGS fallback
    const scope = resolveUserFilterInput('Q868', []);
    assert.strictEqual(scope.type, 'CUSTOM_TAGS', 'Unknown project with empty changelog should be CUSTOM_TAGS');
    assert.ok(scope.tags.has('Q868'), 'Should have Q868 as tag');

    // CL tag without changelog resolves to SINGLE_PROJECT
    const clScope = resolveUserFilterInput('CL03', []);
    assert.strictEqual(clScope.type, 'SINGLE_PROJECT', 'CL tag should resolve to SINGLE_PROJECT');
    assert.ok(clScope.tags.has('CL03'), 'Should have CL03 as tag');

    // Number without changelog creates formatted tag
    const numScope = resolveUserFilterInput('5', []);
    assert.strictEqual(numScope.type, 'SINGLE_PROJECT');
    assert.ok(numScope.tags.has('CL05'), '5 should resolve to CL05');
  }

  // Test Case 8: isLineMatchingFilter edge cases
  {
    // ALL filter always returns true
    const allFilter = { type: 'ALL' as const, label: 'Todo', tags: new Set<string>() };
    assert.ok(isLineMatchingFilter('any content', allFilter), 'ALL filter should match everything');
    assert.ok(isLineMatchingFilter('', allFilter), 'ALL filter should match empty line');

    // undefined filter always returns true
    assert.ok(isLineMatchingFilter('any content', undefined), 'undefined filter should match everything');

    // Empty tags set returns true
    const emptyTags = { type: 'SINGLE_PROJECT' as const, label: 'test', tags: new Set<string>() };
    assert.ok(isLineMatchingFilter('any content', emptyTags), 'Empty tags should match everything');

    // Blank line never matches an active filter
    const activeFilt = { type: 'SINGLE_PROJECT' as const, label: 'Q868', tags: new Set(['CL03']) };
    assert.ok(!isLineMatchingFilter('', activeFilt), 'Blank line should not match active filter');
    assert.ok(!isLineMatchingFilter('   ', activeFilt), 'Whitespace-only line should not match');
  }

  // Test Case 9: findProjectInChangeLog validation
  {
    const changeLog = [
      { clTag: 'CL01', clNumber: 1, description: 'Juan', projectId: 'Q001', rawLine: '' },
      { clTag: 'CL02', clNumber: 2, description: 'Maria', projectId: 'Q002', rawLine: '' }
    ];

    assert.ok(findProjectInChangeLog('Q001', changeLog), 'Should find Q001');
    assert.ok(findProjectInChangeLog('q001', changeLog), 'Should find q001 case-insensitively');
    assert.ok(findProjectInChangeLog('CL02', changeLog), 'Should find CL02');
    assert.strictEqual(findProjectInChangeLog('CL99', changeLog), undefined, 'Non-existent tag should return undefined');
    assert.strictEqual(findProjectInChangeLog('', changeLog), undefined, 'Empty string should return undefined');
  }

  // Test Case 10: Inline CL tag matching
  {
    const filterCL03 = {
      type: 'SINGLE_PROJECT' as const,
      label: 'Q868',
      tags: new Set(['CL03']),
      projectId: 'Q868'
    };

    assert.ok(isLineMatchingFilter('       chain %kds(myKey) myFile;    CL03', filterCL03), 'Should match inline CL03 at end of line');
    assert.ok(isLineMatchingFilter('       *in50 = *on; // CL03', filterCL03), 'Should match CL03 in inline comment');
  }

  // Test Case 11: Multi-CL resolution for same project ID
  {
    const multiLog = [
      { clTag: 'CL02', clNumber: 2, description: 'Adrian', projectId: 'Q868', rawLine: '' },
      { clTag: 'CL05', clNumber: 5, description: 'Adrian', projectId: 'Q868', rawLine: '' }
    ];

    const scope = resolveUserFilterInput('Q868', multiLog);
    assert.strictEqual(scope.type, 'SINGLE_PROJECT');
    assert.ok(scope.tags.has('CL02'), 'Should contain CL02');
    assert.ok(scope.tags.has('CL05'), 'Should contain CL05');
    assert.ok(scope.tags.has('Q868'), 'Should contain Q868');
  }

  // Test Case 14: Isolation of errors strictly to the filtered project (Qxxxx / CLxx)
  {
    const mockCollection = { set: () => { }, delete: () => { }, get: () => [] } as any;
    const linter = new IntelliQA(mockCollection);
    const mockUri = { toString: () => 'test_isolation.rpgle', scheme: 'file', fsPath: 'test_isolation.rpgle' } as any;

    const sourceCode = `
      // CL01  Setup           10-ENE-2023    Q001 //
      // CL02  Maria Lopez     15-MAR-2023    Q002 //
      // CL03  Adrian Morales  27-FEB-2026    Q868 //
      **FREE
      ctl-opt dftactgrp(*no) alwnull(*usrctl) option(*srcstmt) datfmt(*iso) actgrp(*caller) copyright('AZ7 - Copyright CLAI Payments Technologies.(C) Since 1993.');
      
      // Old violations from CL01 and CL02
      CL01       *in50 = '0';
      CL02       dcl-s unusedVarCL02 char(10) inz(*blanks);

      // Violations belonging to Q868 (CL03)
      CL03       *in60 = '1';
      CL03       dcl-s unusedVarCL03 char(10) inz(*blanks);
    `;

    const changeLog = parseProjectChangeLog(sourceCode.split('\n'));
    const q868Filter = resolveUserFilterInput('Q868', changeLog);

    // Analyze with Q868 filter
    const results = linter.analyzeTextContent(mockUri, sourceCode, q868Filter);

    // Should only contain violations from CL03 lines (lines 12 and 13 in 0-based index) plus fileScope rules (FMT-001 on line 0)
    const ind002Results = results.filter(r => r.rule === 'IND-002');
    const def001Results = results.filter(r => r.rule === 'DEF-001');
    const nonFileScopeResults = results.filter(r => r.rule !== 'FMT-001');

    assert.strictEqual(ind002Results.length, 1, 'Should find exactly 1 IND-002 error in CL03');
    assert.strictEqual(ind002Results[0].line, 12, 'IND-002 must be on CL03 line');

    assert.strictEqual(def001Results.length, 1, 'Should find exactly 1 DEF-001 error in CL03');
    assert.strictEqual(def001Results[0].line, 13, 'DEF-001 must be on CL03 line');

    assert.strictEqual(nonFileScopeResults.length, 2, 'Total non-fileScope errors should be exactly 2 for Q868 (CL03)');
    assert.ok(results.some(r => r.rule === 'FMT-001'), 'File-scope rule FMT-001 must always be reported under project filters');
  }

  // Test Case 15: DDS Physical File header with arbitrary text and Q854 / Q1190
  {
    const ddsHeader = [
      '*____________________________________________________________________*',
      '* AZ7 - Copyright CLAI PAYMENTS TECHNOLOGIES.(C) Since 1993.         *',
      '*                                                                    *',
      '* File RKL Control of MasterKey ATM\'s                                *',
      '*____________________________________________________________________*',
      '* SEC.  ENGINEER                      DATE            DRAFT          *',
      '* CL00  Adrian Morales                June, 25 2021   Q854           *',
      '* CL01  Adrian Morales                June, 25 2021   Q1190          *',
      '*____________________________________________________________________*'
    ];

    const changeLog = parseProjectChangeLog(ddsHeader);
    assert.strictEqual(changeLog.length, 2, 'Should extract 2 entries from DDS header');
    assert.strictEqual(changeLog[0].clTag, 'CL00');
    assert.strictEqual(changeLog[0].projectId, 'Q854');
    assert.strictEqual(changeLog[1].clTag, 'CL01');
    assert.strictEqual(changeLog[1].projectId, 'Q1190');
    assert.ok(changeLog[1].description.includes('Adrian Morales'));
  }

  // Test Case 16: Q code zero normalization (Q1190 <=> Q000001190 <=> 1190)
  {
    const changeLog = [
      { clTag: 'CL01', clNumber: 1, description: 'Adrian Morales', projectId: 'Q1190', rawLine: '' }
    ];

    // Filter using Q000001190 should resolve to Q1190 and tag CL01
    const filterPadded = resolveUserFilterInput('Q000001190', changeLog);
    assert.strictEqual(filterPadded.type, 'SINGLE_PROJECT');
    assert.strictEqual(filterPadded.projectId, 'Q1190');
    assert.ok(filterPadded.tags.has('CL01'), 'Padded Q000001190 must include CL01');
    assert.ok(filterPadded.tags.has('Q1190'), 'Must include Q1190');
    assert.ok(filterPadded.tags.has('Q000001190'), 'Must include Q000001190');

    // Filter using pure number '1190' should also resolve to Q1190 and tag CL01
    const filterNum = resolveUserFilterInput('1190', changeLog);
    assert.strictEqual(filterNum.type, 'SINGLE_PROJECT');
    assert.strictEqual(filterNum.projectId, 'Q1190');
    assert.ok(filterNum.tags.has('CL01'), 'Numeric 1190 must include CL01');

    // Find project in changelog
    const foundByPadded = findProjectInChangeLog('Q000001190', changeLog);
    assert.ok(foundByPadded, 'findProjectInChangeLog should match Q000001190 to Q1190');
    assert.strictEqual(foundByPadded!.projectId, 'Q1190');

    // Reverse: changelog has Q000001190 and user searches Q1190
    const changeLogPadded = [
      { clTag: 'CL01', clNumber: 1, description: 'Adrian Morales', projectId: 'Q000001190', rawLine: '' }
    ];
    const filterShort = resolveUserFilterInput('Q1190', changeLogPadded);
    assert.strictEqual(filterShort.type, 'SINGLE_PROJECT');
    assert.ok(filterShort.tags.has('CL01'), 'Q1190 must match changelog entry Q000001190');
  }

  // Test Case 17: Header line without any date
  {
    const noDateHeader = [
      '* CL01  Adrian Morales  Q1190  *'
    ];
    const changeLog = parseProjectChangeLog(noDateHeader);
    assert.strictEqual(changeLog.length, 1, 'Should extract entry even without date');
    assert.strictEqual(changeLog[0].clTag, 'CL01');
    assert.strictEqual(changeLog[0].projectId, 'Q1190');
    assert.strictEqual(changeLog[0].description, 'Adrian Morales');
  }

  // Test Case 18: End-to-end DDS file analysis with Q1190 / Q000001190 detecting COMP violation
  {
    const mockCollection = { set: () => { }, delete: () => { }, get: () => [] } as any;
    const linter = new IntelliQA(mockCollection);
    const mockUri = { toString: () => 'ADRKL.PF', scheme: 'file', fsPath: 'ADRKL.PF' } as any;

    const pfContent = [
      '* SEC.  ENGINEER                      DATE            DRAFT          *',
      '* CL00  Adrian Morales                 June, 25 2021   Q854           *',
      '* CL01  Adrian Morales                 June, 25 2021   Q1190          *',
      '*____________________________________________________________________*',
      '                R RADRKL',
      '                  RKLLNO          8A         COLHDG(\'ATM\')',
      '                  RKLSTS          1A         COLHDG(\'State\')',
      '                  RKLUlt          2A         COLHDG(\'Last Step\')',
      'CL01              TSTFIL2       128A         COLHDG(\'Filler2\') COMP(A=1)',
      '                K RKLLNO'
    ].join('\n');

    const changeLog = parseProjectChangeLog(pfContent.split('\n'));
    assert.strictEqual(changeLog.length, 2);

    // Filter using Q000001190
    const filter = resolveUserFilterInput('Q000001190', changeLog);
    const results = linter.analyzeTextContent(mockUri, pfContent, filter);

    const compViolations = results.filter(r => r.rule === 'OPC-001');
    assert.strictEqual(compViolations.length, 1, 'Should detect COMP violation on CL01 line');
    assert.strictEqual(compViolations[0].line, 8, 'COMP error should be on line index 8');
    assert.ok(compViolations[0].message.includes('COMP'));
  }

  // Test Case 19: CL00 analyzes the whole source file EXCEPT lines tagged with CL01 or higher
  {
    const changeLog = [
      { clTag: 'CL00', clNumber: 0, description: 'Creacion inicial', projectId: 'Q854', rawLine: '' },
      { clTag: 'CL01', clNumber: 1, description: 'Cambio', projectId: 'Q1190', rawLine: '' }
    ];

    // 1. User inputs 'CL00'
    const filterCL00 = resolveUserFilterInput('CL00', changeLog);
    assert.strictEqual(filterCL00.type, 'SINGLE_PROJECT');
    assert.ok(filterCL00.tags.has('CL00'), 'CL00 filter must contain CL00 tag');

    // 2. User inputs '0'
    const filter0 = resolveUserFilterInput('0', changeLog);
    assert.strictEqual(filter0.type, 'SINGLE_PROJECT');
    assert.ok(filter0.tags.has('CL00'), '0 must resolve to CL00');

    // 3. User inputs 'Q854' (the project corresponding to CL00)
    const filterQ854 = resolveUserFilterInput('Q854', changeLog);
    assert.strictEqual(filterQ854.type, 'SINGLE_PROJECT');
    assert.ok(filterQ854.tags.has('CL00'), 'Project tied to CL00 must include CL00');

    // 4. Line matching filter with CL00:
    const cl00Scope = { type: 'SINGLE_PROJECT' as const, label: 'CL00', tags: new Set(['CL00', 'Q854']) };
    // Untagged lines match (belong to initial creation)
    assert.ok(isLineMatchingFilter('                R RADRKL', cl00Scope), 'Untagged lines belong to CL00');
    assert.ok(isLineMatchingFilter('                  RKLLNO 8A', cl00Scope), 'Untagged field belongs to CL00');
    assert.ok(isLineMatchingFilter('CL00              dcl-s myVar;', cl00Scope), 'Explicit CL00 lines match');
    // Lines with CL01 or higher are EXCLUDED from CL00
    assert.ok(!isLineMatchingFilter('CL01              TSTFIL2 128A COMP(A=1)', cl00Scope), 'CL01 line must be EXCLUDED from CL00');
    assert.ok(!isLineMatchingFilter('CL02              *in50 = *on;', cl00Scope), 'CL02 line must be EXCLUDED from CL00');
    assert.ok(!isLineMatchingFilter('CL03              chain %kds(k) file;', cl00Scope), 'CL03 line must be EXCLUDED from CL00');
  }

  // Test Case 20: End-to-end file analysis when filtering by CL00 analyzes untagged lines and excludes CL01 lines
  {
    const mockCollection = { set: () => { }, delete: () => { }, get: () => [] } as any;
    const linter = new IntelliQA(mockCollection);
    const mockUri = { toString: () => 'test_cl00.rpgle', scheme: 'file', fsPath: 'test_cl00.rpgle' } as any;

    const sourceCode = `
      // CL00  Initial setup       10-ENE-2023    Q000   //
      // CL01  Maria Lopez         15-MAR-2023    Q002   //
      **FREE
      ctl-opt dftactgrp(*no) alwnull(*usrctl) option(*srcstmt) datfmt(*iso) actgrp(*caller) copyright('AZ7 - Copyright CLAI Payments Technologies.(C) Since 1993.');
      
      // Line with error without tag (VAR-002) -> Belongs to CL00
      oldVar = '';
      
      // Line with CL01 error (OPC-002) -> Belongs to CL01 (EXCLUDED from CL00)
      CL01       chain %kds(myKds) myFile;
      
      // Line with untagged indicator error (IND-002) -> Belongs to CL00
      *in50 = '0';
    `;

    const changeLog = parseProjectChangeLog(sourceCode.split('\n'));
    const cl00Filter = resolveUserFilterInput('CL00', changeLog);

    // When analyzing with CL00 filter:
    // - untagged VAR-002 and IND-002 are detected (belong to CL00)
    // - CL01 error (OPC-002) is EXCLUDED because it belongs to CL01
    const results = linter.analyzeTextContent(mockUri, sourceCode, cl00Filter);
    const ruleCodes = results.map(r => r.rule);

    assert.ok(ruleCodes.includes('VAR-002'), 'CL00 filter should include untagged VAR-002 error');
    assert.ok(ruleCodes.includes('IND-002'), 'CL00 filter should include untagged IND-002 error');
    assert.ok(!ruleCodes.includes('OPC-002'), 'CL00 filter should NOT include CL01 OPC-002 error');
  }

  // Test Case 21: No false positives from bare numeric aliases (e.g. Q010 -> "10", Q001 -> "1") or other-project lines mentioning the tag
  {
    const changeLog = [
      { clTag: 'CL01', clNumber: 1, description: 'Juan', projectId: 'Q001', rawLine: '' },
      { clTag: 'CL02', clNumber: 2, description: 'Maria', projectId: 'Q010', rawLine: '' },
      { clTag: 'CL04', clNumber: 4, description: 'Adrian', projectId: 'Q1190', rawLine: '' }
    ];

    const filterQ010 = resolveUserFilterInput('Q010', changeLog);
    assert.ok(!filterQ010.tags.has('10'), 'Bare number "10" must NOT be added to line-matching tags');
    assert.strictEqual(isLineMatchingFilter('       dcl-s wNombre char(10);', filterQ010), false, 'char(10) must NOT falsely match Q010');
    assert.strictEqual(isLineMatchingFilter("CL01   *in50 = '1';", resolveUserFilterInput('Q001', changeLog)), true, 'CL01 line matches Q001');
    assert.strictEqual(isLineMatchingFilter("       *in50 = '1';", resolveUserFilterInput('Q001', changeLog)), false, "Untagged line with '1' must NOT falsely match Q001");

    const filterQ1190 = resolveUserFilterInput('Q1190', changeLog);
    assert.ok(!filterQ1190.tags.has('1190'), 'Bare number "1190" must NOT be added to line-matching tags');
    assert.strictEqual(isLineMatchingFilter("CL02   *in50 = '0'; // antes CL04", filterQ1190), false, 'CL02 line mentioning CL04 in comment must NOT match CL04');
    assert.strictEqual(isLineMatchingFilter("       msg = 'Ticket Q1190';", filterQ1190), false, 'String literal mentioning Q1190 must NOT match Q1190');
    assert.strictEqual(isLineMatchingFilter('CL04   /copy LDADRIANE/QTXTSRC,AZ2778', filterQ1190), true, 'CL04 /copy line must match Q1190');
  }

  // Test Case 22: Flexible IBM i header formats (Q-code before date/description, CLxx before // or *, A* DDS comments, borders |, continuation line)
  {
    const variedHeaders = [
      '     A* CL00  Adrian Morales  20-ENE-2020  Q854 |',
      '// CL01  Q350  Juan Perez  15-MAR-2021',
      '// CL02: Maria Lopez  Q600  10/11/2022 - Ajuste de tabla',
      'CL03  // Pedro Gomez  05-MAY-2025  Q900',
      'CL04  *  Adrian Morales  18-NOV-2026  Q1190  *',
      '// CL05  Adrian Morales  18-NOV-2026',
      '//       Proyecto Q2200 - continuacion',
      'CL04  // Comentario normal en el cuerpo sin codigo de proyecto',
      'CL04   /copy LDADRIANE/QTXTSRC,AZ2778'
    ];
    const parsed = parseProjectChangeLog(variedHeaders);
    assert.strictEqual(parsed.length, 6, `Should parse 6 header entries (CL00..CL05), got ${parsed.length}: ${parsed.map(e => `${e.clTag}=${e.projectId}`).join(', ')}`);
    assert.strictEqual(parsed.find(e => e.clTag === 'CL00')?.projectId, 'Q854');
    assert.strictEqual(parsed.find(e => e.clTag === 'CL01')?.projectId, 'Q350');
    assert.strictEqual(parsed.find(e => e.clTag === 'CL02')?.projectId, 'Q600');
    assert.strictEqual(parsed.find(e => e.clTag === 'CL03')?.projectId, 'Q900');
    assert.strictEqual(parsed.find(e => e.clTag === 'CL04')?.projectId, 'Q1190');
    assert.strictEqual(parsed.find(e => e.clTag === 'CL05')?.projectId, 'Q2200');
  }

  // Test Case 23: End-to-end detection of CPY-001 on "CL04   /copy LDADRIANE/QTXTSRC,AZ2778" (and no-space "CL04/copy") under project filter Q1190
  {
    const mockCollection = { set: () => { }, delete: () => { }, get: () => [], clear: () => { } } as any;
    const linter = new IntelliQA(mockCollection);
    const mockUri = { toString: () => 'AZ2778.rpgle', scheme: 'file', fsPath: 'AZ2778.rpgle' } as any;

    const sourceCode = [
      '**FREE',
      '// CL01  Juan Perez      15-MAR-2021  Q010',
      'CL04  // Adrian Morales  18-NOV-2026  Q1190',
      'ctl-opt dftactgrp(*no) alwnull(*usrctl) option(*srcstmt) actgrp(*caller) copyright(\'AZ7 - Copyright CLAI Payments Technologies.(C) Since 1993.\');',
      'CL01   dcl-s oldVar char(10);',
      'CL04   /copy LDADRIANE/QTXTSRC,AZ2778',
      'CL04/copy LDADRIANE/QTXTSRC,AZ2779'
    ].join('\n');

    const changeLog = parseProjectChangeLog(sourceCode.split('\n'));
    const q1190Filter = resolveUserFilterInput('Q1190', changeLog);
    const results = linter.analyzeTextContent(mockUri, sourceCode, q1190Filter);
    const cpyErrors = results.filter(r => r.rule === 'CPY-001');
    assert.strictEqual(cpyErrors.length, 2, `Should detect both CL04 /copy LDADRIANE violations under Q1190 filter, got ${cpyErrors.length}`);
    assert.ok(cpyErrors.every(r => r.message.includes('LDADRIANE')), 'CPY-001 message must identify LDADRIANE');
    assert.ok(!results.some(r => r.rule === 'DEF-001'), 'CL01 unused variable must NOT leak into Q1190 (CL04) filter');
  }

  // Test Case 24: DDS/fixed-format 5-char tags touching col 6 spec (Q1190A, CL001A) + numeric batch input "1190" -> Q1190
  {
    const batch1190 = resolveUserFilterInput('1190', []);
    assert.strictEqual(batch1190.projectId, 'Q1190', 'Numeric batch input 1190 must resolve to Q1190, not CL1190');
    assert.ok(batch1190.tags.has('Q1190'), 'Batch 1190 filter must include Q1190 tag');
    assert.ok(!batch1190.tags.has('1190'), 'Batch 1190 filter must NOT include bare number 1190');

    assert.strictEqual(isLineMatchingFilter('Q1190A          R RADRKL', batch1190), true, 'DDS Q1190A touching col 6 must match Q1190');
    const cl001Filter = resolveUserFilterInput('CL001', []);
    assert.strictEqual(isLineMatchingFilter('CL001A            CAMPO1        10A', cl001Filter), true, 'DDS CL001A touching col 6 must match CL001');
    assert.strictEqual(isLineMatchingFilter('CL0010            CAMPO2        10A', cl001Filter), false, 'CL0010 must NOT match CL001');

    // Project with both CL00 and CL02 must include CL02 lines as well as untagged lines, while excluding CL01
    const multiCl00Log = [
      { clTag: 'CL00', clNumber: 0, description: 'Init', projectId: 'Q854', rawLine: '' },
      { clTag: 'CL01', clNumber: 1, description: 'Other', projectId: 'Q999', rawLine: '' },
      { clTag: 'CL02', clNumber: 2, description: 'Fix', projectId: 'Q854', rawLine: '' }
    ];
    const q854Filter = resolveUserFilterInput('Q854', multiCl00Log);
    assert.strictEqual(isLineMatchingFilter('       x = 1;', q854Filter), true, 'Untagged line matches Q854 (CL00)');
    assert.strictEqual(isLineMatchingFilter('CL02   y = 2;', q854Filter), true, 'CL02 line matches Q854 (CL00, CL02)');
    assert.strictEqual(isLineMatchingFilter('CL01   z = 3;', q854Filter), false, 'CL01 line must NOT match Q854');
  }

  console.log('    \x1b[32m✔ All projectFilter tests passed\x1b[0m');
}

function testHelpersAndEncapsulation() {
  console.log('  Running helpers and encapsulation tests...');

  // Test isRpgFile helper
  assert.strictEqual(isRpgFile('source.rpgle'), true, '.rpgle should be true');
  assert.strictEqual(isRpgFile('SOURCE.SQLRPGLE'), true, '.SQLRPGLE should be true');
  assert.strictEqual(isRpgFile('member:/LIB/SRC/FILE.CLLE'), true, 'member with .CLLE should be true');
  assert.strictEqual(isRpgFile('table.pf'), true, '.pf should be true');
  assert.strictEqual(isRpgFile('screen.dspf'), true, '.dspf should be true');
  assert.strictEqual(isRpgFile('notes.txt'), true, '.txt should be true');
  assert.strictEqual(isRpgFile('script.js'), false, '.js should be false');
  assert.strictEqual(isRpgFile(''), false, 'empty should be false');
  assert.strictEqual(isRpgFile(undefined), false, 'undefined should be false');

  console.log('    \x1b[32m✔ All helpers and encapsulation tests passed\x1b[0m');
}

async function testReportProvider() {
  console.log('  Running reportProvider HTML filter tests...');
  const provider = new RpgReportProvider();
  const rootDir = path.resolve(__dirname, '..', '..');

  // Access private generateHtml for testing
  const generateHtml = (provider as any).generateHtml.bind(provider);

  const mockDoc = {
    fileName: 'ADRKL.PF',
    uri: { toString: () => 'ADRKL.PF', scheme: 'file', fsPath: 'ADRKL.PF' }
  } as any;

  // Report without filter -> should NOT contain filter banner
  const htmlNoFilter = await generateHtml(mockDoc, [], 'nonce123', rootDir, undefined);
  assert.ok(!htmlNoFilter.includes('Filtro de Proyecto Aplicado'), 'Report without filter should not have filter banner');

  // Report with filter Q1190 -> should contain project badge and banner with Q1190
  const filterQ1190 = {
    type: 'SINGLE_PROJECT' as const,
    label: 'Q1190 (CL01)',
    tags: new Set(['CL01', 'Q1190']),
    projectId: 'Q1190'
  };

  const htmlWithFilter = await generateHtml(mockDoc, [], 'nonce123', rootDir, filterQ1190);
  assert.ok(htmlWithFilter.includes('Filtro de Proyecto Aplicado'), 'Report with filter must have filter banner');
  assert.ok(htmlWithFilter.includes('Q1190 (CL01)'), 'Report with filter must include project label');

  // Report with diagnostic items -> should render review checkboxes, progress card, and status
  const mockDiagnostics: any[] = [
    {
      uri: mockDoc.uri,
      fileName: 'ADRKL.PF',
      line: 10,
      column: 1,
      severityText: 'Error',
      severity: vscode.DiagnosticSeverity.Error,
      rule: 'SQL-003',
      message: 'Evitar SELECT *',
      status: 'ACTIVE',
      key: 'key1'
    },
    {
      uri: mockDoc.uri,
      fileName: 'ADRKL.PF',
      line: 25,
      column: 1,
      severityText: 'Advertencia',
      severity: vscode.DiagnosticSeverity.Warning,
      rule: 'NOM-001',
      message: 'Constante en mayúsculas',
      status: 'RESOLVED',
      key: 'key2'
    }
  ];

  const htmlWithItems = await generateHtml(mockDoc, mockDiagnostics, 'nonce123', rootDir, undefined);
  assert.ok(htmlWithItems.includes('class="review-chk"'), 'Report must render review checkboxes');
  assert.ok(htmlWithItems.includes('Progreso de Sesión:'), 'Report must render review progress bar');
  assert.ok(htmlWithItems.includes('Corregido'), 'Report must render resolved status badge');
  assert.ok(htmlWithItems.includes('pill-resolved'), 'Report must render pill-resolved class');
  assert.ok(htmlWithItems.includes('Estado:'), 'Report must render review filter buttons');
  assert.ok(htmlWithItems.includes('@media (max-width: 768px)'), 'Report must include 768px responsive breakpoint');
  assert.ok(htmlWithItems.includes('@media (max-width: 480px)'), 'Report must include 480px responsive breakpoint');
  assert.ok(htmlWithItems.includes('class="sev-cell"'), 'Report must include sev-cell class for responsive layout');
  assert.ok(htmlWithItems.includes('class="status-cell"'), 'Report must include status-cell class for responsive layout');
  assert.ok(htmlWithItems.includes('class="rule-cell"'), 'Report must include rule-cell class for responsive layout');
  assert.ok(htmlWithItems.includes('class="loc-cell"'), 'Report must include loc-cell class for responsive layout');
  assert.ok(htmlWithItems.includes('class="msg-cell"'), 'Report must include msg-cell class for responsive layout');
  assert.ok(!htmlWithItems.includes('{{currentYear}}'), 'Report must replace {{currentYear}} with actual year');
  assert.ok(htmlWithItems.includes(`© <span id="copyright-year">${new Date().getFullYear()}</span>`), 'Report must render current year in copyright');

  // Verify showReport 1-to-1 matching:
  // 1) Multiple occurrences of the same rule with identical message on different lines are NOT collapsed
  // 2) Dynamic message updates on the same line/rule update in-place without false "Corregido"
  // 3) Only genuinely removed diagnostics become "Corregido"
  const makeDiag = (line0: number, rule: string, message: string, sev = vscode.DiagnosticSeverity.Error) => {
    const d = new vscode.Diagnostic(
      new vscode.Range(new vscode.Position(line0, 0), new vscode.Position(line0, 10)),
      message,
      sev
    );
    d.code = rule;
    return d;
  };

  provider.clearSessionHistory();
  const indMsg = "REGLA IND-002: Se asigna o compara el literal '1' o '0' a un indicador. Utilice *ON o *OFF.";
  const ctlMsg1 = 'REGLA CTL-001: Al programa "ADRKL.rpgle" le faltan parámetros de compilación en CTL-OPT: OPTION(*SRCSTMT).';
  const ctlMsg2 = 'REGLA CTL-001: En el programa "ADRKL.rpgle", el parámetro OPTION contiene opciones no permitidas (*NODEBUGIO). Reemplácelo por OPTION(*SRCSTMT).';

  await provider.showReport(
    mockDoc,
    [
      makeDiag(3, 'CTL-001', ctlMsg1),
      makeDiag(10, 'IND-002', indMsg),
      makeDiag(20, 'IND-002', indMsg),
      makeDiag(30, 'IND-002', indMsg)
    ],
    rootDir
  );

  let historyItems = Array.from((provider as any).sessionHistory.values()) as any[];
  assert.strictEqual(historyItems.length, 4, 'All 3 identical-message IND-002 items plus CTL-001 must be kept separately');
  assert.ok(historyItems.every(i => i.status === 'ACTIVE'), 'All 4 initial diagnostics must be ACTIVE');

  // Re-run showReport after:
  // - CTL-001 on line 3 changed its dynamic message (ctlMsg1 -> ctlMsg2)
  // - IND-002 on line 20 was fixed in code
  // - IND-002 on line 30 shifted to line 32
  await provider.showReport(
    mockDoc,
    [
      makeDiag(3, 'CTL-001', ctlMsg2),
      makeDiag(10, 'IND-002', indMsg),
      makeDiag(32, 'IND-002', indMsg)
    ],
    rootDir
  );

  historyItems = Array.from((provider as any).sessionHistory.values()) as any[];
  const activeInReport = historyItems.filter(i => i.status === 'ACTIVE');
  const resolvedInReport = historyItems.filter(i => i.status === 'RESOLVED');

  assert.strictEqual(activeInReport.length, 3, 'Should have 3 ACTIVE items (updated CTL-001 + 2 remaining IND-002)');
  assert.strictEqual(resolvedInReport.length, 1, 'Only the genuinely fixed IND-002 (line 21) should be marked RESOLVED');
  assert.strictEqual(resolvedInReport[0].rule, 'IND-002', 'Resolved item must be IND-002, never a phantom CTL-001');
  assert.strictEqual(resolvedInReport[0].line, 21, 'Resolved IND-002 must be the one from 1-based line 21');
  assert.ok(activeInReport.some(i => i.rule === 'CTL-001' && i.message === ctlMsg2), 'CTL-001 message must update in-place');

  // Verify clearOtherScopes preserves same-scope history (REVIEWED + RESOLVED) and isolates other files/filters
  provider.clearSessionHistory();
  await provider.showReport(
    mockDoc,
    [
      makeDiag(10, 'IND-002', indMsg),
      makeDiag(20, 'IND-002', indMsg)
    ],
    rootDir
  );
  const initialMap = (provider as any).sessionHistory as Map<string, any>;
  for (const item of initialMap.values()) {
    item.status = 'REVIEWED';
    item.statusText = 'Revisado';
  }
  // Re-run analysis on the same file (simulating intelliQA.runAnalysis) after fixing line 10
  provider.clearOtherScopes(mockDoc.uri);
  await provider.showReport(mockDoc, [makeDiag(20, 'IND-002', indMsg)], rootDir);

  historyItems = Array.from(initialMap.values());
  assert.strictEqual(historyItems.length, 2, 'clearOtherScopes on same file must preserve both items');
  assert.strictEqual(historyItems.filter(i => i.status === 'RESOLVED').length, 1, 'Fixed REVIEWED item must transition to RESOLVED');
  assert.strictEqual(historyItems.filter(i => i.status === 'REVIEWED').length, 1, 'Remaining REVIEWED item must keep REVIEWED status');

  // Switching to another file must clear previous file history
  const otherDoc = {
    uri: vscode.Uri.file('C:/tmp/OTHER.rpgle'),
    fileName: 'C:/tmp/OTHER.rpgle'
  } as any;
  provider.clearOtherScopes(otherDoc.uri);
  assert.strictEqual(initialMap.size, 0, 'clearOtherScopes on a different file must clear previous file history');

  // Switching project filter on the same file must clear previous project filter history
  const scopeFilterQ1190 = { type: 'SINGLE_PROJECT' as const, projectId: 'Q1190', label: 'Q1190', tags: new Set(['CL01']) };
  const scopeFilterQ2000 = { type: 'SINGLE_PROJECT' as const, projectId: 'Q2000', label: 'Q2000', tags: new Set(['CL02']) };
  await provider.showReport(mockDoc, [makeDiag(10, 'IND-002', indMsg)], rootDir, undefined, scopeFilterQ1190);
  assert.strictEqual(initialMap.size, 1, 'Q1190 report should record 1 item');
  provider.clearOtherScopes(mockDoc.uri, scopeFilterQ1190);
  assert.strictEqual(initialMap.size, 1, 'Same file + same project filter must preserve history');
  provider.clearOtherScopes(mockDoc.uri, scopeFilterQ2000);
  assert.strictEqual(initialMap.size, 0, 'Changing project filter must clear previous project history');

  // Option B: IBM i batch scope preserves history on same SPF + filter, and clears on different SPF or filter
  const batchUri1 = vscode.Uri.parse('member:/MYLIB/QRPGLESRC/MBR1.rpgle');
  const batchUri2 = vscode.Uri.parse('member:/MYLIB/QRPGLESRC/MBR2.rpgle');
  const batchMap = new Map<vscode.Uri, vscode.Diagnostic[]>();
  const batchDiagCollection = {
    set(u: vscode.Uri, d: vscode.Diagnostic[]) { batchMap.set(u, d); },
    delete(u: vscode.Uri) { batchMap.delete(u); },
    forEach(cb: (u: vscode.Uri, d: vscode.Diagnostic[]) => void) {
      batchMap.forEach((d, u) => cb(u, d));
    }
  } as any;
  batchDiagCollection.set(batchUri1, [makeDiag(5, 'IND-002', indMsg)]);
  batchDiagCollection.set(batchUri2, [makeDiag(8, 'IND-002', indMsg)]);

  await provider.showGlobalReport(batchDiagCollection, rootDir, scopeFilterQ1190, undefined, 'MYLIB/QRPGLESRC');
  assert.strictEqual(initialMap.size, 2, 'Initial batch report must track both members');
  assert.strictEqual(provider.hasScopeHistory(undefined, scopeFilterQ1190, 'MYLIB/QRPGLESRC'), true, 'hasScopeHistory must be true for active batch scope');

  // Re-run same batch after fixing MBR1
  batchDiagCollection.delete(batchUri1);
  provider.clearOtherScopes(undefined, scopeFilterQ1190, 'MYLIB/QRPGLESRC');
  await provider.showGlobalReport(batchDiagCollection, rootDir, scopeFilterQ1190, undefined, 'MYLIB/QRPGLESRC');
  historyItems = Array.from(initialMap.values());
  assert.strictEqual(historyItems.filter(i => i.status === 'RESOLVED').length, 1, 'Fixed member item in same batch SPF must transition to RESOLVED');
  assert.strictEqual(historyItems.filter(i => i.status === 'ACTIVE').length, 1, 'Remaining member item in same batch SPF must remain ACTIVE');

  // Switching to another SPF must clear the previous batch history
  provider.clearOtherScopes(undefined, scopeFilterQ1190, 'OTHERLIB/QRPGLESRC');
  assert.strictEqual(initialMap.size, 0, 'Switching IBM i SPF must clear previous batch history');

  console.log('    \x1b[32m✔ All reportProvider tests passed\x1b[0m');
}

function testRequireIfElse() {
  console.log('  Running requireIfElse (IF-001) tests...');
  const config = createMockConfig();

  // Test Case 1: IF ... ELSEIF without ELSE -> should fail with IF-001
  {
    const code = `
      if (a = 1);
        b = 10;
      elseif (a = 2);
        b = 20;
      endif;
    `;
    const lines = createLineMetadata(code);
    const results = requireIfElseRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should report missing ELSE in IF...ELSEIF block');
    assert.strictEqual(results[0].rule, 'IF-001');
    assert.strictEqual(results[0].line, 1);
  }

  // Test Case 2: IF ... ELSEIF with final ELSE -> should pass
  {
    const code = `
      if (a = 1);
        b = 10;
      elseif (a = 2);
        b = 20;
      else;
        b = 30;
      endif;
    `;
    const lines = createLineMetadata(code);
    const results = requireIfElseRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass when IF...ELSEIF has final ELSE');
  }

  // Test Case 3: Simple IF ... ENDIF (no ELSEIF) -> should pass
  {
    const code = `
      if (a = 1);
        b = 10;
      endif;
    `;
    const lines = createLineMetadata(code);
    const results = requireIfElseRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass for simple IF without ELSEIF');
  }

  // Test Case 4: Nested IF blocks where inner IF is missing ELSE
  {
    const code = `
      if (x = 1);
        if (y = 1);
          z = 10;
        elseif (y = 2);
          z = 20;
        endif;
      else;
        z = 0;
      endif;
    `;
    const lines = createLineMetadata(code);
    const results = requireIfElseRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should flag nested IF missing ELSE');
    assert.strictEqual(results[0].line, 2);
  }

  // Test Case 5: Copybook files -> skipped
  {
    const code = `
      if (a = 1);
      elseif (a = 2);
      endif;
    `;
    const lines = createLineMetadata(code);
    const results = requireIfElseRule.checkDocument!(lines, config, 'test.rpgleinc');
    assert.strictEqual(results.length, 0, 'Should skip copybooks');
  }

  // Test Case 6: Nested if(b = 2); / elseif(b = 3); without space before '(' inside simple if(a = 1); -> should pass
  {
    const code = `
      if(a = 1);
        if(b = 2);
          x = 1;
        elseif(b = 3);
          x = 2;
        else;
          x = 0;
        endif;
      endif;
    `;
    const lines = createLineMetadata(code);
    const results = requireIfElseRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'if(cond)/elseif(cond) without space before ( must not desynchronize IF-001 stack');
  }

  console.log('    \x1b[32m✔ All requireIfElse tests passed\x1b[0m');
}

function testFunctionalFixes() {
  console.log('  Running functional bugfix & edge-case tests...');
  const config = createMockConfig();

  // 1. intelliqa-ignore comment directives removed (must NOT suppress diagnostics)
  {
    const mockCollection = { set: () => { }, delete: () => { }, get: () => [] } as any;
    const linter = new IntelliQA(mockCollection);
    const uri = { toString: () => 'ignore_removed.rpgle', scheme: 'file', fsPath: 'ignore_removed.rpgle' } as any;

    const code = [
      '// intelliqa-ignore',
      '**FREE',
      'ctl-opt dftactgrp(*no) alwnull(*usrctl) option(*srcstmt) actgrp(*caller) copyright(\'AZ7 - Copyright CLAI Payments Technologies.(C) Since 1993.\');',
      '// intelliqa-ignore-next-line: IND-002',
      '*in50 = \'0\';',
      '*in51 = \'1\'; // intelliqa-ignore-line: IND-002'
    ].join('\n');

    const results = linter.analyzeTextContent(uri, code);
    const indErrors = results.filter(r => r.rule === 'IND-002');
    assert.strictEqual(indErrors.length, 2, 'Comment directives intelliqa-ignore* must no longer suppress IND-002');
  }

  // 2. B12: parseStatements respects '//', '/*', and ';' inside RPG string literals
  {
    const code = `
      url = 'https://clai.com/v1';
      txt = 'A;B';
      x = 1;
    `;
    const lines = createLineMetadata(code);
    const stmts = parseStatements(lines);
    assert.strictEqual(stmts.length, 3, 'Should parse 3 complete statements without truncating URL or semicolon inside strings');
    assert.ok(stmts[0].rawText.includes('https://clai.com/v1'), 'URL inside quotes must remain intact');
    assert.ok(stmts[1].rawText.includes('A;B'), 'Semicolon inside quotes must not split statement');
  }

  // 3. B2, B3, B4 & inline comment: ARI-001 (int(3), +=, *=, $, inline numbers)
  {
    const code = `
      dcl-s a int(3);
      dcl-s b int(3);
      dcl-s $total packed(5:2);
      dcl-s val1 packed(5:2);
      dcl-s val2 packed(5:2);
      a = a + b;
      a += b;
      a *= b;
      $total = val1 + val2;
      val1 = val2; // Caso 9999999 en comentario
    `;
    const lines = createLineMetadata(code);
    const results = arithmeticOverflowRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 4, 'Should flag a=a+b, a+=b, a*=b, and $total=val1+val2, while ignoring 9999999 in comment');
  }

  // 4. B5: CTL-001 supports multiple CTL-OPT blocks, copybook exclusion, NOMAIN, and inline comments
  {
    const multiCtlCode = `
      **FREE
      ctl-opt dftactgrp(*no) alwnull(*usrctl); // comentario
      ctl-opt option(*srcstmt) actgrp(*caller);
      ctl-opt copyright('AZ7 - Copyright CLAI Payments Technologies.(C) Since 1993.');
    `;
    const multiResults = ctlOptAzRule.checkDocument!(createLineMetadata(multiCtlCode), config, 'PROG01.rpgle');
    assert.strictEqual(multiResults.length, 0, 'Multiple CTL-OPT statements combined should satisfy CTL-001');

    const copyResults = ctlOptAzRule.checkDocument!(createLineMetadata(`dcl-s x char(10);`), config, 'qcopysrc/HDR.rpgle');
    assert.strictEqual(copyResults.length, 0, 'Copybooks should be skipped by CTL-001');

    const nomainCode = `
      **FREE
      ctl-opt nomain alwnull(*usrctl) option(*srcstmt)
              copyright('AZ7 - Copyright CLAI Payments Technologies.(C) Since 1993.');
    `;
    const nomainResults = ctlOptAzRule.checkDocument!(createLineMetadata(nomainCode), config, 'MOD01.rpgle');
    assert.strictEqual(nomainResults.length, 0, 'NOMAIN module should not require DFTACTGRP or ACTGRP');
  }

  // 5. B6: CPY-001 ignores IFS quoted paths and commented /copy lines
  {
    const ifsCode = `  /copy '/home/src/ifs_copy.rpgle'`;
    const ifsResults = createLineMetadata(ifsCode).flatMap(l => copyLibraryRule.checkLine!(l, config, 'test.rpgle'));
    assert.strictEqual(ifsResults.length, 0, 'Quoted IFS /copy path should pass');

    const commentedCode = `// /copy MYLIB/qrpglesrc,hdr`;
    const commentedResults = createLineMetadata(commentedCode).flatMap(l => copyLibraryRule.checkLine!(l, config, 'test.rpgle'));
    assert.strictEqual(commentedResults.length, 0, 'Commented /copy should pass');
  }

  // 6. B7: SQL-001 message no longer contradicts SQL-004 (no PREPARE recommendation)
  {
    const code = `exec sql execute immediate :wSql;`;
    const results = sqlInjectionRule.checkDocument!(createLineMetadata(code, 'test.sqlrpgle'), config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 1);
    assert.ok(!/\bPREPARE\b/i.test(results[0].message), 'SQL-001 should not recommend PREPARE');
    assert.ok(/variables host/i.test(results[0].message), 'SQL-001 should recommend static SQL with host variables');
  }

  // 7. B8: BIF-001 does not flag conditional comparisons
  {
    const code = `
      if flag = %eof(myFile);
      endif;
      when ok = not %found(myFile);
    `;
    const results = createLineMetadata(code).flatMap(l => bifAssignmentRule.checkLine!(l, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Conditional comparison with %eof/%found should not trigger BIF-001');
  }

  // 8. B9: VAR-002 does not flag conditional comparisons
  {
    const code = `
      dcl-s wNom char(10) inz(*blanks);
      if wNom = '';
        wNom = *blanks;
      endif;
    `;
    const results = blankLiteralRule.checkDocument!(createLineMetadata(code), config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'IF comparison with empty string should not trigger VAR-002');
  }

  // 9. B10: VAR-001 flags variables containing substrings like IMPORT/EXPORT/TEMPLATE
  {
    const code = `
      dcl-s importe packed(9:2);
      dcl-s exportado char(1);
    `;
    const results = requireInzRule.checkDocument!(createLineMetadata(code), config, 'test.rpgle');
    assert.strictEqual(results.length, 2, 'Variables named importe/exportado without INZ must still trigger VAR-001');
  }

  // 10. B11: PRC-001 ignores DCL-PI / DCL-PR with procedure name and handles multiline EXPORT
  {
    const unusedWithPiPr = `
      dcl-pr getname varchar(50);
      end-pr;
      dcl-proc getname;
        dcl-pi getname varchar(50);
        end-pi;
      end-proc getname;
    `;
    const piPrResults = unusedProceduresRule.checkDocument!(createLineMetadata(unusedWithPiPr), config, 'AZ0120.rpgle');
    assert.strictEqual(piPrResults.length, 1, 'DCL-PR/DCL-PI must not count as procedure usage');

    const multilineExport = `
      dcl-proc getname
        export;
      end-proc;
    `;
    const amResults = unusedProceduresRule.checkDocument!(createLineMetadata(multilineExport), config, 'AM2700.rpgle');
    assert.strictEqual(amResults.length, 0, 'Multiline DCL-PROC ... EXPORT in AM* file should pass');
  }

  // 11. OPC-001 ignores opcodes inside string literals
  {
    const code = `dsply 'DUMP completado';`;
    const results = createLineMetadata(code).flatMap(l => deprecatedOpcodesRule.checkLine!(l, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Deprecated opcode word inside string literal should pass');
  }

  // 12. OPC-002 handles opcode extenders, inline comments, and uses REGLA OPC-002 prefix
  {
    const extCode = `chain(e) %kds(dsKeys) myFile;`;
    const extResults = createLineMetadata(extCode).flatMap(l => noKdsRule.checkLine!(l, config, 'test.rpgle'));
    assert.strictEqual(extResults.length, 1, 'chain(e) %kds should trigger OPC-002');
    assert.ok(extResults[0].message.startsWith('REGLA OPC-002:'), 'Message should carry REGLA OPC-002 prefix');

    const commentCode = `chain key1 myFile; // antes usaba %kds(dsKeys)`;
    const commentResults = createLineMetadata(commentCode).flatMap(l => noKdsRule.checkLine!(l, config, 'test.rpgle'));
    assert.strictEqual(commentResults.length, 0, 'Inline comment mentioning %kds should pass');
  }

  // 13. SUB-001 recognizes INFSR(subroutine) usage
  {
    const code = `
      dcl-f CLIENTES usage(*input) infsr(errSr);
      begsr errSr;
        *inlr = *on;
      endsr;
    `;
    const results = unusedSubroutinesRule.checkDocument!(createLineMetadata(code), config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Subroutine referenced in INFSR() should count as used');
  }

  // 14. FIL-002 supports #/$ chars in file name, CLOSE *ALL, and ignores EXEC SQL OPEN/CLOSE
  {
    const okCode = `
      dcl-f F#CLIE usage(*input) usropn;
      open F#CLIE;
      close *all;
    `;
    assert.strictEqual(fileOpenCloseRule.checkDocument!(createLineMetadata(okCode), config, 'test.rpgle').length, 0, 'F#CLIE with open and close *all should pass');

    const sqlCursorCode = `
      dcl-f F#CLIE usage(*input) usropn;
      exec sql open F#CLIE;
      exec sql close F#CLIE;
    `;
    assert.strictEqual(fileOpenCloseRule.checkDocument!(createLineMetadata(sqlCursorCode), config, 'test.rpgle').length, 2, 'EXEC SQL OPEN/CLOSE must not satisfy RPG file OPEN/CLOSE');
  }

  // 15. Control-flow rules ignore keywords inside string literals
  {
    const code = `
      if a = 1;
        msg = 'ERROR IF INVALID';
      elseif a = 2;
        msg = 'WHEN READY';
      else;
        msg = 'OK';
      endif;
    `;
    const lines = createLineMetadata(code);
    assert.strictEqual(requireIfElseRule.checkDocument!(lines, config, 'test.rpgle').length, 0, 'String literal IF must not break IF-001 stack');
    assert.strictEqual(nestingDepthRule.checkDocument!(lines, config, 'test.rpgle').length, 0, 'String literal IF must not break NES-001 stack');
    assert.strictEqual(blockLengthRule.checkDocument!(lines, config, 'test.rpgle').length, 0, 'String literal IF must not break BLK-001 stack');
  }

  // 16. SQL-002 detects alias.* and ignores inline comments; FMT-001 skips .txt
  {
    const aliasStar = `exec sql select t.* into :ds from tabla t;`;
    assert.strictEqual(createLineMetadata(aliasStar).flatMap(l => selectAsteriskRule.checkLine!(l, config, 'test.sqlrpgle')).length, 1, 'SELECT t.* should flag SQL-002');

    const inlineCommentStar = `x = 1; // select * from tabla`;
    assert.strictEqual(createLineMetadata(inlineCommentStar).flatMap(l => selectAsteriskRule.checkLine!(l, config, 'test.sqlrpgle')).length, 0, 'SELECT * inside inline comment should pass');

    assert.strictEqual(createLineMetadata('plain text').flatMap(l => requireFreeRule.checkLine!(l, config, 'notes.txt')).length, 0, '.txt file should skip FMT-001');
  }

  // 17. Source file analysis ignores members with '@' in their name while keeping individual file analysis working
  {
    assert.strictEqual(shouldAnalyzeSourceMember({ name: 'AZ1190', extension: 'RPGLE' }), true, 'Standard RPGLE member should be analyzed');
    assert.strictEqual(shouldAnalyzeSourceMember({ name: 'PGM01.sqlrpgle', extension: '' }), true, 'Member with extension in name should be analyzed');
    assert.strictEqual(shouldAnalyzeSourceMember({ name: 'AZ1190@', extension: 'RPGLE' }), false, 'Member ending with @ should be ignored in source file analysis');
    assert.strictEqual(shouldAnalyzeSourceMember({ name: '@AZ1190', extension: 'RPGLE' }), false, 'Member starting with @ should be ignored in source file analysis');
    assert.strictEqual(shouldAnalyzeSourceMember({ name: 'AZ@1190', extension: 'SQLRPGLE' }), false, 'Member containing @ in the middle should be ignored in source file analysis');
    assert.strictEqual(shouldAnalyzeSourceMember({ name: 'AZ@1190.rpgle', extension: '' }), false, 'Member with @ and extension in name should be ignored in source file analysis');
    assert.strictEqual(isRpgFile('member:/MYLIB/QRPGLESRC/AZ1190@.RPGLE'), true, 'Individual member with @ opened in editor should still be recognized as RPG file');
  }

  console.log('    \x1b[32m✔ All functional bugfix tests passed\x1b[0m');
}

function testProjectFilterIsolation() {
  console.log('  Running project filter report isolation tests (Q1190 leak fix)...');

  const q1190Filter = resolveUserFilterInput('Q1190', []);
  const q1190MemberFilter = resolveUserFilterInput('Q1190', [
    { clTag: 'CL01', clNumber: 1, description: 'Adrian', projectId: 'Q1190', rawLine: '' }
  ]);
  const q1190PaddedFilter = resolveUserFilterInput('Q000001190', [
    { clTag: 'CL04', clNumber: 4, description: 'Maria', projectId: 'Q000001190', rawLine: '' }
  ]);
  const q868Filter = resolveUserFilterInput('Q868', [
    { clTag: 'CL02', clNumber: 2, description: 'Juan', projectId: 'Q868', rawLine: '' }
  ]);

  // 1. isFilterScopeMatching behavior
  assert.strictEqual(isFilterScopeMatching(q1190MemberFilter, q1190Filter), true, 'Q1190 (CL01) must match Q1190');
  assert.strictEqual(isFilterScopeMatching(q1190PaddedFilter, q1190Filter), true, 'Q000001190 (CL04) must match Q1190');
  assert.strictEqual(isFilterScopeMatching(undefined, q1190Filter), false, 'Unfiltered URI must NOT match Q1190');
  assert.strictEqual(isFilterScopeMatching({ type: 'ALL', label: 'Todo', tags: new Set() }, q1190Filter), false, 'ALL URI must NOT match Q1190');
  assert.strictEqual(isFilterScopeMatching(q868Filter, q1190Filter), false, 'Q868 URI must NOT match Q1190');

  // 2 & 3 & 4. End-to-end isolation across batch analysis, opening another file, and closing tabs
  const store = new Map<string, { uri: vscode.Uri; diags: vscode.Diagnostic[] }>();
  const mockCollection = {
    set: (uri: vscode.Uri, diags: vscode.Diagnostic[]) => store.set(uri.toString(), { uri, diags }),
    delete: (uri: vscode.Uri) => store.delete(uri.toString()),
    get: (uri: vscode.Uri) => store.get(uri.toString())?.diags || [],
    clear: () => store.clear(),
    forEach: (cb: (uri: vscode.Uri, diags: vscode.Diagnostic[]) => void) => {
      for (const { uri, diags } of store.values()) {
        cb(uri, diags);
      }
    }
  } as any;

  const linter = new IntelliQA(mockCollection);
  linter.setBatchFilter(q1190Filter);
  linter.isBatchAnalyzing = true;

  const memberUpperUri = {
    scheme: 'member',
    path: '/MYLIB/QRPGLESRC/AZ1190.RPGLE',
    fsPath: '/MYLIB/QRPGLESRC/AZ1190.RPGLE',
    toString: () => 'member:/MYLIB/QRPGLESRC/AZ1190.RPGLE'
  } as any;

  const memberCode = [
    '// CL01  Adrian Morales   18-NOV-2026    Q1190',
    '**FREE',
    'ctl-opt dftactgrp(*no) alwnull(*usrctl) option(*srcstmt) actgrp(*caller) copyright(\'AZ7 - Copyright CLAI Payments Technologies.(C) Since 1993.\');',
    'oldVar = \'\';', // untagged VAR-002 (not CL01)
    'CL01   *in50 = \'0\';' // tagged IND-002 (belongs to Q1190)
  ].join('\n');

  linter.analyzeTextContent(memberUpperUri, memberCode, q1190MemberFilter);
  linter.isBatchAnalyzing = false;

  // Verify filter persisted case-insensitively when editor opens same member with lowercase extension
  const memberLowerUri = {
    scheme: 'member',
    path: '/MYLIB/QRPGLESRC/AZ1190.rpgle',
    fsPath: '/MYLIB/QRPGLESRC/AZ1190.rpgle',
    toString: () => 'member:/MYLIB/QRPGLESRC/AZ1190.rpgle'
  } as any;
  assert.ok(linter.getActiveFilter(memberLowerUri), 'Batch member filter must persist and match case-insensitively');

  // Re-analyze opened member document without passing explicit filter -> must keep ONLY Q1190 diagnostics
  const docLines = memberCode.split('\n');
  const mockMemberDoc = {
    uri: memberLowerUri,
    fileName: memberLowerUri.fsPath,
    version: 1,
    lineCount: docLines.length,
    lineAt: (i: number) => ({ text: docLines[i] })
  } as any;
  const reanalyzed = linter.analyze(mockMemberDoc);
  assert.ok(reanalyzed.some(r => r.rule === 'IND-002'), 'Re-analyzed member must keep Q1190 IND-002 error');
  assert.ok(!reanalyzed.some(r => r.rule === 'VAR-002'), 'Re-analyzed member must NOT overwrite with untagged VAR-002');

  // Open and analyze an unrelated source file (OTRO.rpgle) without project filter
  const otherUri = {
    scheme: 'file',
    path: '/workspace/OTRO.rpgle',
    fsPath: '/workspace/OTRO.rpgle',
    toString: () => 'file:///workspace/OTRO.rpgle'
  } as any;
  const otherCode = [
    '**FREE',
    'ctl-opt dftactgrp(*no);',
    '*in60 = \'1\';',
    'otherVar = \'\';'
  ].join('\n');
  linter.analyzeTextContent(otherUri, otherCode);

  // Without predicate, collection has both files; WITH predicate, OTRO.rpgle is strictly excluded
  const allUnfiltered = getAllDiagnostics(mockCollection);
  assert.ok(allUnfiltered.some(d => d.fileName === 'OTRO.rpgle'), 'Collection contains OTRO.rpgle diagnostics');

  const q1190Only = getAllDiagnostics(mockCollection, uri => linter.doesUriMatchFilter(uri, q1190Filter));
  assert.ok(q1190Only.length > 0, 'Q1190 filtered diagnostics must be present');
  assert.ok(q1190Only.every(d => d.fileName.toUpperCase().startsWith('AZ1190')), 'Only Q1190 member diagnostics should be returned');
  assert.ok(!q1190Only.some(d => d.fileName === 'OTRO.rpgle'), 'Unrelated OTRO.rpgle must NOT leak into Q1190 report/export');

  // Closing the batch member tab preserves lastActiveFilter (Q1190) and member filter while batchProjectFilter is active
  linter.clearActiveFilter(memberLowerUri);
  assert.ok(linter.lastActiveFilter, 'lastActiveFilter must remain Q1190 while batchProjectFilter is active');
  assert.ok(linter.getActiveFilter(memberLowerUri), 'Batch member filter must remain preserved when reopening tab');

  // Unfiltered mode predicate (targetFilter = undefined) must include only unfiltered ("Todo") files and exclude partial filtered files
  const unfilteredOnly = getAllDiagnostics(mockCollection, uri => linter.doesUriMatchFilter(uri, undefined));
  assert.ok(unfilteredOnly.some(d => d.fileName === 'OTRO.rpgle'), 'Unfiltered mode must include OTRO.rpgle');
  assert.ok(!unfilteredOnly.some(d => d.fileName.toUpperCase().startsWith('AZ1190')), 'Unfiltered mode must not mix partial Q1190-filtered member diagnostics');

  // File-scope rules (CTL-001, FMT-001, SQL-005) and multiline statements with CLxx on continuation lines must always report under project filter
  const sqlMemberUri = {
    scheme: 'file',
    path: '/workspace/SQLPROG.sqlrpgle',
    fsPath: '/workspace/SQLPROG.sqlrpgle',
    toString: () => 'file:///workspace/SQLPROG.sqlrpgle'
  } as any;
  const sqlMemberCode = [
    '// CL01  Adrian Morales   18-NOV-2026    Q1190',
    'ctl-opt dftactgrp(*no);', // missing **FREE (FMT-001) and missing CTL-OPT params (CTL-001)
    'dcl-s wMonto',
    'CL01  packed(9:2);', // multiline DCL-S without INZ where CL01 is on line 2 (VAR-001)
    'exec sql select CURRENT DATE into :wFecha from SYSIBM.SYSDUMMY1;' // missing SET OPTION DATFMT=*ISO (SQL-005, fileScope)
  ].join('\n');
  const sqlFilteredResults = linter.analyzeTextContent(sqlMemberUri, sqlMemberCode, q1190MemberFilter);
  const sqlRuleCodes = sqlFilteredResults.map(r => r.rule);
  assert.ok(sqlRuleCodes.includes('FMT-001'), 'FMT-001 (fileScope) must always report under project filter');
  assert.ok(sqlRuleCodes.includes('CTL-001'), 'CTL-001 (fileScope) must always report under project filter');
  assert.ok(sqlRuleCodes.includes('SQL-005'), 'SQL-005 (fileScope) must always report under project filter');
  assert.ok(sqlRuleCodes.includes('VAR-001'), 'Multiline DCL-S with CL01 on continuation line must report VAR-001 under project filter');

  // When a project filter is active and user opens a source file from another project and explicitly runs "Analizar fuente":
  // startFreshFileAnalysis must wipe the previous project's diagnostics & filters and focus strictly on the new source file
  linter.startFreshFileAnalysis(otherUri);
  linter.analyzeTextContent(otherUri, otherCode);
  assert.strictEqual(linter.getBatchFilter(), undefined, 'Batch filter must be cleared after explicit single-file analysis');
  assert.strictEqual(linter.lastActiveFilter, undefined, 'lastActiveFilter must be cleared after explicit single-file analysis');
  assert.strictEqual(linter.getActiveFilter(memberLowerUri), undefined, 'Previous project member filter must be cleared');
  const afterFreshItems = getAllDiagnostics(mockCollection);
  assert.ok(afterFreshItems.length > 0, 'New source file diagnostics must be present');
  assert.ok(afterFreshItems.every(d => d.fileName === 'OTRO.rpgle'), 'Diagnostics must contain ONLY the newly analyzed source file');

  // Switching back to an already-open tab at the same document.version (force = false) must re-analyze and populate diagnostics
  const switchedBackResults = linter.analyze(mockMemberDoc);
  assert.ok(switchedBackResults.length > 0, 'Already-open document at same version must not be skipped after reset');
  assert.ok(mockCollection.get(memberLowerUri).length > 0, 'diagnosticCollection must be repopulated for switched-back document');

  console.log('    \x1b[32m✔ All project filter report isolation tests passed\x1b[0m');
}

function testCUnsafeFunctions() {
  console.log('  Running cUnsafeFunctions (C-001) tests...');
  const config = createMockConfig();

  // 1. Extension detection helpers
  assert.strictEqual(isCFile('module.c'), true, '.c should be recognized as C file');
  assert.strictEqual(isCFile('MODULE.CPP'), false, '.CPP should not be recognized as C file (C++ not supported)');
  assert.strictEqual(isCFile('header.h'), true, '.h should be recognized as C file');
  assert.strictEqual(isCFile('header.hpp'), false, '.hpp should not be recognized as C file (C++ not supported)');
  assert.strictEqual(isCFile('query.sqlc'), true, '.sqlc should be recognized as C file');
  assert.strictEqual(isCFile('prog.rpgle'), false, '.rpgle should not be recognized as C file');
  assert.strictEqual(isRpgFile('module.c'), true, '.c should be supported by isRpgFile');
  assert.strictEqual(isRpgFile('query.sqlc'), true, '.sqlc should be supported by isRpgFile');
  assert.strictEqual(isRpgFile('MODULE.CPP'), false, '.CPP should not be supported by isRpgFile');

  // 2. All 17 unsafe functions must be detected in .c files with their specific recommendations
  {
    const cCode = [
      '#include <stdio.h>',
      '#include <string.h>',
      '#include <wchar.h>',
      'void demo(FILE *f, va_list ap) {',
      '  char buf[64], dst[64], src[64];',
      '  wchar_t wdst[64], wsrc[64];',
      '  gets(buf);',
      '  scanf("%s", buf);',
      '  fscanf(f, "%s", buf);',
      '  sscanf(buf, "%s", dst);',
      '  vscanf("%s", ap);',
      '  vfscanf(f, "%s", ap);',
      '  vsscanf(buf, "%s", ap);',
      '  strcpy(dst, src);',
      '  strcat(dst, src);',
      '  wcscpy(wdst, wsrc);',
      '  wcscat(wdst, wsrc);',
      '  sprintf(buf, "%s", src);',
      '  vsprintf(buf, "%s", ap);',
      '  printf(buf);',
      '  fprintf(f, buf);',
      '  vprintf(buf, ap);',
      '  vfprintf(f, buf, ap);',
      '}'
    ].join('\n');

    const lines = createLineMetadata(cCode, 'demo.c');
    const results = cUnsafeFunctionsRule.checkDocument!(lines, config, 'demo.c');
    assert.strictEqual(results.length, 17, `Expected all 17 unsafe C functions to be detected, got ${results.length}`);
    assert.ok(results.every(r => r.rule === 'C-001'), 'All results must use rule code C-001');

    const expectedFns = [
      'gets', 'scanf', 'fscanf', 'sscanf', 'vscanf', 'vfscanf', 'vsscanf',
      'strcpy', 'strcat', 'wcscpy', 'wcscat',
      'sprintf', 'vsprintf',
      'printf', 'fprintf', 'vprintf', 'vfprintf'
    ];
    for (const fn of expectedFns) {
      assert.ok(
        results.some(r => r.message.includes(`"${fn}"`)),
        `Expected C-001 diagnostic for function "${fn}"`
      );
    }
    assert.ok(results[0].message.includes('fgets(buf, sizeof buf, stdin)'), 'gets should recommend fgets');
    assert.ok(results.find(r => r.message.includes('"strcpy"'))!.message.includes('snprintf'), 'strcpy should recommend snprintf');
  }

  // 3. Safe alternatives, comments (single-line and multi-line), string literals, and member access must NOT trigger C-001
  {
    const safeCode = [
      '// gets(buf); strcpy(dst, src);',
      '/* Multi-line block comment:',
      '   sprintf(buf, "%s", src);',
      '   printf(userInput);',
      '*/',
      'void safe_demo(FILE *f, MyLogger *logger, MyLogger obj) {',
      '  char buf[64];',
      '  fgets(buf, sizeof buf, stdin);',
      '  snprintf(buf, sizeof buf, "strcpy(a, b) printf(x) %s", "gets(z)");',
      '  strncat(buf, "ok", sizeof buf - strlen(buf) - 1);',
      '  puts(buf);',
      '  fputs(buf, f);',
      '  my_strcpy(buf, "ok");',
      '  logger->printf("member call");',
      '  obj.printf("dot call");',
      '  int gets = 0;',
      '  *ptr = 1;',
      '}'
    ].join('\n');

    const lines = createLineMetadata(safeCode, 'safe.c');
    const results = cUnsafeFunctionsRule.checkDocument!(lines, config, 'safe.c');
    assert.strictEqual(results.length, 0, `Safe C code/comments/strings must produce 0 C-001 errors, got: ${results.map(r => r.message).join('; ')}`);
  }

  // 4. Non-C RPG files must NOT trigger C-001
  {
    const rpgCode = `strcpy(dst: src);`;
    const lines = createLineMetadata(rpgCode, 'prog.rpgle');
    const results = cUnsafeFunctionsRule.checkDocument!(lines, config, 'prog.rpgle');
    assert.strictEqual(results.length, 0, 'C-001 must not run on .rpgle files');
  }

  // 5. End-to-end IntelliQA engine isolation on .c files: runs C-001 without firing RPG-only rules (FMT-001, CTL-001, IF-001, etc.)
  {
    const mockCollection = { set: () => { }, delete: () => { }, get: () => [], clear: () => { } } as any;
    const linter = new IntelliQA(mockCollection);
    const cUri = { toString: () => 'file:///src/payment.c', scheme: 'file', fsPath: '/src/payment.c' } as any;

    const cProgram = [
      '#include <stdio.h>',
      '#include <string.h>',
      'int main(void) {',
      '  char dst[32];',
      '  if (1) {',
      '    strcpy(dst, "hello");',
      '  } else if (0) {',
      '    sprintf(dst, "%d", 1);',
      '  }',
      '  return 0;',
      '}'
    ].join('\n');

    const results = linter.analyzeTextContent(cUri, cProgram);
    assert.strictEqual(results.length, 2, `Expected exactly 2 C-001 errors on C file without RPG false positives, got ${results.length}: ${results.map(r => r.rule).join(', ')}`);
    assert.ok(results.every(r => r.rule === 'C-001'), 'Only C-001 should fire on standard C program');
  }

  console.log('    \x1b[32m✔ All cUnsafeFunctions (C-001) tests passed\x1b[0m');
}

async function runAllTests() {
  console.log('Starting unit tests for IntelliQA rules...');
  try {
    testIsComment();
    testRequireInz();
    testFileUsage();
    testCtlOptAz();
    testRequireFree();
    testNamingConventions();
    testIndicatorLiteral();
    testCopyLibrary();
    testSqlInjection();
    testSelectAsterisk();
    testBifAssignment();
    testUnusedDefinitions();
    testUnusedSubfields();
    testUnusedSubroutines();
    testUnusedProcedures();
    testDeprecatedOpcodes();
    testNoKds();
    testCopyrightComment();
    testExporter();
    testBlankLiteral();
    testRequireSelectOther();
    testArithmeticOverflow();
    testSqlMaxJoins();
    testAvoidDynamicSql();
    testSqlSetOptionDatfmt();
    testFileOpenClose();
    testBlockLength();
    testNestingDepth();
    testRequireIfElse();
    testCUnsafeFunctions();
    testProjectFilter();
    testHelpersAndEncapsulation();
    testFunctionalFixes();
    testProjectFilterIsolation();
    await testReportProvider();
    console.log('\n\x1b[32m✔ All tests passed successfully!\x1b[0m');
    process.exit(0);
  } catch (error) {
    console.error('\n\x1b[31m✘ Some tests failed:\x1b[0m');
    console.error(error);
    process.exit(1);
  }
}

runAllTests();
