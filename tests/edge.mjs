import { newCase, newCheck, newStep } from '../extension/lib/model.js';

// Редкие действия и «злой» текст со страницы: этот код должен хотя бы компилироваться
const evil = 'a"b\\u0022 \\user */ \n } \' ${x}';
const target = (extra) => ({ kind: 'field', type: 'text', name: evil, context: '', field: evil, locator: { by: 'css', value: `[x=${JSON.stringify(evil)}]` },
  css: `div > [x=${JSON.stringify(evil)}]`, xpath: '', shadow: null, frame: [], ...extra });
const check = (kind, extra) => newCheck({ kind, name: evil, value: evil, target: target(), ...extra });
export const edge = { ...newCase(), title: evil, steps: [
  newStep({ action: 'fill', value: evil, target: target(), expected: ['message', 'text', 'value', 'checked', 'unchecked', 'dialog', 'visible', 'manual'].map((k) => check(k)) }),
  newStep({ action: 'fill', value: '7', target: target({ type: 'range', frame: ['iframe', evil] }) }),
  ...['Control+Shift+KeyK', 'Control++', 'F5', '?', '"', 'MediaPlay'].map((value) => newStep({ action: 'press', value, target: null })),
  newStep({ action: 'click', modifiers: ['Control', 'Shift'], target: target() }),
  newStep({ action: 'click', target: target() }), newStep({ action: 'upload', values: ['a.txt', evil], target: target({ type: 'file' }) }),
  newStep({ action: 'upload', values: [], target: target() }), newStep({ action: 'rightclick', target: target() }),
  newStep({ action: 'uncheck', target: target({ type: 'checkbox', locator: { by: 'css', value: 'label' } }) }),
  newStep({ action: 'select', values: [], target: target({ type: 'select-multiple' }) }),
  newStep({ action: 'reload' }), newStep({ action: 'history', url: 'http://x/' }), newStep({ action: 'manual', text: evil }),
] };
