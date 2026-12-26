// ==UserScript==
// @name         网页二维码解析
// @namespace    https://tampermonkey.net/
// @version      0.5.2
// @description  打开 hxcy.top 的二维码链接并在百度网盘显示原帖提取码
// @match        *://hxcy.top/*
// @match        *://www.hxcy.top/*
// @match        *://pan.baidu.com/s/*
// @match        *://pan.baidu.com/share/init*
// @match        *://yun.baidu.com/s/*
// @match        *://yun.baidu.com/share/init*
// @run-at       document-start
// @noframes
// @require      https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js#sha256=MiFMdO6S033m2IJ2mHaQ2ZbOdXZo6CyhcJ26Xgvp/M4=
// @grant        GM_openInTab
// @grant        GM_registerMenuCommand
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.deleteValue
// @grant        GM_xmlhttpRequest
// @connect      hxcy.top
// @connect      img.yejiang233.com
// @connect      image.acg.lol
// @connect      i.imgs.ovh
// @connect      326462.xyz
// @connect      pan.baidu.com
// @connect      *
// ==/UserScript==

(() => {
    'use strict';

    const knownImageHosts = new Set(['img.yejiang233.com', 'image.acg.lol', 'i.imgs.ovh', 'img.326462.xyz']);
    const qrLabel = /^(?:百度(?:网盘)?\s*)?二维码$/;
    const downloadCardLabel = /^(?:可用下载地址|文件来源|文件说明|更新时间)\s*[:：]?$/;
    const codePattern = /(?:提取码\s*[:：]?|提取\s*[:：])\s*([a-z0-9]{4,6})(?![a-z0-9])/gi;
    const pageUrl = new URL(location.href);
    const pendingKey = 'hxcy:pending-short-image';

    function onPageReady(callback) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', callback, { once: true });
        } else {
            callback();
        }
    }

    if (['pan.baidu.com', 'yun.baidu.com'].includes(pageUrl.hostname)) {
        // 兼容旧版已经打开的链接，在网盘读取片段前清理旧标识。
        const marker = pageUrl.hash.match(/^#hxcy-code=([a-f0-9-]+)$/);
        if (marker) history.replaceState(history.state, '', pageUrl.pathname + pageUrl.search);
        const key = marker ? 'hxcy-transfer:' + marker[1] : shareStorageKey(pageUrl);
        onPageReady(() => showCodeOnSharePage(key));
        return;
    }

    if (isHxcyHost(pageUrl.hostname) && /^#hxcy-open=[a-f0-9-]+$/.test(pageUrl.hash)) {
        // 清除旧版中转地址，保留原帖的正常操作入口。
        pageUrl.hash = '';
        history.replaceState(history.state, '', pageUrl.href);
    }

    function getImageUrl(value) {
        if (!value?.trim()) return null;
        let url;
        try {
            url = new URL(value, document.baseURI);
        } catch {
            return null;
        }
        const host = url.hostname.toLowerCase();
        if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return null;
        if (!isHxcyHost(host)) {
            if (url.protocol !== 'https:' || !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(host)
                || /\.(?:local|localhost|internal|lan|home|test|example|invalid|onion)$/.test(host)) return null;
        }
        url.hash = '';
        return url.href;
    }

    function isHxcyHost(host) {
        return host === 'hxcy.top' || host.endsWith('.hxcy.top');
    }

    function resolveImageUrl(value) {
        const url = getImageUrl(value);
        if (!url) throw new Error('图片地址无效，请使用公开的 HTTPS 图片链接');
        return url;
    }

    async function fetchInPage(url) {
        try {
            const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(3000) });
            return response.ok ? await response.blob() : null;
        } catch {
            return null;
        }
    }

    async function fetchImage(url) {
        const host = new URL(url).hostname;
        const knownHost = isHxcyHost(host) || knownImageHosts.has(host);
        if (!knownHost) {
            const image = await fetchInPage(url);
            if (image?.size) return image;
        }
        const request = new Promise((resolve, reject) => {
            let timeout;
            let download;
            function complete(callback, value) {
                clearTimeout(timeout);
                callback(value);
            }
            // 匿名请求在 Chromium 中可能使用 fetch，届时油猴自己的超时选项不生效。
            if (!knownHost) {
                timeout = setTimeout(() => {
                    complete(reject, new Error(`${host} 图片读取超时`));
                    download?.abort();
                }, 8000);
            }
            download = GM_xmlhttpRequest({
                method: 'GET',
                url,
                anonymous: !knownHost,
                responseType: 'arraybuffer',
                timeout: 8000,
                onload({ status, response }) {
                    if (status >= 200 && status < 300 && response?.byteLength) {
                        complete(resolve, new Blob([response]));
                    } else {
                        complete(reject, new Error(`${host} 图片读取失败（HTTP ${status}）`));
                    }
                },
                onerror: () => complete(reject, new Error(`${host} 图片读取失败`)),
                onabort: () => complete(reject, new Error(`${host} 图片读取已取消`)),
                ontimeout: () => complete(reject, new Error(`${host} 图片读取超时`)),
            });
        });
        try {
            return await request;
        } catch (error) {
            if (knownHost) {
                const image = await fetchInPage(url);
                if (image?.size) return image;
            }
            throw error;
        }
    }

    async function decodeImage(blob) {
        const image = await createImageBitmap(blob).catch(() => {
            throw new Error('无法加载图片');
        });
        try {
            const canvas = document.createElement('canvas');
            const scale = Math.min(1, 2048 / Math.max(image.width, image.height));
            canvas.width = Math.max(1, Math.round(image.width * scale));
            canvas.height = Math.max(1, Math.round(image.height * scale));
            const context = canvas.getContext('2d', { willReadFrequently: true });
            context.fillStyle = '#fff';
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.imageSmoothingEnabled = false;
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
            return decodePixels(data, width, height);
        } finally {
            image.close();
        }
    }

    function decodePixels(data, width, height) {
        const result = jsQR(data, width, height, { inversionAttempts: 'attemptBoth' })
            || decodeDottedImage(data, width, height);
        if (!result) throw new Error('图片中未识别到二维码');
        return result.data;
    }

    // 彩色圆点码的定位框可能无法通过 jsQR 的行宽检测。先按颜色找到三个外框，
    // 再用它们估算网格，把圆点和圆角定位图案转换成标准二维码的方格。
    function findColoredFrame(mask, width, left, top, right, bottom) {
        let best = null;
        for (let y = top; y < bottom; y++) {
            for (let x = left; x < right; x++) {
                const start = y * width + x;
                if (!mask[start]) continue;
                mask[start] = 0;
                const pending = [start];
                let minX = x;
                let maxX = x;
                let minY = y;
                let maxY = y;
                while (pending.length) {
                    const index = pending.pop();
                    const px = index % width;
                    const py = Math.floor(index / width);
                    minX = Math.min(minX, px);
                    maxX = Math.max(maxX, px);
                    minY = Math.min(minY, py);
                    maxY = Math.max(maxY, py);
                    for (const next of [
                        px > left ? index - 1 : -1,
                        px + 1 < right ? index + 1 : -1,
                        py > top ? index - width : -1,
                        py + 1 < bottom ? index + width : -1,
                    ]) {
                        if (next < 0 || !mask[next]) continue;
                        mask[next] = 0;
                        pending.push(next);
                    }
                }
                const w = maxX - minX + 1;
                const h = maxY - minY + 1;
                if (minX === left || minY === top || maxX === right - 1 || maxY === bottom - 1) continue;
                if (Math.min(w, h) < 14 || w / h < 0.8 || w / h > 1.25) continue;
                const size = (w + h) / 2;
                if (!best || size > best.size) {
                    best = { x: (minX + maxX) / 2, y: (minY + maxY) / 2, size };
                }
            }
        }
        return best;
    }

    function decodeDottedImage(data, width, height) {
        const cornerWidth = Math.floor(width / 3);
        const cornerHeight = Math.floor(height / 3);
        for (const threshold of [100, 130]) {
            const mask = new Uint8Array(width * height);
            for (let index = 0; index < mask.length; index++) {
                mask[index] = Number(data[index * 4 + 2] < threshold);
            }
            const topLeft = findColoredFrame(mask, width, 0, 0, cornerWidth, cornerHeight);
            const topRight = findColoredFrame(mask, width, width - cornerWidth, 0, width, cornerHeight);
            const bottomLeft = findColoredFrame(mask, width, 0, height - cornerHeight, cornerWidth, height);
            if (!topLeft || !topRight || !bottomLeft) continue;

            const across = { x: topRight.x - topLeft.x, y: topRight.y - topLeft.y };
            const down = { x: bottomLeft.x - topLeft.x, y: bottomLeft.y - topLeft.y };
            const step = (topLeft.size + topRight.size + bottomLeft.size) / 21;
            const span = (Math.hypot(across.x, across.y) + Math.hypot(down.x, down.y)) / 2;
            const version = Math.round((span / step - 14) / 4) + 1;
            if (version < 1 || version > 40) continue;

            const size = 17 + 4 * version;
            const pixels = (size + 8) * 4;
            const normalized = new Uint8ClampedArray(pixels * pixels * 4).fill(255);
            for (let y = 0; y < size; y++) {
                for (let x = 0; x < size; x++) {
                    const u = (x - 3) / (size - 7);
                    const v = (y - 3) / (size - 7);
                    const px = Math.round(topLeft.x + across.x * u + down.x * v);
                    const py = Math.round(topLeft.y + across.y * u + down.y * v);
                    let dark = px >= 0 && px < width && py >= 0 && py < height
                        && data[(py * width + px) * 4 + 2] < threshold;
                    const frameDistance = Math.min(
                        Math.max(Math.abs(x - 3), Math.abs(y - 3)),
                        Math.max(Math.abs(x - size + 4), Math.abs(y - 3)),
                        Math.max(Math.abs(x - 3), Math.abs(y - size + 4)),
                    );
                    if (frameDistance <= 4) dark = frameDistance <= 1 || frameDistance === 3;
                    if (!dark) continue;
                    for (let row = 0; row < 4; row++) {
                        const first = (((y + 4) * 4 + row) * pixels + (x + 4) * 4) * 4;
                        for (let pixel = first; pixel < first + 16; pixel += 4) {
                            normalized[pixel] = normalized[pixel + 1] = normalized[pixel + 2] = 0;
                        }
                    }
                }
            }
            const result = jsQR(normalized, pixels, pixels, { inversionAttempts: 'dontInvert' });
            if (result) return result;
        }
        return null;
    }

    async function decodeImageUrl(address) {
        const blob = await fetchImage(resolveImageUrl(address));
        return decodeImage(blob);
    }

    function resolveDestination(text) {
        const message = '二维码内容不是有效的 HTTP(S) 链接';
        let url;
        try {
            url = new URL(text.trim());
        } catch {
            throw new Error(message);
        }
        if (!/^https?:$/.test(url.protocol) || url.username || url.password) {
            throw new Error(message);
        }
        return url;
    }

    function findCodeImage(link, post) {
        const walker = document.createTreeWalker(post, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
        let afterLabel = false;
        let beforeLink = true;
        let previousImage;
        while (walker.nextNode()) {
            const node = walker.currentNode;
            if (node.nodeName === 'A' && qrLabel.test(node.textContent.trim())) {
                if (!beforeLink) break;
                afterLabel = false;
                if (node === link) beforeLink = false;
                else previousImage = undefined;
            } else if (node.nodeType === Node.TEXT_NODE) {
                const text = node.textContent.trim();
                if (downloadCardLabel.test(text)) {
                    if (!beforeLink) break;
                    afterLabel = false;
                    previousImage = undefined;
                } else if (text.includes('提取码')) {
                    afterLabel = true;
                    if (beforeLink) previousImage = undefined;
                }
            } else if (afterLabel && node.nodeName === 'IMG') {
                const address = getImageUrl(node.closest('a[href]')?.href)
                    || getImageUrl(node.currentSrc || node.getAttribute('src'));
                if (!address) continue;
                if (!beforeLink) return address;
                previousImage = address;
                afterLabel = false;
            }
        }
        return previousImage;
    }

    function findCode(link, post) {
        const image = findCodeImage(link, post);
        if (image) return { image };

        const codes = new Set([...post.textContent.matchAll(codePattern)].map(match => match[1]));
        if (codes.size === 1) return { text: codes.values().next().value };
        return null;
    }

    // 部分帖子把二维码直接放在下载说明和提取码文字后面，并提供备用图床。
    function addInlineQrButtons(post) {
        const walker = document.createTreeWalker(post, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
        let inQrSection = false;
        let code;
        let images = [];
        const groups = [];
        function finishGroup() {
            if (images.length) groups.push({ code, images });
            images = [];
            code = undefined;
        }
        while (walker.nextNode()) {
            const node = walker.currentNode;
            if (node.nodeType === Node.TEXT_NODE) {
                const text = node.textContent.trim();
                if (/二维码\s*下载|下载\s*二维码/.test(text)) {
                    finishGroup();
                    inQrSection = true;
                } else if (downloadCardLabel.test(text)) {
                    finishGroup();
                    inQrSection = false;
                }
                const nextCode = inQrSection && [...text.matchAll(codePattern)][0]?.[1];
                if (nextCode && nextCode !== code) {
                    finishGroup();
                    code = nextCode;
                }
            } else if (code && node.matches('a[href]') && getImageUrl(node.href)
                && !qrLabel.test(node.textContent.trim()) && /\.(?:png|webp|jpe?g)$/i.test(node.pathname)
                && node.querySelector('img')) {
                images.push(node);
            }
        }
        finishGroup();
        for (const group of groups) {
            for (const link of group.images) {
                addOpenButton(link, post, { text: group.code }, group.images.filter(image => image !== link));
            }
        }
        return groups.length > 0;
    }

    function findDownloadCardQr(post) {
        const walker = document.createTreeWalker(post, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
        let imageLink;
        let inDownloadCard = false;
        let afterCodeLabel = false;
        let code;
        while (walker.nextNode()) {
            const node = walker.currentNode;
            if (node.nodeType === Node.TEXT_NODE) {
                const text = node.textContent.trim();
                if (text === '可用下载地址') inDownloadCard = true;
                if (!inDownloadCard) continue;
                if (text === '提取码') afterCodeLabel = true;
                else if (afterCodeLabel && /^[a-z0-9]{4,6}$/i.test(text)) code = text;
            } else if (node.matches('a[href]')) {
                if (inDownloadCard && node.pathname.startsWith('/hxcy-go/')) {
                    return imageLink && code ? { link: imageLink, text: code } : null;
                }
                if (!inDownloadCard && node.hostname === 'cdnimg.hxcy.top' && node.querySelector('img')) {
                    imageLink = node;
                }
            }
        }
        return null;
    }

    async function decodeLink(link, mirrors, code) {
        const failures = new Set();
        for (const source of [link, ...mirrors]) {
            const loadedImage = source.querySelector('img');
            const addresses = new Set([source.href, loadedImage?.currentSrc].filter(Boolean));
            for (const address of addresses) {
                if (!getImageUrl(address)) continue;
                try {
                    const destination = resolveDestination(await decodeImageUrl(address));
                    const password = destination.searchParams.get('pwd');
                    if (source !== link && (!shareStorageKey(destination) || (password && password !== code))) {
                        throw new Error('备用二维码与本组提取码不匹配');
                    }
                    return destination;
                } catch (error) {
                    failures.add(error.message);
                }
            }
        }
        throw new Error([...failures].join('；') || '未找到可读取的二维码图片');
    }

    async function addDownloadCardQrButton(post) {
        const card = findDownloadCardQr(post);
        if (!card) return;
        try {
            const destination = await decodeLink(card.link, [], card.text);
            if (shareStorageKey(destination)) addOpenButton(card.link, post, { text: card.text }, [], destination.href);
        } catch {
            // 卡片上方也可能是普通截图，只有二维码解码成功时才添加按钮。
        }
    }

    function isYejiangPost(post) {
        const authorLinks = post.querySelectorAll('#post-header a[href*="/author/"], header a[href*="/author/"]');
        return [...authorLinks].some(author => author.textContent.trim() === '忍叶忍');
    }

    function shareStorageKey(url) {
        if (!['pan.baidu.com', 'yun.baidu.com'].includes(url.hostname)) return null;
        const sharePath = url.pathname.match(/^\/s\/([a-z0-9_-]+)\/?$/i);
        const token = sharePath
            ? sharePath[1].replace(/^1/, '')
            : url.pathname === '/share/init' ? url.searchParams.get('surl') : null;
        return token && /^[a-z0-9_-]+$/i.test(token) ? 'hxcy-code:' + token : null;
    }

    // 短链返回 302。用最终分享地址关联提取码，避免不同帖子之间串码。
    async function resolveShareRedirect(url) {
        if (url.origin !== 'https://326462.xyz' || !/^\/g\/[a-z0-9_-]+$/i.test(url.pathname)) return url;
        return new Promise(resolve => {
            const fallback = () => resolve(url);
            function handleResponse({ finalUrl, responseHeaders } = {}) {
                const header = responseHeaders?.match(/^location:\s*(\S+)/im);
                for (const address of [finalUrl, header?.[1]]) {
                    if (!address) continue;
                    try {
                        const target = resolveDestination(address);
                        if (shareStorageKey(target)) return resolve(target);
                    } catch {
                        continue;
                    }
                }
                fallback();
            }
            GM_xmlhttpRequest({
                method: 'GET',
                url: url.href,
                timeout: 6000,
                onload: handleResponse,
                onerror: handleResponse,
                ontimeout: fallback,
                onabort: fallback,
            });
        });
    }

    async function openDestination(url, code, useAuthorDefault) {
        const destination = await resolveShareRedirect(url);
        const key = shareStorageKey(destination);
        if (key) await GM.deleteValue(pendingKey);
        if (key && useAuthorDefault && !destination.searchParams.get('pwd')) {
            destination.searchParams.set('pwd', code?.text || 'yezi');
        }
        if (!key && destination.origin === 'https://326462.xyz' && destination.pathname.startsWith('/g/')
            && code?.image) {
            // 浏览器能跟随短链，但请求未必能读到最终地址。只保留单次、短时的图片提示。
            const previous = await GM.getValue(pendingKey);
            const expiresAt = Date.now() + 20000;
            const pending = previous?.expiresAt > Date.now() && previous.image !== code.image
                ? { expiresAt }
                : { image: code.image, source: pageUrl.pathname, expiresAt };
            await GM.setValue(pendingKey, pending);
        } else if (key && code && !useAuthorDefault) {
            await GM.setValue(key, { ...code, expiresAt: Date.now() + 120000 });
        } else if (key) {
            await GM.deleteValue(key);
        }
        GM_openInTab(destination.href, { active: true });
    }

    function placePanelByCodeInput(panel) {
        const selector = 'input[placeholder*="提取码"], input[aria-label*="提取码"], input#accessCode, input[name="pwd"], input[maxlength="4"]';
        const gap = 12;
        let frame = 0;

        function position() {
            const { clientWidth: width, clientHeight: height } = document.documentElement;
            const input = [...document.querySelectorAll(selector)].find(element => {
                const rect = element.getBoundingClientRect();
                return rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0
                    && rect.left < width && rect.top < height
                    && getComputedStyle(element).visibility === 'visible';
            });
            panel.style.visibility = input ? 'visible' : 'hidden';
            if (!input) return;

            const rect = input.getBoundingClientRect();
            const { width: panelWidth, height: panelHeight } = panel.getBoundingClientRect();
            let left = rect.right + gap;
            let top = rect.top + (rect.height - panelHeight) / 2;

            if (left + panelWidth > width - gap) {
                if (rect.left - gap - panelWidth >= gap) {
                    left = rect.left - gap - panelWidth;
                } else {
                    left = rect.left;
                    top = rect.top - gap - panelHeight;
                    if (top < gap) top = rect.bottom + gap;
                }
            }
            panel.style.left = Math.max(gap, Math.min(left, width - panelWidth - gap)) + 'px';
            panel.style.top = Math.max(gap, Math.min(top, height - panelHeight - gap)) + 'px';
        }

        function schedulePosition() {
            if (frame) return;
            frame = requestAnimationFrame(() => {
                frame = 0;
                position();
            });
        }

        const mutations = new MutationObserver(schedulePosition);
        mutations.observe(document.body, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ['class', 'hidden', 'placeholder', 'aria-label'],
        });
        const sizes = new ResizeObserver(schedulePosition);
        sizes.observe(panel);
        sizes.observe(document.body);
        window.addEventListener('resize', schedulePosition);
        window.addEventListener('scroll', schedulePosition, true);
        position();

        return () => {
            cancelAnimationFrame(frame);
            mutations.disconnect();
            sizes.disconnect();
            window.removeEventListener('resize', schedulePosition);
            window.removeEventListener('scroll', schedulePosition, true);
        };
    }

    async function showCodeOnSharePage(key) {
        if (!key) return;
        let code = await GM.getValue(key);
        if (!code && pageUrl.pathname === '/share/init') {
            const pending = await GM.getValue(pendingKey);
            if (pending) {
                await GM.deleteValue(pendingKey);
                if (pending.image && pending.expiresAt > Date.now()) {
                    code = { ...pending, expiresAt: Date.now() + 120000 };
                    await GM.setValue(key, code);
                }
            }
        }
        if (!code) return;
        if (Date.now() > code.expiresAt) {
            await GM.deleteValue(key);
            return;
        }
        // /s/ 页面可能再次导航到 /share/init，保留同一分享的记录直到关闭或过期。
        const shareKey = shareStorageKey(pageUrl);
        if (shareKey && key !== shareKey) {
            await GM.setValue(shareKey, code);
            await GM.deleteValue(key);
        }
        const activeKey = shareKey || key;
        const expiry = setTimeout(async () => {
            const current = await GM.getValue(activeKey);
            if (current?.expiresAt === code.expiresAt) await GM.deleteValue(activeKey);
        }, Math.max(0, code.expiresAt - Date.now()));

        const panel = document.createElement('aside');
        panel.setAttribute('aria-label', '提取码');
        panel.style.cssText = 'position:fixed;visibility:hidden;z-index:2147483647;box-sizing:border-box;'
            + 'max-width:min(420px,calc(100vw - 24px));padding:12px;background:#fff;color:#172033;'
            + 'border:1px solid #cbd5e1;border-radius:8px;box-shadow:0 4px 18px #0002;font:14px/1.5 system-ui,sans-serif';
        const close = document.createElement('button');
        close.type = 'button';
        close.textContent = '关闭';
        close.style.cssText = 'float:right;margin-inline-start:12px;cursor:pointer';
        const heading = document.createElement('strong');
        heading.textContent = code.source ? '最近打开的帖子 ' + code.source + ' · 请核对提取码' : '提取码';
        const content = document.createElement('div');
        content.style.marginBlockStart = '8px';
        panel.append(close, heading, content);
        document.body.append(panel);
        const stopPositioning = placePanelByCodeInput(panel);
        close.addEventListener('click', () => {
            stopPositioning();
            panel.remove();
            clearTimeout(expiry);
            void GM.deleteValue(activeKey);
        });

        if (code.text) {
            content.textContent = code.text;
            return;
        }

        content.textContent = '正在加载图片…';
        try {
            const image = await createImageBitmap(await fetchImage(resolveImageUrl(code.image)));
            try {
                const canvas = document.createElement('canvas');
                canvas.width = image.width;
                canvas.height = image.height;
                canvas.style.cssText = 'display:block;max-width:100%;height:auto';
                canvas.setAttribute('role', 'img');
                canvas.setAttribute('aria-label', '帖子中的提取码图片');
                canvas.getContext('2d').drawImage(image, 0, 0);
                content.replaceChildren(canvas);
            } finally {
                image.close();
            }
        } catch {
            if (new URL(code.image).hostname === 'img.326462.xyz') {
                const original = document.createElement('img');
                original.alt = '帖子中的提取码图片';
                original.style.cssText = 'display:block;max-width:100%;height:auto';
                original.onerror = () => { content.textContent = '提取码图片加载失败，请在原帖查看。'; };
                original.src = code.image;
                content.replaceChildren(original);
                return;
            }
            content.textContent = '提取码图片加载失败，请在原帖查看。';
        }
    }

    function addOpenButton(link, post, inlineCode, mirrors = [], decodedHref) {
        const button = inlineCode ? document.createElement('button') : link.cloneNode(true); 
        let caption;
        let captionText;
        if (inlineCode) {
            button.type = 'button';
            captionText = '打开链接';
            caption = document.createTextNode(captionText);
            button.append(caption);
        } else {
            for (const { name } of [...button.attributes]) {
                if (name !== 'class' && name !== 'style') button.removeAttribute(name);
            }
            button.href = '#';
            const labels = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
            while (labels.nextNode()) {
                const label = labels.currentNode;
                if (!label.textContent.includes('二维码')) continue;
                caption = label;
                captionText = label.textContent.replace('二维码', '打开链接');
                label.textContent = captionText;
            }
        }
        button.style.marginInlineStart = '0.5em';
        button.addEventListener('click', async event => {
            event.preventDefault();
            event.stopPropagation();
            if (button.getAttribute('aria-busy') === 'true') return;

            button.setAttribute('aria-busy', 'true');
            button.title = '正在解析二维码…';
            if (caption) caption.textContent = '处理中…';
            try {
                const code = inlineCode || findCode(link, post);
                const useAuthorDefault = isYejiangPost(post);
                let destination;
                try {
                    destination = decodedHref ? new URL(decodedHref) : await decodeLink(link, mirrors, inlineCode?.text);
                } catch (error) {
                    // 读图失败时，仅使用已确认指向网盘的同名短链。
                    const match = link.origin === 'https://img.326462.xyz'
                        && link.pathname.match(/^\/i\/([a-f0-9]{32})\.png$/i);
                    if (!match || !/图片读取失败|图片读取超时/.test(error.message)) throw error;
                    destination = await resolveShareRedirect(new URL('https://326462.xyz/g/' + match[1]));
                    if (!shareStorageKey(destination)) throw error;
                }
                const sourceImage = getImageUrl(link.href);
                if (destination.href === pageUrl.href || (sourceImage && sourceImage === getImageUrl(destination.href))) {
                    throw new Error('二维码没有提供有效的跳转地址');
                }
                await openDestination(destination, code, useAuthorDefault);
            } catch (error) {
                window.alert(error.message || '解析失败');
            } finally {
                button.removeAttribute('aria-busy');
                button.removeAttribute('title');
                if (caption) caption.textContent = captionText;
            }
        });
        link.after(button);
    }

    onPageReady(() => {
        for (const post of document.querySelectorAll('[id^="post-"]')) {
            if (!/^post-\d+$/.test(post.id)) continue;
            let hasQrLink = false;
            for (const link of post.querySelectorAll('a[href]')) {
                if (qrLabel.test(link.textContent.trim()) && getImageUrl(link.href)) {
                    hasQrLink = true;
                    addOpenButton(link, post);
                }
            }
            const hasInlineQr = addInlineQrButtons(post);
            if (!hasQrLink && !hasInlineQr) void addDownloadCardQrButton(post);
        }
    });

    GM_registerMenuCommand('解析二维码图片', async () => {
        const address = window.prompt('请输入二维码图片地址')?.trim();
        if (!address) return;
        try {
            const text = await decodeImageUrl(address);
            window.prompt('二维码内容，可手动复制', text);
        } catch (error) {
            window.alert(error.message || '解析失败');
        }
    });
})();

