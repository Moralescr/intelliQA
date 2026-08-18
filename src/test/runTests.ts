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
import { isComment } from '../helpers';
import { LineMetadata } from '../types';
import { getAllDiagnostics } from '../exporter';
import * as vscode from 'vscode';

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
        option(*nodebugio)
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
        option(*nodebugio)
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
        option(*nodebugio)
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
        option(*nodebugio)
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
        option(*nodebugio)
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
        option(*nodebugio)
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
        option(*nodebugio)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
    `;
    const lines = createLineMetadata(code, 'test.rpgle');
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail when activation group is missing');
    assert.ok(results[0].message.includes('ACTGRP'), 'Error should mention missing ACTGRP');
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
    const results = lines.flatMap(line => sqlInjectionRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 1, 'Should fail for execute immediate');
    assert.strictEqual(results[0].rule, 'SQL-001');
  }

  // Test Case 2: SQL string concatenation -> should fail
  {
    const code = `query = 'select * from users where id = ' + userId;`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => sqlInjectionRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 1, 'Should fail for concatenating sql statement strings');
    assert.strictEqual(results[0].rule, 'SQL-001');
  }

  // Test Case 3: Safe SQL -> should pass
  {
    const code = `exec sql select username into :user from users where id = :userId;`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => sqlInjectionRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Safe SQL statements should pass');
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

  const currentYear = new Date().getFullYear().toString();

  // Test Case 1: Valid copyright comment and matching current year (only has CL00) -> should pass (with various comment prefixes)
  {
    // 1a. Double slash prefix
    const codeDoubleSlash = `
      // SEQ.  ENGINEER                   DATE           DRAFT    
      // CL00  Nombre del ingeniero       23-JUL-2019    QXXXX
      // AZ7 - Copyright CLAI Payments Technologies.(C) since ${currentYear}.
    `;
    const results1 = copyrightCommentRule.checkDocument!(createLineMetadata(codeDoubleSlash), config, 'test.rpgle');
    assert.strictEqual(results1.length, 0, 'Should pass with // prefix');

    // 1b. Asterisk prefix
    const codeAsterisk = `
      * SEQ.  ENGINEER                   DATE           DRAFT    
      * CL00  Nombre del ingeniero       23-JUL-2019    QXXXX
      * AZ7 - Copyright CLAI Payments Technologies.(C) since ${currentYear}.
    `;
    const results2 = copyrightCommentRule.checkDocument!(createLineMetadata(codeAsterisk), config, 'test.rpgle');
    assert.strictEqual(results2.length, 0, 'Should pass with * prefix');

    // 1c. Block comment prefix
    const codeBlockComment = `
      /* SEQ.  ENGINEER                   DATE           DRAFT     */
      /* CL00  Nombre del ingeniero       23-JUL-2019    QXXXX     */
      /* AZ7 - Copyright CLAI Payments Technologies.(C) since ${currentYear}.*/
    `;
    const results3 = copyrightCommentRule.checkDocument!(createLineMetadata(codeBlockComment), config, 'test.rpgle');
    assert.strictEqual(results3.length, 0, 'Should pass with /* prefix');

    // 1d. Line number + Asterisk prefix
    const codeLineNoAsterisk = `
000100* SEQ.  ENGINEER                   DATE           DRAFT    
000200* CL00  Nombre del ingeniero       23-JUL-2019    QXXXX
000300* AZ7 - Copyright CLAI Payments Technologies.(C) since ${currentYear}.
    `;
    const results4 = copyrightCommentRule.checkDocument!(createLineMetadata(codeLineNoAsterisk), config, 'test.rpgle');
    assert.strictEqual(results4.length, 0, 'Should pass with line numbers and * prefix');

    // 1e. Arbitrary characters on the left (e.g. **, // **, etc.)
    const codeArbitraryLeft = `
      // ** SEQ.  ENGINEER                      DATE           DRAFT    
      // ** CL00  Nombre del ingeniero          23-JUL-2019    QXXXX
      // ** AZ7 - Copyright CLAI Payments Technologies.(C) since ${currentYear}.
    `;
    const results5 = copyrightCommentRule.checkDocument!(createLineMetadata(codeArbitraryLeft), config, 'test.rpgle');
    assert.strictEqual(results5.length, 0, 'Should pass with arbitrary prefix characters like **');

    // 1f. Valid copyright comment and matching year 1993 (has CL01) -> should pass
    const codeWithCl01 = `
      // SEQ.  ENGINEER                   DATE           DRAFT    
      // CL00  Nombre del ingeniero       23-JUL-2019    QXXXX
      // CL01  Otro ingeniero             25-AUG-2020    QYYYY
      // AZ7 - Copyright CLAI Payments Technologies.(C) since 1993.
    `;
    const results6 = copyrightCommentRule.checkDocument!(createLineMetadata(codeWithCl01), config, 'test.rpgle');
    assert.strictEqual(results6.length, 0, 'Should pass with CL01 and copyright year 1993');
  }

  // Test Case 2: Missing CL00 history line -> should fail
  {
    const code = `
      // AZ7 - Copyright CLAI Payments Technologies.(C) since 2019.
    `;
    const lines = createLineMetadata(code);
    const results = copyrightCommentRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail when CL00 line is missing');
    assert.strictEqual(results[0].rule, 'CPY-002');
    assert.ok(results[0].message.includes('No se encontró la línea histórica "CL00"'), 'Should explain missing CL00');
  }

  // Test Case 3: Year mismatch between copyright and current year (only has CL00) -> should fail
  {
    const wrongYear = (new Date().getFullYear() - 1).toString();
    const code = `
      // CL00  Nombre del ingeniero       23-JUL-2019    QXXXX
      // AZ7 - Copyright CLAI Payments Technologies.(C) since ${wrongYear}.
    `;
    const lines = createLineMetadata(code);
    const results = copyrightCommentRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail when year mismatch is detected');
    assert.strictEqual(results[0].rule, 'CPY-002');
    assert.ok(results[0].message.includes('debe ser'), 'Should complain about year mismatch');
  }

  // Test Case 3b: Year mismatch when CL01 is present (should expect 1993, but has current year) -> should fail
  {
    const code = `
      // CL00  Nombre del ingeniero       23-JUL-2019    QXXXX
      // CL01  Otro ingeniero             25-AUG-2020    QYYYY
      // AZ7 - Copyright CLAI Payments Technologies.(C) since ${currentYear}.
    `;
    const lines = createLineMetadata(code);
    const results = copyrightCommentRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail when year is not 1993 and CL01 is present');
    assert.strictEqual(results[0].rule, 'CPY-002');
    assert.ok(results[0].message.includes('1993'), 'Should complain that year must be 1993');
  }

  // Test Case 4: Incorrect company name -> should fail
  {
    const code = `
      // CL00  Nombre del ingeniero       23-JUL-2019    QXXXX
      // AZ7 - Copyright CLAI Payments.(C) since ${currentYear}.
    `;
    const lines = createLineMetadata(code);
    const results = copyrightCommentRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail when company name is CLAI Payments');
    assert.ok(results[0].message.includes('CLAI Payments Technologies'), 'Should request exact company name');
  }

  // Test Case 5: Another incorrect company name -> should fail
  {
    const code = `
      // CL00  Nombre del ingeniero       23-JUL-2019    QXXXX
      // AZ7 - Copyright CLAI Ltda.(C) since ${currentYear}.
    `;
    const lines = createLineMetadata(code);
    const results = copyrightCommentRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail when company name is CLAI Ltda');
    assert.ok(results[0].message.includes('CLAI Payments Technologies'), 'Should request exact company name');
  }

  // Test Case 6: Verify .clle, .pf, .lf, .prtf are processed
  {
    const code = `
      // CL00  Nombre del ingeniero       23-JUL-2019    QXXXX
      // AZ7 - Copyright CLAI Payments Technologies.(C) since ${currentYear}.
    `;
    const lines = createLineMetadata(code);

    // .clle should pass if valid
    const resultsClle = copyrightCommentRule.checkDocument!(lines, config, 'test.clle');
    assert.strictEqual(resultsClle.length, 0, 'Should pass for valid .clle files');

    // .pf should pass if valid
    const resultsPf = copyrightCommentRule.checkDocument!(lines, config, 'test.pf');
    assert.strictEqual(resultsPf.length, 0, 'Should pass for valid .pf files');

    // Invalid .lf should fail
    const invalidCode = `
      // CL00  Nombre del ingeniero       23-JUL-2019    QXXXX
      // AZ7 - Copyright CLAI incorrect company name.(C) since ${currentYear}.
    `;
    const invalidLines = createLineMetadata(invalidCode);
    const resultsLf = copyrightCommentRule.checkDocument!(invalidLines, config, 'test.lf');
    assert.strictEqual(resultsLf.length, 1, 'Should fail for invalid .lf files');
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

  // Test 4: VARCHAR variable with INZ('') -> SHOULD FLAG
  const code4 = `dcl-s wNombre varchar(50) inz('');`;
  const lines4 = createLineMetadata(code4);
  const r4 = blankLiteralRule.checkDocument!(lines4, config);
  assert.strictEqual(r4.length, 1, 'VAR-002 T4: VARCHAR with INZ(\'\') should flag');

  // Test 5: VARCHAR variable with INZ(' ') -> SHOULD FLAG
  const code5 = `dcl-s wNombre varchar(50) inz(' ');`;
  const lines5 = createLineMetadata(code5);
  const r5 = blankLiteralRule.checkDocument!(lines5, config);
  assert.strictEqual(r5.length, 1, 'VAR-002 T5: VARCHAR with INZ(\' \') should flag');

  // Test 6: CHAR assignment wVar = '' -> SHOULD FLAG
  const code6 = `dcl-s wNom char(10) inz(*blanks);
wNom = '';`;
  const lines6 = createLineMetadata(code6);
  const r6 = blankLiteralRule.checkDocument!(lines6, config);
  assert.strictEqual(r6.length, 1, 'VAR-002 T6: CHAR assignment = \'\' should flag');

  // Test 7: VARCHAR assignment wVar = '' -> SHOULD FLAG
  const code7 = `dcl-s wNom varchar(10) inz(*blanks);
wNom = '';`;
  const lines7 = createLineMetadata(code7);
  const r7 = blankLiteralRule.checkDocument!(lines7, config);
  assert.strictEqual(r7.length, 1, 'VAR-002 T7: VARCHAR assignment = \'\' should flag');

  // Test 8: VARCHAR assignment wVar = *blanks -> SHOULD PASS
  const code8 = `dcl-s wNom varchar(10) inz(*blanks);
wNom = *blanks;`;
  const lines8 = createLineMetadata(code8);
  const r8 = blankLiteralRule.checkDocument!(lines8, config);
  assert.strictEqual(r8.length, 0, 'VAR-002 T8: VARCHAR assignment = *blanks should pass');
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

  console.log('    \x1b[32m✔ All nestingDepth tests passed\x1b[0m');
}

function runAllTests() {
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
    console.log('\n\x1b[32m✔ All tests passed successfully!\x1b[0m');
    process.exit(0);
  } catch (error) {
    console.error('\n\x1b[31m✘ Some tests failed:\x1b[0m');
    console.error(error);
    process.exit(1);
  }
}

runAllTests();
