// Small helpers for building the page.

/** el('button.big', { onclick }, 'Play') */
export function el(spec, props = {}, ...children) {
  const [tag, ...classes] = spec.split('.');
  const node = document.createElement(tag || 'div');
  if (classes.length) node.className = classes.join(' ');
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on') || key in node) node[key] = value; else node.setAttribute(key, value);
  }
  node.append(...children.flat(2).filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export function segmented(options, value, onpick) {
  const box = el('div.seg', { role: 'group' });
  for (const [key, label] of options) {
    box.append(el('button', {
      type: 'button', 'aria-pressed': String(key === value),
      onclick: () => {
        for (const b of box.children) b.setAttribute('aria-pressed', 'false');
        box.children[options.findIndex((o) => o[0] === key)].setAttribute('aria-pressed', 'true');
        onpick(key);
      },
    }, label));
  }
  return box;
}
