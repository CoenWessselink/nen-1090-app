import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const sourceRoot = path.resolve('src');
const catalog = JSON.parse(fs.readFileSync(path.join(sourceRoot, 'i18n/messages.json'), 'utf8'));
const references = {};
const dynamic = [];
const errors = [];
function files(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
    ? files(path.join(directory, entry.name))
    : /\.tsx?$/.test(entry.name) ? [path.join(directory, entry.name)] : []);
}
function placeholders(value) { return [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort().join(','); }
for (const [source, translations] of Object.entries(catalog)) {
  for (const language of ['nl', 'de', 'en']) {
    if (typeof translations[language] !== 'string' || !translations[language].trim()) errors.push(`${language}: missing translation for ${source}`);
    else if (placeholders(translations[language]) !== placeholders(source)) errors.push(`${language}: interpolation mismatch for ${source}`);
  }
}
for (const filename of files(sourceRoot)) {
  const relative = path.relative(sourceRoot, filename).replaceAll(path.sep, '/');
  if (relative.startsWith('i18n/') || relative === 'lib/frontend-english.ts') continue;
  const source = ts.createSourceFile(filename, fs.readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true);
  const names = new Set();
  for (const statement of source.statements) if (ts.isImportDeclaration(statement) && statement.moduleSpecifier.text === '@/i18n') {
    const bindings = statement.importClause?.namedBindings;
    if (bindings && ts.isNamedImports(bindings)) for (const item of bindings.elements) if ((item.propertyName?.text || item.name.text) === 't') names.add(item.name.text);
  }
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && names.has(node.expression.text)) {
      const location = `${relative}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}`;
      if (node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
        const key = node.arguments[0].text;
        (references[key] ||= []).push(location);
        if (!catalog[key]) errors.push(`${location}: missing source message ${key}`);
      } else dynamic.push(location);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
if (process.argv.includes('--write-inventory')) fs.writeFileSync(path.join(sourceRoot, 'i18n/source-catalog.json'), JSON.stringify({
  generatedBy: 'npm run test:i18n -- --write-inventory',
  note: 'Static source bindings. Dynamic calls are restricted to source-owned label collections and system messages; user content is never translated.',
  references,
  dynamicBindings: dynamic,
}, null, 2) + '\n');
if (errors.length) { for (const error of [...new Set(errors)]) console.error(error); process.exitCode = 1; }
else console.log(`Language catalog OK: ${Object.keys(catalog).length} complete NL/EN/DE messages; ${Object.keys(references).length} static source keys in ${new Set(Object.values(references).flat().map(ref => ref.split(':')[0])).size} source files; ${dynamic.length} source-owned dynamic label bindings.`);
