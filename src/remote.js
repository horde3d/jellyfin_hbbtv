function isPlayKey(code, name) {
    var keys = window.KeyEvent || window;
    return code === 415 || name === 'MediaPlay' || name === 'MediaPlayPause' ||
        (typeof code === 'number' && (code === keys.VK_PLAY || code === keys.VK_PLAY_PAUSE ||
            code === window.VK_PLAY || code === window.VK_PLAY_PAUSE));
}

function handleKeyDown(event) {
    if (exiting) {
        return;
    }
    var code = event.keyCode || event.which;
    var name = event.key || '';
    var typing = document.activeElement && document.activeElement.tagName === 'INPUT';
    // The on-screen keyboard emits key events for typed characters; 'p' arrives as 112 (F1).
    var red = code === 403 || (code === 112 && !typing) || name === 'ColorF0Red' || name === 'Red';
    var back = code === 461 || code === 27 || code === 8 || name === 'BrowserBack' ||
        name === 'Back' || name === 'GoBack' || name === 'Escape' || name === 'Exit';
    if (red) {
        event.preventDefault();
        if (visible && screen === 'browser' && !currentFolder && !navigationHistory.length) {
            exitApplication();
        } else {
            setVisible(!visible);
        }
        return;
    }
    if (!visible) {
        return;
    }
    if (pendingVideo) {
        if (back) {
            pendingVideo = null;
            status('Select an item.');
        }
        event.preventDefault();
        return;
    }
    if (screen === 'login') {
        if (back && document.activeElement.tagName !== 'INPUT') {
            setVisible(false);
            event.preventDefault();
        } else if (code === 38 || code === 40) {
            var fields = [element('username'), element('password'), element('signIn')];
            var index = 0;
            for (var i = 0; i < fields.length; i++) {
                if (fields[i] === document.activeElement) {
                    index = i;
                    break;
                }
            }
            fields[(index + (code === 40 ? 1 : 2)) % fields.length].focus();
            event.preventDefault();
        } else if (code === 13 && document.activeElement === element('signIn')) {
            element('signIn').click();
            event.preventDefault();
        }
        return;
    }
    var playKey = !typing && isPlayKey(code, name);
    if (screen === 'details') {
        if (handleDetailKey(code, name, back, playKey)) {
            event.preventDefault();
        }
        return;
    }
    if (testRun) {
        if (back) {
            finishTestStep('Cancelled', true);
        } else if (currentVideo && code === 39) {
            finishTestStep('Skipped');
        } else if (currentVideo && started && (code === 13 || code === 38 || code === 40)) {
            testRun.observation = code === 13 ? 'Picture and sound' : code === 38 ? 'Black' : 'Silent';
            playbackLog('observation', testRun.observation, playbackPosition());
            status('Test ' + testRun.step + ' marked: ' + testRun.observation);
        }
        event.preventDefault();
        return;
    }
    if (screen === 'profiles') {
        var choice = playbackChoices[profileIndex];
        if (comparison) {
            if (back || (testSummary && code === 13)) {
                comparison = null;
                testSummary = null;
                diagnosticMenu();
            } else if (testSummary && (code === 37 || code === 39)) {
                var firstMovie = Math.floor(comparison.start / comparison.profiles.length);
                comparison.movie = Math.max(firstMovie, Math.min(comparison.last, comparison.movie + (code === 39 ? 1 : -1)));
                renderTestSummary();
            } else if (!testSummary && comparison.movies.length) {
                if (code === 13) {
                    startTestSequence();
                } else if (code === 405 || name === 'ColorF2Yellow' || name === 'Yellow') {
                    comparison.focused = !comparison.focused;
                    comparison.profiles = comparison.focused ? focusedProfiles() : sequenceProfiles();
                    comparison.profile = 0;
                    renderComparison();
                } else if (code >= 37 && code <= 40) {
                    var axis = code === 37 || code === 39 ? 'profile' : 'movie';
                    var size = axis === 'profile' ? comparison.profiles.length : comparison.movies.length;
                    comparison[axis] = (comparison[axis] + size + (code <= 38 ? -1 : 1)) % size;
                    renderComparison();
                }
            }
        } else if (testSummary) {
            if (back || code === 13) {
                testSummary = null;
                renderPlaybackChoices();
            }
        } else if (receiverLines) {
            if (back) {
                receiverLines = null;
                if (manualVideo) {
                    openManualProfiles(manualVideo);
                } else {
                    diagnosticMenu();
                }
            } else if (code === 13) {
                togglePlaybackLog();
            } else if (code >= 37 && code <= 40) {
                receiverPage += code <= 38 ? -1 : 1;
                renderReceiverPage();
            }
        } else if (diagnosticPage && !manualVideo) {
            if (!diagnosticKey(code, back)) {
                return;
            }
        } else if (back) {
            manualVideo = null;
            if (diagnosticPage) {
                renderDiagnosticList();
            } else {
                diagnosticMenu();
            }
        } else if (code === 38 || code === 40) {
            var count = playbackChoices.length;
            profileIndex = (profileIndex + (code === 40 ? 1 : count - 1)) % count;
            renderPlaybackChoices();
        } else if ((code === 37 || code === 39) && choice.container) {
            nativeControls = !nativeControls;
            renderPlaybackChoices();
        } else if (code === 13 && choice.sequence) {
            startTestSequence();
        } else if (code === 13 && choice.diagnostics) {
            receiverLines = receiverReport();
            receiverPage = 0;
            renderReceiverPage();
        } else if (code === 13) {
            playVideo(manualVideo);
        }
        event.preventDefault();
        return;
    }
    if (screen === 'filters') {
        var active = document.activeElement;
        if (back && !(code === 8 && active.tagName === 'INPUT')) {
            cancelBrowserOperation();
            cancelFilters();
        } else if (loading) {
            return;
        } else if (code === 38 || code === 40) {
            var controls = [
                element('filterSearch'), element('filterGenre'), element('filterWatched'),
                element('filterSort'), element('filterAudio'), element('filterApply'),
                element('filterReset'), element('filterCancel')
            ];
            var controlIndex = 0;
            for (var c = 0; c < controls.length; c++) {
                if (controls[c] === active) {
                    controlIndex = c;
                    break;
                }
            }
            controls[(controlIndex + (code === 40 ? 1 : controls.length - 1)) % controls.length].focus();
        } else if ((code === 37 || code === 39) && active.tagName === 'SELECT') {
            var next = active.selectedIndex + (code === 37 ? -1 : 1);
            active.selectedIndex = Math.max(0, Math.min(active.options.length - 1, next));
        } else if (code === 13 && active.tagName === 'BUTTON') {
            active.click();
        } else if (code === 13 && (active.tagName === 'INPUT' || active.tagName === 'SELECT')) {
            return;
        } else {
            return;
        }
        event.preventDefault();
        return;
    }
    if (screen === 'player') {
        var green = code === 404 || name === 'ColorF1Green' || name === 'Green';
        var yellow = code === 405 || name === 'ColorF2Yellow' || name === 'Yellow';
        if (transcodeMenu) {
            if (back || yellow) {
                closeTranscodeMenu();
                cancelSeekPreview();
                showPlayerOverlay();
            } else if (code === 38 || code === 40) {
                transcodeMenu.cursor = 1 - transcodeMenu.cursor;
                renderTranscodeMenu();
            } else if (code === 37 || code === 39) {
                var setting = transcodeMenu.cursor === 0 ? 'video' : 'audio';
                var count = setting === 'video' ? videoModes.length : audioModes.length;
                transcodeMenu[setting] = (transcodeMenu[setting] + (code === 39 ? 1 : -1) + count) % count;
                renderTranscodeMenu();
            } else if (code === 13) {
                var position = playbackPosition();
                var target = seekPreview === null ? position : seekPreview;
                if (started && transcodeMenu.video === normalChoice.videoMode &&
                        transcodeMenu.audio === normalChoice.audioMode) {
                    closeTranscodeMenu();
                    cancelSeekPreview();
                    showPlayerOverlay();
                } else {
                    normalChoice = transcodeChoice(transcodeMenu.video, transcodeMenu.audio);
                    retryPlayback(false, 'ts', target, position, 'Trying ' + normalChoice.label + ' for',
                        undefined, normalChoice.preferOriginal);
                }
            }
        } else if (audioMenu) {
            if (back || green) {
                closeAudioMenu();
                showPlayerOverlay();
            } else if (code === 38 || code === 40) {
                var trackCount = audioMenu.tracks.length;
                audioMenu.cursor = (audioMenu.cursor + (code === 40 ? 1 : trackCount - 1)) % trackCount;
                renderAudioMenu();
            } else if (code === 13) {
                var menu = audioMenu;
                var track = menu.tracks[menu.cursor];
                closeAudioMenu();
                if (track.Index !== menu.active && (menu.tracks.length > 1 || track.IsExternal)) {
                    switchAudio(track, menu.tracks);
                } else {
                    status('Audio: ' + audioLabel(track));
                }
            }
        } else if (back) {
            stopVideo();
        } else if (green && currentVideo) {
            if (audioCheckTimer !== null) {
                status('Waiting for the player to switch audio.');
            } else {
                openAudioMenu();
            }
        } else if (normalChoice && yellow) {
            if (audioCheckTimer !== null) {
                status('Waiting for the player to switch audio.');
            } else {
                clearTimeout(seekTimer);
                seekTimer = null;
                transcodeMenu = { cursor: 0, video: normalChoice.videoMode, audio: normalChoice.audioMode };
                showPlayerOverlay();
                renderTranscodeMenu();
            }
        } else if (code === 13 || playKey || code === 19) {
            if (seekPreview !== null && playbackPaused()) {
                var pausedTarget = seekPreview;
                cancelSeekPreview();
                seekPlayback(pausedTarget, false);
            }
            showPlayerOverlay();
            if (oipfVideo && oipfVideo.playState === 1) {
                try {
                    if (restartForControls()) {
                        pausedStreamPosition = playbackPosition();
                    }
                    if (oipfVideo.play(0) === false) {
                        pausedStreamPosition = null;
                        status('Could not pause playback.');
                    }
                } catch (error) {
                    pausedStreamPosition = null;
                    reportException('pause-oipf-video');
                    status('Could not pause playback: ' + error.message);
                }
            } else if (restartForControls() && pausedStreamPosition !== null &&
                    playbackPaused()) {
                retryPlayback(currentForceTranscode, currentTranscodeContainer, pausedStreamPosition,
                    pausedStreamPosition, 'Resuming');
            } else if (oipfVideo || element('video').paused) {
                tryPlayVideo();
            } else {
                if (restartForControls()) {
                    pausedStreamPosition = playbackPosition();
                }
                element('video').pause();
                status('Paused: ' + currentVideo.Name);
            }
        } else if (code === 37 || code === 39) {
            queueSeek(code === 37 ? -30 : 30);
        } else if (code === 412 || name === 'MediaRewind') {
            queueSeek(-300);
        } else if (code === 417 || name === 'MediaFastForward') {
            queueSeek(300);
        } else {
            return;
        }
        event.preventDefault();
        return;
    }
    if (back && !navigationHistory.length) {
        event.preventDefault();
        exitApplication();
        return;
    }
    if (back && cancelBrowserOperation()) {
        status('Select an item.');
        event.preventDefault();
        return;
    }
    if (loading) {
        return;
    }
    if (back) {
        var previous = navigationHistory[navigationHistory.length - 1];
        loadFolder(previous.folder, previous.title, previous.selection, function () { navigationHistory.pop(); },
            null, null, previous.filters);
    } else if (!currentFolder && homeRows && code >= 37 && code <= 40) {
        moveHome(code);
    } else if (code === 37 || code === 38 || code === 39 || code === 40) {
        var offset = code === 37 ? -1 : code === 39 ? 1 : code === 38 ? -galleryColumns : galleryColumns;
        var target = selected + offset;
        if (target >= 0 && target < totalItems) {
            if (Math.floor(target / pageSize) * pageSize !== pageStart) {
                loadFolder(currentFolder, currentTitle, target);
            } else {
                selectOnPage(target);
            }
        }
    } else if (code === 13) {
        openSelected();
    } else if (playKey) {
        var quickItem = selectedItem();
        if (!isPlayableVideo(quickItem)) {
            return;
        }
        playDirect(quickItem);
    } else if (code === 404 || name === 'ColorF1Green' || name === 'Green') {
        signOut();
    } else if (code === 405 || name === 'ColorF2Yellow' || name === 'Yellow') {
        if (currentFolder) {
            openFilters();
        } else {
            diagnosticMenu();
        }
    } else if (code === 406 || name === 'ColorF3Blue' || name === 'Blue') {
        var videoItem = selectedItem();
        if (!isPlayableVideo(videoItem)) {
            return;
        }
        toggleWatched(videoItem);
    } else {
        return;
    }
    event.preventDefault();
}
