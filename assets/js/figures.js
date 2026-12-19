// Without JavaScript, every configuration stays visible with its own data table.
for (const figure of document.querySelectorAll('[data-benchmark]')) {
  const select = figure.querySelector('select');
  if (!select) continue;
  const panels = figure.querySelectorAll('.benchmark-case');
  function showCase() {
    const open = figure.querySelector('.benchmark-case:not([hidden]) details')?.open;
    panels.forEach((panel, index) => {
      panel.hidden = index !== select.selectedIndex;
      panel.querySelector('details').open = !panel.hidden && open;
    });
  }
  figure.classList.add('has-picker');
  select.closest('.benchmark-picker').hidden = false;
  // Some browsers also match :focus-visible on a pointer-opened native menu.
  select.addEventListener('pointerdown', () => select.setAttribute('data-pointer', ''));
  for (const event of ['keydown', 'blur']) {
    select.addEventListener(event, () => select.removeAttribute('data-pointer'));
  }
  select.addEventListener('change', showCase);
  window.addEventListener('pageshow', showCase);
  showCase();
}
