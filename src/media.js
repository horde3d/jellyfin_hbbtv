var playbackChoices = [
    { label: 'Automatic - device profiles and fallbacks' },
    { label: 'Direct play only - original file', direct: true },
    { label: 'MP4 - prefer copying both tracks', container: 'mp4' },
    { label: 'MP4 - prefer copying video, encode AAC stereo', container: 'mp4', encodeAudio: true },
    { label: 'MP4 - encode H.264 and AAC stereo', container: 'mp4', encodeBoth: true },
    { label: 'MPEG-TS - prefer copying both tracks', container: 'ts' },
    { label: 'MPEG-TS - prefer copying video, encode AAC stereo', container: 'ts', encodeAudio: true },
    { label: 'MPEG-TS - encode H.264 and AAC stereo', container: 'ts', encodeBoth: true },
    { label: 'Run test sequence - all Jellyfin profiles with logging', sequence: true },
    { label: 'Receiver diagnostics - OIPF, HTML5 and MediaSource', diagnostics: true }
];

var audioMenu = null;
var transcodeMenu = null;
var videoModes = ['Automatic', 'Prefer stream copy', 'Encode H.264'];
var audioModes = [
    { label: 'Automatic' },
    { label: 'Prefer stream copy' },
    { label: 'Dolby Digital (AC-3)', codec: 'ac3', channels: 6 },
    { label: 'Dolby Digital Plus (E-AC-3)', codec: 'eac3', channels: 6 },
    { label: 'AAC multichannel', codec: 'aac', channels: 6 },
    { label: 'AAC stereo', codec: 'aac', channels: 2 }
];

function supportsDts(profile, source, container, track) {
    if (!profile || !source || !/^(dts|dca)$/i.test(track.Codec) || /hd|xll|xbr|dts:x/i.test(track.Profile || '')) {
        return false;
    }
    var video = sourceCodecs(source, 'Video').toLowerCase();
    var format = (container || '').toLowerCase().split(',')[0];
    var profiles = profile.DirectPlayProfiles;
    for (var i = 0; i < profiles.length; i++) {
        var entry = profiles[i];
        if (entry.AudioCodec === 'dts' && entry.VideoCodec === video &&
                entry.Container.split(',').indexOf(format) !== -1) {
            return true;
        }
    }
    return false;
}

function automaticDolbyCodec(choice, track) {
    if (choice.audioMode !== 0 || !/DIGA|DMR-BST750/i.test(navigator.userAgent)) {
        return null;
    }
    if (/^(dts|dca)/i.test(track.Codec)) {
        return 'eac3';
    }
    return track.Channels > 2 && /^aac$/i.test(track.Codec) ? 'ac3' : null;
}

function preferredChoice() {
    return transcodeChoice(0, 0);
}

function transcodeChoice(video, audio) {
    var mode = audioModes[audio];
    var automatic = video === 0 && audio === 0;
    return {
        label: automatic ? 'Original or TS copy' : 'TS ' + videoModes[video] + ' / ' + mode.label,
        container: 'ts', preferOriginal: automatic, videoMode: video, audioMode: audio,
        encodeVideo: video === 2, encodeAudio: !!mode.codec,
        audioTest: mode.codec, audioChannels: mode.channels
    };
}

function activeChoice() {
    return normalChoice || (testRun && testRun.focused ? testRun.choice : playbackChoices[profileIndex]);
}

function usesOipfPlayer() {
    return /HbbTV\/1\.2\.1(?:\s|\(|$)/i.test(navigator.userAgent);
}

function addDirectPlayProfile(profiles, container, videoCodec, audioCodec) {
    for (var i = 0; i < profiles.length; i++) {
        if (profiles[i].Container === container && profiles[i].VideoCodec === videoCodec &&
                profiles[i].AudioCodec === audioCodec) {
            return;
        }
    }
    profiles.push({ Type: 'Video', Container: container, VideoCodec: videoCodec, AudioCodec: audioCodec });
}

function detectHtmlDts(video, profiles, mime, container, videoType, codec) {
    var prefix = mime + '; codecs="' + videoType + ', ';
    try {
        // Some TV browsers answer solely on the container, ignoring the codecs.
        if (video.canPlayType(prefix + 'dtsc"') === 'probably' &&
                !video.canPlayType(prefix + 'unknown"')) {
            addDirectPlayProfile(profiles, container, codec, 'dts');
        }
    } catch (error) {
        reportException('probe-html-dts');
    }
}

function devicePlaybackProfile(diagnostics) {
    var profiles = [];
    var hasCapabilities = false;
    if (usesOipfPlayer()) {
        var capabilities = element('capabilities');
        var xml = null;
        try {
            xml = capabilities && capabilities.xmlCapabilities;
        } catch (error) {
            reportException('read-playback-capabilities');
        }
        if (xml && xml.getElementsByTagName) {
            var videoProfiles = xml.getElementsByTagName('video_profile');
            hasCapabilities = videoProfiles.length > 0;
            for (var i = 0; i < videoProfiles.length; i++) {
                var entry = videoProfiles[i];
                var transport = (entry.getAttribute('transport') || '').toLowerCase();
                var mediaType = (entry.getAttribute('type') || '').toLowerCase();
                if (transport && transport !== 'http-get') {
                    continue;
                }
                var names = (entry.getAttribute('name') || '').toUpperCase().split(/\s+/);
                for (var j = 0; j < names.length; j++) {
                    var match = /^(MP4|TS)_(AVC|MPEG2)_(SD|HD)_25_(HEAAC|E-AC3|AC3|DTS)$/.exec(names[j]);
                    if (match && (!mediaType || mediaType === (match[1] === 'MP4' ? 'video/mp4' : 'video/mpeg'))) {
                        if (match[1] === 'TS' && /HybridTvViewer/i.test(navigator.userAgent)) {
                            continue;
                        }
                        addDirectPlayProfile(profiles, match[1] === 'MP4' ? 'mp4' : 'ts,mpegts',
                            match[2] === 'AVC' ? 'h264' : 'mpeg2video',
                            match[4] === 'HEAAC' ? 'aac' : match[4].replace('-', '').toLowerCase());
                    }
                }
            }
        }
        if (!hasCapabilities) {
            addDirectPlayProfile(profiles, 'mp4', 'h264', 'aac');
            if (diagnostics) {
                diagnostics.fallback = true;
            }
        }
    } else {
        var video = element('video');
        if (typeof video.canPlayType === 'function') {
            var avcSupport = video.canPlayType('video/mp4; codecs="avc1.640029, mp4a.40.2"');
            if (avcSupport === 'probably' || avcSupport === 'maybe') {
                addDirectPlayProfile(profiles, 'mp4', 'h264', 'aac');
            }
            var mpegSupport = video.canPlayType('video/mp4; codecs="mp4v.61, mp4a.40.2"');
            if (mpegSupport === 'probably' || mpegSupport === 'maybe') {
                addDirectPlayProfile(profiles, 'mp4', 'mpeg2video', 'aac');
            }
            detectHtmlDts(video, profiles, 'video/mp4', 'mp4', 'avc1.640029', 'h264');
            detectHtmlDts(video, profiles, 'video/mp4', 'mp4', 'mp4v.61', 'mpeg2video');
            detectHtmlDts(video, profiles, 'video/mp2t', 'ts,mpegts', 'avc1.640029', 'h264');
            detectHtmlDts(video, profiles, 'video/mp2t', 'ts,mpegts', 'mp4v.61', 'mpeg2video');
        }
    }
    return {
        // An unset limit can make Jellyfin produce very low-resolution transcodes.
        MaxStreamingBitrate: 2147483647,
        MaxStaticBitrate: null,
        DirectPlayProfiles: profiles,
        TranscodingProfiles: [{
            Type: 'Video', Container: 'mp4', VideoCodec: 'h264', AudioCodec: 'aac',
            Context: 'Streaming', Protocol: 'http', MaxAudioChannels: '2'
        }],
        CodecProfiles: [],
        SubtitleProfiles: []
    };
}

function renderVideoCapabilities() {
    var diagnostics = {};
    var profiles = devicePlaybackProfile(diagnostics).DirectPlayProfiles;
    var detected = [];
    for (var i = 0; i < profiles.length; i++) {
        var container = profiles[i].Container === 'mp4' ? 'MP4' : 'MPEG-TS';
        var codec = profiles[i].VideoCodec === 'h264' ? 'H.264/AVC' : 'MPEG-2';
        var label = container + ' ' + codec + (profiles[i].AudioCodec === 'dts' ? ' + DTS' : '');
        if (detected.indexOf(label) === -1) {
            detected.push(label);
        }
    }
    element('codecInfo').textContent = (diagnostics.fallback ?
        'Video fallback (not detected): ' : 'Recognized video profiles: ') +
        (detected.length ? detected.join(', ') : 'none');
}

function transportStreamProfiles(profile) {
    var profiles = [];
    var direct = profile.DirectPlayProfiles;
    for (var i = 0; i < direct.length; i++) {
        if (direct[i].Container === 'ts,mpegts') {
            var transport = {
                Type: 'Video', Container: 'ts', VideoCodec: direct[i].VideoCodec,
                AudioCodec: direct[i].AudioCodec, Context: 'Streaming', Protocol: 'http'
            };
            if (direct[i].AudioCodec !== 'dts') {
                transport.MaxAudioChannels = '2';
            }
            profiles.push(transport);
        }
    }
    return profiles;
}

function audioStreams(source) {
    var streams = source && source.MediaStreams || [];
    var tracks = [];
    for (var i = 0; i < streams.length; i++) {
        var track = streams[i];
        if (track.Type === 'Audio' && typeof track.Index === 'number' &&
                track.Index >= 0 && isFinite(track.Index) && Math.floor(track.Index) === track.Index) {
            tracks.push(track);
        }
    }
    return tracks;
}

function audioLanguage(language) {
    var code = (language || '').toLowerCase().split(/[-_]/)[0];
    if (!/^[a-z]{2,3}$/.test(code) || /^(und|mis|mul|zxx)$/.test(code)) {
        return '';
    }
    var common = { ger: 'de', deu: 'de', eng: 'en', fre: 'fr', fra: 'fr', spa: 'es', ita: 'it' };
    return common[code] || code;
}

function audioLabel(track) {
    var label = track.DisplayTitle || track.Title || track.Language || 'Unknown language';
    if (track.Language && label.toLowerCase().indexOf(track.Language.toLowerCase()) < 0) {
        label = track.Language.toUpperCase() + ' - ' + label;
    }
    var codec = (track.Codec || '').toUpperCase();
    if (codec && label.toUpperCase().indexOf(codec) < 0) {
        label += ' / ' + codec;
    }
    if (track.Channels) {
        label += ' / ' + track.Channels + ' ch';
    }
    return '#' + track.Index + '  ' + label;
}

function componentAt(list, index) {
    return typeof list.item === 'function' ? list.item(index) : list[index];
}

// Jellyfin indexes are not OIPF component IDs or HTML audio list offsets.
function nativeAudioTrack(tracks, wanted) {
    if (currentPlayMethod !== 'DirectPlay' || (wanted && wanted.IsExternal)) {
        return null;
    }
    var embedded = [];
    for (var i = 0; i < tracks.length; i++) {
        if (!tracks[i].IsExternal) {
            embedded.push(tracks[i]);
        }
    }
    try {
        var list = oipfVideo ? (oipfVideo.getComponents && oipfVideo.getComponents(1)) : element('video').audioTracks;
        if (!list || list.length !== embedded.length || !list.length) {
            return null;
        }
        var language = wanted ? audioLanguage(wanted.Language) : '';
        if (!wanted && oipfVideo && oipfVideo.getCurrentActiveComponents) {
            var active = oipfVideo.getCurrentActiveComponents(1);
            if (active && active.length === 1) {
                language = audioLanguage(componentAt(active, 0).language);
            }
        } else if (!wanted && !oipfVideo) {
            for (i = 0; i < list.length; i++) {
                if (list[i].enabled) {
                    language = audioLanguage(list[i].language);
                }
            }
        }
        if (!language) {
            return null;
        }
        var stream = null;
        var component = null;
        for (i = 0; i < embedded.length; i++) {
            if (audioLanguage(embedded[i].Language) === language) {
                if (stream) {
                    return null;
                }
                stream = embedded[i];
            }
            var candidate = componentAt(list, i);
            if (audioLanguage(candidate.language) === language) {
                if (component) {
                    return null;
                }
                component = candidate;
            }
        }
        return stream && component && (!wanted || wanted.Index === stream.Index) ?
            { track: stream, component: component, list: list } : null;
    } catch (error) {
        reportException('read-native-audio');
        return null;
    }
}

function renderAudioMenu() {
    var list = element('audioList');
    var first = Math.floor(audioMenu.cursor / 7) * 7;
    list.textContent = '';
    element('audioHeading').textContent = 'Audio tracks (' + (audioMenu.cursor + 1) + '/' + audioMenu.tracks.length + ')';
    for (var i = first; i < Math.min(first + 7, audioMenu.tracks.length); i++) {
        var track = audioMenu.tracks[i];
        var row = document.createElement('div');
        row.className = i === audioMenu.cursor ? 'selected' : '';
        row.textContent = (track.Index === audioMenu.active ? '[Active] ' :
            track.Index === playbackInfoSource.DefaultAudioStreamIndex ? '[Default] ' : '') + audioLabel(track);
        list.appendChild(row);
    }
}

function openAudioMenu() {
    if (!started || !playbackInfoSource || !currentMediaSourceId) {
        status('Audio tracks are unavailable until playback starts.');
        return;
    }
    var tracks = audioStreams(playbackInfoSource);
    if (!tracks.length) {
        status('Jellyfin did not report selectable audio tracks.');
        return;
    }
    cancelSeekPreview();
    var nativeTrack = nativeAudioTrack(tracks);
    var active = nativeTrack ? nativeTrack.track.Index : selectedAudioIndex;
    if (currentPlayMethod !== 'DirectPlay' && active === null) {
        var index = requestedStreamCodec(playbackInfoSource, 'AudioStreamIndex');
        active = /^\d+$/.test(index) ? Number(index) : playbackInfoSource.DefaultAudioStreamIndex;
    }
    audioMenu = { tracks: tracks, active: active, cursor: 0 };
    for (var i = 0; i < tracks.length; i++) {
        if (tracks[i].Index === (typeof active === 'number' ? active : playbackInfoSource.DefaultAudioStreamIndex)) {
            audioMenu.cursor = i;
        }
    }
    showPlayerOverlay();
    renderAudioMenu();
    element('audioMenu').style.display = 'block';
}

function closeAudioMenu() {
    if (audioMenu) {
        audioMenu = null;
        element('audioMenu').style.display = 'none';
    }
}

function switchAudio(track, tracks) {
    var generation = playbackGeneration;
    function restart() {
        if (generation !== playbackGeneration || !currentVideo) {
            return;
        }
        if (activeChoice().direct) {
            status('Native audio switch unavailable. Use normal playback to switch via Jellyfin.');
            return;
        }
        var position = playbackPosition();
        playbackLog('audio', 'Server track ' + track.Index, position);
        retryPlayback(currentForceTranscode, currentTranscodeContainer, position, position,
            'Switching audio for', track.Index);
    }
    var needsServer = automaticDolbyCodec(activeChoice(), track) ||
        (/^(dts|dca)/i.test(track.Codec) && !supportsDts(playbackInfoOptions && playbackInfoOptions.DeviceProfile,
            playbackInfoSource, playbackInfoSource.Container, track));
    var match = needsServer ? null : nativeAudioTrack(tracks, track);
    if (!match || (oipfVideo && (!oipfVideo.selectComponent || !oipfVideo.getCurrentActiveComponents))) {
        restart();
        return;
    }
    status('Switching audio: ' + audioLabel(track));
    try {
        if (oipfVideo) {
            if (oipfVideo.selectComponent(match.component) === false) {
                restart();
                return;
            }
        } else {
            for (var i = 0; i < match.list.length; i++) {
                match.list[i].enabled = match.list[i] === match.component;
            }
        }
    } catch (error) {
        reportException('switch-native-audio');
        restart();
        return;
    }
    // OIPF selection is asynchronous; verify the rendered component before declaring success.
    var attempts = 0;
    function verify() {
        audioCheckTimer = null;
        if (generation !== playbackGeneration || !currentVideo) {
            return;
        }
        var active = nativeAudioTrack(tracks);
        if (active && active.track.Index === track.Index) {
            selectedAudioIndex = track.Index;
            updatePlayerFormat();
            playbackLog('audio', 'Native track ' + track.Index, playbackPosition());
            status('Audio: ' + audioLabel(track));
        } else if (++attempts < 6) {
            audioCheckTimer = setTimeout(verify, 250);
        } else {
            restart();
        }
    }
    verify();
}

function renderTranscodeMenu() {
    function row(id, focused, value, applied) {
        element(id).className = focused ? 'selected' : '';
        element(id + 'Value').textContent = '<  ' + value + '  >';
        element(id + 'State').textContent = value === applied ? 'Applied' : 'Applied: ' + applied;
    }
    row('tsVideo', transcodeMenu.cursor === 0, videoModes[transcodeMenu.video], videoModes[normalChoice.videoMode]);
    row('tsAudio', transcodeMenu.cursor === 1, audioModes[transcodeMenu.audio].label, audioModes[normalChoice.audioMode].label);
    element('transcodeMenu').style.display = 'block';
}

function closeTranscodeMenu() {
    if (transcodeMenu) {
        transcodeMenu = null;
        element('transcodeMenu').style.display = 'none';
    }
}

function resetPlaybackMenus() {
    closeTranscodeMenu();
    closeAudioMenu();
    clearTimeout(audioCheckTimer);
    audioCheckTimer = null;
}

function sourceCodecs(source, type) {
    var codecs = [];
    var streams = source.MediaStreams || [];
    for (var i = 0; i < streams.length; i++) {
        var stream = streams[i];
        if (stream.Type === type && typeof stream.Codec === 'string' && stream.Codec &&
                codecs.indexOf(stream.Codec) === -1) {
            codecs.push(stream.Codec);
        }
    }
    return codecs.length ? codecs.join('/') : 'unknown';
}

function requestedStreamCodec(source, name) {
    var match = new RegExp('(?:\\?|&)' + name + '=([^&#]*)', 'i').exec(source.TranscodingUrl || '');
    if (!match) {
        return null;
    }
    try {
        var codec = decodeURIComponent(match[1]);
        return /^[a-z0-9._,-]+$/i.test(codec) ? codec : null;
    } catch (error) {
        reportException('read-requested-stream-codec');
        return null;
    }
}

function describePlayback(source, method, options, streamStatus) {
    var details = method === 'DirectPlay' ? 'Direct play (no transcoding)' :
        (streamStatus || (method === 'DirectStream' ? 'Direct stream (no transcoding)' :
            'Server stream (status pending)')) +
            ' (' + (options.DeviceProfile.TranscodingProfiles[0].Container === 'ts' ? 'MPEG-TS' : 'MP4') + ')';
    details += ' | Source video: ' + sourceCodecs(source, 'Video') +
        ', audio tracks: ' + sourceCodecs(source, 'Audio');
    if (method === 'Transcode') {
        var profiles = options.DeviceProfile.TranscodingProfiles;
        var targets = [];
        var videoCodec = requestedStreamCodec(source, 'VideoCodec');
        var audioCodec = requestedStreamCodec(source, 'AudioCodec');
        if (videoCodec && audioCodec) {
            targets.push(videoCodec + '/' + audioCodec);
        } else {
            for (var i = 0; i < profiles.length; i++) {
                targets.push(profiles[i].VideoCodec + '/' + profiles[i].AudioCodec);
            }
        }
        details += ' | Requested target' + (targets.length === 1 ? ': ' : 's: ') + targets.join(', ') +
            (options.AllowVideoStreamCopy || options.AllowAudioStreamCopy ?
                ' (stream copy allowed)' : ' (stream copy disabled)');
    }
    var choice = activeChoice();
    return profileIndex || (testRun && testRun.focused) ? choice.label +
        (choice.container ? (restartForControls() ? ' (restart)' : ' (native)') : '') +
        ' | ' + details : details;
}

function playerAudioFormat() {
    if (!started || !oipfVideo || !oipfVideo.getCurrentActiveComponents) {
        return '';
    }
    try {
        var active = oipfVideo.getCurrentActiveComponents(1);
        if (!active || active.length !== 1) {
            return '';
        }
        var audio = componentAt(active, 0);
        var encoding = typeof audio.encoding === 'string' ? audio.encoding.slice(0, 32) : '';
        // OIPF counts main channels (5 for 5.1), not necessarily the LFE.
        var count = audio.audioChannels;
        var channels = count > 0 && isFinite(count) ? 'OIPF channels: ' + count : '';
        return encoding + (encoding && channels ? ' | ' : '') + channels;
    } catch (error) {
        reportException('read-player-audio');
        return '';
    }
}

function audioFormat(codec, channels) {
    var parts = [];
    if (codec) {
        parts.push(codec.toUpperCase());
    }
    if (channels > 0) {
        parts.push(channels + ' ch');
    }
    return parts.join(' ');
}

function updatePlayerFormat() {
    var output = sessionOutput || {};
    var source = playbackInfoSource || {};
    var streams = source.MediaStreams || [];
    var video = {};
    var audio = {};
    var direct = currentPlayMethod === 'DirectPlay';
    var tracks = audioStreams(source);
    var nativeTrack = direct && started && tracks.length > 1 ? nativeAudioTrack(tracks) : null;
    var index = nativeTrack ? nativeTrack.track.Index : selectedAudioIndex;
    if (index === null) {
        var requested = !direct && requestedStreamCodec(source, 'AudioStreamIndex');
        index = /^\d+$/.test(requested) ? Number(requested) : source.DefaultAudioStreamIndex;
    }
    for (var i = 0; i < streams.length; i++) {
        var stream = streams[i];
        if (stream.Type === 'Video' && !stream.IsExternal && (!video.Type || stream.IsDefault)) {
            video = stream;
        } else if (stream.Type === 'Audio' && (stream.Index === index ||
                (index == null && !audio.Type && tracks.length <= 1))) {
            audio = stream;
        }
    }
    var copyVideo = output.IsVideoDirect !== false;
    var width = output.Width || (copyVideo && video.Width);
    var height = output.Height || (copyVideo && video.Height);
    var videoCodec = output.VideoCodec || (copyVideo && video.Codec);
    // TranscodingInfo.Framerate measures encoder throughput, not movie cadence.
    var fps = video.AverageFrameRate || video.RealFrameRate;
    var picture = [];
    var lines = [];
    if (width && height) {
        picture.push(width + 'x' + height);
    }
    if (fps > 0 && isFinite(fps)) {
        picture.push(Math.round(fps * 1000) / 1000 + ' fps' + (copyVideo ? '' : ' src'));
    }
    if (videoCodec) {
        picture.push(videoCodec.toUpperCase());
    }
    if (picture.length) {
        lines.push((!sessionOutput && !direct ? 'Source: ' : '') + picture.join('  |  '));
    }
    var sourceAudio = audioFormat(audio.Codec, audio.Channels);
    var delivered = audioFormat(output.AudioCodec, output.AudioChannels);
    if (sourceAudio) {
        lines.push((direct ? 'Direct: ' : 'Source: ') + sourceAudio);
    }
    if (!direct && (sourceAudio || delivered || activeChoice().audioTest || tracks.length)) {
        var mode = output.IsAudioDirect === true ? 'copy' : output.IsAudioDirect === false ? 'encode' : '';
        var requestedCodec = activeChoice().audioTest;
        var autoDolby = activeChoice().audioMode === 0 && playbackInfoOptions && !playbackInfoOptions.AllowAudioStreamCopy &&
            playbackInfoOptions.DeviceProfile.TranscodingProfiles[0].AudioCodec;
        lines.push('Jellyfin: ' + (delivered || 'unconfirmed') + (mode ? ' (' + mode + ')' : '') +
            (requestedCodec ? ' | Test: ' + requestedCodec.toUpperCase() : autoDolby ? ' | Auto: ' + autoDolby.toUpperCase() : ''));
    }
    var player = playerAudioFormat();
    if (player) {
        lines.push('Player: ' + player);
    }
    element('playerFormat').textContent = lines.join('\n');
}

function refreshStreamStatus(attempt) {
    if (!currentVideo || currentPlayMethod === 'DirectPlay' || !playbackInfoSource || !playbackInfoOptions) {
        return;
    }
    var generation = playbackGeneration;
    var sessionId = playSessionId;
    var itemId = currentVideo.Id.replace(/-/g, '').toLowerCase();
    var statusRequest = ++playbackStatusRequest;
    clearTimeout(playbackStatusTimer);
    playbackStatusTimer = null;
    request('GET', '/Sessions?deviceId=' + encodeURIComponent(deviceId), null, function (error, sessions) {
        if (generation !== playbackGeneration || sessionId !== playSessionId ||
                statusRequest !== playbackStatusRequest || !currentVideo) {
            return;
        }
        var known = currentPlayMethod === 'DirectStream';
        var streamStatus = known ? 'Direct stream (no transcoding)' : 'Server stream (status unavailable)';
        if (!error && sessions && typeof sessions.length === 'number') {
            for (var i = 0; i < sessions.length; i++) {
                var session = sessions[i];
                var playingId = session.NowPlayingItem && session.NowPlayingItem.Id;
                var reportedSession = session.PlayState && session.PlayState.PlaySessionId;
                var sameItem = typeof playingId === 'string' && playingId.replace(/-/g, '').toLowerCase() === itemId;
                if (session.DeviceId === deviceId && (reportedSession ? reportedSession === sessionId :
                        !testRun && sameItem)) {
                    var info = session.TranscodingInfo;
                    if (info && typeof info.IsVideoDirect === 'boolean' &&
                            typeof info.IsAudioDirect === 'boolean') {
                        var videoTranscoded = !info.IsVideoDirect;
                        var audioTranscoded = !info.IsAudioDirect && sourceCodecs(playbackInfoSource, 'Audio') !== 'unknown';
                        if (videoTranscoded || audioTranscoded) {
                            streamStatus = 'Transcoding ' + (videoTranscoded ? 'video' : '') +
                                (videoTranscoded && audioTranscoded ? ' and ' : '') +
                                (audioTranscoded ? 'audio' : '');
                            known = true;
                        } else if (info.IsAudioDirect) {
                            streamStatus = 'Remux (no transcoding)';
                            known = true;
                        }
                    }
                    break;
                }
            }
        }
        var output = info ? [info.VideoCodec, info.AudioCodec, info.Width, info.Height, info.Bitrate].join('/') : '';
        sessionOutput = info || null;
        updatePlayerFormat();
        var streamLog = streamStatus + output + '/' + (info && info.AudioChannels);
        if (streamLog !== lastStreamLog) {
            lastStreamLog = streamLog;
            playbackLog('stream', streamStatus);
            if (info && info.AudioChannels > 0) {
                playbackLog('audio', 'Jellyfin channels: ' + info.AudioChannels);
            }
            if (info && output !== '////') {
                playbackLog('output', 'Video/audio/width/height/bps: ' + output);
            }
        }
        element('playbackInfo').textContent =
            describePlayback(playbackInfoSource, currentPlayMethod, playbackInfoOptions, streamStatus);
        if (!known && (attempt || 0) < 3) {
            clearTimeout(playbackStatusTimer);
            playbackStatusTimer = setTimeout(function () {
                playbackStatusTimer = null;
                if (generation === playbackGeneration && sessionId === playSessionId) {
                    refreshStreamStatus((attempt || 0) + 1);
                }
            }, 1500);
        }
    });
}
