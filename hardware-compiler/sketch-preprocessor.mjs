// Arduino sketches are C++ with Arduino.h and ordinary forward declarations.
// This scanner deliberately leaves complex C++ constructs to the real compiler
// instead of guessing declarations that could change an otherwise valid sketch.

const identifier = value => /^[A-Za-z_$\u0080-\uffff][\w$\u0080-\uffff]*$/.test(value);
const notNames = new Set(['alignas', 'asm', 'auto', 'bool', 'break', 'case', 'catch', 'char', 'class', 'const',
  'constexpr', 'continue', 'decltype', 'default', 'delete', 'do', 'double', 'else', 'enum', 'explicit', 'extern',
  'false', 'float', 'for', 'friend', 'goto', 'if', 'inline', 'int', 'long', 'mutable', 'namespace', 'new', 'noexcept',
  'nullptr', 'operator', 'private', 'protected', 'public', 'register', 'return', 'short', 'signed', 'sizeof', 'static',
  'struct', 'switch', 'template', 'this', 'thread_local', 'throw', 'true', 'try', 'typedef', 'typename', 'union',
  'unsigned', 'using', 'virtual', 'void', 'volatile', 'wchar_t', 'while']);

const lineAt = (source, offset) => 1 + (source.slice(0, offset).match(/\n/g)?.length || 0);
const keyOf = tokens => tokens.map(token => token.value).join(' ');

function scan(source) {
  const tokens = [], directives = [];
  let at = 0, lineHasToken = false, conditionalDepth = 0;
  while (at < source.length) {
    const start = at, char = source[at];
    if (/\s/.test(char)) { if (char === '\n') lineHasToken = false; at++; continue; }
    if (source.startsWith('//', at)) {
      at += 2;
      while (at < source.length && source[at] !== '\n') {
        if (source[at] === '\\' && source[at + 1] === '\n') at += 2;
        else if (source[at] === '\\' && source.slice(at + 1, at + 3) === '\r\n') at += 3;
        else at++;
      }
      continue;
    }
    if (source.startsWith('/*', at)) {
      const end = source.indexOf('*/', at + 2);
      at = end < 0 ? source.length : end + 2;
      if (source.slice(start, at).includes('\n')) lineHasToken = false;
      continue;
    }
    const marker = source.startsWith('%:', at) ? 2 : char === '#' ? 1 : 0;
    if (marker && !lineHasToken) {
      at += marker;
      while (at < source.length) {
        if (source[at] === '\\' && source[at + 1] === '\n') { at += 2; continue; }
        if (source[at] === '\\' && source.slice(at + 1, at + 3) === '\r\n') { at += 3; continue; }
        if (source[at] === '\n') break;
        at++;
      }
      const text = source.slice(start + marker, at).replace(/\\\r?\n/g, '').replace(/\/\*[\s\S]*?\*\//g, ' ');
      const name = text.match(/^\s*([A-Za-z_]+|\d+)/)?.[1] || '';
      const macro = ['define', 'undef'].includes(name) ? text.match(/^\s*[A-Za-z_]+\s+([A-Za-z_$][\w$]*)/)?.[1] : undefined;
      directives.push({name, start, ...(macro ? {macro} : {})});
      if (['if', 'ifdef', 'ifndef'].includes(name)) conditionalDepth++;
      else if (name === 'endif') conditionalDepth = Math.max(0, conditionalDepth - 1);
      continue;
    }
    const raw = source.slice(at).match(/^(?:u8|u|U|L)?R"([^ ()\\\t\r\n]{0,16})\(/);
    if (raw) {
      const ending = ')' + raw[1] + '"', end = source.indexOf(ending, at + raw[0].length);
      at = end < 0 ? source.length : end + ending.length;
      tokens.push({value: source.slice(start, at), start, end: at, conditionalDepth, literal: true});
      lineHasToken = true; continue;
    }
    const quoted = source.slice(at).match(/^(?:u8|u|U|L)?["']/);
    if (quoted) {
      const quote = quoted[0].at(-1); at += quoted[0].length;
      while (at < source.length) {
        if (source[at] === '\\') { at += Math.min(2, source.length - at); continue; }
        if (source[at++] === quote) break;
      }
      tokens.push({value: source.slice(start, at), start, end: at, conditionalDepth, literal: true});
      lineHasToken = true; continue;
    }
    if (/[A-Za-z_$\u0080-\uffff]/.test(char)) {
      at++;
      while (at < source.length && /[\w$\u0080-\uffff]/.test(source[at])) at++;
    } else if (/\d/.test(char) || char === '.' && /\d/.test(source[at + 1] || '')) {
      at++;
      while (at < source.length && (/[\w.']/.test(source[at]) || /[+-]/.test(source[at]) && /[eEpP]/.test(source[at - 1]))) at++;
    } else {
      const operator = ['->*', '<<=', '>>=', '<=>', '...', '::', '->', '.*', '++', '--', '+=', '-=', '*=', '/=', '%=',
        '&=', '|=', '^=', '&&', '||', '[[', ']]', '<=', '>=', '==', '!=', '<<', '>>', '##'].find(value => source.startsWith(value, at));
      at += operator?.length || 1;
    }
    tokens.push({value: source.slice(start, at), start, end: at, conditionalDepth}); lineHasToken = true;
  }
  return {tokens, directives};
}

function matching(tokens, open, left = '(', right = ')') {
  let depth = 0;
  for (let index = open; index < tokens.length; index++) {
    if (tokens[index].value === left) depth++;
    else if (tokens[index].value === right && --depth === 0) return index;
  }
  return -1;
}

function functionSignature(tokens) {
  if (!tokens.length) return null;
  const values = tokens.map(token => token.value);
  // Expressions, aliases, templates and class/namespace bodies are not ordinary
  // function declarations. Their text is never rewritten.
  if (values.includes('=') && values.indexOf('=') < values.indexOf('(')) return null;
  if (['namespace', 'typedef', 'using'].includes(values[0])) return null;
  if (values[0] === 'template') return {unsupported: 'template definition'};
  const open = values.indexOf('(');
  if (open < 1) return null;
  const name = values[open - 1];
  if (!identifier(name) || notNames.has(name)) return {unsupported: 'complex function declarator'};
  const close = matching(tokens, open);
  if (close < 0) return {unsupported: 'unbalanced function declarator'};
  const prefix = values.slice(0, open - 1), suffix = values.slice(close + 1);
  if (!prefix.length || prefix.at(-1) === '::' || prefix.includes('operator') || values.includes('operator'))
    return {unsupported: 'member, constructor or operator definition'};
  if (prefix.some(value => ['(', ')', '[', ']', '[[', ']]', '=', ';', '{', '}'].includes(value)))
    return {unsupported: 'complex return type or attribute'};
  if (prefix.includes('class') || prefix.includes('union')) return null;
  if (values.slice(open + 1, close).includes('=')) return {unsupported: 'default function arguments'};
  if (suffix.length && !['noexcept', 'throw', '->'].includes(suffix[0]))
    return {unsupported: 'complex function suffix'};
  if (prefix.includes('auto') && !suffix.includes('->')) return {unsupported: 'deduced return type'};
  if (tokens.some(token => token.conditionalDepth)) return {unsupported: 'conditional function definition'};
  return {name, key: keyOf(tokens), tokens};
}

function declaredTypes(tokens) {
  const values = tokens.map(token => token.value), names = [];
  if (values[0] === 'using' && identifier(values[1] || '') && values[2] === '=') names.push(values[1]);
  if (values[0] === 'namespace' && identifier(values[1] || '')) names.push(values[1]);
  for (let index = 0; index < values.length; index++) {
    if (!['struct', 'class', 'enum', 'union'].includes(values[index])) continue;
    const name = values[index + (['class', 'struct'].includes(values[index + 1]) ? 2 : 1)];
    if (identifier(name || '') && !notNames.has(name)) names.push(name);
  }
  if (values[0] === 'typedef') {
    const pointer = values.findIndex((value, index) => value === '*' && values[index - 1] === '(' && identifier(values[index + 1] || ''));
    const name = pointer >= 0 ? values[pointer + 1] : [...values].reverse().find(value => identifier(value) && !notNames.has(value));
    if (name) names.push(name);
  }
  return names;
}

/**
 * Add Arduino.h and conservative declarations without replacing original text.
 * `unsupported` records constructs for which automatic prototypes are omitted;
 * they may still compile normally when the sketch supplies its own declarations.
 */
export function prepareSketch(source, {filename = 'sketch.ino', includeArduino = true} = {}) {
  if (typeof source !== 'string') throw new TypeError('Sketch source must be text');
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(filename)) throw new TypeError('Invalid sketch filename');
  source = source.replace(/^\uFEFF/, '');
  const {tokens, directives} = scan(source), definitions = [], declarations = new Set(), types = [], bindings = [], imports = [], unsupported = [];
  const report = (reason, token, name) => unsupported.push({reason, line: lineAt(source, token?.start || 0), ...(name ? {name} : {})});
  let statement = 0, parens = 0, brackets = 0;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index], value = token.value;
    if (value === '(') parens++;
    else if (value === ')') parens = Math.max(0, parens - 1);
    else if (value === '[' || value === '[[') brackets++;
    else if (value === ']' || value === ']]') brackets = Math.max(0, brackets - 1);
    else if (value === '{') {
      const end = matching(tokens, index, '{', '}');
      if (end < 0) { report('unbalanced source braces', token); break; }
      if (!parens && !brackets) {
        const head = tokens.slice(statement, index), signature = functionSignature(head);
        if (signature?.name) {
          definitions.push({...signature, start: head[0].start, end: token.start}); statement = end + 1;
        } else {
          if (signature?.unsupported) { report(signature.unsupported, head[0]); statement = end + 1; }
          for (const name of declaredTypes(head)) types.push({name, start: head[0].start});
          if (head[0]?.value === 'namespace' || head[0]?.value === 'extern' && head[1]?.literal) {
            report('functions inside a namespace or linkage block', head[0]); statement = end + 1;
          }
        }
      }
      index = end;
    } else if (value === ';' && !parens && !brackets) {
      const head = tokens.slice(statement, index), signature = functionSignature(head);
      if (signature?.name) declarations.add(signature.key);
      for (const name of declaredTypes(head)) types.push({name, start: head[0]?.start || 0});
      if (head.length) {
        // A later constant/variable declaration may be used in an array extent
        // or noexcept expression. Conservatively avoid moving that dependency.
        const stop = head.findIndex(item => ['=', '{'].includes(item.value));
        for (const item of stop < 0 ? head : head.slice(0, stop))
          if (!item.literal && identifier(item.value) && !notNames.has(item.value)) bindings.push({name: item.value, start: head[0].start});
        if (head[0].value === 'using' && head[1]?.value === 'namespace') imports.push(head[0].start);
      }
      statement = index + 1;
    }
  }
  const prefix = (includeArduino ? '#include <Arduino.h>\n' : '') + `#line 1 "${filename}"\n`;
  const prototypes = [], seen = new Set(declarations);
  // Never move declarations out of conditional regions or override an explicit
  // #line mapping. Complex C++ remains intact and is handled by the compiler.
  if (directives.some(item => item.name === 'line' || /^\d+$/.test(item.name))) {
    report('explicit line directives', {start: directives.find(item => item.name === 'line' || /^\d+$/.test(item.name)).start});
    return {source: prefix + source, prototypes, unsupported};
  }
  const insertion = definitions[0]?.start;
  if (insertion === undefined) return {source: prefix + source, prototypes, unsupported};
  for (const definition of definitions) {
    if (seen.has(definition.key)) continue;
    const laterType = types.find(type => type.start >= insertion && definition.tokens.some(token => token.value === type.name));
    if (laterType) { report(`type ${laterType.name} is declared after the insertion point`, {start: definition.start}, definition.name); continue; }
    const macro = directives.find(item => item.macro && item.start >= insertion && item.start < definition.start && definition.tokens.some(token => token.value === item.macro));
    if (macro) { report(`macro ${macro.macro} changes after the insertion point`, {start: definition.start}, definition.name); continue; }
    const lateInclude = directives.some(item => item.name === 'include' && item.start >= insertion && item.start < definition.start);
    if (lateInclude || imports.some(start => start >= insertion && start < definition.start)) {
      report('include or namespace import after the insertion point', {start: definition.start}, definition.name); continue;
    }
    const binding = bindings.find(item => item.start >= insertion && item.start < definition.start && definition.tokens.some(token => token.value === item.name));
    if (binding) { report(`later declaration may change the binding of ${binding.name}`, {start: definition.start}, definition.name); continue; }
    // Joining complete C++ tokens removes comments safely, including a trailing
    // // comment which would otherwise swallow the generated semicolon.
    const declaration = definition.key + ';';
    prototypes.push(declaration); seen.add(definition.key);
  }
  if (!prototypes.length) return {source: prefix + source, prototypes, unsupported};
  const columnPadding = source.slice(source.lastIndexOf('\n', insertion - 1) + 1, insertion).replace(/[^\t ]/g, ' ');
  return {source: prefix + source.slice(0, insertion) + '\n' + prototypes.join('\n') +
    `\n#line ${lineAt(source, insertion)} "${filename}"\n` + columnPadding + source.slice(insertion), prototypes, unsupported};
}

export const preprocessSketch = (source, options) => prepareSketch(source, options).source;
