DevTools.ImageAnnotator = (function() {
  const FONT_STACK = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
  // Sizes below are in screen pixels and converted to canvas pixels with scale()
  const HIT_TOLERANCE = 6;
  const HANDLE_SIZE = 5;   // half the side of a resize handle
  const SELECTION_COLOR = '#3b82f6';
  const MAX_HISTORY = 100;

  const state = {
    tool: 'rect',
    color: '#ef4444',
    lineWidth: 4,
    fontSize: 28
  };

  let canvas, ctx, wrap, dropzone, textInput;
  let image = null;
  let shapes = [];
  let history = [];        // snapshots of `shapes` for undo
  let preview = null;
  let drawing = false;
  let start = null;
  let textAnchor = null;
  let editingIndex = null; // text shape being re-edited in the input overlay
  let selected = null;     // index into shapes (Select tool)
  let drag = null;         // { kind: 'move' | 'resize', handle, start, orig, before, moved }
  let colorPicking = false;

  function showError(msg) {
    const box = document.getElementById('annotate-error');
    box.textContent = msg;
    box.classList.remove('hidden');
  }

  function hideError() {
    document.getElementById('annotate-error').classList.add('hidden');
  }

  // --- history -----------------------------------------------------------

  function snapshot() {
    return JSON.parse(JSON.stringify(shapes));
  }

  function pushHistory(snap) {
    history.push(snap || snapshot());
    if (history.length > MAX_HISTORY) history.shift();
  }

  // --- rendering ---------------------------------------------------------

  function render(forExport) {
    if (!image) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0);
    shapes.forEach((s, i) => { if (i !== editingIndex) drawShape(s); });
    if (preview) drawShape(preview);
    if (!forExport && selected !== null && shapes[selected]) drawSelection(shapes[selected]);
  }

  function drawShape(s) {
    ctx.save();
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = s.lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (s.type === 'rect') {
      ctx.strokeRect(s.x, s.y, s.w, s.h);
    } else if (s.type === 'arrow') {
      drawArrow(s);
    } else if (s.type === 'pen') {
      drawPen(s);
    } else if (s.type === 'text') {
      drawText(s);
    }

    ctx.restore();
  }

  function drawArrow(s) {
    const angle = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
    const head = Math.max(14, s.lineWidth * 4);

    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(s.x2, s.y2);
    ctx.lineTo(s.x2 - head * Math.cos(angle - Math.PI / 7), s.y2 - head * Math.sin(angle - Math.PI / 7));
    ctx.lineTo(s.x2 - head * Math.cos(angle + Math.PI / 7), s.y2 - head * Math.sin(angle + Math.PI / 7));
    ctx.closePath();
    ctx.fill();
  }

  function drawPen(s) {
    if (s.points.length === 1) {
      ctx.beginPath();
      ctx.arc(s.points[0].x, s.points[0].y, s.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);
    for (let i = 1; i < s.points.length; i++) {
      ctx.lineTo(s.points[i].x, s.points[i].y);
    }
    ctx.stroke();
  }

  function textFont(s) {
    return `bold ${s.fontSize}px ${FONT_STACK}`;
  }

  function drawText(s) {
    ctx.font = textFont(s);
    ctx.textBaseline = 'top';
    // White halo keeps the text readable over busy screenshots
    ctx.lineWidth = Math.max(3, s.fontSize / 7);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.strokeText(s.text, s.x, s.y);
    ctx.fillStyle = s.color;
    ctx.fillText(s.text, s.x, s.y);
  }

  function drawSelection(s) {
    const k = scale();
    const b = bbox(s);
    const pad = 4 * k;
    ctx.save();
    ctx.strokeStyle = SELECTION_COLOR;
    ctx.lineWidth = 1.5 * k;
    ctx.setLineDash([5 * k, 4 * k]);
    ctx.strokeRect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2);
    ctx.setLineDash([]);

    const r = HANDLE_SIZE * k;
    Object.values(handlesFor(s)).forEach(h => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(h.x - r, h.y - r, r * 2, r * 2);
      ctx.strokeRect(h.x - r, h.y - r, r * 2, r * 2);
    });
    ctx.restore();
  }

  // --- geometry ----------------------------------------------------------

  function textBox(s) {
    ctx.save();
    ctx.font = textFont(s);
    const w = ctx.measureText(s.text).width;
    ctx.restore();
    return { x: s.x, y: s.y, w, h: s.fontSize * 1.15 };
  }

  function boundsOf(points) {
    const xs = points.map(p => p.x);
    const ys = points.map(p => p.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }

  // Bounding box including the stroke width, in canvas pixels
  function bbox(s) {
    if (s.type === 'text') return textBox(s);
    let b;
    if (s.type === 'rect') b = { x: s.x, y: s.y, w: s.w, h: s.h };
    else if (s.type === 'arrow') b = boundsOf([{ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }]);
    else b = boundsOf(s.points);
    const half = s.lineWidth / 2;
    return { x: b.x - half, y: b.y - half, w: b.w + s.lineWidth, h: b.h + s.lineWidth };
  }

  function handlesFor(s) {
    if (s.type === 'rect') {
      return {
        nw: { x: s.x, y: s.y },
        ne: { x: s.x + s.w, y: s.y },
        sw: { x: s.x, y: s.y + s.h },
        se: { x: s.x + s.w, y: s.y + s.h }
      };
    }
    if (s.type === 'arrow') return { start: { x: s.x1, y: s.y1 }, end: { x: s.x2, y: s.y2 } };
    return {};
  }

  function distToSegment(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }

  function inside(p, b, grow) {
    return p.x >= b.x - grow && p.x <= b.x + b.w + grow && p.y >= b.y - grow && p.y <= b.y + b.h + grow;
  }

  // True when the point is on the visible mark (stroke, line, text), not just inside its box
  function hitsMark(s, p, tol) {
    const reach = tol + s.lineWidth / 2;
    if (s.type === 'rect') {
      const outer = { x: s.x, y: s.y, w: s.w, h: s.h };
      const inner = { x: s.x + reach, y: s.y + reach, w: s.w - reach * 2, h: s.h - reach * 2 };
      return inside(p, outer, reach) && !(inner.w > 0 && inner.h > 0 && inside(p, inner, 0));
    }
    if (s.type === 'arrow') return distToSegment(p, { x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }) <= reach;
    if (s.type === 'pen') {
      if (s.points.length === 1) return Math.hypot(p.x - s.points[0].x, p.y - s.points[0].y) <= reach;
      for (let i = 1; i < s.points.length; i++) {
        if (distToSegment(p, s.points[i - 1], s.points[i]) <= reach) return true;
      }
      return false;
    }
    return inside(p, textBox(s), tol / 2);
  }

  // Topmost shape under the point. Strokes win over rectangle interiors, so a mark drawn
  // inside a big box can still be picked
  function shapeAt(p, onlyType) {
    const tol = HIT_TOLERANCE * scale();
    const candidates = shapes.map((s, i) => i).filter(i => !onlyType || shapes[i].type === onlyType).reverse();
    const direct = candidates.find(i => hitsMark(shapes[i], p, tol));
    if (direct !== undefined) return direct;
    const boxed = candidates.find(i => shapes[i].type === 'rect' && inside(p, shapes[i], 0));
    return boxed === undefined ? null : boxed;
  }

  function handleAt(p) {
    if (selected === null) return null;
    const r = (HANDLE_SIZE + 3) * scale();
    const entry = Object.entries(handlesFor(shapes[selected]))
      .find(([, h]) => Math.abs(p.x - h.x) <= r && Math.abs(p.y - h.y) <= r);
    return entry ? entry[0] : null;
  }

  function translated(s, dx, dy) {
    const t = JSON.parse(JSON.stringify(s));
    if (t.type === 'arrow') {
      t.x1 += dx; t.y1 += dy; t.x2 += dx; t.y2 += dy;
    } else if (t.type === 'pen') {
      t.points.forEach(pt => { pt.x += dx; pt.y += dy; });
    } else {
      t.x += dx; t.y += dy;
    }
    return t;
  }

  const OPPOSITE = { nw: 'se', se: 'nw', ne: 'sw', sw: 'ne' };

  function resized(orig, handle, p) {
    const t = JSON.parse(JSON.stringify(orig));
    if (t.type === 'arrow') {
      if (handle === 'start') { t.x1 = p.x; t.y1 = p.y; } else { t.x2 = p.x; t.y2 = p.y; }
      return t;
    }
    // Rectangle: the opposite corner stays put; dragging past it flips the box
    const fixed = handlesFor(orig)[OPPOSITE[handle]];
    t.x = Math.min(fixed.x, p.x);
    t.y = Math.min(fixed.y, p.y);
    t.w = Math.abs(p.x - fixed.x);
    t.h = Math.abs(p.y - fixed.y);
    return t;
  }

  // --- image loading -----------------------------------------------------

  function loadImageSrc(src) {
    const img = new Image();
    img.onload = () => {
      image = img;
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      shapes = [];
      history = [];
      selected = null;
      preview = null;
      hideTextInput();
      hideError();
      wrap.classList.remove('hidden');
      dropzone.classList.add('hidden');
      render();
      updateInfo();
    };
    img.onerror = () => showError('Could not load that image');
    img.src = src;
  }

  function loadFile(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showError('Not an image file');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => loadImageSrc(reader.result);
    reader.onerror = () => showError('Could not read that file');
    reader.readAsDataURL(file);
  }

  function updateInfo() {
    const info = document.getElementById('annotate-info');
    info.textContent = image ? `${image.naturalWidth} x ${image.naturalHeight} px` : '';
  }

  // --- coordinates -------------------------------------------------------

  function scale() {
    const rect = canvas.getBoundingClientRect();
    return rect.width ? canvas.width / rect.width : 1;
  }

  function canvasPoint(e) {
    const rect = canvas.getBoundingClientRect();
    const k = scale();
    return { x: (e.clientX - rect.left) * k, y: (e.clientY - rect.top) * k };
  }

  // --- selection ---------------------------------------------------------

  function select(index) {
    selected = index;
    if (index !== null) syncControls(shapes[index]);
    render();
  }

  // Show the selected mark's style in the toolbar; these become the defaults for new marks too
  function syncControls(s) {
    setColor(s.color, true);
    if (s.type === 'text') {
      state.fontSize = s.fontSize;
      selectClosest('annotate-font-size', s.fontSize);
    } else {
      state.lineWidth = s.lineWidth;
      selectClosest('annotate-width', s.lineWidth);
    }
  }

  function selectClosest(id, value) {
    const el = document.getElementById(id);
    const match = Array.from(el.options).find(o => parseInt(o.value, 10) === value);
    if (match) el.value = match.value;
  }

  // Apply a style change from the toolbar to the selected mark
  function restyleSelected(changes, recordHistory) {
    if (selected === null || !shapes[selected]) return;
    const s = shapes[selected];
    const applicable = {};
    if ('color' in changes) applicable.color = changes.color;
    if ('lineWidth' in changes && s.type !== 'text') applicable.lineWidth = changes.lineWidth;
    if ('fontSize' in changes && s.type === 'text') applicable.fontSize = changes.fontSize;
    if (!Object.keys(applicable).some(key => s[key] !== applicable[key])) return;
    if (recordHistory) pushHistory();
    shapes[selected] = Object.assign({}, s, applicable);
    render();
  }

  function deleteSelected() {
    if (selected === null) return;
    pushHistory();
    shapes.splice(selected, 1);
    selected = null;
    render();
  }

  function nudgeSelected(dx, dy) {
    if (selected === null) return;
    pushHistory();
    shapes[selected] = translated(shapes[selected], dx, dy);
    render();
  }

  // --- pointer interaction -----------------------------------------------

  function onPointerDown(e) {
    if (!image || e.button > 0) return;

    if (state.tool === 'text') {
      // Stop the click's default focus change, which would blur (and commit/hide) the new input
      e.preventDefault();
      // Finish any open label before starting the next one
      if (!textInput.classList.contains('hidden')) commitText();
      const p = canvasPoint(e);
      const existing = shapeAt(p, 'text');
      if (existing !== null) editText(existing);
      else openTextInput(p, { fontSize: state.fontSize, color: state.color });
      return;
    }

    hideTextInput();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* not capturable */ }
    const p = canvasPoint(e);

    if (state.tool === 'select') {
      const handle = handleAt(p);
      const index = handle ? selected : shapeAt(p);
      if (index === null) {
        select(null);
        return;
      }
      if (index !== selected) select(index);
      drag = {
        kind: handle ? 'resize' : 'move',
        handle,
        start: p,
        orig: JSON.parse(JSON.stringify(shapes[index])),
        before: snapshot(),
        moved: false
      };
      return;
    }

    drawing = true;
    start = p;
    if (state.tool === 'pen') {
      preview = { type: 'pen', points: [start], color: state.color, lineWidth: state.lineWidth };
    } else if (state.tool === 'rect') {
      preview = { type: 'rect', x: start.x, y: start.y, w: 0, h: 0, color: state.color, lineWidth: state.lineWidth };
    } else {
      preview = { type: 'arrow', x1: start.x, y1: start.y, x2: start.x, y2: start.y, color: state.color, lineWidth: state.lineWidth };
    }
    render();
  }

  function onPointerMove(e) {
    if (!image) return;
    const p = canvasPoint(e);

    if (drag) {
      const dx = p.x - drag.start.x;
      const dy = p.y - drag.start.y;
      if (!drag.moved && Math.hypot(dx, dy) < 1) return;
      drag.moved = true;
      shapes[selected] = drag.kind === 'move' ? translated(drag.orig, dx, dy) : resized(drag.orig, drag.handle, p);
      render();
      return;
    }

    if (state.tool === 'select') {
      updateSelectCursor(p);
      return;
    }

    if (!drawing) return;
    if (preview.type === 'pen') {
      preview.points.push(p);
    } else if (preview.type === 'rect') {
      preview.x = Math.min(start.x, p.x);
      preview.y = Math.min(start.y, p.y);
      preview.w = Math.abs(p.x - start.x);
      preview.h = Math.abs(p.y - start.y);
    } else {
      preview.x2 = p.x;
      preview.y2 = p.y;
    }
    render();
  }

  function onPointerUp() {
    if (drag) {
      if (drag.moved) {
        // A resize collapsed to nothing would leave an unselectable mark; put it back instead
        const s = shapes[selected];
        const collapsed = drag.kind === 'resize' &&
          ((s.type === 'rect' && s.w < 3 && s.h < 3) || (s.type === 'arrow' && Math.hypot(s.x2 - s.x1, s.y2 - s.y1) < 5));
        if (collapsed) shapes[selected] = drag.orig;
        else pushHistory(drag.before);
      }
      drag = null;
      render();
      return;
    }

    if (!drawing) return;
    drawing = false;

    const s = preview;
    preview = null;

    const tooSmall =
      (s.type === 'rect' && s.w < 3 && s.h < 3) ||
      (s.type === 'arrow' && Math.hypot(s.x2 - s.x1, s.y2 - s.y1) < 5);

    if (!tooSmall) {
      pushHistory();
      shapes.push(s);
    }
    render();
  }

  function onDoubleClick(e) {
    if (!image || (state.tool !== 'select' && state.tool !== 'text')) return;
    const index = shapeAt(canvasPoint(e), 'text');
    if (index === null) return;
    e.preventDefault();
    editText(index);
  }

  const HANDLE_CURSORS = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', start: 'crosshair', end: 'crosshair' };

  function updateSelectCursor(p) {
    const handle = handleAt(p);
    if (handle) canvas.style.cursor = HANDLE_CURSORS[handle];
    else canvas.style.cursor = shapeAt(p) !== null ? 'move' : 'default';
  }

  // --- text input overlay ------------------------------------------------

  function openTextInput(anchor, { value = '', fontSize, color, index = null }) {
    const k = scale();
    textAnchor = anchor;
    editingIndex = index;

    textInput.value = value;
    textInput.style.left = `${anchor.x / k}px`;
    textInput.style.top = `${anchor.y / k}px`;
    textInput.style.fontSize = `${Math.max(11, fontSize / k)}px`;
    textInput.style.color = color;
    textInput.classList.remove('hidden');
    render();
    // Focus after the pointer/mouse events finish so the browser can't move focus back to the page
    setTimeout(() => {
      textInput.focus();
      if (value) textInput.select();
    }, 0);
  }

  function editText(index) {
    const s = shapes[index];
    select(index);
    openTextInput({ x: s.x, y: s.y }, { value: s.text, fontSize: s.fontSize, color: s.color, index });
  }

  function hideTextInput() {
    const wasEditing = editingIndex !== null;
    textInput.classList.add('hidden');
    textAnchor = null;
    editingIndex = null;
    // Re-editing from the Text tool selects the label only for the duration of the edit
    if (state.tool !== 'select') selected = null;
    if (wasEditing) render();
  }

  function commitText() {
    const text = textInput.value.trim();

    if (editingIndex !== null) {
      const index = editingIndex;
      const s = shapes[index];
      if (s && text !== s.text) {
        pushHistory();
        if (text) {
          shapes[index] = Object.assign({}, s, { text });
        } else {
          // Clearing a label's text removes the label
          shapes.splice(index, 1);
          selected = null;
        }
      }
    } else if (text && textAnchor) {
      pushHistory();
      shapes.push({
        type: 'text',
        text,
        x: textAnchor.x,
        y: textAnchor.y,
        color: state.color,
        lineWidth: state.lineWidth,
        fontSize: state.fontSize
      });
    }
    hideTextInput();
    render();
  }

  // --- actions -----------------------------------------------------------

  function undo() {
    if (!history.length) return;
    shapes = history.pop();
    selected = null;
    hideTextInput();
    render();
  }

  function clearShapes() {
    if (!shapes.length) return;
    pushHistory();
    shapes = [];
    selected = null;
    hideTextInput();
    render();
  }

  function reset() {
    image = null;
    shapes = [];
    history = [];
    selected = null;
    preview = null;
    hideTextInput();
    hideError();
    wrap.classList.add('hidden');
    dropzone.classList.remove('hidden');
    updateInfo();
  }

  function flash(btn, label) {
    const original = btn.textContent;
    btn.textContent = label;
    setTimeout(() => { btn.textContent = original; }, 1500);
  }

  function download() {
    if (!image) return showError('Load an image first');
    render(true);
    const link = document.createElement('a');
    link.download = `annotated-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    render();
    link.click();
  }

  function copyImage(btn) {
    if (!image) return showError('Load an image first');
    if (!navigator.clipboard || !window.ClipboardItem) {
      showError('Clipboard image copy is not available in this browser — use Download instead');
      return;
    }
    // toBlob copies the bitmap when called, so the selection outline can come straight back
    render(true);
    canvas.toBlob(blob => {
      navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
        .then(() => flash(btn, 'Copied!'))
        .catch(() => showError('Copy failed (needs a secure context) — use Download instead'));
    }, 'image/png');
    render();
  }

  function setTool(tool) {
    state.tool = tool;
    if (tool !== 'text') hideTextInput();
    if (tool !== 'select' && selected !== null) select(null);
    document.querySelectorAll('[data-annotate-tool]').forEach(btn => {
      const active = btn.dataset.annotateTool === tool;
      btn.classList.toggle('bg-blue-600', active);
      btn.classList.toggle('text-white', active);
      btn.classList.toggle('bg-gray-200', !active);
      btn.classList.toggle('dark:bg-gray-700', !active);
    });
    canvas.style.cursor = tool === 'text' ? 'text' : tool === 'select' ? 'default' : 'crosshair';
  }

  // fromSelection: only reflect the color in the toolbar, don't restyle anything
  function setColor(color, fromSelection) {
    state.color = color;
    document.getElementById('annotate-color').value = color;
    document.querySelectorAll('[data-annotate-color]').forEach(sw => {
      sw.classList.toggle('ring-2', sw.dataset.annotateColor === color);
    });
    if (!fromSelection) restyleSelected({ color }, true);
  }

  function isVisible() {
    const panel = document.querySelector('[data-panel="annotate"]');
    return panel && !panel.classList.contains('hidden');
  }

  function isTypingTarget(el) {
    return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
  }

  function onKeyDown(e) {
    if (!isVisible() || isTypingTarget(document.activeElement)) return;

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undo();
      return;
    }
    if (selected === null || e.metaKey || e.ctrlKey || e.altKey) return;

    const step = e.shiftKey ? 10 : 1;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      deleteSelected();
    } else if (e.key === 'Escape') {
      select(null);
    } else if (e.key === 'Enter' && shapes[selected].type === 'text') {
      e.preventDefault();
      editText(selected);
    } else if (moves[e.key]) {
      e.preventDefault();
      // Arrow steps are screen pixels, so a nudge looks the same at any zoom
      const k = scale();
      nudgeSelected(moves[e.key][0] * k, moves[e.key][1] * k);
    }
  }

  return {
    init() {
      canvas = document.getElementById('annotate-canvas');
      if (!canvas) return;
      ctx = canvas.getContext('2d');
      wrap = document.getElementById('annotate-canvas-wrap');
      dropzone = document.getElementById('annotate-dropzone');
      textInput = document.getElementById('annotate-text-input');

      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerup', onPointerUp);
      canvas.addEventListener('pointercancel', onPointerUp);
      canvas.addEventListener('dblclick', onDoubleClick);

      textInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); commitText(); }
        else if (e.key === 'Escape') { e.preventDefault(); hideTextInput(); }
      });
      textInput.addEventListener('blur', commitText);

      document.querySelectorAll('[data-annotate-tool]').forEach(btn => {
        btn.addEventListener('click', () => setTool(btn.dataset.annotateTool));
      });

      document.querySelectorAll('[data-annotate-color]').forEach(sw => {
        sw.addEventListener('click', () => setColor(sw.dataset.annotateColor));
      });

      // The picker fires `input` continuously while dragging; record one undo step per pick
      const picker = document.getElementById('annotate-color');
      picker.addEventListener('input', e => {
        state.color = e.target.value;
        document.querySelectorAll('[data-annotate-color]').forEach(sw => sw.classList.remove('ring-2'));
        restyleSelected({ color: e.target.value }, !colorPicking);
        colorPicking = true;
      });
      picker.addEventListener('change', () => { colorPicking = false; });

      document.getElementById('annotate-width').addEventListener('change', e => {
        state.lineWidth = parseInt(e.target.value, 10);
        restyleSelected({ lineWidth: state.lineWidth }, true);
      });

      document.getElementById('annotate-font-size').addEventListener('change', e => {
        state.fontSize = parseInt(e.target.value, 10);
        restyleSelected({ fontSize: state.fontSize }, true);
      });

      document.getElementById('annotate-file').addEventListener('change', e => {
        loadFile(e.target.files[0]);
        e.target.value = '';
      });

      document.getElementById('btn-annotate-undo').addEventListener('click', undo);
      document.getElementById('btn-annotate-clear').addEventListener('click', clearShapes);
      document.getElementById('btn-annotate-reset').addEventListener('click', reset);
      document.getElementById('btn-annotate-download').addEventListener('click', download);
      document.getElementById('btn-annotate-copy').addEventListener('click', e => copyImage(e.currentTarget));

      // Drag and drop anywhere on the stage
      const stage = document.getElementById('annotate-stage');
      ['dragenter', 'dragover'].forEach(type => {
        stage.addEventListener(type, e => {
          e.preventDefault();
          dropzone.classList.add('border-blue-500');
        });
      });
      ['dragleave', 'drop'].forEach(type => {
        stage.addEventListener(type, () => dropzone.classList.remove('border-blue-500'));
      });
      stage.addEventListener('drop', e => {
        e.preventDefault();
        loadFile(e.dataTransfer.files[0]);
      });

      // Paste an image from the clipboard while the panel is open
      document.addEventListener('paste', e => {
        if (!isVisible()) return;
        const item = Array.from(e.clipboardData?.items || [])
          .find(i => i.type.startsWith('image/'));
        if (!item) return;
        e.preventDefault();
        loadFile(item.getAsFile());
      });

      document.addEventListener('keydown', onKeyDown);

      setTool(state.tool);
      setColor(state.color, true);
    }
  };
})();
