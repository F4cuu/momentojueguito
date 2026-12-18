'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ERR = {
    SALA_LLENA: 'La sala ya tiene 2 jugadores.',
    SALA_NO_EXISTE: 'Esa sala no existe (o ya expiró).',
    PARTIDA_EN_CURSO: 'La partida ya empezó.',
    NO_ES_TU_TURNO: 'No es tu turno.',
    ESPERANDO_RESPUESTA: 'Esperá la respuesta a tu pregunta.',
    PREGUNTA_INVALIDA: 'Escribí una pregunta (máximo 200 caracteres).',
    RONDA_NO_ACTIVA: 'La ronda no está activa.',
    DESCONECTADO: 'Sin conexión. Reintentá en un momento.',
    POOLS_INVALIDOS: 'Tiene que quedar al menos un grupo de personajes tildado.',
    MODO_INVALIDO: 'Modo de juego inválido.',
    FRASE_INVALIDA: 'Escribí una frase (máximo 80 caracteres).',
    YA_PROPUESTO: 'Ese personaje ya fue propuesto para ese grupo.',
    MODO_INCORRECTO: 'Eso no se puede hacer en este modo de juego.',
    SIN_PROPUESTA: 'Ya no hay ninguna propuesta pendiente.',
    NO_PUEDES_RESPONDER: 'Ahora no podés responder eso.',
    ES_TU_PERSONAJE: 'Ese es tu personaje: no lo podés descartar.',
    YA_ADIVINASTE: 'Ya adivinaste tu personaje.',
    PERSONAJE_INVALIDO: 'Ese personaje no está en esta partida.',
  };
  const POOL_NAMES = { bc: 'Black Clover', dnd: 'Torre (D&D)', jjk: 'Jujutsu Kaisen', kono: 'Konosuba' };
  const GM_NAMES = { guess: 'Adivinar personaje', group: 'Grupo social', whoami: '¿Quién soy?' };
  const GM_DESC = {
    guess: 'Cada uno tiene un personaje secreto. Gana quien adivine el del otro. Vidas infinitas: fallar solo pasa el turno.',
    group: 'Cada uno inventa una frase secreta (ej: “pelo negro”). Proponé personajes al “?” del rival: él decide si entran en su grupo. Gana quien adivine la frase del otro.',
    whoami: 'Ves la carta en la cabeza de tu rival, pero no la tuya. Discutan y, en tu turno, mostrá una carta: “¿Soy...?”. El rival dice SÍ o NO. Gana quien adivine el suyo con menos intentos.',
  };
  const poolName = k => POOL_NAMES[k] || k;
  const cfgText = c => c ? GM_NAMES[c.gameMode] + ' · ' + c.pools.map(poolName).join(' + ') : '';
  const errText = code => ERR[code] || 'Algo salió mal. Probá de nuevo.';

  let chars = [];
  const charMap = {};
  let state = null;
  let session = null;
  let zoneLocal = null; // id de mi carta posada sobre el "?" del rival
  let guessPending = false;
  let celebrationUntil = 0;
  const struck = new Set();
  let rivalStruck = [];
  let galleryKey = null;
  let connBanner = '';
  let toastTimer = null;
  let phraseMode = false;
  let changeOpen = false;

  try { session = JSON.parse(sessionStorage.getItem('session') || 'null'); } catch (e) { session = null; }
  const saveSession = () => { try { sessionStorage.setItem('session', JSON.stringify(session)); } catch (e) { /* sin storage */ } };
  const clearSession = () => { session = null; try { sessionStorage.removeItem('session'); } catch (e) { /* sin storage */ } };
  const savedName = () => { try { return localStorage.getItem('name') || ''; } catch (e) { return ''; } };

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 2800);
  }

  function showScreen(name) {
    ['Home', 'Lobby', 'Game'].forEach(n => $('screen' + n).classList.toggle('hidden', n !== name));
  }

  function updateBanner() {
    let text = connBanner;
    if (!text && state && state.phase === 'playing') {
      const opp = state.players[1 - state.me];
      if (opp && !opp.connected) text = opp.name + ' se desconectó. Esperando que vuelva…';
    }
    $('banner').textContent = text;
    $('banner').classList.toggle('hidden', !text);
  }

  // ---------- Inicio / sala ----------
  function setHomeError(msg) { $('homeError').textContent = msg || ''; }
  const myNameInput = () => {
    const n = $('nameInput').value.trim().slice(0, 20);
    try { localStorage.setItem('name', n); } catch (e) { /* sin storage */ }
    return n;
  };

  $('btnCreate').onclick = () => {
    setHomeError('');
    Net.send('createRoom', { name: myNameInput() }, r => {
      if (r.error) return setHomeError(errText(r.error));
      session = { code: r.code, token: r.token };
      saveSession();
    });
  };
  $('btnJoin').onclick = () => {
    setHomeError('');
    const code = $('codeInput').value.trim().toUpperCase();
    if (code.length !== 4) return setHomeError('Escribí el código de 4 letras de la sala.');
    Net.send('joinRoom', { code, name: myNameInput() }, r => {
      if (r.error) return setHomeError(errText(r.error));
      session = { code: r.code, token: r.token };
      saveSession();
    });
  };
  $('btnReady').onclick = () => Net.send('ready', {}, r => r.error && toast(errText(r.error)));

  const roomLink = () => location.origin + '/?sala=' + state.code;
  async function copyLink() {
    const link = roomLink();
    try { await navigator.clipboard.writeText(link); toast('Link copiado'); }
    catch (e) { window.prompt('Copiá este link:', link); }
  }
  $('btnCopy').onclick = copyLink;
  $('btnCopyGame').onclick = copyLink;
  $('btnMute').onclick = () => { $('btnMute').textContent = Sfx.toggle() ? '🔇' : '🔊'; };
  $('btnMute').textContent = Sfx.isMuted() ? '🔇' : '🔊';

  // ---------- Galería ----------
  function buildGallery(pools) {
    const g = $('gallery');
    g.innerHTML = '';
    galleryKey = pools ? pools.join(',') : null;
    chars.filter(c => !pools || pools.includes(c.pool)).forEach(c => {
      const d = document.createElement('div');
      d.className = 'gcard';
      d.dataset.id = c.id;
      d.innerHTML = '<img loading="lazy" src="' + esc(c.file) + '" alt=""><span>' + esc(c.name) + '</span>';
      g.appendChild(d);
    });
  }
  function flashBox(side, cls, ms) {
    const box = $('box' + side);
    box.classList.remove(cls);
    void box.offsetWidth;
    box.classList.add(cls);
    setTimeout(() => box.classList.remove(cls), ms);
  }
  // Grietas radiales para cuando la foto se incrusta en el recuadro.
  function crackSVG() {
    let d = '';
    for (let i = 0; i < 9; i++) {
      let a = (i / 9) * Math.PI * 2 + Math.random() * 0.5, x = 50, y = 50;
      d += 'M50 50';
      for (let k = 0; k < 4; k++) {
        a += (Math.random() - 0.5) * 0.7;
        const len = 7 + Math.random() * 9;
        x += Math.cos(a) * len; y += Math.sin(a) * len * 1.3;
        d += 'L' + x.toFixed(1) + ' ' + y.toFixed(1);
      }
    }
    return '<svg class="crack" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="' + d + '"/></svg>';
  }
  const isGroup = () => !!state && state.gameMode === 'group';
  const isWho = () => !!state && state.gameMode === 'whoami';
  function updateAway() {
    const away = new Set(Ragdoll.ids());
    // grupo social: marco lo que ya sé del grupo del rival
    // grupo social: ✔ los del grupo del rival; tachados (solo para mí) los que me rechazó.
    // adivinar personaje: ✕ los que el rival regaló como "no es mi personaje".
    const opp = state && state.players[1 - state.me];
    const yes = new Set(opp && isGroup() ? opp.confirmed : []);
    const no = new Set(opp && !isGroup() ? opp.discarded || [] : []);
    const rejected = new Set(opp && isGroup() ? opp.rejected : []);
    const part = new Set(opp && isGroup() ? opp.partial || [] : []);
    document.querySelectorAll('.gcard').forEach(el => {
      el.classList.toggle('away', away.has(el.dataset.id));
      el.classList.toggle('struck', struck.has(el.dataset.id) || rejected.has(el.dataset.id));
      el.classList.toggle('gyes', yes.has(el.dataset.id));
      el.classList.toggle('gno', no.has(el.dataset.id));
      el.classList.toggle('gpart', part.has(el.dataset.id));
    });
  }
  const canGuess = () => !!state && state.phase === 'playing' && state.turn === state.me && state.awaiting === 'ask' && !guessPending;
  const targetSide = () => 1 - state.me; // el recuadro "?" está del lado del rival

  $('gallery').addEventListener('click', e => {
    const card = e.target.closest('.gcard');
    if (!card || e.button !== 0) return;
    const id = card.dataset.id;
    if (struck.has(id)) struck.delete(id); else struck.add(id);
    sendStrikes();
    updateAway();
    renderStrikes();
  });

  const sendStrikes = () => { if (!isWho()) Net.send('strikes', { ids: [...struck] }); };
  const thumb = (id, cls) => '<div class="sk ' + cls + '" title="' + esc(charMap[id].name) + '"><img src="' + esc(charMap[id].file) + '" alt=""></div>';
  function renderStrikes() {
    if (!state) return;
    if (isWho()) {
      // ¿Quién soy?: debajo de cada uno, sus intentos y si ya adivinó
      [0, 1].forEach(i => {
        const p = state.players[i];
        const c = p.guessedAs && charMap[p.guessedAs];
        $('stt' + i).textContent = 'Intentos: ' + (p.attempts || 0);
        $('strikes' + i).innerHTML = c ? '<div class="sk-sep">✔ Adivinó: ' + esc(c.name) + '</div>' : '';
      });
      return;
    }
    if (isGroup()) {
      // tabla del grupo de cada jugador: los validados (y abajo los rechazados)
      [0, 1].forEach(i => {
        const p = state.players[i];
        const yes = p.confirmed.filter(id => charMap[id]);
        const half = (p.partial || []).filter(id => charMap[id]);
        $('strikes' + i).innerHTML = yes.map(id => thumb(id, 'ok')).join('') +
          (half.length ? '<div class="sk-sep">Parcialmente (' + half.length + ')</div>' + half.map(id => thumb(id, 'pa')).join('') : '');
        $('stt' + i).textContent = yes.length || half.length ? 'En el grupo (' + yes.length + ')' : 'Grupo vacío';
      });
      return;
    }
    const fill = (i, ids) => {
      $('strikes' + i).innerHTML = ids.filter(id => charMap[id]).map(id =>
        '<div class="sk" title="' + esc(charMap[id].name) + '"><img src="' + esc(charMap[id].file) + '" alt=""></div>').join('');
      $('stt' + i).textContent = ids.length ? 'Descartó (' + ids.length + ')' : '';
    };
    fill(state.me, [...struck]);
    fill(1 - state.me, rivalStruck);
    // descartes regalados ("no es mi personaje"), visibles para los dos
    [0, 1].forEach(i => {
      const g = (state.players[i].discarded || []).filter(id => charMap[id]);
      if (!g.length) return;
      $('strikes' + i).insertAdjacentHTML('afterbegin', '<div class="sk-sep">Regaló: no es (' + g.length + ')</div>' +
        g.map(id => thumb(id, 'gift')).join('') + '<div class="sk-sep"></div>');
    });
  }

  function startGrab(e, id) {
    if (!state || state.phase !== 'playing' || zoneLocal || isWho()) return;
    if (Ragdoll.has(id) && !Ragdoll.isFree(id)) return;
    e.preventDefault();
    Sfx.grab();
    Ragdoll.grab(id, e.clientX, e.clientY);
  }
  // Clic derecho: primero cartas sueltas en pantalla (por geometría, respetando su inclinación), si no la galería.
  document.addEventListener('mousedown', e => {
    if (e.button !== 2 || Board.contains(e.target)) return;
    if ($('screenGame').classList.contains('hidden')) return;
    const loose = Ragdoll.cardAt(e.clientX, e.clientY);
    if (loose) return startGrab(e, loose);
    const card = e.target.closest && e.target.closest('.gcard');
    if (card) startGrab(e, card.dataset.id);
  });
  document.addEventListener('contextmenu', e => {
    if (!$('screenGame').classList.contains('hidden')) e.preventDefault();
  });
  window.addEventListener('mousemove', e => {
    if (!Ragdoll.isDragging()) return;
    Ragdoll.setTarget(e.clientX, e.clientY);
    $('box' + targetSide()).classList.toggle('hot', Ragdoll.overZone() && canGuess());
    if (state) $('box' + state.me).classList.toggle('hot', Ragdoll.overOwn());
  });
  window.addEventListener('mouseup', e => {
    if (e.button !== 2 || !Ragdoll.isDragging()) return;
    document.querySelectorAll('.box').forEach(b => b.classList.remove('hot'));
    const res = Ragdoll.release();
    if (!res) return;
    if (res.where === 'own') {
      const id = res.id;
      Net.send('gift', { characterId: id }, r => {
        if (r.error) return toast(errText(r.error));
        Sfx.good();
        toast(isGroup() ? 'Regalaste a ' + charMap[id].name + ': ahora está en tu grupo.' : 'Regalaste: ' + charMap[id].name + ' no es tu personaje.');
      });
    } else if (res.where === 'zone') zoneLocal = res.id;
    else if (res.wasOverZone) toast('Solo podés adivinar en tu turno, antes de preguntar.');
    updateZoneUI();
  });

  // ---------- Zona de adivinanza ----------
  function updateZoneUI() {
    if (!state) return;
    if (zoneLocal && !Ragdoll.has(zoneLocal)) zoneLocal = null;
    const tgt = targetSide();
    $('slot' + tgt).appendChild($('guessBtns'));
    $('guessBtns').classList.toggle('hidden', !zoneLocal);
    $('btnYes').disabled = guessPending;
    $('btnNo').disabled = guessPending;
    const opp = state.players[1 - state.me];
    $('cap0').textContent = '';
    $('cap1').textContent = '';
    if (!zoneLocal && Ragdoll.hasZoneCard() && opp) {
      $('cap' + state.me).textContent = isGroup()
        ? (state.awaiting === 'verdict' ? '¿Pertenece a tu grupo? Decidí abajo del chat.' : opp.name + ' va a proponer un personaje…')
        : opp.name + ' va a intentar adivinar…';
    }
    if (zoneLocal && guessPending && isGroup()) $('cap' + tgt).textContent = 'Esperando que ' + opp.name + ' decida…';
    $('box' + tgt).classList.toggle('disabled', !canGuess());
    $('box' + state.me).classList.remove('disabled');
  }

  $('btnYes').onclick = () => {
    const id = zoneLocal;
    if (!id || guessPending) return;
    guessPending = true;
    updateZoneUI();
    // grupo social: la carta queda en el "?" hasta que el rival la valide (llega proposalResult)
    Net.send(isGroup() ? 'propose' : 'guess', { characterId: id }, r => {
      if (r.error) {
        guessPending = false;
        toast(errText(r.error));
        Ragdoll.sendHome(id);
        Net.send('dragEnd', { id, mode: 'home' });
        zoneLocal = null;
      } else if (!isGroup()) guessPending = false;
      updateZoneUI();
    });
  };
  $('btnNo').onclick = () => {
    const id = zoneLocal;
    if (!id || guessPending) return;
    zoneLocal = null;
    Net.send('zoneCancel', { id });
    Ragdoll.eject(id, targetSide());
    updateZoneUI();
  };

  // ---------- Chat ----------
  $('askForm').onsubmit = e => {
    e.preventDefault();
    const text = $('askInput').value.trim();
    if (!text) return;
    Net.send('ask', { text }, r => {
      if (r.error) toast(errText(r.error)); else $('askInput').value = '';
    });
  };
  $('btnPhrase').onclick = () => { phraseMode = true; render(); $('phraseGuessInput').focus(); };
  $('btnPhraseBack').onclick = () => { phraseMode = false; render(); };
  // ¿Quién soy?: chat libre para discutir
  $('sayForm').onsubmit = e => {
    e.preventDefault();
    const text = $('sayInput').value.trim();
    if (!text) return;
    Net.send('say', { text }, r => { if (r.error) toast(errText(r.error)); else $('sayInput').value = ''; });
  };
  $('phraseForm').onsubmit = e => {
    e.preventDefault();
    const text = $('phraseGuessInput').value.trim();
    if (!text) return;
    Net.send('guessPhrase', { text }, r => {
      if (r.error) return toast(errText(r.error));
      $('phraseGuessInput').value = '';
      phraseMode = false;
      render();
    });
  };
  $('verdictBtns').addEventListener('click', e => {
    const b = e.target.closest('button[data-v]');
    if (b) Net.send('verdict', { valid: b.dataset.v === 'p' ? 'partial' : b.dataset.v === '1' }, r => r.error && toast(errText(r.error)));
  });
  $('phraseBtns').addEventListener('click', e => {
    const b = e.target.closest('button[data-c]');
    if (b) Net.send('judgePhrase', { correct: b.dataset.c === 'p' ? 'partial' : b.dataset.c === '1' }, r => r.error && toast(errText(r.error)));
  });
  $('setupForm').onsubmit = e => {
    e.preventDefault();
    const text = $('setupInput').value.trim();
    if (!text) return;
    Net.send('setPhrase', { text }, r => r.error && toast(errText(r.error)));
  };
  // ---------- Bloc de notas (privado, se guarda en este navegador por sala y jugador) ----------
  let notesKey = null;
  const notesStore = {
    get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento: solo en memoria */ } },
  };
  function renderNotes(s) {
    const show = !!s && !['lobby', 'choosing'].includes(s.phase);
    $('notes').classList.toggle('hidden', !show);
    if (!show) return;
    $('notes').classList.toggle('right', s.me === 1);
    $('notes').classList.toggle('left', s.me !== 1);
    const k = 'notas:' + s.code + ':' + s.me;
    if (k !== notesKey) { notesKey = k; $('notesText').value = notesStore.get(k); }
  }
  $('notesTab').onclick = () => {
    $('notes').classList.toggle('open');
    if ($('notes').classList.contains('open')) $('notesText').focus();
  };
  $('notesText').addEventListener('input', () => notesKey && notesStore.set(notesKey, $('notesText').value));

  $('btnSkip').onclick = () => Net.send('skip', {}, r => r.error && toast(errText(r.error)));
  $('answerBtns').addEventListener('click', e => {
    const b = e.target.closest('button[data-a]');
    if (b) Net.send('answer', { answer: b.dataset.a }, r => r.error && toast(errText(r.error)));
  });

  // ---------- Render ----------

  // ---------- Configuración (pools + modo) ----------
  const poolIds = () => [...new Set(chars.map(c => c.pool))];
  function cfgFormHTML(cfg, name) {
    const count = k => chars.filter(c => c.pool === k).length;
    return '<div class="cfg-group"><h3>Personajes</h3>' + poolIds().map(k =>
      '<label class="chk"><input type="checkbox" data-pool="' + esc(k) + '"' + (cfg.pools.includes(k) ? ' checked' : '') + '>' +
      '<span>' + esc(poolName(k)) + ' <small>(' + count(k) + ')</small></span></label>').join('') + '</div>' +
      '<div class="cfg-group"><h3>Modo de juego</h3>' + Object.keys(GM_NAMES).map(m =>
      '<label class="chk gm"><input type="radio" name="' + name + '" data-gm="' + m + '"' + (cfg.gameMode === m ? ' checked' : '') + '>' +
      '<span>' + (m === 'whoami' ? '<img class="gm-ico" src="img/silueta.png" alt="">' : '') + '<b>' + GM_NAMES[m] + '</b><small>' + GM_DESC[m] + '</small></span></label>').join('') + '</div>';
  }
  function readCfg(box) {
    const pools = [...box.querySelectorAll('input[data-pool]:checked')].map(i => i.dataset.pool);
    const gm = box.querySelector('input[data-gm]:checked');
    return { pools, gameMode: gm ? gm.dataset.gm : 'guess' };
  }
  function fillCfg(box, cfg, name) {
    const key = JSON.stringify(cfg);
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    box.innerHTML = cfgFormHTML(cfg, name);
  }
  $('cfgForm').addEventListener('change', () => {
    const cfg = readCfg($('cfgForm'));
    if (!cfg.pools.length) { toast(ERR.POOLS_INVALIDOS); $('cfgForm').dataset.key = ''; return render(); }
    Net.send('setDraft', cfg, r => { if (r.error) { toast(errText(r.error)); $('cfgForm').dataset.key = ''; render(); } });
  });
  $('btnAccept').onclick = () => Net.send('acceptDraft', {}, r => r.error && toast(errText(r.error)));

  // Cambio en plena partida
  function openChange() {
    if (!state || state.change) return;
    changeOpen = true;
    $('changeForm').dataset.key = '';
    fillCfg($('changeForm'), { pools: state.pools, gameMode: state.gameMode }, 'gmChange');
    render();
  }
  $('btnChange').onclick = openChange;
  $('btnChangeOver').onclick = openChange;
  $('btnChangeClose').onclick = () => { changeOpen = false; render(); };
  $('btnChangeSend').onclick = () => {
    const cfg = readCfg($('changeForm'));
    if (!cfg.pools.length) return toast(ERR.POOLS_INVALIDOS);
    Net.send('proposeChange', cfg, r => {
      if (r.error) return toast(errText(r.error));
      changeOpen = false;
      render();
    });
  };
  $('btnChangeYes').onclick = () => Net.send('answerChange', { yes: true }, r => r.error && toast(errText(r.error)));
  $('btnChangeNo').onclick = () => Net.send('answerChange', { yes: false }, r => r.error && toast(errText(r.error)));
  $('btnChangeCancel').onclick = () => Net.send('answerChange', { yes: false }, r => r.error && toast(errText(r.error)));

  function renderLobby() {
    showScreen('Lobby');
    const s = state;
    const choosing = s.phase === 'choosing';
    $('cfgBox').classList.toggle('hidden', !choosing);
    if (choosing && s.draft) {
      fillCfg($('cfgForm'), s.draft, 'gmDraft');
      const opp = s.players[1 - s.me].name;
      const mine = s.accept[s.me], theirs = s.accept[1 - s.me];
      $('btnAccept').disabled = mine;
      $('btnAccept').textContent = mine ? '✔ Aceptaste' : 'Aceptar configuración';
      $('cfgMsg').textContent = mine ? 'Esperando que ' + opp + ' acepte…' : theirs ? opp + ' ya aceptó. ¡Aceptá vos!' : 'Tildá los grupos de personajes y elegí el modo.';
    }
    $('lobbyCode').textContent = s.code;
    $('lobbyLink').value = roomLink();
    $('lobbyPlayers').innerHTML = s.players.map((p, i) =>
      '<li><span>Jugador ' + (i + 1) + ': ' + esc(p.name) + '</span><span class="' + (p.ready ? 'ok' : 'wait') + '">' + (p.ready ? '✔ Listo' : 'Esperando…') + '</span></li>').join('') +
      (s.players.length < 2 ? '<li><span class="wait">Esperando al otro jugador…</span></li>' : '');
    const me = s.players[s.me];
    $('btnReady').classList.toggle('hidden', choosing);
    $('btnReady').disabled = me.ready || s.players.length < 2;
    $('btnReady').textContent = me.ready ? 'Esperando al rival…' : '¡Listo!';
    $('lobbyMsg').textContent = choosing ? '' : s.players.length < 2 ? 'Cuando entre tu rival, los dos aprietan “Listo” y empieza la partida.' : '';
    Board.setVisible(false);
  }

  function turnText(s) {
    const opp = s.players[1 - s.me].name;
    if (s.gameMode === 'whoami') {
      const pc = s.pending && charMap[s.pending.characterId];
      if (s.awaiting === 'whoVerdict') return s.turn === s.me ? 'Le mostraste una carta a ' + opp + '… ¿qué te dirá?' : opp + ' pregunta: ¿Soy ' + (pc ? pc.name : '?') + '? ¡Respondé!';
      if (s.turn === s.me) return 'Tu turno: discutan y, cuando estés seguro, “¿Soy...?”';
      return 'Turno de ' + opp + ': está adivinando su personaje' + (s.players[s.me].guessedAs ? '' : ' (después te toca)');
    }
    if (s.gameMode === 'group') {
      const pc = s.pending && s.pending.characterId && charMap[s.pending.characterId];
      if (s.awaiting === 'verdict') return s.turn === s.me ? 'Esperando que ' + opp + ' decida si ' + (pc ? pc.name : 'el personaje') + ' es de su grupo…' : opp + ' propone a ' + (pc ? pc.name : '?') + ': ¿es de tu grupo?';
      if (s.awaiting === 'phraseVerdict') return s.turn === s.me ? 'Esperando que ' + opp + ' diga si acertaste la frase…' : opp + ' arriesga: “' + s.pending.text + '”. ¿Es tu frase?';
      if (s.turn === s.me && s.awaiting === 'ask') return 'Tu turno: preguntá, arrastrá un personaje al “?” para proponerlo o adiviná la frase';
    }
    if (s.turn === s.me) return s.awaiting === 'ask' ? 'Tu turno: preguntá, cedé el turno o arrastrá un personaje al “?”' : 'Esperando la respuesta de ' + opp + '…';
    return s.awaiting === 'ask' ? 'Turno de ' + opp + '…' : opp + ' preguntó. ¡Respondé!';
  }

  // Cada lado muestra a su jugador: el propio recuadro con mi personaje y el del rival en negro con "?".
  function renderSide(i) {
    const s = state;
    const p = s.players[i];
    const mine = i === s.me;
    $('pname' + i).textContent = p.name + (mine ? ' (vos)' : '');
    const box = $('box' + i);
    if (s.gameMode === 'whoami') {
      // la mía: dorso (huevo) hasta adivinarla · la del rival: a la vista
      const id = mine ? s.myCharacter : s.opponentCharacter;
      const c = id && charMap[id];
      const key = (mine ? 'w:' : 'wo:') + (id || 'dorso');
      if (box.dataset.key !== key) {
        box.dataset.key = key;
        box.className = 'box ' + (mine ? 'mine' : 'whoopp') + (c ? '' : ' dorso');
        box.innerHTML = '<img src="' + esc(c ? c.file : 'img/dorso.png') + '" alt="">';
      }
      $('boxname' + i).textContent = mine ? (c ? 'Eras: ' + c.name : 'Tu carta (no la ves)') : (c ? c.name : '?');
      return;
    }
    if (s.gameMode === 'group') {
      const key = mine ? 'p:' + (s.myPhrase || '') : 'tg';
      if (box.dataset.key !== key) {
        box.dataset.key = key;
        box.className = 'box ' + (mine ? 'mine phrase' : 'target');
        box.innerHTML = mine ? '<span class="ph">' + esc(s.myPhrase || '…') + '</span>' : '<span class="q">?</span>';
      }
      $('boxname' + i).textContent = mine ? 'Tu frase secreta' : (p.hasPhrase ? 'Grupo a adivinar' : 'Escribiendo su frase…');
      return;
    }
    const ch = mine ? (charMap[s.myCharacter] || { name: '?', file: '' }) : null;
    const key = mine ? 'm:' + s.myCharacter : 't';
    if (box.dataset.key !== key) {
      box.dataset.key = key;
      box.className = 'box ' + (mine ? 'mine' : 'target');
      box.innerHTML = mine ? '<img src="' + esc(ch.file) + '" alt="">' : '<span class="q">?</span>';
    }
    $('boxname' + i).textContent = mine ? ch.name : 'Personaje a adivinar';
  }

  function renderGame() {
    showScreen('Game');
    const s = state;
    $('gameCode').textContent = s.code;
    $('score').innerHTML = esc(s.players[0].name) + ' (J1) <b>' + s.wins[0] + '</b> – <b>' + s.wins[1] + '</b> ' + esc(s.players[1].name) + ' (J2)';
    renderSide(0);
    renderSide(1);

    const playing = s.phase === 'playing';
    const myTurn = playing && s.turn === s.me;
    $('turnInfo').textContent = playing ? turnText(s) : '';
    $('turnInfo').classList.toggle('mine', myTurn || (playing && !myTurn && (s.awaiting === 'verdict' || s.awaiting === 'phraseVerdict')));
    const group = s.gameMode === 'group';
    const who = s.gameMode === 'whoami';
    $('screenGame').classList.toggle('whoami', who);
    document.querySelector('#chatPanel .chathead h2').textContent = who ? 'Discusión' : 'Preguntas';
    $('whoStage').classList.toggle('hidden', !who);
    $('sayForm').classList.toggle('hidden', !(who && playing));
    if (who && playing && !myTurn && s.awaiting === 'whoVerdict') $('turnInfo').classList.add('mine');
    if (!(myTurn && s.awaiting === 'ask' && group)) phraseMode = false;
    $('askForm').classList.toggle('hidden', who || !(myTurn && s.awaiting === 'ask') || phraseMode);
    $('btnPhrase').classList.toggle('hidden', !group);
    $('phraseForm').classList.toggle('hidden', !phraseMode);
    $('answerBtns').classList.toggle('hidden', !(playing && !myTurn && s.awaiting === 'answer'));
    $('verdictBtns').classList.toggle('hidden', !(playing && !myTurn && s.awaiting === 'verdict'));
    $('phraseBtns').classList.toggle('hidden', !(playing && !myTurn && s.awaiting === 'phraseVerdict'));
    $('cfgInfo').textContent = cfgText(s);
    $('galhint').textContent = 'Clic izquierdo: tachar · Clic derecho (mantener): arrastrar · Al “?” del rival: ' + (group ? 'proponer' : 'adivinar') +
      ' · A tu recuadro: regalar ' + (group ? '(lo sumás a tu grupo)' : '(“no es mi personaje”)');
    if (who) Who.render(s); else Who.close();
    $('btnChange').disabled = !!s.change || s.phase === 'ended';

    // grupo social: escribir la frase secreta
    const setup = s.phase === 'setup';
    $('setupBox').classList.toggle('hidden', !setup);
    if (setup) {
      const opp = s.players[1 - s.me];
      $('setupMsg').textContent = s.myPhrase
        ? (opp.hasPhrase ? '' : 'Guardaste “' + s.myPhrase + '”. Esperando la frase de ' + opp.name + '… (la podés corregir)')
        : (opp.hasPhrase ? opp.name + ' ya escribió la suya.' : '');
    }

    // cambio de modo / pools
    $('changeModal').classList.toggle('hidden', !changeOpen || !!s.change);
    $('changeAsk').classList.toggle('hidden', !s.change);
    if (s.change) {
      const mineCh = s.change.by === s.me;
      const by = s.players[s.change.by].name;
      $('changeAskTitle').textContent = mineCh ? 'Propuesta enviada' : by + ' quiere cambiar la partida';
      $('changeAskText').textContent = (mineCh ? 'Esperando que ' + s.players[1 - s.me].name + ' acepte: ' : 'Nueva configuración: ') + cfgText(s.change) + '. Arranca una ronda nueva.';
      $('changeAskBtns').classList.toggle('hidden', mineCh);
      $('changeWaitBtns').classList.toggle('hidden', !mineCh);
    }

    const log = $('chatLog');
    log.innerHTML = s.chat.map(m => {
      const who = esc(s.players[m.from].name);
      if (m.kind === 'question') return '<div class="msg' + (m.from === s.me ? ' mine' : '') + '"><small>' + who + '</small>' + esc(m.text) + '</div>';
      if (m.kind === 'say') return '<div class="msg' + (m.from === s.me ? ' mine' : '') + '"><small>' + who + '</small>' + esc(m.text) + '</div>';
      if (m.kind === 'whoGuess') {
        const c = charMap[m.characterId];
        return '<div class="msg sys' + (m.from === s.me ? ' mine' : '') + '"><small>' + who + ' pregunta: ¿Soy...?</small>' +
          (c ? '<img src="' + esc(c.file) + '" alt=""> ' + esc(c.name) : '?') + '</div>';
      }
      if (m.kind === 'whoVerdict') return '<div class="msg ans ' + (m.text === 'Sí' ? 'si' : 'no') + '">' + who + ': ' + (m.text === 'Sí' ? '👍 ¡Sí!' : '☝️ No') + '</div>';
      if (m.kind === 'skip') return '<div class="msg ans ns">' + who + ' ' + esc(m.text) + '</div>';
      if (m.kind === 'propose') {
        const c = charMap[m.characterId];
        return '<div class="msg sys' + (m.from === s.me ? ' mine' : '') + '"><small>' + who + ' propone para el grupo</small>' +
          (c ? '<img src="' + esc(c.file) + '" alt=""> ' + esc(c.name) : '?') + '</div>';
      }
      if (m.kind === 'gift' || m.kind === 'giftNo') {
        const c = charMap[m.characterId];
        return '<div class="msg sys gift"><small>' + who + (m.kind === 'gift' ? ' regala para su grupo' : ' regala: NO es su personaje') + '</small>' +
          (c ? '<img src="' + esc(c.file) + '" alt=""> ' + esc(c.name) : '?') + '</div>';
      }
      if (m.kind === 'verdict') return '<div class="msg ans ' + (m.text === 'Válido' ? 'si' : m.text === 'Parcialmente' ? 'pa' : 'no') + '">' + who + ': ' + esc(m.text) + '</div>';
      if (m.kind === 'phraseGuess') return '<div class="msg' + (m.from === s.me ? ' mine' : '') + '"><small>' + who + ' arriesga la frase</small>“' + esc(m.text) + '”</div>';
      if (m.kind === 'phraseVerdict') return '<div class="msg ans ' + (m.text === 'Incorrecto' ? 'no' : m.text === 'Parcialmente' ? 'pa' : 'si') + '">' + who + ': ' + esc(m.text) + '</div>';
      const cls = m.text === 'Sí' ? 'si' : m.text === 'No' ? 'no' : m.text === 'Parcialmente' ? 'pa' : 'ns';
      return '<div class="msg ans ' + cls + '">' + who + ': ' + esc(m.text) + '</div>';
    }).join('');
    log.scrollTop = log.scrollHeight;

    Board.setVisible(true);

    if (s.pools.length && s.pools.join(',') !== galleryKey) buildGallery(s.pools);
    updateAway();
    renderStrikes();
    updateZoneUI();
    renderOverlay();
  }

  function renderOverlay() {
    const s = state;
    const over = s.phase === 'roundOver' || s.phase === 'ended';
    if (!over || Date.now() < celebrationUntil || s.change || changeOpen) {
      $('overlay').classList.add('hidden');
      return;
    }
    const opp = s.players[1 - s.me];
    const won = s.winner === s.me;
    const tie = s.gameMode === 'whoami' && s.winner == null;
    $('overTitle').textContent = s.phase === 'ended' ? 'Partida terminada' : tie ? '¡Empate!' : (won ? '¡Ganaste la ronda!' : 'Perdiste la ronda');
    const group = s.gameMode === 'group';
    const myA = s.players[s.me].attempts || 0, opA = opp.attempts || 0;
    const t = n => n + ' intento' + (n === 1 ? '' : 's');
    $('overSub').textContent = s.gameMode === 'whoami'
      ? (tie ? 'Los dos adivinaron en ' + t(myA) + '.'
        : won ? (opp.guessedAs ? 'Adivinaste en ' + t(myA) + ' contra ' + t(opA) + ' de ' + opp.name + '.' : 'Adivinaste en ' + t(myA) + ' y ' + opp.name + ' ya no te podía alcanzar.')
          : (s.players[s.me].guessedAs ? opp.name + ' adivinó en ' + t(opA) + ' contra tus ' + t(myA) + '.' : opp.name + ' adivinó en ' + t(opA) + ' y ya no lo podías alcanzar.'))
      : group
      ? (won ? '¡Adivinaste la frase del grupo de ' + opp.name + '!' : opp.name + ' adivinó la frase de tu grupo.')
      : won
        ? '¡Adivinaste el personaje de ' + opp.name + '!'
        : opp.name + ' adivinó tu personaje.';
    $('overlay').querySelector('.reveal').classList.toggle('hidden', group);
    $('revPhrases').classList.toggle('hidden', !group);
    if (group) {
      $('revPhrases').innerHTML = '<div><small>Tu frase</small>“' + esc(s.myPhrase) + '”</div><div><small>Frase de ' + esc(opp.name) + '</small>“' + esc(s.opponentPhrase) + '”</div>';
    }
    const mine = charMap[s.myCharacter] || { name: '?', file: '' };
    const theirs = charMap[s.opponentCharacter] || { name: '?', file: '' };
    $('revMine').src = mine.file;
    $('revMineName').textContent = 'Tu personaje: ' + mine.name;
    $('revOpp').src = theirs.file;
    $('revOppName').textContent = 'De ' + opp.name + ': ' + theirs.name;
    $('overScore').innerHTML = esc(s.players[0].name) + ' <b>' + s.wins[0] + '</b> – <b>' + s.wins[1] + '</b> ' + esc(s.players[1].name);

    const ended = s.phase === 'ended';
    const voted = s.rematch[s.me] === true;
    $('overBtns').classList.toggle('hidden', ended || voted || !!s.change);
    $('btnChangeOver').classList.toggle('hidden', !!s.change);
    $('overWait').classList.toggle('hidden', ended || !voted);
    $('overWait').textContent = 'Esperando que ' + opp.name + ' responda…';
    $('btnHome').classList.toggle('hidden', !ended);
    $('overlay').classList.remove('hidden');
  }

  $('btnRematchYes').onclick = () => Net.send('rematch', { yes: true }, r => r.error && toast(errText(r.error)));
  $('btnRematchNo').onclick = () => Net.send('rematch', { yes: false }, r => r.error && toast(errText(r.error)));
  $('btnHome').onclick = () => { clearSession(); location.href = '/'; };

  function render() {
    if (!state) { showScreen('Home'); Board.setVisible(false); renderNotes(null); updateBanner(); return; }
    renderNotes(state);
    if (state.phase === 'lobby' || state.phase === 'choosing') {
      renderLobby();
      ['setupBox', 'changeModal', 'changeAsk'].forEach(m => $(m).classList.add('hidden'));
    } else renderGame();
    updateBanner();
  }

  // ---------- Red ----------
  Net.on('state', s => {
    const prev = state;
    state = s;
    const newRound = !prev || prev.round !== s.round;
    if (newRound || (s.phase === 'playing' && prev.phase !== 'playing')) {
      // ronda nueva (revancha o cambio de modo/pools) o arranque del juego tras escribir las frases
      if (newRound) { Ragdoll.clearAll(); Board.clear(); struck.clear(); rivalStruck = []; document.querySelectorAll('.crack').forEach(c => c.remove()); Who.reset(); }
      zoneLocal = null;
      guessPending = false;
      celebrationUntil = 0;
      if (newRound) { changeOpen = false; $('setupInput').value = ''; }
      if (s.phase === 'playing') Sfx.turn();
    } else if (prev && s.phase === 'playing' && prev.chat && s.chat) {
      const myMove = (s.turn === s.me && s.awaiting === 'ask') || (s.turn !== s.me && s.awaiting === 'answer');
      const wasMyMove = (prev.turn === prev.me && prev.awaiting === 'ask') || (prev.turn !== prev.me && prev.awaiting === 'answer');
      if (myMove && !wasMyMove) Sfx.turn();
      else if (s.chat.length > prev.chat.length) Sfx.msg();
    }
    if (prev && prev.phase === 'playing' && s.phase === 'playing' && !prev.players[1 - prev.me].connected && s.players[1 - s.me].connected) sendStrikes();
    render();
  });
  Net.on('dragMove', d => Ragdoll.remoteMove(d));
  Net.on('boardStroke', d => Board.remoteStroke(d));
  Net.on('boardClear', () => Board.clear());
  Net.on('boardOpen', d => Board.remoteOpen(d.open));
  Net.on('strikes', d => { rivalStruck = (d && Array.isArray(d.ids) ? d.ids : []).filter(id => charMap[id]); renderStrikes(); });
  Net.on('dragEnd', d => Ragdoll.remoteEnd(d));
  Net.on('zoneDrop', d => { Ragdoll.remoteZone(d); updateZoneUI(); });
  Net.on('zoneCancel', d => { Ragdoll.eject(d.id, state ? state.me : 0); updateZoneUI(); });
  // Grupo social: el rival decidió sobre el personaje propuesto.
  Net.on('proposalResult', ({ by, characterId, valid, partial }) => {
    const mine = state && by === state.me;
    if (valid || partial) { Ragdoll.sendHome(characterId); Sfx.good(); } else { Ragdoll.reject(characterId, 1 - by); Sfx.bad(); }
    if (mine) {
      zoneLocal = null;
      guessPending = false;
      if (!valid && !partial) { struck.add(characterId); updateAway(); } // tachado solo en mi galería
    }
    updateZoneUI();
  });
  Net.on('guessResult', ({ by, characterId, correct }) => {
    const mine = state && by === state.me;
    const side = 1 - by; // el recuadro "?" estaba del lado del rival del que adivinó
    celebrationUntil = Date.now() + (correct ? 2300 : 1500);
    setTimeout(render, (correct ? 2300 : 1500) + 50);
    if (correct) { Ragdoll.celebrate(characterId, side); Sfx.good(); } else { Ragdoll.reject(characterId, side); Sfx.bad(); }
    if (mine) zoneLocal = null;
    updateZoneUI();
  });
  // ¿Quién soy?: respuesta al "¿Soy...?" y gestos del rival (estos llegan por RELAY: Who los valida).
  Net.on('whoResult', d => {
    if (!d) return;
    if (d.yes) Sfx.good(); else Sfx.bad();
    Who.onResult(d);
    celebrationUntil = Date.now() + 2000; // que se vea la animación antes del cartel de fin de ronda
    setTimeout(render, 2050);
  });
  Net.on('whoEmote', d => Who.onEmote(d));
  Net.on('slow', () => { connBanner = 'Despertando el servidor… puede tardar hasta un minuto.'; updateBanner(); });
  Net.on('close', () => { connBanner = 'Conexión perdida. Reconectando…'; updateBanner(); });
  Net.on('open', () => {
    connBanner = '';
    updateBanner();
    if (session) {
      Net.send('joinRoom', { code: session.code, token: session.token, name: savedName() }, r => {
        if (r.error) {
          clearSession();
          state = null;
          render();
          setHomeError(errText(r.error));
        }
      });
    }
  });

  // ---------- Arranque ----------
  async function boot() {
    $('nameInput').value = savedName();
    const q = new URLSearchParams(location.search).get('sala');
    if (q) $('codeInput').value = q.toUpperCase().slice(0, 4);
    try {
      // ?v=<hash de characters.json>: si se regeneran las imágenes cambia la URL y el navegador no usa las viejas en caché
      const txt = await (await fetch('characters.json', { cache: 'no-cache' })).text();
      let h = 0;
      for (let i = 0; i < txt.length; i++) h = (h * 31 + txt.charCodeAt(i)) | 0;
      const v = (h >>> 0).toString(36);
      chars = JSON.parse(txt).map(c => ({ ...c, file: c.file + '?v=' + v }));
    } catch (e) {
      setHomeError('No se pudo cargar la lista de personajes. Recargá la página.');
      chars = [];
    }
    chars.forEach(c => { charMap[c.id] = c; });
    buildGallery(null);
    Board.init({ send: (ev, data) => Net.send(ev, data) });
    Who.init({
      send: (ev, data, cb) => Net.send(ev, data, cb),
      charById: id => charMap[id],
      poolChars: () => chars.filter(c => state && state.pools.includes(c.pool)),
      esc, toast, errText,
    });
    Ragdoll.init($('fly'), {
      character: id => charMap[id] || { name: id, file: '' },
      zoneRect: side => $('box' + side).getBoundingClientRect(),
      zoneSide: () => targetSide(),
      mySide: () => state.me,
      slotRect: id => {
        const el = $('gallery').querySelector('[data-id="' + id + '"]');
        return (el || $('gallery')).getBoundingClientRect();
      },
      galleryRect: () => $('gallery').getBoundingClientRect(),
      canGuess,
      canGift: () => !!state && state.phase === 'playing',
      onReject: side => flashBox(side, 'reject', 650),
      onImpact: side => {
        flashBox(side, 'impact', 750);
        const box = $('box' + side);
        if (!box.querySelector('.crack')) box.insertAdjacentHTML('beforeend', crackSVG());
        const r = box.getBoundingClientRect();
        const ring = document.createElement('i');
        ring.className = 'shock';
        ring.style.left = r.left + r.width / 2 + 'px';
        ring.style.top = r.top + r.height / 2 + 'px';
        document.body.appendChild(ring);
        setTimeout(() => ring.remove(), 700);
      },
      send: (ev, data) => Net.send(ev, data),
      onChange: () => { updateAway(); updateZoneUI(); },
    });
    showScreen('Home');
    Net.connect();
  }
  boot();
})();
