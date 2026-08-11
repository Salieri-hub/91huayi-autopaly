// ==UserScript==
// @name         Course Test Automation
// @namespace    local
// @match        https://jcpxkh.91huayi.com/*
// @run-at       document-idle
// @grant        none
// @noframes
// ==/UserScript==

(function () {
    'use strict';

    // Prevent two enabled copies of this userscript from running together.
    if (window.top.__courseTestAutomationV3) {
        return;
    }
    window.top.__courseTestAutomationV3 = true;

    var stateKey = '__course_test_state_v3';
    var beginCourseName = '医学人文素养涵育与能力提升';
    var score = 5;

    var evaluationLabels = [
        '课程评价',
        '重点突出',
        '符合需求',
        '授课老师'
    ];

    function cleanText(text) {
        return (text || '').replace(/\s+/g, '').trim();
    }

    function loadState() {
        try {
            return JSON.parse(sessionStorage.getItem(stateKey) || 'null');
        } catch (error) {
            return null;
        }
    }

    function saveState(state) {
        sessionStorage.setItem(stateKey, JSON.stringify(state));
    }

    function getListDocument() {
        var courseSelector = '.contentItem a.itemText';

        if (document.querySelector(courseSelector)) {
            return document;
        }

        var frame = document.getElementById('student_iframe');

        if (!frame) {
            console.log('未找到 student_iframe');
            return null;
        }

        try {
            var frameDocument =
                frame.contentDocument ||
                frame.contentWindow.document;

            if (!frameDocument) {
                console.log('student_iframe 内容尚未加载');
                return null;
            }

            if (!frameDocument.querySelector(courseSelector)) {
                console.log('iframe 已加载，但课程元素尚未出现');
                return null;
            }

            return frameDocument;
        } catch (error) {
            console.error('读取 student_iframe 失败：', error);
            return null;
        }
    }

    function getCourses() {
        var listDocument = getListDocument();

        if (!listDocument) {
            return [];
        }

        var courses = Array.from(
            listDocument.querySelectorAll('.contentItem a.itemText')
        ).filter(function (course) {
            return cleanText(course.textContent).length > 0;
        });

        console.log('课程数量：', courses.length);
        return courses;
    }

    function getCourseStatus(course) {
        var item = course.closest('.contentItem') || course.parentElement;
        var text = cleanText(item ? item.innerText || item.textContent : '');

        if (text.indexOf('已观看') !== -1 || text.indexOf('学习完毕') !== -1) {
            return 'completed';
        }

        if (text.indexOf('观看中') !== -1 || text.indexOf('学习中') !== -1) {
            return 'inProgress';
        }

        if (text.indexOf('未观看') !== -1 || text.indexOf('未学习') !== -1) {
            return 'notStarted';
        }

        return 'unknown';
    }

    function logCourseStatuses(courses) {
        console.table(courses.map(function (course, index) {
            return {
                index: index,
                name: cleanText(course.textContent),
                status: getCourseStatus(course)
            };
        }));
    }

    function findNextCourseIndex(courses, state) {
        var inProgressIndex = courses.findIndex(function (course) {
            return getCourseStatus(course) === 'inProgress';
        });

        // Do not reopen the same course immediately after it was completed.
        var justCompletedInProgress = state &&
            Number(state.currentIndex) === inProgressIndex &&
            Number(state.nextIndex) > Number(state.currentIndex);

        if (inProgressIndex !== -1 && !justCompletedInProgress) {
            return inProgressIndex;
        }

        var startIndex = 0;

        if (state && Number.isInteger(Number(state.nextIndex))) {
            startIndex = Number(state.nextIndex);
        } else {
            startIndex = courses.findIndex(function (course) {
                return cleanText(course.textContent)
                    .startsWith(cleanText(beginCourseName));
            });

            if (startIndex === -1) {
                startIndex = 0;
            }
        }

        for (var index = startIndex; index < courses.length; index++) {
            if (getCourseStatus(courses[index]) !== 'completed') {
                return index;
            }
        }

        return -1;
    }

    function findButton(text) {
        return Array.prototype.slice.call(
            document.querySelectorAll('button')
        ).find(function (button) {
            return cleanText(button.textContent) === text;
        });
    }

    function navigateToCourse(course) {
        var rawHref = course.getAttribute('href');
        var courseUrl = '';

        if (rawHref && !/^javascript:/i.test(rawHref)) {
            courseUrl = new URL(
                rawHref,
                course.ownerDocument.baseURI || location.href
            ).href;
        }

        var oldUrl = window.top.location.href;

        // The link is inside student_iframe. Make the click target the top page.
        course.setAttribute('target', '_top');
        course.click();

        // Some versions cancel the click event. Use the real href as a fallback.
        if (courseUrl) {
            setTimeout(function () {
                if (window.top.location.href === oldUrl) {
                    console.log('课程点击未改变顶层地址，改用链接导航：', courseUrl);
                    window.top.location.assign(courseUrl);
                }
            }, 800);
        }
    }

    function getEvaluationDialog() {
        return Array.prototype.slice.call(
            document.querySelectorAll('.dialog_box_pj')
        ).find(function (dialog) {
            var style = getComputedStyle(dialog);
            var rect = dialog.getBoundingClientRect();

            return (
                style.display !== 'none' &&
                style.visibility !== 'hidden' &&
                rect.width > 0 &&
                rect.height > 0
            );
        });
    }

    function fillEvaluation(dialog) {
        var rows = evaluationLabels.map(function (label) {
            var row = Array.prototype.slice.call(
                dialog.querySelectorAll('.pj_box_pj dl')
            ).find(function (item) {
                var title = item.querySelector('dt');

                return title &&
                    cleanText(title.textContent) === cleanText(label);
            });

            if (!row) {
                return null;
            }

            var stars = Array.prototype.slice.call(
                row.querySelectorAll('dd i')
            );

            if (stars.length < score) {
                return null;
            }

            return stars[score - 1];
        });

        if (rows.some(function (star) {
            return !star;
        })) {
            console.warn('评价项目尚未全部加载完成');
            return false;
        }

        rows.forEach(function (star) {
            star.click();
        });

        var submitButton = findButtonInDialog(dialog, '提交');

        if (!submitButton) {
            console.warn('未找到评价提交按钮');
            return false;
        }

        submitButton.click();
        console.log('课程评价已提交');
        return true;
    }

    function findButtonInDialog(dialog, text) {
        return Array.prototype.slice.call(
            dialog.querySelectorAll('button')
        ).find(function (button) {
            return cleanText(button.textContent) === cleanText(text);
        });
    }

    function runListPage() {
        var startButton = findButton('进入课程学习');

        // A course detail page may still use the home-page URL.
        if (startButton && !startButton.disabled) {
            console.log('检测到“进入课程学习”，正在进入播放器');
            startButton.click();
            return;
        }

        var courses = getCourses();

        if (courses.length === 0) {
            setTimeout(runListPage, 1000);
            return;
        }

        var state = loadState() || {
            listUrl: location.href,
            nextIndex: 0,
            done: false
        };

        logCourseStatuses(courses);

        var nextIndex = findNextCourseIndex(courses, state);

        if (nextIndex === -1) {
            state.done = true;
            saveState(state);
            console.log('没有找到未完成课程，全部课程处理完成');
            return;
        }

        state.done = false;
        state.nextIndex = nextIndex;

        var currentCourse = courses[nextIndex];
        var currentName = cleanText(currentCourse.textContent);

        state.currentIndex = nextIndex;
        state.currentName = currentName;
        saveState(state);

        console.log(
            '准备进入【' + currentName + '】' +
            '，状态：' + getCourseStatus(currentCourse) +
            '，进度 ' + nextIndex + '/' + (courses.length - 1)
        );

        navigateToCourse(currentCourse);
    }

    function runCoursePage() {
        var state = loadState();

        if (!state || state.currentIndex === undefined) {
            console.warn('没有找到课程状态，请从课程列表页开始');
            return;
        }

        var video = null;
        var lastVideo = null;
        var playAttempted = false;
        var gestureVideo = null;
        var gestureHandler = null;
        var videoEnded = false;
        var evaluationSubmitted = false;
        var finished = false;

        function waitForUserGesture(currentVideo) {
            if (gestureVideo === currentVideo) {
                return;
            }

            if (gestureHandler) {
                document.removeEventListener('pointerdown', gestureHandler, true);
            }

            gestureVideo = currentVideo;
            gestureHandler = function () {
                currentVideo.play().then(function () {
                    console.log('收到用户点击，视频已开始播放');
                }).catch(function (error) {
                    console.warn('用户点击后仍无法播放视频：', error.name, error.message);
                }).finally(function () {
                    document.removeEventListener('pointerdown', gestureHandler, true);
                    gestureHandler = null;
                });
            };

            document.addEventListener('pointerdown', gestureHandler, true);
            console.warn('自动播放被浏览器拦截，请在页面上点击一次以开始播放');
        }

        function tryStartVideo(currentVideo) {
            if (currentVideo !== lastVideo) {
                lastVideo = currentVideo;
                playAttempted = false;
            }

            if (
                playAttempted ||
                !currentVideo.paused ||
                currentVideo.readyState < 2
            ) {
                return;
            }

            playAttempted = true;

            try {
                var playResult = currentVideo.play();

                if (playResult && typeof playResult.catch === 'function') {
                    playResult.catch(function (error) {
                        console.warn('浏览器阻止了自动播放：', error.name, error.message);

                        if (error.name === 'NotAllowedError') {
                            waitForUserGesture(currentVideo);
                        }
                    });
                }
            } catch (error) {
                console.warn('启动视频失败：', error.name, error.message);

                if (error.name === 'NotAllowedError') {
                    waitForUserGesture(currentVideo);
                }
            }
        }

        function completeCourse() {
            if (finished || !videoEnded) {
                return;
            }

            var dialog = getEvaluationDialog();

            if (dialog) {
                if (!evaluationSubmitted) {
                    evaluationSubmitted = fillEvaluation(dialog);
                }

                return;
            }

            finished = true;
            state.nextIndex = Number(state.currentIndex) + 1;
            saveState(state);

            console.log('【' + state.currentName + '】已完成');

            setTimeout(function () {
                location.href = state.listUrl;
            }, 1500);
        }

        function checkVideo() {
            video = document.querySelector('video');

            if (!video) {
                return;
            }

            tryStartVideo(video);

            var duration = Number(video.duration);
            var currentTime = Number(video.currentTime);

            if (
                video.ended ||
                (
                    Number.isFinite(duration) &&
                    duration > 0 &&
                    currentTime >= duration - 1
                )
            ) {
                videoEnded = true;
                completeCourse();
            }
        }

        var timer = setInterval(checkVideo, 1000);

        var videoWaiter = setInterval(function () {
            var currentVideo = document.querySelector('video');

            if (currentVideo) {
                tryStartVideo(currentVideo);
                currentVideo.addEventListener('canplay', function () {
                    tryStartVideo(currentVideo);
                }, { once: true });
                currentVideo.addEventListener('ended', function () {
                    videoEnded = true;
                    completeCourse();
                }, { once: true });

                clearInterval(videoWaiter);
            }
        }, 500);

        setTimeout(function () {
            clearInterval(timer);
            clearInterval(videoWaiter);
        }, 24 * 60 * 60 * 1000);
    }

    if (/\/CoursePlay(?:\/|$)/i.test(location.pathname)) {
        runCoursePage();
    } else {
        runListPage();
    }
})();
