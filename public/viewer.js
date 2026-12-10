// Proffie Style Viewer: paste a blade style anywhere on the page, or press Paste style, and the
// blade shows it. A style in the address (?S=) is shown when the page opens. The editor's own
// text box (#style) stays on the page, hidden, because style_editor.js reads and writes it.
(function () {
  // The blade is shown lit: the page opens ignited, and every paste plays the ignition again.
  var powerOn = function () { if (!STATE_ON) ClickPower(); };
  var reignite = function () { if (STATE_ON) ClickPower(); ClickPower(); };
  var show = function (s) {
    s = (s || '').trim();
    if (!s) return false;
    FIND('style').value = s;
    Run();
    reignite();
    return true;
  };
  // The blade area is as large as the window allows, keeping a 3 to 1 shape (taller than the
  // editor's 4.3 to 1, for room above and below a swung blade),
  // so the blade fills it at any size: full width, unless the controls below would then fall
  // off the bottom of the window, in which case the height decides.
  var ASPECT = 3;
  var MIN_W = 480;
  var fit = function () {
    var c = FIND('canvas_id');
    var left = c.getBoundingClientRect().left;
    var availW = document.documentElement.clientWidth - 2 * left;
    // Everything that is not the canvas: measured on the content, since the page's own height
    // reads as the window's whenever the content is shorter than the window.
    var table = c.closest('table');
    var below = table.getBoundingClientRect().bottom + window.scrollY + left - c.offsetHeight;
    var availH = window.innerHeight - below;
    var w = availW, h = w / ASPECT;
    if (h > availH && availH > 60) { h = availH; w = h * ASPECT; }
    // Not smaller than this, however small the window: past it the page scrolls.
    if (w < MIN_W) { w = MIN_W; h = w / ASPECT; }
    w = Math.floor(w); h = Math.floor(h);
    // Only the on-screen size: render.js resizes its drawing buffer and camera when it sees the
    // buffer differ from this, and setting the buffer here would hide the change from it.
    c.style.width = w + 'px'; c.style.height = h + 'px';
  };
  // Re-fit on any change of the window's size, however it was made, at most once a frame.
  var queued = false;
  var refit = function () {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; fit(); });
  };
  window.addEventListener('resize', refit);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', refit);
  if (window.ResizeObserver) new ResizeObserver(refit).observe(document.documentElement);
  // Backstop: some window resizes (a maximize, a snap) were seen not to re-fit in a real
  // browser, so the size is also checked twice a second and re-fitted when it changed.
  var lastW = 0, lastH = 0;
  setInterval(function () {
    if (window.innerWidth !== lastW || window.innerHeight !== lastH) {
      lastW = window.innerWidth; lastH = window.innerHeight;
      fit();
    }
  }, 500);
  // Always the editor's dark look (buttons, text), on a black page; not saved as a setting.
  window.addEventListener('DOMContentLoaded', function () {
    setTimeout(function () { document.body.classList.add('dark-mode'); fit(); powerOn(); }, 0);
  });
  document.addEventListener('paste', function (e) {
    // The Variant and Alt boxes take pasted numbers as usual.
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (show(e.clipboardData && e.clipboardData.getData('text'))) e.preventDefault();
  });
  // Lockups are toggle buttons in place of the editor's menu, which stays hidden and still does
  // the work: a button sets the menu and calls OnLockupChange as picking from it would. One is
  // lit at a time; clicking the lit one ends the lockup. Power, which ends a lockup in the
  // editor, unlights them.
  var lockupButtons = Array.prototype.slice.call(document.querySelectorAll('.viewer-lockup'));
  var showLockup = function () {
    lockupButtons.forEach(function (b) {
      b.classList.toggle('button-latched', !!STATE_LOCKUP && STATE_LOCKUP === window[b.dataset.lockup]);
    });
  };
  lockupButtons.forEach(function (b) {
    b.addEventListener('click', function () {
      FIND('LOCKUP').value = STATE_LOCKUP === window[b.dataset.lockup] ? 'LOCKUP_NONE' : b.dataset.lockup;
      OnLockupChange();
      showLockup();
    });
  });
  var editorPower = window.ClickPower;
  window.ClickPower = function () {
    editorPower();
    FIND('LOCKUP').value = 'LOCKUP_NONE';
    showLockup();
  };
  // Preon is a toggle, lit when the page opens. The Power button, turning the blade on with it
  // lit, plays the preon first and ignites PREON_MS later, the editor's stand-in length for any
  // sound (WavLen is 500). Opening the page and pasting a style ignite straight away.
  var PREON_MS = 500;
  var preonOn = true, preonPending = false;
  var preonBtn = document.getElementById('viewer_preon');
  preonBtn.addEventListener('click', function () {
    preonOn = !preonOn;
    preonBtn.classList.toggle('button-latched', preonOn);
  });
  window.ViewerPowerButton = function () {
    if (preonPending) return;
    if (!STATE_ON && preonOn) {
      preonPending = true;
      AddPreon();
      setTimeout(function () { preonPending = false; if (!STATE_ON) ClickPower(); }, PREON_MS);
      return;
    }
    ClickPower();
  };
  // Variant: the mouse wheel over the slider nudges it (256 a notch, 1/128 of the range; Shift for
  // 1 at a time) and a double-click sets it back to 0. Alt: the wheel over the Alt group steps it.
  var slider = document.getElementById('VARIANT_SLIDER');
  slider.addEventListener('wheel', function (e) {
    e.preventDefault();
    var step = e.shiftKey ? 1 : 256;
    updateVariantValue(Variant() + (e.deltaY < 0 ? step : -step));
  }, { passive: false });
  slider.addEventListener('dblclick', function () { updateVariantValue(0); });
  ['ALT', 'ALT_MINUS', 'ALT_PLUS'].forEach(function (id) {
    document.getElementById(id).addEventListener('wheel', function (e) {
      e.preventDefault();
      var v = Alt() + (e.deltaY < 0 ? 1 : -1);
      FIND('ALT').value = Math.max(0, v);
    }, { passive: false });
  });
  // Mouse swings wait for a click: the first click on the blade area turns them on (and fires
  // no clash), later clicks clash or do the selected effect as before, and leaving the area
  // turns them off again. The canvas calls these by name, so the editor's own are wrapped.
  var swinging = false;
  var editorMove = window.mouse_move, editorLeave = window.mouse_leave, editorClick = window.AddClickedEffect;
  // The blade area's tooltip says what a click does now (the editor's own describes hover swings
  // and a settings panel the viewer does not have).
  var setSwinging = function (on) {
    swinging = on;
    FIND('canvas_id').title = on
      ? 'Move the mouse to swing. Click to clash, or to do the selected effect. Move off the blade to stop.'
      : 'Click to swing the blade with your mouse.';
  };
  window.mouse_move = function (e) { if (swinging) editorMove(e); };
  window.mouse_leave = function (e) { setSwinging(false); editorLeave(e); };
  window.AddClickedEffect = function () {
    if (!swinging) { setSwinging(true); return; }
    editorClick();
  };
  window.addEventListener('DOMContentLoaded', function () { setTimeout(function () { setSwinging(false); }, 0); });
  // The button reads the clipboard; where the browser will not allow that, it says how to paste.
  var btn = document.getElementById('viewer_paste');
  btn.addEventListener('click', function () {
    var err = FIND('error_message');
    var ask = function () { err.innerHTML = 'Press Ctrl+V (Cmd+V on a Mac) to paste a style.'; };
    if (!navigator.clipboard || !navigator.clipboard.readText) { ask(); return; }
    navigator.clipboard.readText().then(function (s) {
      if (!show(s)) err.innerHTML = 'The clipboard is empty. Copy a blade style first.';
    }, ask);
  });
})();
