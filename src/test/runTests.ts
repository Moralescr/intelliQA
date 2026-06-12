import './mockVscode';
import * as assert from 'assert';
import { requireInzRule } from '../rules/requireInz';
import { magicNumbersRule } from '../rules/magicNumbers';
import { fileUsageRule } from '../rules/fileUsage';
import { ctlOptAzRule } from '../rules/ctlOptAz';
import { requireFreeRule } from '../rules/requireFree';
import { sqlDateFunctionsRule } from '../rules/sqlDateFunctions';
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
import { isComment } from '../helpers';
import { LineMetadata } from '../types';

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
}

function testCtlOptAz() {
  console.log('  Running ctlOptAz (CTL-001) tests...');
  const config = createMockConfig();

  // Test Case 1: Skip CLLE files
  {
    const code = ``;
    const lines = createLineMetadata(code);
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.clle');
    assert.strictEqual(results.length, 0, 'Should skip analysis for .clle files');
  }

  // Test Case 2: Missing CTL-OPT declaration -> should fail
  {
    const code = `dcl-s myVar int(10);`;
    const lines = createLineMetadata(code);
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should find 1 error for missing CTL-OPT');
    assert.strictEqual(results[0].rule, 'CTL-001');
  }

  // Test Case 3: CTL-OPT with all parameters but missing comment block -> should fail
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
    assert.strictEqual(results.length, 1, 'Should find 1 error for missing copyright comment block');
    assert.strictEqual(results[0].rule, 'CTL-001');
  }

  // Test Case 4: CTL-OPT with all parameters and valid comment block starting and ending with * -> should pass
  {
    const code = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*nodebugio)
        datfmt(*iso)
        actgrp(*caller)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
      *----------------------------------------------------------------*
      * AZ7 - Copyright CLAI Payments Technologies.(C) Since 2026.      *
      *----------------------------------------------------------------*
    `;
    const lines = createLineMetadata(code);
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass when valid copyright comment block starting and ending with * is present');
  }

  // Test Case 5: CTL-OPT with all parameters and valid comment block starting and ending with // -> should pass
  {
    const code = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*nodebugio)
        datfmt(*iso)
        actgrp(*caller)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
      //-----------------------------------------------------------------//
      // EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 2026.      //
      //-----------------------------------------------------------------//
    `;
    const lines = createLineMetadata(code);
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass when valid copyright comment block starting and ending with // is present');
  }

  // Test Case 6: CTL-OPT with all parameters and valid comment block starting with /* and ending with */ -> should pass
  {
    const code = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*nodebugio)
        datfmt(*iso)
        actgrp(*caller)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
      /*----------------------------------------------------------------*/
      /* PAYTESTER - Copyright CLAI Payments Technologies.(C) Since 2026.      */
      /*----------------------------------------------------------------*/
    `;
    const lines = createLineMetadata(code);
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass when valid copyright comment block starting with /* and ending with */ is present');
  }

  // Test Case 7: CTL-OPT with all parameters and invalid product name in comment -> should fail
  {
    const code = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*nodebugio)
        datfmt(*iso)
        actgrp(*caller)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
      *----------------------------------------------------------------*
      * INVALID - Copyright CLAI Payments Technologies.(C) Since 2026.  *
      *----------------------------------------------------------------*
    `;
    const lines = createLineMetadata(code);
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should find 1 error for invalid product name in copyright comment');
    assert.strictEqual(results[0].rule, 'CTL-001');
    assert.ok(results[0].message.includes('debe iniciar con un producto válido'), 'Message should indicate invalid product name');
  }

  // Test Case 8: CTL-OPT with all parameters and fixed-format sequence numbers in double-ended comments -> should pass
  {
    const code = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*nodebugio)
        datfmt(*iso)
        actgrp(*caller)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
000100*----------------------------------------------------------------*
000200* AZ7 - Copyright CLAI Payments Technologies.(C) Since 2026.      *
000300*----------------------------------------------------------------*
    `;
    const lines = createLineMetadata(code);
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 0, 'Should pass when valid copyright comment block uses fixed-form sequence numbers and trailing delimiters');
  }

  // Test Case 9: CTL-OPT with CLAI PAYMENTS (missing Technologies) -> should fail
  {
    const code = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*nodebugio)
        datfmt(*iso)
        actgrp(*caller)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
      *----------------------------------------------------------------*
      * AZ7 - Copyright CLAI PAYMENTS.(C) Since 2026.                  *
      *----------------------------------------------------------------*
    `;
    const lines = createLineMetadata(code);
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should find 1 error for missing Technologies');
    assert.strictEqual(results[0].rule, 'CTL-001');
    assert.ok(results[0].message.includes('falta especificar la denominación completa "CLAI Payments Technologies"'), 'Message should indicate missing Technologies');
  }

  // Test Case 10: CTL-OPT with only CLAI -> should fail
  {
    const code = `
      CTL-OPT
        dftactgrp(*no)
        alwnull(*usrctl)
        option(*nodebugio)
        datfmt(*iso)
        actgrp(*caller)
        copyright('EVERYCARD - Copyright CLAI Payments Technologies.(C) Since 1993.');
      *----------------------------------------------------------------*
      * AZ7 - Copyright CLAI.(C) Since 2026.                           *
      *----------------------------------------------------------------*
    `;
    const lines = createLineMetadata(code);
    const results = ctlOptAzRule.checkDocument!(lines, config, 'test.rpgle');
    assert.strictEqual(results.length, 1, 'Should find 1 error for only CLAI');
    assert.strictEqual(results[0].rule, 'CTL-001');
    assert.ok(results[0].message.includes('falta especificar la denominación completa "CLAI Payments Technologies"'), 'Message should indicate missing Payments Technologies');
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

function testSqlDateFunctions() {
  console.log('  Running sqlDateFunctions (DATE-003) tests...');
  const config = createMockConfig();

  // Test Case 1: CHAR() over date column inside EXEC SQL -> should fail
  {
    const code = `
      exec sql
        select * from transacciones where char(fec_trans) = '2026-06-01';
      end-exec;
    `;
    const lines = createLineMetadata(code);
    const results = sqlDateFunctionsRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 1, 'Should find 1 error for CHAR on date column in SQL');
    assert.strictEqual(results[0].rule, 'DATE-003');
  }

  // Test Case 2: Date comparison without CHAR inside EXEC SQL -> should pass
  {
    const code = `
      exec sql
        select * from transacciones where fec_trans = date('2026-06-01');
      end-exec;
    `;
    const lines = createLineMetadata(code);
    const results = sqlDateFunctionsRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'Should pass when not using CHAR conversion on date columns');
  }

  // Test Case 3: CHAR() over date column outside EXEC SQL -> should pass
  {
    const code = `
      char(fec_trans);
    `;
    const lines = createLineMetadata(code);
    const results = sqlDateFunctionsRule.checkDocument!(lines, config, 'test.sqlrpgle');
    assert.strictEqual(results.length, 0, 'Should ignore CHAR conversion outside of SQL blocks');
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

  // Test Case 3: direct use in logic -> should pass
  {
    const code = `if %equal(myFile);`;
    const lines = createLineMetadata(code);
    const results = lines.flatMap(line => bifAssignmentRule.checkLine!(line, config, 'test.rpgle'));
    assert.strictEqual(results.length, 0, 'Should pass when %equal is used inside control structure directly');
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

function runAllTests() {
  console.log('Starting unit tests for IntelliQA rules...');
  try {
    testRequireInz();
    testMagicNumbers();
    testFileUsage();
    testCtlOptAz();
    testRequireFree();
    testSqlDateFunctions();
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
    console.log('\n\x1b[32m✔ All tests passed successfully!\x1b[0m');
    process.exit(0);
  } catch (error) {
    console.error('\n\x1b[31m✘ Some tests failed:\x1b[0m');
    console.error(error);
    process.exit(1);
  }
}

runAllTests();
