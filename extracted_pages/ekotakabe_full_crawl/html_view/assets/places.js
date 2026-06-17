(() => {
  const nav = document.querySelector('.section-nav');
  if (!nav) return;

  const storageKey = 'ekotakabe_places_nav_layout_v9';
  ['ekotakabe_places_nav_layout_v8'].forEach((key) => localStorage.removeItem(key));
  const customQuestStorageKey = 'ekotakabe_custom_quest_cards_v1';
  const questEditStorageKey = 'ekotakabe_quest_card_edits_v1';
  const editButton = document.querySelector('#nav-edit');
  const renameButton = document.querySelector('#nav-rename');
  const saveButton = document.querySelector('#nav-save');
  const resetButton = document.querySelector('#nav-reset');
  const questAddButton = document.querySelector('#quest-add');
  const status = document.querySelector('#nav-status');
  const placeSearch = document.querySelector('#place-search');
  const placeSearchCount = document.querySelector('#place-search-count');
  const exportTools = document.querySelector('#export-tools');
  const exportPdf = document.querySelector('#export-pdf');
  const exportExcel = document.querySelector('#export-excel');
  let editing = false;
  let dragged = null;
  let pendingDrop = null;
  let selectedItem = null;
  let renamingItem = null;
  let hoveredItem = null;
  let lastSpaceAt = 0;
  let editingQuest = null;

  const navItems = () => [...nav.querySelectorAll('a[data-level]')];
  const itemLevel = (item) => Number(item.dataset.level || '1');

  function setStatus(text) {
    if (!status) return;
    status.textContent = text;
    if (text) window.setTimeout(() => {
      if (status.textContent === text) status.textContent = '';
    }, 1600);
  }

  function cleanClasses(item) {
    item.classList.remove('dragging', 'drop-before', 'drop-after', 'drop-inside');
  }

  function clearInteractionState() {
    navItems().forEach((navItem) => {
      navItem.classList.remove('selected');
      navItem.blur();
    });
    selectedItem = null;
  }

  function clearSelection() {
    clearInteractionState();
  }

  function flashSelection(item) {
    clearSelection();
    selectedItem = item;
    if (selectedItem) selectedItem.classList.add('selected');
    window.setTimeout(() => {
      if (selectedItem === item && !renamingItem) clearSelection();
    }, 850);
  }

  function renameItem(item) {
    if (!editing) {
      setStatus('先に編集を押してください');
      clearSelection();
      return;
    }
    if (!item) {
      setStatus('項目を選択してください');
      return;
    }
    if (renamingItem) finishRename(true);
    renamingItem = item;
    clearSelection();
    const originalText = item.textContent.trim();
    item.dataset.originalText = originalText;
    item.draggable = false;
    item.textContent = '';
    const input = document.createElement('input');
    input.className = 'nav-rename-input';
    input.value = originalText;
    input.setAttribute('aria-label', '項目名');
    const ok = document.createElement('button');
    ok.className = 'nav-rename-ok';
    ok.type = 'button';
    ok.textContent = '決定';
    item.append(input, ok);
    input.focus();
    input.select();
  }

  function finishRename(commit) {
    if (!renamingItem) return;
    const item = renamingItem;
    const input = item.querySelector('.nav-rename-input');
    const originalText = item.dataset.originalText || '';
    const nextText = input ? input.value.trim() : '';
    item.textContent = commit && nextText ? nextText : originalText;
    delete item.dataset.originalText;
    renamingItem = null;
    item.draggable = editing;
    clearSelection();
    if (commit && nextText) saveLayout();
  }

  function subtree(item) {
    const nodes = [item];
    const base = itemLevel(item);
    let cursor = item.nextElementSibling;
    while (cursor && Number(cursor.dataset.level || '0') > base) {
      nodes.push(cursor);
      cursor = cursor.nextElementSibling;
    }
    return nodes;
  }

  function setSubtreeBase(nodes, newBase) {
    const delta = newBase - itemLevel(nodes[0]);
    nodes.forEach((node) => {
      node.dataset.level = String(Math.max(1, itemLevel(node) + delta));
    });
  }

  function hasChildren(item) {
    const next = item.nextElementSibling;
    return !!next && Number(next.dataset.level || '0') > itemLevel(item) && canOwnChildren(item);
  }

  function canOwnChildren(item) {
    return item.dataset.userParent === 'true'
      || item.classList.contains('nav-group')
      || item.classList.contains('nav-region')
      || item.classList.contains('nav-family')
      || item.classList.contains('nav-place');
  }

  function normalizeOrphanLevels() {
    let changed = true;
    while (changed) {
      changed = false;
      const items = navItems();
      for (let index = 1; index < items.length; index += 1) {
        const previous = items[index - 1];
        const item = items[index];
        if (itemLevel(item) > itemLevel(previous) && !canOwnChildren(previous)) {
          setSubtreeBase(subtree(item), itemLevel(previous));
          changed = true;
          break;
        }
      }
    }
  }

  function refreshToggleClasses() {
    normalizeOrphanLevels();
    navItems().forEach((item) => {
      if (hasChildren(item)) {
        item.classList.add('is-toggle');
        if (!item.dataset.collapsed) item.dataset.collapsed = 'true';
      } else {
        item.classList.remove('is-toggle');
        delete item.dataset.collapsed;
      }
      item.draggable = editing;
      cleanClasses(item);
    });
    applyCollapsedState();
  }

  function applyCollapsedState() {
    navItems().forEach((item) => { item.hidden = false; });
    navItems()
      .filter((item) => item.classList.contains('is-toggle') && item.dataset.collapsed === 'true')
      .forEach((parent) => {
        const base = itemLevel(parent);
        let cursor = parent.nextElementSibling;
        while (cursor && Number(cursor.dataset.level || '0') > base) {
          cursor.hidden = true;
          cursor = cursor.nextElementSibling;
        }
      });
  }

  function contentSections() {
    return [...document.querySelectorAll('.place-group,.place-region,.place-family,.place-section')];
  }

  function activeHashId() {
    if (!location.hash) return '';
    try {
      return decodeURIComponent(location.hash.slice(1));
    } catch {
      return location.hash.slice(1);
    }
  }

  function visibleQuestCards() {
    return [...document.querySelectorAll('.place-section[id$="_Q"] .summary-card')]
      .filter((card) => !card.hidden && !card.closest('[hidden]') && !card.dataset.questEditHidden);
  }

  function syncExportTools() {
    exportTools?.classList.toggle('hidden', visibleQuestCards().length === 0);
  }

  function syncContentVisibility() {
    if (placeSearch && placeSearch.value.trim()) {
      applyPlaceSearch();
      return;
    }
    const id = activeHashId();
    const target = id ? document.getElementById(id) : null;
    contentSections().forEach((section) => {
      section.hidden = !target || section !== target;
    });
    applyQuestEditHidden();
    syncExportTools();
  }

  function normalizedText(value) {
    return String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  }

  function sectionMatches(section, query) {
    return normalizedText(section.textContent).includes(query);
  }

  function applyPlaceSearch() {
    const query = normalizedText(placeSearch?.value || '');
    const sections = contentSections();
    if (!query) {
      sections.forEach((section) => {
        section.querySelectorAll('.summary-card').forEach((card) => { card.hidden = false; });
      });
      if (placeSearchCount) placeSearchCount.textContent = '';
      applyQuestEditHidden();
      syncContentVisibility();
      return;
    }

    let visibleCards = 0;
    sections.forEach((section) => { section.hidden = true; });
    document.querySelectorAll('.summary-card').forEach((card) => {
      const matched = normalizedText(card.textContent).includes(query);
      card.hidden = !matched;
      if (matched) visibleCards += 1;
    });

    const families = [...document.querySelectorAll('.place-family')];
    families.forEach((family) => {
      const related = [];
      let cursor = family.nextElementSibling;
      while (cursor && !cursor.classList.contains('place-family') && !cursor.classList.contains('place-group')) {
        if (cursor.classList.contains('place-section')) related.push(cursor);
        cursor = cursor.nextElementSibling;
      }
      const familyMatched = sectionMatches(family, query);
      const childMatched = related.some((section) => sectionMatches(section, query));
      family.hidden = !(familyMatched || childMatched);
      related.forEach((section) => {
        const headingMatched = normalizedText(section.querySelector('h2')?.textContent).includes(query);
        const matched = familyMatched || sectionMatches(section, query);
        section.hidden = !matched;
        if (familyMatched || headingMatched) {
          section.querySelectorAll('.summary-card').forEach((card) => { card.hidden = false; });
        }
      });
    });

    document.querySelectorAll('.place-group').forEach((group) => {
      let cursor = group.nextElementSibling;
      let hasVisibleChild = false;
      while (cursor && !cursor.classList.contains('place-group')) {
        if (!cursor.hidden) {
          hasVisibleChild = true;
          break;
        }
        cursor = cursor.nextElementSibling;
      }
      group.hidden = !hasVisibleChild && !sectionMatches(group, query);
    });

    if (placeSearchCount) {
      placeSearchCount.textContent = visibleCards ? `${visibleCards} 件見つかりました` : '該当なし';
    }
    applyQuestEditHidden();
    syncExportTools();
  }

  function saveLayout() {
    const layout = navItems().map((item) => ({
      href: item.getAttribute('href'),
      text: item.textContent,
      level: item.dataset.level,
      userParent: item.dataset.userParent || '',
      className: [...item.classList]
        .filter((name) => !['dragging', 'drop-before', 'drop-after', 'drop-inside', 'selected'].includes(name))
        .join(' '),
    }));
    localStorage.setItem(storageKey, JSON.stringify(layout));
    setStatus('保存済み');
  }

  function restoreLayout() {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return;
    let layout;
    try {
      layout = JSON.parse(raw);
    } catch {
      return;
    }
    const current = navItems();
    const byHref = new Map(current.map((item) => [item.getAttribute('href'), item]));
    const used = new Set();
    let restoredQuestGroup = false;
    layout.forEach((entry) => {
      const item = byHref.get(entry.href);
      if (!item || used.has(item)) return;
      if (entry.href === '#クエスト') restoredQuestGroup = true;
      item.className = entry.className || item.className;
      item.classList.remove('selected');
      item.dataset.level = entry.level || item.dataset.level;
      if (entry.userParent) item.dataset.userParent = entry.userParent;
      else delete item.dataset.userParent;
      if (entry.text) item.textContent = entry.text;
      delete item.dataset.collapsed;
      nav.appendChild(item);
      used.add(item);
    });
    current.forEach((item) => {
      if (!used.has(item)) nav.appendChild(item);
    });
    if (!restoredQuestGroup) {
      const quest = nav.querySelector('a[data-level][href="#クエスト"]');
      const first = nav.querySelector('a[data-level]');
      if (quest && first && quest !== first) {
        subtree(quest).forEach((node) => nav.insertBefore(node, first));
      }
    }
  }

  function dropPosition(event, target) {
    const rect = target.getBoundingClientRect();
    const y = event.clientY - rect.top;
    if (y < rect.height * 0.28) return 'before';
    if (y > rect.height * 0.72) return 'after';
    return 'inside';
  }

  function clearDropMarks() {
    navItems().forEach(cleanClasses);
    pendingDrop = null;
  }

  function visibleNavItems() {
    return navItems().filter((item) => !item.hidden);
  }

  function closestDropTarget(event) {
    const direct = event.target.closest('a[data-level]');
    if (direct) return direct;
    const items = visibleNavItems();
    if (!items.length) return null;
    const first = items[0];
    const firstRect = first.getBoundingClientRect();
    if (event.clientY <= firstRect.top + firstRect.height / 2) return first;
    let nearest = null;
    let nearestDistance = Infinity;
    items.forEach((item) => {
      const rect = item.getBoundingClientRect();
      const center = rect.top + rect.height / 2;
      const distance = Math.abs(event.clientY - center);
      if (distance < nearestDistance) {
        nearest = item;
        nearestDistance = distance;
      }
    });
    return nearest;
  }

  function moveDragged(target, position) {
    if (!dragged || dragged === target) return;
    const draggedNodes = subtree(dragged);
    if (draggedNodes.includes(target)) return;

    const targetNodes = subtree(target);
    let reference = target;
    let newBase = itemLevel(target);
    if (position === 'after') {
      reference = targetNodes[targetNodes.length - 1].nextElementSibling;
    } else if (position === 'inside') {
      reference = target.nextElementSibling;
      newBase = itemLevel(target) + 1;
      target.dataset.userParent = 'true';
      target.dataset.collapsed = 'false';
    }

    setSubtreeBase(draggedNodes, newBase);
    draggedNodes.forEach((node) => {
      nav.insertBefore(node, position === 'before' ? target : reference);
    });
    refreshToggleClasses();
    clearSelection();
    saveLayout();
  }

  nav.addEventListener('click', (event) => {
    if (event.target.closest('.nav-rename-input,.nav-rename-ok')) return;
    const item = event.target.closest('a[data-level]');
    if (!item) return;
    if (editing) {
      event.preventDefault();
      hoveredItem = item;
      clearSelection();
      return;
    }
    if (!item.classList.contains('is-toggle')) return;
    event.preventDefault();
    item.dataset.collapsed = item.dataset.collapsed === 'true' ? 'false' : 'true';
    item.blur();
    history.replaceState(null, '', location.pathname + location.search);
    applyCollapsedState();
    syncContentVisibility();
  });

  nav.addEventListener('dblclick', (event) => {
    if (!editing) return;
    const item = event.target.closest('a[data-level]');
    if (!item) return;
    event.preventDefault();
    event.stopPropagation();
    renameItem(item);
  });

  function updateHoveredItem(event) {
    hoveredItem = event.target.closest('a[data-level]') || hoveredItem;
  }

  nav.addEventListener('mouseover', updateHoveredItem);
  nav.addEventListener('mousemove', updateHoveredItem);

  document.addEventListener('keydown', (event) => {
    if (renamingItem) return;
    if (event.code !== 'Space') return;
    if (!editing) return;
    if (!hoveredItem || hoveredItem.hidden) return;
    event.preventDefault();
    flashSelection(hoveredItem);
    const now = Date.now();
    if (now - lastSpaceAt < 520) {
      lastSpaceAt = 0;
      renameItem(hoveredItem);
    } else {
      lastSpaceAt = now;
    }
  });

  nav.addEventListener('keydown', (event) => {
    if (!renamingItem) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      finishRename(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      finishRename(false);
    }
  });

  nav.addEventListener('click', (event) => {
    if (!event.target.closest('.nav-rename-ok')) return;
    event.preventDefault();
    finishRename(true);
  });

  nav.addEventListener('dragstart', (event) => {
    if (!editing) return;
    clearInteractionState();
    dragged = event.target.closest('a[data-level]');
    if (!dragged) return;
    dragged.classList.add('dragging');
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', dragged.getAttribute('href') || '');
  });

  nav.addEventListener('dragover', (event) => {
    if (!editing || !dragged) return;
    const target = closestDropTarget(event);
    if (!target || target === dragged || subtree(dragged).includes(target)) return;
    event.preventDefault();
    clearDropMarks();
    let position = dropPosition(event, target);
    if (target === visibleNavItems()[0] && event.clientY <= target.getBoundingClientRect().top + target.getBoundingClientRect().height / 2) {
      position = 'before';
    }
    pendingDrop = { target, position };
    target.classList.add(`drop-${position}`);
  });

  nav.addEventListener('drop', (event) => {
    if (!editing || !dragged) return;
    const target = pendingDrop?.target || closestDropTarget(event);
    if (!target) return;
    event.preventDefault();
    const position = pendingDrop?.position || dropPosition(event, target);
    clearDropMarks();
    moveDragged(target, position);
    clearSelection();
  });

  nav.addEventListener('dragend', () => {
    dragged = null;
    clearDropMarks();
    clearSelection();
  });

  editButton?.addEventListener('click', () => {
    if (renamingItem) finishRename(true);
    clearSelection();
    editing = !editing;
    document.body.classList.toggle('nav-editing', editing);
    editButton.textContent = editing ? '完了' : '編集';
    refreshToggleClasses();
    clearInteractionState();
    setStatus(editing ? '項目を選んで名前変更できます' : '');
  });

  renameButton?.addEventListener('click', () => {
    if (!editing) {
      setStatus('先に編集を押してください');
      clearSelection();
      return;
    }
    renameItem(selectedItem || hoveredItem);
  });

  saveButton?.addEventListener('click', () => {
    if (renamingItem) finishRename(true);
    clearSelection();
    saveLayout();
  });
  resetButton?.addEventListener('click', () => {
    localStorage.removeItem(storageKey);
    location.reload();
  });
  questAddButton?.addEventListener('click', openQuestModal);

  const itemCatalogNode = document.querySelector('#item-catalog');
  const itemCatalog = itemCatalogNode ? JSON.parse(itemCatalogNode.textContent || '{}') : {};
  const itemModal = document.querySelector('#item-modal');
  const itemModalTitle = document.querySelector('#item-modal-title');
  const itemModalBody = document.querySelector('#item-modal-body');
  const itemModalLink = document.querySelector('#item-modal-link');
  const itemModalClose = document.querySelector('.item-modal-close');
  const questPlaceOptionsNode = document.querySelector('#quest-place-options');
  const questPlaceOptions = questPlaceOptionsNode ? JSON.parse(questPlaceOptionsNode.textContent || '[]') : [];
  const questModal = document.querySelector('#quest-modal');
  const questForm = document.querySelector('#quest-form');
  const questPlaceSelect = document.querySelector('#quest-place');
  const questTitleInput = document.querySelector('#quest-title');
  const questLevelInput = document.querySelector('#quest-level');
  const questConditionInput = document.querySelector('#quest-condition');
  const questClearInput = document.querySelector('#quest-clear');
  const questRewardInput = document.querySelector('#quest-reward');
  const questModalClose = document.querySelector('.quest-modal-close');
  const questCancelButton = document.querySelector('#quest-cancel');

  function escapeHtml(value) {
    return String(value || '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[char]));
  }

  function splitLines(value) {
    return String(value || '').split('\n').map((line) => line.trim()).filter(Boolean);
  }

  function loadCustomQuests() {
    try {
      const raw = localStorage.getItem(customQuestStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_error) {
      return [];
    }
  }

  function saveCustomQuests(quests) {
    localStorage.setItem(customQuestStorageKey, JSON.stringify(quests));
  }

  function loadQuestEdits() {
    try {
      const raw = localStorage.getItem(questEditStorageKey);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_error) {
      return {};
    }
  }

  function saveQuestEdits(edits) {
    localStorage.setItem(questEditStorageKey, JSON.stringify(edits));
  }

  function listHtml(lines) {
    const items = (lines || []).filter(Boolean);
    if (!items.length) return '<span class="muted">記載なし</span>';
    return `<ul class="compact-list">${items.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`;
  }

  function customQuestCardHtml(quest) {
    const level = quest.level ? `<span class="card-meta">推奨Lv ${escapeHtml(quest.level)}</span>` : '';
    return `<article class="summary-card custom-quest-card" data-custom-quest-id="${escapeHtml(quest.id)}">`
      + `<h3><span>${escapeHtml(quest.title)}</span>${level}<span class="quest-card-actions"><button class="quest-card-edit" type="button">編集</button><button class="custom-quest-delete" type="button">削除</button></span></h3>`
      + `<div class="summary-block"><strong>発生条件</strong>${listHtml(quest.condition)}</div>`
      + `<div class="summary-block"><strong>クリア条件</strong>${listHtml(quest.clear)}</div>`
      + `<div class="summary-block"><strong>報酬</strong>${listHtml(quest.reward)}</div>`
      + `</article>`;
  }

  function editedQuestCardHtml(quest) {
    const level = quest.level ? `<span class="card-meta">推奨Lv ${escapeHtml(quest.level)}</span>` : '';
    return `<article class="summary-card quest-card quest-card-edited" data-quest-card-id="${escapeHtml(quest.id)}" data-original-quest-card-id="${escapeHtml(quest.id)}">`
      + `<h3><span>${escapeHtml(quest.title)}</span>${level}<span class="quest-card-actions"><button class="quest-card-edit" type="button">編集</button></span></h3>`
      + `<div class="summary-block"><strong>発生条件</strong>${listHtml(quest.condition)}</div>`
      + `<div class="summary-block"><strong>クリア条件</strong>${listHtml(quest.clear)}</div>`
      + `<div class="summary-block"><strong>報酬</strong>${listHtml(quest.reward)}</div>`
      + `</article>`;
  }

  function cardLines(card, label) {
    const block = [...card.querySelectorAll('.summary-block')].find((node) => node.querySelector('strong')?.textContent.trim() === label);
    if (!block) return [];
    const items = [...block.querySelectorAll('li')].map((item) => item.textContent.trim()).filter((text) => text && text !== '記載なし');
    if (items.length) return items;
    const text = block.textContent.replace(label, '').trim();
    return text && text !== '記載なし' ? [text] : [];
  }

  function questFromCard(card) {
    const titleNode = card.querySelector('h3 a, h3 > span');
    const levelText = card.querySelector('.card-meta')?.textContent || '';
    return {
      id: card.dataset.customQuestId || card.dataset.originalQuestCardId || card.dataset.questCardId || '',
      sectionId: card.closest('.place-section')?.id || currentQuestSectionId(),
      title: titleNode?.textContent.trim() || '',
      level: levelText.replace('推奨Lv', '').trim(),
      condition: cardLines(card, '発生条件'),
      clear: cardLines(card, 'クリア条件'),
      reward: cardLines(card, '報酬'),
    };
  }

  function exportEscape(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  }

  function tableMarkup(headers, rows) {
    const head = headers.map((header) => `<th>${exportEscape(header)}</th>`).join('');
    const body = rows.map((row) => `<tr>${row.map((cell) => `<td>${exportEscape(cell).replace(/\n/g, '<br>')}</td>`).join('')}</tr>`).join('');
    return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  }

  function splitExportItems(lines) {
    return (lines || [])
      .flatMap((line) => String(line || '').split(/[／/]+/))
      .map((line) => line.trim())
      .filter(Boolean);
  }

  function questExportPayload() {
    const headers = ['地名', 'クエスト名', '推奨Lv', '発生条件', 'クリア条件', '報酬'];
    const rows = visibleQuestCards().map((card) => {
      const quest = questFromCard(card);
      const place = card.closest('.place-section')?.querySelector('h2')?.textContent.trim().replace(/\s*\/\s*クエスト$/, '') || '';
      return [
        place,
        quest.title,
        quest.level,
        quest.condition.join('\n'),
        quest.clear.join('\n'),
        splitExportItems(quest.reward).join('\n'),
      ];
    });
    return {
      title: 'クエストカード一覧',
      headers,
      rows,
      html: tableMarkup(headers, rows),
    };
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportFilename(title, extension) {
    return `${title}_${new Date().toISOString().slice(0, 10)}.${extension}`;
  }

  function csvEscape(value) {
    const text = String(value ?? '').replace(/\r?\n/g, '\n');
    return `"${text.replace(/"/g, '""')}"`;
  }

  function excelCsvBlob(payload) {
    const rows = [payload.headers, ...payload.rows];
    const csv = rows.map((row) => row.map(csvEscape).join(',')).join('\r\n');
    return new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' });
  }

  function payloadTextLines(payload) {
    const lines = [payload.title, `${payload.rows.length}件 / ${new Date().toLocaleString('ja-JP')}`, ''];
    payload.rows.forEach((row, index) => {
      lines.push(`${index + 1}. ${row[1] || row[0] || ''}`);
      payload.headers.forEach((header, columnIndex) => {
        const value = row[columnIndex];
        if (!value) return;
        const values = String(value).split('\n').map((line) => line.trim()).filter(Boolean);
        if (values.length > 1) {
          lines.push(`${header}:`);
          values.forEach((line) => lines.push(`  - ${line}`));
        } else {
          lines.push(`${header}: ${values[0] || ''}`);
        }
      });
      lines.push('');
    });
    return lines;
  }

  function wrapPdfLine(line, width = 56) {
    const text = String(line || '');
    const chunks = [];
    for (let index = 0; index < text.length; index += width) chunks.push(text.slice(index, index + width));
    return chunks.length ? chunks : [''];
  }

  function utf16Hex(value) {
    let hex = '';
    for (const char of String(value ?? '')) {
      const code = char.codePointAt(0);
      const safe = code > 0xffff ? 0x25a1 : code;
      hex += safe.toString(16).padStart(4, '0');
    }
    return hex;
  }

  function pdfBlob(payload) {
    const pageWidth = 595;
    const pageHeight = 842;
    const margin = 38;
    const lineHeight = 14;
    const maxLines = Math.floor((pageHeight - margin * 2) / lineHeight);
    const pages = [[]];
    payloadTextLines(payload).flatMap((line) => wrapPdfLine(line)).forEach((line) => {
      if (pages[pages.length - 1].length >= maxLines) pages.push([]);
      pages[pages.length - 1].push(line);
    });
    const objects = [null, '', '', 
      '<< /Type /Font /Subtype /Type0 /BaseFont /KozMinPr6N-Regular /Encoding /UniJIS-UCS2-H /DescendantFonts [4 0 R] >>',
      '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /KozMinPr6N-Regular /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 6 >> /FontDescriptor 5 0 R >>',
      '<< /Type /FontDescriptor /FontName /KozMinPr6N-Regular /Flags 4 /Ascent 880 /Descent -120 /CapHeight 700 /ItalicAngle 0 /StemV 80 >>'
    ];
    const addObject = (value) => {
      objects.push(value);
      return objects.length - 1;
    };
    const pageRefs = pages.map((lines) => {
      const content = lines.map((line, index) => `BT /F1 10 Tf 1 0 0 1 ${margin} ${pageHeight - margin - index * lineHeight} Tm <${utf16Hex(line)}> Tj ET`).join('\n');
      const contentRef = addObject(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
      return addObject(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentRef} 0 R >>`);
    });
    objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objects[2] = `<< /Type /Pages /Kids [${pageRefs.map((ref) => `${ref} 0 R`).join(' ')}] /Count ${pageRefs.length} >>`;
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (let index = 1; index < objects.length; index += 1) {
      offsets[index] = pdf.length;
      pdf += `${index} 0 obj\n${objects[index]}\nendobj\n`;
    }
    const xref = pdf.length;
    pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
    for (let index = 1; index < objects.length; index += 1) pdf += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`;
    pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return new Blob([pdf], { type: 'application/pdf' });
  }

  function exportCurrentQuestsAsPdf() {
    const payload = questExportPayload();
    if (!payload.rows.length) {
      alert('エクスポートできる表示中のクエストカードがありません。');
      return;
    }
    downloadBlob(pdfBlob(payload), exportFilename(payload.title, 'pdf'));
  }

  function exportCurrentQuestsAsExcel() {
    const payload = questExportPayload();
    if (!payload.rows.length) {
      alert('エクスポートできる表示中のクエストカードがありません。');
      return;
    }
    downloadBlob(excelCsvBlob(payload), exportFilename(payload.title, 'csv'));
  }

  function ensureQuestEditButtons() {
    document.querySelectorAll('.place-section[id$="_Q"] .quest-card:not(.quest-card-edited)').forEach((card) => {
      if (card.querySelector('.quest-card-edit')) return;
      const heading = card.querySelector('h3');
      if (!heading) return;
      const actions = document.createElement('span');
      actions.className = 'quest-card-actions';
      actions.innerHTML = '<button class="quest-card-edit" type="button">編集</button>';
      heading.appendChild(actions);
    });
  }

  function renderCustomQuests() {
    document.querySelectorAll('.custom-quest-card').forEach((card) => card.remove());
    loadCustomQuests().forEach((quest) => {
      const section = document.getElementById(quest.sectionId);
      const body = section?.querySelector('div');
      if (!body) return;
      body.insertAdjacentHTML('beforeend', customQuestCardHtml(quest));
    });
    ensureQuestEditButtons();
    syncExportTools();
  }

  function renderQuestEdits() {
    document.querySelectorAll('.quest-card-edited').forEach((card) => card.remove());
    document.querySelectorAll('.quest-card[data-quest-card-id]').forEach((card) => {
      card.hidden = false;
      delete card.dataset.questEditHidden;
    });
    const edits = loadQuestEdits();
    Object.values(edits).forEach((quest) => {
      const original = [...document.querySelectorAll('.quest-card[data-quest-card-id]')]
        .find((card) => card.dataset.questCardId === quest.id);
      if (original) {
        original.hidden = true;
        original.dataset.questEditHidden = 'true';
      }
      const section = document.getElementById(quest.sectionId);
      const body = section?.querySelector('div');
      if (!body) return;
      body.insertAdjacentHTML('beforeend', editedQuestCardHtml(quest));
    });
    ensureQuestEditButtons();
    syncExportTools();
  }

  function applyQuestEditHidden() {
    document.querySelectorAll('.quest-card[data-quest-edit-hidden="true"]').forEach((card) => {
      card.hidden = true;
    });
  }

  function populateQuestPlaces() {
    if (!questPlaceSelect || questPlaceSelect.options.length) return;
    questPlaceOptions.forEach((option) => {
      const item = document.createElement('option');
      item.value = option.sectionId;
      item.textContent = option.label;
      questPlaceSelect.appendChild(item);
    });
  }

  function currentQuestSectionId() {
    if (!location.hash) return '';
    try {
      const id = decodeURIComponent(location.hash.slice(1));
      return id.endsWith('_Q') ? id : '';
    } catch (_error) {
      return '';
    }
  }

  function openQuestModal(quest = null, mode = 'add') {
    if (!questModal || !questForm) return;
    populateQuestPlaces();
    questForm.reset();
    editingQuest = quest ? { mode, id: quest.id } : null;
    const title = document.querySelector('#quest-modal-title');
    if (title) title.textContent = quest ? 'クエストカード編集' : 'クエストカード追加';
    const submit = questForm.querySelector('button[type="submit"]');
    if (submit) submit.textContent = quest ? '保存' : '追加';
    const sectionId = quest?.sectionId || currentQuestSectionId();
    if (sectionId && questPlaceSelect && [...questPlaceSelect.options].some((option) => option.value === sectionId)) {
      questPlaceSelect.value = sectionId;
    }
    if (quest) {
      if (questTitleInput) questTitleInput.value = quest.title || '';
      if (questLevelInput) questLevelInput.value = quest.level || '';
      if (questConditionInput) questConditionInput.value = (quest.condition || []).join('\n');
      if (questClearInput) questClearInput.value = (quest.clear || []).join('\n');
      if (questRewardInput) questRewardInput.value = (quest.reward || []).join('\n');
    }
    questModal.classList.remove('hidden');
    questTitleInput?.focus();
  }

  function closeQuestModal() {
    questModal?.classList.add('hidden');
    editingQuest = null;
  }

  function saveQuestForm() {
    if (!questPlaceSelect || !questTitleInput) return;
    const title = questTitleInput.value.trim();
    if (!title) return;
    const wasEditing = !!editingQuest;
    const quest = {
      id: editingQuest?.id || `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      sectionId: questPlaceSelect.value,
      title,
      level: questLevelInput?.value.trim() || '',
      condition: splitLines(questConditionInput?.value),
      clear: splitLines(questClearInput?.value),
      reward: splitLines(questRewardInput?.value),
    };
    if (editingQuest?.mode === 'custom') {
      const quests = loadCustomQuests();
      const index = quests.findIndex((item) => item.id === quest.id);
      if (index >= 0) quests[index] = quest;
      else quests.push(quest);
      saveCustomQuests(quests);
    } else if (editingQuest?.mode === 'generated') {
      const edits = loadQuestEdits();
      edits[quest.id] = quest;
      saveQuestEdits(edits);
    } else {
      const quests = loadCustomQuests();
      quests.push(quest);
      saveCustomQuests(quests);
    }
    renderCustomQuests();
    renderQuestEdits();
    closeQuestModal();
    location.hash = quest.sectionId;
    syncContentVisibility();
    setStatus(wasEditing ? 'クエストを保存しました' : 'クエストを追加しました');
  }

  function deleteCustomQuest(id) {
    const quests = loadCustomQuests().filter((quest) => quest.id !== id);
    saveCustomQuests(quests);
    renderCustomQuests();
    setStatus('クエストを削除しました');
  }

  function openItemModal(key) {
    const item = itemCatalog[key];
    if (!item || !itemModal) return;
    itemModalTitle.textContent = item.title || 'アイテム詳細';
    itemModalBody.innerHTML = (item.sections || []).map((section) => {
      const lines = (section.lines || []).map((line) => `<li>${escapeHtml(line)}</li>`).join('');
      return `<section><h3>${escapeHtml(section.title || '詳細')}</h3><ul>${lines}</ul></section>`;
    }).join('') || '<p class="muted">詳細なし</p>';
    if (itemModalLink) {
      itemModalLink.href = `pages/${item.file}`;
      itemModalLink.hidden = !item.file;
    }
    itemModal.classList.remove('hidden');
    itemModalClose?.focus();
  }

  function closeItemModal() {
    itemModal?.classList.add('hidden');
  }

  document.addEventListener('click', (event) => {
    const editQuestButton = event.target.closest('.quest-card-edit');
    if (editQuestButton) {
      event.preventDefault();
      const card = editQuestButton.closest('.summary-card');
      if (!card) return;
      const mode = card.classList.contains('custom-quest-card') ? 'custom' : 'generated';
      openQuestModal(questFromCard(card), mode);
      return;
    }
    const deleteButton = event.target.closest('.custom-quest-delete');
    if (deleteButton) {
      event.preventDefault();
      const card = deleteButton.closest('.custom-quest-card');
      if (card?.dataset.customQuestId) deleteCustomQuest(card.dataset.customQuestId);
      return;
    }
    const button = event.target.closest('.item-detail-button');
    if (button) {
      event.preventDefault();
      openItemModal(button.dataset.itemKey);
      return;
    }
    if (event.target === questModal || event.target.closest('.quest-modal-close')) {
      event.preventDefault();
      closeQuestModal();
      return;
    }
    if (event.target === itemModal || event.target.closest('.item-modal-close')) {
      event.preventDefault();
      closeItemModal();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && questModal && !questModal.classList.contains('hidden')) {
      closeQuestModal();
      return;
    }
    if (event.key === 'Escape' && itemModal && !itemModal.classList.contains('hidden')) {
      closeItemModal();
    }
  });

  questForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    saveQuestForm();
  });
  questCancelButton?.addEventListener('click', closeQuestModal);
  exportPdf?.addEventListener('click', exportCurrentQuestsAsPdf);
  exportExcel?.addEventListener('click', exportCurrentQuestsAsExcel);

  placeSearch?.addEventListener('input', applyPlaceSearch);
  window.addEventListener('hashchange', syncContentVisibility);
  restoreLayout();
  refreshToggleClasses();
  populateQuestPlaces();
  renderCustomQuests();
  renderQuestEdits();
  ensureQuestEditButtons();
  syncContentVisibility();
})();
