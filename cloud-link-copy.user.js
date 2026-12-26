// ==UserScript==
// @name         网盘链接快捷复制
// @namespace    https://tampermonkey.net/
// @version      0.2.8
// @description  在 Hentai Sharing 和 HentaiBanchi 的网盘链接旁添加复制按钮
// @match        *://hentai-sharing.net/*
// @match        *://www.hentai-sharing.net/*
// @match        *://hentaibanchi.com/*
// @match        *://www.hentaibanchi.com/*
// @run-at       document-idle
// @noframes
// @grant        GM.setClipboard
// ==/UserScript==

(() => {
    'use strict';

    const sites = new Map([
        ['hentai-sharing.net', {
            contentSelector: 'article .entry',
            getEncodedTarget: ({ pathname }) => pathname.startsWith('/nyaa/')
                ? decodeURIComponent(pathname.slice('/nyaa/'.length)).replace(/\/$/, '')
                : null,
        }],
        ['hentaibanchi.com', {
            contentSelector: 'article .entry-content',
            getEncodedTarget: ({ pathname, searchParams }) => /^\/go\/?$/.test(pathname)
                ? searchParams.get('url')
                : null,
        }],
    ]);
    const siteHost = location.hostname.replace(/^www\./, '');
    const site = sites.get(siteHost);
    if (!site) return;

    const downloadHeading = /^download(?:\s*\/\s*下載\s*\/\s*ダウンロード)?\s*[:：]?$/i;
    const versionLine = /^(?:ver(?:sion)?\.?\s*\d|バージョン\s*\d)/i;

    const recoveryRecordLine = /^\(?\+?\s*\d+(?:[.,]\d+)?\s*%\s*recovery\s+record\)?$/i;

    const controlsByAnchor = new Map();
    let scanScheduled = false;

    function getHttpUrl(value) {
        if (!value) return null;
        try {
            const url = new URL(value, document.baseURI);
            return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url : null;
        } catch {
            return null;
        }
    }

    function resolveCloudUrl(link) {
        const url = getHttpUrl(link.getAttribute('href'));
        if (!url) return null;
        if (url.hostname.replace(/^www\./, '') !== siteHost) return url;

        try {
            const payload = site.getEncodedTarget(url);
            if (!payload) return null;

            // Query parsing treats an unescaped plus sign as a space.
            const base64 = payload.replace(/[ -]/g, '+').replace(/_/g, '/');
            const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
            const destination = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
            return /^https?:\/\//i.test(destination) ? getHttpUrl(destination) : null;
        } catch {
            return null;
        }
    }

    async function writeClipboard(text) {
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            await GM.setClipboard(text, 'text');
        }
    }

    const copyStyles = document.createElement('style');
    copyStyles.textContent = `
        button.cloud-link-copy-button {
            all: unset;
            box-sizing: border-box;
            position: relative;
            display: inline-grid;
            place-items: center;
            width: 24px;
            height: 24px;
            border-radius: 5px;
            color: inherit;
            opacity: 0.72;
            vertical-align: middle;
            cursor: pointer;
            font: bold 15px/1 system-ui, sans-serif;
        }
        button.cloud-link-copy-button:hover {
            background: color-mix(in srgb, currentColor 10%, transparent);
            opacity: 1;
        }
        button.cloud-link-copy-button:focus-visible {
            outline: 2px solid currentColor;
            outline-offset: 1px;
            opacity: 1;
        }
        button.cloud-link-copy-button:disabled { cursor: wait; }
        .cloud-link-copy-button[data-state="ready"]::before,
        .cloud-link-copy-button[data-state="ready"]::after {
            content: "";
            position: absolute;
            box-sizing: border-box;
            width: 9px;
            height: 11px;
            border: 1.5px solid currentColor;
            border-radius: 2px;
        }
        .cloud-link-copy-button[data-state="ready"]::before {
            top: 8px;
            left: 5px;
            clip-path: polygon(0 0, 22% 0, 22% 75%, 100% 75%, 100% 100%, 0 100%);
        }
        .cloud-link-copy-button[data-state="ready"]::after { top: 5px; left: 9px; }
        .cloud-link-copy-button[data-state="busy"]::before { content: "…"; }
        .cloud-link-copy-button[data-state="copied"]::before { content: "✓"; }
        .cloud-link-copy-button[data-state="error"]::before { content: "!"; }
        .cloud-link-copy-status {
            position: absolute;
            width: 1px;
            height: 1px;
            overflow: hidden;
            clip-path: inset(50%);
            white-space: nowrap;
        }
    `;
    document.head.append(copyStyles);

    function createCopyControls(getLinks, isBatch) {
        const controls = document.createElement('span');
        controls.className = 'cloud-link-copy-controls';
        controls.style.marginInlineStart = '0.4em';

        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'cloud-link-copy-button';
        const label = isBatch ? '复制全部分卷链接' : '复制网盘地址';
        button.setAttribute('aria-label', label);

        const status = document.createElement('span');
        status.className = 'cloud-link-copy-status';
        status.setAttribute('role', 'status');

        function setState(state, message = '') {
            button.dataset.state = state;
            button.title = message || label;
            status.textContent = message;
        }
        setState('ready');

        const copyField = document.createElement(isBatch ? 'textarea' : 'input');
        if (isBatch) copyField.rows = 3;
        else copyField.type = 'text';
        copyField.readOnly = true;
        copyField.hidden = true;
        copyField.setAttribute('aria-label', '网盘地址，按 Ctrl+C 复制');
        copyField.style.marginInlineStart = '0.4em';
        controls.append(button, status, copyField);

        let resetTimer;
        button.addEventListener('click', async (event) => {
            event.stopPropagation();
            clearTimeout(resetTimer);
            copyField.hidden = true;

            const addresses = getLinks().map((link) => resolveCloudUrl(link)?.href);
            if (addresses.some((address) => !address)) {
                setState('error', isBatch ? '有分卷地址无法解析' : '未找到地址');
            } else {
                const text = addresses.join('\n');
                button.disabled = true;
                setState('busy', '复制中…');
                try {
                    await writeClipboard(text);
                    setState('copied', '已复制');
                } catch (error) {
                    console.warn('[网盘链接快捷复制]', error);
                    setState('error', '按 Ctrl+C 复制');
                    copyField.value = text;
                    copyField.hidden = false;
                    copyField.focus();
                    copyField.select();
                } finally {
                    button.disabled = false;
                }
            }

            if (copyField.hidden) {
                resetTimer = setTimeout(() => setState('ready'), 1600);
            }
        });
        return controls;
    }

    function textLinks(container) {
        return [...container.querySelectorAll('a[href]')].filter((link) =>
            link.textContent.trim() && !link.parentElement.closest('a[href]'));
    }

    function* downloadLineNodes(container, links) {
        for (const node of container.childNodes) {
            if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) yield node;
            if (node.nodeType !== Node.ELEMENT_NODE) continue;
            if (links.has(node)) {
                yield node;
                continue;
            }
            if (node.matches('a, button, [role="button"], [aria-hidden="true"], [hidden], .cloud-link-copy-controls')) continue;
            if (node.matches('br')) {
                yield null;
                continue;
            }

            const block = node.matches('div, p, li, ul, ol');
            if (block) yield null;
            yield* downloadLineNodes(node, links);
            if (block) yield null;
        }
    }

    function addCopyTargets(targets, container, links) {
        for (const link of links) targets.set(link, [link]);
        if (links.length < 2) return;

        const linkSet = new Set(links);
        const groups = [];
        let group = null;
        let label = null;
        let lineLinks = [];
        for (const node of [...downloadLineNodes(container, linkSet), null]) {
            if (node) {
                if (linkSet.has(node)) lineLinks.push(node);
                else label = node;
                continue;
            }

            if (lineLinks.length) {
                if (group) {
                    // A line can also contain an auxiliary RJ-code link.
                    const parts = lineLinks.filter((link) => /part[\s._-]*\d+/i.test(link.textContent));
                    group.links.push(...(parts.length ? parts : lineLinks));
                }
            } else if (label) {
                const title = label.textContent.trim();
                if (downloadHeading.test(title) || versionLine.test(title) || recoveryRecordLine.test(title)) {
                    group = null;
                } else {
                    group = { label, links: [] };
                    groups.push(group);
                }
            }
            label = null;
            lineLinks = [];
        }

        for (const { label, links } of groups) {
            if (links.length > 1) targets.set(label, links);
        }
    }

    function* downloadRows(headingBlock) {
        for (let row = headingBlock.nextElementSibling; row; row = row.nextElementSibling) {
            // HentaiBanchi can wrap the download paragraphs in a separate div.
            if (row.matches('div') && row.firstElementChild?.matches('p, ul, ol')) {
                yield* row.children;
            } else {
                yield row;
            }
        }
    }

    function findCopyTargets() {
        const targets = new Map();
        for (const content of document.querySelectorAll(site.contentSelector)) {
            const headings = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
            while (headings.nextNode()) {
                const heading = headings.currentNode;
                if (!downloadHeading.test(heading.textContent.trim())) continue;
                if (heading.parentElement.closest('a, script, style')) continue;

                // The heading can be on the first line of the link block or in its own row.
                const block = heading.parentElement.closest('p, div, h1, h2, h3, h4, h5, h6');
                if (!block || !content.contains(block)) continue;

                if (!downloadHeading.test(block.textContent.trim())) {
                    const links = textLinks(block).filter((link) =>
                        heading.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING);
                    addCopyTargets(targets, block, links);
                    continue;
                }

                for (const row of downloadRows(block)) {
                    if (row.matches('hr') && block.parentElement !== content) continue;
                    if (!row.matches('p, ul, ol')) break;
                    const rowLinks = textLinks(row);
                    const rowText = row.textContent.trim();
                    if (!rowLinks.length && rowText && !versionLine.test(rowText) && !recoveryRecordLine.test(rowText)) break;
                    addCopyTargets(targets, row, rowLinks);
                }
            }
        }
        return targets;
    }

    function scanLinks() {
        const targets = findCopyTargets();
        for (const [anchor, links] of targets) {
            let entry = controlsByAnchor.get(anchor);
            if (!entry) {
                entry = { links };
                entry.controls = createCopyControls(() => entry.links, links.length > 1);
                controlsByAnchor.set(anchor, entry);
            }
            entry.links = links;
            if (anchor.nextSibling !== entry.controls) anchor.after(entry.controls);
        }

        for (const [anchor, entry] of controlsByAnchor) {
            if (targets.has(anchor)) continue;
            entry.controls.remove();
            controlsByAnchor.delete(anchor);
        }
    }

    function scheduleScan() {
        if (scanScheduled) return;
        scanScheduled = true;
        requestAnimationFrame(() => {
            scanScheduled = false;
            scanLinks();
        });
    }

    scanLinks();
    const observer = new MutationObserver(scheduleScan);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['href'] });
})();

