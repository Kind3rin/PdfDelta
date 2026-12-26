import { icon } from './icons.mjs';

export function createMergePanel(workspace) {
  const panel = document.createElement('details');
  panel.className = 'merge-order';
  panel.id = 'wsMerge';
  panel.hidden = true;
  panel.innerHTML = '<summary>Ordine dei PDF</summary><ol></ol><button id="mergeCompare">' +
    icon('compare') + 'Confronta i due PDF</button>';
  const list = panel.querySelector('ol');
  const compare = panel.querySelector('#mergeCompare');
  compare.onclick = () => workspace.compareFiles(compare, 'slider');
  let signature;

  function update(visible) {
    if (panel.hidden && visible) panel.open = true;
    panel.hidden = !visible;
    const blocks = visible ? workspace.blocks() : [];
    const key = JSON.stringify(blocks);
    if (signature === key) return;
    signature = key;
    compare.hidden = !visible || workspace.getFiles().length !== 2;
    list.replaceChildren(...blocks.map(({ name, index, length }, position) => {
      const row = document.createElement('li');
      row.innerHTML = '<b></b><div><span></span><small></small></div>';
      row.firstChild.textContent = position + 1;
      const title = row.querySelector('span');
      title.textContent = title.title = name;
      row.querySelector('small').textContent = length === 1 ? 'Pagina ' + (index + 1) : 'Pagine ' + (index + 1) + '–' + (index + length);
      for (const step of [-1, 1]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.innerHTML = icon('down');
        button.dataset.move = String(step);
        button.title = (step < 0 ? 'Sposta su' : 'Sposta giù') + ' · ' + (position + 1) + ' · ' + name;
        button.setAttribute('aria-label', button.title);
        button.disabled = !blocks[position + step];
        button.onclick = () => {
          const next = workspace.moveBlock(position, step);
          const target = list.children[next];
          if (!target) return;
          (target.querySelector('[data-move="' + step + '"]:enabled') || target.querySelector('button:enabled'))?.focus();
        };
        row.append(button);
      }
      return row;
    }));
  }
  window.addEventListener('pdfdelta-pages', () => { if (!panel.hidden) update(true); });
  return { panel, update };
}
