import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';

const INJECT_CODE = fs.readFileSync(new URL('./inject.js', import.meta.url), 'utf8');
const CONTENT_CODE = fs.readFileSync(new URL('./content.js', import.meta.url), 'utf8');
const BG_CODE = fs.readFileSync(new URL('./background.js', import.meta.url), 'utf8');

function hmacNode(key, msg) {
    return crypto.createHmac('sha256', key).update(msg).digest('hex');
}

function createMockRoot() {
    const attrs = new Map();
    return {
        attrs,
        getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
        setAttribute(k, v) { attrs.set(k, String(v)); },
        removeAttribute(k) { attrs.delete(k); }
    };
}

function createAudioParamClass() {
    class MockAudioParam {
        constructor(initial) {
            this._v = initial;
            this.scheduled = [];
        }
        get value() { return this._v; }
        set value(v) { this._v = v; }
        setValueAtTime(v, t) { this._v = v; this.scheduled.push(['set', v, t]); return this; }
        linearRampToValueAtTime(v, t) { this._v = v; this.scheduled.push(['lin', v, t]); return this; }
        exponentialRampToValueAtTime(v, t) { this._v = v; this.scheduled.push(['exp', v, t]); return this; }
        setTargetAtTime(v, t, tc) { this._v = v; this.scheduled.push(['tgt', v, t, tc]); return this; }
        setValueCurveAtTime(vals, t, d) { this._v = vals[vals.length - 1]; this.scheduled.push(['curve', vals, t, d]); return this; }
        cancelScheduledValues() { this.scheduled = []; return this; }
    }
    return MockAudioParam;
}

function loadInjectEnv(opts = {}) {
    const listeners = [];
    const posted = [];
    let lastLocalDesc = null;
    const root = createMockRoot();
    const secret = opts.presetSecret !== undefined ? opts.presetSecret : crypto.randomBytes(16).toString('hex');
    if (secret) root.setAttribute('data-rme-hs', secret);
    let seqOut = 0;

    const MockAudioParam = createAudioParamClass();

    function createTrack(label = 'Mic Test', settingsOverride = {}) {
        const endListeners = [];
        const track = Object.create(sandbox.MediaStreamTrack.prototype);
        Object.assign(track, {
            kind: 'audio',
            readyState: 'live',
            label,
            _applied: [],
            _settings: Object.assign({
                sampleRate: 48000,
                channelCount: 1,
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false
            }, settingsOverride),
            addEventListener(ev, fn) { if (ev === 'ended') endListeners.push(fn); },
            triggerEnded() {
                this.readyState = 'ended';
                endListeners.forEach(fn => fn());
            },
            getSettings() { return this._settings; }
        });
        return track;
    }

    class MockMediaDevices {
        getUserMedia(c) {
            if (opts.customGum) return opts.customGum(c);
            const stream = new MockMediaStream([createTrack()]);
            stream.constraints = c;
            return Promise.resolve(stream);
        }
        getDisplayMedia(c) {
            if (opts.customGdm) return opts.customGdm(c);
            const stream = new MockMediaStream([createTrack('System Tab Audio', { channelCount: 2 })]);
            stream.constraints = c;
            return Promise.resolve(stream);
        }
    }

    class MockNavigator {
        constructor() {
            this.mediaDevices = new MockMediaDevices();
        }
        webkitGetUserMedia(c, ok) {
            const stream = new MockMediaStream([createTrack('Legacy Mic')]);
            stream.constraints = c;
            ok(stream);
        }
    }

    class MockRTCPeerConnection {
        setLocalDescription(...args) {
            lastLocalDesc = args;
            if (opts.customSld) return opts.customSld(...args);
            return Promise.resolve(args);
        }
        createOffer(ok, err) {
            if (typeof ok === 'function') {
                ok({ type: 'offer', sdp: this._offerSdp });
                return;
            }
            return Promise.resolve({ type: 'offer', sdp: this._offerSdp });
        }
        createAnswer(ok, err) {
            if (typeof ok === 'function') {
                ok({ type: 'answer', sdp: this._answerSdp });
                return;
            }
            return Promise.resolve({ type: 'answer', sdp: this._answerSdp });
        }
        addTrack(track) { return { track }; }
        addStream(stream) { return { stream }; }
        addTransceiver(trackOrKind, init) { return { trackOrKind, init }; }
    }

    class MockAudioWorklet {
        addModule(url) { return Promise.resolve(url); }
    }

    class MockBaseAudioContext {
        constructor() {
            this.state = 'running';
            this.audioWorklet = new MockAudioWorklet();
        }
        createDynamicsCompressor() {
            return new MockDynamicsCompressorNode(this);
        }
    }

    class MockAudioContext extends MockBaseAudioContext {
        createMediaStreamSource(stream) { return { stream, context: this }; }
        createMediaStreamTrackSource(track) { return { track, context: this }; }
        createMediaStreamDestination() {
            return { stream: new MockMediaStream([createTrack('Dest Stream Audio')]) };
        }
        close() { this.state = 'closed'; return Promise.resolve(); }
    }

    class MockDynamicsCompressorNode {
        constructor(ctx, initOpts = {}) {
            this.context = ctx;
            this.threshold = new MockAudioParam(initOpts.threshold !== undefined ? initOpts.threshold : -24);
            this.knee = new MockAudioParam(initOpts.knee !== undefined ? initOpts.knee : 30);
            this.ratio = new MockAudioParam(initOpts.ratio !== undefined ? initOpts.ratio : 12);
            this.attack = new MockAudioParam(initOpts.attack !== undefined ? initOpts.attack : 0.003);
            this.release = new MockAudioParam(initOpts.release !== undefined ? initOpts.release : 0.25);
        }
    }

    class MockMediaStreamAudioSourceNode {
        constructor(ctx, initOpts) {
            this.context = ctx;
            this.mediaStream = initOpts && initOpts.mediaStream;
        }
    }

    class MockMediaStreamTrackAudioSourceNode {
        constructor(ctx, initOpts) {
            this.context = ctx;
            this.mediaStreamTrack = initOpts && initOpts.mediaStreamTrack;
        }
    }

    class MockMediaStreamAudioDestinationNode {
        constructor(ctx) {
            this.context = ctx;
            this.stream = new MockMediaStream([createTrack('Dest Node Audio')]);
        }
    }

    class MockAudioNode {
        constructor(ctx, rejectStereo = false) {
            this.context = ctx;
            this._cc = 1;
            this._ccm = 'max';
            this._rejectStereo = rejectStereo;
        }
        get channelCount() { return this._cc; }
        set channelCount(v) {
            if (this._rejectStereo && v === 2) {
                const err = new Error('Fixed 1ch node');
                err.name = 'NotSupportedError';
                throw err;
            }
            this._cc = v;
        }
        get channelCountMode() { return this._ccm; }
        set channelCountMode(v) { this._ccm = v; }
    }

    class MockMediaStream {
        constructor(tracks) { this._tracks = tracks; }
        getAudioTracks() { return this._tracks; }
        clone() { return new MockMediaStream(this._tracks.map(t => createTrack('Cloned ' + t.label))); }
    }

    class MockMediaRecorder {
        constructor(stream, mrOpts) {
            if (opts.customMr) opts.customMr(stream, mrOpts);
            this.stream = stream;
            this.opts = mrOpts;
            this.mimeType = (mrOpts && mrOpts.mimeType) || 'audio/webm;codecs=opus';
            this.audioBitsPerSecond = (mrOpts && mrOpts.audioBitsPerSecond) || 128000;
            this._listeners = {};
        }
        addEventListener(ev, fn) { (this._listeners[ev] = this._listeners[ev] || []).push(fn); }
        start() { this.state = 'recording'; }
        stop() { this.state = 'inactive'; (this._listeners.stop || []).forEach(fn => fn()); }
        static isTypeSupported() { return true; }
    }

    class MockAudioEncoder {
        constructor(init) {
            this.init = init;
            this.configured = [];
        }
        configure(cfg) {
            if (opts.customAeConfigure) opts.customAeConfigure(this, cfg);
            this.configured.push(cfg);
        }
        close() { this.closed = true; }
        reset() { this.resetCalled = true; }
    }

    class MockMediaStreamTrack {
        applyConstraints(c) {
            if (opts.customApply) return opts.customApply(this, c);
            if (this._applied) this._applied.push(c);
            return Promise.resolve(c);
        }
        clone() { return createTrack('Cloned ' + this.label); }
        stop() { this.readyState = 'ended'; }
    }

    class MockHTMLIFrameElement {
        constructor(cw, cd) {
            this._cw = cw;
            this._cd = cd;
        }
        get contentWindow() { return this._cw; }
        get contentDocument() { return this._cd; }
    }

    const sandbox = {
        console: { log() {}, warn() {} },
        crypto: { getRandomValues: (arr) => crypto.randomFillSync(arr) },
        setTimeout,
        Element: { prototype: { getAttribute: root.getAttribute, setAttribute: root.setAttribute, removeAttribute: root.removeAttribute } },
        document: { documentElement: root },
        MediaDevices: MockMediaDevices,
        Navigator: MockNavigator,
        navigator: new MockNavigator(),
        RTCPeerConnection: MockRTCPeerConnection,
        RTCRtpSender: {
            prototype: {
                setParameters(p) {
                    if (opts.customSetParams) return opts.customSetParams(this, p);
                    return Promise.resolve(p);
                },
                replaceTrack(t) { return Promise.resolve(t); }
            }
        },
        BaseAudioContext: MockBaseAudioContext,
        AudioContext: MockAudioContext,
        AudioParam: MockAudioParam,
        AudioWorklet: MockAudioWorklet,
        AudioNode: MockAudioNode,
        DynamicsCompressorNode: MockDynamicsCompressorNode,
        MediaStreamAudioSourceNode: MockMediaStreamAudioSourceNode,
        MediaStreamTrackAudioSourceNode: MockMediaStreamTrackAudioSourceNode,
        MediaStreamAudioDestinationNode: MockMediaStreamAudioDestinationNode,
        MediaStream: MockMediaStream,
        MediaRecorder: MockMediaRecorder,
        AudioEncoder: MockAudioEncoder,
        MediaStreamTrack: MockMediaStreamTrack,
        HTMLIFrameElement: MockHTMLIFrameElement,
        addEventListener(ev, fn) { if (ev === 'message') listeners.push(fn); },
        postMessage(data) { posted.push(data); }
    };
    sandbox.window = sandbox;

    const ctx = vm.createContext(sandbox);
    vm.runInContext(INJECT_CODE, ctx);
    const vmWin = vm.runInContext('window', ctx);

    function sendSigned(obj) {
        const payload = JSON.stringify(obj);
        const seq = ++seqOut;
        const mac = secret ? hmacNode(secret, 'c2m:' + seq + ':' + payload) : '';
        const packet = { __rme: 'c2m', seq, payload, mac };
        listeners.forEach(fn => fn({ source: vmWin, data: packet }));
        return packet;
    }

    function setConfig(cfg) {
        return sendSigned({ type: 'CFG', config: cfg });
    }

    function getStatus() {
        const reqId = 'req_' + Math.random();
        sendSigned({ type: 'GET_STATUS', reqId });
        for (let i = posted.length - 1; i >= 0; i--) {
            const p = posted[i];
            if (p && p.__rme === 'm2c' && typeof p.payload === 'string') {
                const parsed = JSON.parse(p.payload);
                if (parsed.type === 'STATUS' && parsed.reqId === reqId) return parsed.status;
            }
        }
        return null;
    }

    return {
        sandbox, ctx, root, secret, vmWin,
        setConfig, sendSigned, getStatus,
        getLastLocalDesc: () => lastLocalDesc,
        posted, listeners, createTrack
    };
}

const SAMPLE_DISCORD_SDP = [
    'v=0',
    'o=- 1 2 IN IP4 127.0.0.1',
    'm=audio 9 UDP/TLS/RTP/SAVPF 111',
    'a=sendrecv',
    'a=rtpmap:111 opus/48000/2',
    'a=fmtp:111 minptime=20;useinbandfec=1;customparam=abc',
    'b=AS:64',
    'm=audio 9 UDP/TLS/RTP/SAVPF 111',
    'a=recvonly',
    'a=rtpmap:111 opus/48000/2',
    'a=fmtp:111 minptime=10;useinbandfec=1',
    'b=AS:64',
    'm=video 9 UDP/TLS/RTP/SAVPF 96',
    'a=sendrecv',
    'b=AS:1000',
    ''
].join('\r\n');

// ============================================================
// 1. Seguridad del canal autenticado HMAC-SHA256 + anti-spoofing + anti-replay
// ============================================================
test('authenticated content.js <-> inject.js handshake works in both load orders, clears DOM attr, and matches Node HMAC-SHA256', () => {
    for (const order of [['content', 'inject'], ['inject', 'content']]) {
        const root = createMockRoot();
        const winListeners = [];
        const runtimeMsgs = [];
        const sentToWindow = [];

        const sharedWin = {
            location: { hostname: 'discord.com' },
            crypto: { getRandomValues: (arr) => crypto.randomFillSync(arr) },
            setTimeout,
            URL,
            Element: { prototype: { getAttribute: root.getAttribute, setAttribute: root.setAttribute, removeAttribute: root.removeAttribute } },
            document: { documentElement: root, referrer: '' },
            addEventListener(ev, fn) { if (ev === 'message') winListeners.push(fn); },
            postMessage(data) {
                sentToWindow.push(data);
                // Dispatch synchronously to listeners simulating window.postMessage
                winListeners.slice().forEach(fn => fn({ source: sharedWin, data }));
            },
            chrome: {
                storage: {
                    local: {
                        get(def, cb) {
                            cb({
                                enabled: true,
                                blacklist: ['secret-bank.example'],
                                targetBitrate: 192000,
                                channelMode: '1',
                                siteProfiles: { 'discord.com': { targetBitrate: 320000, channelMode: '2', protocols: { sdpMunge: true } } },
                                protocols: def.protocols
                            });
                        }
                    },
                    onChanged: { addListener() {} }
                },
                runtime: {
                    sendMessage(m) { runtimeMsgs.push(m); },
                    onMessage: { addListener() {} }
                }
            }
        };
        sharedWin.window = sharedWin;
        sharedWin.top = sharedWin;

        const ctx = vm.createContext(sharedWin);
        for (const script of order) {
            vm.runInContext(script === 'content' ? CONTENT_CODE : INJECT_CODE, ctx);
        }

        // Transient handshake attribute MUST be removed immediately
        assert.equal(root.getAttribute('data-rme-hs'), null, `DOM attr leaked in order ${order.join('->')}`);

        // Verify valid signed c2m packet was sent and does NOT leak blacklist or profileDomain
        const c2m = sentToWindow.find(m => m && m.__rme === 'c2m');
        assert.ok(c2m, 'Expected signed c2m config packet');
        assert.match(c2m.mac, /^[0-9a-f]{64}$/);
        assert.doesNotMatch(c2m.payload, /secret-bank\.example/);
        assert.doesNotMatch(c2m.payload, /profileDomain/);

        const parsedCfg = JSON.parse(c2m.payload);
        assert.equal(parsedCfg.config.targetBitrate, 320000);
        assert.equal(parsedCfg.config.channelMode, '2');
        assert.equal(runtimeMsgs[0].baseState, 'PRO');
    }
});

test('inject.js HMAC-SHA256 output matches Node crypto for ASCII, Unicode/emoji, and >64B keys, and rejects weak <16B secrets', () => {
    const vectors = [
        'standard-key-16b',
        'k'.repeat(90),
        '🔑clave-unicode-segura-1234',
        'a1b2c3d4e5f60718293a4b5c6d7e8f90'
    ];
    for (const key of vectors) {
        const { posted, root, sendSigned, getStatus } = loadInjectEnv({ presetSecret: key });
        assert.equal(root.getAttribute('data-rme-hs'), null);
        const first = posted[0];
        assert.equal(first.__rme, 'm2c');
        const expected = hmacNode(key, 'm2c:' + first.seq + ':' + first.payload);
        assert.equal(first.mac, expected);

        // Verify signed Unicode payload accepted with exact Node HMAC
        sendSigned({
            type: 'CFG',
            config: {
                isActive: true,
                targetBitrate: 128000,
                channelMode: '1',
                protocols: { killEcho: true, killNoise: true, killGain: true, sdpMunge: true }
            }
        });
        assert.equal(getStatus().targetBitrate, 128000);
    }

    // Weak <16-char secret in DOM attr is rejected and replaced with a strong 32-hex secret
    const weak = loadInjectEnv({ presetSecret: 'short' });
    const generated = weak.root.getAttribute('data-rme-hs');
    assert.match(generated, /^[0-9a-f]{32}$/);
    assert.notEqual(generated, 'short');
});

test('blocks same-window page spoofing, legacy postMessage, invalid HMAC, replay attacks, and cross-frame spoofing', () => {
    const { listeners, vmWin, setConfig, getStatus } = loadInjectEnv();

    // Legitimate config sets bitrate to 192000
    const legitPacket = setConfig({
        isActive: true,
        targetBitrate: 192000,
        channelMode: 'auto',
        protocols: { killEcho: true, killNoise: true, killGain: true, sdpMunge: true }
    });
    assert.equal(getStatus().targetBitrate, 192000);
    assert.equal(getStatus().isActive, true);

    // Attack 1: Legacy v2.8 unsigned message from same window
    listeners.forEach(fn => fn({
        source: vmWin,
        data: { type: 'RAW_MIC_CONFIG_UPDATE', config: { isActive: false, protocols: {} } }
    }));
    assert.equal(getStatus().isActive, true);

    // Attack 2: Forged v3 packet with bogus HMAC from same window
    listeners.forEach(fn => fn({
        source: vmWin,
        data: {
            __rme: 'c2m',
            seq: 999,
            payload: JSON.stringify({ type: 'CFG', config: { isActive: false, protocols: {} } }),
            mac: '0'.repeat(64)
        }
    }));
    assert.equal(getStatus().isActive, true);

    // Attack 3: Replay attack with an older legitimate signed packet after updating to 320000
    setConfig({
        isActive: true,
        targetBitrate: 320000,
        channelMode: 'auto',
        protocols: { killEcho: true, killNoise: true, killGain: true, sdpMunge: true }
    });
    assert.equal(getStatus().targetBitrate, 320000);
    listeners.forEach(fn => fn({ source: vmWin, data: legitPacket }));
    assert.equal(getStatus().targetBitrate, 320000, 'Replayed packet must be rejected');

    // Attack 4: Cross-frame spoof (event.source !== window)
    listeners.forEach(fn => fn({ source: {}, data: legitPacket }));
    assert.equal(getStatus().isActive, true);
});

test('leaves zero visible expando properties on window, tracks, or AudioContext.prototype', async () => {
    const { sandbox } = loadInjectEnv();
    assert.equal(sandbox.__rawMicEnforcerInjected, undefined);
    assert.equal(sandbox.AudioContext.prototype.__rawMicPatched, undefined);
    const stream = await sandbox.navigator.mediaDevices.getUserMedia({ audio: true });
    const track = stream.getAudioTracks()[0];
    assert.equal(track.__rawMicLocal, undefined);
    assert.equal(track.__rawMicEndedHooked, undefined);
});

// ============================================================
// 2. Anti-bypass de prototipos, delete, adapter.js e iframes about:blank
// ============================================================
test('blocks MediaDevices.prototype direct call and `delete navigator.mediaDevices.getUserMedia`, while staying compatible with adapter.js wrappers', async () => {
    const { sandbox } = loadInjectEnv();

    // Attack 1: Direct call on MediaDevices.prototype
    const s1 = await sandbox.MediaDevices.prototype.getUserMedia.call(sandbox.navigator.mediaDevices, {
        audio: {
            echoCancellation: { exact: true },
            noiseSuppression: { ideal: true },
            autoGainControl: true,
            echoCancellationType: 'system'
        }
    });
    assert.equal(s1.constraints.audio.echoCancellation, false);
    assert.equal(s1.constraints.audio.noiseSuppression, false);
    assert.equal(s1.constraints.audio.autoGainControl, false);
    assert.equal('echoCancellationType' in s1.constraints.audio, false);

    // Attack 2: Trying to delete getUserMedia from instance or prototype cannot remove hook
    delete sandbox.navigator.mediaDevices.getUserMedia;
    let deleteProtoResult = true;
    try { deleteProtoResult = delete sandbox.MediaDevices.prototype.getUserMedia; } catch(e) { deleteProtoResult = false; }
    assert.equal(deleteProtoResult, false, 'MediaDevices.prototype.getUserMedia must be non-configurable');

    // Legitimate library (like webrtc-adapter / Sentry) wrapping getUserMedia still works
    const prev = sandbox.navigator.mediaDevices.getUserMedia.bind(sandbox.navigator.mediaDevices);
    let wrapperCalled = false;
    sandbox.navigator.mediaDevices.getUserMedia = (c) => {
        wrapperCalled = true;
        return prev(c);
    };
    const s2 = await sandbox.navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true } });
    assert.equal(wrapperCalled, true);
    assert.equal(s2.constraints.audio.echoCancellation, false);
});

test('synchronously patches newly accessed about:blank iframe contentWindow and safely ignores cross-origin iframes', async () => {
    const { sandbox, getStatus } = loadInjectEnv();

    // Child same-origin iframe realm with brand-new unpatched MediaDevices
    class ChildMediaDevices {
        getUserMedia(c) {
            return Promise.resolve({
                constraints: c,
                getAudioTracks: () => [{
                    kind: 'audio',
                    readyState: 'live',
                    label: 'Iframe Mic',
                    getSettings: () => ({ sampleRate: 48000, channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false })
                }]
            });
        }
    }
    const childWin = {
        document: {},
        MediaDevices: ChildMediaDevices,
        navigator: { mediaDevices: new ChildMediaDevices() }
    };
    const sameOriginIframe = new sandbox.HTMLIFrameElement(childWin, { defaultView: childWin });

    // Hostile page tries to grab fresh getUserMedia from child iframe synchronously
    const cw = sameOriginIframe.contentWindow;
    const stream = await cw.navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, autoGainControl: true } });
    assert.equal(stream.constraints.audio.echoCancellation, false);
    assert.equal(stream.constraints.audio.autoGainControl, false);
    assert.equal(getStatus().tracks.some(t => t.label === 'Iframe Mic'), true);

    // Cross-origin iframe whose `.document` throws SecurityError must NOT crash
    const crossOriginWin = {
        get document() { throw new Error('SecurityError: Blocked a frame with origin'); }
    };
    const crossOriginIframe = new sandbox.HTMLIFrameElement(crossOriginWin, null);
    assert.equal(crossOriginIframe.contentWindow, crossOriginWin);
});

// ============================================================
// 3. applyConstraints() reset bypass, 3-tier fallback, post-enforcement y restore
// ============================================================
test('blocks empty track.applyConstraints() reset bypass and enum echoCancellation:"all", and supports 3-tier OverconstrainedError fallback', async () => {
    const gumCalls = [];
    const { sandbox, setConfig } = loadInjectEnv({
        customGum: async (c) => {
            gumCalls.push(c);
            if (gumCalls.length === 1) {
                // Reject legacy goog* keys
                throw Object.assign(new Error('goog* rejected'), { name: 'OverconstrainedError' });
            }
            if (gumCalls.length === 2) {
                // Reject voiceIsolation / channelCount
                throw Object.assign(new Error('voiceIsolation rejected'), { name: 'OverconstrainedError' });
            }
            const t = Object.create(sandbox.MediaStreamTrack.prototype);
            Object.assign(t, {
                kind: 'audio',
                readyState: 'live',
                label: 'Strict Driver Mic',
                _applied: [],
                addEventListener() {},
                getSettings: () => ({ echoCancellation: false, noiseSuppression: false, autoGainControl: false })
            });
            return { constraints: c, getAudioTracks: () => [t] };
        }
    });

    setConfig({
        isActive: true,
        targetBitrate: 320000,
        channelMode: '2',
        protocols: { killEcho: true, killNoise: true, killGain: true }
    });

    const stream = await sandbox.navigator.mediaDevices.getUserMedia({ audio: true });
    assert.equal(gumCalls.length, 3);
    assert.equal(gumCalls[0].audio.googEchoCancellation, false);
    assert.equal(gumCalls[1].audio.googEchoCancellation, undefined);
    assert.equal(gumCalls[1].audio.voiceIsolation, false);
    assert.equal(gumCalls[2].audio.voiceIsolation, undefined);
    assert.equal(gumCalls[2].audio.channelCount, undefined);
    assert.equal(stream.constraints.audio.echoCancellation, false);
    assert.equal(stream.constraints.audio.noiseSuppression, false);
    assert.equal(stream.constraints.audio.autoGainControl, false);

    // Hostile page tries empty applyConstraints() reset AND Chrome 139 enum echoCancellation:'all'
    const track = stream.getAudioTracks()[0];
    await track.applyConstraints();
    assert.equal(track._applied[0].echoCancellation, false);
    assert.equal(track._applied[0].noiseSuppression, false);
    assert.equal(track._applied[0].autoGainControl, false);

    await track.applyConstraints({ echoCancellation: 'all', noiseSuppression: { exact: true } });
    assert.equal(track._applied[1].echoCancellation, false);
    assert.equal(track._applied[1].noiseSuppression, false);
});

test('sanitizes frozen constraints with mandatory, optional, and advanced blocks (including conflicting channelCount)', async () => {
    const { sandbox, setConfig } = loadInjectEnv();
    setConfig({
        isActive: true,
        targetBitrate: 320000,
        channelMode: '2',
        protocols: { killEcho: true, killNoise: true, killGain: true }
    });

    const frozen = Object.freeze({
        audio: Object.freeze({
            echoCancellation: true,
            mandatory: Object.freeze({ googNoiseSuppression: true }),
            optional: Object.freeze([Object.freeze({ googAutoGainControl: true })]),
            advanced: Object.freeze([Object.freeze({ voiceIsolation: true, channelCount: 1 })])
        })
    });

    const stream = await sandbox.navigator.mediaDevices.getUserMedia(frozen);
    assert.equal(stream.constraints.audio.echoCancellation, false);
    assert.equal(stream.constraints.audio.googExperimentalEchoCancellation, false);
    assert.equal(stream.constraints.audio.mandatory.googNoiseSuppression, false);
    assert.equal(stream.constraints.audio.optional[0].googAutoGainControl, false);
    assert.equal(stream.constraints.audio.advanced[0].voiceIsolation, false);
    assert.equal(stream.constraints.audio.advanced[0].channelCount.ideal, 2);
    assert.equal(stream.constraints.audio.channelCount.ideal, 2);
});

test('post-acquisition enforcement cleans stubborn tracks and toggling OFF restores original page constraints', async () => {
    const { sandbox, setConfig, createTrack } = loadInjectEnv();

    // Track with echoCancellation still ON added via addTrack
    const stubborn = createTrack('Stubborn Mic', { echoCancellation: true, noiseSuppression: false, autoGainControl: false });
    const pc = new sandbox.RTCPeerConnection();
    pc.addTrack(stubborn);
    assert.ok(stubborn._applied.length >= 1, 'Expected automatic post-enforcement applyConstraints');
    assert.equal(stubborn._applied[0].echoCancellation, false);

    // Acquired track with original constraints -> when disabled, restores original constraints
    const stream = await sandbox.navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, sampleRate: 48000 } });
    const mic = stream.getAudioTracks()[0];
    setConfig({
        isActive: false,
        targetBitrate: 320000,
        channelMode: 'auto',
        protocols: { killEcho: true, killNoise: true, killGain: true }
    });
    const lastRestored = mic._applied[mic._applied.length - 1];
    assert.equal(lastRestored.echoCancellation, true);
    assert.equal(lastRestored.sampleRate, 48000);
});

test('separates getDisplayMedia system audio from mic telemetry and never forces Mono onto stereo screen-share audio', async () => {
    const { sandbox, setConfig, getStatus } = loadInjectEnv();
    setConfig({
        isActive: true,
        targetBitrate: 320000,
        channelMode: '1',
        protocols: { killEcho: true, killNoise: true, killGain: true, displayMedia: true }
    });

    const dispStream = await sandbox.navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    assert.equal(dispStream.constraints.audio.echoCancellation, false);
    assert.equal(dispStream.constraints.audio.noiseSuppression, false);
    assert.equal(dispStream.constraints.audio.channelCount, undefined, 'Screen-share audio must not be forced to Mono');
    assert.equal(getStatus().tracks.length, 0, 'Screen-share audio must not appear as active microphone');
});

test('track.stop() immediately clears live mic telemetry (even without ended event) and clone() preserves tracking', async () => {
    const { sandbox, getStatus } = loadInjectEnv();
    const stream = await sandbox.navigator.mediaDevices.getUserMedia({ audio: true });
    const mic = stream.getAudioTracks()[0];
    assert.equal(getStatus().tracks.length, 1);

    const cloned = mic.clone();
    assert.equal(getStatus().tracks.length, 2);

    // W3C stop() does NOT dispatch 'ended', yet telemetry must clear immediately
    mic.stop();
    assert.equal(getStatus().tracks.length, 1);
    cloned.stop();
    assert.equal(getStatus().tracks.length, 0);
});

// ============================================================
// 4. WebRTC SDP Munging, rollback REAL createOffer -> setLocalDescription y frozen encodings
// ============================================================
test('mungeSDP preserves existing fmtp/minptime, never adds stereo=1 on sendrecv, supports multiple Opus PTs, and skips recvonly/session-inactive', async () => {
    const { sandbox } = loadInjectEnv();
    const pc = new sandbox.RTCPeerConnection();
    pc._offerSdp = SAMPLE_DISCORD_SDP;

    const offer = await pc.createOffer();
    const sections = offer.sdp.split('\r\nm=');
    const sendRecvAudio = 'm=' + sections[1];
    const recvOnlyAudio = 'm=' + sections[2];
    const videoSection = 'm=' + sections[3];

    assert.match(sendRecvAudio, /customparam=abc/);
    assert.match(sendRecvAudio, /minptime=20/, 'Existing minptime must be preserved');
    assert.match(sendRecvAudio, /maxaveragebitrate=320000/);
    assert.doesNotMatch(sendRecvAudio, /(^|;)cbr=1/, 'Opus should remain adaptive VBR without forced cbr=1');
    assert.match(sendRecvAudio, /sprop-stereo=1/);
    assert.doesNotMatch(sendRecvAudio, /(^|;)stereo=1/);
    assert.doesNotMatch(sendRecvAudio, /b=AS:64/);

    assert.match(recvOnlyAudio, /a=fmtp:111 minptime=10;useinbandfec=1/);
    assert.match(recvOnlyAudio, /b=AS:64/);
    assert.match(videoSection, /b=AS:1000/);

    // Session-level a=inactive without media-level override stays untouched
    const inactiveSdp = ['v=0', 'a=inactive', 'm=audio 9 UDP/TLS/RTP/SAVPF 111', 'a=rtpmap:111 opus/48000/2'].join('\n');
    pc._offerSdp = inactiveSdp;
    const offer2 = await pc.createOffer();
    assert.equal(offer2.sdp, inactiveSdp);
});

test('setLocalDescription performs TRUE rollback to original unmunged SDP even after createOffer() already munged it', async () => {
    const seenSdps = [];
    const { sandbox } = loadInjectEnv({
        customSld: (desc) => {
            seenSdps.push(desc.sdp);
            if (seenSdps.length === 1) {
                return Promise.reject(Object.assign(new Error('InvalidModificationError'), { name: 'InvalidModificationError' }));
            }
            return Promise.resolve('recovered-ok');
        }
    });

    const pc = new sandbox.RTCPeerConnection();
    pc._offerSdp = SAMPLE_DISCORD_SDP;

    // Standard real-world WebRTC flow: createOffer -> setLocalDescription
    const offer = await pc.createOffer();
    assert.match(offer.sdp, /maxaveragebitrate=320000/);

    const res = await pc.setLocalDescription(offer);
    assert.equal(res, 'recovered-ok');
    assert.equal(seenSdps.length, 2);
    assert.match(seenSdps[0], /maxaveragebitrate=320000/);
    assert.equal(seenSdps[1], SAMPLE_DISCORD_SDP, 'Rollback MUST send the exact original unmunged SDP');
});

test('setLocalDescription preserves 0-arg calls, createOffer legacy callback works, and frozen addTransceiver/setParameters rollback cleanly', async () => {
    const seenParams = [];
    const { sandbox, getLastLocalDesc, createTrack } = loadInjectEnv({
        customSetParams: (_sender, p) => {
            seenParams.push({ maxBitrate: p.encodings[0].maxBitrate, dtx: p.encodings[0].dtx });
            if (seenParams.length === 1) return Promise.reject(new Error('InvalidModificationError'));
            return Promise.resolve('params-recovered');
        }
    });

    const pc = new sandbox.RTCPeerConnection();
    await pc.setLocalDescription();
    assert.equal(getLastLocalDesc().length, 0);

    // Legacy callback createOffer
    pc._offerSdp = SAMPLE_DISCORD_SDP;
    let legacyOffer = null;
    pc.createOffer((o) => { legacyOffer = o; }, () => {});
    assert.match(legacyOffer.sdp, /maxaveragebitrate=320000/);

    // Frozen addTransceiver init must NOT throw
    const frozenInit = Object.freeze({
        sendEncodings: Object.freeze([Object.freeze({ maxBitrate: 32000, dtx: 'enabled' })])
    });
    const t = createTrack('Frozen Transceiver Mic');
    const tr = pc.addTransceiver(t, frozenInit);
    assert.equal(tr.init.sendEncodings[0].maxBitrate, 320000);
    assert.equal(tr.init.sendEncodings[0].dtx, 'disabled');

    // setParameters detects audio via params.codecs even when sender.track === null + rolls back cleanly
    const sender = Object.create(sandbox.RTCRtpSender.prototype);
    sender.track = null;
    const params = { codecs: [{ mimeType: 'audio/opus' }], encodings: [{ maxBitrate: 48000, dtx: 'enabled' }] };
    const r = await sender.setParameters(params);
    assert.equal(r, 'params-recovered');
    assert.deepEqual(seenParams, [
        { maxBitrate: 320000, dtx: 'disabled' },
        { maxBitrate: 48000, dtx: 'enabled' }
    ]);
});

// ============================================================
// 5. MediaRecorder (cascada VBR, bitsPerSecond, subclases ES6) + WebCodecs AudioEncoder
// ============================================================
test('MediaRecorder preserves ES6 subclassing, cleans bitsPerSecond, cascades bitrates, and falls back safely', () => {
    let attempts = 0;
    const { sandbox, ctx, getStatus } = loadInjectEnv({
        customMr: (_stream, opts) => {
            attempts++;
            if (opts && opts.mimeType === 'audio/mp4' && opts.audioBitsPerSecond) {
                throw Object.assign(new Error('Unsupported forced bitrate'), { name: 'NotSupportedError' });
            }
            if (opts && opts.mimeType === 'audio/ogg' && opts.audioBitsPerSecond === 320000) {
                throw Object.assign(new Error('320k unsupported'), { name: 'NotSupportedError' });
            }
        }
    });

    const videoOnlyStream = { getAudioTracks: () => [], getVideoTracks: () => [{ kind: 'video' }] };
    const audioStream = { getAudioTracks: () => [{ kind: 'audio' }], getVideoTracks: () => [] };

    const recVideo = new sandbox.MediaRecorder(videoOnlyStream);
    assert.equal(recVideo.opts, undefined);

    // Strips low bitsPerSecond and constant mode on audio-only streams, cascades 320k -> 192k
    const recOgg = new sandbox.MediaRecorder(audioStream, {
        mimeType: 'audio/ogg',
        bitsPerSecond: 16000,
        audioBitrateMode: 'constant'
    });
    assert.equal(recOgg.opts.audioBitsPerSecond, 192000);
    assert.equal(recOgg.opts.bitsPerSecond, undefined);
    assert.equal(recOgg.opts.audioBitrateMode, undefined);

    // Tracks live recording telemetry on start() / stop()
    recOgg.start();
    assert.equal(getStatus().recording.active, true);
    assert.equal(getStatus().recording.bitrate, 192000);
    recOgg.stop();
    assert.equal(getStatus().recording.active, false);

    // Full fallback to original options when all forced bitrates throw
    const recAudio = new sandbox.MediaRecorder(audioStream, { mimeType: 'audio/mp4' });
    assert.equal(recAudio.opts.mimeType, 'audio/mp4');
    assert.equal(recAudio.opts.audioBitsPerSecond, undefined);
    assert.ok(attempts >= 5);

    const subclassOk = vm.runInContext(`
        class CustomRec extends MediaRecorder {
            customMethod() { return 42; }
        }
        const r = new CustomRec({ getAudioTracks: () => [] });
        r instanceof CustomRec && r instanceof MediaRecorder && r.customMethod() === 42;
    `, ctx);
    assert.equal(subclassOk, true);
});

test('WebCodecs AudioEncoder boosts Opus recordings to fullband audio VBR, skips lossless, and falls back safely', () => {
    const { sandbox, getStatus } = loadInjectEnv({
        customAeConfigure: (_enc, cfg) => {
            if (cfg.codec === 'mp4a.40.2' && cfg.bitrate === 320000) {
                throw new Error('320k AAC rejected');
            }
        }
    });

    const enc = new sandbox.AudioEncoder({ output() {}, error() {} });
    const frozenCfg = Object.freeze({
        codec: 'opus',
        sampleRate: 48000,
        numberOfChannels: 1,
        bitrate: 16000,
        bitrateMode: 'constant',
        opus: Object.freeze({ application: 'voip', signal: 'voice', usedtx: true })
    });
    enc.configure(frozenCfg);
    assert.equal(enc.configured[0].bitrate, 320000);
    assert.equal(enc.configured[0].bitrateMode, 'variable');
    assert.equal(enc.configured[0].opus.application, 'audio');
    assert.equal(enc.configured[0].opus.signal, 'auto');
    assert.equal(enc.configured[0].opus.usedtx, false);
    assert.equal(getStatus().recording.api, 'AudioEncoder');
    assert.equal(getStatus().recording.active, true);
    enc.close();
    assert.equal(getStatus().recording.active, false);

    // Lossless FLAC untouched
    const flacEnc = new sandbox.AudioEncoder({ output() {}, error() {} });
    flacEnc.configure({ codec: 'flac', sampleRate: 48000, numberOfChannels: 2 });
    assert.equal(flacEnc.configured[0].bitrate, undefined);

    // AAC cascades 320k -> 192k cleanly
    const aacEnc = new sandbox.AudioEncoder({ output() {}, error() {} });
    aacEnc.configure({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 1, bitrate: 32000 });
    assert.equal(aacEnc.configured[0].bitrate, 192000);
});

test('pure legacy mandatory/optional constraints never mix modern keys and low sampleRate is upgraded safely', async () => {
    const seen = [];
    const { sandbox, createTrack } = loadInjectEnv({
        customGum: async (c) => {
            seen.push(c);
            const a = c.audio;
            const hasLegacy = Boolean(a && (a.mandatory || a.optional));
            const hasModern = Boolean(a && ('echoCancellation' in a || 'noiseSuppression' in a || 'autoGainControl' in a));
            if (hasLegacy && hasModern) {
                throw Object.assign(new TypeError('Cannot use both optional/mandatory and specific constraints'), { name: 'TypeError' });
            }
            return { constraints: c, getAudioTracks: () => [createTrack('Legacy Mic')] };
        }
    });

    // Pure legacy call succeeds on tier 0 without TypeError
    const s1 = await sandbox.navigator.mediaDevices.getUserMedia({
        audio: { mandatory: { googEchoCancellation: true, sourceId: 'mic-1' }, optional: [{ googAutoGainControl: true }] }
    });
    assert.equal(seen.length, 1);
    assert.equal(s1.constraints.audio.echoCancellation, undefined);
    assert.equal(s1.constraints.audio.mandatory.echoCancellation, false);
    assert.equal(s1.constraints.audio.mandatory.googEchoCancellation, false);
    assert.equal(s1.constraints.audio.optional[0].googAutoGainControl, false);

    // Low sampleRate (16kHz voice note capture) upgraded to ideal 48kHz
    const s2 = await sandbox.navigator.mediaDevices.getUserMedia({
        audio: { sampleRate: 16000, echoCancellation: true }
    });
    assert.equal(s2.constraints.audio.sampleRate.ideal, 48000);
    assert.equal(s2.constraints.audio.echoCancellation, false);
});

test('handshake recovers when documentElement appears after document_start and lastCapture persists after track.stop()', async () => {
    const root = createMockRoot();
    const winListeners = [];
    const sentToWindow = [];
    const doc = { documentElement: null, referrer: '' };
    const sharedWin = {
        location: { hostname: 'web.whatsapp.com' },
        crypto: { getRandomValues: (arr) => crypto.randomFillSync(arr) },
        setTimeout,
        URL,
        Element: { prototype: { getAttribute: root.getAttribute, setAttribute: root.setAttribute, removeAttribute: root.removeAttribute } },
        document: doc,
        addEventListener(ev, fn) { if (ev === 'message') winListeners.push(fn); },
        postMessage(data) {
            sentToWindow.push(data);
            winListeners.slice().forEach(fn => fn({ source: sharedWin, data }));
        },
        chrome: {
            storage: {
                local: {
                    get(def, cb) {
                        // Simulate HTML element becoming available before async storage resolves
                        doc.documentElement = root;
                        cb({ enabled: true, blacklist: [], targetBitrate: 320000, channelMode: 'auto', siteProfiles: {}, protocols: def.protocols });
                    }
                },
                onChanged: { addListener() {} }
            },
            runtime: { sendMessage() {}, onMessage: { addListener() {} } }
        }
    };
    sharedWin.window = sharedWin;
    sharedWin.top = sharedWin;
    const ctx = vm.createContext(sharedWin);
    vm.runInContext(CONTENT_CODE, ctx);
    vm.runInContext(INJECT_CODE, ctx);
    assert.equal(root.getAttribute('data-rme-hs'), null);
    assert.ok(sentToWindow.some(m => m && m.__rme === 'c2m' && /^[0-9a-f]{64}$/.test(m.mac)));

    // Verify lastCapture survives track.stop() in inject.js
    const env = loadInjectEnv();
    const stream = await env.sandbox.navigator.mediaDevices.getUserMedia({ audio: true });
    const track = stream.getAudioTracks()[0];
    assert.equal(env.getStatus().tracks.length, 1);
    track.stop();
    const after = env.getStatus();
    assert.equal(after.tracks.length, 0);
    assert.ok(after.lastCapture);
    assert.equal(after.lastCapture.label, 'Mic Test');
    assert.equal(after.lastCapture.echoCancellation, false);
});

// ============================================================
// 6. Web Audio: Compresores irreversibles, 4 fuentes de mic, AudioWorklet pasivo y forceStereoNode
// ============================================================
test('DynamicsCompressor neutralization is irreversible against post-creation writes, automation, prototype bypass, and constructor API — and restores on OFF', async () => {
    const { sandbox, setConfig } = loadInjectEnv();

    // Playback context stays completely untouched
    const playbackCtx = new sandbox.AudioContext();
    const playbackComp = playbackCtx.createDynamicsCompressor();
    playbackComp.ratio.value = 16;
    assert.equal(playbackComp.ratio.value, 16);

    // Mic context connected via constructor MediaStreamTrackAudioSourceNode
    const micStream = await sandbox.navigator.mediaDevices.getUserMedia({ audio: true });
    const micTrack = micStream.getAudioTracks()[0];
    const micCtx = new sandbox.AudioContext();

    // Compressor created BEFORE mic connection via BaseAudioContext.prototype
    const preComp = sandbox.BaseAudioContext.prototype.createDynamicsCompressor.call(micCtx);
    assert.equal(preComp.ratio.value, 12);

    new sandbox.MediaStreamTrackAudioSourceNode(micCtx, { mediaStreamTrack: micTrack });
    assert.equal(preComp.ratio.value, 1);
    assert.equal(preComp.threshold.value, 0);

    // Compressor created AFTER mic connection via constructor API with aggressive options
    const postComp = new sandbox.DynamicsCompressorNode(micCtx, { threshold: -35, ratio: 20 });
    assert.equal(postComp.ratio.value, 1);
    assert.equal(postComp.threshold.value, 0);

    // Adversarial page tries EVERY way to re-enable compression
    postComp.ratio.value = 18;
    postComp.threshold.value = -40;
    assert.equal(postComp.ratio.value, 1);
    assert.equal(postComp.threshold.value, 0);

    const chainRes = postComp.ratio.setValueAtTime(15, 0);
    assert.equal(chainRes, postComp.ratio, 'AudioParam automation methods must stay chainable');
    postComp.ratio.linearRampToValueAtTime(14, 1);
    postComp.ratio.setTargetAtTime(13, 1, 0.1);
    postComp.ratio.setValueCurveAtTime([5, 19], 0, 1);
    assert.equal(postComp.ratio.value, 1);

    // Prototype bypass attempt: AudioParam.prototype.value setter & setValueAtTime.call
    const protoValDesc = Object.getOwnPropertyDescriptor(sandbox.AudioParam.prototype, 'value');
    protoValDesc.set.call(postComp.ratio, 20);
    sandbox.AudioParam.prototype.setValueAtTime.call(postComp.ratio, 20, 0);
    assert.equal(postComp.ratio.value, 1);

    // Deleting instance lock fails
    let deleted = true;
    try { deleted = delete postComp.ratio.value; } catch(e) { deleted = false; }
    assert.equal(deleted, false);

    // User toggles compressorKill OFF -> desired values restored cleanly
    setConfig({
        isActive: true,
        targetBitrate: 320000,
        channelMode: 'auto',
        protocols: { killEcho: true, killNoise: true, killGain: true, compressorKill: false }
    });
    assert.equal(postComp.ratio.value, 20);
    assert.equal(postComp.threshold.value, -40);
});

test('passive AudioWorklet detection reports hasAppWorklet and forceStereoNode falls back cleanly on NotSupportedError', async () => {
    const { sandbox, setConfig, getStatus } = loadInjectEnv();
    const stream = await sandbox.navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = new sandbox.AudioContext();
    ctx.createMediaStreamSource(stream);

    assert.equal(getStatus().hasAppWorklet, false);
    await ctx.audioWorklet.addModule('/krisp-processor.js');
    assert.equal(getStatus().hasAppWorklet, true);

    // forceStereoNode fallback on fixed 1ch node
    setConfig({
        isActive: true,
        targetBitrate: 320000,
        channelMode: 'auto',
        protocols: { killEcho: true, killNoise: true, killGain: true, forceStereoNode: true }
    });
    const normalNode = new sandbox.AudioNode(ctx, false);
    normalNode.channelCount = 1;
    assert.equal(normalNode.channelCount, 2);

    const fixedNode = new sandbox.AudioNode(ctx, true);
    fixedNode.channelCount = 1; // Must NOT throw even though 2 throws NotSupportedError
    assert.equal(fixedNode.channelCount, 1);

    // Closing AudioContext clears hasAppWorklet
    await ctx.close();
    assert.equal(getStatus().hasAppWorklet, false);
});

// ============================================================
// 7. content.js: herencia de lista negra y perfiles en iframes cross-origin
// ============================================================
test('content.js inherits top-tab blacklist and siteProfiles in cross-origin iframes', () => {
    const root = createMockRoot();
    const posted = [];
    const sb = {
        window: null,
        top: {}, // Different from window -> subframe!
        location: { hostname: 'audio-widget.vendor.com' },
        document: { documentElement: root, referrer: '' },
        crypto: { getRandomValues: (arr) => crypto.randomFillSync(arr) },
        setTimeout,
        URL,
        chrome: {
            storage: {
                local: {
                    get(def, cb) {
                        cb({
                            enabled: true,
                            blacklist: ['meet.google.com'],
                            targetBitrate: 320000,
                            channelMode: 'auto',
                            siteProfiles: {},
                            protocols: def.protocols
                        });
                    }
                },
                onChanged: { addListener() {} }
            },
            runtime: {
                sendMessage(m, cb) {
                    if (m.type === 'RAW_MIC_GET_TOP_HOST' && cb) {
                        cb({ hostname: 'meet.google.com' });
                    }
                },
                onMessage: { addListener() {} }
            }
        },
        addEventListener() {},
        postMessage(m) { posted.push(m); }
    };
    sb.window = sb;
    vm.runInNewContext(CONTENT_CODE, sb);

    const c2mPackets = posted.filter(m => m && m.__rme === 'c2m').map(m => JSON.parse(m.payload));
    const lastCfg = c2mPackets[c2mPackets.length - 1];
    assert.equal(lastCfg.config.isActive, false, 'Iframe inside blacklisted top tab must be excluded');
});

// ============================================================
// 8. background.js: persistencia MV3 en chrome.storage.session tras suspensión del SW
// ============================================================
test('background.js persists tabStates across MV3 Service Worker restart, clears chrome:// navigation, and handles RAW_MIC_GET_TOP_HOST', async () => {
    const sessionStore = {};

    function bootWorker() {
        let msgListener = null;
        let removedListener = null;
        let updatedListener = null;
        const badge = {};
        const sb = {
            URL,
            chrome: {
                action: {
                    setBadgeText({ tabId, text }) { badge[tabId] = Object.assign(badge[tabId] || {}, { text }); return Promise.resolve(); },
                    setBadgeBackgroundColor({ tabId, color }) { badge[tabId] = Object.assign(badge[tabId] || {}, { color }); return Promise.resolve(); },
                    setBadgeTextColor() { return Promise.resolve(); },
                    setTitle({ tabId, title }) { badge[tabId] = Object.assign(badge[tabId] || {}, { title }); return Promise.resolve(); }
                },
                storage: {
                    session: {
                        get(key, cb) { cb({ [key]: sessionStore[key] ? JSON.parse(JSON.stringify(sessionStore[key])) : undefined }); },
                        set(obj, cb) { Object.assign(sessionStore, JSON.parse(JSON.stringify(obj))); if (cb) cb(); }
                    }
                },
                tabs: {
                    onRemoved: { addListener(fn) { removedListener = fn; } },
                    onUpdated: { addListener(fn) { updatedListener = fn; } }
                },
                runtime: { onMessage: { addListener(fn) { msgListener = fn; } } }
            }
        };
        vm.runInNewContext(BG_CODE, sb);
        return { msgListener, removedListener, updatedListener, badge };
    }

    const flush = () => new Promise(r => setTimeout(r, 15));

    // Worker session 1: top frame sets PRO, subframe 2 activates MIC
    const w1 = bootWorker();
    w1.msgListener({ type: 'RAW_MIC_UPDATE_BADGE', baseState: 'PRO', resetFrames: true }, { tab: { id: 10 }, frameId: 0 });
    w1.msgListener({
        type: 'RAW_MIC_UPDATE_BADGE',
        liveStatus: {
            isActive: true,
            protocols: { killEcho: false, killNoise: true, killGain: true },
            tracks: [{ label: 'XLR Mic', sampleRate: 48000, channelCount: 1, echoCancellation: true, noiseSuppression: false, autoGainControl: false }]
        }
    }, { tab: { id: 10 }, frameId: 2 });
    await flush();
    assert.equal(w1.badge[10].text, 'MIC');
    assert.match(w1.badge[10].title, /XLR Mic/);

    // Simulate MV3 Service Worker termination & cold restart (brand new memory!)
    const w2 = bootWorker();
    const queried = await new Promise(resolve => {
        w2.msgListener({ type: 'RAW_MIC_QUERY_TAB_STATUS', tabId: 10 }, {}, resolve);
    });
    assert.ok(queried, 'Restarted SW must recover subframe mic from chrome.storage.session');
    assert.equal(queried.tracks[0].label, 'XLR Mic');

    // When subframe mic stops on restarted SW, badge must cleanly return to persisted baseState PRO (not ON!)
    w2.msgListener({ type: 'RAW_MIC_UPDATE_BADGE', liveStatus: { isActive: true, tracks: [] } }, { tab: { id: 10 }, frameId: 2 });
    await flush();
    assert.equal(w2.badge[10].text, 'PRO');

    // RAW_MIC_GET_TOP_HOST extracts top tab hostname cleanly
    let hostResp = null;
    w2.msgListener({ type: 'RAW_MIC_GET_TOP_HOST' }, { tab: { url: 'https://Meet.Google.com/abc-xyz' } }, (r) => { hostResp = r; });
    assert.equal(hostResp.hostname, 'meet.google.com');

    // Navigating to chrome:// clears stale state
    w2.updatedListener(10, { url: 'chrome://settings' });
    await flush();
    const afterNav = await new Promise(resolve => {
        w2.msgListener({ type: 'RAW_MIC_QUERY_TAB_STATUS', tabId: 10 }, {}, resolve);
    });
    assert.equal(afterNav, null);

    w2.removedListener(10);
    await flush();
});

// ============================================================
// 9. Auditoría integral de CWS, Manifest, Locales, CSP, IDs y options.js
// ============================================================
test('manifest, CWS compliance, i18n locales, CSP hygiene, HTML IDs, and options.js sanitization are 100% consistent', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));
    const en = JSON.parse(fs.readFileSync(new URL('./_locales/en/messages.json', import.meta.url), 'utf8'));
    const es = JSON.parse(fs.readFileSync(new URL('./_locales/es/messages.json', import.meta.url), 'utf8'));
    const popupHtml = fs.readFileSync(new URL('./popup.html', import.meta.url), 'utf8');
    const popupJs = fs.readFileSync(new URL('./popup.js', import.meta.url), 'utf8');
    const optionsHtml = fs.readFileSync(new URL('./options.html', import.meta.url), 'utf8');
    const optionsJs = fs.readFileSync(new URL('./options.js', import.meta.url), 'utf8');
    const i18nJs = fs.readFileSync(new URL('./i18n.js', import.meta.url), 'utf8');

    // Manifest v3 & CWS checks
    assert.equal(manifest.manifest_version, 3);
    assert.equal(manifest.default_locale, 'en');
    for (const cs of manifest.content_scripts) {
        assert.equal(cs.all_frames, true);
        assert.equal(cs.match_about_blank, true);
        assert.equal(cs.match_origin_as_fallback, true);
    }

    // Version sync across files
    const ver = manifest.version;
    assert.ok(popupHtml.includes('v' + ver), 'popup.html version mismatch');
    assert.ok(optionsHtml.includes('v' + ver), 'options.html version mismatch');
    assert.ok(INJECT_CODE.includes('v' + ver), 'inject.js version mismatch');

    // All referenced files exist
    const referenced = [
        manifest.background.service_worker,
        manifest.action.default_popup,
        manifest.options_ui.page,
        ...Object.values(manifest.icons),
        ...manifest.content_scripts.flatMap(cs => cs.js)
    ];
    for (const file of referenced) {
        assert.ok(fs.existsSync(new URL('./' + file, import.meta.url)), 'Missing manifest file: ' + file);
    }

    // Locale parity & CWS description/name length limits (<=75 name, <=132 description)
    const enKeys = Object.keys(en).sort();
    const esKeys = Object.keys(es).sort();
    assert.deepEqual(enKeys, esKeys, 'en and es locales must have identical keys');
    for (const [lang, loc] of [['en', en], ['es', es]]) {
        assert.ok(loc.extName.message.length <= 75, `${lang} extName exceeds 75 chars`);
        assert.ok(loc.extDesc.message.length <= 132, `${lang} extDesc exceeds CWS 132-char limit (${loc.extDesc.message.length})`);
        for (const k of enKeys) {
            assert.ok(typeof loc[k].message === 'string' && loc[k].message.length > 0, `Empty message ${lang}.${k}`);
        }
    }

    // Every __MSG_*__ in manifest, data-i18n* in HTML, and tr()/msg() key in JS exists in locales
    const manifestStr = JSON.stringify(manifest);
    for (const m of manifestStr.matchAll(/__MSG_([A-Za-z0-9_]+)__/g)) {
        assert.ok(en[m[1]], `Missing locale key from manifest: ${m[1]}`);
    }
    for (const [name, html] of [['popup.html', popupHtml], ['options.html', optionsHtml]]) {
        for (const m of html.matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g)) {
            assert.ok(en[m[1]], `Missing locale key in ${name}: ${m[1]}`);
        }
        // Strict MV3 CSP: no inline event handlers or inline script bodies
        assert.doesNotMatch(html, /\son[a-z]+\s*=/i, `${name} must not have inline event handlers`);
        assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, `${name} must not have inline <script>`);
    }
    for (const [name, js] of [['popup.js', popupJs], ['options.js', optionsJs], ['background.js', BG_CODE]]) {
        for (const m of js.matchAll(/\b(?:tr|msg)\('([A-Za-z0-9_]+)'/g)) {
            assert.ok(en[m[1]], `Missing locale key in ${name}: ${m[1]}`);
        }
    }

    // Zero CWS-forbidden / remote-code / legacy broken patterns across runtime scripts
    const runtimeFiles = [
        ['inject.js', INJECT_CODE],
        ['content.js', CONTENT_CODE],
        ['background.js', BG_CODE],
        ['popup.js', popupJs],
        ['options.js', optionsJs],
        ['i18n.js', i18nJs]
    ];
    for (const [name, src] of runtimeFiles) {
        assert.doesNotMatch(src, /\beval\s*\(/, `${name} contains eval(`);
        assert.doesNotMatch(src, /\bnew\s+Function\s*\(/, `${name} contains new Function(`);
        assert.doesNotMatch(src, /\bfetch\s*\(/, `${name} contains fetch(`);
        assert.doesNotMatch(src, /createEncodedStreams/, `${name} contains deprecated createEncodedStreams`);
        assert.doesNotMatch(src, /workletFetch/, `${name} contains removed workletFetch`);
    }

    // Every getElementById(...) exists in corresponding HTML
    for (const m of popupJs.matchAll(/getElementById\('([^']+)'\)/g)) {
        assert.ok(popupHtml.includes(`id="${m[1]}"`), `popup.html missing id="${m[1]}"`);
    }
    for (const m of optionsJs.matchAll(/getElementById\('([^']+)'\)/g)) {
        assert.ok(optionsHtml.includes(`id="${m[1]}"`), `options.html missing id="${m[1]}"`);
    }

    // Test options.js sanitization functions including legacy v2.8 backup import compatibility
    const optSb = { document: { addEventListener() {} }, URL };
    const optCtx = vm.createContext(optSb);
    vm.runInContext(optionsJs, optCtx);
    assert.equal(vm.runInContext(`normalizeDomain('https://Meet.Google.com:443/abc-def')`, optCtx), 'meet.google.com');
    assert.equal(vm.runInContext(`normalizeDomain('*.Meet.Google.com?x=1#top')`, optCtx), 'meet.google.com');
    assert.equal(vm.runInContext(`normalizeDomain('.discord.com.')`, optCtx), 'discord.com');
    assert.equal(vm.runInContext(`normalizeDomain('bad..domain.com')`, optCtx), '');
    assert.equal(vm.runInContext(`normalizeDomain('<script>alert(1)</script>')`, optCtx), '');
    assert.equal(vm.runInContext(`normalizeDomain('__proto__')`, optCtx), '');
    const cleanProtos = vm.runInContext(`sanitizeImportedProtocols({
        killEcho: false, workletFetch: true, encodedTransform: true, audioWorklet: true, evil: true
    })`, optCtx);
    assert.equal(cleanProtos.killEcho, false);
    assert.equal(cleanProtos.workletFetch, undefined);
    assert.equal(cleanProtos.encodedTransform, undefined);
    assert.equal(cleanProtos.evil, undefined);

    const cleanProfiles = vm.runInContext(`sanitizeImportedProfiles({
        '__proto__': { targetBitrate: 320000 },
        'https://Discord.com/channels': { targetBitrate: 320000, channelMode: '2', protocols: { sdpMunge: true, evil: 'x' } },
        'bad.com': null
    })`, optCtx);
    assert.equal(Object.keys(cleanProfiles).length, 1);
    assert.equal(cleanProfiles['discord.com'].targetBitrate, 320000);
    assert.equal(cleanProfiles['discord.com'].protocols.evil, undefined);
});

test('legacy 3-arg setLocalDescription(offer, ok, err) performs single rollback and prototype pollution cannot break sanitization', async () => {
    const seen = [];
    const { sandbox, ctx } = loadInjectEnv({
        customSld: (desc, ok, err) => {
            seen.push(desc.sdp);
            if (seen.length === 1 && typeof err === 'function') {
                err(new Error('rejected'));
                return;
            }
            if (typeof ok === 'function') ok('legacy-ok');
        }
    });

    const pc = new sandbox.RTCPeerConnection();
    pc._offerSdp = SAMPLE_DISCORD_SDP;
    const offer = await pc.createOffer();
    let finalRes = null;
    pc.setLocalDescription(offer, (r) => { finalRes = r; }, () => { finalRes = 'failed'; });
    assert.equal(finalRes, 'legacy-ok');
    assert.equal(seen.length, 2);
    assert.equal(seen[1], SAMPLE_DISCORD_SDP);

    // Tamper Array.prototype.map AND Object.prototype inside the live VM context after document_start
    vm.runInContext(`
        Array.prototype.map = function() { throw new Error('tampered map'); };
        Object.prototype.usedtx = 'poisoned';
    `, ctx);
    const stream = await vm.runInContext(`
        navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, advanced: [{ noiseSuppression: true }] }
        })
    `, ctx);
    assert.equal(stream.constraints.audio.echoCancellation, false);
    assert.equal(stream.constraints.audio.advanced[0].noiseSuppression, false);

    // mungeSDP also remains immune to Object.prototype.usedtx pollution
    const offer2 = await pc.createOffer();
    assert.match(offer2.sdp, /usedtx=0/);
    assert.doesNotMatch(offer2.sdp, /poisoned/);
});

test('background.js onInstalled migrates legacy v2.8 protocols and i18n.js updates lang & attributes cleanly', () => {
    let installedFn = null;
    let saved = null;
    const sb = {
        URL,
        chrome: {
            storage: {
                local: {
                    get(_k, cb) {
                        cb({
                            protocols: {
                                killEcho: true, killNoise: false, killGain: true,
                                workletFetch: true, encodedTransform: true, audioWorklet: true
                            }
                        });
                    },
                    set(obj) { saved = obj; }
                }
            },
            action: { setBadgeText() {}, setBadgeBackgroundColor() {}, setTitle() {} },
            tabs: { onRemoved: { addListener() {} }, onUpdated: { addListener() {} } },
            runtime: {
                onInstalled: { addListener(fn) { installedFn = fn; } },
                onMessage: { addListener() {} }
            }
        }
    };
    vm.runInNewContext(BG_CODE, sb);
    installedFn({ reason: 'update' });
    assert.deepEqual(JSON.parse(JSON.stringify(saved)), { protocols: { killEcho: true, killNoise: false, killGain: true } });

    // Test i18n.js updates documentElement.lang and translates attributes
    const i18nCode = fs.readFileSync(new URL('./i18n.js', import.meta.url), 'utf8');
    const en = JSON.parse(fs.readFileSync(new URL('./_locales/en/messages.json', import.meta.url), 'utf8'));
    const elText = { textContent: 'old', getAttribute: (a) => a === 'data-i18n' ? 'masterHeading' : null, setAttribute() {} };
    const attrsSet = {};
    const elAria = { getAttribute: (a) => a === 'data-i18n-aria-label' ? 'masterHeading' : null, setAttribute(k, v) { attrsSet[k] = v; } };
    const doc = {
        documentElement: { lang: 'es' },
        querySelectorAll(sel) {
            if (sel === '[data-i18n]') return [elText];
            if (sel === '[data-i18n-aria-label]') return [elAria];
            return [];
        }
    };
    const i18nCtx = vm.createContext({
        document: doc,
        chrome: {
            i18n: {
                getUILanguage: () => 'en-US',
                getMessage: (k) => en[k] ? en[k].message : ''
            }
        }
    });
    vm.runInContext(i18nCode, i18nCtx);
    vm.runInContext('applyI18n()', i18nCtx);
    assert.equal(doc.documentElement.lang, 'en-US');
    assert.equal(elText.textContent, en.masterHeading.message);
    assert.equal(attrsSet['aria-label'], en.masterHeading.message);
});

test('popup.js renderLiveMic distinguishes active ok/warn/info pills vs muted pills when paused', () => {
    const popupCode = fs.readFileSync(new URL('./popup.js', import.meta.url), 'utf8');
    const createdPills = [];
    const cardClasses = new Set();
    const els = {
        liveMicCard: { classList: { add: c => cardClasses.add(c), remove: c => cardClasses.delete(c) } },
        liveMicState: { textContent: '' },
        liveMicDevice: { textContent: '' },
        liveMicPills: {
            set innerHTML(_) { createdPills.length = 0; },
            appendChild(node) { createdPills.push(node); }
        }
    };
    const popCtx = vm.createContext({
        document: {
            addEventListener() {},
            getElementById: (id) => els[id],
            createElement: () => ({ className: '', textContent: '', title: '' })
        }
    });
    vm.runInContext(popupCode, popCtx);

    // Active with Echo ON (killed) + AudioWorklet detected -> warn + info pills
    popCtx.renderLiveMic({
        isActive: true,
        hasAppWorklet: true,
        protocols: { killEcho: true, killNoise: true, killGain: true },
        tracks: [{ label: 'Focusrite', sampleRate: 48000, channelCount: 1, echoCancellation: true, noiseSuppression: false, autoGainControl: false }]
    });
    assert.ok(cardClasses.has('live'));
    assert.ok(createdPills.some(p => p.className.includes('mic-pill--warn') && p.textContent.includes('Eco ON')));
    assert.ok(createdPills.some(p => p.className.includes('mic-pill--info') && p.textContent.includes('DSP web')));

    // Extension paused (isActive: false) -> filters shown muted, NOT orange warn
    popCtx.renderLiveMic({
        isActive: false,
        hasAppWorklet: false,
        protocols: { killEcho: true, killNoise: true, killGain: true },
        tracks: [{ label: 'Focusrite', sampleRate: 48000, channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }]
    });
    assert.equal(createdPills.some(p => p.className.includes('mic-pill--warn')), false);
    assert.ok(createdPills.some(p => p.className.includes('mic-pill--muted')));

    // Recent capture after voice note ends -> recent state + REC pill
    popCtx.renderLiveMic({
        isActive: true,
        tracks: [],
        protocols: { killEcho: true, killNoise: true, killGain: true },
        lastCapture: {
            label: 'Realtek Mic', sampleRate: 48000, channelCount: 2,
            echoCancellation: false, noiseSuppression: false, autoGainControl: false,
            recording: { api: 'MediaRecorder', bitrate: 320000, active: false }
        }
    });
    assert.ok(cardClasses.has('recent'));
    assert.ok(createdPills.some(p => p.textContent === 'REC 320k'));

    // Unloaded tab after extension reload -> explicit reload hint
    popCtx.renderLiveMic({ needsReload: true });
    assert.ok(cardClasses.has('needs-reload'));
    assert.equal(els.liveMicState.textContent, 'Recargar');
});
