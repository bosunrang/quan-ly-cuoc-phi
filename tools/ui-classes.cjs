'use strict';
const cssTree = require('css-tree');

// Chỉ tính selector đang áp dụng khai báo. Bỏ qua tên trong chú thích và giá trị chuỗi.
function collectClasses(css, classes) {
  const tree = cssTree.parse(css, { parseValue: false, parseCustomProperty: false });
  cssTree.walk(tree, {
    visit: 'Rule',
    enter(rule) {
      if (!cssTree.find(rule.block, (n) => n.type === 'Declaration')) return;
      cssTree.walk(rule.prelude, (node) => {
        if (node.type === 'ClassSelector') classes.add(node.name);
        if (
          node.type === 'AttributeSelector' &&
          node.name.name === 'class' &&
          ['=', '~='].includes(node.matcher)
        ) {
          for (const part of (node.value.value ?? node.value.name).split(/\s+/)) classes.add(part);
        }
      });
    },
  });
}

const unknown = '\0';
function combine(a, b, sep = '') {
  if (a.length * b.length > 128) return [unknown];
  return [...new Set(a.flatMap((left) => b.map((right) => left + sep + right)))];
}

// Tách riêng phần động chưa biết để không báo thiếu với tiền tố như "is-".
function classNames(node, bindings = new Map()) {
  function resolve(n, seen = new Set()) {
    if (!n) return [unknown];
    const expand = (x) => resolve(x, seen);
    if (n.type === 'StringLiteral') return [n.value];
    if (n.type === 'Identifier' && bindings.has(n.name) && !seen.has(n.name))
      return resolve(bindings.get(n.name), new Set([...seen, n.name]));
    if (n.type === 'ConditionalExpression')
      return [...expand(n.consequent), ...expand(n.alternate)];
    if (n.type === 'LogicalExpression')
      return n.operator === '&&'
        ? ['', ...expand(n.right)]
        : [...expand(n.left), ...expand(n.right)];
    if (n.type === 'TemplateLiteral')
      return n.expressions.reduce(
        (out, x, i) => combine(out, expand(x)).map((v) => v + n.quasis[i + 1].value.raw),
        [n.quasis[0].value.raw],
      );
    if (n.type === 'BinaryExpression' && n.operator === '+')
      return combine(expand(n.left), expand(n.right));
    if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression') {
      const { object, property } = n.callee;
      if (property.name === 'trim') return expand(object).map((x) => x.trim());
      if (property.name === 'join' && /^\s+$/.test(n.arguments[0]?.value ?? '')) {
        const list = object.callee?.property?.name === 'filter' ? object.callee.object : object;
        if (list.type === 'ArrayExpression') return list.elements.flatMap(expand);
      }
    }
    if (
      [
        'TSAsExpression',
        'TSSatisfiesExpression',
        'TSNonNullExpression',
        'ParenthesizedExpression',
      ].includes(n.type)
    )
      return expand(n.expression);
    return [unknown];
  }
  return new Set(
    resolve(node)
      .flatMap((s) => s.split(/\s+/))
      .filter((v) => v && !v.includes(unknown)),
  );
}
module.exports = { collectClasses, classNames };
