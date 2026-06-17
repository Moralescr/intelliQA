require('../out/test/mockVscode');
const { requireInzRule } = require('../out/rules/requireInz');
const { isComment } = require('../out/helpers');

// Using \uFFFD to represent the replacement character/garbage character [?]
const code = `\uFFFD * Work-fields definitions
\uFFFD*-----------------------------------------------------------------
dcl-s vprm               char(1024);   // For file AUPXM
dcl-s vpmd               char(10);`;

const lines = code.split('\n').map((lineText, index) => {
  return {
    index,
    text: lineText,
    isComment: isComment(lineText, 'test.rpgle'),
    upperText: lineText.toUpperCase()
  };
});

console.log('Lines metadata:');
lines.forEach(l => console.log(l.index, 'isComment:', l.isComment, 'text:', JSON.stringify(l.text)));

const config = {
  get: (key, defaultValue) => defaultValue
};

const results = requireInzRule.checkDocument(lines, config, 'test.rpgle');
console.log('\nResults:', JSON.stringify(results, null, 2));
