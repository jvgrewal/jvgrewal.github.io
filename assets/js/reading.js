/* A progressively enhanced paper shelf. Every paper still has a normal URL. */
(() => {
  const library = document.querySelector('[data-reading-library]');
  if (!library) return;
  const links = [...library.querySelectorAll('[data-paper-link]')];
  const panels = [...library.querySelectorAll('[data-paper-panel]')];
  const status = library.querySelector('[data-reading-status]');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const row = library.querySelector('[data-paper-row]');
  const shelf = library.querySelector('.paper-shelf');
  const position = library.querySelector('[data-paper-position]');
  const papers = links.map(link => link.querySelector('.paper-object')).filter(Boolean);
  // How far a sheet opens while scrolling past: 0 is a resting cover, 1 is fully open.
  const PASSING_SIZE = .5;
  // Opening starts softly, then moves quickly to rest.
  const OPENING = {duration: 240, easing: 'cubic-bezier(.3,.15,.2,1)'};
  // How long scrolling must pause before the centered sheet opens.
  // Much below 60ms, sheets start opening between slow wheel events.
  const SETTLE_DELAY = 60;
  // Scrolling again mid-opening blends back into the scroll-driven sizes.
  const HANDOVER = {duration: 220, easing: 'cubic-bezier(.3,.2,.3,1)'};
  // Touch: how far a flick carries (ms of travel at release speed), the slowest
  // speed that still turns to the next paper (px/ms), and how firmly it lands.
  const FLICK = {reach: 160, least: .25, soft: .009, firm: .02};
  let snapTimer = null;
  let userScrolling = false;
  let drag = null;
  let glide = null;
  let spot = null; // Exact touch position; browsers may round scrollLeft.
  let laidOutWidth = 0;
  let paperAnimations = [];
  let browsing = null;
  let heldKey = null;
  let pendingDirection = 0;
  let keyboardTimer = null;
  let keyboardReadyAt = 0;
  let keyboardSteps = 0;
  library.classList.add('is-enhanced');

  function stopPaperAnimations() {
    paperAnimations.forEach(animation => animation.cancel());
    paperAnimations = [];
  }

  // Return every sheet to its CSS size and position.
  function resetPapers() {
    stopPaperAnimations();
    browsing = null;
    library.classList.toggle('is-moving', false);
    papers.forEach(paper => {
      paper.style.transform = '';
      paper.style.setProperty('--edge', '');
      paper.style.setProperty('--lift', '');
    });
  }

  function snapshotPapers() {
    return new Map(papers.map(paper => [paper, paper.getBoundingClientRect()]));
  }

  // Carry each sheet from where it was seen to where it now belongs. The motion
  // is added to the scroll-driven transform, so scrolling can continue under it.
  function animatePapers(before, timing) {
    if (motion.matches) return;
    const widths = papers.map(paper => paper.offsetWidth);
    const rest = Math.min(...widths);
    const range = Math.max(...widths) - rest || 1;
    papers.forEach((paper, i) => {
      const old = before.get(paper);
      if (!old || typeof paper.animate !== 'function') return;
      const next = paper.getBoundingClientRect();
      if (!next.width || !old.width) return;
      const scale = old.width / next.width;
      const x = old.left - next.left;
      const y = old.top - next.top;
      if (Math.abs(x) < .5 && Math.abs(y) < .5 && Math.abs(scale - 1) < .005) return;
      const applied = next.width / widths[i];
      paperAnimations.push(paper.animate([
        {
          transform: `translate(${x / applied}px, ${y / applied}px) scale(${scale})`,
          '--edge': widths[i] / old.width - widths[i] / next.width,
          '--lift': (old.width - next.width) / range
        },
        {transform: 'translate(0px, 0px) scale(1)', '--edge': 0, '--lift': 0}
      ], {...timing, composite: 'add'}));
    });
    const last = paperAnimations[paperAnimations.length - 1];
    if (!last) return;
    library.classList.toggle('is-moving', true);
    last.onfinish = () => {
      paperAnimations = [];
      if (!browsing) library.classList.toggle('is-moving', false);
    };
  }

  function measurePapers() {
    const widths = links.map(link => link.offsetWidth);
    const padding = parseFloat(getComputedStyle(shelf).paddingLeft) || 0;
    const bottoms = papers.map(paper => parseFloat(getComputedStyle(paper).bottom) || 0);
    return {
      selected: Math.max(0, links.findIndex(link => link.classList.contains('is-selected'))),
      widths,
      rest: Math.min(...widths),
      full: Math.max(...widths),
      gap: links[1].offsetLeft - links[0].offsetLeft - widths[0],
      middles: links.map((link, i) => link.offsetLeft + widths[i] / 2 + padding - shelf.clientWidth / 2),
      stops: links.map(centerPosition),
      sheets: papers.map(paper => ({width: paper.offsetWidth, height: paper.offsetHeight})),
      bottoms,
      low: Math.min(...bottoms),
      high: Math.max(...bottoms)
    };
  }

  // Size sheets from the scroll position: each one swells as it crosses the
  // center, and the selected one eases down from full size as it leaves.
  function browsePapers() {
    if (!userScrolling || motion.matches || links.length < 2 || papers.length !== links.length) return;
    const interrupted = !browsing && paperAnimations.length ? snapshotPapers() : null;
    if (interrupted) stopPaperAnimations();
    if (!browsing) {
      browsing = measurePapers();
      library.classList.toggle('is-moving', true);
    }
    const {selected, widths, rest, full, gap, middles, stops, sheets, bottoms, low, high} = browsing;
    const offset = shelf.scrollLeft;
    const index = fractionalIndex(stops, spot ?? offset);
    const away = Math.min(1, Math.abs(index - selected));
    const peak = 1 - (1 - PASSING_SIZE) * away * away * (3 - 2 * away);
    const open = links.map((_, i) => {
      const distance = Math.abs(i - index);
      return distance < 1 ? peak * (1 + Math.cos(Math.PI * distance)) / 2 : 0;
    });
    // Lay the resized sheets side by side, keeping the scroll point centered.
    let edge = 0;
    const centers = open.map(amount => {
      const width = rest + amount * (full - rest);
      const middle = edge + width / 2;
      edge += width + gap;
      return middle;
    });
    const lower = Math.floor(index);
    const upper = Math.min(lower + 1, links.length - 1);
    const focus = centers[lower] + (centers[upper] - centers[lower]) * (index - lower);
    const beyond = spot !== null ? 0 : offset - Math.max(stops[0], Math.min(stops[stops.length - 1], offset));
    papers.forEach((paper, i) => {
      const {width, height} = sheets[i];
      const scale = (rest + open[i] * (full - rest) - widths[i] + width) / width;
      const x = centers[i] - focus - beyond - (middles[i] - offset) + width * (1 - scale) / 2;
      const y = height * (1 - scale) + bottoms[i] - low - open[i] * (high - low);
      paper.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${scale.toFixed(4)})`;
      paper.style.setProperty('--edge', (1 / scale).toFixed(4));
      paper.style.setProperty('--lift', open[i].toFixed(4));
    });
    if (interrupted) animatePapers(interrupted, HANDOVER);
  }

  // Leave just enough room at each end to center its sheet at its current size,
  // so an open first or last sheet has no empty space to scroll into.
  function fitRail() {
    if (!shelf || !row) return;
    const style = getComputedStyle(shelf);
    const innerWidth = shelf.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
    const room = link => `${Math.max(0, (innerWidth - link.offsetWidth) / 2)}px`;
    row.style.setProperty('--rail-start', room(links[0]));
    row.style.setProperty('--rail-end', room(links[links.length - 1]));
  }

  function centerPosition(link) {
    const padding = parseFloat(getComputedStyle(shelf).paddingLeft) || 0;
    const target = link.offsetLeft + link.offsetWidth / 2 + padding - shelf.clientWidth / 2;
    return Math.max(0, Math.min(shelf.scrollWidth - shelf.clientWidth, target));
  }

  function center(link) {
    if (!shelf) return;
    // Hand control from wheel easing to centering before either can write again.
    shelf.dispatchEvent(new Event('reading:before-center', {bubbles: true}));
    const left = centerPosition(link);
    if (Math.abs(shelf.scrollLeft - left) > .75) {
      shelf.scrollTo({left, behavior: 'instant'});
    }
  }

  function fractionalIndex(stops, offset) {
    let lower = 0;
    while (lower < stops.length - 1 && offset > stops[lower + 1]) lower++;
    const upper = Math.min(lower + 1, stops.length - 1);
    const distance = stops[upper] - stops[lower];
    return lower + (distance ? Math.max(0, Math.min(1, (offset - stops[lower]) / distance)) : 0);
  }

  function updatePosition() {
    if (!position) return;
    position.hidden = links.length < 2;
    let index = Math.max(0, links.findIndex(link => link.classList.contains('is-selected')));
    if (userScrolling && shelf && links.length > 1) {
      index = fractionalIndex(browsing ? browsing.stops : links.map(centerPosition), spot ?? shelf.scrollLeft);
    }
    position.classList.toggle('is-tracking', userScrolling);
    position.style.setProperty('--position-size', `${100 / Math.max(1, links.length)}%`);
    position.style.setProperty('--position-offset', `${index * 100}%`);
  }

  function select(link, updateURL = true, replaceURL = false) {
    if (snapTimer !== null) clearTimeout(snapTimer);
    snapTimer = null;
    userScrolling = false;
    releaseShelf();
    const changed = !link.classList.contains('is-selected');
    const before = motion.matches ? null : snapshotPapers();
    resetPapers();
    links.forEach(item => {
      const active = item === link;
      item.classList.toggle('is-selected', active);
      if (active) item.setAttribute('aria-current', 'true');
      else item.removeAttribute('aria-current');
    });
    panels.forEach(panel => {
      const active = panel.id === link.dataset.note;
      panel.hidden = !active;
      panel.classList.toggle('is-selected', active);
    });
    if (updateURL && window.location.pathname !== new URL(link.href).pathname) {
      history[replaceURL ? 'replaceState' : 'pushState'](null, '', link.href);
    }
    const atIndex = window.location.pathname === new URL('../', link.href).pathname;
    document.title = `${atIndex ? 'Reading' : link.dataset.title} · ${library.dataset.siteTitle}`;
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.href = window.location.href;
    const description = document.querySelector('meta[name="description"]');
    if (description && link.dataset.description) description.content = link.dataset.description;
    if (changed) status.textContent = `${link.dataset.title} selected`;
    updatePosition();
    fitRail();
    // Center first, so opening and centering play as one movement.
    center(link);
    if (before) animatePapers(before, OPENING);
  }

  function nearestIndex(stops, offset) {
    return stops.reduce((best, stop, i) => Math.abs(stop - offset) < Math.abs(stops[best] - offset) ? i : best, 0);
  }

  function snapToNearest() {
    snapTimer = null;
    if (!userScrolling || drag || glide || document.hidden || !shelf) return;
    // Wheel/swipe browsing updates the URL without creating a history entry per card.
    select(links[nearestIndex(links.map(centerPosition), shelf.scrollLeft)], true, true);
  }

  // Hand the shelf back from touch to ordinary scrolling.
  function releaseShelf() {
    if (glide) cancelAnimationFrame(glide.frame);
    glide = drag = spot = null;
  }

  // Move the shelf and resize its sheets in the same frame. Native touch scrolling
  // runs ahead of scripts, so sheets sized from it trail the finger and shake.
  function moveShelf(offset) {
    const stops = browsing ? browsing.stops : links.map(centerPosition);
    spot = Math.max(stops[0], Math.min(stops[stops.length - 1], offset));
    shelf.scrollLeft = spot;
    browsePapers();
    updatePosition();
  }

  // Finish a swipe: carry its speed onto a paper, or open the nearest one.
  function finishSwipe(velocity) {
    const stops = browsing ? browsing.stops : links.map(centerPosition);
    const from = spot ?? shelf.scrollLeft;
    const direction = Math.abs(velocity) < FLICK.least ? 0 : Math.sign(velocity);
    let index = nearestIndex(stops, from + (direction ? velocity * FLICK.reach : 0));
    if (direction && (stops[index] - from) * direction < 1) {
      const next = direction > 0 ? stops.findIndex(stop => stop > from + 1) : stops.findLastIndex(stop => stop < from - 1);
      if (next >= 0) index = next;
    }
    const distance = stops[index] - from;
    if (!direction || motion.matches || Math.abs(distance) < 8) {
      select(links[index], true, true);
      return;
    }
    const pull = Math.max(FLICK.soft, Math.min(FLICK.firm, velocity / distance));
    const started = performance.now();
    const step = now => {
      const time = Math.max(0, now - started);
      const left = (distance - (velocity - pull * distance) * time) * Math.exp(-pull * time);
      if (left * direction < 8) {
        // Let the opening movement take the last few pixels.
        select(links[index], true, true);
        return;
      }
      moveShelf(stops[index] - left);
      glide.frame = requestAnimationFrame(step);
    };
    glide = {frame: requestAnimationFrame(step)};
  }

  function queueSnap() {
    if (drag || glide) return;
    if (snapTimer !== null) clearTimeout(snapTimer);
    snapTimer = null;
    if (userScrolling) snapTimer = setTimeout(snapToNearest, SETTLE_DELAY);
    browsePapers();
    updatePosition();
  }

  function layout() {
    if (!shelf || !row || !links.length) return;
    stopKeyboard();
    if (snapTimer !== null) clearTimeout(snapTimer);
    snapTimer = null;
    userScrolling = false;
    releaseShelf();
    laidOutWidth = shelf.clientWidth;
    resetPapers();
    fitRail();
    updatePosition();
    center(links.find(link => link.classList.contains('is-selected')) || links[0]);
  }

  function stopKeyboard() {
    if (keyboardTimer !== null) clearTimeout(keyboardTimer);
    keyboardTimer = null;
    heldKey = null;
    pendingDirection = 0;
    keyboardReadyAt = 0;
    keyboardSteps = 0;
  }

  function scheduleKeyboard() {
    if (keyboardTimer !== null || (!pendingDirection && !heldKey)) return;
    const delay = Math.max(0, keyboardReadyAt - performance.now());
    if (delay > 0) keyboardTimer = setTimeout(stepKeyboard, delay);
    else stepKeyboard();
  }

  function stepKeyboard() {
    keyboardTimer = null;
    const direction = pendingDirection || (heldKey === 'ArrowRight' ? 1 : heldKey === 'ArrowLeft' ? -1 : 0);
    pendingDirection = 0;
    if (!direction) return;
    const index = Math.max(0, links.findIndex(link => link.classList.contains('is-selected')));
    const nextIndex = Math.max(0, Math.min(links.length - 1, index + direction));
    if (nextIndex === index) { stopKeyboard(); return; }
    const next = links[nextIndex];
    next.focus({preventScroll: true});
    select(next, true, keyboardSteps > 0);
    keyboardSteps++;
    // Let each cover transition settle; do not follow the OS repeat rate.
    keyboardReadyAt = performance.now() + (motion.matches ? 180 : 480);
    if (heldKey) scheduleKeyboard();
  }

  links.forEach(link => {
    link.addEventListener('click', event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      stopKeyboard();
      select(link);
    });
    link.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        if (event.repeat) return;
        heldKey = event.key;
        pendingDirection = event.key === 'ArrowRight' ? 1 : -1;
        keyboardSteps = 0;
        scheduleKeyboard();
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        if (event.repeat) return;
        stopKeyboard();
        const next = event.key === 'Home' ? links[0] : links[links.length - 1];
        next.focus({preventScroll: true});
        select(next);
      }
    });
  });
  window.addEventListener('keyup', event => {
    if (event.key !== heldKey) return;
    heldKey = null;
    // A released hold never leaves an automatic step queued behind it.
    if (!pendingDirection && keyboardTimer !== null) {
      clearTimeout(keyboardTimer);
      keyboardTimer = null;
    }
  }, {capture: true});
  library.addEventListener('focusout', event => {
    if (!links.includes(event.relatedTarget)) stopKeyboard();
  });
  window.addEventListener('pointerdown', stopKeyboard, {capture: true, passive: true});
  window.addEventListener('wheel', stopKeyboard, {passive: true});
  window.addEventListener('blur', stopKeyboard);
  window.addEventListener('pagehide', stopKeyboard);
  window.addEventListener('keydown', event => {
    if (event.key === 'Tab' || event.key === 'Escape') stopKeyboard();
  }, {capture: true});
  window.addEventListener('popstate', () => {
    stopKeyboard();
    const link = links.find(item => new URL(item.href).pathname === window.location.pathname) || links[0];
    select(link, false);
  });
  if (shelf) {
    // Centering and keyboard focus also emit scroll events. Only user gestures
    // should trigger a new scroll-driven selection when they settle.
    shelf.addEventListener('wheel', event => {
      if (!event.ctrlKey && !event.metaKey && (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY))) {
        releaseShelf();
        userScrolling = true;
        // At the ends, wheel input can interrupt centering without producing a
        // scroll event. Settle after the last input even if scrollLeft is clamped.
        queueSnap();
      }
    }, {passive: true});
    shelf.addEventListener('scroll', queueSnap, {passive: true});
    shelf.addEventListener('touchstart', event => {
      stopKeyboard();
      if (snapTimer !== null) clearTimeout(snapTimer);
      snapTimer = null;
      if (glide) cancelAnimationFrame(glide.frame);
      glide = null;
      if (event.touches.length > 1) {
        // Leave pinches to the browser.
        const swiping = drag && userScrolling;
        drag = null;
        if (swiping) finishSwipe(0);
        return;
      }
      const {clientX: x, clientY: y} = event.touches[0];
      // Touching a moving shelf catches it where it is.
      drag = {x, y, from: 0, axis: null, caught: userScrolling, trail: []};
    }, {passive: true});
    shelf.addEventListener('touchmove', event => {
      if (!drag || event.touches.length > 1) return;
      const {clientX: x, clientY: y} = event.touches[0];
      if (!drag.axis) {
        const across = Math.abs(x - drag.x);
        const down = Math.abs(y - drag.y);
        if (Math.max(across, down) < 5) return;
        drag.axis = across > down ? 'x' : 'y';
        // Start from here, so recognizing the swipe does not make the shelf jump.
        drag.x = x;
        drag.from = spot ?? shelf.scrollLeft;
      }
      if (drag.axis !== 'x') return;
      if (event.cancelable) event.preventDefault();
      userScrolling = true;
      const target = drag.from + drag.x - x;
      moveShelf(target);
      if (Math.abs(target - spot) > .01) {
        // Reversing at an end responds at once instead of unwinding extra travel.
        drag.x = x;
        drag.from = spot;
      }
      const now = performance.now();
      drag.trail = drag.trail.filter(point => now - point.at < 100);
      drag.trail.push({x, at: now});
    }, {passive: false});
    const lift = event => {
      if (!drag) return;
      const {axis, caught, trail} = drag;
      drag = null;
      if (axis !== 'x' && !caught) return;
      // Stopping the shelf must not also open whichever paper was touched.
      if (event.type === 'touchend' && event.cancelable) event.preventDefault();
      const first = trail[0];
      const last = trail[trail.length - 1];
      const moving = event.type === 'touchend' && trail.length > 1 && performance.now() - last.at < 50;
      finishSwipe(moving ? (first.x - last.x) / Math.max(8, last.at - first.at) : 0);
    };
    shelf.addEventListener('touchend', lift, {passive: false});
    shelf.addEventListener('touchcancel', lift, {passive: true});
  }
  // Phones also report a resize when their toolbars show or hide; only width matters.
  window.addEventListener('resize', () => { if (shelf && shelf.clientWidth !== laidOutWidth) layout(); });
  window.addEventListener('pageshow', layout);
  document.addEventListener('visibilitychange', () => {
    stopKeyboard();
    if (snapTimer !== null) clearTimeout(snapTimer);
    snapTimer = null;
    userScrolling = false;
    releaseShelf();
    if (document.hidden && shelf && links.length) {
      resetPapers();
      center(links.find(link => link.classList.contains('is-selected')) || links[0]);
    }
  });
  motion.addEventListener('change', () => { stopKeyboard(); layout(); });
  layout();
})();

// Measure only the active note, never the moving covers. A fixed estimate makes
// a first jump to the end land short when the browser lays out the real text.
(() => {
  if (typeof ResizeObserver === 'undefined') return;
  const compact = matchMedia('(max-width: 600px), (pointer: coarse)');
  const widths = new WeakMap();
  const articles = document.querySelectorAll('[data-paper-panel] article');

  function measure(article, width) {
    article.removeAttribute('data-measured');
    if (!compact.matches || !width) return;
    const blocks = article.querySelectorAll(':scope > :not(.math-display), .katex-display');
    // Batch reads before writes. Intrinsic block sizes exclude padding and borders.
    const heights = Array.from(blocks, block => {
      const style = getComputedStyle(block);
      return block.getBoundingClientRect().height - parseFloat(style.paddingTop)
        - parseFloat(style.paddingBottom) - parseFloat(style.borderTopWidth)
        - parseFloat(style.borderBottomWidth);
    });
    blocks.forEach((block, i) => {
      block.style.containIntrinsicBlockSize = 'auto ' + Math.max(0, heights[i]) + 'px';
    });
    article.setAttribute('data-measured', '');
  }

  const observer = new ResizeObserver(entries => {
    for (const {target, contentRect} of entries) {
      const width = contentRect.width;
      if (width === widths.get(target)) continue;
      widths.set(target, width);
      measure(target, width);
    }
  });
  function refresh() {
    for (const article of articles) measure(article, widths.get(article));
  }
  articles.forEach(article => observer.observe(article));
  compact.addEventListener('change', refresh);
  document.fonts?.addEventListener('loadingdone', refresh);
})();
