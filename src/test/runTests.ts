import './mockVscode';
import * as assert from 'assert';
import { requireInzRule } from '../rules/requireInz';
import { magicNumbersRule } from '../rules/magicNumbers';
import { fileUsageRule } from '../rules/fileUsage';
import { ctlOptAzRule } from '../rules/ctlOptAz';
import { requireFreeRule } from '../rules/requireFree';
import { namingConventionsRule } from '../rules/namingConventions';
import { nullableFieldsRule } from '../rules/nullableFields';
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

function testMagicNumbers() {
  console.log('  Running magicNumbers (NUM-001) tests...');
  const config = createMockConfig();

  // Test Case 1: Constants / declarations should be allowed
  {
    const code = `dcl-c MY_CONST 500;`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => magicNumbersRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Constants should not trigger magic number errors');
  }

  // Test Case 2: Standard assignments with numbers >= 100 -> should fail
  {
    const code = `x = 500;`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => magicNumbersRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 1, 'Assignments with >= 100 should trigger magic number warning');
    assert.strictEqual(results[0].rule, 'NUM-001');
  }

  // Test Case 3: Numbers inside string literals -> should pass
  {
    const code = `msg = 'Error 500 occurred';`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => magicNumbersRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Numbers in string literals should be ignored');
  }

  // Test Case 4: Small numbers < 100 -> should pass (since regex is \b\d{3,}\b)
  {
    const code = `x = 42;`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => magicNumbersRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Small numbers < 100 should not trigger magic number errors');
  }

  // Test Case 5: DCL-S declaration with dimensions -> should pass
  {
    const code = `dcl-s myVar char(500);`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => magicNumbersRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'DCL-S declarations should not trigger magic numbers');
  }

  // Test Case 6: Numbers used in multiplication/division calculations -> should pass
  {
    const code = `variable1 = variable1 * 100;
                  variable2 = variable2 / 1000;`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => magicNumbersRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Numbers in multiplication or division calculations should not trigger magic numbers');
  }

  // Test Case 7: Numbers used in addition/subtraction calculations -> should pass
  {
    const code = `variable1 = variable1 + 500;
                  variable2 = 1000 - variable2;`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => magicNumbersRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Numbers in addition or subtraction calculations should not trigger magic numbers');
  }

  // Test Case 8: Numbers used in comparisons like <, >, <=, >= -> should pass
  {
    const code = `if variable1 <= 500;
                  endif;
                  if variable2 >= 1000;
                  endif;
                  if variable3 < 200;
                  endif;`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => magicNumbersRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Numbers in comparisons should not trigger magic numbers');
  }

  // Test Case 9: Numbers assigned directly with = -> should fail
  {
    const code = `variable1 = 500;`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => magicNumbersRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 1, 'Numbers assigned directly with = should trigger magic numbers');
    assert.strictEqual(results[0].rule, 'NUM-001');
  }

  // Test Case 10: Numbers assigned directly with = in a .dspf file -> should pass
  {
    const code = `variable1 = 500;`;
    const lines = createLineMetadata(code, 'test.dspf');
    const results = lines.flatMap(line => magicNumbersRule.checkLine!(line, config, 'test.dspf'));
    assert.strictEqual(results.length, 0, 'DSPF files should not trigger magic numbers');
  }

  // Test Case 11: Numbers assigned directly with = in a .prtf file -> should pass
  {
    const code = `variable1 = 500;`;
    const lines = createLineMetadata(code, 'test.prtf');
    const results = lines.flatMap(line => magicNumbersRule.checkLine!(line, config, 'test.prtf'));
    assert.strictEqual(results.length, 0, 'PRTF files should not trigger magic numbers');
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

function testNullableFields() {
  console.log('  Running nullableFields (NULL-001) tests...');
  const config = createMockConfig();

  // Test Case 1: ALWNULL with %NULLIND -> should pass
  {
    const code = `
      // ALWNULL is defined
      if not %nullind(myField);
        x = 1;
      endif;
    `;
    const lines = createLineMetadata(code);
    const results = nullableFieldsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass when ALWNULL program uses %NULLIND');
  }

  // Test Case 2: ALWNULL without null indicator check -> should fail
  {
    const code = `
      // ALWNULL is defined
      x = myField;
    `;
    const lines = createLineMetadata(code);
    const results = nullableFieldsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should fail when program uses ALWNULL but no null validation');
    assert.strictEqual(results[0].rule, 'NULL-001');
  }

  // Test Case 3: ALWNULL with SQL_NULL -> should pass
  {
    const code = `
      // ALWNULL
      if myField = SQL_NULL;
        x = 0;
      endif;
    `;
    const lines = createLineMetadata(code);
    const results = nullableFieldsRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass when ALWNULL program uses SQL_NULL');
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
}

function runAllTests() {
  console.log('Starting unit tests for IntelliQA rules...');
  try {
    testIsComment();
    testRequireInz();
    testMagicNumbers();
    testFileUsage();
    testCtlOptAz();
    testRequireFree();
    testNamingConventions();
    testNullableFields();
    testIndicatorLiteral();
    testCopyLibrary();
    testSqlInjection();
    testSelectAsterisk();
    testBifAssignment();
    testUnusedDefinitions();
    testUnusedSubroutines();
    testDeprecatedOpcodes();
    testNoKds();
    testCopyrightComment();
    testExporter();
    console.log('\n\x1b[32m✔ All tests passed successfully!\x1b[0m');
    process.exit(0);
  } catch (error) {
    console.error('\n\x1b[31m✘ Some tests failed:\x1b[0m');
    console.error(error);
    process.exit(1);
  }
}

runAllTests();
