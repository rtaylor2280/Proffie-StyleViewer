// Proffie Style Viewer: paste a blade style anywhere on the page, or press Paste style, and the
// blade shows it. A style in the address (?S=) is shown when the page opens. The editor's own
// text box (#style) stays on the page, hidden, because style_editor.js reads and writes it.
(function () {
  // The blade is shown lit: the page opens ignited, and every paste plays the ignition again.
  var powerOn = function () { if (!STATE_ON) ClickPower(); };
  var reignite = function () { if (STATE_ON) ClickPower(); ClickPower(); };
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
    if (typeof showAvailable === 'function') showAvailable();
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
    { fn: 'AddForce',   when: 'on',  uses: /EFFECT_FORCE\b/ },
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
    'INTERACTIVE_PREON', 'ON', 'OFF'];
  // When Fett263's prop (saber_fett263_buttons.h) fires each effect: twists with a button held
  // fire USER1-4 lit and USER5-8 off; battery and volume levels, and a clash, while off.
  var EFFECT_WHEN = {
    USER1: 'on', USER2: 'on', USER3: 'on', USER4: 'on',
    USER5: 'off', USER6: 'off', USER7: 'off', USER8: 'off',
    POWERSAVE: 'on', QUOTE: 'on', NEXT_QUOTE: 'on', INTERACTIVE_BLAST: 'on',
    BEGIN_BATTLE_MODE: 'on', END_BATTLE_MODE: 'on', BEGIN_AUTO_BLAST: 'on', END_AUTO_BLAST: 'on',
    BATTERY_LEVEL: 'off', VOLUME_LEVEL: 'off', OFF_CLASH: 'off', POSTOFF: 'off',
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
        b.addEventListener('click', function () { x.setOpen(!x.open); if (x.open) play(); });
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
      if (d.el) d.el.classList.toggle('viewer-hidden', !d.uses.test(styleCode) || !fits(d.when));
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
  colorBtn.addEventListener('click', function () { setColorOpen(!colorOpen); showColor(); });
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
  var setSwinging = function (on) {
    swinging = on;
    FIND('canvas_id').title = on
      ? 'Move the mouse to swing. Click to clash. Move off the blade to stop.'
      : 'Click to swing the blade with your mouse.';
  };
  window.mouse_move = function (e) { if (swinging) editorMove(e); };
  window.mouse_leave = function (e) { setSwinging(false); editorLeave(e); applyTilt(); };
  window.AddClickedEffect = function () {
    if (!swinging) { setSwinging(true); return; }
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
  var applyTilt = function () {
    drawTiltTrack();
    var a = tiltRad(), c = FIND('canvas_id');
    // The blade's height on screen at a tilt, kept within 75% of the area's height for the glow.
    var room = 0.75 * (c.clientWidth ? c.clientHeight / c.clientWidth : 1 / ASPECT);
    var sin = Math.abs(Math.sin(a));
    var k = sin > room ? room / sin : 1;
    var scale = Matrix.fromValues(k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1);
    MOVE_MATRIX = Matrix.mkxrot(a).mult(scale);
  };
  var bladeAngleRun = BladeAngleXClass.prototype.run;
  BladeAngleXClass.prototype.run = function (blade) {
    if (IN_FRAME) return bladeAngleRun.call(this, blade);
    var keep = BLADE_ANGLE;
    IN_FRAME = true; BLADE_ANGLE = tiltRad();
    try { return bladeAngleRun.call(this, blade); } finally { IN_FRAME = false; BLADE_ANGLE = keep; }
  };
  var tiltDrag = null;
  tilt.addEventListener('pointerdown', function (e) { tiltDrag = { y: e.clientY, moved: false }; });
  tilt.addEventListener('pointermove', function (e) {
    if (tiltDrag && Math.abs(e.clientY - tiltDrag.y) > 3) tiltDrag.moved = true;
  });
  tilt.addEventListener('pointerup', function () {
    if (tiltDrag && !tiltDrag.moved) { tilt.value = 0; applyTilt(); }
    tiltDrag = null;
  });
  tilt.addEventListener('input', function () { drawTiltTrack(); if (!swinging) applyTilt(); });
  drawTiltTrack();
  tilt.addEventListener('dblclick', function () { tilt.value = 0; applyTilt(); });
  window.addEventListener('resize', function () { if (!swinging) applyTilt(); });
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
