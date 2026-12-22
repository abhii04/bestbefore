/** Reads a JUnit XML report or a Jest-style JSON report into a Map of test name to result. */
export function parseReport(text) {
  return text.trimStart().startsWith('{') ? parseJson(JSON.parse(text)) : parseJunit(text);
}

function parseJson(report) {
  const results = new Map();
  for (const file of report.testResults) {
    for (const test of file.assertionResults) {
      const name = [...test.ancestorTitles, test.title].join(' > ');
      const status = { passed: 'passed', failed: 'failed' }[test.status] ?? 'skipped';
      add(results, name, status, test.failureMessages?.[0]);
    }
  }
  return results;
}

const XML_TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;

function parseJunit(xml) {
  const results = new Map();
  const suites = [];
  let test;
  for (const [, closing, tag, attributeText, selfClosing] of xml.matchAll(XML_TOKEN)) {
    if (!tag) continue;
    const attributes = closing ? {} : parseAttributes(attributeText);
    if (tag === 'testsuite') {
      if (closing) suites.pop();
      else if (!selfClosing) suites.push(attributes.name);
    } else if (tag === 'testcase' && !closing) {
      const group = attributes.classname && attributes.classname !== 'test' ? [attributes.classname] : suites;
      test = { name: [...group, attributes.name].filter(Boolean).join(' > '), status: 'passed' };
    } else if ((tag === 'failure' || tag === 'error') && !closing && test) {
      test.status = 'failed';
      test.message ??= attributes.message;
    } else if (tag === 'skipped' && test) {
      test.status = 'skipped';
    }
    if (tag === 'testcase' && (closing || selfClosing)) {
      add(results, test.name, test.status, test.message);
      test = undefined;
    }
  }
  return results;
}

/** Tests that share a name are merged: one failure fails the name. */
function add(results, name, status, message) {
  if (results.get(name)?.status !== 'failed') results.set(name, { status, message: firstLine(message) });
}

const firstLine = (text) => stripAnsi(text ?? '').split(/\r?\n/).find((line) => line.trim())?.trim();
const stripAnsi = (text) => text.replace(/\u001b\[[\d;]*m/g, '');

function parseAttributes(text) {
  const pairs = text.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g);
  return Object.fromEntries([...pairs].map(([, key, double, single]) => [key, unescapeXml(double ?? single)]));
}

const ENTITIES = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };

function unescapeXml(text) {
  return text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (entity, hex, decimal, name) => {
    if (name) return ENTITIES[name] ?? entity;
    return String.fromCodePoint(hex ? parseInt(hex, 16) : Number(decimal));
  });
}
