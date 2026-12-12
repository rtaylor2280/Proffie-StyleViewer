// Proffie Style Viewer: paste a blade style anywhere on the page, or press Paste style, and the
// blade shows it. A style in the address (?S=) is shown when the page opens. The editor's own
// text box (#style) stays on the page, hidden, because style_editor.js reads and writes it.
(function () {
  // A click on a slider without dragging sets it back to its start (tilt and twist level, the
  // color the style's own); a drag moves it as usual.
  function clickResets(range, reset) {
    var press = null;
    range.addEventListener('pointerdown', function (e) { press = { x: e.clientX, y: e.clientY, moved: false }; });
    range.addEventListener('pointermove', function (e) {
      if (press && Math.abs(e.clientX - press.x) + Math.abs(e.clientY - press.y) > 3) press.moved = true;
    });
    range.addEventListener('pointerup', function () {
      if (press && !press.moved) reset();
      press = null;
    });
  }
  // The blade is shown lit: the page lights it as it opens, and every paste plays the ignition again.
  // The page opens with the blade off and lights it as Power does (the preon first, when Preon is
  // on), once the font has loaded and the hilt is on screen, so the sounds and the picture start together.
  // With a font loaded and the browser holding sound back until a click, the blade waits, off,
  // with "Click to ignite" over it; that first click lights it and is not also taken as a press
  // of whatever it landed on.
  // The hilt on screen: the first frame render.js draws with it, or 5 seconds, whichever is first.
  var hiltShown = new Promise(function (done) {
    if (window.viewerRenderReady) { done(); return; }
    window.addEventListener('viewer-render-ready', function () { done(); }, { once: true });
    setTimeout(done, 5000);
  });
  // Stepped to from another preset (?newfont=1), the blade stays off and the font plays its font
  // sound, as a saber does on a preset change.
  var newFont = new URLSearchParams(location.search).get('newfont') === '1';
  var start = function () {
    if (newFont) blade.addEffect(EFFECT_NEWFONT, 0.0);
    else if (!STATE_ON) ViewerPowerButton();
  };
  var powerOn = function () {
    Promise.all([ViewerSound.ready, hiltShown]).then(function () {
      if (!ViewerSound.held()) { start(); return; }
      var hint = document.getElementById('viewer_ignite');
      hint.classList.remove('viewer-hidden');
      var swallow = function (e) { e.stopPropagation(); e.preventDefault(); window.removeEventListener('click', swallow, true); };
      window.addEventListener('click', swallow, true);
      ViewerSound.whenHeard().then(function () {
        // A key press lets sound play too; no click is waiting to be swallowed then.
        setTimeout(function () { window.removeEventListener('click', swallow, true); }, 500);
        hint.classList.add('viewer-hidden');
        start();
      });
    });
  };
  var reignite = function () {
    if (STATE_ON) { ViewerSound.quiet = true; ClickPower(); ViewerSound.quiet = false; }
    ClickPower();
  };
  // Every effect the blade gets also plays its sound, when a font is loaded (viewer-sound.js).
  var editorAddEffect = blade.addEffect.bind(blade);
  blade.addEffect = function (type, location) {
    ViewerSound.onEffect(type);
    return editorAddEffect(type, location);
  };
  // A stab gets a random strength of its own, the way the editor gives each clash one.
  var editorStab = window.AddStab;
  window.AddStab = function () {
    current_clash_value = 200 + random(1600);
    current_clash_strength = 100 + random(current_clash_value);
    editorStab();
  };
  var show = function (s) {
    s = expandHelpers((s || '').trim());
    if (!s) return false;
    FIND('style').value = s;
    resetVarAlt();
    Run();
    reignite();
    var err = FIND('error_message');
    var unknown = /^Unknown identifier: (\w+)/.exec(err.textContent || '');
    if (unknown) {
      err.textContent = 'Unknown identifier: ' + unknown[1] + '. If it is a helper from a style ' +
        'library, paste its using line along with the style.';
    }
    return true;
  };
  // Helpers pasted with a style: "using NAME = ...;" and "template<class C = White> using
  // NAME = ...;" lines are taken out of the text, and each use of NAME in the style is written
  // out in full, with its template arguments or their defaults, as the compiler would. A helper
  // may use another.
  function splitArgs(text) {
    var args = [], depth = 0, start = 0;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (c === '<' || c === '(') depth++;
      else if (c === '>' || c === ')') depth--;
      else if (c === ',' && depth === 0) { args.push(text.slice(start, i).trim()); start = i + 1; }
    }
    var last = text.slice(start).trim();
    if (last || args.length) args.push(last);
    return args;
  }
  // The index just past the '>' that closes the '<' at open.
  function closeOf(text, open) {
    for (var i = open, depth = 0; i < text.length; i++) {
      if (text[i] === '<') depth++;
      else if (text[i] === '>' && --depth === 0) return i + 1;
    }
    return -1;
  }
  function expandHelpers(text) {
    if (!/\busing\s+\w+\s*=/.test(text)) return text;
    var src = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    var helpers = {}, cuts = [], re = /\busing\s+(\w+)\s*=/g, m;
    while ((m = re.exec(src))) {
      var end = src.indexOf(';', re.lastIndex);
      if (end < 0) break;
      var h = { body: src.slice(re.lastIndex, end).trim(), params: [] };
      var from = m.index;
      var before = src.slice(0, m.index).replace(/\s+$/, '');
      if (before.charAt(before.length - 1) === '>') {
        for (var i = before.length - 1, depth = 0; i >= 0; i--) {
          if (before[i] === '>') depth++;
          else if (before[i] === '<' && --depth === 0) break;
        }
        var head = before.slice(0, i).replace(/\s+$/, '');
        if (/\btemplate$/.test(head)) {
          from = head.length - 'template'.length;
          splitArgs(before.slice(i + 1, before.length - 1)).forEach(function (p) {
            var eq = p.indexOf('=');
            var name = (eq < 0 ? p : p.slice(0, eq)).trim().split(/\s+/).pop();
            h.params.push({ name: name, def: eq < 0 ? '' : p.slice(eq + 1).trim() });
          });
        }
      }
      helpers[m[1]] = h;
      cuts.push([from, end + 1]);
      re.lastIndex = end + 1;
    }
    for (var c = cuts.length - 1; c >= 0; c--) src = src.slice(0, cuts[c][0]) + src.slice(cuts[c][1]);
    var names = Object.keys(helpers);
    for (var pass = 0; pass < 30; pass++) {
      var changed = false;
      names.forEach(function (name) {
        var h = helpers[name], out = '', at = 0, r = new RegExp('\\b' + name + '\\b', 'g'), hit;
        while ((hit = r.exec(src))) {
          var stop = r.lastIndex, args = [];
          var next = src.slice(stop).match(/^\s*</);
          if (next && h.params.length) {
            var open = stop + next[0].length - 1, close = closeOf(src, open);
            if (close < 0) continue;
            args = splitArgs(src.slice(open + 1, close - 1));
            stop = close;
          }
          var body = h.body;
          h.params.forEach(function (p, k) {
            var v = args[k] ? args[k] : p.def;
            body = body.replace(new RegExp('\\b' + p.name + '\\b', 'g'), v);
          });
          out += src.slice(at, hit.index) + body;
          at = stop;
          r.lastIndex = stop;
          changed = true;
        }
        src = out + src.slice(at);
      });
      if (!changed) break;
    }
    return src.trim();
  }
  // The blade area is as large as the window allows, keeping a 3 to 1 shape (taller than the
  // editor's 4.3 to 1, for room above and below a swung blade),
  // so the blade fills it at any size: full width, unless the controls below would then fall
  // off the bottom of the window, in which case the height decides.
  var ASPECT = 2.4;
  var MIN_W = 480;
  var fit = function () {
    var c = FIND('canvas_id');
    // The area runs edge to edge: the page's margin is taken back on both sides, so the page
    // itself stays the window's width.
    var box = c.parentElement;
    var left = c.getBoundingClientRect().left - (parseFloat(box.style.marginLeft) || 0);
    box.style.marginLeft = box.style.marginRight = -left + 'px';
    var availW = document.documentElement.clientWidth;
    // Everything that is not the canvas: measured on the content, since the page's own height
    // reads as the window's whenever the content is shorter than the window.
    var table = c.closest('table');
    var below = table.getBoundingClientRect().bottom + window.scrollY + left - c.offsetHeight;
    var availH = window.innerHeight - below;
    var w = availW, h = w / ASPECT;
    // A short window takes height off the area, never width, so the blade is never cut off at one side.
    if (h > availH && availH > 60) h = availH;
    // Not smaller than this, however small the window: past it the page scrolls.
    if (w < MIN_W) { w = MIN_W; h = w / ASPECT; }
    // A tilted blade takes more height: the area grows into the room left in the window, and the
    // controls move down, before the blade is made smaller to fit.
    // The tilt slider keeps to the level-size area, so it does not move while it is dragged.
    if (tilt) {
      tilt.style.top = Math.round(h / 2) + 'px';
      tilt.style.height = Math.round(h * 0.6) + 'px';
    }
    // So does the swing slider, near its bottom.
    if (swingRange) swingRange.style.top = Math.round(h - 24) + 'px';
    if (tilt && !swinging) {
      var need = w * Math.abs(Math.sin(tiltRad())) / 0.75;
      if (need > h) h = Math.max(h, Math.min(need, availH));
    }
    w = Math.floor(w); h = Math.floor(h);
    // Only the on-screen size: render.js resizes its drawing buffer and camera when it sees the
    // buffer differ from this, and setting the buffer here would hide the change from it.
    c.style.width = w + 'px'; c.style.height = h + 'px';
    if (tilt && !swinging) setTiltMatrix();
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
  // Always the editor's dark look (buttons, text), on a black page; not saved as a setting. The
  // editor's own dark-mode setting (off unless saved) would switch the page to its light look for
  // a moment as it loads, so it keeps the dark look whatever it is set to.
  if (window.darkState) {
    darkState.update_function = function () {
      document.body.classList.add('dark-mode');
      if (window.structuredView) structuredView.classList.add('dark-mode');
    };
  }
  // The controls show once the first style has run and the layout has been fitted, not before:
  // either alone leaves them unplaced for a frame.
  var styleRan = false, layoutFitted = false;
  var reveal = function () { if (styleRan && layoutFitted) document.body.classList.remove('viewer-loading'); };
  window.addEventListener('DOMContentLoaded', function () {
    setTimeout(function () { document.body.classList.add('dark-mode'); fit(); layoutFitted = true; reveal(); powerOn(); }, 0);
    // In case the style never runs (an error on the first one), the controls still show.
    setTimeout(function () { document.body.classList.remove('viewer-loading'); }, 2000);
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
  var lockupName = function (v) {
    return ['LOCKUP_NORMAL', 'LOCKUP_DRAG', 'LOCKUP_MELT', 'LOCKUP_LIGHTNING_BLOCK'].filter(function (n) {
      return v && window[n] === v;
    })[0] || null;
  };
  var lockupButtons = Array.prototype.slice.call(document.querySelectorAll('.viewer-lockup'));
  var showLockup = function () {
    lockupButtons.forEach(function (b) {
      b.classList.toggle('button-latched', !!STATE_LOCKUP && STATE_LOCKUP === window[b.dataset.lockup]);
    });
    showTwist();
  };
  // Twist: the hilt's rotation, as TwistAngle<N, OFFSET> reads it (ProffieOS's formula, from
  // functions/twist_angle.h), in place of the editor's stand-in that cycles on its own. While a
  // melt is held in a style that uses TwistAngle, a slider turns the hilt.
  var twistDeg = 0;
  var twistBox = document.getElementById('viewer_twist');
  var twistRange = document.getElementById('viewer_twist_range');
  var twistValue = document.getElementById('viewer_twist_value');
  var twistAngleRun = TwistAngleClass.prototype.run;
  TwistAngleClass.prototype.run = function (b) {
    twistAngleRun.call(this, b);
    var a = Math.round(twistDeg * 32768 / 180);
    var v = ((a + (+this.OFFSET || 0)) * (+this.N || 2)) & 0xffff;
    if (v >= 0x8000) v = 0x10000 - v;
    this.var_ = v;
  };
  var setTwist = function (d) {
    twistDeg = +d;
    twistRange.value = twistDeg;
    twistValue.textContent = Math.round(twistDeg) + '°';
  };
  twistRange.addEventListener('input', function () { setTwist(twistRange.value); });
  clickResets(twistRange, function () { setTwist(0); });
  var showTwist = function () {
    var code = FIND('style').value || '';
    var shown = !!(STATE_LOCKUP && STATE_LOCKUP === LOCKUP_MELT && /\bTwistAngle\b/.test(code));
    twistBox.classList.toggle('viewer-hidden', !shown);
    // Each melt starts with the hilt level.
    if (!shown && twistDeg !== 0) setTwist(0);
  };
  var setLockup = function (name) {
    var from = lockupName(STATE_LOCKUP);
    FIND('LOCKUP').value = name || 'LOCKUP_NONE';
    OnLockupChange();
    ViewerSound.lockup(from, lockupName(STATE_LOCKUP));
    showLockup();
  };
  lockupButtons.forEach(function (b) {
    b.addEventListener('click', function () {
      var name = STATE_LOCKUP === window[b.dataset.lockup] ? null : b.dataset.lockup;
      if (name === 'LOCKUP_MELT') closeSliders('melt');
      setLockup(name);
    });
  });
  // One slider at a time: opening Color change, holding a melt (Twist), or opening Volume or
  // Battery closes whichever other one is open, and a held melt ends.
  var closeSliders = function (keep) {
    if (keep !== 'color' && colorOpen) { setColorOpen(false); showColor(); }
    if (keep !== 'melt' && STATE_LOCKUP && STATE_LOCKUP === LOCKUP_MELT) setLockup(null);
    extraButtons.forEach(function (x) { if (x !== keep && x.open && x.setOpen) x.setOpen(false); });
  };
  // Post-off follows a retraction by itself: EFFECT_POSTOFF on the frame the style's retraction
  // (its InOutTrL) finishes, so the blade goes straight into it. A style with no InOutTrL gets it
  // when the retraction sound would end. None if the blade is lit again first, or for a style
  // swap, which turns the blade off and on at once.
  var postoffPending = false, postoffTimer = null, lastInOutRun = 0;
  // Postoff is a toggle, lit when the page opens, like Preon.
  var postoffOn = true;
  var postoffBtn = document.getElementById('viewer_postoff');
  postoffBtn.addEventListener('click', function () {
    postoffOn = !postoffOn;
    postoffBtn.classList.toggle('button-latched', postoffOn);
  });
  var firePostoff = function () {
    if (!postoffPending || STATE_ON) return;
    postoffPending = false;
    clearTimeout(postoffTimer);
    blade.addEffect(EFFECT_POSTOFF, 0.0);
  };
  var inOutRun = InOutTrLClass.prototype.run;
  InOutTrLClass.prototype.run = function (b) {
    var retracting = this.in_active_;
    var r = inOutRun.call(this, b);
    lastInOutRun = performance.now();
    if (retracting && !this.in_active_) firePostoff();
    return r;
  };
  var editorPower = window.ClickPower;
  window.ClickPower = function () {
    editorPower();
    clearTimeout(postoffTimer);
    postoffPending = !STATE_ON && !ViewerSound.quiet && postoffOn;
    if (postoffPending) {
      postoffTimer = setTimeout(function () {
        if (performance.now() - lastInOutRun > 500) firePostoff();
      }, ViewerSound.wavMs('RETRACTION') || WAV_MS.RETRACTION);
    }
    FIND('LOCKUP').value = 'LOCKUP_NONE';
    showLockup();
    if (typeof showAvailable === 'function') showAvailable();
  };
  // Sound lengths (WavLen<>), which the page has no font for: the median of each across 325 real
  // fonts (preon 233 files, out 1066, in 707, pstoff 197), and the editor's 500 ms for the rest.
  var WAV_MS = { PREON: 1880, IGNITION: 1550, RETRACTION: 830, POSTOFF: 2330 };
  var wavMsByEffect = {};
  Object.keys(WAV_MS).forEach(function (k) { wavMsByEffect[window['EFFECT_' + k]] = WAV_MS[k]; });
  var effectName = {};
  Object.keys(window).forEach(function (k) {
    if (/^EFFECT_/.test(k) && typeof window[k] === 'number') effectName[window[k]] = k.slice(7);
  });
  // With a font loaded, the length of the sound itself.
  WavLenClass.prototype.getInteger = function () {
    var e = this.EFFECT && this.EFFECT.getInteger ? this.EFFECT.getInteger(0) : undefined;
    return ViewerSound.wavMs(effectName[e]) || wavMsByEffect[e] || 500;
  };
  // Preon is a toggle, lit when the page opens. The Power button, turning the blade on with it
  // lit, plays the preon first and ignites when its sound would end. Opening the page and
  // pasting a style ignite straight away.
  var PREON_MS = WAV_MS.PREON;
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
      // The preon starts once its sound is loaded, and the blade ignites when that sound ends.
      // A font with no preon sound ignites at once, as a saber does.
      ViewerSound.prepare('PREON').then(function () {
        if (ViewerSound.active && !ViewerSound.has('preon')) {
          preonPending = false;
          if (!STATE_ON) ClickPower();
          return;
        }
        AddPreon();
        setTimeout(function () { preonPending = false; if (!STATE_ON) ClickPower(); },
          ViewerSound.wavMs('PREON') || PREON_MS);
      });
      return;
    }
    ClickPower();
  };
  // Variant: the mouse wheel over the slider nudges it (256 a notch, 1/128 of the range; Shift for
  // 1 at a time) and a click without dragging sets it back to 0. Alt: the wheel over the Alt group steps it.
  var slider = document.getElementById('VARIANT_SLIDER');
  slider.addEventListener('wheel', function (e) {
    e.preventDefault();
    var step = e.shiftKey ? 1 : 256;
    updateVariantValue(Variant() + (e.deltaY < 0 ? step : -step));
  }, { passive: false });
  clickResets(slider, function () { updateVariantValue(0); });
  ['ALT', 'ALT_MINUS', 'ALT_PLUS'].forEach(function (id) {
    document.getElementById(id).addEventListener('wheel', function (e) {
      e.preventDefault();
      var v = Alt() + (e.deltaY < 0 ? 1 : -1);
      FIND('ALT').value = Math.max(0, v);
    }, { passive: false });
  });
  // Variant and Alt show only when the style uses them. Variant is a slider for a color-wheel
  // style (RotateColorsX<Variation, ...>), with the wheel drawn from the style's own color when
  // it can be read, and a stepper for a style that picks from a list (ColorSelect/TrSelect/
  // IntSelect<Variation, ...>). Alt shows for AltF or SyncAltToVariance. A new style starts both
  // at 0.
  var HUES = { Red: [255, 0, 0], Green: [0, 255, 0], Blue: [0, 0, 255],
               Yellow: [255, 255, 0], Cyan: [0, 255, 255], Magenta: [255, 0, 255] };
  var hueOf = function (r, g, b) {
    var max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min;
    if (!c) return null;   // white, grey, black: nothing to rotate
    var h = max === r ? (g - b) / c : max === g ? (b - r) / c + 2 : (r - g) / c + 4;
    return (h * 60 + 360) % 360;
  };
  // The color the wheel turns from: the first Rgb<> or plain named color after the Variation.
  var baseHue = function (code) {
    var at = code.search(/RotateColorsX\s*<\s*Variation\s*,/);
    if (at < 0) return null;
    var rest = code.slice(at).replace(/^RotateColorsX\s*<\s*Variation\s*,\s*/, '');
    var m = rest.match(/^(?:RgbArg\s*<\s*\w+\s*,\s*)?Rgb\s*<\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*>/);
    if (m) return hueOf(+m[1], +m[2], +m[3]);
    var n = rest.match(/^(?:RgbArg\s*<\s*\w+\s*,\s*)?(\w+)/);
    return n && HUES[n[1]] ? hueOf.apply(null, HUES[n[1]]) : null;
  };
  // Effects as buttons, shown only for what the style uses and only while they can happen: a
  // button is "on" (ignited only), "off" (off only) or "any". The editor's own buttons (Clash,
  // Stab, Blast, Force, Boot, NewFont) and the lockup toggles are shown or hidden in place; any
  // other EFFECT_ the style names gets its own button. Effects the page already plays another way
  // (preon, ignition, retraction, the begin and end of a lockup or drag) get no button.
  var styleCode = '';
  var EDITOR_BUTTONS = [
    { fn: 'AddClash',   when: 'on',  uses: /EFFECT_CLASH\b|ClashL\b/ },
    { fn: 'AddStab',    when: 'on',  uses: /EFFECT_STAB\b|StabL\b/ },
    { fn: 'AddBlast',   when: 'on',  uses: /EFFECT_BLAST\b|Blast\w*L\b/ },
    // Force plays when the style uses it or the font has force sounds, as Fett263's prop plays it.
    { fn: 'AddForce',   when: 'on',  uses: /EFFECT_FORCE\b/, sound: 'force' },
    { fn: 'AddBoot',    when: 'off', uses: /EFFECT_BOOT\b/ },
    { fn: 'AddNewfont', when: 'any', uses: /EFFECT_NEWFONT\b/ },
  ];
  EDITOR_BUTTONS.forEach(function (d) {
    d.el = document.querySelector('.page-left button[onclick="' + d.fn + '()"]');
  });
  var LOCKUP_USES = {
    LOCKUP_NORMAL: /LOCKUP_NORMAL\b|LockupL\b/,
    LOCKUP_DRAG: /LOCKUP_DRAG\b|DragL\b/,
    LOCKUP_MELT: /LOCKUP_MELT\b|MeltL\b/,
    LOCKUP_LIGHTNING_BLOCK: /LOCKUP_LIGHTNING_BLOCK\b|LightningBlockL\b/,
  };
  var PLAYED_ELSEWHERE = ['CLASH', 'STAB', 'BLAST', 'FORCE', 'BOOT', 'NEWFONT', 'PREON', 'IGNITION',
    'RETRACTION', 'LOCKUP_BEGIN', 'LOCKUP_END', 'DRAG_BEGIN', 'DRAG_END', 'FAST_ON', 'FAST_OFF',
    'INTERACTIVE_PREON', 'ON', 'OFF', 'POSTOFF'];
  // When Fett263's prop (saber_fett263_buttons.h) fires each effect: twists with a button held
  // fire USER1-4 lit and USER5-8 off; battery and volume levels, and a clash, while off.
  var EFFECT_WHEN = {
    USER1: 'on', USER2: 'on', USER3: 'on', USER4: 'on',
    USER5: 'off', USER6: 'off', USER7: 'off', USER8: 'off',
    POWERSAVE: 'on', QUOTE: 'on', NEXT_QUOTE: 'on', INTERACTIVE_BLAST: 'on',
    BEGIN_BATTLE_MODE: 'on', END_BATTLE_MODE: 'on', BEGIN_AUTO_BLAST: 'on', END_AUTO_BLAST: 'on',
    BATTERY_LEVEL: 'off', VOLUME_LEVEL: 'off', OFF_CLASH: 'off',
  };
  // Effects the style fires itself (TrDoEffect<TRANSITION, EFFECT, ...>, any variant) get no
  // button, since the style plays them when whatever fires them happens; unless the prop fires
  // them too.
  var styleFired = function (code) {
    var out = {}, re = /\bTrDoEffect\w*\s*</g, m;
    while ((m = re.exec(code))) {
      var i = m.index + m[0].length, depth = 1, args = [], start = i;
      for (; i < code.length && depth > 0; i++) {
        var c = code[i];
        if (c === '<') depth++;
        else if (c === '>') { if (--depth === 0) args.push(code.slice(start, i)); }
        else if (c === ',' && depth === 1) { args.push(code.slice(start, i)); start = i + 1; }
      }
      var arg = (args[1] || '').trim();
      if (/^EFFECT_[A-Z0-9_]+$/.test(arg)) out[arg.slice(7)] = true;
    }
    return out;
  };
  // Volume and battery level: a level set with a slider, in place of the editor's stand-ins that
  // cycle on their own. Their buttons open the slider and play the effect, which plays again as
  // the slider moves.
  var LEVELS = {
    VOLUME_LEVEL: { name: 'Volume', value: 100, cls: VolumeLevelClass },
    BATTERY_LEVEL: { name: 'Battery', value: 75, cls: BatteryLevelClass },
  };
  Object.keys(LEVELS).forEach(function (k) {
    var lv = LEVELS[k];
    lv.cls.prototype.getInteger = function () { return Math.min(32768, Math.round(lv.value * 327.68)); };
  });
  var effectsBox = document.getElementById('viewer_effects');
  var extraButtons = [];
  var LABELS = { POWERSAVE: 'Power Save', POSTOFF: 'Post Off' };
  var label = function (name) {
    if (LABELS[name]) return LABELS[name];
    return name.toLowerCase().split('_').map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(' ');
  };
  var buildEffectButtons = function (code) {
    effectsBox.innerHTML = '';
    extraButtons = [];
    var seen = {}, fired = styleFired(code);
    (code.match(/\bEFFECT_[A-Z0-9_]+\b/g) || []).forEach(function (full) {
      var name = full.slice(7);
      if (seen[name] || PLAYED_ELSEWHERE.indexOf(name) >= 0 || window[full] === undefined) return;
      seen[name] = true;
      if (fired[name] && !EFFECT_WHEN[name]) return;
      var play = function () { blade.addEffect(window[full], 0.0); };
      var b = document.createElement('button');
      b.textContent = label(name);
      effectsBox.appendChild(b);
      var x = { el: b, when: EFFECT_WHEN[name] || 'any' };
      var lv = LEVELS[name];
      if (lv) {
        b.textContent = lv.name;
        b.title = 'Shows the ' + lv.name.toLowerCase() + ' level: the slider sets it and the blade shows it. Click again to hide the slider.';
        var box = document.createElement('span');
        box.className = 'viewer-level viewer-hidden';
        var range = document.createElement('input');
        range.type = 'range'; range.min = 0; range.max = 100; range.value = lv.value;
        range.className = 'variant-slider';
        var pct = document.createElement('span');
        pct.className = 'variant-label';
        pct.textContent = lv.value + '%';
        range.addEventListener('input', function () {
          lv.value = +range.value;
          pct.textContent = lv.value + '%';
          play();
        });
        box.appendChild(range); box.appendChild(pct);
        effectsBox.appendChild(box);
        x.setOpen = function (open) {
          x.open = open;
          b.classList.toggle('button-latched', open);
          box.classList.toggle('viewer-hidden', !open);
        };
        b.addEventListener('click', function () {
          if (!x.open) closeSliders(x);
          x.setOpen(!x.open);
          if (x.open) play();
        });
        // A twist of the hilt (right-drag on the blade) moves an open level, as the volume menu
        // does on a saber; the blade shows it at most every 150 ms while it moves.
        var lastShown = 0;
        x.twist = function (deg) {
          lv.value = Math.max(0, Math.min(100, lv.value + deg * 0.25));
          range.value = lv.value;
          pct.textContent = Math.round(lv.value) + '%';
          if (performance.now() - lastShown > 150) { lastShown = performance.now(); play(); }
        };
      } else {
        b.title = 'Plays ' + full + '.';
        b.addEventListener('click', play);
      }
      extraButtons.push(x);
    });
  };
  var fits = function (when) { return when === 'any' || (when === 'on') === !!STATE_ON; };
  var showAvailable = function () {
    EDITOR_BUTTONS.forEach(function (d) {
      var used = d.uses.test(styleCode) || (d.sound && ViewerSound.has && ViewerSound.has(d.sound));
      if (d.el) d.el.classList.toggle('viewer-hidden', !used || !fits(d.when));
    });
    lockupButtons.forEach(function (b) {
      b.classList.toggle('viewer-hidden', !LOCKUP_USES[b.dataset.lockup].test(styleCode) || !STATE_ON);
    });
    extraButtons.forEach(function (x) {
      x.el.classList.toggle('viewer-hidden', !fits(x.when));
      if (x.setOpen && !fits(x.when)) x.setOpen(false);
    });
    showColor();
  };
  // Color change: a button that shows the Color slider (or Variant stepper) while lit.
  var colorBtn = document.getElementById('viewer_color_btn');
  var colorOpen = false, colorUsable = false;
  var setColorOpen = function (open) {
    colorOpen = open;
    colorBtn.classList.toggle('button-latched', open);
  };
  // Color change happens while lit, as in Fett263's prop: the button shows only then, and the
  // slider closes when the blade goes off.
  var showColor = function () {
    if (!STATE_ON && colorOpen) setColorOpen(false);
    colorBtn.classList.toggle('viewer-hidden', !(colorUsable && STATE_ON));
    var show = colorUsable && colorOpen;
    document.getElementById('viewer_var').classList.toggle('viewer-hidden', !show);
    var altShown = !document.getElementById('viewer_alt').classList.contains('viewer-hidden');
    document.querySelector('.variant-alt-container').classList.toggle('viewer-hidden', !show && !altShown);
  };
  colorBtn.addEventListener('click', function () {
    if (!colorOpen) closeSliders('color');
    setColorOpen(!colorOpen);
    showColor();
  });
  var fitControls = function () {
    var code = (FIND('style').value || '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    var wheel = /RotateColorsX\s*<\s*Variation\b/.test(code);
    var list = /\b(?:Color|Tr|Int)Select\s*<\s*Variation\b/.test(code);
    var usesVar = wheel || list || /\bVariation\b/.test(code);
    var usesAlt = /\bAltF\b|\bSyncAltToVariance/.test(code);
    // An argument style with no Variation gets the Color slider on its base color instead.
    argMode = !usesVar && /\bRgbArg\s*<\s*BASE_COLOR_ARG\b/.test(code);
    if (argMode) { usesVar = true; wheel = true; }
    document.querySelector('#viewer_var .variant-label').textContent = (list && !wheel) ? 'Variant' : 'Color';
    var stepper = list && !wheel;
    colorStepper = stepper;
    // Color change is a button; the slider (or stepper) shows only while it is lit.
    colorUsable = usesVar;
    if (!usesVar) setColorOpen(false);
    document.getElementById('viewer_alt').classList.toggle('viewer-hidden', !usesAlt);
    slider.classList.toggle('viewer-hidden', stepper);
    document.getElementById('VARIANT_MINUS').classList.toggle('viewer-hidden', !stepper);
    document.getElementById('VARIANT_PLUS').classList.toggle('viewer-hidden', !stepper);
    // Effects are buttons, shown only for what the style uses and only while they can happen.
    styleCode = code;
    buildEffectButtons(code);
    showAvailable();
    var drawTrack = function (h) {
      slider.classList.toggle('hue-track', h !== null);
      if (h === null) return;
      var stops = [];
      for (var i = 0; i <= 6; i++) stops.push('hsl(' + Math.round(h + i * 60) + ',100%,50%)');
      slider.style.setProperty('--hue-track', 'linear-gradient(to right,' + stops.join(',') + ')');
    };
    if (argMode) {
      // The default is known once the editor has drawn a frame with this style.
      // Tried every 100 ms until the frame has run, for up to 1.5 s.
      drawTrack(null);
      var tries = 0;
      var waitForDefault = function () {
        var d = baseDefault();
        if (d) { drawTrack(hueOf(d[0], d[1], d[2])); return; }
        if (++tries < 15) setTimeout(waitForDefault, 100);
      };
      setTimeout(waitForDefault, 100);
    } else {
      drawTrack(wheel ? baseHue(code) : null);
    }
    styleRan = true;
    reveal();
  };
  // Color for an argument style (RgbArg<BASE_COLOR_ARG, ...> with no Variation): the slider turns
  // the style's own default base color around the wheel and sets BASE_COLOR_ARG to the result, as
  // a preset's color string would. The turn is ProffieOS's Color16::rotate, ported exactly
  // (common/color.h): 0-32768 on the slider is one full turn, 98304 rotate units.
  var argMode = false;
  var f16 = function (n, C, MAX) {
    var k = n % 98304;
    return MAX - Math.trunc(C * Math.max(0, Math.min(Math.min(k, 65536 - k), 16384)) / 16384);
  };
  var rotate16 = function (r, g, b, angle) {
    if (!angle) return [r, g, b];
    var MAX = Math.max(r, g, b), MIN = Math.min(r, g, b), C = MAX - MIN, H;
    if (!C) return [r, g, b];
    if (r === MAX) H = Math.trunc(16384 * (g - b) / C);
    else if (g === MAX) H = Math.trunc(16384 * (b - r) / C) + 16384 * 2;
    else H = Math.trunc(16384 * (r - g) / C) + 16384 * 4;
    H += angle;
    return [f16(5 * 16384 + H, C, MAX), f16(3 * 16384 + H, C, MAX), f16(1 * 16384 + H, C, MAX)];
  };
  var baseDefault = function () {
    var d = default_arguments[BASE_COLOR_ARG + 2];
    if (!d) return null;
    var v = String(d).split(',').map(function (x) { return parseInt(x, 10); });
    return v.length === 3 && v.every(function (x) { return x >= 0; }) ? v : null;
  };
  var applyArgColor = function () {
    if (!argMode) return;
    var d = baseDefault();
    if (!d) return;
    setARG(BASE_COLOR_ARG, rotate16(d[0], d[1], d[2], (Variant() & 0x7fff) * 3).join(','));
  };
  var editorUpdateVariant = window.updateVariantValue;
  window.updateVariantValue = function (v) { editorUpdateVariant(v); applyArgColor(); };
  var resetVarAlt = function () {
    window.ARGUMENTS = ['builtin', '0', '1'];
    window.default_arguments = [];
    updateVariantValue(0);
    FIND('ALT').value = 0;
    setColorOpen(false);
    var menu = FIND('more_effects_menu');
    if (menu.value !== '') { menu.value = ''; menu.dispatchEvent(new Event('change')); }
  };
  var editorRun = window.Run;
  window.Run = function () { var r = editorRun.apply(this, arguments); fitControls(); return r; };
  // Mouse swings wait for a click: the first click on the blade area turns them on (and fires
  // no clash), later clicks clash or do the selected effect as before, and leaving the area
  // turns them off again. The canvas calls these by name, so the editor's own are wrapped.
  var swinging = false;
  var editorMove = window.mouse_move, editorLeave = window.mouse_leave, editorClick = window.AddClickedEffect;
  // The blade area's tooltip says what a click does now (the editor's own describes hover swings
  // and a settings panel the viewer does not have).
  var showLock = null;
  var setSwinging = function (on) {
    swinging = on;
    if (showLock) showLock();
    FIND('canvas_id').title = on
      ? 'Move the mouse to swing. Click to clash. Move off the blade to stop. Hold Shift to swing with no edge (the cursor hides until you let go), or press Shift+S to keep it that way until Shift+S again.'
      : 'Click to swing the blade with your mouse.';
  };
  // While the hilt is being twisted (right button held) the swing holds where it is.
  // The editor's own mouse_move snaps the blade to rest while Shift is down; Shift here keeps a
  // swing going (B-797), so the editor is handed the position only.
  var moveBlade = function (e) { editorMove({ clientX: e.clientX, clientY: e.clientY, shiftKey: false }); };
  window.mouse_move = function (e) { if (swinging && !heldPose && document.pointerLockElement !== FIND('canvas_id')) { moveBlade(e); recordMouse(e); } };
  // The swing speed while swinging with the mouse, in degrees a second as ProffieOS counts it,
  // from how fast the mouse crosses the blade area over the last 100 ms. The drawn blade turns
  // only a few degrees for a long mouse move, so the mouse is scaled to a hand's swing: one
  // blade-area height in 0.4 s reads 450 (a full swing), 2 s reads 90, and under 20 (none) takes 9 s.
  // A twist holds the mouse swing where it is; its own share of swing is added below.
  var DEG_PER_AREA = 180;
  var mouseTrail = [];
  var recordMouse = function (e) {
    var r = FIND('canvas_id').getBoundingClientRect(), d = Math.min(r.width, r.height) || 1;
    var now = performance.now();
    mouseTrail.push({ t: now, x: e.clientX / d, y: e.clientY / d });
    while (mouseTrail.length && now - mouseTrail[0].t > 100) mouseTrail.shift();
  };
  var trailSpeed = function (from, to) {
    var a = mouseTrail[from], b = mouseTrail[to], dt = (b.t - a.t) / 1000;
    if (dt <= 0) return 0;
    return Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y)) / dt * DEG_PER_AREA;
  };
  var mouseSwing = function () {
    var now = performance.now();
    while (mouseTrail.length && now - mouseTrail[0].t > 100) mouseTrail.shift();
    var n = mouseTrail.length;
    if (n < 2) return { speed: 0, accel: 0 };
    var speed = trailSpeed(0, n - 1);
    var accel = n >= 3 ? (speed - trailSpeed(0, Math.floor(n / 2))) * 2 : 0;
    return { speed: speed, accel: accel };
  };
  // Holding the right button on the blade and moving across it twists the hilt: it turns whichever
  // of Twist (melt held), Color (Color change open) and Volume or Battery (open) is showing, half
  // a degree per pixel. A right-click with no movement does nothing, and the browser's menu does
  // not open over the blade.
  var colorStepper = false, twistDrag = null, colorSteps = 0;
  // The hilt itself turns with the twist while the right button is held, and springs back to
  // level when it is let go. A twist makes a little swing sound (see TWIST_SHARE).
  var rollDeg = 0, rollBack = null;
  // Swinging with the mouse, a twist holds the blade at the pose it had when the right button
  // went down and turns it there; it follows the mouse again once it has sprung back.
  var heldPose = null;
  var setRoll = function (d) {
    rollDeg = d;
    if (heldPose) MOVE_MATRIX = Matrix.mkzrot(rollDeg * Math.PI / 180).mult(heldPose);
    else if (!swinging) setTiltMatrix();
  };
  var springBack = function () {
    cancelAnimationFrame(rollBack);
    var from = rollDeg, t0 = performance.now();
    var step = function (t) {
      var k = Math.min(1, (t - t0) / 180);
      setRoll(from * (1 - k) * (1 - k));
      if (k < 1) rollBack = requestAnimationFrame(step);
      else heldPose = null;
    };
    rollBack = requestAnimationFrame(step);
  };
  var twistBy = function (deg) {
    cancelAnimationFrame(rollBack);
    setRoll(rollDeg + deg);
    if (!twistBox.classList.contains('viewer-hidden')) {
      setTwist((((twistDeg + deg + 180) % 360) + 360) % 360 - 180);
    }
    if (colorUsable && colorOpen) {
      if (colorStepper) {
        colorSteps += deg;
        while (Math.abs(colorSteps) >= 45) {
          var step = colorSteps > 0 ? 1 : -1;
          colorSteps -= step * 45;
          updateVariantValue(Math.max(0, Variant() + step));
        }
      } else {
        updateVariantValue(Math.round(((Variant() + deg * 32768 / 360) % 32768 + 32768) % 32768));
      }
    }
    extraButtons.forEach(function (x) { if (x.open && x.twist) x.twist(deg); });
  };
  var bladeArea = FIND('canvas_id');
  bladeArea.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  bladeArea.addEventListener('pointerdown', function (e) {
    if (e.button !== 2) return;
    twistDrag = { x: e.clientX, y: e.clientY };
    if (swinging && !heldPose) heldPose = MOVE_MATRIX;
    colorSteps = 0;
    bladeArea.setPointerCapture(e.pointerId);
  });
  // Only movement across the blade twists, across the way the blade points on screen now (tilted,
  // or held where a mouse swing left it): read from the matrix the blade is drawn with, whose
  // second column is the blade's direction. A blade pointing straight at the viewer has no
  // direction on screen; then up and down twist. Toward the blade's upper side is a positive twist.
  var bladeOnScreen = function () {
    var m = getSaberMove().values, x = -m[4], y = m[5], len = Math.sqrt(x * x + y * y);
    return len < 0.2 ? { x: 1, y: 0 } : { x: x / len, y: y / len };
  };
  bladeArea.addEventListener('pointermove', function (e) {
    if (!twistDrag || !(e.buttons & 2)) return;
    var dx = e.clientX - twistDrag.x, dy = e.clientY - twistDrag.y;
    twistDrag.x = e.clientX; twistDrag.y = e.clientY;
    var b = bladeOnScreen();
    var across = dx * b.y - dy * b.x;
    if (across) { twistBy(across * 0.5); recordTwist(across * 0.5); }
  });
  // Twist on and twist off, as Fett263's prop does them: a twist of 60 degrees or more to either
  // side, let go, ignites an unlit blade straight away, with no preon, and retracts a lit one,
  // with no post-off.
  // A lit blade does not retract while the twist is turning a lockup, Color change, or an open
  // Volume or Battery.
  var TWIST_ON_OFF_DEG = 60;
  var letGoOfTwist = function () {
    if (Math.abs(rollDeg) >= TWIST_ON_OFF_DEG && !preonPending) {
      if (!STATE_ON) ClickPower();
      else if (!STATE_LOCKUP && !(colorUsable && colorOpen) && !extraButtons.some(function (x) { return x.open && x.twist; })) {
        ClickPower();
        clearTimeout(postoffTimer);
        postoffPending = false;
      }
    }
    springBack();
  };
  var endTwist = function (e) { if (twistDrag && e.button === 2) { twistDrag = null; letGoOfTwist(); } };
  bladeArea.addEventListener('pointerup', endTwist);
  bladeArea.addEventListener('pointercancel', function () { twistDrag = null; springBack(); });
  // Shift held while swinging takes the mouse (pointer lock): the cursor hides and the mouse's
  // own movement swings the blade, with no edge to the area or the window. The blade's pose follows
  // a position kept within half an area of the blade area; the swing speed follows the movement.
  // Letting go of Shift gives the cursor back where it was, and the swing goes on there. [B-797]
  // Shift+S keeps it that way without holding Shift, until Shift+S again (or Esc, which the
  // browser uses to give the mouse back).
  var keepMouse = false;
  var shiftHeld = false, overBlade = false, lastX = 0, lastY = 0, lockX = 0, lockY = 0, runX = 0, runY = 0;
  var stopSwinging = function (e) { heldPose = null; setSwinging(false); editorLeave(e); applyTilt(); };
  var locked = function () { return document.pointerLockElement === bladeArea; };
  var takeMouse = function () {
    if (!swinging || !(shiftHeld || keepMouse) || locked() || !bladeArea.requestPointerLock) return;
    lockX = runX = lastX; lockY = runY = lastY;
    try { var p = bladeArea.requestPointerLock(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  };
  var giveMouseBack = function () { if (locked()) document.exitPointerLock(); };
  bladeArea.addEventListener('mouseenter', function () { overBlade = true; });
  window.mouse_leave = function (e) {
    overBlade = false;
    if (twistDrag || locked()) return;
    stopSwinging(e);
  };
  document.addEventListener('mousemove', function (e) {
    if (!locked()) { lastX = e.clientX; lastY = e.clientY; return; }
    if (!swinging || heldPose) return;
    var r = bladeArea.getBoundingClientRect(), padX = r.width / 2, padY = r.height / 2;
    lockX = Math.max(r.left - padX, Math.min(r.right + padX, lockX + e.movementX));
    lockY = Math.max(r.top - padY, Math.min(r.bottom + padY, lockY + e.movementY));
    // Past the edge the pose stops, so the speed is read from the movement, which has no edge.
    runX += e.movementX; runY += e.movementY;
    moveBlade({ clientX: lockX, clientY: lockY }); recordMouse({ clientX: runX, clientY: runY });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Shift') { shiftHeld = true; takeMouse(); return; }
    if (e.shiftKey && e.code === 'KeyS' && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(e)) {
      // Shift+S is the swing lock, not a stab.
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.repeat) return;
      keepMouse = !keepMouse;
      showLock();
      if (keepMouse) { if (!swinging) window.AddClickedEffect(); else takeMouse(); }
      else if (!shiftHeld) giveMouseBack();
    }
  });
  document.addEventListener('keyup', function (e) {
    if (e.key !== 'Shift') return;
    shiftHeld = false;
    if (!keepMouse) giveMouseBack();
  });
  // In Studio, Escape closes the viewer, so the app is told while the mouse is held and its Escape
  // gives the mouse back first.
  var studio = window.jmtStudio || {};
  var lockBadge = document.getElementById('viewer_swinglock');
  // A mouse swing shows the hint, quiet; the mouse held shows the mode, in blue.
  showLock = function () {
    if (!lockBadge) return;
    var held = locked();
    lockBadge.classList.toggle('viewer-hidden', !held && !swinging);
    lockBadge.classList.toggle('hint', !held);
    lockBadge.textContent = held ? (keepMouse ? 'Swing lock (Esc)' : 'Swinging (release)') : 'Swinging (hold Shift)';
  };
  document.addEventListener('pointerlockchange', function () {
    if (!locked()) keepMouse = false;
    showLock();
    if (typeof studio.mouseHeld === 'function') studio.mouseHeld(locked());
  });
  if (typeof studio.onReleaseMouse === 'function') studio.onReleaseMouse(function () { keepMouse = false; giveMouseBack(); });
  window.addEventListener('blur', function () { shiftHeld = false; keepMouse = false; giveMouseBack(); });
  window.AddClickedEffect = function () {
    if (!swinging) { tilt.value = 0; swingRange.value = 0; drawSwingTrack(); applyTilt(); setSwinging(true); takeMouse(); return; }
    editorClick();
  };
  window.addEventListener('DOMContentLoaded', function () { setTimeout(function () { setSwinging(false); }, 0); });
  // Tilt: the slider at the left of the blade area angles the blade up or down, from straight
  // down (-90) to straight up (90). The blade turns about its middle and shrinks as it tilts, so
  // it stays inside the area, and BladeAngle<> reads the same angle. A click without a drag sets
  // it level again. Swinging with the mouse leaves it at the tilt afterwards.
  var tilt = document.getElementById('viewer_tilt');
  var tiltRad = function () { return (+tilt.value) * Math.PI / 180; };
  // The track is filled from level (the middle) to the thumb, up or down.
  var drawTiltTrack = function () {
    var at = 50 + (+tilt.value) * 50 / 90, lo = Math.min(50, at), hi = Math.max(50, at);
    tilt.style.setProperty('--tilt-track', 'linear-gradient(to top, #333 ' + lo + '%, #025192 ' + lo +
      '%, #025192 ' + hi + '%, #333 ' + hi + '%)');
  };
  var applyTilt = function () { drawTiltTrack(); fit(); };
  var setTiltMatrix = function () {
    var a = tiltRad(), c = FIND('canvas_id');
    // The blade's height on screen at a tilt, kept within 75% of the area's height for the glow.
    var room = 0.75 * (c.clientWidth ? c.clientHeight / c.clientWidth : 1 / ASPECT);
    var sin = Math.abs(Math.sin(a));
    var k = sin > room ? room / sin : 1;
    var scale = Matrix.fromValues(k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1);
    // The hilt turned on its own axis while it is being twisted (right-drag).
    // (In the editor's Matrix, A.mult(B) turns by A first, so the spin about the blade's own axis
    // goes on the left.)
    MOVE_MATRIX = Matrix.mkzrot(rollDeg * Math.PI / 180).mult(Matrix.mkxrot(a).mult(scale));
  };
  var bladeAngleRun = BladeAngleXClass.prototype.run;
  BladeAngleXClass.prototype.run = function (blade) {
    if (IN_FRAME) return bladeAngleRun.call(this, blade);
    var keep = BLADE_ANGLE;
    IN_FRAME = true; BLADE_ANGLE = tiltRad();
    try { return bladeAngleRun.call(this, blade); } finally { IN_FRAME = false; BLADE_ANGLE = keep; }
  };
  clickResets(tilt, function () { tilt.value = 0; applyTilt(); });
  // Swing: the slider at the bottom right sets a steady swing speed, 0 (still) to 800 degrees a
  // second, for SwingSpeed<> and the like, in place of the editor's stand-in that speeds up and
  // slows down on its own. A steady swing has no acceleration. While swinging with the mouse, the
  // blade's own turning sets both. A click without a drag stops it.
  var swingRange = document.getElementById('viewer_swing');
  var drawSwingTrack = function () {
    var at = (+swingRange.value) * 100 / 800;
    swingRange.style.setProperty('--swing-track', 'linear-gradient(to right, #025192 ' + at + '%, #333 ' + at + '%)');
  };
  // A twist adds a quarter of its own speed to the swing: ProffieOS leaves a pure spin about the
  // blade out, but a hand never twists purely, so a quick twist makes a soft swing. The spring
  // back when the button is let go makes none.
  // A tilt from the Up and Down keys, and its return to level, is a swing in full.
  var TWIST_SHARE = 0.25;
  // Degrees moved, kept for 100 ms; the speed is their sum over that time, in degrees a second.
  var makeTrail = function (share) {
    var trail = [];
    var trim = function (now) { while (trail.length && now - trail[0].t > 100) trail.shift(); };
    return {
      add: function (deg) { var now = performance.now(); trail.push({ t: now, deg: Math.abs(deg) }); trim(now); },
      speed: function () {
        trim(performance.now());
        if (trail.length < 2) return 0;
        var deg = 0;
        for (var i = 1; i < trail.length; i++) deg += trail[i].deg;
        var dt = (trail[trail.length - 1].t - trail[0].t) / 1000;
        return dt > 0 ? deg / dt * share : 0;
      },
    };
  };
  var twistTrail = makeTrail(TWIST_SHARE), tiltTrail = makeTrail(1);
  var recordTwist = twistTrail.add, recordTilt = tiltTrail.add;
  window.get_swing_speed = function () {
    return (swinging ? mouseSwing().speed : +swingRange.value) + twistTrail.speed() + tiltTrail.speed();
  };
  window.get_swing_accel = function () { return swinging ? mouseSwing().accel : 0; };
  clickResets(swingRange, function () { swingRange.value = 0; drawSwingTrack(); });
  swingRange.addEventListener('input', drawSwingTrack);
  drawSwingTrack();
  tilt.addEventListener('input', function () { drawTiltTrack(); if (!swinging) applyTilt(); });
  drawTiltTrack();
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
  // Force, once the font's sounds are known.
  ViewerSound.ready.then(function () { showAvailable(); });
  // Keys, each doing what its button does and only while that button shows: Space power, C clash,
  // S stab, B blast, F force; Q a quote when the font has quote sounds; T the track, on and off; L lockup, D drag, M melt and K lightning block while the key is held;
  // Up and Down tilt the blade while held and bring it back level when let go (only the tilt slider
  // holds an angle). Left and Right twist the hilt, lit or not. Nothing happens while
  // typing in a box, and Escape is left to the window (Studio closes the viewer with it).
  // Opened from a preset in Studio (?presets=1), N or > (or .) steps to the next preset and P or <
  // (or ,) to the one before, while the blade is off: Studio sends that preset's style and font.
  var params = new URLSearchParams(location.search);
  var presetSteps = params.get('presets') === '1' && window.jmtStudio && typeof window.jmtStudio.step === 'function';
  var currentTrack = params.get('track') || '';
  // A preset step from Studio, in place: the new style goes in as a paste does, with the blade
  // left off, the new font's sounds take over from the old, and the font plays its font sound.
  // The hilt and the picture stay up throughout.
  // Closed with the window's X in Studio: a lit blade retracts first, with its sound and no
  // post-off, and the window closes when the retraction ends; off, it closes at once.
  if (window.jmtStudio && typeof window.jmtStudio.onRetract === 'function') {
    window.jmtStudio.onRetract(function () {
      if (!STATE_ON || preonPending) { window.jmtStudio.closeNow(); return; }
      if (STATE_LOCKUP) setLockup(null);
      ClickPower();
      clearTimeout(postoffTimer);
      postoffPending = false;
      var ms = ViewerSound.wavMs('RETRACTION') || WAV_MS.RETRACTION || 800;
      setTimeout(function () { window.jmtStudio.closeNow(); }, ms + 150);
    });
  }
  if (window.jmtStudio && typeof window.jmtStudio.onSwap === 'function') {
    window.jmtStudio.onSwap(function (d) {
      d = d || {};
      if (STATE_LOCKUP) setLockup(null);
      if (STATE_ON) { ViewerSound.quiet = true; ClickPower(); ViewerSound.quiet = false; }
      try { ViewerSound.dispose(); } catch (e) {}
      window.ViewerSound = window.makeViewerSound(d.font || null);
      currentTrack = d.track || '';
      var code = expandHelpers(String(d.style || '').trim());
      if (code) { FIND('style').value = code; resetVarAlt(); Run(); }
      ViewerSound.ready.then(function () {
        showAvailable();
        if (window.EFFECT_NEWFONT !== undefined) blade.addEffect(EFFECT_NEWFONT, 0.0);
      });
    });
  }
  var shows = function (el) { return !!el && el.offsetParent !== null && !el.disabled; };
  var press = function (fn) {
    var d = EDITOR_BUTTONS.filter(function (x) { return x.fn === fn; })[0];
    if (d && shows(d.el)) window[fn]();
  };
  var LOCKUP_KEYS = { l: 'LOCKUP_NORMAL', d: 'LOCKUP_DRAG', m: 'LOCKUP_MELT', k: 'LOCKUP_LIGHTNING_BLOCK' };
  var heldLockupKey = null, twistKeys = 0, tiltKeys = 0, tiltBack = null;
  // Up or Down held turns the blade at a steady TILT_SPEED degrees a second until it reaches 90,
  // so it swings the whole way out; let go, it springs back level at a steady BACK_SPEED.
  var TILT_SPEED = 150, BACK_SPEED = 320;
  var holdTilt = function (dir) {
    var last = performance.now();
    var step = function (t) {
      var was = +tilt.value;
      var next = Math.max(-90, Math.min(90, was + dir * TILT_SPEED * (t - last) / 1000));
      last = t;
      tilt.value = next;
      recordTilt(+tilt.value - was);
      applyTilt();
      if (tiltKeys && Math.abs(next) < 90) tiltBack = requestAnimationFrame(step);
    };
    tiltBack = requestAnimationFrame(step);
  };
  var levelTilt = function () {
    cancelAnimationFrame(tiltBack);
    var from = +tilt.value, t0 = performance.now();
    var ms = Math.max(100, Math.abs(from) / BACK_SPEED * 1000);
    var step = function (t) {
      var k = Math.min(1, (t - t0) / ms);
      var was = +tilt.value;
      tilt.value = Math.round(from * (1 - k));
      recordTilt(+tilt.value - was);
      applyTilt();
      if (k < 1) tiltBack = requestAnimationFrame(step);
    };
    tiltBack = requestAnimationFrame(step);
  };
  var typing = function (e) {
    var t = e.target;
    return t && (t.tagName === 'INPUT' && !/^(range|button|checkbox)$/.test(t.type) || t.tagName === 'TEXTAREA' || t.isContentEditable);
  };
  // Record GIF: a 3-second countdown over the blade, then 5 seconds of the blade area at 15 frames
  // a second, 600 pixels wide, made into a GIF in the page (gifenc) and saved as a download. The
  // frames come from the canvas's own stream, since the canvas clears itself after each frame.
  var gifBtn = FIND('viewer_gif'), countdown = FIND('viewer_countdown');
  var GIF_SECONDS = 5, GIF_FPS = 15, GIF_WIDTH = 600;
  var recordingGif = false;
  var sleepMs = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var recordGif = async function () {
    if (recordingGif) return;
    recordingGif = true;
    var label = gifBtn.textContent;
    gifBtn.classList.add('recording');
    try {
      for (var n = 3; n > 0; n--) {
        countdown.textContent = String(n);
        countdown.classList.remove('viewer-hidden');
        await sleepMs(1000);
      }
      countdown.classList.add('viewer-hidden');
      var canvas = FIND('canvas_id');
      var video = document.createElement('video');
      video.muted = true;
      video.srcObject = canvas.captureStream(GIF_FPS);
      await video.play();
      var w = GIF_WIDTH, h = Math.round(GIF_WIDTH * canvas.height / canvas.width);
      var grab = document.createElement('canvas');
      grab.width = w; grab.height = h;
      var g2 = grab.getContext('2d', { willReadFrequently: true });
      var frames = [], total = GIF_SECONDS * GIF_FPS, t0 = performance.now();
      for (var i = 0; i < total; i++) {
        var left = Math.ceil(GIF_SECONDS - (performance.now() - t0) / 1000);
        gifBtn.textContent = 'Recording ' + Math.max(1, left) + 's';
        g2.drawImage(video, 0, 0, w, h);
        frames.push(g2.getImageData(0, 0, w, h).data);
        var next = t0 + (i + 1) * 1000 / GIF_FPS;
        await sleepMs(Math.max(0, next - performance.now()));
      }
      video.srcObject.getTracks().forEach(function (tr) { tr.stop(); });
      gifBtn.textContent = 'Saving';
      await sleepMs(0);
      var lib = await import('./gifenc.esm.js');
      var gif = lib.GIFEncoder();
      for (var k = 0; k < frames.length; k++) {
        var palette = lib.quantize(frames[k], 256);
        gif.writeFrame(lib.applyPalette(frames[k], palette), w, h, { palette: palette, delay: Math.round(1000 / GIF_FPS) });
        if (k % 10 === 9) await sleepMs(0);
      }
      gif.finish();
      var blob = new Blob([gif.bytes()], { type: 'image/gif' });
      var a = document.createElement('a');
      // The name carries the local date and time, as the computer's clock shows them.
      var d = new Date(), two = function (x) { return String(x).padStart(2, '0'); };
      var stamp = d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + '-'
        + two(d.getHours()) + '-' + two(d.getMinutes()) + '-' + two(d.getSeconds());
      a.href = URL.createObjectURL(blob);
      a.download = 'proffie-style-' + stamp + '.gif';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
    } catch (e) {
      console.log('GIF not recorded: ' + e);
    } finally {
      countdown.classList.add('viewer-hidden');
      gifBtn.classList.remove('recording');
      gifBtn.textContent = label;
      recordingGif = false;
    }
  };
  gifBtn.addEventListener('click', recordGif);
  // Help: the sheet over the page. While it is open, keys do nothing but Escape, which closes it.
  // A tool that opens the viewer can add its own section (window.jmtStudio.help: a title and lines,
  // with keys written in square brackets, [N]), and is told when the sheet opens and closes, so its
  // own Escape closes the sheet first.
  var helpSheet = FIND('viewer_help_sheet');
  var helpOpen = function () { return !helpSheet.classList.contains('viewer-hidden'); };
  var setHelp = function (open) {
    helpSheet.classList.toggle('viewer-hidden', !open);
    if (window.jmtStudio && typeof window.jmtStudio.helpOpen === 'function') window.jmtStudio.helpOpen(!!open);
  };
  FIND('viewer_help').addEventListener('click', function () { setHelp(!helpOpen()); });
  FIND('viewer_help_close').addEventListener('click', function () { setHelp(false); });
  helpSheet.addEventListener('mousedown', function (e) { if (e.target === helpSheet) setHelp(false); });
  if (window.jmtStudio && typeof window.jmtStudio.onCloseHelp === 'function') window.jmtStudio.onCloseHelp(function () { setHelp(false); });
  var extra = window.jmtStudio && window.jmtStudio.help;
  if (extra && extra.title && Array.isArray(extra.lines)) {
    var box = FIND('viewer_help_extra');
    var h = document.createElement('h3');
    h.textContent = String(extra.title);
    box.appendChild(h);
    extra.lines.forEach(function (line) {
      var p = document.createElement('p');
      String(line).split(/(\[[^\]]{1,12}\])/).forEach(function (part) {
        var m = /^\[([^\]]+)\]$/.exec(part);
        if (m) { var k = document.createElement('kbd'); k.textContent = m[1]; p.appendChild(k); }
        else if (part) p.appendChild(document.createTextNode(part));
      });
      box.appendChild(p);
    });
  }
  document.addEventListener('keydown', function (e) {
    if (helpOpen()) { if (e.key === 'Escape') setHelp(false); return; }
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === ' ') { e.preventDefault(); if (!e.repeat) ViewerPowerButton(); return; }
    var stepDir = { n: 1, '>': 1, '.': 1, p: -1, '<': -1, ',': -1 }[k];
    if (stepDir) {
      if (presetSteps && !STATE_ON && !e.repeat) { e.preventDefault(); window.jmtStudio.step(stepDir); }
      return;
    }
    if (k === 'ArrowUp' || k === 'ArrowDown') {
      e.preventDefault();
      if (e.repeat && tiltKeys) return;
      cancelAnimationFrame(tiltBack);
      tiltKeys++;
      holdTilt(k === 'ArrowUp' ? 1 : -1);
      return;
    }
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      e.preventDefault();
      var deg = k === 'ArrowRight' ? 6 : -6;
      // Swinging with the mouse, the twist holds the blade where it is, as the right button does.
      if (swinging && !heldPose) heldPose = MOVE_MATRIX;
      twistKeys++;
      twistBy(deg); recordTwist(deg);
      return;
    }
    if (e.repeat) return;
    if (k === 'c') press('AddClash');
    else if (k === 's') press('AddStab');
    else if (k === 'b') press('AddBlast');
    else if (k === 'f') press('AddForce');
    else if (k === 'q') { if (ViewerSound.has && ViewerSound.has('quote') && window.EFFECT_QUOTE !== undefined) blade.addEffect(EFFECT_QUOTE, 0.0); }
    else if (k === 't') { if (ViewerSound.track) ViewerSound.track(currentTrack); }
    else if (LOCKUP_KEYS[k] && !heldLockupKey) {
      var b = lockupButtons.filter(function (x) { return x.dataset.lockup === LOCKUP_KEYS[k]; })[0];
      if (!shows(b)) return;
      if (LOCKUP_KEYS[k] === 'LOCKUP_MELT') closeSliders('melt');
      heldLockupKey = k;
      setLockup(LOCKUP_KEYS[k]);
    }
  });
  document.addEventListener('keyup', function (e) {
    var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === heldLockupKey) {
      heldLockupKey = null;
      if (STATE_LOCKUP === window[LOCKUP_KEYS[k]]) setLockup(null);
    }
    if ((k === 'ArrowLeft' || k === 'ArrowRight') && twistKeys) { twistKeys = 0; letGoOfTwist(); }
    if ((k === 'ArrowUp' || k === 'ArrowDown') && tiltKeys) {
      tiltKeys = 0;
      // Swing on: with the blade off, tilted 45 degrees or more up or down with the keys and let
      // go, it ignites as it swings back, with no preon.
      if (!STATE_ON && !preonPending && Math.abs(+tilt.value) >= SWING_ON_DEG) ClickPower();
      levelTilt();
    }
  });
  var SWING_ON_DEG = 45;
  // The window losing focus ends a held key's lockup, as letting go would.
  window.addEventListener('blur', function () {
    if (heldLockupKey) { var k = heldLockupKey; heldLockupKey = null; if (STATE_LOCKUP === window[LOCKUP_KEYS[k]]) setLockup(null); }
    if (twistKeys) { twistKeys = 0; springBack(); }
    if (tiltKeys) { tiltKeys = 0; levelTilt(); }
  });
  // The key on each button's tooltip.
  var KEY_TIPS = [['Power', 'Space'], ['AddClash', 'C'], ['AddStab', 'S'], ['AddBlast', 'B'], ['AddForce', 'F']];
  KEY_TIPS.forEach(function (kt) {
    var el = kt[0] === 'Power' ? document.querySelector('button[onclick="ViewerPowerButton()"]')
      : (EDITOR_BUTTONS.filter(function (x) { return x.fn === kt[0]; })[0] || {}).el;
    if (el && el.title && el.title.indexOf('(' + kt[1] + ')') < 0) el.title += ' (' + kt[1] + ')';
  });
  lockupButtons.forEach(function (b) {
    var key = Object.keys(LOCKUP_KEYS).filter(function (x) { return LOCKUP_KEYS[x] === b.dataset.lockup; })[0];
    if (key) b.title += ' Or hold ' + key.toUpperCase() + '.';
  });
})();
