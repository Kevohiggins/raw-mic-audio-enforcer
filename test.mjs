import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function loadInjectEnv(customGum) {
    const listeners = [];
    const posted = [];
    let lastLocalDesc = null;

    function createTrack(label = 'Mic Test') {
        const endListeners = [];
        return {
            kind: 'audio',
            readyState: 'live',
            label,
            addEventListener(ev, fn) { if (ev === 'ended') endListeners.push(fn); },
            triggerEnded() {
                this.readyState = 'ended';
                endListeners.forEach(fn => fn());
            },
            applyConstraints: () => Promise.resolve(),
            getSettings: () => ({ sampleRate: 48000, channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false })
        };
    }

    class MockRTCPeerConnection {
        setLocalDescription(...args) {
            lastLocalDesc = args;
            return Promise.resolve(args);
        }
        createOffer() {
            return Promise.resolve({ type: 'offer', sdp: this._offerSdp });
        }
        createAnswer() {
            return Promise.resolve({ type: 'answer', sdp: this._answerSdp });
        }
        addTrack(track) { return { track }; }
        addTransceiver(trackOrKind, init) { return { trackOrKind, init }; }
    }

    class MockAudioContext {
        createMediaStreamSource(stream) { return { stream }; }
        createDynamicsCompressor() {
            return {
                threshold: { value: -24 },
                knee: { value: 30 },
                ratio: { value: 12 },
                attack: { value: 0.003 },
                release: { value: 0.25 }
            };
        }
    }

    class MockMediaStream {
        constructor(tracks) { this._tracks = tracks; }
        getAudioTracks() { return this._tracks; }
        clone() { return new MockMediaStream([createTrack('Cloned Stream Mic')]); }
    }

    const sandbox = {
        console: { log() {}, warn() {} },
        navigator: {
            mediaDevices: {
                getUserMedia: customGum || (async (c) => {
                    const stream = new MockMediaStream([createTrack()]);
                    stream.constraints = c;
                    return stream;
                })
            }
        },
        RTCPeerConnection: MockRTCPeerConnection,
        RTCRtpSender: {
            prototype: {
                setParameters(p) { return p; },
                replaceTrack(t) { return Promise.resolve(t); }
            }
        },
        AudioContext: MockAudioContext,
        MediaStream: MockMediaStream,
        MediaStreamTrack: {
            prototype: {
                applyConstraints(c) { return Promise.resolve(c); },
                clone() { return createTrack('Cloned Track Mic'); }
            }
        },
        addEventListener(ev, fn) { if (ev === 'message') listeners.push(fn); },
        postMessage(data) { posted.push(data); }
    };
    sandbox.window = sandbox;

    const code = fs.readFileSync(new URL('./inject.js', import.meta.url), 'utf8');
    vm.runInNewContext(code, sandbox);

    function setConfig(cfg) {
        listeners.forEach(fn => fn({ data: { type: 'RAW_MIC_CONFIG_UPDATE', config: cfg } }));
    }

    function getStatus() {
        const reqId = 'req_' + Math.random();
        listeners.forEach(fn => fn({ data: { type: 'RAW_MIC_GET_STATUS', reqId } }));
        const resp = posted.find(p => p && p.type === 'RAW_MIC_STATUS_RESPONSE' && p.reqId === reqId);
        return resp ? resp.status : null;
    }

    return { sandbox, setConfig, getStatus, getLastLocalDesc: () => lastLocalDesc, posted, listeners, createTrack };
}

const SAMPLE_DISCORD_SDP = [
    'v=0',
    'o=- 1 2 IN IP4 127.0.0.1',
    'm=audio 9 UDP/TLS/RTP/SAVPF 111',
    'a=sendrecv',
    'a=rtpmap:111 opus/48000/2',
    'a=fmtp:111 minptime=10;useinbandfec=1;customparam=abc',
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

test('mungeSDP preserves fmtp params, never adds stereo=1 on sendrecv, and leaves recvonly/video untouched', async () => {
    const { sandbox } = loadInjectEnv();
    const pc = new sandbox.RTCPeerConnection();
    pc._offerSdp = SAMPLE_DISCORD_SDP;

    const offer = await pc.createOffer();
    const sections = offer.sdp.split('\r\nm=');
    const sendRecvAudio = 'm=' + sections[1];
    const recvOnlyAudio = 'm=' + sections[2];
    const videoSection = 'm=' + sections[3];

    assert.match(sendRecvAudio, /customparam=abc/);
    assert.match(sendRecvAudio, /maxaveragebitrate=320000/);
    assert.match(sendRecvAudio, /sprop-stereo=1/);
    assert.doesNotMatch(sendRecvAudio, /(^|;)stereo=1/);
    assert.doesNotMatch(sendRecvAudio, /b=AS:64/);

    assert.match(recvOnlyAudio, /a=fmtp:111 minptime=10;useinbandfec=1/);
    assert.match(recvOnlyAudio, /b=AS:64/);
    assert.match(videoSection, /b=AS:1000/);
});

test('mungeSDP respects Mono channelMode (sprop-stereo=0)', async () => {
    const { sandbox, setConfig } = loadInjectEnv();
    setConfig({
        isActive: true,
        targetBitrate: 128000,
        channelMode: '1',
        protocols: { sdpMunge: true, killEcho: true, killNoise: true, killGain: true }
    });

    const pc = new sandbox.RTCPeerConnection();
    pc._offerSdp = SAMPLE_DISCORD_SDP;
    const offer = await pc.createOffer();
    assert.match(offer.sdp, /sprop-stereo=0/);
    assert.match(offer.sdp, /maxaveragebitrate=128000/);
});

test('setLocalDescription preserves 0-arg calls (Meet compatibility)', async () => {
    const { sandbox, getLastLocalDesc } = loadInjectEnv();
    const pc = new sandbox.RTCPeerConnection();
    await pc.setLocalDescription();
    assert.equal(getLastLocalDesc().length, 0);
});

test('DynamicsCompressor is neutralized only in mic contexts (including created before connect)', async () => {
    const { sandbox } = loadInjectEnv();

    // Playback context stays untouched
    const playbackCtx = new sandbox.AudioContext();
    const playbackComp = playbackCtx.createDynamicsCompressor();
    assert.equal(playbackComp.ratio.value, 12);

    // Compressor created BEFORE connecting mic stream
    const micCtx = new sandbox.AudioContext();
    const preComp = micCtx.createDynamicsCompressor();
    assert.equal(preComp.ratio.value, 12);

    const micStream = await sandbox.navigator.mediaDevices.getUserMedia({ audio: true });
    micCtx.createMediaStreamSource(micStream);
    assert.equal(preComp.ratio.value, 1);

    // Compressor created AFTER connecting mic stream
    const postComp = micCtx.createDynamicsCompressor();
    assert.equal(postComp.ratio.value, 1);
});

test('sanitizes frozen constraints with mandatory, optional, and advanced blocks', async () => {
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
            advanced: Object.freeze([Object.freeze({ voiceIsolation: true })])
        })
    });

    const stream = await sandbox.navigator.mediaDevices.getUserMedia(frozen);
    assert.equal(stream.constraints.audio.echoCancellation, false);
    assert.equal(stream.constraints.audio.googExperimentalEchoCancellation, false);
    assert.equal(stream.constraints.audio.mandatory.googNoiseSuppression, false);
    assert.equal(stream.constraints.audio.optional[0].googAutoGainControl, false);
    assert.equal(stream.constraints.audio.advanced[0].voiceIsolation, false);
    assert.equal(stream.constraints.audio.channelCount.ideal, 2);
});

test('getUserMedia retries cleanly with W3C standard constraints on OverconstrainedError', async () => {
    const calls = [];
    const { sandbox } = loadInjectEnv(async (c) => {
        calls.push(c);
        if (calls.length === 1) {
            const err = new Error('legacy key rejected');
            err.name = 'OverconstrainedError';
            throw err;
        }
        return {
            constraints: c,
            getAudioTracks: () => []
        };
    });

    const stream = await sandbox.navigator.mediaDevices.getUserMedia({ audio: true });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].audio.googEchoCancellation, false);
    assert.equal(calls[1].audio.googEchoCancellation, undefined);
    assert.equal(stream.constraints.audio.echoCancellation, false);
    assert.equal(stream.constraints.audio.noiseSuppression, false);
});

test('addTransceiver, replaceTrack, setParameters(dtx), and ended lifecycle work end-to-end', async () => {
    const { sandbox, getStatus, createTrack } = loadInjectEnv();
    const pc = new sandbox.RTCPeerConnection();
    const init = { sendEncodings: [{ maxBitrate: 32000, dtx: 'enabled' }] };
    const t = createTrack('Transceiver Mic');
    pc.addTransceiver(t, init);

    assert.equal(init.sendEncodings[0].maxBitrate, 320000);
    assert.equal(init.sendEncodings[0].dtx, 'disabled');
    assert.equal(getStatus().tracks.length, 1);

    const sender = Object.create(sandbox.RTCRtpSender.prototype);
    sender.track = t;
    const params = { encodings: [{ maxBitrate: 48000, dtx: 'enabled' }] };
    sender.setParameters(params);
    assert.equal(params.encodings[0].maxBitrate, 320000);
    assert.equal(params.encodings[0].dtx, 'disabled');

    // Track ends -> live status clears automatically
    t.triggerEnded();
    assert.equal(getStatus().tracks.length, 0);
});
