// Font sounds for the Proffie Style Viewer. The page is opened with ?font=<address>, where the
// address serves a sound font folder and an index.json listing its files ({"files": [...]}, paths
// relative to the folder). The files are read from there, never stored. Without ?font the page is
// silent and every call here does nothing.
//
// Effect sounds play when the blade gets the effect, whoever fired it (a button, the power, or the
// style itself with TrDoEffect). The hum loops while lit, starting humStart ms before the end of
// the ignition sound, as config.ini says (default 100). Lockups play their begin sound, loop, and
// end sound. Sound lengths for WavLen<> come from the
// file chosen for each effect, which is picked before the effect fires.
window.ViewerSound = (function () {
  var base = new URL(window.location.href).searchParams.get('font');
  var inert = {
    active: false, wavMs: function () { return null; }, lockup: function () {},
    onEffect: function () {}, ready: Promise.resolve(),
    held: function () { return false; }, whenHeard: function () { return Promise.resolve(); },
    prepare: function () { return Promise.resolve(); },
  };
  if (!base) return inert;
  if (!/\/$/.test(base)) base += '/';

  // Effect name (EFFECT_ without the prefix) to sound names, first found wins.
  var SOUNDS = {
    PREON: ['preon'], IGNITION: ['out', 'poweron'], RETRACTION: ['in', 'poweroff', 'pwroff'],
    POSTOFF: ['pstoff'], CLASH: ['clsh', 'clash'], STAB: ['stab', 'clsh', 'clash'],
    BLAST: ['blst', 'blaster'], FORCE: ['force'], BOOT: ['boot'], NEWFONT: ['font'],
    QUOTE: ['quote'], NEXT_QUOTE: ['quote'], OFF_CLASH: ['clsh', 'clash'],
  };
  // Lockup type to its begin, loop and end sounds, each falling back to the plain lockup's.
  var LOCKUPS = {
    LOCKUP_NORMAL: { begin: ['bgnlock'], loop: ['lock', 'lockup'], end: ['endlock'] },
    LOCKUP_DRAG: { begin: ['bgndrag', 'bgnlock'], loop: ['drag', 'lock', 'lockup'], end: ['enddrag', 'endlock'] },
    LOCKUP_MELT: { begin: ['bgnmelt', 'bgndrag', 'bgnlock'], loop: ['melt', 'drag', 'lock', 'lockup'], end: ['endmelt', 'enddrag', 'endlock'] },
    LOCKUP_LIGHTNING_BLOCK: { begin: ['bgnlb', 'bgnlock'], loop: ['lb', 'lock', 'lockup'], end: ['endlb', 'endlock'] },
  };

  var ctx = new (window.AudioContext || window.webkitAudioContext)();
  var master = ctx.createGain();
  master.gain.value = 0.8;
  master.connect(ctx.destination);
  var humGain = 15 / 16, effGain = 1, humStartMs = 100;

  // groups[alt][name] = [path, ...]. A file belongs to the folder it is in (clsh/clsh01.wav), or,
  // at the top of the font or an alt folder, to its own name without the trailing number.
  var groups = {};
  var addFile = function (p) {
    if (!/\.wav$/i.test(p)) return;
    var parts = p.split('/');
    var alt = 0, m = /^alt(\d+)$/i.exec(parts[0]);
    if (m && parts.length > 1) { alt = +m[1]; parts = parts.slice(1); }
    var name = parts.length > 1 ? parts[0] : parts[0].replace(/\.wav$/i, '').replace(/[\d_\-\s]+$/, '');
    name = name.toLowerCase();
    groups[alt] = groups[alt] || {};
    (groups[alt][name] = groups[alt][name] || []).push(p);
  };
  var currentAlt = function () { return typeof Alt === 'function' ? +Alt() || 0 : 0; };
  var choices = function (names) {
    var alt = currentAlt();
    for (var i = 0; i < names.length; i++) {
      var list = (groups[alt] && groups[alt][names[i]]) || (groups[0] && groups[0][names[i]]);
      if (list && list.length) return list;
    }
    return null;
  };
  var pickFrom = function (names) {
    var list = choices(names);
    return list ? list[Math.floor(Math.random() * list.length)] : null;
  };

  var buffers = {};   // path -> Promise<AudioBuffer>
  var lengths = {};   // path -> ms, once decoded
  var load = function (p) {
    if (!buffers[p]) {
      buffers[p] = fetch(base + p.split('/').map(encodeURIComponent).join('/'))
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then(function (b) { return ctx.decodeAudioData(b); })
        .then(function (buf) { lengths[p] = buf.duration * 1000; return buf; });
    }
    return buffers[p];
  };
  var play = function (p, opts) {
    opts = opts || {};
    var gain = ctx.createGain();
    gain.gain.value = opts.gain == null ? effGain : opts.gain;
    gain.connect(master);
    var node = { gain: gain, src: null, stopped: false };
    load(p).then(function (buf) {
      if (node.stopped) return;
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = !!opts.loop;
      src.connect(gain);
      if (opts.onended) src.onended = opts.onended;
      src.start(ctx.currentTime + (opts.delay || 0) / 1000);
      node.src = src;
    });
    return node;
  };
  var stop = function (node, fadeMs) {
    if (!node || node.stopped) return;
    node.stopped = true;
    var t = ctx.currentTime, f = (fadeMs || 0) / 1000;
    node.gain.gain.setValueAtTime(node.gain.gain.value, t);
    node.gain.gain.linearRampToValueAtTime(0, t + f);
    if (node.src) { node.src.onended = null; try { node.src.stop(t + f + 0.02); } catch (e) {} }
  };

  // The file each effect plays next, chosen ahead so WavLen<> knows its length when it is asked.
  var next = {}, playing = {};
  var choose = function (key) {
    var p = pickFrom(SOUNDS[key]);
    next[key] = p;
    if (p) load(p);
    return p;
  };

  var hum = null, loopNode = null;
  var startHum = function (outMs) {
    stop(hum, 0);
    var humPath = pickFrom(['hum', 'humm']);
    if (!humPath) return;
    var delay = Math.max(0, (outMs || 0) - humStartMs);
    hum = play(humPath, { loop: true, gain: 0, delay: delay });
    var t = ctx.currentTime + delay / 1000;
    hum.gain.gain.setValueAtTime(0, t);
    hum.gain.gain.linearRampToValueAtTime(humGain, t + Math.min(humStartMs, 500) / 1000);
  };

  var names = {};
  var onEffect = function (type) {
    if (!names[type]) return;
    var key = names[type];
    // Until the first click the browser holds sound back; an effect then is not heard at all,
    // rather than late. The hum starts on that click (unlock).
    if (ctx.state === 'suspended') {
      if (key === 'RETRACTION') { stop(hum, 0); hum = null; stop(loopNode, 0); loopNode = null; }
      return;
    }
    // A swap of styles turns the blade off and on again: only the ignition is heard.
    if (key === 'RETRACTION' && api.quiet) {
      stop(hum, 0); hum = null; stop(loopNode, 0); loopNode = null;
      return;
    }
    if (!SOUNDS[key]) return;
    var p = next[key] || choose(key);
    choose(key);
    // Clash and stab sounds follow the clash's strength, as with Fett263's
    // FETT263_CLASH_STRENGTH_SOUND: the files in number order run light to hard.
    if ((key === 'CLASH' || key === 'STAB') && typeof current_clash_strength === 'number') {
      var list = (choices(SOUNDS[key]) || []).slice().sort(function (a, b) {
        var n = function (s) { var m = /(\d+)\.wav$/i.exec(s); return m ? +m[1] : 0; };
        return n(a) - n(b);
      });
      if (list.length) {
        var f = Math.max(0, Math.min(1, (current_clash_strength - 100) / 1800));
        p = list[Math.min(list.length - 1, Math.floor(f * list.length))];
      }
    }
    if (!p) { if (key === 'IGNITION') startHum(0); return; }
    playing[key] = p;
    if (key === 'IGNITION') {
      play(p);
      load(p).then(function () { if (STATE_ON) startHum(lengths[p]); });
    } else if (key === 'RETRACTION') {
      stop(hum, 150); hum = null;
      stop(loopNode, 100); loopNode = null;
      play(p);
    } else {
      play(p);
    }
  };

  // Lockups are started and ended by the page's lockup buttons (from a type to a type or none).
  var lockup = function (from, to) {
    if (ctx.state === 'suspended') return;
    var f = from && LOCKUPS[from], t = to && LOCKUPS[to];
    if (f) {
      stop(loopNode, 60); loopNode = null;
      var endP = pickFrom(f.end);
      if (endP) play(endP);
    }
    if (t) {
      var beginP = pickFrom(t.begin), loopP = pickFrom(t.loop);
      if (beginP) play(beginP);
      if (loopP) {
        var startLoop = function () { if (STATE_LOCKUP) loopNode = play(loopP, { loop: true }); };
        if (beginP) load(beginP).then(function (b) { setTimeout(startLoop, b.duration * 1000 * 0.8); });
        else startLoop();
      }
    }
  };

  // Browsers start sound only after the person has clicked or pressed a key on the page.
  var heard = null;
  var unlock = function () {
    if (ctx.state !== 'suspended') return;
    heard = heard || ctx.resume().then(function () { if (STATE_ON && !hum) startHum(0); });
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);

  var readIni = function (text) {
    var v = function (k) { var m = new RegExp('^\\s*' + k + '\\s*=\\s*([\\d.]+)', 'mi').exec(text); return m ? +m[1] : null; };
    if (v('humStart') != null) humStartMs = v('humStart');
    if (v('volHum') != null) humGain = Math.min(16, v('volHum')) / 16;
    if (v('volEff') != null) effGain = Math.min(16, v('volEff')) / 16;
  };

  var ready = fetch(base + 'index.json')
    .then(function (r) { return r.json(); })
    .then(function (idx) {
      (idx.files || []).forEach(addFile);
      Object.keys(window).forEach(function (k) {
        if (/^EFFECT_/.test(k) && typeof window[k] === 'number') names[window[k]] = k.slice(7);
      });
      Object.keys(SOUNDS).forEach(choose);
      var ini = (idx.files || []).find(function (p) { return /^config\.ini$/i.test(p); });
      return ini ? fetch(base + ini).then(function (r) { return r.text(); }).then(readIni) : null;
    })
    // The page ignites as it opens, before the font has loaded: a blade already lit gets its hum
    // now (sound the browser is still holding back plays from the first click).
    .then(function () { if (STATE_ON && !hum) startHum(0); })
    .catch(function (e) { console.log('Font not loaded: ' + e); });

  var api = {
    active: true,
    quiet: false,
    ready: ready,
    onEffect: onEffect,
    lockup: lockup,
    // The length of the sound an effect is playing, or will play next; null if not known yet.
    wavMs: function (key) {
      var p = playing[key] || next[key];
      return p && lengths[p] ? lengths[p] : null;
    },
    // True while the browser is holding sound back (until the first click or key press).
    held: function () { return ctx.state === 'suspended'; },
    // Resolves once the file an effect plays next is loaded, so its length is known before it
    // starts (a long preon takes a while to fetch and decode).
    prepare: function (key) {
      return ready.then(function () {
        var p = next[key];
        return p ? load(p).then(function () {}, function () {}) : undefined;
      });
    },
    // Resolves once sound can be heard: now, or after the click that lets it play.
    whenHeard: function () {
      if (ctx.state !== 'suspended') return Promise.resolve();
      return new Promise(function (done) {
        var check = function () {
          if (!heard) return;
          window.removeEventListener('pointerdown', check, true);
          window.removeEventListener('keydown', check, true);
          heard.then(done);
        };
        window.addEventListener('pointerdown', check, true);
        window.addEventListener('keydown', check, true);
      });
    },
    // The file an effect last played (its path in the font), or null.
    played: function (key) { return playing[key] || null; },
  };
  return api;
})();
