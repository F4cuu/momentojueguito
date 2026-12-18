'use strict';
// Modo ¿Quién soy?: silueta del rival con su carta en la cabeza, biblioteca (tachar + mano),
// "¿Soy...?" con respuesta SÍ / NO del rival, gestos y animaciones de la silueta.
// game.js llama a Who.init() una vez y a Who.render(state) en cada estado.
window.Who = (() => {
  const $ = id => document.getElementById(id);
  const EMOTES = [
    ['si', '👍', 'Sí'],
    ['no', '☝️', 'No'],
    ['duda', '🤨', 'Dudar'],
    ['achinar', '😑', 'Achinar'],
    ['pensar', '🤔', 'Pensar'],
    ['risa', '😄', 'Reír'],
  ];
  const ANIM_MS = { si: 1900, no: 1900, duda: 1900, achinar: 1700, pensar: 2200, risa: 1600 };
  const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  let api = null; // { send, charById, poolChars, esc, toast, errText }
  let S = null; // último estado
  let lib = { crossed: new Set(), hand: null }; // privados: se guardan en este navegador
  let libKey = null;
  let libMode = 'browse'; // 'browse' | 'guess'
  let libSel = null;
  let animTimer = null;
  let bubbleTimer = null;

  const sil = () => $('whoSil');
  const esc = s => api.esc(s);
  const card = id => (id && api.charById(id)) || null;

  // ---------- tachados + mano (localStorage por sala, ronda y jugador) ----------
  function loadLib() {
    const k = S ? 'quiensoy:' + S.code + ':' + S.round + ':' + S.me : null;
    if (k === libKey) return;
    libKey = k;
    lib = { crossed: new Set(), hand: null };
    if (!k) return;
    try {
      Object.keys(localStorage).filter(x => x.startsWith('quiensoy:') && x !== k).forEach(x => localStorage.removeItem(x));
      const d = JSON.parse(localStorage.getItem(k) || 'null');
      if (d) { lib.crossed = new Set(d.crossed || []); lib.hand = d.hand || null; }
    } catch (e) { /* sin storage: queda en memoria */ }
  }
  function saveLib() {
    if (!libKey) return;
    try { localStorage.setItem(libKey, JSON.stringify({ crossed: [...lib.crossed], hand: lib.hand })); } catch (e) { /* sin storage */ }
  }
  function setHand(id) {
    if (!card(id)) return;
    lib.hand = id;
    lib.crossed.delete(id);
    saveLib();
    renderHand();
    if (!$('whoLib').classList.contains('hidden')) renderLib();
    if (S) render(S);
  }

  // ---------- animaciones de la silueta ----------
  function play(type) {
    const el = sil();
    if (!el || !ANIM_MS[type]) return;
    clearTimeout(animTimer);
    Object.keys(ANIM_MS).forEach(t => el.classList.remove('anim-' + t));
    void el.getBoundingClientRect(); // reinicia la animación si se repite
    el.classList.add('anim-' + type);
    animTimer = setTimeout(() => el.classList.remove('anim-' + type), ANIM_MS[type]);
  }
  function bubble(text, cls) {
    const b = $('whoBubble');
    clearTimeout(bubbleTimer);
    b.className = 'who-bubble ' + (cls || '');
    b.textContent = text;
    bubbleTimer = setTimeout(() => b.classList.add('hidden'), 2200);
  }

  // El rival respondió a un "¿Soy...?" (de cualquiera de los dos).
  function onResult({ by, yes }) {
    if (!S) return;
    if (by === S.me) {
      // me respondió a mí: asiente + pulgar, o niega + dedito
      play(yes ? 'si' : 'no');
      bubble(yes ? '¡SÍ! 👍' : 'NO ☝️', yes ? 'yes' : 'no');
    } else {
      // le respondí yo: el rival festeja o se queda dudando
      play(yes ? 'risa' : 'duda');
    }
  }
  // Gesto que mandó el rival (llega por RELAY: no confiable, se valida acá).
  function onEmote(d) {
    const e = EMOTES.find(x => d && x[0] === d.type);
    if (!e) return;
    play(e[0]);
    bubble(e[1]);
  }

  // ---------- render ----------
  const cardHTML = (c, label, cls) => '<div class="who-card ' + (cls || '') + '">' +
    (c ? '<img src="' + esc(c.file) + '" alt="">' : '') + '<span>' + esc(label != null ? label : c ? c.name : '') + '</span></div>';

  function renderHand() {
    const c = card(lib.hand);
    $('whoHand').innerHTML = c ? cardHTML(c) : '<div class="who-card empty">✋<span>Vacía</span></div>';
    $('whoLibHand').innerHTML = c ? '<img src="' + esc(c.file) + '" alt=""><span>' + esc(c.name) + '</span>' : '<span>Arrastrá una carta acá (o tocá ✋)</span>';
  }

  const canGuess = s => s.phase === 'playing' && s.turn === s.me && s.awaiting === 'ask' && s.players[s.me].guessedAs == null;

  function render(s) {
    S = s;
    loadLib();
    const me = s.me, opp = s.players[1 - me];
    const oppCard = card(s.opponentCharacter);
    const pending = s.phase === 'playing' && s.awaiting === 'whoVerdict' ? s.pending : null;

    // carta en la cabeza del rival (yo la veo, él no)
    const img = $('whoCardImg');
    if (oppCard) img.setAttribute('href', oppCard.file); else img.removeAttribute('href');
    $('whoOppLabel').innerHTML = 'Tu rival: <b>' + esc(opp.name) + '</b>' + (opp.connected ? '' : ' 📴') +
      ' · Su carta: <b>' + esc(oppCard ? oppCard.name : '?') + '</b>';

    // la carta que le estoy mostrando
    const shown = $('whoShown');
    const pc = pending && card(pending.characterId);
    if (pending && pending.from === me && pc) {
      const key = 'sh:' + pending.characterId;
      if (shown.dataset.key !== key) { shown.dataset.key = key; shown.innerHTML = cardHTML(pc, '¿Soy ' + pc.name + '?'); }
      shown.classList.remove('hidden');
    } else {
      shown.dataset.key = '';
      shown.classList.add('hidden');
    }
    // mientras le muestro una carta, el rival "piensa" (achina, duda, mira de reojo…)
    sil().classList.toggle('thinking', !!(pending && pending.from === me));

    // me preguntan a mí: SÍ / NO
    const ab = $('whoAnswer');
    if (pending && pending.from !== me && pc) {
      $('whoAnswerQ').innerHTML = '<b>' + esc(opp.name) + '</b> te muestra una carta: <b>¿Soy ' + esc(pc.name) + '?</b>';
      const key = 'ans:' + pending.characterId + ':' + s.opponentCharacter;
      if ($('whoAnswerCards').dataset.key !== key) {
        $('whoAnswerCards').dataset.key = key;
        $('whoAnswerCards').innerHTML = cardHTML(pc) + '<div class="who-vs">Su carta real</div>' + cardHTML(oppCard);
      }
      ab.classList.remove('hidden');
    } else {
      ab.classList.add('hidden');
    }

    const g = canGuess(s);
    $('whoBtnGuess').disabled = !g;
    const hand = card(lib.hand);
    $('whoBtnGuess').textContent = g && hand ? '❓ ¿Soy ' + hand.name + '?' : '❓ ¿Soy...?';
    renderHand();
    if (libMode === 'guess' && !g) close();
    if (s.phase !== 'playing') close();
  }

  // ---------- biblioteca ----------
  function open(mode) {
    libMode = mode;
    libSel = mode === 'guess' ? lib.hand : null;
    $('whoLibSearch').value = '';
    $('whoLib').classList.remove('hidden');
    renderLib();
  }
  function close() {
    $('whoLib').classList.add('hidden');
  }
  function renderLib() {
    const guess = libMode === 'guess';
    $('whoLibTitle').textContent = guess ? '¿Soy...? Elegí la carta' : 'Biblioteca';
    $('whoLibHint').textContent = guess
      ? 'Tocá la carta que creés ser y confirmá. Tu rival te va a decir SÍ o NO.'
      : 'Clic: tachar (solo lo ves vos). Arrastrá una carta a tu mano, o tocá ✋, para marcar quién creés ser.';
    const all = api.poolChars();
    const q = norm($('whoLibSearch').value);
    const list = all.filter(c => !q || norm(c.name).includes(q));
    $('whoLibGrid').innerHTML = list.map(c =>
      '<div class="who-lcard' + (lib.crossed.has(c.id) ? ' crossed' : '') + (lib.hand === c.id ? ' inhand' : '') + (libSel === c.id ? ' selected' : '') +
      '" draggable="true" data-id="' + esc(c.id) + '">' +
      '<img src="' + esc(c.file) + '" alt="" loading="lazy" draggable="false"><span>' + esc(c.name) + '</span>' +
      (guess ? '' : '<button class="who-lhand" data-act="hand" title="A mi mano">✋</button>') + '</div>'
    ).join('') || '<p class="hint">No hay personajes con ese nombre.</p>';
    $('whoLibCount').textContent = 'Tachados: ' + all.filter(c => lib.crossed.has(c.id)).length + '/' + all.length;
    const ok = $('whoLibConfirm');
    ok.classList.toggle('hidden', !guess);
    ok.disabled = !libSel;
    const sel = card(libSel);
    ok.textContent = sel ? 'Mostrar: ¿Soy ' + sel.name + '?' : 'Elegí una carta';
    renderHand();
  }

  function init(a) {
    api = a;
    $('whoEmotes').innerHTML = EMOTES.map(([k, ico, label]) =>
      '<button class="btn who-emote" data-emote="' + k + '" title="' + label + '">' + ico + '<small>' + label + '</small></button>').join('');
    $('whoEmotes').addEventListener('click', e => {
      const b = e.target.closest('[data-emote]');
      if (!b) return;
      api.send('whoEmote', { type: b.dataset.emote });
      b.classList.remove('sent');
      void b.offsetWidth;
      b.classList.add('sent');
    });

    $('whoBtnGuess').onclick = () => open('guess');
    $('whoBtnLib').onclick = () => open('browse');
    $('whoHand').onclick = () => open('browse');
    $('whoYes').onclick = () => api.send('whoAnswer', { yes: true }, r => r.error && api.toast(api.errText(r.error)));
    $('whoNo').onclick = () => api.send('whoAnswer', { yes: false }, r => r.error && api.toast(api.errText(r.error)));

    $('whoLibGrid').addEventListener('click', e => {
      const el = e.target.closest('.who-lcard');
      if (!el) return;
      const id = el.dataset.id;
      if (e.target.closest('[data-act="hand"]')) return setHand(id);
      if (libMode === 'guess') libSel = id;
      else {
        if (lib.crossed.has(id)) lib.crossed.delete(id); else lib.crossed.add(id);
        if (lib.hand === id && lib.crossed.has(id)) lib.hand = null;
        saveLib();
      }
      renderLib();
    });
    $('whoLibGrid').addEventListener('dragstart', e => {
      const el = e.target.closest('.who-lcard');
      if (!el) return;
      e.dataTransfer.setData('text/plain', el.dataset.id);
      e.dataTransfer.effectAllowed = 'copy';
    });
    ['whoLibHand', 'whoHand'].forEach(id => {
      const z = $(id);
      z.addEventListener('dragover', e => { e.preventDefault(); z.classList.add('drop-over'); });
      z.addEventListener('dragleave', () => z.classList.remove('drop-over'));
      z.addEventListener('drop', e => {
        e.preventDefault();
        z.classList.remove('drop-over');
        setHand(e.dataTransfer.getData('text/plain'));
      });
    });
    $('whoLibSearch').addEventListener('input', renderLib);
    $('whoLibClose').onclick = close;
    $('whoLib').addEventListener('click', e => { if (e.target.id === 'whoLib') close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    $('whoLibConfirm').onclick = () => {
      if (!libSel) return;
      api.send('whoGuess', { characterId: libSel }, r => r.error && api.toast(api.errText(r.error)));
      close();
    };
  }

  // Ronda nueva: la silueta vuelve a la normalidad.
  function reset() {
    clearTimeout(animTimer);
    const el = sil();
    if (el) el.setAttribute('class', 'who-sil');
    $('whoBubble').classList.add('hidden');
    close();
  }

  return { init, render, reset, close, onResult, onEmote };
})();
