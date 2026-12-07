/* Impressora VIP · overlay de presentes para TikTok LIVE
   Leve: 1 canvas 2D (impressora) + transformações CSS 3D (máquina). Máx. 30 fps. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var stage = $("stage"), shaker = $("shaker");
  function fit() { var s = Math.min(innerWidth / 1080, innerHeight / 1920); stage.style.transform = "translate(-50%,-50%) scale(" + s + ")"; }
  addEventListener("resize", fit); fit();

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function easeOut(k) { return 1 - (1 - k) * (1 - k) * (1 - k); }
  function easeIn(k) { return k * k; }
  function easeInOut(k) { return k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

  // =====================================================================
  // ÁUDIO (tudo sintetizado com WebAudio)
  // =====================================================================
  var AUD = { music: 35, sfx: 70, mute: false };
  try { var sa = JSON.parse(localStorage.getItem("ivAudio") || "{}") || {}; if (isFinite(sa.music)) AUD.music = +sa.music; if (isFinite(sa.sfx)) AUD.sfx = +sa.sfx; AUD.mute = !!sa.mute; } catch (e) {}
  var AC = null, master, musicBus, sfxBus, noiseBuf, crackBuf, padBus, arpBus;
  function audioInit() {
    if (AC) { if (AC.state === "suspended") AC.resume(); return; }
    var C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    try { AC = new C({ latencyHint: "playback" }); } catch (e) { try { AC = new C(); } catch (e2) { return; } }
    master = AC.createGain(); master.connect(AC.destination);
    var comp = AC.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = .005; comp.release.value = .2; comp.connect(master);
    musicBus = AC.createGain(); musicBus.connect(comp);
    sfxBus = AC.createGain(); sfxBus.connect(comp);
    var sr = AC.sampleRate, n = Math.floor(sr * 2), i;
    noiseBuf = AC.createBuffer(1, n, sr); var d = noiseBuf.getChannelData(0); for (i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    var cn = Math.floor(sr * 3.2); crackBuf = AC.createBuffer(1, cn, sr); var c = crackBuf.getChannelData(0);
    for (i = 0; i < cn; i++) { c[i] = (Math.random() * 2 - 1) * 0.06; if (Math.random() < 0.00018) { var amp = (Math.random() * .8 + .2) * (Math.random() < .5 ? -1 : 1); for (var j = 0; j < 30 && i + j < cn; j++) c[i + j] += amp * Math.exp(-j / 5); } }
    applyVol(); startMusic();
    if (AC.state === "suspended") AC.resume();
  }
  function applyVol() {
    if (!AC) return; var t = AC.currentTime;
    master.gain.setTargetAtTime(AUD.mute ? 0 : 1, t, .05);
    musicBus.gain.setTargetAtTime(Math.pow(AUD.music / 100, 2) * .55, t, .15);
    sfxBus.gain.setTargetAtTime(Math.pow(AUD.sfx / 100, 1.6) * .9, t, .05);
  }
  function ok() { return AC && AC.state === "running" && !AUD.mute; }
  function envG(g, t, a, peak, hold, rel) {
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a);
    if (hold) g.gain.setValueAtTime(peak, t + a + hold);
    g.gain.exponentialRampToValueAtTime(.0001, t + a + hold + rel);
  }
  function tone(type, f, t, a, peak, hold, rel, dest, f2) {
    var o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + hold + rel);
    envG(g, t, a, peak, hold, rel); o.connect(g); g.connect(dest || sfxBus); o.start(t); o.stop(t + a + hold + rel + .05);
  }
  function noise(t, dur, peak, ftype, f1, f2, q, a, dest) {
    var s = AC.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    var f = AC.createBiquadFilter(); f.type = ftype; f.frequency.setValueAtTime(f1, t); if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + (a || .005) + dur); f.Q.value = q || 1;
    var g = AC.createGain(); envG(g, t, a || .005, peak, 0, dur);
    s.connect(f); f.connect(g); g.connect(dest || sfxBus); s.start(t, Math.random() * 1.5); s.stop(t + (a || .005) + dur + .05);
  }
  // --- impressora ---
  var motor = null;
  function motorStart() {
    if (!ok() || motor) return; var t = AC.currentTime;
    var o = AC.createOscillator(), o2 = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain(), g2 = AC.createGain();
    var lfo = AC.createOscillator(), lg = AC.createGain();
    o.type = "sawtooth"; o.frequency.value = 176; o2.type = "square"; o2.frequency.value = 352; g2.gain.value = .25;
    lfo.frequency.value = 22; lg.gain.value = 6; lfo.connect(lg); lg.connect(o.frequency);
    f.type = "bandpass"; f.frequency.value = 1100; f.Q.value = 2.5;
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.06, t + .1);
    o.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(sfxBus);
    o.start(t); o2.start(t); lfo.start(t); motor = { o: o, o2: o2, lfo: lfo, g: g };
  }
  function motorDir(dir) { if (!motor) return; var t = AC.currentTime; motor.o.frequency.setTargetAtTime(dir > 0 ? 188 : 166, t, .02); motor.o2.frequency.setTargetAtTime(dir > 0 ? 376 : 332, t, .02); }
  function motorStop() { if (!motor) return; var m = motor, t = AC.currentTime; motor = null; m.g.gain.setTargetAtTime(.0001, t, .04); m.o.stop(t + .4); m.o2.stop(t + .4); m.lfo.stop(t + .4); }
  function sClick() { if (!ok()) return; var t = AC.currentTime; noise(t, .035, .3, "highpass", 2600, 0, 1); tone("square", 1500, t, .001, .05, 0, .03); }
  function sFeedIn() { if (!ok()) return; var t = AC.currentTime; noise(t, .4, .12, "bandpass", 900, 1800, 2, .05); }
  function sFeed() { if (!ok()) return; var t = AC.currentTime; noise(t, .65, .16, "bandpass", 500, 2400, 2, .05); tone("sawtooth", 110, t, .05, .035, .35, .2, null, 240); }
  // --- máquina ---
  function sShred(sec) { if (!ok()) return; var t = AC.currentTime; noise(t, sec, .17, "bandpass", 1800, 900, 1.5, .06); tone("sawtooth", 72, t, .06, .05, sec - .1, .25, null, 64); for (var k = 0; k < sec * 9; k++) noise(t + k / 9 + Math.random() * .05, .05, .07, "highpass", 3200, 0, 1); }
  function sDrop() { if (!ok()) return; var t = AC.currentTime; noise(t, .18, .2, "lowpass", 1400, 300, 1); tone("sine", 160, t, .004, .2, 0, .15, null, 70); }
  function sFold() {
    if (!ok()) return; var t = AC.currentTime;
    noise(t, .26, .32, "bandpass", 700, 3600, 1.2, .07);
    for (var i = 0; i < 5; i++) noise(t + .04 + Math.random() * .25, .02, .18 + Math.random() * .15, "highpass", 2800 + Math.random() * 2000, 0, 1);
  }
  function sThunk() { if (!ok()) return; var t = AC.currentTime; tone("sine", 120, t, .004, .9, .02, .38, null, 38); noise(t, .14, .45, "lowpass", 1000, 180, 1); tone("triangle", 240, t, .002, .16, 0, .09, null, 90); }
  function sClang(lvl) {
    if (!ok()) return; var t = AC.currentTime, v = lvl === 3 ? .32 : lvl === 2 ? .22 : .16, base = lvl === 3 ? 392 : lvl === 2 ? 440 : 523;
    [1, 2.76, 5.40, 8.93, 13.3].forEach(function (r, i) { tone(i % 2 ? "triangle" : "sine", base * r, t, .002, v / (i + 1), 0, (lvl === 3 ? 1.8 : 1.1) / (1 + i * .3)); });
    noise(t, .08, v * 1.4, "highpass", 3000, 0, 1); tone("sine", 90, t, .003, v * 1.6, 0, .25, null, 45);
    if (lvl >= 2) [72, 76, 79, 84].forEach(function (m, i) { tone("sine", mtof(m + 12), t + .12 + i * .07, .005, .06, 0, .5); });
    if (lvl === 3) {
      [[60, 0], [64, .16], [67, .32], [72, .48], [72, .72]].forEach(function (n) { tone("triangle", mtof(n[0]), t + .3 + n[1], .01, .12, n[1] === .72 ? .45 : .08, .35); tone("sawtooth", mtof(n[0]), t + .3 + n[1], .01, .025, .08, .25); });
      for (var i = 0; i < 10; i++) tone("sine", mtof(84 + pick([0, 4, 7, 12, 16])), t + .4 + i * .06, .003, .04, 0, .4);
    }
  }
  function sWhoosh() { if (!ok()) return; var t = AC.currentTime; noise(t, .55, .45, "bandpass", 220, 4200, 1.4, .18); }
  function sDemo() { if (!ok()) return; var t = AC.currentTime; tone("sine", mtof(79), t, .005, .05, 0, .4); tone("sine", mtof(84), t + .12, .005, .05, 0, .6); }

  // --- música lo-fi generativa ---
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  var CHORDS = [[60, 64, 67, 71, 48], [57, 60, 64, 67, 45], [53, 57, 60, 64, 41], [55, 59, 62, 64, 43]]; // Cmaj7 Am7 Fmaj7 G6 (+ baixo)
  var BEAT = 60 / 66, BAR = BEAT * 4, CH_LEN = BAR * 2, musT = 0, musI = 0, musTimer = null;
  function startMusic() {
    if (!AC || musTimer) return;
    padBus = AC.createBiquadFilter(); padBus.type = "lowpass"; padBus.frequency.value = 1300; padBus.connect(musicBus);
    arpBus = AC.createGain(); arpBus.gain.value = 1; arpBus.connect(musicBus);
    var dl = AC.createDelay(1), fb = AC.createGain(), lp = AC.createBiquadFilter(); dl.delayTime.value = BEAT * .75; fb.gain.value = .32; lp.type = "lowpass"; lp.frequency.value = 2200;
    arpBus.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(musicBus);
    var vin = AC.createBufferSource(); vin.buffer = crackBuf; vin.loop = true;
    var vf = AC.createBiquadFilter(); vf.type = "bandpass"; vf.frequency.value = 2500; vf.Q.value = .6; var vg = AC.createGain(); vg.gain.value = .16;
    vin.connect(vf); vf.connect(vg); vg.connect(musicBus); vin.start();
    musT = AC.currentTime + .2;
    musTimer = setInterval(schedMusic, 500); schedMusic();
  }
  function schedMusic() {
    if (!AC) return;
    if (musT < AC.currentTime - 1) musT = AC.currentTime + .1; // voltou de segundo plano: não acumula notas atrasadas
    while (musT < AC.currentTime + 1.5) {
      var ch = CHORDS[musI % 4], t = musT, i;
      for (i = 0; i < 4; i++) {
        [-5, 5].forEach(function (det, k) {
          var o = AC.createOscillator(), g = AC.createGain(); o.type = k ? "triangle" : "sine"; o.frequency.value = mtof(ch[i]); o.detune.value = det;
          g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.022, t + 1.6); g.gain.setValueAtTime(.022, t + CH_LEN - .6); g.gain.exponentialRampToValueAtTime(.0001, t + CH_LEN + 1.8);
          o.connect(g); g.connect(padBus); o.start(t); o.stop(t + CH_LEN + 1.9);
        });
      }
      var b = AC.createOscillator(), bg = AC.createGain(); b.type = "sine"; b.frequency.value = mtof(ch[4]);
      bg.gain.setValueAtTime(.0001, t); bg.gain.exponentialRampToValueAtTime(.05, t + .08); bg.gain.exponentialRampToValueAtTime(.02, t + BAR); bg.gain.exponentialRampToValueAtTime(.0001, t + CH_LEN);
      b.connect(bg); bg.connect(musicBus); b.start(t); b.stop(t + CH_LEN + .1);
      for (i = 0; i < 16; i++) {
        if (Math.random() > (i % 4 === 0 ? .8 : .45)) continue;
        var nt = t + i * BEAT / 2 + (Math.random() - .5) * .02, m = ch[Math.floor(Math.random() * 4)] + 12;
        var o = AC.createOscillator(), g = AC.createGain(); o.type = "triangle"; o.frequency.value = mtof(m);
        g.gain.setValueAtTime(.0001, nt); g.gain.exponentialRampToValueAtTime(.035, nt + .008); g.gain.exponentialRampToValueAtTime(.0001, nt + .7);
        o.connect(g); g.connect(arpBus); o.start(nt); o.stop(nt + .75);
      }
      musT += CH_LEN; musI++;
    }
  }

  // =====================================================================
  // AVATARES (CORS: tenta crossOrigin="anonymous"; se o servidor não libera, carrega
  // sem CORS. Desenhar no canvas continua funcionando; o canvas só fica "tainted",
  // e o jogo nunca lê pixels de volta (sem getImageData/toDataURL), então não quebra.)
  // =====================================================================
  var AV = new Map(), noCors = {};
  function getAvatar(url) {
    if (!url) return Promise.resolve(null);
    if (AV.has(url)) return AV.get(url);
    var host = ""; try { host = new URL(url, location.href).host; } catch (e) {}
    var p = new Promise(function (res) {
      function attempt(cors) {
        var im = new Image(), done = false;
        im.decoding = "async"; im.referrerPolicy = "no-referrer"; if (cors) im.crossOrigin = "anonymous";
        var to = setTimeout(function () { if (done) return; done = true; res(null); }, 6000);
        im.onload = function () { if (done) return; done = true; clearTimeout(to); res(im); };
        im.onerror = function () { if (done) return; done = true; clearTimeout(to); if (cors) { noCors[host] = 1; attempt(false); } else res(null); };
        im.src = url;
      }
      attempt(!noCors[host]);
    });
    p.then(function (im) { if (!im) AV.delete(url); });
    AV.set(url, p);
    if (AV.size > 30) AV.delete(AV.keys().next().value);
    return p;
  }

  // =====================================================================
  // CARTÃO (desenhado num canvas 520x600)
  // =====================================================================
  var CW = 520, CH = 600;
  var cardPool = [document.createElement("canvas"), document.createElement("canvas")], cardIdx = 0;
  cardPool.forEach(function (c) { c.width = CW; c.height = CH; });
  var F_B = '"Baloo 2", system-ui, sans-serif', F_S = '"Dancing Script", "Brush Script MT", cursive';
  function hashCol(s) { var h = 0; s = String(s || "?"); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return "hsl(" + (Math.abs(h) % 360) + ",55%,45%)"; }
  function fitFont(x, txt, weight, size, min, fam, maxW) {
    var s = size; x.font = weight + " " + s + "px " + fam;
    while (x.measureText(txt).width > maxW && s > min) { s -= 2; x.font = weight + " " + s + "px " + fam; }
    if (x.measureText(txt).width > maxW) { while (txt.length > 1 && x.measureText(txt + "…").width > maxW) txt = txt.slice(0, -1); txt += "…"; }
    return txt;
  }
  function rr(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
  function flower(x, cx, cy, r, col) {
    x.fillStyle = "#5f8f4e"; x.beginPath(); x.ellipse(cx + r * 1.1, cy + r * .6, r * .9, r * .38, .6, 0, 7); x.fill(); x.beginPath(); x.ellipse(cx - r * 1.1, cy + r * .6, r * .9, r * .38, -.6, 0, 7); x.fill();
    x.fillStyle = col; for (var i = 0; i < 5; i++) { var a = i / 5 * Math.PI * 2 - Math.PI / 2; x.beginPath(); x.arc(cx + Math.cos(a) * r * .62, cy + Math.sin(a) * r * .62, r * .55, 0, 7); x.fill(); }
    x.fillStyle = "#ffd54a"; x.beginPath(); x.arc(cx, cy, r * .38, 0, 7); x.fill();
  }
  function sparkle(x, cx, cy, r, col) { x.fillStyle = col; x.beginPath(); x.moveTo(cx, cy - r); x.quadraticCurveTo(cx, cy, cx + r, cy); x.quadraticCurveTo(cx, cy, cx, cy + r); x.quadraticCurveTo(cx, cy, cx - r, cy); x.quadraticCurveTo(cx, cy, cx, cy - r); x.fill(); }
  function curl(x, cx, cy, sx, sy, col) {
    x.strokeStyle = col; x.lineWidth = 3; x.beginPath(); x.moveTo(cx, cy + 46 * sy);
    x.bezierCurveTo(cx, cy + 10 * sy, cx + 10 * sx, cy, cx + 46 * sx, cy); x.stroke();
    x.beginPath(); x.arc(cx + 18 * sx, cy + 18 * sy, 9, 0, 7); x.stroke();
    x.fillStyle = col; x.beginPath(); x.arc(cx + 50 * sx, cy, 4, 0, 7); x.fill(); x.beginPath(); x.arc(cx, cy + 50 * sy, 4, 0, 7); x.fill();
  }
  function metal(x, gold) {
    var g = x.createLinearGradient(0, 0, CW, CH);
    if (gold) { g.addColorStop(0, "#a8761a"); g.addColorStop(.25, "#ffe27a"); g.addColorStop(.5, "#c8901f"); g.addColorStop(.75, "#fff0a8"); g.addColorStop(1, "#9c6a12"); }
    else { g.addColorStop(0, "#8a939e"); g.addColorStop(.3, "#f1f4f7"); g.addColorStop(.55, "#9aa3ae"); g.addColorStop(.8, "#eef1f5"); g.addColorStop(1, "#7d8692"); }
    return g;
  }
  function drawCard(c, it, img) {
    var x = c.getContext("2d"), L = it.lvl, demo = it.demo;
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, CW, CH);
    var g = x.createLinearGradient(0, 0, 0, CH);
    if (L === 3) { g.addColorStop(0, "#fffaf0"); g.addColorStop(1, "#f7e8c4"); } else if (L === 2) { g.addColorStop(0, "#fffdf6"); g.addColorStop(1, "#f6ecd2"); } else { g.addColorStop(0, "#fffefa"); g.addColorStop(1, "#f3ecdf"); }
    x.fillStyle = g; x.fillRect(0, 0, CW, CH);
    // molduras por nível
    if (L === 0) { x.strokeStyle = "#d9c8a6"; x.lineWidth = 3; x.strokeRect(18, 18, CW - 36, CH - 36); }
    if (L === 1) { x.strokeStyle = metal(x, false); x.lineWidth = 10; x.strokeRect(14, 14, CW - 28, CH - 28); x.lineWidth = 2; x.strokeRect(32, 32, CW - 64, CH - 64);
      curl(x, 44, 44, 1, 1, "#8f98a4"); curl(x, CW - 44, 44, -1, 1, "#8f98a4"); curl(x, 44, CH - 44, 1, -1, "#8f98a4"); curl(x, CW - 44, CH - 44, -1, -1, "#8f98a4"); }
    if (L >= 2) {
      x.strokeStyle = metal(x, true); x.lineWidth = L === 3 ? 16 : 12; x.strokeRect(10, 10, CW - 20, CH - 20); x.lineWidth = 3; x.strokeRect(34, 34, CW - 68, CH - 68);
    }
    if (L === 3) {
      var band = x.createLinearGradient(0, 40, 0, 96); band.addColorStop(0, "#8e1328"); band.addColorStop(1, "#55081a");
      x.fillStyle = band; x.fillRect(36, 36, CW - 72, 62);
    }
    if (L >= 2) {
      flower(x, 52, 52, 22, L === 3 ? "#d6264a" : "#ef7aa0"); flower(x, CW - 52, 52, 22, L === 3 ? "#d6264a" : "#ef7aa0");
      flower(x, 52, CH - 52, 22, L === 3 ? "#ffffff" : "#f6b3c8"); flower(x, CW - 52, CH - 52, 22, L === 3 ? "#ffffff" : "#f6b3c8");
    }
    // cabeçalho
    x.textAlign = "center"; x.textBaseline = "middle";
    if (L === 0) { x.fillStyle = "#a38b68"; x.font = "600 22px " + F_B; x.fillText(demo ? "✦ IMPRESSORA VIP ✦" : it.follow ? "novo seguidor" : "carta de agradecimento", CW / 2, 50); }
    else { x.fillStyle = L === 3 ? "#ffe27a" : L === 2 ? "#a8761a" : "#6f7884"; x.font = "800 26px " + F_B; x.fillText("✦  CARTA VIP " + (4 - L) + "  ✦", CW / 2, L === 3 ? 69 : 56); }
    // avatar
    var cx = CW / 2, cy = L === 3 ? 205 : 178, r = L === 3 ? 84 : 88;
    if (L === 3) { var hg = x.createRadialGradient(cx, cy, r, cx, cy, r + 40); hg.addColorStop(0, "rgba(255,210,80,.7)"); hg.addColorStop(1, "rgba(255,210,80,0)"); x.fillStyle = hg; x.beginPath(); x.arc(cx, cy, r + 40, 0, 7); x.fill(); }
    x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.closePath(); x.clip();
    if (img) {
      var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, s = Math.min(iw, ih);
      try { x.drawImage(img, (iw - s) / 2, (ih - s) / 2, s, s, cx - r, cy - r, r * 2, r * 2); } catch (e) { img = null; }
    }
    if (!img) {
      x.fillStyle = demo ? "#c2183c" : hashCol(it.uid); x.fillRect(cx - r, cy - r, r * 2, r * 2);
      x.fillStyle = "#fff"; x.font = "800 96px " + F_B;
      var ini = demo ? "?" : (Array.from(String(it.nick || it.uid || "?").replace(/^@/, ""))[0] || "?").toUpperCase();
      x.fillText(ini, cx, cy + 6);
    }
    x.restore();
    x.lineWidth = L === 3 ? 10 : 8; x.strokeStyle = L === 0 ? "#e2d4b8" : L === 1 ? metal(x, false) : metal(x, true);
    x.beginPath(); x.arc(cx, cy, r + (L === 3 ? 5 : 4), 0, 7); x.stroke();
    if (L === 3) { x.font = "64px " + F_B; x.fillText("👑", cx, cy - r - 18); sparkle(x, 110, 170, 16, "#e9b631"); sparkle(x, 410, 150, 20, "#e9b631"); sparkle(x, 400, 250, 11, "#e9b631"); sparkle(x, 122, 255, 12, "#e9b631"); }
    if (L === 2) { sparkle(x, 120, 150, 13, "#d9a520"); sparkle(x, 400, 200, 15, "#d9a520"); }
    // nome
    var ny = L === 3 ? 330 : 312;
    x.fillStyle = "#2a1d14"; var nm = fitFont(x, demo ? "Seu nome aqui" : String(it.nick || it.uid || "alguém"), "800", 48, 28, F_B, 430);
    x.fillText(nm, cx, ny);
    // presente
    x.fillStyle = L === 3 ? "#8e1328" : "#6b4b2e";
    var gl = fitFont(x, demo ? "Mande uma Rosa 🌹" : it.follow ? "seguiu você 💖" : giftLine(it), "700", 36, 22, F_B, 430); x.fillText(gl, cx, ny + 58);
    // obrigado
    var og = x.createLinearGradient(0, ny + 100, 0, ny + 160);
    if (L >= 2) { og.addColorStop(0, "#c8901f"); og.addColorStop(1, "#8a5a0a"); } else { og.addColorStop(0, "#d0304e"); og.addColorStop(1, "#9c1430"); }
    x.fillStyle = og; x.font = "700 " + (demo ? 46 : it.follow ? 52 : 66) + "px " + F_S; x.fillText(demo ? "e ganhe seu cartão!" : it.follow ? "obrigado por seguir!" : "obrigado!", cx, ny + 128);
    // linha siga / @
    if (!demo && it.uid) {
      if (L > 0) {
        var t = fitFont(x, "Siga @" + it.uid, "700", 26, 18, F_B, 360), tw = x.measureText(t).width + 40;
        x.fillStyle = L === 3 ? "#8e1328" : L === 2 ? "#b8861c" : "#7d8692"; rr(x, cx - tw / 2, ny + 182, tw, 44, 22); x.fill();
        x.fillStyle = "#fff"; x.fillText(t, cx, ny + 206);
      } else { x.fillStyle = "#a89a86"; x.fillText(fitFont(x, "@" + it.uid, "600", 22, 16, F_B, 380), cx, ny + 196); }
    }
    return c;
  }
  var EMOJI = [[/ros[ea]|rose/, "🌹"], [/tiktok/, "🎵"], [/do(ugh)?nut|rosquinha/, "🍩"], [/finger heart|cora[cç][aã]o com os dedos/, "🫰"], [/hand heart|m[aã]os de cora/, "🫶"], [/money gun|pistola de dinheiro/, "💸"], [/confet/, "🎉"], [/gal[aá]x/, "🌌"], [/le[aã]o|lion/, "🦁"], [/corgi/, "🐶"],
    [/heart|cora[cç]/, "❤️"], [/perfum/, "🌸"], [/cap|bon[eé]/, "🧢"], [/glasses|[oó]culos/, "😎"], [/ice cream|sorvete/, "🍦"], [/gg/, "🎮"], [/lion|le[aã]o/, "🦁"],
    [/universe|universo|galax|gal[aá]xia/, "🌌"], [/rocket|foguete/, "🚀"], [/plane|avi[aã]o|jet/, "✈️"], [/car|carro/, "🏎️"], [/crown|coroa/, "👑"], [/diamond|diamante/, "💎"],
    [/money|dinheiro/, "💸"], [/corgi|dog|cachorr/, "🐶"], [/panda/, "🐼"], [/cake|bolo/, "🎂"], [/star|estrela/, "⭐"], [/fire|fogo/, "🔥"], [/balloon|bal[aã]o/, "🎈"], [/kiss|beijo/, "💋"], [/coffee|caf[eé]/, "☕"]];
  function giftEmoji(name, coins) { var n = String(name || "").toLowerCase(); for (var i = 0; i < EMOJI.length; i++) if (EMOJI[i][0].test(n)) return EMOJI[i][1]; return coins >= 500 ? "👑" : coins >= 100 ? "💎" : "🎁"; }
  function giftLine(it) {
    if (it.gifts.length === 1) { var g = it.gifts[0]; return g.emoji + " " + g.name + " x" + g.count; }
    return it.gifts.slice(0, 3).map(function (g) { return g.emoji + " x" + g.count; }).join("  ") + (it.gifts.length > 3 ? " …" : "");
  }
  function lvlFor(c) { return c >= 500 ? 3 : c >= 100 ? 2 : c >= 30 ? 1 : 0; }

  // =====================================================================
  // IMPRESSORA (canvas)
  // =====================================================================
  var pc = $("printer"), px = pc.getContext("2d");
  var bgc = document.createElement("canvas"); bgc.width = 1080; bgc.height = 700;
  var BED = { x: 280, y: 52, w: CW, h: CH }, ROLL = 662, PARK = 30;
  var P = { busy: false, card: null, paperY: null, rev: 0, partA: 0, partB: 0, rowH: 50, gy: PARK, hx: 540, led: "#3cff6a", ready: false };
  var dirty = true;
  function seedRand(s) { return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
  function drawPrinterBg() {
    var x = bgc.getContext("2d"), R = seedRand(7), i;
    // mesa de madeira
    var wg = x.createLinearGradient(0, 0, 0, 700); wg.addColorStop(0, "#5a3520"); wg.addColorStop(1, "#7d4a2a"); x.fillStyle = wg; x.fillRect(0, 0, 1080, 700);
    for (i = 0; i < 9; i++) { x.fillStyle = i % 2 ? "rgba(255,200,150,.05)" : "rgba(0,0,0,.06)"; x.fillRect(i * 120, 0, 120, 700); x.fillStyle = "rgba(0,0,0,.35)"; x.fillRect(i * 120, 0, 3, 700); }
    x.strokeStyle = "rgba(40,20,8,.22)"; x.lineWidth = 2;
    for (i = 0; i < 70; i++) { var gx = R() * 1080, gy = R() * 700; x.beginPath(); x.moveTo(gx, gy); x.bezierCurveTo(gx + (R() - .5) * 20, gy + 60, gx + (R() - .5) * 20, gy + 120, gx + (R() - .5) * 10, gy + 180); x.stroke(); }
    var vg = x.createRadialGradient(540, 420, 200, 540, 380, 760); vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.6)"); x.fillStyle = vg; x.fillRect(0, 0, 1080, 700);
    // sombra + chassi
    x.fillStyle = "rgba(0,0,0,.5)"; rr(x, 146, 14, 800, 700, 36); x.fill();
    var cg = x.createLinearGradient(140, 0, 940, 0); cg.addColorStop(0, "#1f2226"); cg.addColorStop(.08, "#3b4047"); cg.addColorStop(.5, "#2b2f35"); cg.addColorStop(.92, "#3b4047"); cg.addColorStop(1, "#1d2024");
    x.fillStyle = cg; rr(x, 140, 0, 800, 700, 32); x.fill();
    x.strokeStyle = "rgba(255,255,255,.08)"; x.lineWidth = 2; rr(x, 141, 1, 798, 698, 32); x.stroke();
    // mesa de impressão
    x.fillStyle = "#454a52"; rr(x, 250, 30, 580, 650, 14); x.fill();
    x.fillStyle = "rgba(0,0,0,.25)"; for (i = 0; i < 12; i++) x.fillRect(262, 70 + i * 52, 556, 2);
    // fenda superior
    x.fillStyle = "#0d0e10"; rr(x, 262, 22, 556, 20, 8); x.fill();
    // trilhos
    [176, 872].forEach(function (rx) {
      var rg = x.createLinearGradient(rx, 0, rx + 32, 0); rg.addColorStop(0, "#6f757e"); rg.addColorStop(.45, "#eef1f5"); rg.addColorStop(1, "#6a7079");
      x.fillStyle = "rgba(0,0,0,.4)"; x.fillRect(rx + 6, 18, 32, 672);
      x.fillStyle = rg; x.fillRect(rx, 12, 32, 672);
      x.fillStyle = "#23262b"; rr(x, rx - 8, 4, 48, 26, 6); x.fill(); rr(x, rx - 8, 668, 48, 26, 6); x.fill();
    });
    // parafusos
    x.fillStyle = "#8d939b"; [[160, 40], [920, 40], [160, 660], [920, 660]].forEach(function (p) { x.beginPath(); x.arc(p[0], p[1], 7, 0, 7); x.fill(); });
  }
  function drawFront(x) {
    var g = x.createLinearGradient(0, ROLL - 6, 0, 700); g.addColorStop(0, "#0b0c0e"); g.addColorStop(.35, "#5b616a"); g.addColorStop(.6, "#2a2d33"); g.addColorStop(1, "#111214");
    x.fillStyle = g; rr(x, 230, ROLL - 6, 620, 40, 16); x.fill();
    x.fillStyle = "#e9c46a"; x.font = "800 22px " + F_B; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("IMPRESSORA VIP", 540, ROLL + 15);
  }
  function drawPrinter() {
    var x = px;
    x.drawImage(bgc, 0, 0);
    if (P.paperY !== null) {
      x.save(); x.beginPath(); x.rect(240, 40, 600, ROLL - 40); x.clip();
      var y = BED.y + P.paperY;
      x.fillStyle = "rgba(0,0,0,.35)"; x.fillRect(BED.x + 8, y + 10, BED.w, BED.h);
      x.fillStyle = "#fbfaf6"; x.fillRect(BED.x, y, BED.w, BED.h);
      if (P.card) {
        var full = Math.min(P.rev, CH);
        if (full > 0) x.drawImage(P.card, 0, 0, CW, full, BED.x, y, CW, full);
        if (P.partB > P.partA && full < CH) { var h = Math.min(P.rowH, CH - full); x.drawImage(P.card, P.partA, full, P.partB - P.partA, h, BED.x + P.partA, y + full, P.partB - P.partA, h); }
      }
      x.restore();
    }
    // pórtico + cabeça
    var gy = P.gy;
    x.fillStyle = "rgba(0,0,0,.4)"; x.fillRect(196, gy + 6, 690, 26);
    var bg = x.createLinearGradient(0, gy - 14, 0, gy + 14); bg.addColorStop(0, "#9aa1aa"); bg.addColorStop(.4, "#f2f4f7"); bg.addColorStop(1, "#6b717a");
    x.fillStyle = bg; x.fillRect(186, gy - 13, 708, 26);
    x.fillStyle = "#1c1e22"; rr(x, 168, gy - 22, 48, 44, 8); x.fill(); rr(x, 864, gy - 22, 48, 44, 8); x.fill();
    var hx = P.hx;
    x.fillStyle = "rgba(0,0,0,.45)"; rr(x, hx - 48, gy - 30, 104, 82, 14); x.fill();
    var hg = x.createLinearGradient(0, gy - 38, 0, gy + 38); hg.addColorStop(0, "#c63a2f"); hg.addColorStop(1, "#7d1a14");
    x.fillStyle = hg; rr(x, hx - 52, gy - 38, 104, 76, 14); x.fill();
    x.fillStyle = "rgba(255,255,255,.25)"; rr(x, hx - 44, gy - 32, 88, 12, 6); x.fill();
    x.fillStyle = "#26282c"; rr(x, hx - 18, gy + 30, 36, 18, 5); x.fill();
    x.fillStyle = P.led; x.beginPath(); x.arc(hx + 34, gy - 2, 7, 0, 7); x.fill();
    drawFront(x);
  }
  // --- tweens a 30 fps ---
  var tw = [], rafOn = false, lastF = 0;
  function tween(ms, fn) { return new Promise(function (res) { tw.push({ t0: performance.now(), ms: Math.max(1, ms), fn: fn, res: res }); kick(); }); }
  function kick() { if (!rafOn) { rafOn = true; requestAnimationFrame(loop); } }
  function loop(now) {
    if (now - lastF < 31) { requestAnimationFrame(loop); return; }
    lastF = now;
    for (var i = tw.length - 1; i >= 0; i--) { var a = tw[i], k = Math.min(1, (now - a.t0) / a.ms); a.fn(k); if (k >= 1) { tw.splice(i, 1); a.res(); } }
    if (dirty) { drawPrinter(); dirty = false; }
    if (tw.length || dirty) requestAnimationFrame(loop); else rafOn = false;
  }
  function speed() { return Q.length > 8 ? 2 : 1; }

  async function printerRun(it) {
    P.busy = true;
    try {
      var img = null;
      if (it.pic) img = await Promise.race([getAvatar(it.pic), sleep(2500).then(function () { return null; })]);
      var card = drawCard(cardPool[cardIdx = (cardIdx + 1) % 2], it, img);
      var S = speed(), D = (it.lvl === 3 ? 3800 : it.lvl >= 1 ? 3300 : 2800) / S;
      P.card = card; P.rev = 0; P.partA = P.partB = 0; P.led = it.lvl === 3 ? "#ffd24a" : "#3cff6a";
      sFeedIn();
      await tween(420 / S, function (k) { P.paperY = -CH * (1 - easeOut(k)); P.gy = PARK; dirty = true; });
      // impressão: 12 passadas, cabeça vai e volta
      var R = 12, rh = CH / R, lastPass = -1; P.rowH = rh;
      motorStart();
      await tween(D, function (k) {
        var f = k * R, i = Math.min(R - 1, Math.floor(f)), fr = k >= 1 ? 1 : f - i, dir = i % 2 ? -1 : 1;
        if (i !== lastPass) { lastPass = i; sClick(); motorDir(dir); }
        P.rev = i * rh; P.gy = BED.y + i * rh + rh / 2;
        var hxp = dir > 0 ? fr : 1 - fr; P.hx = BED.x + hxp * CW;
        if (dir > 0) { P.partA = 0; P.partB = fr * CW; } else { P.partA = (1 - fr) * CW; P.partB = CW; }
        if (k >= 1) { P.rev = CH; P.partA = P.partB = 0; }
        dirty = true;
      });
      motorStop(); sClick();
      var gy0 = P.gy, hx0 = P.hx;
      await tween(320 / S, function (k) { var e = easeInOut(k); P.gy = gy0 + (PARK - gy0) * e; P.hx = hx0 + (540 - hx0) * e; dirty = true; });
      while (M.busy) await sleep(80);
      M.busy = true; // reserva a máquina
      S = speed(); sFeed();
      await tween(650 / S, function (k) { P.paperY = (ROLL - BED.y + 10) * easeIn(k); dirty = true; });
      P.paperY = null; P.card = null; dirty = true; kick();
      machineRun(it, card);
    } catch (e) { console.warn("Erro na impressora", e); M.busy = false; }
    P.busy = false; updQ();
    pump();
  }

  // =====================================================================
  // MÁQUINA (CSS 3D + Web Animations)
  // =====================================================================
  var envEl = $("env"), pnTop = envEl.querySelector(".top"), pnMid = envEl.querySelector(".mid"), pnBot = envEl.querySelector(".bot");
  var sealEl = $("seal"), vipEl = $("vip"), ringEl = $("ring"), armS = $("armS"), armV = $("armV"), hdr = $("hdr");
  var M = { busy: false };
  function anim(el, kf, ms, easing) {
    if (!el.animate) return sleep(ms);
    var a = el.animate(kf, { duration: Math.max(1, ms), easing: easing || "linear", fill: "forwards" });
    return Promise.race([a.finished.catch(function () {}), sleep(ms + 400)]);
  }
  function stamp(arm, dy, ms, onHit) {
    setTimeout(onHit, ms * .36);
    return anim(arm, [
      { transform: "translateY(0)", easing: "cubic-bezier(.7,0,1,.6)" },
      { transform: "translateY(" + dy + "px)", offset: .36 },
      { transform: "translateY(" + (dy - 6) + "px)", offset: .42 },
      { transform: "translateY(" + dy + "px)", offset: .55, easing: "cubic-bezier(.3,0,.3,1)" },
      { transform: "translateY(0)" }
    ], ms);
  }
  function resetEnv() {
    [envEl, pnTop, pnBot, sealEl, vipEl, ringEl, armS, armV].forEach(function (el) { if (el.getAnimations) el.getAnimations().forEach(function (a) { a.cancel(); }); });
    envEl.style.visibility = "hidden"; envEl.style.zIndex = ""; vipEl.classList.remove("on");
  }
  // --- triturador: cartas de demonstração (sem ninguém mandando presente) ---
  var shEl = $("shred"), shPaper = $("shPaper"), shStrips = $("shStrips"), SH_N = 16;
  (function () { for (var i = 0; i < SH_N; i++) { var c = document.createElement("canvas"); c.width = Math.ceil(CW / SH_N); c.height = CH; c.style.left = (i * CW / SH_N) + "px"; c.style.width = (CW / SH_N - 2) + "px"; shStrips.appendChild(c); } })();
  async function shredRun(it, card) {
    var S = speed(), strips = shStrips.children, i;
    shPaper.getContext("2d").clearRect(0, 0, CW, CH); shPaper.getContext("2d").drawImage(card, 0, 0);
    for (i = 0; i < strips.length; i++) { var sx = strips[i].getContext("2d"), w = CW / SH_N; sx.clearRect(0, 0, w + 2, CH); sx.drawImage(card, i * w, 0, w, CH, 0, 0, w, CH); if (strips[i].getAnimations) strips[i].getAnimations().forEach(function (a) { a.cancel(); }); strips[i].style.opacity = 1; }
    [shEl, shPaper, shStrips].forEach(function (el) { if (el.getAnimations) el.getAnimations().forEach(function (a) { a.cancel(); }); });
    shEl.style.visibility = "visible";
    await anim(shEl, [{ transform: "translateY(60px)", opacity: 0 }, { transform: "translateY(0)", opacity: 1 }], 260 / S, "cubic-bezier(.3,1.3,.5,1)");
    await anim(shPaper, [{ transform: "translateY(-120px)" }, { transform: "translateY(0)" }], 380 / S, "cubic-bezier(.3,0,.3,1)");
    shEl.classList.add("run"); var dur = 1500 / S; sShred(dur / 1000);
    shEl.animate([{ transform: "translate(0,0)" }, { transform: "translate(-2px,1px)" }, { transform: "translate(2px,-1px)" }, { transform: "translate(0,0)" }], { duration: 90, iterations: Math.ceil(dur / 90) });
    var pa = anim(shPaper, [{ transform: "translateY(0)" }, { transform: "translateY(" + (CH + 70) + "px)" }], dur, "linear");
    var sa = anim(shStrips, [{ transform: "translateY(" + (-CH - 10) + "px)" }, { transform: "translateY(0)" }], dur, "linear");
    for (i = 0; i < strips.length; i++) strips[i].animate([{ transform: "translateX(0) rotate(0)" }, { transform: "translateX(" + ((Math.random() - .5) * 10) + "px) rotate(" + ((Math.random() - .5) * 4) + "deg)" }], { duration: dur, fill: "forwards", easing: "ease-in" });
    await Promise.all([pa, sa]);
    shEl.classList.remove("run");
    var falls = [];
    for (i = 0; i < strips.length; i++) falls.push(anim(strips[i], [{ transform: "translate(0,0) rotate(0)", opacity: 1 }, { transform: "translate(" + ((Math.random() - .5) * 60) + "px," + (380 + Math.random() * 200) + "px) rotate(" + ((Math.random() - .5) * 40) + "deg)", opacity: 0 }], (520 + Math.random() * 300) / S, "cubic-bezier(.5,0,.9,.6)"));
    await Promise.all(falls);
    await anim(shEl, [{ opacity: 1 }, { opacity: 0 }], 220 / S);
    [shEl, shPaper, shStrips].forEach(function (el) { if (el.getAnimations) el.getAnimations().forEach(function (a) { a.cancel(); }); });
    shEl.style.visibility = "hidden";
  }
  async function machineRun(it, card) {
    if (it.demo) {
      M.busy = true;
      try { await shredRun(it, card); } catch (e) { console.warn("Erro no triturador", e); shEl.style.visibility = "hidden"; }
      M.busy = false; pump(); return;
    }
    M.busy = true;
    try {
      var S = speed(), L = it.lvl;
      resetEnv();
      [pnTop, pnMid, pnBot].forEach(function (pn, i) { var cx = pn.querySelector("canvas").getContext("2d"); cx.clearRect(0, 0, CW, 200); cx.drawImage(card, 0, i * 200, CW, 200, 0, 0, CW, 200); });
      envEl.className = "l" + L;
      sealEl.textContent = it.demo ? "♥" : L === 3 ? "♛" : (Array.from(String(it.nick || it.uid || "♥"))[0] || "♥").toUpperCase();
      vipEl.className = "vip v" + (4 - L);
      vipEl.innerHTML = L === 3 ? '<span class="glow"></span><span class="cr">👑</span>VIP 1' : L > 0 ? "VIP " + (4 - L) : "";
      envEl.style.visibility = "visible"; hdr.classList.add("working");
      await anim(envEl, [{ transform: "translateY(-470px) scale(.88)" }, { transform: "translateY(0) scale(.88)" }], 620 / S, "cubic-bezier(.35,1.25,.55,1)");
      sDrop();
      await sleep(140 / S);
      sFold(); await anim(pnBot, [{ transform: "perspective(1100px) rotateX(0deg)" }, { transform: "perspective(1100px) rotateX(180deg)" }], 460 / S, "cubic-bezier(.45,0,.3,1)");
      sFold(); await anim(pnTop, [{ transform: "perspective(1100px) rotateX(0deg)" }, { transform: "perspective(1100px) rotateX(-180deg)" }], 460 / S, "cubic-bezier(.45,0,.3,1)");
      await sleep(120 / S);
      await stamp(armS, 307, 720 / S, function () {
        sThunk();
        sealEl.animate([{ opacity: 1, transform: "scale(1.35)" }, { opacity: 1, transform: "scale(1)" }], { duration: 220 / S, easing: "cubic-bezier(.2,1.4,.4,1)", fill: "forwards" });
        envEl.animate([{ transform: "translateY(0) scale(.88)" }, { transform: "translateY(8px) scale(.89,.87)" }, { transform: "translateY(0) scale(.88)" }], { duration: 200 / S, fill: "forwards" });
      });
      if (L > 0) {
        await sleep(80 / S);
        await stamp(armV, L === 3 ? 259 : 272, (L === 3 ? 820 : 720) / S, function () {
          sClang(L);
          vipEl.animate([{ opacity: 1, transform: "rotate(-12deg) scale(1.5)" }, { opacity: 1, transform: "rotate(-12deg) scale(1)" }], { duration: 240 / S, easing: "cubic-bezier(.2,1.5,.4,1)", fill: "forwards" });
          envEl.animate([{ transform: "translateY(0) scale(.88)" }, { transform: "translateY(10px) scale(.9,.86)" }, { transform: "translateY(0) scale(.88)" }], { duration: 220 / S, fill: "forwards" });
          if (L === 3) {
            vipEl.classList.add("on");
            ringEl.animate([{ opacity: 1, transform: "scale(.4)" }, { opacity: 0, transform: "scale(5)" }], { duration: 650, easing: "ease-out", fill: "forwards" });
            shaker.animate([{ transform: "translate(0,0)" }, { transform: "translate(-18px,10px)" }, { transform: "translate(16px,-10px)" }, { transform: "translate(-10px,6px)" }, { transform: "translate(6px,-3px)" }, { transform: "translate(0,0)" }], { duration: 460, easing: "ease-out" });
          }
        });
        if (L === 3) await sleep(700 / S);
      }
      await sleep(260 / S);
      sWhoosh(); envEl.style.zIndex = 30;
      var dx = (Math.random() < .5 ? -1 : 1) * (60 + Math.random() * 120), spin = (Math.random() < .5 ? -1 : 1) * (300 + Math.random() * 180);
      await anim(envEl, [
        { transform: "translate(0,0) scale(.88) rotate(0deg)" },
        { transform: "translate(0,-40px) scale(1.05) rotate(" + (-spin * .04) + "deg)", offset: .22 },
        { transform: "translate(" + dx * .6 + "px,-220px) scale(1.9) rotate(" + spin * .7 + "deg)", opacity: 1, offset: .78 },
        { transform: "translate(" + dx + "px,-300px) scale(2.4) rotate(" + spin + "deg)", opacity: 0 }
      ], 820 / S, "cubic-bezier(.55,0,.85,.55)");
    } catch (e) { console.warn("Erro na máquina", e); }
    resetEnv(); hdr.classList.remove("working");
    M.busy = false; pump();
  }

  // =====================================================================
  // FILA
  // =====================================================================
  var Q = [], MAX_Q = 30;
  function updQ() { var e = $("qInfo"); if (e) e.textContent = String(Q.length) + (Q.length > 8 ? " (2x)" : ""); }
  function pump() { if (!P.busy && Q.length) printerRun(Q.shift()); updQ(); }
  function mergeInto(a, b) {
    a.coins += b.coins; a.tierCoins += b.tierCoins; a.nick = b.nick || a.nick; a.pic = b.pic || a.pic;
    b.gifts.forEach(function (g) { var f = null; a.gifts.forEach(function (h) { if (h.name === g.name) f = h; }); if (f) f.count += g.count; else a.gifts.push({ name: g.name, emoji: g.emoji, count: g.count }); });
    a.lvl = lvlFor(a.tierCoins);
  }
  function enqueue(it) {
    if (!it.demo) for (var d = Q.length - 1; d >= 0; d--) if (Q[d].demo) Q.splice(d, 1);
    if (Q.length > 8 && !it.demo && it.uid) {
      for (var i = Q.length - 1; i >= 0; i--) if (!Q[i].demo && Q[i].uid === it.uid) { mergeInto(Q[i], it); updQ(); return; }
    }
    if (Q.length >= MAX_Q) {
      var low = -1, lowL = 9;
      for (var j = 0; j < Q.length; j++) if (Q[j].lvl < lowL) { lowL = Q[j].lvl; low = j; }
      if (it.lvl <= lowL) { logEvent("FILA", "cheia", "cartão ignorado (o ranking contou)"); return; }
      Q.splice(low, 1);
    }
    if (it.pic) getAvatar(it.pic);
    Q.push(it); updQ(); pump();
  }

  // =====================================================================
  // RANKING
  // =====================================================================
  var RANK = new Map(), rkT = 0, rkRows = Array.prototype.slice.call(document.querySelectorAll(".rk"));
  var rkSaveT = 0;
  try { var rs = JSON.parse(localStorage.getItem("ivRank") || "null"); if (rs && Date.now() - rs.t < 6 * 3600000) rs.r.forEach(function (e) { RANK.set(e[0], e[1]); }); } catch (e) {}
  setTimeout(function () { if (RANK.size) renderRank(); }, 0);
  function addRank(uid, nick, pic, coins) {
    if (!uid || !coins) return;
    var r = RANK.get(uid) || { nick: nick, pic: pic, coins: 0 }; r.coins += coins; r.nick = nick || r.nick; r.pic = pic || r.pic; RANK.set(uid, r);
    if (RANK.size > 600) { var arr = Array.from(RANK.entries()).sort(function (a, b) { return a[1].coins - b[1].coins; }); for (var i = 0; i < 100; i++) RANK.delete(arr[i][0]); }
    if (!rkT) rkT = setTimeout(renderRank, 400);
    if (!rkSaveT) rkSaveT = setTimeout(function () { rkSaveT = 0; try { var top = Array.from(RANK.entries()).sort(function (a, b) { return b[1].coins - a[1].coins; }).slice(0, 50); localStorage.setItem("ivRank", JSON.stringify({ t: Date.now(), r: top })); } catch (e) {} }, 3000);
  }
  var rkShown = ["", "", ""];
  function renderRank() {
    rkT = 0;
    var top = Array.from(RANK.entries()).sort(function (a, b) { return b[1].coins - a[1].coins; }).slice(0, 3);
    $("rkEmpty").hidden = top.length > 0;
    rkRows.forEach(function (row, i) {
      var e = top[i]; row.hidden = !e; if (!e) { rkShown[i] = ""; return; }
      var r = e[1];
      row.querySelector(".nm").textContent = String(r.nick || e[0]).slice(0, 18);
      row.querySelector(".cn").textContent = r.coins.toLocaleString("pt-BR") + (r.coins === 1 ? " moeda" : " moedas");
      var key = e[0] + "|" + (r.pic || "");
      if (rkShown[i] !== key) {
        rkShown[i] = key; var av = row.querySelector(".av"); av.textContent = "";
        var ini = (Array.from(String(r.nick || e[0]))[0] || "?").toUpperCase();
        if (r.pic) { var im = new Image(); im.referrerPolicy = "no-referrer"; im.alt = ""; im.onerror = function () { av.textContent = ini; }; im.src = r.pic; av.appendChild(im); }
        else av.textContent = ini;
      }
    });
  }

  // =====================================================================
  // EVENTOS
  // =====================================================================
  var lastReal = performance.now() - 17000, lastDemo = 0;
  function onGift(d, isBot) {
    lastReal = performance.now();
    if (Number(d.giftType) === 1 && !d.repeatEnd) return; // combo em andamento: espera terminar
    var n = Math.max(1, Number(d.repeatCount) || 1), dia = Number(d.diamondCount) || 0;
    var rawName = String(d.giftName || "Presente"), lname = rawName.toLowerCase();
    var isRose = String(d.giftId) === "5655" || lname === "rose" || lname === "rosa";
    var name = isRose ? "Rosa" : rawName;
    var coins = dia * n; if (isRose && !coins) coins = n;
    var tierCoins = isRose ? 0 : coins;
    var it = { uid: String(d.uniqueId || d.nickname || "").replace(/^@/, ""), nick: String(d.nickname || d.uniqueId || "alguém"), pic: d.profilePictureUrl || "",
      gifts: [{ name: name, emoji: isRose ? "🌹" : giftEmoji(name, dia), count: n }], coins: coins, tierCoins: tierCoins, lvl: lvlFor(tierCoins), demo: false };
    addRank(it.uid, it.nick, it.pic, coins);
    if (!isBot) regAdd(name, it.gifts[0].emoji, n, coins);
    logEvent(isBot ? "BOT" : "JOGO", "cartão", "@" + it.uid + " " + name + " x" + n + " = " + coins + " moedas → " + (it.lvl ? "VIP " + (4 - it.lvl) : "lacrada"));
    enqueue(it);
  }

  // ---- boas-vindas e seguidores ----
  var WQ = [], wBusy = false, wSeen = new Map(), fSeen = new Set();
  function onJoin(d) {
    var uid = String(d.uniqueId || d.nickname || "").replace(/^@/, ""); if (!uid) return;
    var now = Date.now(), t = wSeen.get(uid); if (t && now - t < 600000) return; wSeen.set(uid, now);
    if (wSeen.size > 800) { var k = wSeen.keys(); for (var i = 0; i < 200; i++) wSeen.delete(k.next().value); }
    WQ.push({ uid: uid, nick: String(d.nickname || uid), pic: d.profilePictureUrl || "" }); if (WQ.length > 5) WQ.shift();
    if (!wBusy) wNext();
  }
  function wNext() {
    var w = WQ.shift(), el = $("welcome"); if (!w) { wBusy = false; return; } wBusy = true;
    var av = $("wAv"); av.textContent = ""; var ini = (Array.from(w.nick)[0] || "?").toUpperCase();
    if (w.pic) { var im = new Image(); im.referrerPolicy = "no-referrer"; im.alt = ""; im.onerror = function () { av.textContent = ini; }; im.src = w.pic; av.appendChild(im); } else av.textContent = ini;
    $("wNm").textContent = "@" + w.uid + (w.nick && w.nick !== w.uid ? " · " + w.nick : "");
    el.classList.add("on");
    var hold = WQ.length > 2 ? 1300 : 2600;
    setTimeout(function () { el.classList.remove("on"); setTimeout(wNext, 380); }, hold);
  }
  function onFollow(d, isBot) {
    var uid = String(d.uniqueId || d.nickname || "").replace(/^@/, ""); if (!uid || fSeen.has(uid)) return; fSeen.add(uid);
    if (fSeen.size > 2000) fSeen.clear();
    lastReal = performance.now();
    logEvent(isBot ? "BOT" : "JOGO", "seguiu", "@" + uid + " → cartão simples");
    enqueue({ uid: uid, nick: String(d.nickname || uid), pic: d.profilePictureUrl || "", gifts: [{ name: "Seguiu", emoji: "💖", count: 1 }], coins: 0, tierCoins: 0, lvl: 0, demo: false, follow: true });
  }

  // ---- registro de presentes (só reais, salvo no aparelho) ----
  var REG = {}; try { REG = JSON.parse(localStorage.getItem("ivReg") || "{}") || {}; } catch (e) { REG = {}; }
  var regT = 0;
  function regAdd(name, emoji, n, coins) {
    var r = REG[name] || (REG[name] = { e: emoji, q: 0, c: 0 }); r.q += n; r.c += coins; r.e = emoji || r.e;
    if (!regT) regT = setTimeout(function () { regT = 0; try { localStorage.setItem("ivReg", JSON.stringify(REG)); } catch (e) {} renderReg(); }, 800);
  }
  function renderReg() {
    var rows = Object.keys(REG).map(function (k) { return [k, REG[k]]; }).sort(function (a, b) { return b[1].c - a[1].c || b[1].q - a[1].q; });
    var tq = 0, tc = 0, h = "";
    rows.forEach(function (r) { tq += r[1].q; tc += r[1].c; h += "<tr><td>" + (r[1].e || "🎁") + " " + String(r[0]).replace(/[<>&]/g, "") + "</td><td style='text-align:right'>" + r[1].q.toLocaleString("pt-BR") + "</td><td style='text-align:right'>" + r[1].c.toLocaleString("pt-BR") + "</td></tr>"; });
    $("gReg").querySelector("tbody").innerHTML = h || "<tr><td colspan='3'>Nenhum presente ainda</td></tr>";
    $("gTot").textContent = "Total: " + tq.toLocaleString("pt-BR") + " presentes · " + tc.toLocaleString("pt-BR") + " moedas";
  }
  renderReg();
  $("resetReg").addEventListener("click", function () { if (!confirm("Zerar o registro de presentes?")) return; REG = {}; try { localStorage.removeItem("ivReg"); } catch (e) {} renderReg(); });
  function demoCard() { lastDemo = performance.now(); sDemo(); enqueue({ uid: "", nick: "", pic: "", gifts: [{ name: "Rosa", emoji: "🌹", count: 1 }], coins: 0, tierCoins: 0, lvl: 0, demo: true }); }
  setInterval(function () {
    var now = performance.now();
    if (started && $("demoOn").checked && !bots.on && now - lastReal > 20000 && now - lastDemo > 15000 && !Q.length && !P.busy && !M.busy) demoCard();
  }, 1000);
  function handle(msg) {
    var d = msg.data || {};
    if (msg.event === "gift") onGift(d);
    else if (msg.event === "member") onJoin(d);
    else if (msg.event === "follow") onFollow(d);
    else if (msg.event === "social" && String(d.displayType || "").toLowerCase().indexOf("follow") > -1) onFollow(d);
  }

  // ---- TikFinity ----
  var ws = null, wantConn = false, reTimer = null, tfOn = false;
  function updateDot() { var on = tfOn || eu.on; $("connDot").classList.toggle("is-on", on); $("connDot").title = eu.on ? "Conectado à live de @" + eu.user : tfOn ? "Conectado ao TikFinity" : "Desconectado"; }
  function setStatus(on, txt) { tfOn = on; $("status").classList.toggle("is-on", on); $("statusText").textContent = txt; $("connectBtn").textContent = wantConn ? "Desconectar" : "Conectar ao TikFinity"; updateDot(); }
  function connect() {
    clearTimeout(reTimer);
    try { ws = new WebSocket($("wsUrl").value.trim() || "ws://localhost:21213/"); } catch (e) { setStatus(false, "Endereço inválido"); return; }
    setStatus(false, "Conectando…");
    ws.onopen = function () { setStatus(true, "Conectado ao TikFinity"); };
    ws.onmessage = function (ev) { try { var m = JSON.parse(ev.data); logEvent("TF", String(m.event || "?"), m.data && (m.data.uniqueId ? "@" + m.data.uniqueId : "")); handle(m); } catch (e) {} };
    ws.onclose = function () {
      ws = null;
      if (wantConn && $("autoRe").checked) { setStatus(false, "Desconectado · tentando de novo em 3 s"); reTimer = setTimeout(connect, 3000); }
      else { wantConn = false; setStatus(false, "Desconectado"); }
    };
  }
  $("connectBtn").addEventListener("click", function () {
    if (wantConn) { wantConn = false; clearTimeout(reTimer); if (ws) ws.close(); setStatus(false, "Desconectado"); }
    else { wantConn = true; connect(); }
  });

  // ---- testes e bots ----
  var BOTS = [
    { nickname: "Ana Clara", uniqueId: "anaclara.ofc", profilePictureUrl: "https://randomuser.me/api/portraits/women/44.jpg" },
    { nickname: "Juliana Souza", uniqueId: "ju.souza", profilePictureUrl: "https://randomuser.me/api/portraits/women/68.jpg" },
    { nickname: "Mari Lima 🌸", uniqueId: "mari.lima", profilePictureUrl: "https://randomuser.me/api/portraits/women/12.jpg" },
    { nickname: "Bia Santos", uniqueId: "bia_santos", profilePictureUrl: "https://randomuser.me/api/portraits/women/65.jpg" },
    { nickname: "Larissa Costa", uniqueId: "lari.costa", profilePictureUrl: "https://randomuser.me/api/portraits/women/90.jpg" },
    { nickname: "Pedro Henrique", uniqueId: "pedrohenrique", profilePictureUrl: "https://randomuser.me/api/portraits/men/32.jpg" },
    { nickname: "Lucas Oliveira", uniqueId: "lucas.oli", profilePictureUrl: "https://randomuser.me/api/portraits/men/46.jpg" },
    { nickname: "Rafa BR", uniqueId: "rafa_br", profilePictureUrl: "https://randomuser.me/api/portraits/men/75.jpg" },
    { nickname: "Gabriel Mendes", uniqueId: "gabriel.mendes", profilePictureUrl: "https://randomuser.me/api/portraits/men/83.jpg" },
    { nickname: "Thiago Alves", uniqueId: "thiago_alves", profilePictureUrl: "https://randomuser.me/api/portraits/men/11.jpg" }
  ];
  var G_ROSE = ["Rosa", 1, 5655], G_V3 = [["Donut", 30], ["Chapéu e Bigode", 99]], G_V2 = [["Mãos de Coração", 100], ["Confete", 100], ["Corgi", 299]], G_V1 = [["Pistola de Dinheiro", 500], ["Galáxia", 1000], ["Leão", 29999]];
  function botGift(who, kind) {
    var b = Object.assign({}, who || pick(BOTS)), r = Math.random(), g;
    if (!kind) kind = r < .62 ? "rose" : r < .82 ? "v3" : r < .95 ? "v2" : "v1";
    if (kind === "rose") { var n = Math.random() < .3 ? 2 + Math.floor(Math.random() * 9) : 1; return Object.assign(b, { giftName: "Rosa", giftId: 5655, giftType: 1, repeatEnd: true, repeatCount: n, diamondCount: 1 }); }
    g = pick(kind === "v3" ? G_V3 : kind === "v2" ? G_V2 : G_V1);
    return Object.assign(b, { giftName: g[0], repeatCount: 1, diamondCount: g[1] });
  }
  function test(k) {
    lastReal = performance.now();
    if (k === "1") onGift(botGift(null, "rose"), true);
    else if (k === "2") onGift(Object.assign(botGift(null, "v3"), { giftName: "Donut", diamondCount: 30 }), true);
    else if (k === "3") onGift(Object.assign(botGift(null, "v2"), { giftName: "Hand Hearts", diamondCount: 100 }), true);
    else if (k === "4") onGift(Object.assign(botGift(null, "v1"), { giftName: "Galáxia", diamondCount: 1000 }), true);
    else if (k === "5") onGift(Object.assign({}, pick(BOTS), { giftName: "Rose", giftId: 5655, giftType: 1, repeatEnd: true, repeatCount: 10, diamondCount: 1 }), true);
    else if (k === "6") for (var i = 0; i < 15; i++) onGift(botGift(), true);
    else if (k === "7") onJoin(pick(BOTS));
    else if (k === "8") { var bb = pick(BOTS); fSeen.delete(String(bb.uniqueId)); onFollow(bb, true); }
    else if (k === "0") demoCard();
  }
  document.querySelectorAll("[data-test]").forEach(function (b) { b.addEventListener("click", function () { audioInit(); test(b.getAttribute("data-test")); }); });
  $("clearQ").addEventListener("click", function () { Q.length = 0; updQ(); });
  var bots = { on: false, t: 0 };
  function botTick() {
    if (!bots.on) return;
    var rr2 = Math.random();
    if (rr2 < .25) onJoin(pick(BOTS)); else if (rr2 < .33) { var fb = pick(BOTS); fSeen.delete(String(fb.uniqueId)); onFollow(fb, true); }
    else if (Q.length < 3) onGift(botGift(), true);
    bots.t = setTimeout(botTick, 2500 + Math.random() * 3000);
  }
  function setBots(on) {
    bots.on = on; clearTimeout(bots.t);
    var b = $("botsBtn"); b.textContent = "🤖 Bots de teste: " + (on ? "LIGADOS" : "DESLIGADOS"); b.classList.toggle("is-on", on);
    if (on) { BOTS.forEach(function (x) { getAvatar(x.profilePictureUrl); }); botTick(); }
  }
  $("botsBtn").addEventListener("click", function () { audioInit(); setBots(!bots.on); });

  // ---- painel ----
  var idleT = 0, started = false;
  function togglePanel(open) { var p = $("panel"), on = open === undefined ? !p.classList.contains("is-open") : open; p.classList.toggle("is-open", on); }
  $("gear").addEventListener("click", function () { togglePanel(); });
  $("closePanel").addEventListener("click", function () { togglePanel(false); });
  $("resetRank").addEventListener("click", function () { RANK.clear(); renderRank(); });
  function syncAud() {
    $("mus").value = AUD.music; $("sfx").value = AUD.sfx; $("mute").checked = AUD.mute;
    $("musV").textContent = AUD.music + "%"; $("sfxV").textContent = AUD.sfx + "%";
  }
  function saveAud() { try { localStorage.setItem("ivAudio", JSON.stringify(AUD)); } catch (e) {} syncAud(); applyVol(); }
  $("mus").addEventListener("input", function () { AUD.music = +this.value; saveAud(); });
  $("sfx").addEventListener("input", function () { AUD.sfx = +this.value; saveAud(); });
  $("mute").addEventListener("change", function () { AUD.mute = this.checked; saveAud(); });
  syncAud();
  document.addEventListener("keydown", function (e) {
    var t = e.target.tagName; if (t === "INPUT" || t === "TEXTAREA" || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!$("entry").hidden) return;
    var k = e.key.toLowerCase(); audioInit();
    if (k === "s") togglePanel(); else if (k === "escape") togglePanel(false); else if (k === "b") setBots(!bots.on);
    else if (["0", "1", "2", "3", "4", "5", "6", "7", "8"].indexOf(k) > -1) test(k);
  });
  var LOG = [];
  function logEvent(src, type, summary) {
    var d = new Date(), ts = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2) + ":" + ("0" + d.getSeconds()).slice(-2);
    LOG.push(ts + " [" + src + "] " + type + (summary ? " · " + summary : "")); if (LOG.length > 20) LOG.shift();
    if ($("logOn").checked) renderLog();
  }
  function renderLog() {
    var box = $("log"); box.textContent = "";
    if (!LOG.length) { var e = document.createElement("p"); e.textContent = "Nenhum evento ainda."; box.appendChild(e); return; }
    LOG.forEach(function (l) { var p = document.createElement("p"); p.textContent = l; p.title = l; box.appendChild(p); });
    box.scrollTop = box.scrollHeight;
  }
  $("logOn").addEventListener("change", function () { $("log").hidden = !this.checked; if (this.checked) renderLog(); });

  // =====================================================================
  // EULER STREAM
  // =====================================================================
  var eu = { ws: null, on: false, want: false, user: "", key: "", timer: null };
  try { var sv = JSON.parse(localStorage.getItem("ivEU") || "{}") || {}; eu.user = String(sv.user || ""); eu.key = String(sv.key || ""); } catch (e) {}
  if (eu.user) $("euUser").value = eu.user;
  if (eu.key) $("euKey").value = eu.key;
  function get(o, path) { for (var i = 0; i < path.length; i++) { if (o == null) return undefined; o = o[path[i]]; } return o; }
  function entryStatus(txt, kind) { var el = $("entryStatus"); el.textContent = txt || ""; el.classList.toggle("is-err", kind === "err"); el.classList.toggle("is-ok", kind === "ok"); }
  function euPanel(on, txt) { $("euStatus").classList.toggle("is-on", on); $("euStatusText").textContent = txt; }
  function toast(txt) { var t = $("toast"); if (txt) { t.textContent = txt; t.hidden = false; } else t.hidden = true; }
  function closeKind(ev) {
    var code = ev.code, r = String(ev.reason || "").toLowerCase();
    if ((code >= 4404 && code <= 4406) || /live|offline|not.?found/.test(r)) return ["live", "Você não está ao vivo agora"];
    if (code === 4401 || code === 4403 || /key|auth|forbidden/.test(r)) return ["key", "Chave inválida"];
    return ["fail", "Falha na conexão"];
  }
  function euConnect() {
    clearTimeout(eu.timer);
    if (eu.ws) { eu.ws.onclose = null; try { eu.ws.close(); } catch (e) {} eu.ws = null; }
    var sock;
    try { sock = new WebSocket("wss://ws.eulerstream.com?uniqueId=" + encodeURIComponent(eu.user) + "&apiKey=" + encodeURIComponent(eu.key)); }
    catch (e) { entryStatus("Falha na conexão", "err"); $("euGo").disabled = false; return; }
    sock.binaryType = "arraybuffer"; eu.ws = sock; euPanel(false, "Conectando…");
    sock.onopen = function () {
      eu.on = true; $("euGo").disabled = false;
      try { localStorage.setItem("ivEU", JSON.stringify({ user: eu.user, key: eu.key })); } catch (e) {}
      var msg = "Conectado à live de @" + eu.user + " ✅";
      entryStatus(msg, "ok"); euPanel(true, msg); toast(""); updateDot(); logEvent("EU", "open", "@" + eu.user);
      setBots(false); closeEntry();
    };
    sock.onmessage = euMessage;
    sock.onerror = function () { logEvent("EU", "erro", "WebSocket"); };
    sock.onclose = function (ev) {
      var wasOn = eu.on; eu.ws = null; eu.on = false; updateDot(); $("euGo").disabled = false;
      var k = closeKind(ev); logEvent("EU", "close", ev.code + (ev.reason ? " " + ev.reason : "")); entryStatus(k[1], "err");
      if (started && eu.want && k[0] !== "key") { euPanel(false, k[1] + " · tentando de novo em 5 s"); toast((wasOn ? "Live desconectada" : k[1]) + " · tentando de novo…"); eu.timer = setTimeout(euConnect, 5000); }
      else { euPanel(false, k[1]); if (started) toast(k[1] + " · abra ⚙ para reconectar"); if (!started) eu.want = false; }
    };
  }
  function euMessage(ev) {
    if (typeof ev.data === "string") { var j; try { j = JSON.parse(ev.data); } catch (e) { logEvent("EU", "texto inválido", ev.data.slice(0, 40)); return; } euDispatch(j); }
    else decodeBinary(ev.data);
  }
  var evCount = 0; setInterval(function () { evCount = 0; }, 1000);
  function euDispatch(j) {
    if (!j || typeof j !== "object") return;
    if (Array.isArray(j)) { j.forEach(euDispatch); return; }
    if (Array.isArray(j.messages)) { j.messages.forEach(euDispatch); return; }
    if (j.data && Array.isArray(j.data.messages)) { j.data.messages.forEach(euDispatch); return; }
    if (++evCount > 200) return; // proteção contra enxurrada
    try { euEvent(j); } catch (e) { console.warn("Evento ignorado", e, j); }
  }
  function euEvent(e) {
    var type = String(e.type || e.event || e.method || e.messageType || "").toLowerCase();
    var body = e.data && typeof e.data === "object" ? e.data : e;
    var u = body.user || body, uid = u.uniqueId || u.unique_id || u.displayId;
    var base = { uniqueId: uid, nickname: u.nickname || uid,
      profilePictureUrl: u.profilePictureUrl || get(u, ["profilePicture", "url", 0]) || get(u, ["profilePicture", "urls", 0]) || get(u, ["avatarThumb", "urlList", 0]) || get(u, ["avatarThumb", "url_list", 0]) };
    var who = uid ? "@" + uid : "";
    if (type.indexOf("gift") > -1) {
      base.giftName = body.giftName || get(body, ["giftDetails", "giftName"]) || get(body, ["gift", "name"]);
      base.giftId = body.giftId || get(body, ["gift", "id"]) || get(body, ["giftDetails", "id"]);
      base.repeatCount = body.repeatCount || body.repeat_count || 1;
      base.repeatEnd = body.repeatEnd !== undefined && body.repeatEnd !== null ? body.repeatEnd : body.repeat_end;
      base.giftType = body.giftType || get(body, ["giftDetails", "giftType"]) || get(body, ["gift", "type"]);
      base.diamondCount = body.diamondCount || get(body, ["giftDetails", "diamondCount"]) || get(body, ["gift", "diamondCount"]);
      logEvent("EU", "gift", who + " " + (base.giftName || base.giftId || "?") + " x" + base.repeatCount + (base.repeatEnd ? " (fim)" : ""));
      onGift(base);
    } else if (type.indexOf("member") > -1 || type.indexOf("join") > -1) {
      logEvent("EU", "entrou", who); onJoin(base);
    } else if (type.indexOf("follow") > -1 || type.indexOf("social") > -1) {
      var label = String(body.displayType || get(body, ["common", "displayText", "key"]) || "").toLowerCase();
      if (type.indexOf("follow") === -1 && label.indexOf("follow") === -1) { logEvent("EU", "social", who + " " + label); return; }
      logEvent("EU", "follow", who); onFollow(base);
    } else if (type) logEvent("EU", type, who);
  }
  var decoder = null;
  function getDecoder() {
    if (decoder) return decoder;
    decoder = import("https://esm.sh/@eulerstream/euler-websocket-sdk").then(function (m) {
      var d = m.default || {};
      var fn = m.decode || m.decodeMessage || m.decodeWebSocketMessage || m.deserializeMessage || m.deserializeWebSocketMessage || d.decode || d.decodeMessage || d.deserializeMessage;
      if (typeof fn !== "function") { console.warn("Euler SDK sem função de decode; frames binários ignorados."); logEvent("EU", "binário", "sem decoder, ignorado"); return null; }
      return fn;
    }).catch(function (err) { console.warn("Falha ao carregar decoder do Euler SDK", err); logEvent("EU", "binário", "decoder indisponível"); return null; });
    return decoder;
  }
  function decodeBinary(buf) {
    getDecoder().then(function (fn) {
      if (!fn) return;
      try { Promise.resolve(fn(new Uint8Array(buf))).then(euDispatch, function (e) { console.warn("Decode falhou", e); }); } catch (e) { console.warn("Decode falhou", e); }
    });
  }

  // =====================================================================
  // ENTRADA / TELA CHEIA / UI OCIOSA
  // =====================================================================
  function goFull() {
    try {
      var d = document, el = d.documentElement;
      if (d.fullscreenElement || d.webkitFullscreenElement) return;
      var r = el.requestFullscreen ? el.requestFullscreen({ navigationUI: "hide" }) : (el.webkitRequestFullscreen && el.webkitRequestFullscreen());
      if (r && r.catch) r.catch(function () {});
    } catch (e) {}
  }
  function wakeUI() { document.body.classList.remove("ui-idle"); clearTimeout(idleT); idleT = setTimeout(function () { if (started && !$("panel").classList.contains("is-open")) document.body.classList.add("ui-idle"); }, 4000); }
  document.addEventListener("pointerdown", function () { audioInit(); if (started) goFull(); wakeUI(); }, { passive: true });
  var wl = null;
  function keepAwake() { try { if (navigator.wakeLock && !wl && document.visibilityState === "visible") navigator.wakeLock.request("screen").then(function (l) { wl = l; l.addEventListener("release", function () { wl = null; }); }).catch(function () {}); } catch (e) {} }
  document.addEventListener("visibilitychange", function () { if (started && document.visibilityState === "visible") keepAwake(); });
  function closeEntry() { keepAwake(); $("entry").hidden = true; document.body.classList.remove("is-entry"); started = true; goFull(); wakeUI(); }
  function openEntry() {
    togglePanel(false); $("entry").hidden = false; document.body.classList.add("is-entry");
    $("euUser").value = eu.user; if (eu.key) $("euKey").value = eu.key;
  }
  $("euUser").addEventListener("input", function () { var v = this.value.replace(/^\s*@+/, ""); if (v !== this.value) this.value = v; });
  $("eye").addEventListener("click", function () { var k = $("euKey"), show = k.type === "password"; k.type = show ? "text" : "password"; this.setAttribute("aria-pressed", show); });
  $("entryForm").addEventListener("submit", function (e) {
    e.preventDefault(); audioInit();
    var user = $("euUser").value.trim().replace(/^@+/, ""), key = $("euKey").value.trim();
    if (!user || !key) { entryStatus("Preencha seu @ e a chave da API.", "err"); return; }
    eu.user = user; eu.key = key; eu.want = true; $("euGo").disabled = true; entryStatus("Conectando…"); euConnect();
  });
  $("justTest").addEventListener("click", function () { audioInit(); closeEntry(); setBots(true); });
  $("useTf").addEventListener("click", function () { audioInit(); closeEntry(); togglePanel(true); setTimeout(function () { $("tfSec").scrollIntoView({ block: "start" }); }, 320); });
  $("reopenEntry").addEventListener("click", openEntry);
  $("exitBtn").addEventListener("click", function () {
    if (!confirm("Sair do jogo? A live será desconectada.")) return;
    eu.want = false; if (eu.ws) { eu.ws.onclose = null; try { eu.ws.close(); } catch (e) {} eu.ws = null; } eu.on = false; euPanel(false, "Não conectado");
    wantConn = false; clearTimeout(reTimer); if (ws) { ws.onclose = null; try { ws.close(); } catch (e) {} ws = null; } setStatus(false, "Desconectado");
    setBots(false);
    try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen(); else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen(); } catch (e) {}
    started = false; toast(""); updateDot(); openEntry(); entryStatus("Você saiu do jogo.", "ok"); $("euGo").disabled = false;
  });

  // início
  setStatus(false, "Desconectado");
  drawPrinterBg(); dirty = true; kick();
  var fontsReady = document.fonts && document.fonts.load ? Promise.all([document.fonts.load('800 40px "Baloo 2"'), document.fonts.load('700 40px "Dancing Script"')]) : Promise.resolve();
  Promise.race([fontsReady, sleep(2500)]).catch(function () {}).then(function () { dirty = true; kick(); });
  window.IV = { test: test, setBots: setBots, onGift: onGift, state: function () { return { q: Q.length, printer: P.busy, machine: M.busy }; } };
})();
