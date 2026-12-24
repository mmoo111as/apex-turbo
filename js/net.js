/* =====================================================================
   Apex Turbo — Stage 4 Unified Multiplayer Networking Engine
   1. Offline LAN / Hotspot: WebRTC Star Topology (iceServers: [])
      with Minimal SDP Compression + QR Code Pairing (100% offline!)
   2. Online 4-Player Rooms: Supabase Realtime Broadcast (no DB tables)
      with 4-digit room codes, invite link (?room=XXXX), graceful offline
   3. Seeded PRNG (mulberry32) for 100% identical tracks across devices
===================================================================== */
window.ApexNet = (() => {
  'use strict';

  const MAX_PLAYERS = 4;

  /* -----------------------------------------------------------------
     Deterministic Seeded PRNG (Track Seed)
  ----------------------------------------------------------------- */
  function createRng(seed) {
    let a = (Number(seed) || 1234567) >>> 0;
    return function next() {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeSeed() {
    return (Math.floor(Math.random() * 0xFFFFFFF0) + 1) >>> 0;
  }

  function makePlayerId() {
    const arr = new Uint8Array(4);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(arr);
    else for (let i = 0; i < 4; i++) arr[i] = Math.floor(Math.random() * 256);
    return 'p_' + Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
  }

  /* -----------------------------------------------------------------
     Minimal SDP Compressor / Decompressor for Fast QR Scanning
     Only keeps ice-ufrag, ice-pwd, sha-256 fingerprint, setup, and
     top local host ICE candidates (IPv4 preferred, mDNS fallback).
  ----------------------------------------------------------------- */
  function toBase64Url(str) {
    const b64 = btoa(unescape(encodeURIComponent(str)));
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(token) {
    const clean = token.trim().replace(/-/g, '+').replace(/_/g, '/');
    const pad = clean.length % 4 ? '='.repeat(4 - (clean.length % 4)) : '';
    return decodeURIComponent(escape(atob(clean + pad)));
  }

  function compressSDP(desc) {
    if (!desc || !desc.sdp) throw new Error('SDP غير صالح');
    const lines = desc.sdp.split(/\r?\n/);
    let ufrag = '', pwd = '', fp = '', setup = '';
    const cands = [];
    for (const l of lines) {
      if (l.startsWith('a=ice-ufrag:')) ufrag = l.slice(12).trim();
      else if (l.startsWith('a=ice-pwd:')) pwd = l.slice(10).trim();
      else if (l.startsWith('a=fingerprint:sha-256 ')) fp = l.slice(22).trim();
      else if (l.startsWith('a=setup:')) setup = l.slice(8).trim();
      else if (l.startsWith('a=candidate:') && l.includes(' typ host')) {
        const parts = l.slice(12).trim().split(/\s+/);
        // [foundation, comp, proto, prio, ip, port, 'typ', 'host', ...]
        if (parts.length >= 8 && parts[2].toLowerCase() === 'udp') {
          cands.push([parts[4], Number(parts[5]), Number(parts[3])]);
        }
      }
    }
    // Prefer concrete IPv4 private LAN addresses, then mDNS, max 3 candidates to keep QR small
    cands.sort((a, b) => {
      const aV4 = /^\d+\.\d+\.\d+\.\d+$/.test(a[0]) ? 0 : (a[0].endsWith('.local') ? 1 : 2);
      const bV4 = /^\d+\.\d+\.\d+\.\d+$/.test(b[0]) ? 0 : (b[0].endsWith('.local') ? 1 : 2);
      return aV4 - bV4;
    });
    const picked = [];
    const seen = new Set();
    for (const c of cands) {
      const k = c[0] + ':' + c[1];
      if (!seen.has(k) && picked.length < 3) { seen.add(k); picked.push([c[0], c[1]]); }
    }
    if (!picked.length) {
      // Fallback: keep any TCP/other candidate if browser stripped UDP
      for (const l of lines) {
        if (l.startsWith('a=candidate:')) {
          const p = l.slice(12).trim().split(/\s+/);
          if (p.length >= 6 && picked.length < 2) picked.push([p[4], Number(p[5])]);
        }
      }
    }
    const payload = {
      t: desc.type === 'offer' ? 'o' : 'a',
      u: ufrag,
      p: pwd,
      f: fp.replace(/:/g, ''),
      s: setup || (desc.type === 'offer' ? 'actpass' : 'active'),
      c: picked,
    };
    return 'AX1:' + toBase64Url(JSON.stringify(payload));
  }

  function decompressSDP(code) {
    const raw = (code || '').trim();
    if (!raw.startsWith('AX1:')) throw new Error('كود الاتصال يجب أن يبدأ بـ AX1:');
    const data = JSON.parse(fromBase64Url(raw.slice(4)));
    if (!data.u || !data.p || !data.f) throw new Error('بيانات الكود ناقصة');
    const fpPairs = data.f.match(/.{2}/g);
    if (!fpPairs) throw new Error('بصمة الأمان غير صالحة');
    const fp = fpPairs.join(':').toUpperCase();
    const type = data.t === 'o' ? 'offer' : 'answer';
    const setup = data.s || (type === 'offer' ? 'actpass' : 'active');
    const candLines = (Array.isArray(data.c) ? data.c : []).map((pair, idx) => {
      const ip = pair[0], port = pair[1];
      return `a=candidate:${100 + idx} 1 udp ${2122260223 - idx * 100} ${ip} ${port} typ host generation 0`;
    });
    const sdp = [
      'v=0',
      'o=- 4611731400430051336 2 IN IP4 127.0.0.1',
      's=-',
      't=0 0',
      'a=group:BUNDLE 0',
      'a=extmap-allow-mixed',
      'a=msid-semantic: WMS',
      'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
      'c=IN IP4 0.0.0.0',
      `a=ice-ufrag:${data.u}`,
      `a=ice-pwd:${data.p}`,
      'a=ice-options:trickle',
      `a=fingerprint:sha-256 ${fp}`,
      `a=setup:${setup}`,
      'a=mid:0',
      'a=sctp-port:5000',
      'a=max-message-size:262144',
      ...candLines,
      ''
    ].join('\r\n');
    return { type, sdp };
  }

  function waitIceComplete(pc, timeoutMs = 2400) {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        pc.removeEventListener('icegatheringstatechange', onState);
        pc.removeEventListener('icecandidate', onCand);
        resolve();
      };
      const onState = () => { if (pc.iceGatheringState === 'complete') finish(); };
      const onCand = (e) => {
        if (!e.candidate) finish();
        else if (e.candidate.candidate && /^\d+\.\d+\.\d+\.\d+/.test(e.candidate.candidate.split(' ')[4] || '')) {
          // Got a real LAN IPv4 candidate — give browser a tiny window for extras then resolve fast!
          setTimeout(finish, 320);
        }
      };
      pc.addEventListener('icegatheringstatechange', onState);
      pc.addEventListener('icecandidate', onCand);
      setTimeout(finish, timeoutMs);
    });
  }

  /* -----------------------------------------------------------------
     Lazy Load Local Supabase UMD Bundle (Never blocks offline boot!)
  ----------------------------------------------------------------- */
  let supaLoadPromise = null;
  function loadSupabaseScript() {
    if (window.supabase && typeof window.supabase.createClient === 'function') {
      return Promise.resolve(window.supabase);
    }
    if (supaLoadPromise) return supaLoadPromise;
    supaLoadPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = './vendor/supabase/supabase.js';
      s.async = true;
      s.onload = () => {
        if (window.supabase && typeof window.supabase.createClient === 'function') resolve(window.supabase);
        else reject(new Error('Supabase SDK unavailable'));
      };
      s.onerror = () => { supaLoadPromise = null; reject(new Error('تعذّر تحميل مكتبة Supabase')); };
      document.head.appendChild(s);
    });
    return supaLoadPromise;
  }

  /* -----------------------------------------------------------------
     Shared Room State & Event Hooks
  ----------------------------------------------------------------- */
  const myId = makePlayerId();
  let transport = 'solo'; // 'solo' | 'lan' | 'online'
  let isHost = false;
  let roomCode = '';
  let connected = false;
  let raceSeed = makeSeed();

  let settings = {
    env: 'desert',
    timeOfDay: 'sunset',
    mode: 'obstacles',
    hardcore: false,
    fillWithBots: true,
    aiDifficulty: 'medium',
  };

  let myProfile = {
    id: myId,
    name: 'سائق Apex',
    rank: 1,
    carId: 'revuelto',
    paint: 3,
    rim: 0,
    neon: 0,
    ready: true,
    isHost: false,
    isBot: false,
  };

  const peers = new Map(); // id -> profile
  const callbacks = {
    onLobbyUpdate: null,
    onStatus: null,
    onStartRace: null,
    onPeerState: null,
    onPeerChat: null,
    onPeerHorn: null,
    onPeerCollision: null,
    onPeerFinish: null,
    onBackToLobby: null,
    onPeerLeft: null,
    onError: null,
  };

  // WebRTC Star Topology (Host has up to 3 connections; Client has 1 to Host)
  const rtcSlots = new Map(); // slotId -> { pc, ctrl, stateCh, peerId, status }
  let rtcClient = null;       // { pc, ctrl, stateCh }
  let lanSlotCounter = 0;

  // Supabase Realtime Broadcast
  let supaClient = null;
  let supaChannel = null;
  let onlinePingTimer = null;

  function emitStatus(msg) { if (callbacks.onStatus) callbacks.onStatus(msg); }
  function emitError(msg) { if (callbacks.onError) callbacks.onError(msg); }
  function emitLobby() {
    if (callbacks.onLobbyUpdate) {
      callbacks.onLobbyUpdate({
        transport, isHost, roomCode, connected, settings: { ...settings },
        players: getPlayersList(),
        myId,
      });
    }
  }

  function getPlayersList() {
    myProfile.isHost = isHost;
    const list = [{ ...myProfile, isMe: true }];
    peers.forEach((p) => list.push({ ...p, isMe: false }));
    return list.slice(0, MAX_PLAYERS);
  }

  function handleMessage(msg, fromPeerId) {
    if (!msg || typeof msg !== 'object') return;
    const { type, data } = msg;

    switch (type) {
      case 'hello': {
        if (!data || !data.id || data.id === myId) return;
        if (peers.size >= MAX_PLAYERS - 1 && !peers.has(data.id)) return;
        peers.set(data.id, { ...data, isBot: false });
        if (fromPeerId && rtcSlots.has(fromPeerId)) {
          rtcSlots.get(fromPeerId).peerId = data.id;
        }
        emitLobby();
        if (isHost) {
          broadcastControl('lobby_state', { settings, players: getPlayersList(), seed: raceSeed });
          if (transport === 'online') {
            sendRaw('hello', myProfile, true);
          }
        }
        break;
      }
      case 'profile': {
        if (!data || !data.id || data.id === myId) return;
        peers.set(data.id, { ...(peers.get(data.id) || {}), ...data, isBot: false });
        if (isHost && transport === 'lan') {
          relayFrom(fromPeerId, 'lobby_state', { settings, players: getPlayersList(), seed: raceSeed }, true);
        }
        emitLobby();
        break;
      }
      case 'lobby_state': {
        if (!isHost && data) {
          if (data.settings) settings = { ...settings, ...data.settings };
          if (data.seed) raceSeed = data.seed;
          if (Array.isArray(data.players)) {
            peers.clear();
            data.players.forEach(p => {
              if (p && p.id && p.id !== myId) peers.set(p.id, { ...p, isBot: false });
            });
          }
          emitLobby();
        }
        break;
      }
      case 'start_race': {
        if (data && data.settings) settings = { ...settings, ...data.settings };
        if (data && data.seed) raceSeed = data.seed;
        if (data && Array.isArray(data.players)) {
          data.players.forEach(p => {
            if (p && p.id && p.id !== myId) peers.set(p.id, { ...p, isBot: false });
          });
        }
        if (callbacks.onStartRace) callbacks.onStartRace({ seed: raceSeed, settings: { ...settings }, players: getPlayersList(), startAt: data?.startAt || Date.now() + 500 });
        break;
      }
      case 'state': {
        if (!data || !data.id || data.id === myId) return;
        if (isHost && transport === 'lan') relayFrom(fromPeerId, 'state', data, false);
        if (callbacks.onPeerState) callbacks.onPeerState(data);
        break;
      }
      case 'chat': {
        if (!data || !data.id || data.id === myId) return;
        if (isHost && transport === 'lan') relayFrom(fromPeerId, 'chat', data, true);
        if (callbacks.onPeerChat) callbacks.onPeerChat(data);
        break;
      }
      case 'horn': {
        if (!data || !data.id || data.id === myId) return;
        if (isHost && transport === 'lan') relayFrom(fromPeerId, 'horn', data, true);
        if (callbacks.onPeerHorn) callbacks.onPeerHorn(data);
        break;
      }
      case 'collision': {
        if (!data) return;
        if (isHost && transport === 'lan') relayFrom(fromPeerId, 'collision', data, true);
        if (data.targetId === myId && callbacks.onPeerCollision) callbacks.onPeerCollision(data);
        break;
      }
      case 'finish': {
        if (!data || !data.id || data.id === myId) return;
        if (isHost && transport === 'lan') relayFrom(fromPeerId, 'finish', data, true);
        if (callbacks.onPeerFinish) callbacks.onPeerFinish(data);
        break;
      }
      case 'back_to_lobby': {
        if (callbacks.onBackToLobby) callbacks.onBackToLobby();
        break;
      }
      case 'leave': {
        if (data && data.id && peers.has(data.id)) {
          peers.delete(data.id);
          if (callbacks.onPeerLeft) callbacks.onPeerLeft(data.id);
          if (isHost) broadcastControl('lobby_state', { settings, players: getPlayersList(), seed: raceSeed });
          emitLobby();
        }
        break;
      }
    }
  }

  function relayFrom(sourceSlotId, type, data, reliable) {
    const packet = JSON.stringify({ type, data });
    rtcSlots.forEach((slot, sid) => {
      if (sid === sourceSlotId) return;
      const ch = reliable ? slot.ctrl : (slot.stateCh || slot.ctrl);
      if (ch && ch.readyState === 'open') {
        try { ch.send(packet); } catch (_) {}
      }
    });
  }

  function sendRaw(type, data, reliable = true) {
    const packet = JSON.stringify({ type, data });
    if (transport === 'lan') {
      if (isHost) {
        rtcSlots.forEach((slot) => {
          const ch = reliable ? slot.ctrl : (slot.stateCh || slot.ctrl);
          if (ch && ch.readyState === 'open') {
            try { ch.send(packet); } catch (_) {}
          }
        });
      } else if (rtcClient) {
        const ch = reliable ? rtcClient.ctrl : (rtcClient.stateCh || rtcClient.ctrl);
        if (ch && ch.readyState === 'open') {
          try { ch.send(packet); } catch (_) {}
        }
      }
    } else if (transport === 'online' && supaChannel) {
      supaChannel.send({ type: 'broadcast', event: 'apex', payload: { type, data } }).catch(() => {});
    }
  }

  function broadcastControl(type, data) { sendRaw(type, data, true); }

  /* -----------------------------------------------------------------
     LAN / Hotspot WebRTC Host & Client API
  ----------------------------------------------------------------- */
  function attachChannelHandlers(ch, slotId) {
    ch.onopen = () => {
      connected = true;
      emitStatus(isHost ? 'تم اتصال صديق محلياً!' : 'متصل بالمضيف محلياً!');
      sendRaw('hello', myProfile, true);
      emitLobby();
    };
    ch.onmessage = (ev) => {
      try { handleMessage(JSON.parse(ev.data), slotId); } catch (_) {}
    };
    ch.onclose = () => {
      if (slotId && rtcSlots.has(slotId)) {
        const slot = rtcSlots.get(slotId);
        if (slot.peerId && peers.has(slot.peerId)) {
          const lostId = slot.peerId;
          peers.delete(lostId);
          if (callbacks.onPeerLeft) callbacks.onPeerLeft(lostId);
        }
        rtcSlots.delete(slotId);
        if (rtcSlots.size === 0) connected = false;
        broadcastControl('lobby_state', { settings, players: getPlayersList(), seed: raceSeed });
        emitLobby();
      } else if (!isHost) {
        connected = false;
        emitStatus('انقطع الاتصال بالمضيف');
        emitLobby();
      }
    };
  }

  async function hostCreateLanOffer() {
    if (rtcSlots.size >= MAX_PLAYERS - 1) throw new Error('الغرفة ممتلئة (4 لاعبين كحد أقصى)');
    transport = 'lan';
    isHost = true;
    roomCode = 'LAN';

    const slotId = 'slot_' + (++lanSlotCounter);
    const pc = new RTCPeerConnection({ iceServers: [] });
    const ctrl = pc.createDataChannel('apex-ctrl', { ordered: true });
    const stateCh = pc.createDataChannel('apex-state', { ordered: false, maxRetransmits: 0 });
    rtcSlots.set(slotId, { pc, ctrl, stateCh, peerId: null, status: 'waiting' });

    attachChannelHandlers(ctrl, slotId);
    stateCh.onmessage = (ev) => { try { handleMessage(JSON.parse(ev.data), slotId); } catch (_) {} };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        connected = true;
        emitStatus('اتصل الصديق بنجاح عبر الشبكة المحلية!');
        emitLobby();
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitIceComplete(pc);
    const code = compressSDP(pc.localDescription);
    emitLobby();
    return { slotId, code };
  }

  async function hostAcceptLanAnswer(slotId, answerCode) {
    const slot = rtcSlots.get(slotId) || Array.from(rtcSlots.values()).find(s => !s.peerId);
    if (!slot) throw new Error('لا توجد خانة انتظار — اضغط إنشاء كود دعوة أولاً');
    const desc = decompressSDP(answerCode);
    if (desc.type !== 'answer') throw new Error('هذا ليس كود رد (Answer)');
    await slot.pc.setRemoteDescription(new RTCSessionDescription(desc));
    slot.status = 'connecting';
    emitStatus('جاري تأكيد الربط المحلي...');
    return true;
  }

  async function joinLanWithOffer(offerCode) {
    disconnect();
    transport = 'lan';
    isHost = false;
    roomCode = 'LAN';

    const desc = decompressSDP(offerCode);
    if (desc.type !== 'offer') throw new Error('هذا ليس كود دعوة مضيف (Offer)');

    const pc = new RTCPeerConnection({ iceServers: [] });
    rtcClient = { pc, ctrl: null, stateCh: null };

    pc.ondatachannel = (ev) => {
      const ch = ev.channel;
      if (ch.label === 'apex-ctrl') {
        rtcClient.ctrl = ch;
        attachChannelHandlers(ch, null);
      } else {
        rtcClient.stateCh = ch;
        ch.onmessage = (e) => { try { handleMessage(JSON.parse(e.data), null); } catch (_) {} };
      }
    };

    await pc.setRemoteDescription(new RTCSessionDescription(desc));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitIceComplete(pc);
    const answerCode = compressSDP(pc.localDescription);
    emitStatus('أرسل كود/QR الرد للمضيف لإكمال الاتصال');
    emitLobby();
    return { answerCode };
  }

  /* -----------------------------------------------------------------
     Online Supabase Realtime Broadcast API
  ----------------------------------------------------------------- */
  function genRoomCode() {
    return String(1000 + Math.floor(Math.random() * 9000));
  }

  async function connectOnlineRoom(hostMode, desiredCode = '') {
    if (!navigator.onLine) {
      throw new Error('لا يوجد اتصال بالإنترنت — استخدم وضع أوفلاين (Hotspot / QR) بدون إنترنت!');
    }
    const cfg = window.APEX_SUPABASE_CONFIG;
    if (!cfg || !cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) {
      throw new Error('إعدادات Supabase غير مكتملة في js/supabase-config.js');
    }
    emitStatus('جاري الاتصال بخادم الغرف الأونلاين...');
    const sdk = await loadSupabaseScript();
    disconnect();

    transport = 'online';
    isHost = hostMode;
    roomCode = hostMode ? (desiredCode || genRoomCode()) : String(desiredCode).replace(/\D/g, '').slice(0, 4);
    if (roomCode.length !== 4) throw new Error('أدخل كود غرفة مكوّن من 4 أرقام');

    if (!supaClient) {
      supaClient = sdk.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
        realtime: { params: { eventsPerSecond: 30 } },
      });
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) { settled = true; reject(new Error('تعذّر الوصول لخادم الإنترنت — يمكنك اللعب أوفلاين')); }
      }, 9000);

      supaChannel = supaClient.channel(`apex-room-${roomCode}`, {
        config: { broadcast: { self: false, ack: false } },
      });

      supaChannel.on('broadcast', { event: 'apex' }, (msg) => {
        if (msg && msg.payload) handleMessage(msg.payload, null);
      });

      supaChannel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          connected = true;
          emitStatus(isHost ? `تم إنشاء الغرفة #${roomCode}` : `تم الانضمام للغرفة #${roomCode}`);
          sendRaw('hello', myProfile, true);
          if (onlinePingTimer) clearInterval(onlinePingTimer);
          onlinePingTimer = setInterval(() => {
            if (connected && transport === 'online' && peers.size < MAX_PLAYERS - 1) {
              sendRaw('hello', myProfile, true);
            }
          }, 4500);
          emitLobby();
          resolve({ roomCode });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(new Error('تعذّر الاتصال بالغرفة — تحقق من الإنترنت'));
        }
      });
    });
  }

  /* -----------------------------------------------------------------
     Disconnect / Cleanup / Public Control Methods
  ----------------------------------------------------------------- */
  function disconnect() {
    if (onlinePingTimer) { clearInterval(onlinePingTimer); onlinePingTimer = null; }
    if (connected) {
      try { sendRaw('leave', { id: myId }, true); } catch (_) {}
    }
    rtcSlots.forEach((slot) => {
      try { slot.ctrl?.close(); slot.stateCh?.close(); slot.pc?.close(); } catch (_) {}
    });
    rtcSlots.clear();
    if (rtcClient) {
      try { rtcClient.ctrl?.close(); rtcClient.stateCh?.close(); rtcClient.pc?.close(); } catch (_) {}
      rtcClient = null;
    }
    if (supaChannel && supaClient) {
      try { supaClient.removeChannel(supaChannel); } catch (_) {}
      supaChannel = null;
    }
    peers.clear();
    connected = false;
    isHost = false;
    roomCode = '';
    transport = 'solo';
    emitLobby();
  }

  function setSoloMode() {
    disconnect();
    transport = 'solo';
    isHost = true;
    raceSeed = makeSeed();
    emitLobby();
  }

  function updateMyProfile(patch) {
    myProfile = { ...myProfile, ...patch, id: myId, isHost, isBot: false };
    if (transport !== 'solo' && connected) {
      broadcastControl('profile', myProfile);
    }
    emitLobby();
  }

  function updateLobbySettings(patch) {
    settings = { ...settings, ...patch };
    if (isHost && transport !== 'solo' && connected) {
      broadcastControl('lobby_state', { settings, players: getPlayersList(), seed: raceSeed });
    }
    emitLobby();
  }

  function hostStartRace() {
    raceSeed = makeSeed();
    const startAt = Date.now() + 3400; // synced 3-2-1-GO!
    const players = getPlayersList();
    if (transport !== 'solo' && connected) {
      broadcastControl('start_race', { seed: raceSeed, settings, players, startAt });
    }
    return { seed: raceSeed, settings: { ...settings }, players, startAt };
  }

  function sendState(statePayload) {
    if (transport === 'solo' || !connected) return;
    sendRaw('state', { ...statePayload, id: myId }, false);
  }

  function sendChat(msgText, emoji = '') {
    if (transport === 'solo' || !connected) return;
    broadcastControl('chat', { id: myId, name: myProfile.name, text: msgText, emoji, ts: Date.now() });
  }

  function sendHorn() {
    if (transport === 'solo' || !connected) return;
    broadcastControl('horn', { id: myId, name: myProfile.name });
  }

  function sendCollision(targetId, impulseX, speedLoss) {
    if (transport === 'solo' || !connected) return;
    broadcastControl('collision', { fromId: myId, targetId, impulseX, speedLoss });
  }

  function sendFinish(finishTime, topSpeed) {
    if (transport === 'solo' || !connected) return;
    broadcastControl('finish', { id: myId, name: myProfile.name, finishTime, topSpeed });
  }

  function sendBackToLobby() {
    if (transport === 'solo' || !connected || !isHost) return;
    broadcastControl('back_to_lobby', { ts: Date.now() });
  }

  return {
    MAX_PLAYERS,
    createRng,
    makeSeed,
    getMyId: () => myId,
    getTransport: () => transport,
    isHost: () => isHost,
    isConnected: () => connected,
    getRoomCode: () => roomCode,
    getSeed: () => raceSeed,
    getSettings: () => ({ ...settings }),
    getPlayersList,
    on(evt, fn) { if (evt in callbacks) callbacks[evt] = fn; },
    setSoloMode,
    updateMyProfile,
    updateLobbySettings,
    hostCreateLanOffer,
    hostAcceptLanAnswer,
    joinLanWithOffer,
    connectOnlineRoom,
    hostStartRace,
    sendState,
    sendChat,
    sendHorn,
    sendCollision,
    sendFinish,
    sendBackToLobby,
    disconnect,
    getPendingSlotCount: () => Array.from(rtcSlots.values()).filter(s => !s.peerId).length,
  };
})();
