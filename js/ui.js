// Utilidades de DOM seguras: todo texto entra por textContent (nunca innerHTML),
// así los datos importados o generados por IA no pueden inyectar HTML.
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'open' || k === 'selected') { if (v) el[k] = true; }
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  const add = (kid) => {
    if (kid == null || kid === false) return;
    if (Array.isArray(kid)) return kid.forEach(add);
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  };
  kids.forEach(add);
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

/** Modal genérico. `fields` = [{name,label,type,value,options,rows,hint}] */
export function modal({ title, fields = [], body, submitText = 'Guardar', cancelText = 'Cancelar', danger = false, onSubmit, wide = false }) {
  const root = $('#modal-root');
  const form = h('form', { class: 'modal-form', novalidate: true });
  const inputs = {};
  for (const f of fields) {
    let input;
    if (f.type === 'select') {
      input = h('select', { name: f.name }, f.options.map((o) => {
        const [val, lab] = Array.isArray(o) ? o : [o, o];
        return h('option', { value: val, selected: String(val) === String(f.value) }, lab);
      }));
    } else if (f.type === 'textarea') {
      input = h('textarea', { name: f.name, rows: f.rows || 4 });
      input.value = f.value ?? '';
    } else if (f.type === 'checkbox') {
      input = h('input', { type: 'checkbox', name: f.name, checked: !!f.value });
    } else {
      input = h('input', { type: f.type || 'text', name: f.name, value: f.value ?? '', min: f.min, max: f.max, step: f.step, placeholder: f.placeholder });
    }
    inputs[f.name] = input;
    form.append(h('label', { class: f.type === 'checkbox' ? 'field check' : 'field' },
      h('span', { class: 'lbl' }, f.label), input, f.hint && h('small', null, f.hint)));
  }
  if (body) form.append(body);
  const err = h('div', { class: 'form-error', role: 'alert' });
  const close = () => { clear(root); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  form.append(err, h('div', { class: 'modal-actions' },
    h('button', { type: 'button', class: 'btn', onclick: close }, cancelText),
    onSubmit && h('button', { type: 'submit', class: 'btn ' + (danger ? 'btn-danger' : 'btn-gold') }, submitText)));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const vals = {};
    for (const [n, el] of Object.entries(inputs)) vals[n] = el.type === 'checkbox' ? el.checked : el.value;
    try {
      const keep = onSubmit(vals, close);
      if (keep !== false) close();
    } catch (ex) { err.textContent = ex.message || String(ex); }
  });
  clear(root).append(h('div', { class: 'modal-backdrop', onclick: (e) => { if (e.target.classList.contains('modal-backdrop')) close(); } },
    h('div', { class: 'modal' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('h2', { class: 'modal-title' }, title), form)));
  const first = form.querySelector('input,textarea,select,button');
  first && first.focus();
  return { close, inputs };
}

export function toast(msg, kind = '') {
  const root = $('#toast-root');
  const t = h('div', { class: 'toast ' + kind, role: 'status' }, msg);
  root.append(t);
  setTimeout(() => t.classList.add('out'), 2600);
  setTimeout(() => t.remove(), 3100);
}

export function download(filename, text, mime = 'application/json') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: mime })), download: filename });
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

export const confirmBox = (title, text, okText, onOk, danger = true) =>
  modal({ title, body: h('p', { class: 'confirm-text' }, text), submitText: okText, danger, onSubmit: () => { onOk(); } });

/** Muestra el JSON para copiarlo y ofrece descarga. En entornos sin descargas (iframes) basta con copiar. */
export function exportModal(filename, text) {
  const ta = h('textarea', { class: 'json', rows: 12, readonly: true, 'aria-label': 'Respaldo en JSON' });
  ta.value = text;
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast('Copiado al portapapeles', 'good'); }
    catch { ta.select(); try { document.execCommand('copy'); toast('Copiado', 'good'); } catch { toast('Selecciona el texto y cópialo (Ctrl/Cmd+C)', 'warn'); } }
  };
  const body = h('div', { class: 'export-box' },
    h('p', { class: 'dim' }, `Copia este texto y guárdalo como ${filename}. Para restaurar usa «Pegar JSON» o «Importar».`), ta,
    h('div', { class: 'row-btns' },
      h('button', { type: 'button', class: 'btn btn-gold', onclick: copy }, 'Copiar'),
      h('button', { type: 'button', class: 'btn', onclick: () => download(filename, text) }, 'Descargar archivo')));
  return modal({ title: 'Exportar respaldo', body, wide: true, cancelText: 'Cerrar' });
}
