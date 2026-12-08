const labelPickers = new WeakMap();
const tagFilters = new WeakMap();
const cleanLabel = value => value.trim().replace(/\s+/g, ' ');
const tagParts = value => value.split(/[,\r\n]+/).map(cleanLabel).filter(Boolean);

// Name-based colors stay consistent across pages, filtering, and new labels.
function labelColor(value) {
  const name = cleanLabel(value).toLowerCase();
  if (!name) return '';
  let hash = 2166136261;
  for (const character of name) hash = Math.imul(hash ^ character.codePointAt(0), 16777619) >>> 0;
  return `hsl(${(hash % 36000) / 100} 68% 76%)`;
}

function colorLabel(element, value) {
  const color = labelColor(value);
  element.toggleAttribute('data-colored-label', Boolean(color));
  if (color) element.style.setProperty('--label-color', color);
  else element.style.removeProperty('--label-color');
}

function colorRoomFilter() {
  const filter = document.getElementById('room');
  if (!filter) return;
  colorLabel(filter, filter.value);
  for (const option of filter.options) colorLabel(option, option.value);
}

function initializeLabelColors(container) {
  for (const element of container.querySelectorAll('[data-room-label]')) colorLabel(element, element.dataset.roomLabel);
  for (const element of container.querySelectorAll('[data-tag-label]')) colorLabel(element, element.dataset.tagLabel);
  colorRoomFilter();
}

function initializeLabelPickers(container) {
  for (const root of container.querySelectorAll('[data-label-picker]')) {
    if (labelPickers.has(root)) continue;
    const multiple = root.dataset.labelPicker === 'tags';
    const dialog = root.closest('#organization-dialog');
    const input = root.querySelector('[data-picker-input]');
    const field = root.querySelector('[data-picker-field]');
    const menu = root.querySelector('[data-picker-menu]');
    const toggle = root.querySelector('[data-picker-toggle]');
    const clear = root.querySelector('[data-picker-clear]');
    const chips = root.querySelector('[data-tag-chips]');
    const searchToggle = root.querySelector('[data-tag-search-toggle]');
    const status = root.querySelector('[data-picker-status]');
    const tagError = root.querySelector('#device-tags-error');
    let known = [...root.querySelectorAll('[data-picker-source] option')].map(option => option.textContent);
    let selected = [];
    let choices = [];
    let active = -1;
    let serialized;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', menu.id);
    input.setAttribute('aria-expanded', 'false');

    const canonical = value => known.find(tag => tag.toLowerCase() === value.toLowerCase()) || value;
    if (multiple) {
      for (const value of tagParts(input.value)) {
        const tag = canonical(value);
        if (!selected.some(value => value.toLowerCase() === tag.toLowerCase())) selected.push(tag);
      }
      serialized = document.createElement('input');
      serialized.type = 'hidden';
      serialized.name = input.name;
      input.removeAttribute('name');
      root.append(serialized);
      input.value = '';
      if (searchToggle) known = [...new Set([...selected, ...known])];
    }

    function showTagSearch(show) {
      document.getElementById(searchToggle.getAttribute('aria-controls')).hidden = !show;
      searchToggle.setAttribute('aria-expanded', String(show));
      searchToggle.textContent = show ? 'Close search' : 'Find or add';
      chips.hidden = show;
      if (show) {
        input.focus();
        open(true);
      } else {
        close();
        searchToggle.focus({preventScroll: true});
      }
    }

    searchToggle?.addEventListener('click', () => {
      if (searchToggle.getAttribute('aria-expanded') === 'false') showTagSearch(true);
      else {
        input.value = '';
        tagError.textContent = '';
        showTagSearch(false);
      }
    });

    function close() {
      menu.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      active = -1;
    }

    function highlight(index) {
      active = index;
      for (const [i, option] of [...menu.querySelectorAll('[role=option]')].entries()) {
        option.setAttribute('aria-selected', String(i === active));
        if (i === active) {
          input.setAttribute('aria-activedescendant', option.id);
          option.scrollIntoView({block: 'nearest'});
        }
      }
    }

    function open(showAll = false) {
      hideTooltip();
      closeLabelMenus(input);
      const query = showAll ? '' : cleanLabel(input.value);
      const key = query.toLowerCase();
      choices = known.filter(value => value.toLowerCase().includes(key) &&
        (searchToggle || !multiple || !selected.some(tag => tag.toLowerCase() === value.toLowerCase())))
        .sort((a, b) => a.localeCompare(b)).map(value => ({value, label: searchToggle && selected.includes(value) ? 'Remove ' + value : value}));
      if (!multiple && !query) choices.unshift({value: '', label: 'No room'});
      if (query && !known.some(value => value.toLowerCase() === key) &&
        !selected.some(value => value.toLowerCase() === key)) {
        choices.push({value: query, label: (multiple ? 'Add “' : 'Create “') + query + '”'});
      }
      menu.replaceChildren();
      active = -1;
      input.removeAttribute('aria-activedescendant');
      for (const [index, choice] of choices.entries()) {
        const option = document.createElement('button');
        option.type = 'button';
        option.tabIndex = -1;
        option.id = menu.id + '-' + index;
        option.className = 'btn btn-ghost h-auto min-h-10 w-full shrink-0 justify-start gap-2 px-3 py-2 text-left text-sm leading-5 font-normal whitespace-normal data-[colored-label]:text-(--label-color) aria-selected:bg-base-content/10 [@media(pointer:coarse)]:min-h-11';
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', 'false');
        colorLabel(option, choice.value);
        if (choice.value) {
          const dot = document.createElement('span');
          dot.className = 'size-2 shrink-0 rounded-full bg-(--label-color)';
          dot.setAttribute('aria-hidden', 'true');
          option.append(dot);
        }
        const text = document.createElement('span');
        text.className = 'min-w-0 wrap-anywhere';
        text.textContent = choice.label;
        option.append(text);
        option.addEventListener('pointerdown', event => event.preventDefault());
        option.addEventListener('click', () => choose(choice.value));
        menu.append(option);
      }
      if (!choices.length) {
        close();
        return;
      }
      menu.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      toggle.setAttribute('aria-expanded', 'true');
      menu.scrollTop = 0;
      if (dialog) return;
      const rect = field.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom - 18;
      const above = rect.top - 18;
      const upwards = below < 160 && above > below;
      menu.style.width = rect.width + 'px';
      menu.style.left = rect.left + 'px';
      menu.style.maxHeight = Math.max(48, Math.min(208, upwards ? above : below)) + 'px';
      menu.style.top = (upwards ? rect.top - menu.offsetHeight - 6 : rect.bottom + 6) + 'px';
    }

    function removeTag(value) {
      selected = selected.filter(tag => tag !== value);
      tagError.textContent = '';
      renderTags();
      status.textContent = 'Removed tag ' + value;
    }

    function renderTagChoices() {
      for (const value of known.slice(chips.childElementCount)) {
        const label = document.createElement('label');
        label.className = 'organization-tag';
        colorLabel(label, value);
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'checkbox checkbox-xs';
        checkbox.value = value;
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) {
            if (!addTags([value], checkbox)) checkbox.checked = false;
          } else {
            removeTag(value);
          }
        });
        label.append(checkbox, document.createTextNode(value));
        chips.append(label);
      }
      for (const checkbox of chips.querySelectorAll('input')) checkbox.checked = selected.includes(checkbox.value);
    }

    function renderTags() {
      serialized.value = selected.join(', ');
      if (searchToggle) {
        renderTagChoices();
        return;
      }
      chips.replaceChildren();
      chips.hidden = !selected.length;
      for (const value of selected) {
        const chip = document.createElement('span');
        chip.className = 'badge badge-soft badge-sm h-auto min-h-7 max-w-full gap-1 pr-0 [--badge-color:var(--label-color)]';
        colorLabel(chip, value);
        const label = document.createElement('span');
        label.className = 'min-w-0 wrap-anywhere';
        label.textContent = value;
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'btn btn-ghost btn-square btn-xs size-7 shrink-0 text-lg text-current [@media(pointer:coarse)]:size-9';
        remove.setAttribute('aria-label', 'Remove tag ' + value);
        remove.textContent = '×';
        remove.addEventListener('click', () => {
          removeTag(value);
          input.focus();
          close();
        });
        chip.append(label, remove);
        chips.append(chip);
      }
    }

    function addTags(values, validityTarget = input) {
      const next = [...selected];
      for (let value of values) {
        value = canonical(cleanLabel(value));
        if (value && !next.some(tag => tag.toLowerCase() === value.toLowerCase())) next.push(value);
      }
      if ([...next.join(', ')].length > 500) {
        const disclosure = root.closest('details');
        if (disclosure) disclosure.open = true;
        tagError.textContent = 'Tags can contain at most 500 characters in total.';
        validityTarget.focus();
        return false;
      }
      selected = next;
      for (const value of selected) if (!known.includes(value)) known.push(value);
      tagError.textContent = '';
      renderTags();
      status.textContent = 'Selected tags: ' + selected.join(', ');
      return true;
    }

    function choose(value) {
      if (multiple) {
        if (searchToggle && selected.includes(canonical(value))) removeTag(canonical(value));
        else if (!addTags(tagParts(value))) return;
        input.value = '';
        if (searchToggle) {
          showTagSearch(false);
          return;
        }
      } else {
        input.value = canonical(value);
        clear.hidden = !input.value;
        colorLabel(field, input.value);
      }
      input.focus({preventScroll: true});
      close();
    }

    toggle.addEventListener('click', () => {
      const wasOpen = !menu.hidden;
      input.focus();
      if (wasOpen) close();
      else open(true);
    });
    input.addEventListener('click', () => { if (menu.hidden) open(true); });
    input.addEventListener('input', event => {
      if (tagError) tagError.textContent = '';
      if (clear && !multiple) clear.hidden = !input.value;
      if (!multiple) colorLabel(field, input.value);
      if (multiple && !event.isComposing && input.value.includes(',')) {
        const pieces = input.value.split(',');
        const pending = pieces.pop();
        if (addTags(pieces)) input.value = pending;
      }
      open();
    });
    input.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (menu.hidden) open(true);
        if (choices.length) highlight(event.key === 'ArrowDown' ? Math.min(active + 1, choices.length - 1) : (active < 0 ? choices.length - 1 : Math.max(0, active - 1)));
      } else if (event.key === 'Enter' && (!menu.hidden || (multiple && cleanLabel(input.value)))) {
        event.preventDefault();
        if (active >= 0) choose(choices[active].value);
        else if (cleanLabel(input.value)) choose(cleanLabel(input.value));
        else close();
      }
    });
    if (multiple) {
      input.addEventListener('paste', event => {
        const text = event.clipboardData.getData('text');
        if (!/[,\r\n]/.test(text)) return;
        event.preventDefault();
        const combined = input.value.slice(0, input.selectionStart) + text + input.value.slice(input.selectionEnd);
        if (addTags(tagParts(combined))) {
          input.value = '';
          open();
        }
      });
      renderTags();
    } else {
      clear.hidden = !input.value;
      colorLabel(field, input.value);
      clear.addEventListener('click', () => {
        input.value = '';
        clear.hidden = true;
        colorLabel(field, '');
        input.focus();
        open(true);
      });
    }
    root.addEventListener('focusout', event => {
      if (!dialog && !root.contains(event.relatedTarget)) close();
    });
    root.addEventListener('keydown', event => { if (event.key === 'Tab') close(); });
    labelPickers.set(root, {
      commit() {
        if (multiple) {
          if (!addTags(tagParts(input.value))) return false;
          input.value = '';
        }
        close();
        return true;
      },
      close
    });
  }
}

function initializeTagFilter() {
  const root = document.querySelector('[data-tag-filter]');
  if (!root || tagFilters.has(root)) return;
  const toggle = root.querySelector('[data-filter-toggle]');
  const summary = root.querySelector('[data-filter-summary]');
  const count = root.querySelector('[data-filter-count]');
  const clear = root.querySelector('[data-filter-clear]');
  const clearAll = root.querySelector('[data-filter-clear-all]');
  const menu = root.querySelector('[data-filter-menu]');
  const search = root.querySelector('input[type="search"]');
  const options = root.querySelector('[data-filter-options]');
  const serialized = root.querySelector('input[name="tags"]');
  const status = root.querySelector('[data-filter-status]');
  const selectionCount = root.querySelector('[data-selection-count]');
  const phone = matchMedia('(width < 40rem)');
  const readOptions = () => [...root.querySelectorAll('[data-picker-source] option')].map(option => option.textContent);
  let known = readOptions();
  let selected = tagParts(serialized.value);
  const isSelected = value => selected.some(tag => tag.toLowerCase() === value.toLowerCase());

  function updateSummary() {
    serialized.value = selected.join(', ');
    summary.textContent = selected.length === 1 ? selected[0] : selected.length ? 'Selected tags' : 'All tags';
    colorLabel(summary, selected.length === 1 ? selected[0] : '');
    count.textContent = selected.length;
    selectionCount.textContent = selected.length ? selected.length + ' selected' : '';
    count.hidden = clear.hidden = !selected.length;
    clearAll.disabled = !selected.length;
    root.toggleAttribute('data-active', Boolean(selected.length));
    toggle.setAttribute('aria-label', selected.length ? `Filter by tags, ${selected.length} selected: ${selected.join(', ')}` : 'Filter by tags, all tags');
    status.textContent = selected.length ? 'Selected tags: ' + selected.join(', ') : 'All tags shown.';
    for (const checkbox of options.querySelectorAll('input')) checkbox.checked = isSelected(checkbox.value);
  }

  function close(restoreFocus = false) {
    if (menu.open) menu.close();
    toggle.setAttribute('aria-expanded', 'false');
    if (restoreFocus) toggle.focus({preventScroll: true});
  }

  function renderOptions() {
    const focused = options.contains(document.activeElement) ? document.activeElement.value : null;
    const query = cleanLabel(search.value).toLowerCase();
    if (menu.matches(':modal')) {
      // Keep search and Done in place while the result list changes.
      if (!query) menu.style.height = '';
      else if (!menu.style.height) menu.style.height = menu.offsetHeight + 'px';
    }
    const values = [...new Set([...known, ...selected])].filter(value => value.toLowerCase().includes(query))
      .sort((a, b) => Number(isSelected(b)) - Number(isSelected(a)) || a.localeCompare(b));
    options.replaceChildren();
    for (const value of values) {
      const label = document.createElement('label');
      label.className = 'btn btn-ghost h-auto min-h-10 w-full justify-start gap-2.5 px-3 py-2 text-sm leading-5 font-normal whitespace-normal text-(--label-color) has-focus-visible:bg-base-content/10 max-sm:min-h-11 max-sm:has-checked:bg-base-content/6 [@media(pointer:coarse)]:min-h-11';
      colorLabel(label, value);
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'checkbox checkbox-xs text-base-300 [--input-color:var(--label-color)]';
      checkbox.value = value;
      checkbox.checked = isSelected(value);
      label.addEventListener('pointerdown', event => {
        // Keep focus inside the control until the label activates its checkbox.
        if (event.button === 0 && event.target !== checkbox) event.preventDefault();
      });
      checkbox.addEventListener('change', event => {
        // Emit one filter change, independent of the native checkbox event.
        event.stopPropagation();
        selected = checkbox.checked ? [...selected, value] : selected.filter(tag => tag.toLowerCase() !== value.toLowerCase());
        updateSummary();
        root.dispatchEvent(new Event('change', {bubbles: true}));
      });
      const text = document.createElement('span');
      text.className = 'min-w-0 wrap-anywhere';
      text.textContent = value;
      label.append(checkbox, text);
      options.append(label);
      if (value === focused) checkbox.focus({preventScroll: true});
    }
    if (!values.length) {
      const empty = document.createElement('p');
      empty.className = 'p-3 text-sm text-base-content/60';
      empty.textContent = query ? 'No matching tags.' : 'No tags available.';
      options.append(empty);
    }
    if (menu.open) positionMenu();
  }

  function positionMenu() {
    if (!menu.open) return;
    const viewportHeight = window.visualViewport?.height || window.innerHeight;
    const viewportTop = window.visualViewport?.offsetTop || 0;
    if (menu.matches(':modal')) {
      menu.style.maxHeight = Math.min(484, viewportHeight - 24) + 'px';
      menu.style.top = viewportTop + viewportHeight / 2 + 'px';
      return;
    }
    const rect = toggle.closest('[data-filter-control]').getBoundingClientRect();
    const below = viewportTop + viewportHeight - rect.bottom - 14;
    const above = rect.top - viewportTop - 14;
    const upwards = below < 240 && above > below;
    menu.style.width = Math.min(Math.max(rect.width, 280), window.innerWidth - 24) + 'px';
    menu.style.left = Math.max(12, Math.min(rect.left, window.innerWidth - menu.offsetWidth - 12)) + 'px';
    menu.style.maxHeight = Math.max(120, Math.min(360, upwards ? above : below)) + 'px';
    const top = upwards ? rect.top - menu.offsetHeight - 6 : rect.bottom + 6;
    menu.style.top = Math.max(viewportTop + 12, Math.min(top, viewportTop + viewportHeight - menu.offsetHeight - 12)) + 'px';
  }

  function open(focusSearch = false) {
    hideTooltip();
    closeLabelMenus(toggle);
    search.value = '';
    renderOptions();
    menu.removeAttribute('style');
    if (phone.matches) menu.showModal();
    else menu.open = true;
    toggle.setAttribute('aria-expanded', 'true');
    positionMenu();
    options.scrollTop = 0;
    if (focusSearch) search.focus({preventScroll: true});
  }

  function clearSelection() {
    if (!selected.length) return;
    selected = [];
    updateSummary();
    root.dispatchEvent(new Event('change', {bubbles: true}));
  }

  phone.addEventListener('change', () => { if (menu.open) close(true); });
  menu.addEventListener('cancel', event => { event.preventDefault(); close(true); });
  menu.addEventListener('click', event => {
    if (event.target !== menu || !menu.matches(':modal')) return;
    const rect = menu.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close(true);
  });
  toggle.addEventListener('click', () => { if (!menu.open) open(); else close(); });
  toggle.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      open(true);
    }
  });
  search.addEventListener('input', renderOptions);
  menu.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const inputs = [...options.querySelectorAll('input')];
      const index = inputs.indexOf(document.activeElement);
      const next = event.key === 'ArrowDown' ? inputs[index + 1] : inputs[index - 1];
      if (next) {
        next.focus({preventScroll: true});
        next.closest('label').scrollIntoView({block: 'nearest'});
      } else if (event.key === 'ArrowUp') search.focus({preventScroll: true});
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (event.target.matches('input[type="checkbox"]')) event.target.click();
      else if (event.target === search) options.querySelector('input')?.focus({preventScroll: true});
      else event.target.click();
    }
  });
  clear.addEventListener('click', () => { clearSelection(); close(true); });
  clearAll.addEventListener('click', () => { clearSelection(); search.focus({preventScroll: true}); });
  root.querySelector('[data-filter-done]').addEventListener('click', () => close(true));
  root.addEventListener('focusout', event => {
    if (menu.matches(':modal') || root.contains(event.relatedTarget)) return;
    // Option updates can briefly remove the focused checkbox before restoring it.
    setTimeout(() => { if (!root.contains(document.activeElement)) close(); }, 0);
  });
  window.visualViewport?.addEventListener('resize', positionMenu);
  window.visualViewport?.addEventListener('scroll', positionMenu);
  updateSummary();
  tagFilters.set(root, {
    close,
    positionMenu,
    refreshOptions() {
      const next = readOptions();
      if (JSON.stringify(next) === JSON.stringify(known)) return;
      known = next;
      if (menu.open) renderOptions();
    }
  });
}

initializeLabelPickers(document);
initializeTagFilter();
initializeLabelColors(document);
document.addEventListener('change', event => {
  if (event.target.id === 'room') colorRoomFilter();
});
// HTMX restores the response's inline styles while settling matched elements.
for (const eventName of ['htmx:afterSwap', 'htmx:afterSettle']) {
  document.addEventListener(eventName, event => initializeLabelColors(event.detail.target));
}
function closeLabelMenus(target) {
  for (const root of document.querySelectorAll('[data-label-picker]')) {
    if (!(target instanceof Node) || !root.contains(target)) labelPickers.get(root)?.close();
  }
  for (const root of document.querySelectorAll('[data-tag-filter]')) {
    if (!(target instanceof Node) || !root.contains(target)) tagFilters.get(root)?.close();
  }
}
// Inline suggestions can move the tapped control when they collapse. Let its click finish first.
document.addEventListener('click', event => {
  if (event.target.closest('#organization-dialog')) closeLabelMenus(event.target);
});
for (const eventName of ['pointerdown', 'scroll']) {
  document.addEventListener(eventName, event => {
    if (!event.target.closest?.('#organization-dialog') && !document.querySelector('[data-filter-menu]:modal')) closeLabelMenus(event.target);
  }, eventName === 'scroll');
}
window.addEventListener('resize', () => {
  for (const root of document.querySelectorAll('[data-label-picker]')) {
    if (!root.closest('#organization-dialog')) labelPickers.get(root)?.close();
  }
  for (const root of document.querySelectorAll('[data-tag-filter]')) tagFilters.get(root)?.positionMenu();
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
  for (const root of document.querySelectorAll('[data-label-picker]')) {
    if (root.querySelector('[data-picker-menu]').hidden) continue;
    event.preventDefault();
    event.stopPropagation();
    closeLabelMenus();
    return;
  }
  for (const root of document.querySelectorAll('[data-tag-filter]')) {
    if (!root.querySelector('[data-filter-menu]').open) continue;
    event.preventDefault();
    tagFilters.get(root)?.close(true);
  }
});
document.addEventListener('submit', event => {
  const form = event.target;
  if (!form.matches('[data-organization-form], [data-metadata-form]')) return;
  for (const root of form.querySelectorAll('[data-label-picker]')) {
    if (!labelPickers.get(root)?.commit()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
  }
}, true);

const organizationDialog = document.getElementById('organization-dialog');
let organizationOpener;
let organizationField;
function closeOrganizationDialog() {
  if (!organizationDialog || organizationDialog.querySelector('.htmx-request')) return;
  dismissTooltip(document.getElementById(organizationOpener));
  closeLabelMenus();
  organizationDialog.close();
}
document.addEventListener('click', event => {
  const opener = event.target.closest('[data-organization-open]');
  if (opener) {
    organizationOpener = opener.id;
    organizationField = opener.id.startsWith('tags-edit-') ? 'device-tags' : 'device-room';
  }
  if (event.target.closest('[data-organization-close]')) closeOrganizationDialog();
});
document.addEventListener('htmx:afterSwap', event => {
  if (event.detail.target.id !== 'organization-content') return;
  initializeLabelPickers(event.detail.target);
  if (!event.detail.target.querySelector('[data-organization-form]')) return;
  hideTooltip();
  organizationDialog.showModal();
  if (organizationField === 'device-tags') {
    const tags = organizationDialog.querySelector('[data-tag-chips] input');
    (tags || organizationDialog.querySelector('[data-tag-search-toggle]')).focus();
  } else if (matchMedia('(pointer: coarse)').matches) {
    organizationDialog.querySelector('[aria-controls="room-suggestions"][data-picker-toggle]').focus();
  } else {
    const input = document.getElementById('device-room');
    input.focus();
    input.select();
  }
});
document.addEventListener('htmx:configRequest', event => {
  if (!event.detail.elt.matches('[data-organization-form]')) return;
  event.detail.parameters.filter_q = document.getElementById('search').value;
  event.detail.parameters.filter_room = document.getElementById('room').value;
  event.detail.parameters.filter_tags = document.querySelector('[data-tag-filter] input[name="tags"]').value;
  event.detail.parameters.filter_group = document.getElementById('group-by').value;
  event.detail.elt.querySelector('[data-organization-error]').hidden = true;
});
document.addEventListener('htmx:oobAfterSwap', event => {
  const filter = event.detail.target;
  if (filter.id === 'tag-filter-options') {
    tagFilters.get(filter.closest('[data-tag-filter]'))?.refreshOptions();
    return;
  }
  if (filter.id !== 'room') return;
  // Inserting options before removing the old ones can reset native selection.
  filter.value = [...filter.options].find(option => option.defaultSelected)?.value || '';
  colorRoomFilter();
});
document.addEventListener('htmx:afterRequest', event => {
  const source = event.detail.elt;
  if (source.matches('[data-organization-form]')) {
    if (event.detail.successful) {
      organizationDialog.close();
    } else {
      const error = source.querySelector('[data-organization-error]');
      let message = 'Could not save. Try again.';
      try { message = JSON.parse(event.detail.xhr.responseText).message || message; } catch { /* Network failure. */ }
      error.textContent = message;
      error.hidden = false;
    }
  } else if (source.matches('[data-organization-open]') && !event.detail.successful) {
    showToast('Could not open room & tags. Try again.', 'error');
  }
});
if (organizationDialog) {
  let startedOnBackdrop = false;
  function onBackdrop(event) {
    if (event.target !== organizationDialog) return false;
    const rect = document.getElementById('organization-content').getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  }
  organizationDialog.addEventListener('pointerdown', event => {
    startedOnBackdrop = event.button === 0 && onBackdrop(event);
  });
  organizationDialog.addEventListener('click', event => {
    if (startedOnBackdrop && onBackdrop(event)) closeOrganizationDialog();
    startedOnBackdrop = false;
  });
  organizationDialog.addEventListener('cancel', event => {
    if (organizationDialog.querySelector('.htmx-request')) event.preventDefault();
  });
  organizationDialog.addEventListener('close', () => {
    closeLabelMenus();
    document.getElementById('organization-content').replaceChildren();
    const opener = document.getElementById(organizationOpener) || document.getElementById('search');
    const collapsedRoom = opener.closest('[data-room-group][data-open="false"]');
    dismissTooltip(opener);
    (collapsedRoom?.querySelector('[data-room-toggle]') || opener).focus({preventScroll: true});
  });
}
