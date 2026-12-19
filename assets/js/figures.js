// Without JavaScript all configurations and their data tables remain available.
document.querySelectorAll('[data-benchmark]').forEach((figure, id) => {
  const picker = figure.querySelector('.benchmark-picker');
  if (!picker) return;
  const trigger = picker.querySelector('.benchmark-trigger');
  const current = trigger.querySelector('[data-current]');
  const list = picker.querySelector('[role="listbox"]');
  const options = Array.from(list.querySelectorAll('[role="option"]'));
  const panels = figure.querySelectorAll('.benchmark-case');
  let selected = 0;

  list.id = 'benchmark-options-' + id;
  trigger.setAttribute('aria-controls', list.id);

  function choose(index) {
    const expanded = panels[selected].querySelector('details').open;
    selected = index;
    current.textContent = options[index].textContent;
    panels.forEach((panel, i) => {
      options[i].setAttribute('aria-selected', i === index);
      panel.hidden = i !== index;
      panel.querySelector('details').open = !panel.hidden && expanded;
    });
  }

  function close(restoreFocus = false) {
    if (list.hidden) return;
    list.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus({ preventScroll: true });
  }

  function open() {
    list.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    // Keep the label in view even if the picker is near the viewport bottom.
    list.scrollIntoView({ block: 'nearest' });
    options[selected].focus({ preventScroll: true });
    options[selected].scrollIntoView({ block: 'nearest' });
  }

  trigger.addEventListener('click', () => list.hidden ? open() : close(true));
  options.forEach((option, index) => {
    option.addEventListener('click', () => {
      choose(index);
      close(true);
    });
  });
  picker.addEventListener('keydown', event => {
    const index = options.indexOf(event.target);
    const last = options.length - 1;
    switch (event.key) {
      case 'Escape': close(true); break;
      case 'Tab': close(true); return;
      case 'ArrowDown':
      case 'ArrowUp':
        if (list.hidden) open();
        else options[Math.max(0, Math.min(last, index + (event.key === 'ArrowDown' ? 1 : -1)))].focus();
        break;
      case 'Home':
      case 'End':
        if (list.hidden) return;
        options[event.key === 'Home' ? 0 : last].focus();
        break;
      default: return;
    }
    event.preventDefault();
  });
  for (const event of ['pointerdown', 'focusin']) {
    document.addEventListener(event, e => {
      if (!picker.contains(e.target)) close();
    });
  }
  choose(0);
  figure.classList.add('has-picker');
  picker.hidden = false;
});
