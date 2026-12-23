var assert = require('assert');
var loadApp = require('./load-app');

function capability(name, transport, type) {
    return {
        getAttribute: function (attribute) {
            return attribute === 'name' ? name : (attribute === 'transport' ? transport :
                (attribute === 'type' ? type : null));
        }
    };
}

function createApp(userAgent, capabilities, canPlayType) {
    var timers = {};
    var nextTimer = 1;
    var elements = {
        capabilities: {
            xmlCapabilities: capabilities && {
                getElementsByTagName: function () { return capabilities; }
            }
        },
        playerHelp: { textContent: 'Normal controls' }, diagnosticSearch: { style: {} },
        playerFormat: {}, playerKeys: { style: {} },
        yellowAction: {},
        transcodeMenu: { style: {} }, tsVideo: {}, tsVideoValue: {}, tsVideoState: {},
        tsAudio: {}, tsAudioValue: {}, tsAudioState: {},
        audioMenu: { style: {} }, audioHeading: {}, audioList: { appendChild: function () {} },
        testTitle: { tagName: 'INPUT', value: '' }, testSearch: { tagName: 'BUTTON' },
        profileTitle: {}, profileControls: {}, profileHelp: {}, profileList: { appendChild: function () {} },
        video: { canPlayType: canPlayType },
        codecInfo: { textContent: '', style: {} },
        errorDiagnostics: { textContent: '', style: {} },
        playbackInfo: { textContent: '', style: {} }
    };
    var app = {
        window: {},
        navigator: { userAgent: userAgent },
        document: {
            cookie: '',
            activeElement: { tagName: 'BODY' },
            getElementById: function (id) { return elements[id]; }
        },
        setTimeout: function (callback, delay) {
            var id = nextTimer++;
            callback.delay = delay;
            timers[id] = callback;
            return id;
        },
        clearTimeout: function (id) { delete timers[id]; },
        setInterval: function () { return nextTimer++; },
        clearInterval: function () {}
    };
    loadApp(app);
    app.token = 'test-token';
    app.userId = 'user';
    app.showScreen = function () {};
    app.status = function (message) { app.message = message; };
    app.request = function (method, url, body, done) {
        app.pending = { method: method, url: url, body: body, done: done };
    };
    app.realStartVideoPlayer = app.startVideoPlayer;
    app.startVideoPlayer = function (item, url, mime) {
        app.played = { item: item, url: url, mime: mime };
    };
    app.timers = timers;
    return app;
}

function respondPlayback(app, info) {
    var first = app.pending;
    if (first.body.MediaSourceId) {
        assert.strictEqual(first.body.SubtitleStreamIndex, -1);
        assert.strictEqual(first.body.AlwaysBurnInSubtitleWhenTranscoding, false);
        first.done(null, info);
        return;
    }
    first.done(null, info);
    assert.notStrictEqual(app.pending, first);
    assert.ok(app.pending.body.MediaSourceId);
    assert.strictEqual(app.pending.body.SubtitleStreamIndex, -1);
    assert.strictEqual(app.pending.body.AlwaysBurnInSubtitleWhenTranscoding, false);
    app.pending.done(null, info);
}

var legacy = createApp('HbbTV/1.2.1', [
    capability('MP4_AVC_HD_25_HEAAC TS_MPEG2_HD_25_E-AC3'),
    capability('MP4_MPEG2_HD_25_AC3', 'dash')
]);
var profile = legacy.devicePlaybackProfile();
assert.strictEqual(profile.DirectPlayProfiles.length, 2);
assert.strictEqual(profile.DirectPlayProfiles[0].VideoCodec, 'h264');
assert.strictEqual(profile.DirectPlayProfiles[0].AudioCodec, 'aac');
assert.strictEqual(profile.DirectPlayProfiles[1].Container, 'ts,mpegts');
assert.strictEqual(profile.DirectPlayProfiles[1].VideoCodec, 'mpeg2video');
assert.strictEqual(profile.DirectPlayProfiles[1].AudioCodec, 'eac3');
assert.strictEqual(profile.TranscodingProfiles[0].Protocol, 'http');
assert.strictEqual(profile.TranscodingProfiles[0].VideoCodec, 'h264');
assert.strictEqual(profile.TranscodingProfiles[0].Conditions, undefined);
assert.strictEqual(profile.MaxStreamingBitrate, 2147483647);
assert.strictEqual(profile.MaxStaticBitrate, null);
assert.strictEqual(profile.CodecProfiles.length, 0);
legacy.renderVideoCapabilities();
assert.strictEqual(legacy.document.getElementById('codecInfo').textContent,
    'Recognized video profiles: MP4 H.264/AVC, MPEG-TS MPEG-2');

var repeatedCodecs = createApp('HbbTV/1.2.1', [
    capability('TS_AVC_HD_25_HEAAC TS_AVC_HD_25_E-AC3')
]);
repeatedCodecs.renderVideoCapabilities();
assert.strictEqual(repeatedCodecs.document.getElementById('codecInfo').textContent,
    'Recognized video profiles: MPEG-TS H.264/AVC');

var emulatorApp = createApp('HbbTV/1.2.1 HybridTvViewer', [
    capability('MP4_AVC_HD_25_HEAAC TS_MPEG2_HD_25_E-AC3')
]);
var emulator = emulatorApp.devicePlaybackProfile();
assert.strictEqual(emulator.DirectPlayProfiles.length, 1);
assert.strictEqual(emulator.DirectPlayProfiles[0].Container, 'mp4');
emulatorApp.renderVideoCapabilities();
assert.strictEqual(emulatorApp.document.getElementById('codecInfo').textContent,
    'Recognized video profiles: MP4 H.264/AVC');

var sd = createApp('HbbTV/1.2.1', [
    capability('MP4_AVC_SD_25_HEAAC', null, 'video/mp4'),
    capability('TS_AVC_HD_25_HEAAC', null, 'video/mpeg'),
    capability('MP4_MPEG2_HD_25_AC3', null, 'video/mpeg')
]).devicePlaybackProfile();
assert.strictEqual(sd.DirectPlayProfiles.length, 2);
assert.strictEqual(sd.CodecProfiles.length, 0);

var old = createApp('HbbTV/1.2.1', null);
assert.strictEqual(old.devicePlaybackProfile().DirectPlayProfiles[0].VideoCodec, 'h264');
old.renderVideoCapabilities();
assert.strictEqual(old.document.getElementById('codecInfo').textContent,
    'Video fallback (not detected): MP4 H.264/AVC');

var unrecognized = createApp('HbbTV/1.2.1', [capability('OTHER_PROFILE')]);
unrecognized.renderVideoCapabilities();
assert.strictEqual(unrecognized.document.getElementById('codecInfo').textContent,
    'Recognized video profiles: none');

var html = createApp('HbbTV/1.3.1', null, function (mime) {
    return mime.indexOf('avc1') !== -1 ? 'probably' : '';
});
assert.strictEqual(html.devicePlaybackProfile().DirectPlayProfiles.length, 1);
html.renderVideoCapabilities();
assert.strictEqual(html.document.getElementById('codecInfo').textContent,
    'Recognized video profiles: MP4 H.264/AVC');
var unknown = createApp('HbbTV/1.3.1', null, function () { return 'maybe'; });
assert.strictEqual(unknown.devicePlaybackProfile().DirectPlayProfiles.length, 2);
var htmlDts = createApp('HbbTV/1.3.1', null, function (mime) {
    return mime === 'video/mp2t; codecs="avc1.640029, dtsc"' ? 'probably' : '';
});
var htmlDtsProfiles = htmlDts.devicePlaybackProfile().DirectPlayProfiles;
assert.strictEqual(htmlDtsProfiles.length, 1);
assert.strictEqual(htmlDtsProfiles[0].AudioCodec, 'dts');
assert.strictEqual(htmlDtsProfiles[0].Container, 'ts,mpegts');
assert.strictEqual(htmlDtsProfiles[0].VideoCodec, 'h264');
var genericHtml = createApp('HbbTV/1.3.1', null, function () { return 'probably'; });
assert.strictEqual(genericHtml.devicePlaybackProfile().DirectPlayProfiles.length, 2);

function dtsPlayback(capabilities, container, audioProfile, receiver) {
    var app = createApp('HbbTV/1.2.1 (' + (receiver || 'VIERA') + ')', capabilities);
    app.normalChoice = app.preferredChoice();
    app.playVideo({ Id: 'film', Name: 'Film' });
    app.pending.done(null, { PlaySessionId: 'session', MediaSources: [{
        Id: 'source', Container: container, SupportsDirectPlay: container !== 'mkv',
        SupportsTranscoding: true, TranscodingUrl: '/stream.ts', DefaultAudioStreamIndex: 1,
        MediaStreams: [{ Type: 'Video', Codec: 'h264' },
            { Type: 'Audio', Codec: 'dts', Index: 1, Channels: 6, Profile: audioProfile }]
    }] });
    return app.pending.body;
}
var tsDts = capability('TS_AVC_HD_25_DTS', 'http-get', 'video/mpeg');
var dtsCopy = dtsPlayback([tsDts], 'mkv');
assert.strictEqual(dtsCopy.AllowAudioStreamCopy, true);
assert.strictEqual(dtsCopy.DeviceProfile.TranscodingProfiles[0].AudioCodec, 'aac,ac3,eac3,mp2,dts');
assert.strictEqual(dtsCopy.DeviceProfile.TranscodingProfiles[0].VideoCodec, 'h264');
assert.strictEqual(dtsCopy.DeviceProfile.TranscodingProfiles[0].MaxAudioChannels, undefined);
assert.strictEqual(dtsPlayback([tsDts], 'mp4').EnableDirectPlay, false);
assert.strictEqual(dtsPlayback([tsDts], 'mpegts').EnableDirectPlay, true);
assert.strictEqual(dtsPlayback([tsDts], 'mkv', 'DTS-HD MA').DeviceProfile.TranscodingProfiles[0].AudioCodec.indexOf('dts'), -1);
['DTS', 'DTS-HD MA', 'DTS-HD HRA'].forEach(function (profile) {
    var dmrDts = dtsPlayback([tsDts], 'mpegts', profile, 'DIGA');
    assert.strictEqual(dmrDts.EnableDirectPlay, false);
    assert.strictEqual(dmrDts.EnableDirectStream, false);
    assert.strictEqual(dmrDts.AllowAudioStreamCopy, false);
    assert.strictEqual(dmrDts.AllowVideoStreamCopy, true);
    assert.strictEqual(dmrDts.DeviceProfile.TranscodingProfiles[0].AudioCodec, 'eac3');
});
var mp4Dts = capability('MP4_AVC_HD_25_DTS');
assert.strictEqual(dtsPlayback([mp4Dts], 'mp4').EnableDirectPlay, true);
[mp4Dts, capability('TS_AVC_HD_25_DTS', 'dash'), capability('TS_MPEG2_HD_25_DTS'),
    capability('TS_AVC_HD_25_DTS', 'http-get', 'video/mp4')].forEach(function (entry) {
    var fallback = dtsPlayback([entry], 'mkv');
    assert.strictEqual(fallback.DeviceProfile.TranscodingProfiles[0].AudioCodec.indexOf('dts'), -1);
});

var item = { Id: 'item', Name: 'Film', UserData: {} };
legacy.playVideo(item);
assert.strictEqual(legacy.pending.url, '/Items/item/PlaybackInfo');
assert.strictEqual(legacy.pending.body.EnableDirectPlay, true);
assert.strictEqual(legacy.pending.body.MaxStreamingBitrate, undefined);
assert.strictEqual(legacy.pending.body.DeviceProfile.TranscodingProfiles[0].Container, 'ts');
assert.strictEqual(legacy.pending.body.DeviceProfile.TranscodingProfiles[0].VideoCodec, 'mpeg2video');
assert.strictEqual(legacy.pending.body.DeviceProfile.TranscodingProfiles[0].AudioCodec, 'eac3');
respondPlayback(legacy, {
    PlaySessionId: 'session',
    MediaSources: [
        { Id: 'transcode', SupportsTranscoding: true, TranscodingUrl: '/Videos/item/stream.mp4?token=redacted' },
        {
            Id: 'direct', SupportsDirectPlay: true, Container: 'mpegts',
            MediaStreams: [
                { Type: 'Video', Codec: 'mpeg2video' },
                { Type: 'Audio', Codec: 'aac' },
                { Type: 'Audio', Codec: 'ac3' },
                { Type: 'Audio', Codec: 'aac' }
            ]
        }
    ]
});
assert.strictEqual(legacy.currentPlayMethod, 'DirectPlay');
assert.strictEqual(legacy.currentMediaSourceId, 'direct');
assert.strictEqual(legacy.played.mime, 'video/mpeg');
assert.ok(legacy.played.url.indexOf('/stream.ts?Static=true&MediaSourceId=direct') !== -1);
assert.strictEqual(legacy.document.getElementById('playbackInfo').textContent,
    'Direct play (no transcoding) | Source video: mpeg2video, audio tracks: aac/ac3');

html.playVideo(item);
respondPlayback(html, {
    PlaySessionId: 'session',
    MediaSources: [{
        Id: 'source', SupportsTranscoding: true, TranscodingUrl: '/Videos/item/stream.mp4?x=1',
        MediaStreams: [{ Type: 'Video', Codec: 'dvvideo' }]
    }]
});
assert.strictEqual(html.currentPlayMethod, 'Transcode');
assert.strictEqual(html.played.url, html.jellyfin + '/Videos/item/stream.mp4?x=1');
assert.strictEqual(html.document.getElementById('playbackInfo').textContent,
    'Server stream (status pending) (MP4) | Source video: dvvideo, audio tracks: unknown | Requested target: h264/aac (stream copy allowed)');
html.playbackReport('/Sessions/Playing', item, 0, false, 'session');
assert.strictEqual(html.pending.body.PlayMethod, 'Transcode');
assert.strictEqual(html.pending.body.MediaSourceId, 'source');

var remux = createApp('HbbTV/1.3.1', null, function () { return ''; });
remux.playVideo(item);
respondPlayback(remux, {
    PlaySessionId: 'session',
    MediaSources: [{ Id: 'source', SupportsDirectStream: true, TranscodingUrl: '/Videos/item/stream.mp4?x=1' }]
});
assert.strictEqual(remux.currentPlayMethod, 'DirectStream');
assert.strictEqual(remux.played.mime, 'video/mp4');
assert.strictEqual(remux.document.getElementById('playbackInfo').textContent,
    'Direct stream (no transcoding) (MP4) | Source video: unknown, audio tracks: unknown');

var retry = createApp('HbbTV/1.3.1', null, function () { return 'maybe'; });
retry.document.getElementById('video').pause = function () {};
retry.document.getElementById('video').removeAttribute = function () {};
retry.document.getElementById('video').load = function () {};
retry.playVideo(item);
respondPlayback(retry, {
    PlaySessionId: 'session',
    MediaSources: [{ Id: 'source', SupportsDirectPlay: true, Container: 'mp4' }]
});
retry.document.getElementById('video').error = { code: 4 };
retry.videoError();
assert.strictEqual(retry.pending.body.EnableDirectPlay, false);
assert.strictEqual(retry.pending.body.EnableDirectStream, false);
assert.strictEqual(retry.pending.body.AllowVideoStreamCopy, false);
assert.strictEqual(retry.pending.body.AllowAudioStreamCopy, false);
assert.strictEqual(retry.pending.body.MaxStreamingBitrate, undefined);
assert.strictEqual(retry.pending.body.DeviceProfile.MaxStreamingBitrate, 2147483647);
respondPlayback(retry, {
    PlaySessionId: 'next-session',
    MediaSources: [{
        Id: 'source', SupportsDirectPlay: true, SupportsTranscoding: true,
        TranscodingUrl: '/Videos/item/stream.mp4?x=1'
    }]
});
assert.strictEqual(retry.currentPlayMethod, 'Transcode');
assert.strictEqual(retry.played.url, retry.jellyfin + '/Videos/item/stream.mp4?x=1');
assert.ok(retry.document.getElementById('playbackInfo').textContent.indexOf(
    'Requested target: h264/aac (stream copy disabled)') !== -1);
assert.strictEqual(retry.retryTranscodedPlayback(), false);

var noTranscode = createApp('HbbTV/1.3.1', null, function () { return ''; });
noTranscode.playVideo(item, true);
respondPlayback(noTranscode, {
    PlaySessionId: 'session',
    MediaSources: [{ Id: 'source', SupportsDirectStream: true, TranscodingUrl: '/Videos/item/stream.mp4' }]
});
assert.strictEqual(noTranscode.played, undefined);
assert.ok(noTranscode.message.indexOf('did not provide a compatible stream') !== -1);

var longItem = {
    Id: 'long', Name: 'Film', RunTimeTicks: 6000000000,
    UserData: { PlaybackPositionTicks: 120000000 }
};
var early = createApp('HbbTV/1.2.1', null);
var reports = [];
early.playbackReport = function (path, reportItem, position, paused, session) {
    reports.push({ path: path, position: position, session: session });
};
early.playVideo(longItem);
respondPlayback(early, {
    PlaySessionId: 'original',
    MediaSources: [{ Id: 'source', SupportsDirectPlay: true, Container: 'mp4' }]
});
early.started = true;
early.playbackStartedAt = Date.now();
early.oipfVideo = {
    playPosition: 500,
    stop: function () {},
    parentNode: { removeChild: function () {} }
};
early.videoEnded();
assert.strictEqual(reports.length, 1);
assert.strictEqual(reports[0].path, '/Sessions/Playing/Stopped');
assert.strictEqual(reports[0].position, 12);
assert.strictEqual(reports[0].session, 'original');
assert.strictEqual(early.pending.body.EnableDirectPlay, false);
assert.strictEqual(early.pending.body.AllowVideoStreamCopy, false);

var transport = createApp('HbbTV/1.2.1', [capability('TS_AVC_HD_25_HEAAC')]);
transport.playbackReport = function () {};
transport.playVideo(longItem);
assert.strictEqual(transport.pending.body.EnableDirectPlay, true);
assert.strictEqual(transport.pending.body.DeviceProfile.TranscodingProfiles[0].Container, 'ts');
respondPlayback(transport, {
    PlaySessionId: 'original',
    MediaSources: [{ Id: 'source', SupportsTranscoding: true, TranscodingUrl: '/Videos/long/stream.ts?StartTimeTicks=120000000' }]
});
transport.started = true;
transport.playbackStartedAt = Date.now();
transport.oipfVideo = {
    playPosition: 500,
    stop: function () {},
    parentNode: { removeChild: function () {} }
};
transport.videoEnded();
assert.strictEqual(transport.pending.body.EnableDirectPlay, false);
assert.strictEqual(transport.pending.body.AllowVideoStreamCopy, true);
assert.strictEqual(transport.pending.body.DeviceProfile.TranscodingProfiles[0].Container, 'mp4');
assert.ok(transport.message.indexOf('Retrying with MP4') !== -1);
respondPlayback(transport, {
    PlaySessionId: 'retry',
    MediaSources: [{ Id: 'source', SupportsTranscoding: true, TranscodingUrl: '/Videos/long/stream.mp4?StartTimeTicks=120000000' }]
});
assert.strictEqual(transport.played.mime, 'video/mp4');
assert.ok(transport.document.getElementById('playbackInfo').textContent.indexOf('(MP4)') !== -1);
assert.strictEqual(transport.retryAlternativeContainerPlayback(true), false);

var forcedTransport = createApp('HbbTV/1.2.1', [capability('TS_AVC_HD_25_HEAAC')]);
forcedTransport.playVideo(longItem, true, 'mp4');
respondPlayback(forcedTransport, {
    PlaySessionId: 'original',
    MediaSources: [{ Id: 'source', SupportsTranscoding: true, TranscodingUrl: '/Videos/long/stream.mp4?StartTimeTicks=120000000' }]
});
forcedTransport.oipfVideo = { stop: function () {}, parentNode: { removeChild: function () {} } };
assert.strictEqual(forcedTransport.retryAlternativeContainerPlayback(false), true);
assert.strictEqual(forcedTransport.pending.body.AllowVideoStreamCopy, false);
assert.strictEqual(forcedTransport.pending.body.AllowAudioStreamCopy, false);
assert.strictEqual(forcedTransport.pending.body.DeviceProfile.TranscodingProfiles[0].Container, 'ts');

var noTransport = createApp('HbbTV/1.2.1', [capability('MP4_AVC_HD_25_HEAAC')]);
noTransport.currentVideo = longItem;
noTransport.currentMediaSourceId = 'source';
noTransport.currentPlayMethod = 'Transcode';
assert.strictEqual(noTransport.retryAlternativeContainerPlayback(false), false);

var codecPairs = createApp('HbbTV/1.2.1', [
    capability('TS_AVC_HD_25_HEAAC TS_MPEG2_HD_25_E-AC3')
]);
codecPairs.playVideo(item);
var tsTargets = codecPairs.pending.body.DeviceProfile.TranscodingProfiles;
assert.strictEqual(tsTargets.length, 2);
assert.strictEqual(tsTargets[0].VideoCodec + '/' + tsTargets[0].AudioCodec, 'h264/aac');
assert.strictEqual(tsTargets[1].VideoCodec + '/' + tsTargets[1].AudioCodec, 'mpeg2video/eac3');
respondPlayback(codecPairs, {
    PlaySessionId: 'session',
    MediaSources: [{
        Id: 'source', SupportsTranscoding: true, TranscodingUrl: '/Videos/item/stream.ts',
        MediaStreams: [{ Type: 'Video', Codec: 'mpeg2video' }, { Type: 'Audio', Codec: 'mp2' }]
    }]
});
assert.ok(codecPairs.document.getElementById('playbackInfo').textContent.indexOf(
    'Requested targets: h264/aac, mpeg2video/eac3') !== -1);
var chosen = {
    TranscodingUrl: '/Videos/item/stream.ts?VideoCodec=mpeg2video&AudioCodec=eac3',
    MediaStreams: [{ Type: 'Video', Codec: 'mpeg2video' }, { Type: 'Audio', Codec: 'mp2' }]
};
assert.ok(codecPairs.describePlayback(chosen, 'Transcode', codecPairs.playbackInfoOptions).indexOf(
    'Requested target: mpeg2video/eac3 (stream copy allowed)') !== -1);
codecPairs.oipfVideo = { stop: function () {}, parentNode: { removeChild: function () {} } };
codecPairs.oipfVideo.playState = 6;
codecPairs.oipfVideo.error = 4;
codecPairs.oipfStateChanged();
assert.ok(codecPairs.message.indexOf('Retrying with MP4') !== -1);
assert.strictEqual(codecPairs.pending.body.DeviceProfile.TranscodingProfiles[0].Container, 'mp4');
respondPlayback(codecPairs, {
    PlaySessionId: 'fallback',
    MediaSources: [{ Id: 'source', SupportsTranscoding: true, TranscodingUrl: '/Videos/item/stream.mp4' }]
});
assert.strictEqual(codecPairs.retryAlternativeContainerPlayback(false), false);
codecPairs.playVideo(item);
assert.strictEqual(codecPairs.pending.body.DeviceProfile.TranscodingProfiles[0].Container, 'ts');
assert.strictEqual(codecPairs.containerFallbackTried, false);

var directRetry = createApp('HbbTV/1.2.1', [capability('TS_AVC_HD_25_HEAAC')]);
directRetry.playVideo(item);
respondPlayback(directRetry, {
    PlaySessionId: 'session',
    MediaSources: [{ Id: 'source', SupportsDirectPlay: true, Container: 'mp4' }]
});
directRetry.oipfVideo = { stop: function () {}, parentNode: { removeChild: function () {} } };
assert.strictEqual(directRetry.retryTranscodedPlayback(false), true);
assert.strictEqual(directRetry.pending.body.DeviceProfile.TranscodingProfiles[0].Container, 'ts');
assert.strictEqual(directRetry.pending.body.AllowVideoStreamCopy, false);

var seekItem = { Id: 'seek', Name: 'Film', RunTimeTicks: 6000000000, UserData: {} };
var seeking = createApp('HbbTV/1.2.1', [capability('TS_AVC_HD_25_HEAAC')]);
var seekReports = [];
seeking.playbackReport = function (path, reportItem, position) { seekReports.push(position); };
seeking.playVideo(seekItem, true, 'ts');
respondPlayback(seeking, {
    PlaySessionId: 'original',
    MediaSources: [{ Id: 'source', SupportsTranscoding: true, TranscodingUrl: '/Videos/seek/stream.ts' }]
});
seeking.started = true;
seeking.oipfVideo = {
    playState: 1, playPosition: 45000,
    stop: function () {}, parentNode: { removeChild: function () {} }
};
assert.strictEqual(seeking.seekPlayback(75, false), true);
assert.strictEqual(seeking.pending.body.StartTimeTicks, 750000000);
assert.strictEqual(seeking.pending.body.DeviceProfile.TranscodingProfiles[0].Container, 'ts');
assert.strictEqual(seeking.pending.body.AllowVideoStreamCopy, false);
assert.strictEqual(seekReports[0], 45);
respondPlayback(seeking, {
    PlaySessionId: 'seeked',
    MediaSources: [{ Id: 'source', SupportsTranscoding: true, TranscodingUrl: '/Videos/seek/stream.ts?StartTimeTicks=750000000' }]
});
assert.strictEqual(seeking.resumeSeconds, 0);
seeking.started = true;
seeking.oipfVideo = { playState: 1, playPosition: 6000 };
assert.strictEqual(seeking.playbackPosition(), 81);

var restoredDiagnostics = createApp('HbbTV/1.2.1', null);
restoredDiagnostics.document.cookie = 'hbbtv_error_diagnostics=' +
    encodeURIComponent('native-seek-target-75-actual-0,uncaught:42:2,native-resume-rejected-42');
restoredDiagnostics.loadDiagnostics();
assert.strictEqual(restoredDiagnostics.diagnosticEvents.length, 1);
assert.strictEqual(restoredDiagnostics.diagnosticEvents[0], 'uncaught:42:2');
assert.strictEqual(decodeURIComponent(restoredDiagnostics.getCookie('hbbtv_error_diagnostics')), 'uncaught:42:2');

var pausedTransport = createApp('HbbTV/1.2.1', [capability('TS_AVC_HD_25_HEAAC')]);
pausedTransport.playbackReport = function () {};
pausedTransport.showPlayerOverlay = function () {};
pausedTransport.updateTimeline = function () {};
pausedTransport.playVideo(seekItem, false, 'ts', 10);
respondPlayback(pausedTransport, {
    PlaySessionId: 'original',
    MediaSources: [{ Id: 'source', SupportsTranscoding: true,
        TranscodingUrl: '/Videos/seek/stream.ts?StartTimeTicks=100000000' }]
});
pausedTransport.started = true;
pausedTransport.visible = true;
pausedTransport.screen = 'player';
pausedTransport.oipfVideo = {
    playState: 1, playPosition: 32000,
    play: function () { this.playState = 2; this.playPosition = 0; },
    stop: function () {}, parentNode: { removeChild: function () {} }
};
pausedTransport.handleKeyDown({ keyCode: 13, preventDefault: function () {} });
assert.strictEqual(pausedTransport.playbackPosition(), 42);
pausedTransport.seekPlayback(72, false);
assert.strictEqual(pausedTransport.playbackPosition(), 72);
pausedTransport.handleKeyDown({ keyCode: 13, preventDefault: function () {} });
assert.strictEqual(pausedTransport.pending.body.StartTimeTicks, 720000000);
assert.strictEqual(pausedTransport.pending.body.MediaSourceId, 'source');

var resumedTransport = createApp('HbbTV/1.2.1', [capability('TS_AVC_HD_25_HEAAC')]);
resumedTransport.playbackReport = function () {};
resumedTransport.showPlayerOverlay = function () {};
resumedTransport.playVideo(seekItem);
respondPlayback(resumedTransport, {
    PlaySessionId: 'original',
    MediaSources: [{ Id: 'source', SupportsTranscoding: true, TranscodingUrl: '/Videos/seek/stream.ts' }]
});
resumedTransport.started = true;
resumedTransport.visible = true;
resumedTransport.screen = 'player';
resumedTransport.oipfVideo = {
    playState: 1, playPosition: 42000,
    play: function () { this.playState = 2; this.playPosition = 0; },
    stop: function () {}, parentNode: { removeChild: function () {} }
};
resumedTransport.handleKeyDown({ keyCode: 13, preventDefault: function () {} });
resumedTransport.handleKeyDown({ keyCode: 13, preventDefault: function () {} });
assert.strictEqual(resumedTransport.pending.body.StartTimeTicks, 420000000);
assert.strictEqual(resumedTransport.pending.body.MediaSourceId, 'source');

var directSeek = createApp('HbbTV/1.2.1', null);
directSeek.currentVideo = seekItem;
directSeek.currentPlayMethod = 'DirectPlay';
directSeek.started = true;
directSeek.oipfVideo = { playState: 1, playPosition: 10000, seek: function (ms) { directSeek.seekTarget = ms; } };
assert.strictEqual(directSeek.seekPlayback(40, false), true);
assert.strictEqual(directSeek.seekTarget, 40000);

var paused = createApp('HbbTV/1.2.1', null);
paused.playbackReport = function () {};
paused.showPlayerOverlay = function () {};
paused.updateTimeline = function () {};
paused.playVideo(seekItem);
respondPlayback(paused, {
    PlaySessionId: 'original',
    MediaSources: [{ Id: 'source', SupportsTranscoding: true, TranscodingUrl: '/Videos/seek/stream.mp4' }]
});
paused.started = true;
paused.visible = true;
paused.screen = 'player';
paused.oipfVideo = {
    playState: 1, playPosition: 42000,
    play: function () { this.playState = 2; this.playPosition = 0; },
    stop: function () {}, parentNode: { removeChild: function () {} }
};
paused.handleKeyDown({ keyCode: 13, preventDefault: function () {} });
assert.strictEqual(paused.playbackPosition(), 42);
paused.seekPlayback(72, false);
assert.strictEqual(paused.playbackPosition(), 72);
paused.oipfVideo.playState = 0;
assert.strictEqual(paused.playbackPosition(), 72);
paused.handleKeyDown({ keyCode: 13, preventDefault: function () {} });
assert.strictEqual(paused.pending.body.StartTimeTicks, 720000000);
respondPlayback(paused, {
    PlaySessionId: 'resumed',
    MediaSources: [{ Id: 'source', SupportsTranscoding: true, TranscodingUrl: '/Videos/seek/stream.mp4?StartTimeTicks=720000000' }]
});
assert.strictEqual(paused.playbackStreamOffset, 72);

var htmlStream = createApp('HbbTV/1.3.1', null, function () { return ''; });
htmlStream.playbackReport = function () {};
htmlStream.showPlayerOverlay = function () {};
htmlStream.updateTimeline = function () {};
var htmlVideo = htmlStream.document.getElementById('video');
htmlVideo.paused = false;
htmlVideo.currentTime = 5;
htmlVideo.pause = function () { this.paused = true; this.currentTime = 0; };
htmlVideo.removeAttribute = function () {};
htmlVideo.load = function () {};
htmlStream.playVideo(seekItem, false, 'mp4', 10);
respondPlayback(htmlStream, {
    PlaySessionId: 'original',
    MediaSources: [{ Id: 'source', SupportsTranscoding: true, TranscodingUrl: '/Videos/seek/stream.mp4?StartTimeTicks=100000000' }]
});
htmlStream.started = true;
assert.strictEqual(htmlStream.playbackPosition(), 15);
assert.strictEqual(htmlStream.seekPlayback(45, false), true);
assert.strictEqual(htmlStream.pending.body.StartTimeTicks, 450000000);
respondPlayback(htmlStream, {
    PlaySessionId: 'seeked',
    MediaSources: [{ Id: 'source', SupportsTranscoding: true, TranscodingUrl: '/Videos/seek/stream.mp4?StartTimeTicks=450000000' }]
});
htmlStream.started = true;
htmlVideo.paused = false;
htmlVideo.currentTime = 2;
htmlStream.visible = true;
htmlStream.screen = 'player';
htmlStream.handleKeyDown({ keyCode: 13, preventDefault: function () {} });
assert.strictEqual(htmlStream.playbackPosition(), 47);
htmlStream.handleKeyDown({ keyCode: 13, preventDefault: function () {} });
assert.strictEqual(htmlStream.pending.body.StartTimeTicks, 470000000);

var unsupportedSeek = createApp('HbbTV/1.2.1', null);
unsupportedSeek.playVideo(seekItem, false, 'mp4', 30);
respondPlayback(unsupportedSeek, {
    PlaySessionId: 'session',
    MediaSources: [{ Id: 'source', SupportsTranscoding: true, TranscodingUrl: '/Videos/seek/stream.mp4' }]
});
assert.strictEqual(unsupportedSeek.played, undefined);
assert.ok(unsupportedSeek.message.indexOf('requested position') !== -1);

var playbackStatus = createApp('HbbTV/1.2.1', null);
playbackStatus.playVideo(seekItem);
respondPlayback(playbackStatus, {
    PlaySessionId: 'session',
    MediaSources: [{
        Id: 'source', SupportsTranscoding: true, TranscodingUrl: '/Videos/seek/stream.mp4',
        MediaStreams: [{ Type: 'Video', Codec: 'h264' }, { Type: 'Audio', Codec: 'mp3' }]
    }]
});
function statusResponse(videoDirect, audioDirect) {
    playbackStatus.pending.done(null, [{
        DeviceId: playbackStatus.deviceId, NowPlayingItem: { Id: 'seek' },
        TranscodingInfo: { IsVideoDirect: videoDirect, IsAudioDirect: audioDirect }
    }]);
}
playbackStatus.refreshStreamStatus();
statusResponse(true, false);
assert.strictEqual(playbackStatus.element('playerFormat').textContent,
    'H264\nSource: MP3\nJellyfin: unconfirmed (encode)');
playbackStatus.playbackInfoSource.MediaStreams[0].AverageFrameRate = 23.976024;
playbackStatus.refreshStreamStatus();
playbackStatus.pending.done(null, [{
    DeviceId: playbackStatus.deviceId, NowPlayingItem: { Id: 'seek' },
    TranscodingInfo: { IsVideoDirect: false, IsAudioDirect: false, Width: 1280, Height: 720,
        VideoCodec: 'h264', AudioCodec: 'aac', AudioChannels: 2, Framerate: 183 }
}]);
assert.strictEqual(playbackStatus.element('playerFormat').textContent,
    '1280x720  |  23.976 fps src  |  H264\nSource: MP3\nJellyfin: AAC 2 ch (encode)');
playbackStatus.refreshStreamStatus();
playbackStatus.pending.done(null, [{
    DeviceId: playbackStatus.deviceId, NowPlayingItem: { Id: 'seek' }, PlayState: { PlaySessionId: 'old' },
    TranscodingInfo: { AudioCodec: 'ac3', AudioChannels: 6 }
}]);
assert.ok(/Jellyfin: unconfirmed/.test(playbackStatus.element('playerFormat').textContent));
playbackStatus.refreshStreamStatus();
statusResponse(true, false);
assert.ok(playbackStatus.document.getElementById('playbackInfo').textContent.indexOf('Transcoding audio') === 0);
playbackStatus.refreshStreamStatus();
statusResponse(true, true);
assert.ok(playbackStatus.document.getElementById('playbackInfo').textContent.indexOf('Remux (no transcoding)') === 0);
playbackStatus.refreshStreamStatus();
playbackStatus.pending.done('HTTP 403', null);
assert.ok(playbackStatus.document.getElementById('playbackInfo').textContent.indexOf('status unavailable') !== -1);
var statusTimer = playbackStatus.playbackStatusTimer;
playbackStatus.timers[statusTimer]();
statusResponse(false, false);
assert.ok(playbackStatus.document.getElementById('playbackInfo').textContent.indexOf('Transcoding video and audio') === 0);
playbackStatus.refreshStreamStatus();
var olderStatus = playbackStatus.pending;
playbackStatus.refreshStreamStatus();
statusResponse(true, true);
olderStatus.done(null, [{
    DeviceId: playbackStatus.deviceId, NowPlayingItem: { Id: 'seek' },
    TranscodingInfo: { IsVideoDirect: false, IsAudioDirect: false }
}]);
assert.ok(playbackStatus.document.getElementById('playbackInfo').textContent.indexOf('Remux (no transcoding)') === 0);

var ended = createApp('HbbTV/1.2.1', null);
ended.currentVideo = longItem;
ended.currentPlayMethod = 'Transcode';
ended.started = true;
ended.playbackStartedAt = Date.now();
ended.oipfVideo = { playPosition: 500 };
ended.stopVideo = function (notice) { ended.notice = notice; };
ended.videoEnded();
assert.ok(ended.notice.indexOf('stopped unexpectedly') !== -1);
ended.notice = 'not called';
ended.playbackSeeked = true;
ended.videoEnded();
assert.strictEqual(ended.notice, undefined);

var stopped = createApp('HbbTV/1.3.1', null, function () { return ''; });
stopped.currentVideo = item;
stopped.document.getElementById('video').pause = function () {};
stopped.document.getElementById('video').removeAttribute = function () {};
stopped.document.getElementById('video').load = function () {};
stopped.document.getElementById('playbackInfo').textContent = 'Direct play | Source video: h264';
stopped.stopVideo('Playback stopped unexpectedly.');
assert.strictEqual(stopped.message, 'Playback stopped unexpectedly. Direct play | Source video: h264');
assert.strictEqual(stopped.pending, undefined);

var loading = createApp('HbbTV/1.2.1', null);
loading.currentVideo = longItem;
loading.screen = 'player';
loading.monitorPlaybackLoading();
var timer = loading.playbackLoadTimer;
loading.timers[timer]();
assert.ok(loading.message.indexOf('Still loading') !== -1);
loading.message = '';
loading.monitorPlaybackLoading();
timer = loading.playbackLoadTimer;
loading.playbackGeneration++;
loading.timers[timer]();
assert.strictEqual(loading.message, '');
loading.monitorPlaybackLoading();
timer = loading.playbackLoadTimer;
loading.clearPlaybackLoadingTimer();
assert.strictEqual(loading.timers[timer], undefined);

var unsafe = createApp('HbbTV/1.3.1', null, function () { return ''; });
unsafe.playVideo(item);
respondPlayback(unsafe, {
    PlaySessionId: 'session',
    MediaSources: [{ Id: 'source', SupportsTranscoding: true, TranscodingUrl: '//other.example/stream' }]
});
assert.strictEqual(unsafe.played, undefined);
assert.ok(unsafe.message.indexOf('unsupported playback URL') !== -1);

var subtitles = createApp('HbbTV/1.3.1', null, function () { return ''; });
subtitles.playVideo(item);
respondPlayback(subtitles, {
    PlaySessionId: 'session',
    MediaSources: [{
        Id: 'source', SupportsTranscoding: true,
        TranscodingUrl: '/Videos/item/stream.mp4?SubtitleMethod=Encode&SubtitleStreamIndex=5'
    }]
});
assert.strictEqual(subtitles.played, undefined);
assert.ok(subtitles.message.indexOf('subtitles being disabled') !== -1);

var disabledSubtitle = createApp('HbbTV/1.3.1', null, function () { return ''; });
disabledSubtitle.playVideo(item);
disabledSubtitle.pending.done(null, {
    PlaySessionId: 'initial',
    MediaSources: [{ Id: 'source' }]
});
assert.strictEqual(disabledSubtitle.pending.body.SubtitleStreamIndex, -1);
disabledSubtitle.pending.done(null, {
    PlaySessionId: 'without-subtitles',
    MediaSources: [{ Id: 'source', SupportsDirectPlay: true, Container: 'mp4' }]
});
assert.strictEqual(disabledSubtitle.currentPlayMethod, 'DirectPlay');
assert.ok(disabledSubtitle.played);

var selectedSource = createApp('HbbTV/1.3.1', null, function () { return ''; });
selectedSource.playVideo(item);
selectedSource.pending.done(null, {
    PlaySessionId: 'initial',
    MediaSources: [{ Id: 'selected', SupportsTranscoding: true, TranscodingUrl: '/Videos/item/stream.mp4' }]
});
selectedSource.pending.done(null, {
    PlaySessionId: 'selected-session',
    MediaSources: [
        { Id: 'other', SupportsDirectPlay: true, Container: 'mp4' },
        { Id: 'selected', SupportsTranscoding: true, TranscodingUrl: '/Videos/item/stream.mp4' }
    ]
});
assert.strictEqual(selectedSource.currentMediaSourceId, 'selected');
assert.strictEqual(selectedSource.currentPlayMethod, 'Transcode');

var cancelled = createApp('HbbTV/1.3.1', null, function () { return ''; });
cancelled.playVideo(item);
cancelled.playbackGeneration++;
cancelled.pending.done(null, {
    PlaySessionId: 'session',
    MediaSources: [{ Id: 'source', SupportsDirectPlay: true, Container: 'mp4' }]
});
assert.strictEqual(cancelled.played, undefined);

function picker(index, native) {
    var app = createApp('HbbTV/1.2.1', null);
    app.document.createElement = function () { return {}; };
    app.showScreen = function (name) { app.screen = name; };
    app.visible = true;
    app.items = [{ Id: 'movie', Name: 'Test', Type: 'Movie' }];
    app.key = function (code) {
        app.handleKeyDown({ keyCode: code, preventDefault: function () {} });
    };
    app.openManualProfiles(app.items[0]);
    assert.strictEqual(app.screen, 'profiles');
    assert.strictEqual(app.pending, undefined);
    assert.strictEqual(app.playbackChoices.length, 10);
    assert.ok(!app.playbackChoices.some(function (choice) { return /HLS/i.test(choice.label); }));
    for (var i = 0; i < index; i++) {
        app.key(40);
    }
    if (native) {
        app.key(39);
    }
    return app;
}

var cancel = picker(5, true);
cancel.key(461);
cancel.key(461);
assert.strictEqual(cancel.screen, 'browser');
cancel.key(415);
assert.strictEqual(cancel.screen, 'player');
assert.strictEqual(cancel.pending.body.DeviceProfile.TranscodingProfiles[0].Container, 'ts');
assert.strictEqual(cancel.pending.body.EnableDirectPlay, true);
assert.strictEqual(cancel.pending.body.EnableTranscoding, true);
assert.strictEqual(cancel.nativeControls, false);

var original = picker(1);
original.key(13);
assert.strictEqual(original.pending.body.EnableTranscoding, false);
assert.strictEqual(original.pending.body.EnableDirectStream, false);
respondPlayback(original, { PlaySessionId: 'session', MediaSources: [
    { Id: 'source', SupportsTranscoding: true, TranscodingUrl: '/stream.mp4' }
] });
assert.strictEqual(original.played, undefined);
assert.ok(/Direct play unavailable/.test(original.message));

[2, 3, 4, 5, 6, 7].forEach(function (index) {
    var test = picker(index, index === 5);
    test.key(13);
    var options = test.pending.body;
    var target = options.DeviceProfile.TranscodingProfiles[0];
    var ts = index >= 5;
    var both = index === 4 || index === 7;
    var copyAudio = index === 2 || index === 5;
    assert.strictEqual(options.EnableDirectPlay, false);
    assert.strictEqual(options.AllowVideoStreamCopy, !both);
    assert.strictEqual(options.AllowAudioStreamCopy, copyAudio);
    assert.strictEqual(options.EnableDirectStream, copyAudio);
    assert.strictEqual(target.Container, ts ? 'ts' : 'mp4');
    assert.strictEqual(target.VideoCodec, ts && !both ? 'h264,mpeg2video' : 'h264');
    assert.strictEqual(target.AudioCodec, copyAudio ? (ts ? 'aac,ac3,eac3,mp2' : 'aac,ac3,eac3') : 'aac');
    respondPlayback(test, { PlaySessionId: 'session', MediaSources: [
        { Id: 'source', SupportsDirectPlay: true, SupportsTranscoding: true,
            TranscodingUrl: '/stream.' + target.Container }
    ] });
    assert.strictEqual(test.played.mime, ts ? 'video/mpeg' : 'video/mp4');
    assert.strictEqual(test.retryAlternativeContainerPlayback(), false);
    assert.strictEqual(test.restartForControls(), index !== 5);
    if (index === 5) {
        test.started = true;
        test.oipfVideo = { playState: 1, playTime: 120000, seek: function (ms) {
            assert.strictEqual(ms, 30000);
            return true;
        } };
        assert.strictEqual(test.seekPlayback(30), true);
    }
});
var diagnostics = picker(0);
diagnostics.document.getElementById('capabilities').xmlCapabilities = {
    getElementsByTagName: function (group) {
        return group === 'video_profile' ? [{ getAttribute: function () { return 'MP4_AVC_HD_25_HEAAC'; },
            attributes: [{ name: 'transport', value: 'dash' }] }] : [];
    }
};
diagnostics.key(38);
diagnostics.key(13);
assert.ok(diagnostics.receiverLines.join('\n').indexOf('transport=dash') >= 0);
diagnostics.key(39);
assert.strictEqual(diagnostics.receiverPage, 1);
diagnostics.key(461);
assert.strictEqual(diagnostics.receiverLines, null);
assert.strictEqual(diagnostics.pending, undefined);

function mockVideo(app) {
    var video = app.document.getElementById('video');
    video.pause = video.load = video.removeAttribute = function () {};
    return video;
}
var logged = picker(0);
var records = [];
var responseCode = 204;
logged.XMLHttpRequest = function () {
    this.open = function (method, url, async) {
        assert.strictEqual(method, 'POST');
        assert.strictEqual(url, '/playback-log.php');
        assert.strictEqual(async, true);
    };
    this.setRequestHeader = function (name, value) {
        assert.strictEqual(name, 'Content-Type');
        assert.strictEqual(value, 'application/json');
    };
    this.send = function (body) {
        records.push(JSON.parse(body));
        this.status = responseCode;
        this.readyState = 4;
        this.onreadystatechange();
    };
};
logged.playbackLog('disabled');
assert.strictEqual(records.length, 0);
logged.key(38);
logged.key(13);
logged.key(13);
assert.strictEqual(logged.logState, 'on');
logged.key(461);
logged.key(13);
respondPlayback(logged, { PlaySessionId: 'playback-123', MediaSources: [{
    Id: 'media-1', SupportsTranscoding: true,
    TranscodingUrl: '/movie.mp4?ApiKey=test-token&VideoCodec=h264&AudioCodec=aac&TranscodeReasons=AudioCodecNotSupported',
    MediaStreams: [{ Type: 'Video', Codec: 'h264' }, { Type: 'Audio', Codec: 'mp2' }]
}] });
assert.strictEqual(records[2].item, 'movie');
assert.strictEqual(records[2].source, 'media-1');
assert.strictEqual(records[1].playSessionId, undefined);
assert.strictEqual(records[2].playSessionId, 'playback-123');
assert.strictEqual(records[2].deviceId, logged.deviceId);
assert.strictEqual(records[2].audio, 'mp2');
assert.strictEqual(records[2].targetAudio, 'aac');
assert.strictEqual(records[2].reasons, 'AudioCodecNotSupported');
assert.ok(!/test-token|ApiKey|movie\.mp4/.test(JSON.stringify(records)));
for (var poll = 0; poll < 2; poll++) {
    logged.refreshStreamStatus();
    logged.pending.done(null, [{ DeviceId: logged.deviceId, NowPlayingItem: { Id: 'movie' },
        TranscodingInfo: { IsVideoDirect: true, IsAudioDirect: false } }]);
}
assert.strictEqual(records.length, 4);
assert.strictEqual(records[3].detail, 'Transcoding audio');
logged.oipfVideo = { playState: 6, error: 6 };
logged.oipfStateChanged();
assert.strictEqual(records[4].detail, 'OIPF 6: Position unavailable');
responseCode = 503;
logged.playbackLog('playing');
assert.strictEqual(logged.logState, 'failed HTTP 503');
logged.playbackLog('stop');
assert.strictEqual(records.length, 6);

function sequenceApp() {
    var app = picker(0);
    mockVideo(app);
    app.items[0].UserData = { PlaybackPositionTicks: 500000000 };
    app.XMLHttpRequest = logged.XMLHttpRequest;
    app.key(38);
    app.key(38);
    assert.ok(app.playbackChoices[app.profileIndex].sequence);
    app.key(13);
    return app;
}

function tickStep(app, delay) {
    var timer = app.testRun.timer;
    var callback = app.timers[timer];
    assert.strictEqual(callback.delay, delay);
    delete app.timers[timer];
    callback();
}

responseCode = 204;
records = [];
var sequence = sequenceApp();
assert.strictEqual(sequence.logState, 'on');
for (var step = 0; step < 8; step++) {
    assert.strictEqual(sequence.profileIndex, step);
    assert.strictEqual(sequence.playbackRequestedStart, 0);
    assert.strictEqual(sequence.pending.body.StartTimeTicks, undefined);
    if (step === 1) {
        sequence.pending.done('HTTP 404');
    } else if (step === 2) {
        tickStep(sequence, 35000);
    } else if (step === 3) {
        sequence.key(39);
    } else {
        var format = sequence.playbackChoices[step].container;
        respondPlayback(sequence, { PlaySessionId: 'test-' + step, MediaSources: [{
            Id: 'source', SupportsDirectPlay: step === 0, SupportsTranscoding: true,
            Container: 'mp4', TranscodingContainer: format,
            TranscodingUrl: '/movie.' + format
        }] });
        sequence.videoPlaying();
        if (step === 0) {
            sequence.key(13);
        } else if (step === 4) {
            sequence.sampleClock(1.9, 0);
            sequence.sampleClock(0.1, 500);
            sequence.sampleClock(0.1, 3500);
            sequence.sampleClock(0.1, 5500);
            sequence.sampleClock(0.1, 6000);
        } else if (step === 5) {
            sequence.key(38);
            sequence.pending.done(null, [{ DeviceId: sequence.deviceId, PlayState: { PlaySessionId: 'test-5' },
                TranscodingInfo: { IsVideoDirect: true, IsAudioDirect: true, VideoCodec: 'h264',
                    AudioCodec: 'aac', Width: 698, Height: 558, Bitrate: 2000000 } }]);
        } else if (step === 6) {
            sequence.key(40);
        }
        tickStep(sequence, 15000);
        if (step > 0) {
            assert.strictEqual(sequence.pending.method, 'DELETE');
            assert.ok(sequence.pending.url.indexOf('playSessionId=test-' + step) !== -1);
        }
    }
    assert.strictEqual(sequence.currentVideo, null);
    assert.strictEqual(sequence.reportQueue.length, 0);
    if (step < 7) {
        tickStep(sequence, 1000);
    }
}
assert.strictEqual(sequence.testRun, null);
assert.strictEqual(sequence.logState, 'off');
assert.strictEqual(sequence.testSummary.length, 8);
assert.ok(/Picture and sound/.test(sequence.testSummary[0]));
assert.ok(/Error/.test(sequence.testSummary[1]));
assert.ok(/Start timeout/.test(sequence.testSummary[2]));
assert.ok(/Skipped/.test(sequence.testSummary[3]));
assert.ok(/Clock stalled/.test(sequence.testSummary[4]));
assert.ok(/Black/.test(sequence.testSummary[5]));
assert.ok(/Silent/.test(sequence.testSummary[6]));
assert.ok(/Unrated/.test(sequence.testSummary[7]));
assert.strictEqual(sequence.element('playerHelp').textContent, 'Normal controls');
['jump', 'stall', 'position', 'output'].forEach(function (event) {
    assert.strictEqual(records.filter(function (r) { return r.event === event; }).length, 1);
});
assert.ok(records.some(function (r) { return r.detail === 'Video/audio/width/height/bps: h264/aac/698/558/2000000'; }));
assert.strictEqual(records.filter(function (r) { return r.event === 'test-result'; }).length, 8);
sequence.key(461);
assert.strictEqual(sequence.testSummary, null);
var aborted = sequenceApp();
var late = aborted.pending;
var timeoutId = aborted.testRun.timer;
aborted.key(461);
assert.strictEqual(aborted.timers[timeoutId], undefined);
late.done(null, { PlaySessionId: 'late', MediaSources: [{ Id: 'late', SupportsDirectPlay: true }] });
assert.strictEqual(aborted.pending, late);
assert.strictEqual(aborted.testRun, null);
assert.strictEqual(aborted.played, undefined);
function homeComparison() {
    var app = picker(0);
    mockVideo(app);
    app.XMLHttpRequest = logged.XMLHttpRequest;
    app.key(461);
    app.key(461);
    app.key(405);
    app.key(13);
    assert.strictEqual(app.pending.method, 'GET');
    assert.ok(app.pending.url.indexOf('&Ids=' + app.comparisonIds.join(',')) !== -1);
    return app;
}

var home = homeComparison();
var reversedMovies = home.comparisonIds.map(function (id, index) {
    return { Id: id, MediaType: 'Video', Name: 'Movie ' + index };
}).reverse();
home.pending.done(null, { Items: reversedMovies });
home.key(405);
home.key(13);
for (var testIndex = 0; testIndex < 24; testIndex++) {
    assert.strictEqual(home.currentVideo.Id, home.comparisonIds[Math.floor(testIndex / 8)]);
    assert.strictEqual(home.profileIndex, testIndex % 8);
    assert.strictEqual(home.playbackRequestedStart, 0);
    home.pending.done('HTTP 404');
    if (testIndex < 23) {
        tickStep(home, 1000);
    }
}
assert.strictEqual(home.testSummary.length, 24);
assert.strictEqual(home.element('profileTitle').textContent, 'Movie 0');
home.key(39);
assert.strictEqual(home.element('profileTitle').textContent, 'Movie 1');
home.key(461);
home.key(461);
assert.strictEqual(home.screen, 'browser');
assert.strictEqual(home.comparison, null);
home.currentFolder = 'inside';
home.openFilters = function () { home.filterOpened = true; };
home.key(405);
assert.strictEqual(home.filterOpened, true);

var resumeBatch = homeComparison();
resumeBatch.pending.done(null, { Items: reversedMovies });
resumeBatch.key(405);
resumeBatch.key(38);
for (var arrow = 0; arrow < 4; arrow++) {
    resumeBatch.key(39);
}
resumeBatch.key(13);
assert.strictEqual(resumeBatch.currentVideo.Id, resumeBatch.comparisonIds[2]);
assert.strictEqual(resumeBatch.testRun.step, '21/24 M3 P5');
resumeBatch.key(461);
assert.strictEqual(resumeBatch.testRun, null);
assert.strictEqual(resumeBatch.testSummary.length, 1);
var unavailable = homeComparison();
unavailable.pending.done(null, { Items: reversedMovies.slice(1) });
unavailable.key(13);
assert.ok(/movie 3 is unavailable/.test(unavailable.message));
assert.strictEqual(unavailable.testRun, null);
var cancelledLookup = homeComparison();
cancelledLookup.key(461);
cancelledLookup.key(461);
cancelledLookup.pending.done(null, { Items: reversedMovies });
assert.strictEqual(cancelledLookup.screen, 'browser');
assert.strictEqual(cancelledLookup.comparison, null);
function focusRun(agent) {
    var app = homeComparison();
    app.navigator.userAgent = 'HbbTV/1.2.1 (' + agent + ')';
    app.pending.done(null, { Items: reversedMovies });
    app.key(13);
    return app;
}

function simulateControls(mode) {
    var app = focusRun('VIERA');
    respondPlayback(app, { PlaySessionId: 'ts-player', MediaSources: [{
        Id: 'ts', SupportsTranscoding: true, TranscodingUrl: '/stream.ts', TranscodingContainer: 'ts'
    }] });
    assert.strictEqual(app.restartForControls(), false);
    assert.strictEqual(app.retryAlternativeContainerPlayback(), false);
    var calls = [];
    var player = {
        playState: 1, playPosition: 0, playTime: 120000,
        play: function (speed) {
            calls.push('speed ' + speed);
            player.playState = speed ? 1 : 2;
            if (mode === 'reset' && speed) {
                player.playPosition = 0;
            }
            app.oipfStateChanged();
            return true;
        },
        seek: function (ms) {
            calls.push('seek ' + ms);
            if (mode === 'works' || mode === 'reset') {
                player.playPosition = ms;
            }
            return mode !== 'reject';
        },
        parentNode: { removeChild: function () {} }
    };
    app.oipfVideo = player;
    app.videoPlaying();
    for (var tick = 0; app.currentVideo && tick < 50; tick++) {
        var timer = app.timers[app.testRun.timer];
        if (player.playState === 1) {
            player.playPosition += timer.delay;
        }
        tickStep(app, timer.delay);
    }
    assert.strictEqual(app.currentVideo, null);
    assert.strictEqual(app.testRun.results.length, 1);
    assert.strictEqual(app.reportQueue.length, 0);
    assert.deepStrictEqual(calls.slice(0, 2), ['speed 0', 'speed 1']);
    if (mode === 'works') {
        assert.deepStrictEqual(calls.slice(2), ['seek 40000', 'seek 5000']);
    }
    return app.testRun.results[0];
}
var working = simulateControls('works');
assert.ok(/Pause: held.*Resume: clock OK/.test(working));
assert.ok(/Forward: clock OK.*Back: clock OK/.test(working));
assert.ok(/Forward: rejected/.test(simulateControls('reject')));
assert.ok(/Forward: not verified/.test(simulateControls('ignore')));
assert.ok(/Resume: not verified/.test(simulateControls('reset')));

['DIGA', 'VIERA'].forEach(function (agent) {
    var app = focusRun(agent);
    for (var n = 0; n < 9; n++) {
        var opts = app.pending.body;
        var target = opts.DeviceProfile.TranscodingProfiles[0];
        assert.strictEqual(app.currentVideo.Id, app.comparisonIds[Math.floor(n / 3)]);
        assert.strictEqual(opts.EnableDirectPlay, n % 3 === 0);
        assert.strictEqual(target.Protocol, 'http');
        assert.strictEqual(target.Container, 'ts');
        assert.strictEqual(opts.AllowVideoStreamCopy, n % 3 !== 2);
        assert.strictEqual(opts.AllowAudioStreamCopy, opts.AllowVideoStreamCopy);
        if (opts.AllowVideoStreamCopy) {
            assert.ok(target.AudioCodec.indexOf('mp2') !== -1);
        }
        if (n === 6) {
            respondPlayback(app, { PlaySessionId: 'original', MediaSources: [
                { Id: 'original', Container: 'mp4', SupportsDirectPlay: true }
            ] });
            assert.strictEqual(app.currentPlayMethod, 'DirectPlay');
            assert.ok(app.played.url.indexOf('Static=true') !== -1);
            app.videoPlaying();
            var pendingPause = app.timers[app.testRun.timer];
            app.key(39);
            pendingPause();
            assert.strictEqual(app.testRun.results.length, 7);
        } else {
            app.pending.done('HTTP 404');
        }
        if (n !== 8) {
            tickStep(app, 1000);
        }
    }
    assert.strictEqual(app.testSummary.length, 9);
    assert.strictEqual(app.testRun, null);
    app.currentPlayMethod = 'Transcode';
    assert.strictEqual(app.restartForControls(), true);
});
var tools = picker(0);
tools.manualVideo = null;
tools.screen = 'browser';
tools.lastVideo = tools.items[0];
tools.key(405);
tools.pending.done(null, { Items: reversedMovies });
assert.strictEqual(tools.diagnosticPage.rows.length, 8);
assert.strictEqual(tools.diagnosticPage.rows[4].item.Id, 'movie');
assert.strictEqual(tools.diagnosticPage.rows[5].item.Id, tools.comparisonIds[0]);
var input = tools.element('testTitle');
var button = tools.element('testSearch');
input.focus = button.focus = function () { tools.document.activeElement = this; };
input.blur = button.blur = function () { tools.document.activeElement = { tagName: 'BODY' }; };
tools.key(40);
tools.key(40);
tools.key(40);
tools.key(13);
assert.strictEqual(tools.document.activeElement, input);
tools.handleKeyDown({ keyCode: 112, preventDefault: function () { assert.fail('p must type normally'); } });
input.value = ' ibi & T ';
tools.key(40);
tools.key(13);
assert.ok(tools.pending.url.indexOf('&SearchTerm=ibi%20%26%20T') !== -1);
tools.pending.done(null, { Items: reversedMovies, TotalRecordCount: 9 });
tools.key(39);
assert.ok(tools.pending.url.indexOf('&StartIndex=8') !== -1);
tools.pending.done(null, { Items: [reversedMovies[0]], TotalRecordCount: 9 });
tools.key(13);
assert.strictEqual(tools.manualVideo.Id, reversedMovies[0].Id);
tools.key(13);
assert.ok(tools.pending.url.indexOf(reversedMovies[0].Id) !== -1);
mockVideo(tools);
tools.stopVideo();
tools.key(461);
assert.strictEqual(tools.diagnosticPage.offset, 8);
tools.key(461);
assert.strictEqual(tools.document.activeElement, input);
tools.key(461);
assert.strictEqual(tools.diagnosticPage.index, 0);

function normalPlayback(direct) {
    var app = picker(0);
    app.items[0].RunTimeTicks = 9000000000;
    app.playDirect(app.selectedItem());
    respondPlayback(app, { PlaySessionId: 'normal', MediaSources: [{
        Id: 'file', SupportsDirectPlay: direct, SupportsTranscoding: true, Container: 'mp4',
        TranscodingUrl: '/stream.ts', TranscodingContainer: 'ts'
    }] });
    app.started = true;
    app.showPlayerOverlay = function () {};
    var v = mockVideo(app);
    v.currentTime = 100;
    v.paused = false;
    app.playbackReport = function () {};
    return app;
}

function returningGallery() {
    var app = normalPlayback(true);
    app.currentFolder = 'movies';
    app.items.push({ Id: 'second', Type: 'Movie' }, { Id: 'third', Type: 'Movie' });
    app.totalItems = 3;
    app.selectOnPage = function (index) { app.selected = index; };
    app.renderItems = function () {};
    app.playbackReport = function (path, item, position, paused, session, done) {
        assert.strictEqual(path, '/Sessions/Playing/Stopped');
        app.saved = done;
    };
    app.key(461);
    return app;
}

var detailPlayback = normalPlayback(true);
detailPlayback.detailPage = { item: detailPlayback.currentVideo };
var progressItem;
detailPlayback.refreshDetailProgress = function (item) { progressItem = item; };
detailPlayback.playbackReport = function (path, item, position, paused, session, done) {
    assert.strictEqual(path, '/Sessions/Playing/Stopped');
    done(null);
};
detailPlayback.key(461);
assert.strictEqual(detailPlayback.screen, 'details');
assert.strictEqual(progressItem, detailPlayback.detailPage.item);

var changedDetails = normalPlayback(true);
changedDetails.detailPage = { item: changedDetails.currentVideo };
changedDetails.playbackReport = function (path, item, position, paused, session, done) {
    changedDetails.saved = done;
};
changedDetails.key(461);
changedDetails.detailPage = { item: { Id: 'another' } };
changedDetails.refreshDetailProgress = function () {
    assert.fail('A late stop report must not refresh another detail page');
};
changedDetails.saved(null);
assert.strictEqual(changedDetails.detailPage.dirty, undefined);

var returning = returningGallery();
returning.key(39);
assert.strictEqual(returning.selected, 1);
returning.saved(null);
assert.strictEqual(returning.pending.method, 'GET');
returning.key(39);
assert.strictEqual(returning.selected, 2);
returning.pending.done(null, { Items: returning.items.slice(1), TotalRecordCount: 2 });
assert.strictEqual(returning.selected, 1);
assert.strictEqual(returning.selectedItem().Id, 'third');
var reopened = returningGallery();
reopened.saved(null);
var lateRefresh = reopened.pending;
reopened.key(39);
reopened.key(415);
lateRefresh.done(null, { Items: [], TotalRecordCount: 0 });
assert.strictEqual(reopened.screen, 'player');
assert.strictEqual(reopened.currentVideo.Id, 'second');
var leaving = returningGallery();
leaving.key(39);
leaving.key(415);
var newRequest = leaving.pending;
leaving.saved('HTTP 500');
assert.strictEqual(leaving.pending, newRequest);
assert.strictEqual(leaving.screen, 'player');

var burst = normalPlayback(true);
burst.key(39);
var firstSeek = burst.seekTimer;
burst.key(39);
burst.key(417);
burst.key(37);
assert.strictEqual(burst.timers[firstSeek], undefined);
assert.strictEqual(burst.seekPreview, 430);
assert.strictEqual(burst.playbackPosition(), 100);
assert.strictEqual(burst.timers[burst.seekTimer].delay, 500);
burst.timers[burst.seekTimer]();
assert.strictEqual(burst.playbackPosition(), 430);
burst.key(412);
burst.key(412);
assert.strictEqual(burst.seekPreview, 0);
burst.key(417);
burst.key(417);
burst.key(417);
assert.strictEqual(burst.seekPreview, 899);
var cancelledTimer = burst.seekTimer;
burst.loadFolder = function () {};
burst.key(461);
assert.strictEqual(burst.timers[cancelledTimer], undefined);

var streamJump = normalPlayback(false);
streamJump.key(38);
streamJump.key(40);
assert.strictEqual(streamJump.seekTimer, null);
streamJump.key(417);
streamJump.key(37);
assert.strictEqual(streamJump.pending.body.StartTimeTicks, undefined);
streamJump.timers[streamJump.seekTimer]();
assert.strictEqual(streamJump.pending.body.StartTimeTicks, 3700000000);
assert.strictEqual(streamJump.pending.body.MediaSourceId, 'file');
assert.strictEqual(streamJump.pending.body.AllowVideoStreamCopy, true);
assert.strictEqual(streamJump.pending.body.DeviceProfile.TranscodingProfiles[0].Container, 'ts');
[false, true].forEach(function (encode) {
    var app = normalPlayback(true);
    var initial = app.pending;
    app.key(406);
    assert.strictEqual(app.pending, initial);
    assert.strictEqual(app.transcodeMenu, null);
    app.key(405);
    assert.strictEqual(app.element('tsVideo').className, 'selected');
    assert.strictEqual(app.element('tsVideoState').textContent, 'Applied');
    app.key(39);
    assert.strictEqual(app.element('tsVideoState').textContent, 'Applied: Automatic');
    app.key(461);
    assert.strictEqual(app.element('transcodeMenu').style.display, 'none');
    assert.strictEqual(app.screen, 'player');
    app.handleKeyDown({ key: 'ColorF2Yellow', preventDefault: function () {} });
    assert.strictEqual(app.transcodeMenu.video, 0);
    app.key(encode ? 37 : 39);
    app.key(38);
    assert.strictEqual(app.element('tsAudio').className, 'selected');
    app.key(encode ? 37 : 39);
    assert.strictEqual(app.element('tsAudioState').textContent, 'Applied: Automatic');
    assert.strictEqual(app.pending, initial);
    app.key(13);
    assert.strictEqual(app.transcodeMenu, null);
    assert.strictEqual(app.pending.body.EnableDirectPlay, false);
    assert.strictEqual(app.pending.body.AllowVideoStreamCopy, !encode);
    assert.strictEqual(app.pending.body.AllowAudioStreamCopy, !encode);
    if (encode) {
        assert.strictEqual(app.pending.body.MaxAudioChannels, 2);
    }
    assert.strictEqual(app.pending.body.StartTimeTicks, 1000000000);
    assert.strictEqual(app.pending.body.DeviceProfile.TranscodingProfiles[0].Container, 'ts');
});
['ac3', 'eac3', 'aac'].forEach(function (codec, index) {
    var app = normalPlayback(true);
    app.selectedAudioIndex = 5;
    app.key(405);
    app.key(40);
    for (var i = 0; i < index + 2; i++) {
        app.key(39);
    }
    app.key(13);
    var options = app.pending.body;
    var target = options.DeviceProfile.TranscodingProfiles[0];
    assert.strictEqual(options.EnableDirectPlay, false);
    assert.strictEqual(options.EnableDirectStream, false);
    assert.strictEqual(options.AllowVideoStreamCopy, true);
    assert.strictEqual(options.AllowAudioStreamCopy, false);
    assert.strictEqual(options.AudioStreamIndex, 5);
    assert.strictEqual(options.StartTimeTicks, 1000000000);
    assert.strictEqual(options.MaxAudioChannels, 6);
    assert.strictEqual(target.Container, 'ts');
    assert.strictEqual(target.AudioCodec, codec);
    assert.strictEqual(target.MaxAudioChannels, '6');
    respondPlayback(app, { PlaySessionId: 'multi', MediaSources: [{
        Id: 'file', SupportsTranscoding: true, TranscodingContainer: 'ts',
        TranscodingUrl: '/stream.ts?AudioStreamIndex=5&StartTimeTicks=1000000000',
        MediaStreams: [{ Type: 'Audio', Index: 5, Codec: 'dts', Channels: 6 }]
    }] });
    assert.ok(/Source: DTS 6 ch\nJellyfin: unconfirmed/.test(app.element('playerFormat').textContent));
    assert.strictEqual(app.retryAlternativeContainerPlayback(true), false);
    app.started = true;
    app.refreshStreamStatus();
    app.pending.done(null, [{ DeviceId: app.deviceId, PlayState: { PlaySessionId: 'multi' },
        TranscodingInfo: { AudioCodec: codec, AudioChannels: 6, IsAudioDirect: false, IsVideoDirect: true } }]);
    assert.ok(app.element('playerFormat').textContent.indexOf('Jellyfin: ' + codec.toUpperCase() + ' 6 ch (encode)') !== -1);
    app.key(405);
    assert.strictEqual(app.transcodeMenu.audio, index + 2);
    assert.strictEqual(app.element('tsAudioState').textContent, 'Applied');
    app.key(461);
    app.seekPlayback(120, false);
    assert.strictEqual(app.pending.body.DeviceProfile.TranscodingProfiles[0].AudioCodec, codec);
    assert.strictEqual(app.sessionOutput, null);
});
var previewMenu = normalPlayback(false);
previewMenu.key(39);
var previewTimer = previewMenu.seekTimer;
previewMenu.key(405);
assert.strictEqual(previewMenu.timers[previewTimer], undefined);
previewMenu.key(37);
previewMenu.key(13);
assert.strictEqual(previewMenu.pending.body.StartTimeTicks, 1300000000);
assert.strictEqual(previewMenu.pending.body.AllowVideoStreamCopy, false);
assert.strictEqual(previewMenu.pending.body.AllowAudioStreamCopy, true);
assert.strictEqual(previewMenu.pending.body.DeviceProfile.TranscodingProfiles[0].VideoCodec, 'h264');
[0, 1, 2].forEach(function (video) {
    [0, 1, 2, 3, 4, 5].forEach(function (audio) {
        var app = normalPlayback(true);
        var initial = app.pending;
        app.key(405);
        for (var i = 0; i < video; i++) {
            app.key(39);
        }
        app.key(40);
        for (var j = 0; j < audio; j++) {
            app.key(39);
        }
        assert.strictEqual(app.pending, initial);
        app.key(13);
        if (!video && !audio) {
            assert.strictEqual(app.pending, initial);
            return;
        }
        var opts = app.pending.body;
        assert.strictEqual(opts.AllowVideoStreamCopy, video !== 2);
        assert.strictEqual(opts.AllowAudioStreamCopy, audio < 2);
        assert.strictEqual(opts.EnableDirectStream, video !== 2 && audio < 2);
        assert.strictEqual(opts.EnableDirectPlay, false);
        assert.strictEqual(opts.DeviceProfile.TranscodingProfiles[0].VideoCodec,
            video === 2 ? 'h264' : 'h264,mpeg2video');
        assert.strictEqual(opts.DeviceProfile.TranscodingProfiles[0].AudioCodec,
            ['aac,ac3,eac3,mp2', 'aac,ac3,eac3,mp2', 'ac3', 'eac3', 'aac', 'aac'][audio]);
    });
});
var dmr = picker(0);
dmr.navigator.userAgent = 'HbbTV/1.2.1 (DIGA)';
dmr.items[0].Id = dmr.comparisonIds[1];
dmr.playDirect(dmr.selectedItem());
assert.strictEqual(dmr.pending.body.EnableDirectPlay, true);
assert.strictEqual(dmr.pending.body.AllowVideoStreamCopy, true);
assert.strictEqual(dmr.pending.body.AllowAudioStreamCopy, true);
assert.strictEqual(dmr.pending.body.DeviceProfile.TranscodingProfiles[0].Container, 'ts');
[
    ['DIGA', 'dts', 6, 'eac3'],
    ['DMR-BST750', 'aac', 8, 'ac3'],
    ['DIGA', 'aac', 2, false],
    ['DIGA', 'dts', 2, 'eac3'],
    ['DMR-BST750', 'DTS-HD MA', 8, 'eac3'],
    ['DIGA', 'dca', undefined, 'eac3'],
    ['DIGA', 'ac3', 6, false],
    ['DIGA', 'eac3', 6, false],
    ['VIERA', 'dts', 6, false],
    ['VIERA', 'aac', 6, false]
].forEach(function (scenario) {
    var app = picker(0);
    app.navigator.userAgent = 'HbbTV/1.2.1 (' + scenario[0] + ')';
    app.playDirect(app.selectedItem());
    var source = { Id: 'file', SupportsDirectPlay: true, SupportsTranscoding: true,
        TranscodingUrl: '/stream.ts?AudioStreamIndex=0&AudioCodec=' + (scenario[3] || 'copy'), DefaultAudioStreamIndex: 0,
        MediaStreams: [{ Type: 'Audio', Index: 4, Codec: 'ac3', Channels: 6 },
            { Type: 'Audio', Index: 0, Codec: scenario[1], Channels: scenario[2] }] };
    var info = { PlaySessionId: 'surround', MediaSources: [source] };
    app.pending.done(null, info);
    var body = app.pending.body;
    // These mock receivers advertise no DTS, even when the server offers Direct Play.
    assert.strictEqual(body.EnableDirectPlay, !scenario[3] && scenario[1] !== 'dts');
    assert.strictEqual(body.AllowAudioStreamCopy, !scenario[3]);
    if (scenario[1] === 'dts') {
        assert.strictEqual(body.DeviceProfile.TranscodingProfiles[0].AudioCodec.indexOf('dts'), -1);
    }
    assert.strictEqual(body.AllowVideoStreamCopy, true);
    if (scenario[3]) {
        assert.strictEqual(body.AudioStreamIndex, 0);
        assert.strictEqual(body.MaxAudioChannels, 6);
        assert.strictEqual(body.DeviceProfile.TranscodingProfiles[0].AudioCodec, scenario[3]);
        assert.strictEqual(body.DeviceProfile.TranscodingProfiles[0].MaxAudioChannels, '6');
        app.pending.done(null, info);
        assert.ok(app.element('playerFormat').textContent.indexOf('Auto: ' + scenario[3].toUpperCase()) !== -1);
        assert.ok(/stream\.ts/.test(app.played.url));
    }
});

function audioApp(direct) {
    var app = normalPlayback(direct);
    app.playbackInfoSource.MediaStreams = [
        { Index: 0, Type: 'Audio', Language: 'deu', Codec: 'ac3', Channels: 6, DisplayTitle: 'German' },
        { Index: 1, Type: 'Video', Codec: 'h264' },
        { Index: 2, Type: 'Subtitle', Language: 'eng' },
        { Index: 5, Type: 'Audio', Language: 'eng', Codec: 'aac', Channels: 2, Title: 'Commentary' }
    ];
    app.playbackInfoSource.DefaultAudioStreamIndex = 0;
    return app;
}

var switchedDmr = audioApp(true);
switchedDmr.navigator.userAgent = 'HbbTV/1.2.1 (DIGA)';
switchedDmr.playbackInfoSource.MediaStreams[3].Channels = 6;
switchedDmr.element('video').audioTracks = [{ language: 'de', enabled: true }, { language: 'en', enabled: false }];
switchedDmr.key(404);
switchedDmr.key(40);
switchedDmr.key(13);
assert.strictEqual(switchedDmr.pending.body.AudioStreamIndex, 5);
assert.strictEqual(switchedDmr.pending.body.DeviceProfile.TranscodingProfiles[0].AudioCodec, 'ac3');
assert.strictEqual(switchedDmr.pending.body.StartTimeTicks, 1000000000);
respondPlayback(switchedDmr, { PlaySessionId: 'dolby', MediaSources: [{
    Id: 'file', SupportsTranscoding: true, TranscodingContainer: 'ts',
    TranscodingUrl: '/stream.ts?AudioStreamIndex=5&AudioCodec=ac3&StartTimeTicks=1000000000',
    MediaStreams: [{ Type: 'Audio', Index: 5, Codec: 'aac', Channels: 6 }]
}] });
switchedDmr.started = true;
switchedDmr.seekPlayback(130, false);
assert.strictEqual(switchedDmr.pending.body.AudioStreamIndex, 5);
assert.strictEqual(switchedDmr.pending.body.StartTimeTicks, 1300000000);
assert.strictEqual(switchedDmr.pending.body.DeviceProfile.TranscodingProfiles[0].AudioCodec, 'ac3');
assert.strictEqual(switchedDmr.pending.body.AllowVideoStreamCopy, true);
var manualDmr = audioApp(false);
manualDmr.navigator.userAgent = 'DIGA';
manualDmr.playbackInfoSource.MediaStreams[0].Codec = 'dts';
manualDmr.key(405);
manualDmr.key(40);
manualDmr.key(39);
manualDmr.key(13);
assert.strictEqual(manualDmr.pending.body.AllowAudioStreamCopy, true);
var autoDmr = audioApp(false);
autoDmr.navigator.userAgent = 'DIGA';
autoDmr.playbackInfoSource.MediaStreams[0].Codec = 'dts';
autoDmr.key(405);
autoDmr.key(37);
autoDmr.key(13);
assert.strictEqual(autoDmr.pending.body.AllowVideoStreamCopy, false);
assert.strictEqual(autoDmr.pending.body.DeviceProfile.TranscodingProfiles[0].AudioCodec, 'eac3');
var audio = audioApp(false);
var beforeAudio = audio.pending;
audio.key(404);
assert.strictEqual(audio.audioMenu.tracks.length, 2);
assert.strictEqual(audio.audioMenu.active, 0);
assert.ok(/AC3.*6 ch/.test(audio.audioLabel(audio.audioMenu.tracks[0])));
assert.ok(/Commentary/.test(audio.audioLabel(audio.audioMenu.tracks[1])));
audio.key(40);
audio.key(461);
assert.strictEqual(audio.audioMenu, null);
assert.strictEqual(audio.pending, beforeAudio);
audio.key(404);
audio.key(13);
assert.strictEqual(audio.pending, beforeAudio);
audio.element('video').paused = true;
audio.pausedStreamPosition = 47.5;
audio.handleKeyDown({ key: 'ColorF1Green', preventDefault: function () {} });
audio.key(38);
audio.key(13);
assert.strictEqual(audio.pending.body.AudioStreamIndex, 5);
assert.strictEqual(audio.pending.body.MediaSourceId, 'file');
assert.strictEqual(audio.pending.body.EnableDirectPlay, false);
assert.strictEqual(audio.pending.body.AllowVideoStreamCopy, true);
assert.strictEqual(audio.pending.body.StartTimeTicks, 475000000);
var audioSource = { Id: 'file', SupportsTranscoding: true, TranscodingContainer: 'ts',
    TranscodingUrl: '/stream.ts?AudioStreamIndex=5&StartTimeTicks=475000000' };
respondPlayback(audio, { PlaySessionId: 'changed', MediaSources: [audioSource] });
assert.ok(audio.played.url.indexOf('AudioStreamIndex=5') !== -1);
audio.started = true;
audio.element('video').paused = false;
audio.seekPlayback(110, false);
assert.strictEqual(audio.pending.body.AudioStreamIndex, 5);
assert.strictEqual(audio.pending.body.StartTimeTicks, 1100000000);
var previousUrl = audio.played.url;
audioSource.TranscodingUrl = '/stream.ts?AudioStreamIndex=0&StartTimeTicks=1100000000';
respondPlayback(audio, { PlaySessionId: 'wrong', MediaSources: [audioSource] });
assert.ok(/did not confirm/.test(audio.message));
assert.strictEqual(audio.played.url, previousUrl);
audio.playVideo({ Id: 'other', Name: 'Next film' });
assert.strictEqual(audio.pending.body.AudioStreamIndex, undefined);
assert.strictEqual(audio.selectedAudioIndex, null);

var localAudio = audioApp(true);
var nativeList = [{ language: 'en', enabled: false }, { language: 'de', enabled: true }];
localAudio.element('video').audioTracks = nativeList;
localAudio.playbackInfoSource.MediaStreams[1].Width = 1920;
localAudio.playbackInfoSource.MediaStreams[1].Height = 1080;
localAudio.playbackInfoSource.MediaStreams[1].RealFrameRate = 25;
localAudio.updatePlayerFormat();
assert.strictEqual(localAudio.element('playerFormat').textContent, '1920x1080  |  25 fps  |  H264\nDirect: AC3 6 ch');
var directRequest = localAudio.pending;
localAudio.key(404);
localAudio.key(40);
localAudio.key(13);
assert.strictEqual(localAudio.pending, directRequest);
assert.strictEqual(nativeList[0].enabled, true);
assert.strictEqual(nativeList[1].enabled, false);
assert.strictEqual(localAudio.selectedAudioIndex, 5);
assert.strictEqual(localAudio.element('playerFormat').textContent, '1920x1080  |  25 fps  |  H264\nDirect: AAC 2 ch');
localAudio.key(405);
localAudio.key(38);
localAudio.key(37);
localAudio.key(13);
assert.strictEqual(localAudio.element('playerFormat').textContent, '');
assert.strictEqual(localAudio.pending.body.AudioStreamIndex, 5);
assert.strictEqual(localAudio.pending.body.AllowAudioStreamCopy, false);

function panasonicAudio() {
    var app = audioApp(true);
    var components = [{ language: 'en' }, { language: 'ger' }];
    app.oipfVideo = {
        playState: 1, playPosition: 42300, active: components[1],
        getComponents: function (type) {
            assert.strictEqual(type, 1);
            return { length: 2, item: function (i) { return components[i]; } };
        },
        getCurrentActiveComponents: function () { return [this.active]; },
        selectComponent: function (component) { this.requested = component; },
        parentNode: { removeChild: function () {} }
    };
    app.key(404);
    app.key(40);
    app.key(13);
    return app;
}
var nativeTv = panasonicAudio();
assert.strictEqual(nativeTv.oipfVideo.requested.language, 'en');
assert.strictEqual(nativeTv.selectedAudioIndex, null);
nativeTv.oipfVideo.active = nativeTv.oipfVideo.requested;
nativeTv.oipfVideo.active.encoding = 'AC-3';
nativeTv.oipfVideo.active.audioChannels = 5;
nativeTv.timers[nativeTv.audioCheckTimer]();
assert.ok(/Player: AC-3 \| OIPF channels: 5/.test(nativeTv.element('playerFormat').textContent));
assert.strictEqual(nativeTv.selectedAudioIndex, 5);
assert.strictEqual(nativeTv.audioCheckTimer, null);
assert.strictEqual(nativeTv.currentPlayMethod, 'DirectPlay');
var ignoredSwitch = panasonicAudio();
for (var check = 0; check < 5; check++) {
    ignoredSwitch.timers[ignoredSwitch.audioCheckTimer]();
}
assert.strictEqual(ignoredSwitch.pending.body.AudioStreamIndex, 5);
assert.strictEqual(ignoredSwitch.pending.body.StartTimeTicks, 423000000);
var cancelledSwitch = panasonicAudio();
var verification = cancelledSwitch.audioCheckTimer;
cancelledSwitch.loadFolder = function () {};
cancelledSwitch.key(461);
assert.strictEqual(cancelledSwitch.timers[verification], undefined);

var duplicate = audioApp(true);
duplicate.playbackInfoSource.MediaStreams[3].Language = 'ger';
duplicate.playbackInfoSource.DefaultAudioStreamIndex = 5;
duplicate.element('video').audioTracks = [{ language: 'de', enabled: true }, { language: 'de', enabled: false }];
duplicate.key(404);
assert.strictEqual(duplicate.audioMenu.active, null);
duplicate.key(40);
duplicate.key(13);
assert.strictEqual(duplicate.pending.body.AudioStreamIndex, 0);
assert.strictEqual(duplicate.pending.body.StartTimeTicks, 1000000000);
var noAudio = normalPlayback(false);
noAudio.key(404);
assert.strictEqual(noAudio.audioMenu, null);
assert.ok(/selectable audio tracks/.test(noAudio.message));
console.log('Playback profile tests passed.');
