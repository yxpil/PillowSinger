/* PillowSinger · SVG 图标助手（图标 sprite 在 index.html 中定义） */
const Icons = (() => {
  function ic(name, size) {
    const st = size ? ` style="width:${size}px;height:${size}px"` : '';
    return `<svg class="ic"${st} aria-hidden="true"><use href="#i-${name}"/></svg>`;
  }
  function hydrate(root) {
    (root || document).querySelectorAll('[data-ic]').forEach((el) => { el.innerHTML = ic(el.dataset.ic); });
  }
  return { ic, hydrate };
})();
window.Icons = Icons;
