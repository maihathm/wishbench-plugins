const $ = (selector) => document.querySelector(selector);
function locale() {
  const lang = mynas.lang || 'en';
  if (lang.startsWith('vi')) return 'vi';
  return Object.hasOwn(messages, lang) ? lang : 'en';
}
function __(key) {
  const dict = messages[locale()];
  return dict && Object.hasOwn(dict, key) ? dict[key] : key;
}
function el(tag, text) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  return node;
}
function showStatus(text = '', error = false) {
  $('#status').textContent = text;
  $('#status').classList.toggle('error', error);
}
async function action(fn, control) {
  if (control) control.disabled = true;
  try { showStatus(); await fn(); } catch (e) { showStatus(__('Có lỗi khi xử lý') + ' · ' + __(e.message), true); }
  finally { if (control) control.disabled = false; }
}
function button(label, fn) {
  const b = el('button', label);
  b.type = 'button';
  b.onclick = () => action(fn, b);
  return b;
}
let nextField = 0;
function field(label, node) {
  const wrap = el('div'), caption = el('label', label);
  wrap.className = 'field';
  node.id = 'field-' + ++nextField;
  caption.htmlFor = node.id;
  wrap.append(caption, node);
  return wrap;
}
function card(title, detail, ...buttons) {
  const row = el('article');
  row.append(el('strong', title));
  if (detail) row.append(el('small', detail));
  if (buttons.length) { const group = el('div'); group.className = 'actions'; group.append(...buttons); row.append(group); }
  $('#results').append(row);
  return row;
}
function result(rows, empty) {
  $('#results').replaceChildren();
  if (!rows.length) $('#results').append(el('p', empty));
}
function source(file) {
  return button(__('Mở tệp'), () => mynas.go('#/files/' + hubComponent(file)));
}
function form(fields, label, submit) {
  const f = el('form');
  const b = el('button', label);
  f.append(...fields, b);
  f.onsubmit = e => { e.preventDefault(); action(submit, b); };
  return f;
}
function input(placeholder, type = 'text') {
  const n = el('input'); n.type = type; n.placeholder = placeholder; n.required = true;
  return n;
}
// The Hub bridge accepts a restricted set of characters in navigation hashes.
function hubComponent(value) {
  return encodeURIComponent(value).replace(/[!'()*~.]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}
function start(title, init) {
  document.documentElement.lang = locale();
  $('h1').textContent = __(title);
  document.title = __(title);
  action(init);
}
const get = (route) => mynas.api(route);
const post = (route, json) => mynas.api(route, { method: 'POST', json });
