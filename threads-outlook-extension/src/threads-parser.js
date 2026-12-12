(() => {
  'use strict';

  const WEEKDAYS_ZH = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
  const AVATAR_COLORS = [
    '#1b4d7a', '#2b579a', '#1c5d58', '#5c3c6b',
    '#7a3b2e', '#365838', '#4a4e69', '#1e6091'
  ];

  const liveNodeMap = new Map();
  const expandRepliesBtnMap = new Map();
  const videoNodeMap = new Map();

  function hashColor(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    }
    return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
  }

  function formatTimeParts(date) {
    if (!date || Number.isNaN(date.getTime())) {
      return {
        bucket: '今天',
        timeLabel: '剛剛',
        fullTimeLabel: '今天'
      };
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfYesterday = new Date(startOfToday.getTime() - 86400000);
    const startOfWeek = new Date(startOfToday.getTime() - 6 * 86400000);

    const hours = date.getHours();
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const period = hours < 12 ? '上午' : '下午';
    const hour12 = String(hours % 12 || 12).padStart(2, '0');
    const hm = `${period} ${hour12}:${minutes}`;
    const wd = WEEKDAYS_ZH[date.getDay()];
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');

    let bucket = '更早';
    let timeLabel = `${yyyy}/${mm}/${dd}`;

    if (date >= startOfToday) {
      bucket = '今天';
      timeLabel = hm;
    } else if (date >= startOfYesterday) {
      bucket = '昨天';
      timeLabel = `${wd} ${hm}`;
    } else if (date >= startOfWeek) {
      bucket = '本週';
      timeLabel = `${wd} ${hm}`;
    }

    return {
      bucket,
      timeLabel,
      fullTimeLabel: `${wd} ${yyyy}/${mm}/${dd} ${hm}`
    };
  }

  function isOwnedBy(node, container) {
    return node.closest('[data-pressable-container="true"]') === container;
  }

  function getSvgActionLabel(btn) {
    const aria = btn.getAttribute('aria-label');
    if (aria) return aria.trim();
    const svg = btn.querySelector('svg');
    if (!svg) return '';
    return (
      svg.getAttribute('aria-label') ||
      svg.querySelector('title')?.textContent ||
      ''
    ).trim();
  }

  function getButtonNumericText(btn) {
    // Collect text excluding <svg> (so <svg><title>讚</title></svg> never leaks into counts)
    const parts = [];
    const walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (node.parentElement?.closest('svg')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let n;
    while ((n = walker.nextNode())) {
      const t = n.nodeValue.trim();
      if (t) parts.push(t);
    }
    const joined = parts.join(' ').trim();
    const match = joined.match(/[\d,.]+\s*[KkMm萬千]?/);
    return match ? match[0].replace(/\s+/g, '') : '';
  }

  function extractActions(container) {
    const result = {
      likeCount: '',
      replyCount: '',
      repostCount: '',
      shareCount: '',
      isLiked: false,
      likeBtn: null,
      replyBtn: null,
      repostBtn: null
    };

    const buttons = Array.from(container.querySelectorAll('[role="button"], button'))
      .filter((b) => isOwnedBy(b, container));

    for (const btn of buttons) {
      const label = getSvgActionLabel(btn);
      if (!label) continue;
      const countText = getButtonNumericText(btn);

      if (/^(Like|Unlike|讚|取消讚|喜歡|收回讚)/i.test(label)) {
        result.likeBtn = btn;
        result.likeCount = countText;
        const svg = btn.querySelector('svg');
        const fill = svg ? getComputedStyle(svg).color : '';
        result.isLiked =
          /^(Unlike|取消讚|收回讚)/i.test(label) ||
          /255,\s*(0|48),\s*(52|64)/.test(fill);
      } else if (/^(Comment|Reply|留言|回覆)/i.test(label)) {
        result.replyBtn = btn;
        result.replyCount = countText;
      } else if (/^(Repost|Remove repost|轉發|移除轉發)/i.test(label)) {
        result.repostBtn = btn;
        result.repostCount = countText;
      } else if (/^(Share|分享)/i.test(label)) {
        result.shareCount = countText;
      }
    }

    return result;
  }

  function rectsOverlapMostly(a, b) {
    if (!a || !b || a.width === 0 || a.height === 0 || b.width === 0 || b.height === 0) return false;
    const xOverlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
    const yOverlap = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    const overlapArea = xOverlap * yOverlap;
    const minArea = Math.min(a.width * a.height, b.width * b.height);
    return minArea > 0 && overlapArea / minArea > 0.65;
  }

  // Overlays drawn on a video (e.g. an Instagram watermark) sit in ancestors of
  // the <video> that have the same size as it, often 10+ levels up.
  function getVideoBox(video, container) {
    const vRect = video.getBoundingClientRect();
    let box = video.parentElement || video;
    if (vRect.width < 20 || vRect.height < 20) return box;
    for (let cur = video.parentElement; cur && cur !== container; cur = cur.parentElement) {
      const r = cur.getBoundingClientRect();
      if (Math.abs(r.width - vRect.width) > 4 || Math.abs(r.height - vRect.height) > 4) break;
      box = cur;
    }
    return box;
  }

  function getVideoOverlayTexts(container) {
    const texts = new Set();
    for (const v of container.querySelectorAll('video')) {
      if (!isOwnedBy(v, container)) continue;
      const box = getVideoBox(v, container);
      (box.innerText || '').split('\n').map((t) => t.trim()).filter(Boolean).forEach((t) => texts.add(t));
    }
    return texts;
  }

  function extractMedia(container, authorAvatarSrc, postId, isNested) {
    const videos = [];
    const images = [];
    const seenSrc = new Set();
    const videoThumbSrcs = new Set();
    const videoRects = [];

    const videoEls = Array.from(container.querySelectorAll('video'))
      .filter((v) => isOwnedBy(v, container));

    for (let idx = 0; idx < videoEls.length; idx++) {
      const v = videoEls[idx];
      const rawSrc = v.currentSrc || v.src || v.querySelector('source')?.src || '';
      const isBlob = /^blob:/i.test(rawSrc);
      const vRect = v.getBoundingClientRect();
      const hasBox = vRect.width > 20 && vRect.height > 20;
      if (hasBox) videoRects.push(vRect);

      let poster = v.poster || '';
      const wrapper = v.closest('[role="button"]') || v.parentElement?.parentElement || v.parentElement;
      if (wrapper && container.contains(wrapper)) {
        wrapper.querySelectorAll('img').forEach((im) => {
          if (im.src) {
            videoThumbSrcs.add(im.src);
            if (!poster) poster = im.src;
          }
        });
      }

      // Threads streams videos via MSE (MediaSource) behind blob: URLs.
      // Copying a blob: URL onto a new <video> element always fails (revoked or
      // already attached to Threads' own <video>), producing failed blob: requests
      // with "Provisional headers are shown". Keep a reference to the live <video>
      // and mirror its frames via captureStream() instead.
      const playableSrc = isBlob ? '' : rawSrc;
      const isLiveStream = isBlob || !playableSrc;
      const videoKey = `${isNested ? 'q:' : ''}${postId}:v:${idx}`;

      if (playableSrc || isBlob || poster || hasBox) {
        videoNodeMap.set(videoKey, {
          video: v,
          container,
          idx,
          postId: isNested ? '' : postId
        });
        videos.push({
          src: playableSrc,
          poster,
          videoKey,
          isLiveStream
        });
      }
    }

    const imgEls = Array.from(container.querySelectorAll('img'))
      .filter((img) => isOwnedBy(img, container));

    for (const img of imgEls) {
      const src = img.src || '';
      if (!src || seenSrc.has(src) || videoThumbSrcs.has(src)) continue;
      if (authorAvatarSrc && src === authorAvatarSrc) continue;

      const alt = (img.alt || '').toLowerCase();
      if (
        alt.includes('profile picture') ||
        alt.includes('大頭貼') ||
        alt.includes('頭像')
      ) {
        continue;
      }

      const parentLink = img.closest('a');
      if (parentLink) {
        const href = parentLink.getAttribute('href') || '';
        if (/^\/@[^/]+\/?$/.test(href)) continue;
        if (href.startsWith('https://l.threads.com/') || href.startsWith('http')) {
          continue;
        }
      }

      // Skip video poster thumbnails that visually overlap a <video> element
      if (videoRects.length > 0) {
        const iRect = img.getBoundingClientRect();
        if (videoRects.some((vr) => rectsOverlapMostly(iRect, vr))) continue;
      }

      const w = img.naturalWidth || img.width || 0;
      const h = img.naturalHeight || img.height || 0;
      if ((w > 0 && w < 44) && (h > 0 && h < 44)) continue;
      // Inline GIF emoji in the text: a 200x200 GIPHY file shown at ~28px.
      const shown = img.getBoundingClientRect();
      if (shown.width > 0 && shown.width < 44 && shown.height > 0 && shown.height < 44) continue;

      seenSrc.add(src);
      images.push({ src, alt: img.alt || '' });
    }

    return { images, videos };
  }

  function extractLinkCards(container) {
    const cards = [];
    const seen = new Set();
    const links = Array.from(container.querySelectorAll('a[href]'))
      .filter((a) => isOwnedBy(a, container));

    for (const a of links) {
      const href = a.getAttribute('href') || '';
      if (!href.startsWith('http://') && !href.startsWith('https://')) continue;
      if (href.includes('threads.com/@') || href.includes('threads.net/@')) continue;

      const imgEl = a.querySelector('img');
      let thumb = imgEl?.src || '';
      if (!thumb) {
        const bgNode = Array.from(a.querySelectorAll('[style*="background-image"]'))[0];
        const m = bgNode?.style?.backgroundImage?.match(/url\(["']?([^"')]+)["']?\)/);
        if (m) thumb = m[1];
      }

      const hasPreviewImg = Boolean(thumb);
      const text = (a.innerText || '').trim();
      const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
      const isCardLike = hasPreviewImg || lines.length >= 2;
      if (!isCardLike) continue;

      let displayUrl = href;
      try {
        const u = new URL(href);
        if (u.hostname === 'l.threads.com' && u.searchParams.get('u')) {
          displayUrl = u.searchParams.get('u');
        }
      } catch (_) {
        // Keep original href
      }

      if (seen.has(displayUrl)) continue;
      seen.add(displayUrl);

      let fallbackDomain = displayUrl;
      try {
        fallbackDomain = new URL(displayUrl).hostname.replace(/^www\./, '');
      } catch (_) {
        // Keep displayUrl
      }

      const firstLooksDomain = lines[0] && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(lines[0]);
      const domain = firstLooksDomain ? lines[0] : fallbackDomain;
      const contentLines = firstLooksDomain ? lines.slice(1) : lines;
      const title = contentLines[0] || displayUrl;
      const subtitle = contentLines.slice(1).join(' · ');

      cards.push({
        url: displayUrl,
        domain,
        title,
        subtitle,
        thumb
      });
    }

    return cards;
  }

  const BLOCK_TAGS = new Set(['DIV', 'P', 'BR', 'LI', 'SECTION', 'ARTICLE', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);

  const STRIP_BTN_ARIA_RE = /^(Like|Unlike|Comment|Reply|Repost|Remove repost|Share|Save|Unsave|Bookmark|More|Audio|Mute|Unmute|讚|取消讚|留言|回覆|轉發|分享|儲存|已儲存|取消儲存|收藏|更多|翻譯|Translate|See translation|See original|查看翻譯|顯示原文|顯示更多|See more)/i;
  const STRIP_BTN_TEXT_RE = /^(Translate|翻譯|查看翻譯|顯示原文|儲存|已儲存|取消儲存|收藏|讚|留言|回覆|轉發|分享|更多|Audio is muted|已靜音|Follow|追蹤|Following|追蹤中|AI\s*內容|AI\s*info|\d+\s*\/\s*\d+)$/i;

  const ACTION_LABEL_RE = /^(Like|Unlike|Comment|Reply|Repost|Remove repost|Share|讚|取消讚|收回讚|留言|回覆|轉發|移除轉發|分享)/i;
  const LIKE_LABEL_RE = /^(Like|Unlike|讚|取消讚|收回讚)/i;

  // The action bar is the row holding the like button. The post body ends there:
  // after it come the counts ("1.4 萬") and, on the detail page, 排序 / 查看動態 /
  // the reply box. Returns null when there is no like button.
  function findActionBar(container) {
    const buttons = Array.from(container.querySelectorAll('[role="button"], button'))
      .filter((b) => isOwnedBy(b, container));
    const likeBtn = buttons.find((b) => LIKE_LABEL_RE.test(getSvgActionLabel(b)));
    if (!likeBtn) return null;
    // The bar is the smallest ancestor that holds the like button and another action button.
    for (let bar = likeBtn.parentElement; bar && bar !== container; bar = bar.parentElement) {
      const hasOther = buttons.some((b) => b !== likeBtn && bar.contains(b) && ACTION_LABEL_RE.test(getSvgActionLabel(b)));
      if (hasOther) return bar;
    }
    return likeBtn;
  }

  function getPlainTextWithoutSvg(el) {
    let out = '';
    const walk = (n) => {
      if (n.nodeType === Node.TEXT_NODE) {
        out += n.nodeValue || '';
        return;
      }
      if (n.nodeType !== Node.ELEMENT_NODE) return;
      // SVG elements keep a lowercase tagName ("svg") in HTML documents.
      const tag = n.tagName.toUpperCase();
      if (tag === 'SVG' || tag === 'STYLE' || tag === 'SCRIPT') return;
      if (n !== el && n.getAttribute('data-pressable-container') === 'true') return;
      for (const c of n.childNodes) walk(c);
    };
    walk(el);
    return out.trim();
  }

  // Ends the walk at stopAt: that node and everything after it are left out.
  function extractStructuredText(root, shouldSkip, stopAt = null) {
    let out = '';
    let stopped = false;
    function walk(node) {
      if (stopped) return;
      if (node === stopAt) {
        stopped = true;
        return;
      }
      if (node.nodeType === Node.TEXT_NODE) {
        out += node.nodeValue || '';
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      if (node !== root && shouldSkip && shouldSkip(node)) return;
      const tag = node.tagName.toUpperCase();
      if (tag === 'SVG' || tag === 'STYLE' || tag === 'SCRIPT' || tag === 'VIDEO' || tag === 'AUDIO') return;
      if (tag === 'BR') {
        out += '\n';
        return;
      }
      const isBlock = BLOCK_TAGS.has(tag);
      if (isBlock && out && !out.endsWith('\n')) out += '\n';
      for (const child of node.childNodes) {
        walk(child);
        if (stopped) return;
      }
      if (isBlock && out && !out.endsWith('\n')) out += '\n';
    }
    walk(root);
    return out;
  }

  function extractBodyText(container, author, topicTag, actionButtons) {
    // Walk live DOM read-only instead of container.cloneNode(true): cloning a
    // container that holds <video src="blob:..."> triggers Chromium's media load
    // algorithm on the detached clone, causing failed blob: requests on every scrape.
    const shouldSkip = (node) => {
      if (node.getAttribute('data-pressable-container') === 'true') return true;
      const tag = node.tagName.toUpperCase();
      if (tag === 'SVG' || tag === 'VIDEO' || tag === 'AUDIO') return true;

      const aria = (node.getAttribute('aria-label') || '').trim();
      if (aria === 'Video player' || aria === '影片播放器') return true;

      if (tag === 'A') {
        if (node.querySelector('img') || node.querySelector('time')) return true;
        const href = node.getAttribute('href') || '';
        if (href.includes('tag_id=') || href.includes('serp_type=tags')) return true;
        if (/^\/@[^/]+\/?$/.test(href)) {
          const txt = getPlainTextWithoutSvg(node);
          if (!txt || txt === author || txt === `@${author}`) return true;
        }
      }

      if (tag === 'BUTTON' || node.getAttribute('role') === 'button') {
        if (STRIP_BTN_ARIA_RE.test(aria)) return true;
        // Some buttons (e.g. like) are labelled only by their SVG <title>.
        if (ACTION_LABEL_RE.test(getSvgActionLabel(node))) return true;
        const text = getPlainTextWithoutSvg(node);
        if (STRIP_BTN_TEXT_RE.test(text)) return true;
      }

      // Thread-series pill ("1/2"): its parts are separate elements, so it would
      // become three lines ("1", "/", "2") that the line filter below can't match.
      if ((tag === 'DIV' || tag === 'SPAN') && /^\d+\s*\/\s*\d+$/.test((node.textContent || '').trim())) return true;

      return false;
    };

    // The body ends at the action bar (讚 / 留言 / 轉發 / 分享): the counts, and on the
    // detail page 排序 / 查看動態 / the reply box, come after it.
    const rawText = extractStructuredText(container, shouldSkip, findActionBar(container)).replace(/\u00A0/g, ' ');
    let lines = rawText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const skipFirstSet = new Set([
      author,
      `@${author}`,
      topicTag,
      '·',
      '•',
      'Author',
      '作者',
      'Verified',
      '已驗證',
      'Pinned',
      '已置頂',
      'Follow',
      '追蹤'
    ].filter(Boolean));

    while (lines.length > 0 && skipFirstSet.has(lines[0])) {
      lines.shift();
    }

    if (lines.length > 0 && /^\d+[smhdw]$|^剛剛$|^\d+\s*(秒|分鐘|小時|天|週)/.test(lines[0])) {
      lines.shift();
    }
    while (lines.length > 0 && skipFirstSet.has(lines[0])) {
      lines.shift();
    }

    // Filter out standalone noise lines (carousel counters, AI badge, bookmark label, trailing action counts)
    // Counts are stored without spaces ("1.4萬") but rendered with one ("1.4 萬").
    const noSpace = (t) => t.replace(/\s+/g, '');
    const trailingCounts = new Set(
      [actionButtons.likeCount, actionButtons.replyCount, actionButtons.repostCount, actionButtons.shareCount].filter(Boolean).map(noSpace)
    );
    // Text drawn on top of a video (e.g. an Instagram watermark) isn't part of the post.
    const overlayTexts = getVideoOverlayTexts(container);
    lines = lines.filter((line) => !/^(儲存|已儲存|AI\s*內容|AI\s*info|\d+\s*\/\s*\d+|Translate|查看翻譯|翻譯)$/i.test(line));
    lines = lines.filter((line) => !overlayTexts.has(line));
    while (lines.length > 0 && trailingCounts.has(noSpace(lines[lines.length - 1]))) {
      lines.pop();
    }

    lines = lines
      .map((line) => line.replace(/\s*(Translate|查看翻譯|翻譯|儲存|AI\s*內容)$/i, '').trim())
      .filter(Boolean);

    return lines.join('\n').trim();
  }

  function parsePostContainer(container, isNested = false) {
    const ownedLinks = Array.from(container.querySelectorAll('a[href]'))
      .filter((a) => isOwnedBy(a, container));

    const timeLink = ownedLinks.find((a) => a.querySelector('time'));
    const timeEl = timeLink?.querySelector('time') ||
      Array.from(container.querySelectorAll('time')).find((t) => isOwnedBy(t, container));

    const postHref = timeLink?.getAttribute('href') || '';
    const postMatch = postHref.match(/\/@([^/]+)\/post\/([A-Za-z0-9_-]+)/);

    const authorLink = ownedLinks.find((a) => {
      const h = a.getAttribute('href') || '';
      return /^\/@[^/]+\/?$/.test(h);
    });

    const author =
      postMatch?.[1] ||
      (authorLink?.getAttribute('href') || '').replace(/^\/@/, '').replace(/\/$/, '') ||
      'unknown';

    if (author === 'unknown' && !postMatch) return null;

    const postId = postMatch?.[2] || `post-${author}-${(container.innerText || '').slice(0, 32).replace(/\W+/g, '')}`;
    const baseOrigin = /^https?:$/i.test(location.protocol)
      ? location.origin
      : 'https://www.threads.com';
    const fullUrl = postHref
      ? new URL(postHref, baseOrigin).href
      : `${baseOrigin}/@${author}`;

    const avatarImg = ownedLinks
      .filter((a) => /^\/@[^/]+\/?$/.test(a.getAttribute('href') || ''))
      .map((a) => a.querySelector('img'))
      .find(Boolean);
    const authorAvatarSrc = avatarImg?.src || '';

    const topicLink = ownedLinks.find((a) => {
      const h = a.getAttribute('href') || '';
      return h.includes('tag_id=') || h.includes('serp_type=tags');
    });
    const topicTag = (topicLink?.innerText || '').trim();

    const dtAttr = timeEl?.getAttribute('datetime');
    const dateObj = dtAttr ? new Date(dtAttr) : null;
    const { bucket, timeLabel, fullTimeLabel } = formatTimeParts(dateObj);
    const rawRelTime = (timeEl?.innerText || '').trim();

    const rawTextHead = (container.innerText || '').split('\n').slice(0, 6).map((s) => s.trim());
    const isAuthorBadge = rawTextHead.some((line) => /^(Author|作者)$/i.test(line));

    const actions = extractActions(container);
    const media = extractMedia(container, authorAvatarSrc, postId, isNested);
    const linkCards = extractLinkCards(container);
    const bodyText = extractBodyText(container, author, topicTag, actions);

    // Parse nested quoted post if present
    let quotedPost = null;
    if (!isNested) {
      const nestedContainer = container.querySelector('[data-pressable-container="true"]');
      if (nestedContainer) {
        quotedPost = parsePostContainer(nestedContainer, true);
      }
    }

    // Build Outlook-style subject & preview
    const textLines = bodyText.split('\n').map((s) => s.trim()).filter(Boolean);
    let subjectBase = textLines[0] || '';
    if (!subjectBase && topicTag) subjectBase = `${topicTag} 討論通知`;
    if (!subjectBase && media.videos.length > 0) subjectBase = `傳送了 ${media.videos.length} 段影片附件`;
    if (!subjectBase && media.images.length > 0) subjectBase = `傳送了 ${media.images.length} 張圖片附件`;
    if (!subjectBase && quotedPost) subjectBase = `轉寄：${quotedPost.author} 的訊息`;
    if (!subjectBase) subjectBase = `來自 ${author} 的新訊息`;

    const cleanSubject = subjectBase.length > 68 ? `${subjectBase.slice(0, 68)}…` : subjectBase;
    const previewText =
      textLines.slice(1).join(' ') ||
      bodyText ||
      (quotedPost ? `Re: ${quotedPost.author}: ${quotedPost.bodyText}` : '') ||
      (media.images.length || media.videos.length ? '（此郵件包含多媒體附件）' : '點擊以檢視完整內容');

    if (!isNested) {
      liveNodeMap.set(postId, container);
    }

    return {
      id: postId,
      author,
      email: `${author}@threads.mail`,
      avatarLetter: (author[0] || 'U').toUpperCase(),
      avatarColor: hashColor(author),
      avatarUrl: authorAvatarSrc,
      topicTag,
      url: fullUrl,
      postHref,
      timestamp: dateObj ? dateObj.getTime() : Date.now(),
      rawRelTime,
      bucket,
      timeLabel: dateObj ? timeLabel : (rawRelTime || '剛剛'),
      fullTimeLabel: dateObj ? fullTimeLabel : (rawRelTime || '今天'),
      subjectBase: cleanSubject,
      preview: previewText.slice(0, 120),
      bodyText,
      images: media.images,
      videos: media.videos,
      linkCards,
      quotedPost,
      likeCount: actions.likeCount,
      replyCount: actions.replyCount,
      repostCount: actions.repostCount,
      shareCount: actions.shareCount,
      isLiked: actions.isLiked,
      hasMedia: media.images.length > 0 || media.videos.length > 0,
      hasReplyCountNum: parseCompactNumber(actions.replyCount),
      likeCountNum: parseCompactNumber(actions.likeCount),
      isAuthor: isAuthorBadge,
      replyDepth: 0,
      parentAuthor: '',
      hasExpandReplies: false,
      expandRepliesLabel: ''
    };
  }

  function parseCompactNumber(str) {
    if (!str) return 0;
    const clean = str.replace(/,/g, '').trim();
    const m = clean.match(/^([\d.]+)\s*([KkMm萬千]?)$/);
    if (!m) return parseInt(clean, 10) || 0;
    const num = parseFloat(m[1]);
    const unit = m[2].toUpperCase();
    if (unit === 'K' || unit === '千') return Math.round(num * 1000);
    if (unit === '萬') return Math.round(num * 10000);
    if (unit === 'M') return Math.round(num * 1000000);
    return Math.round(num);
  }

  function isVisibleInActiveScreen(el) {
    if (!el || !document.contains(el)) return false;
    if (el.closest('[hidden]')) return false;
    // Inactive Meta Comet views are hidden with [hidden]/display:none so offsetParent is null and rect is 0x0
    if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
    const rect = el.getBoundingClientRect();
    return rect.width >= 100 && rect.height >= 20;
  }

  // Threads' multi-column home (e.g. "為你推薦" + "已儲存") puts each column in its
  // own overflow container: the window itself no longer scrolls, and posts from
  // the extra columns would otherwise leak into the inbox.
  const MAIN_FEED_TITLE_RE = /^(為你推薦|追蹤中|首頁|For you|Following|Home)$/i;

  // The nearest ancestor (or el itself) that scrolls with more than slack px to spare.
  function findScrollParent(el, slack = 0) {
    for (let cur = el; cur && cur !== document.body && cur !== document.documentElement; cur = cur.parentElement) {
      const oy = getComputedStyle(cur).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && cur.scrollHeight > cur.clientHeight + slack) return cur;
    }
    return null;
  }

  function getFeedColumns() {
    const cols = new Set();
    for (const post of document.querySelectorAll('[data-pressable-container="true"]')) {
      if (post.closest('#to-outlook-root')) continue;
      const col = findScrollParent(post.parentElement, 50);
      if (col) cols.add(col);
    }
    // The single-column home's right sidebar (趨勢 / 追蹤建議) also scrolls and holds
    // [data-pressable-container]: it is never a feed column.
    const sidebarRoots = Object.values(findSidebarSections()).filter(Boolean);
    return Array.from(cols)
      .filter((el) => !sidebarRoots.some((r) => r.contains(el) || el.contains(r)))
      .map((el) => ({ el, title: getColumnTitle(el) }));
  }

  function getColumnTitle(col) {
    let a = col.parentElement;
    for (let depth = 0; a && a !== document.body && depth < 6; depth++, a = a.parentElement) {
      const leaf = Array.from(a.querySelectorAll('span, div, h1, h2')).find((e) => {
        if (col.contains(e) || e.children.length) return false;
        const t = (e.textContent || '').trim();
        return t.length > 0 && t.length < 20;
      });
      if (leaf) return leaf.textContent.trim();
    }
    return '';
  }

  function getMainFeedColumn(cols = getFeedColumns()) {
    if (!cols.length) return null;
    const main = cols.find((c) => MAIN_FEED_TITLE_RE.test(c.title));
    if (main) return main.el;
    // Fall back to the leftmost column.
    return cols.sort((a, b) => a.el.getBoundingClientRect().left - b.el.getBoundingClientRect().left)[0].el;
  }

  function getTopLevelContainers() {
    const all = Array.from(document.querySelectorAll('[data-pressable-container="true"]'));
    const cols = isOnHomeFeed() ? getFeedColumns() : [];
    const mainCol = cols.length > 1 ? getMainFeedColumn(cols) : null;
    return all.filter((el) => {
      if (el.closest('#to-outlook-root')) return false;
      if (mainCol && !mainCol.contains(el)) return false;
      if (!isVisibleInActiveScreen(el)) return false;
      const parent = el.parentElement?.closest('[data-pressable-container="true"]');
      return !parent;
    });
  }

  function postIdFromHref(href) {
    const m = String(href || '').match(/\/@[^/]+\/post\/([A-Za-z0-9_-]+)/);
    return m ? m[1] : null;
  }

  function getPostDetailIdFromUrl() {
    return postIdFromHref(location.pathname);
  }

  const EXPAND_REPLY_RE = /^(顯示回覆|顯示更多回覆|查看回覆|顯示\s*\d+\s*則回覆|查看其他.*回覆|View replies|View more replies|Show replies|View \d+ more repl|Show \d+ more repl)/i;

  function findExpandRepliesButton(scopeEl, excludedContainers) {
    if (!scopeEl) return null;
    const candidates = Array.from(scopeEl.querySelectorAll('a, button, [role="button"]'));
    for (const el of candidates) {
      if (el.closest('#to-outlook-root')) continue;
      if (excludedContainers.some((c) => c.contains(el))) continue;
      const txt = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
      if (txt && txt.length <= 40 && EXPAND_REPLY_RE.test(txt)) {
        return { el, label: txt };
      }
    }
    return null;
  }

  function findReplyClusterAnchor(container, mainContainer) {
    // Walk up 1..3 levels to find the thread-group wrapper (excludes ancestors containing mainPost or >= 8 replies)
    let cur = container.parentElement;
    let best = container.parentElement;
    for (let depth = 0; depth < 3 && cur && cur !== document.body; depth++) {
      if (mainContainer && cur.contains(mainContainer)) break;
      const topInside = Array.from(cur.querySelectorAll('[data-pressable-container="true"]'))
        .filter((n) => !n.parentElement?.closest('[data-pressable-container="true"]'));
      if (topInside.length >= 1 && topInside.length <= 6) {
        best = cur;
      } else {
        break;
      }
      cur = cur.parentElement;
    }
    return best;
  }

  // ================= RIGHT SIDEBAR (最新趨勢話題 / 追蹤建議) =================
  const SIDEBAR_HEADINGS = {
    trending: /^(最新趨勢話題|趨勢話題|熱門話題|Trending( now| topics)?)$/i,
    suggested: /^(追蹤建議|推薦追蹤|Suggested for you|Suggestions for you|Follow suggestions|Who to follow)$/i
  };
  const TOPIC_COUNT_RE = /^[\d,.]+\s*(萬|千|K|M)?\s*(則貼文|篇貼文|posts?)$/i;
  const FOLLOW_BTN_RE = /^(追蹤|Follow|追蹤中|Following|已追蹤|已要求|Requested)$/i;
  const FOLLOWING_RE = /^(追蹤中|Following|已追蹤|已要求|Requested)$/i;
  const FOLLOWERS_RE = /(位粉絲|粉絲|followers?)$/i;
  const sidebarNodeMap = new Map(); // id -> { openEl, followEl }

  function textLinesOf(el) {
    return (el.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean);
  }

  // Locate each sidebar section by its heading, then widen to the largest
  // ancestor that still lives in the right column and doesn't swallow the
  // other section or the main feed.
  function findSidebarSections() {
    const headings = {};
    const candidates = document.querySelectorAll('h1, h2, h3, [role="heading"], span');
    for (const el of candidates) {
      if (el.childElementCount > 1) continue;
      const txt = (el.textContent || '').trim();
      if (!txt || txt.length > 24) continue;
      for (const [kind, re] of Object.entries(SIDEBAR_HEADINGS)) {
        if (headings[kind] || !re.test(txt)) continue;
        if (el.closest('#to-outlook-root') || el.closest('[hidden]')) continue;
        // Short headings are < 100px wide, so isVisibleInActiveScreen() would reject them.
        const r = el.getBoundingClientRect();
        if (el.offsetParent === null || r.width === 0 || r.height === 0) continue;
        headings[kind] = el;
      }
      if (headings.trending && headings.suggested) break;
    }

    const sections = {};
    for (const [kind, heading] of Object.entries(headings)) {
      const other = Object.entries(headings).find(([k]) => k !== kind)?.[1] || null;
      const hRect = heading.getBoundingClientRect();
      let best = heading.parentElement;
      let cur = heading.parentElement;
      while (cur && cur !== document.body) {
        if (other && cur.contains(other)) break;
        const r = cur.getBoundingClientRect();
        if (r.left < hRect.left - 48 || r.width > 520) break;
        best = cur;
        cur = cur.parentElement;
      }
      if (best) sections[kind] = best;
    }
    return sections;
  }

  function parseTrendingSection(root) {
    const countLeaves = Array.from(root.querySelectorAll('span, div')).filter(
      (el) => el.childElementCount === 0 && TOPIC_COUNT_RE.test((el.textContent || '').trim())
    );
    const items = [];
    const seen = new Set();
    for (const leaf of countLeaves) {
      let item = leaf;
      while (
        item.parentElement &&
        item.parentElement !== root &&
        countLeaves.filter((c) => item.parentElement.contains(c)).length === 1
      ) {
        item = item.parentElement;
      }
      const lines = textLinesOf(item);
      const countLine = lines.find((l) => TOPIC_COUNT_RE.test(l)) || '';
      const title = lines.find((l) => l !== countLine) || '';
      if (!title) continue;
      const id = `tr:${title}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const summary = lines.filter((l) => l !== title && l !== countLine).join(' ');
      const openEl = item.closest('a[href], [role="link"], [role="button"]') || item;
      sidebarNodeMap.set(id, { openEl, followEl: null });
      items.push({
        id,
        kind: 'trending',
        title,
        summary,
        countLabel: countLine,
        href: openEl.getAttribute?.('href') || ''
      });
    }
    return items;
  }

  function parseSuggestedSection(root) {
    const userOf = (a) => {
      const m = (a.getAttribute('href') || '').match(/^\/@([^/?#]+)\/?$/);
      return m ? m[1] : null;
    };
    const links = Array.from(root.querySelectorAll('a[href^="/@"]')).filter(userOf);
    const byUser = new Map();
    for (const a of links) {
      const u = userOf(a);
      if (!byUser.has(u)) byUser.set(u, a);
    }

    const items = [];
    for (const [username, link] of byUser.entries()) {
      let item = link;
      while (item.parentElement && item.parentElement !== root) {
        const usersInside = new Set(
          Array.from(item.parentElement.querySelectorAll('a[href^="/@"]')).map(userOf).filter(Boolean)
        );
        if (usersInside.size > 1) break;
        item = item.parentElement;
      }

      const followEl = Array.from(item.querySelectorAll('button, [role="button"]')).find((b) =>
        FOLLOW_BTN_RE.test((b.innerText || b.textContent || '').trim())
      ) || null;
      const followText = followEl ? (followEl.innerText || followEl.textContent || '').trim() : '';

      const lines = textLinesOf(item).filter((l) => l !== followText && l !== username);
      const followersLabel = lines.find((l) => FOLLOWERS_RE.test(l)) || '';
      const rest = lines.filter((l) => l !== followersLabel);
      const id = `sg:${username}`;
      sidebarNodeMap.set(id, { openEl: link, followEl });
      items.push({
        id,
        kind: 'suggested',
        username,
        displayName: rest[0] || '',
        bio: rest.slice(1).join('\n'),
        followersLabel,
        isFollowing: FOLLOWING_RE.test(followText),
        avatarLetter: (username[0] || 'U').toUpperCase(),
        avatarColor: hashColor(username)
      });
    }
    return items;
  }

  function scrapeSidebar() {
    const sections = findSidebarSections();
    return {
      roots: Object.values(sections),
      data: {
        trending: sections.trending ? parseTrendingSection(sections.trending) : [],
        suggested: sections.suggested ? parseSuggestedSection(sections.suggested) : []
      }
    };
  }

  function openSidebarItem(id) {
    const ref = sidebarNodeMap.get(id);
    if (!ref?.openEl || !document.contains(ref.openEl)) return false;
    ref.openEl.click();
    return true;
  }

  function followSidebarSuggestion(id) {
    const ref = sidebarNodeMap.get(id);
    if (!ref?.followEl || !document.contains(ref.followEl)) return false;
    ref.followEl.click();
    return true;
  }

  // ================= MESSAGES (私訊, /messages) =================
  // Conversation list rows are links to /messages/t/<id>/. The open thread is a
  // [role="grid"]; every message carries exactly one [role="gridcell"] (its
  // hover toolbar), whose parent is the message row. Rows the viewer sent are
  // pushed right (justify-content: flex-end). The composer is a Lexical
  // contenteditable [role="textbox"] under the grid.
  const DM_LINK_SEL = 'a[href^="/messages/t/"]';

  function isMessagesPage() {
    if (!/^https?:$/i.test(location.protocol)) return false;
    return /^\/messages(\/|$)/.test(location.pathname);
  }

  function dmIdFromHref(href) {
    const m = String(href || '').match(/^\/messages\/t\/([^/?#]+)/);
    return m ? m[1] : null;
  }

  function getDmThreadIdFromUrl() {
    return dmIdFromHref(location.pathname);
  }

  // Our own UI and nodes React keeps around hidden are not Threads' live page.
  const isLiveNode = (el) => !el.closest('#to-outlook-root') && !el.closest('[hidden]');

  function hashString(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  function isBoldEl(el) {
    return (Number(getComputedStyle(el).fontWeight) || 400) >= 600;
  }

  function findDmGrid() {
    return Array.from(document.querySelectorAll('[role="grid"]')).find((g) =>
      isLiveNode(g) && g.querySelector('[role="gridcell"], [role="status"]')
    ) || null;
  }

  // The thread's composer: the editable textbox that shares an ancestor with the grid.
  function findDmComposer(grid = findDmGrid()) {
    if (!grid) return null;
    const sharesAncestor = (box) => {
      let cur = box.parentElement;
      for (let i = 0; i < 14 && cur && cur !== document.body; i++, cur = cur.parentElement) {
        if (cur.contains(grid)) return true;
      }
      return false;
    };
    return Array.from(document.querySelectorAll('[role="textbox"][contenteditable="true"]'))
      .find((box) => isLiveNode(box) && sharesAncestor(box)) || null;
  }

  function scrapeDmConversations() {
    const byId = new Map();
    for (const a of document.querySelectorAll(DM_LINK_SEL)) {
      if (!isLiveNode(a)) continue;
      const id = dmIdFromHref(a.getAttribute('href'));
      // Conversation rows carry an avatar; the left nav's 私訊 link (same href) does not.
      if (!id || byId.has(id) || !a.querySelector('img')) continue;
      const spans = Array.from(a.querySelectorAll('span[dir="auto"]'))
        .filter((s) => !s.closest('time') && (s.textContent || '').trim());
      const name = (spans[0]?.textContent || '').trim();
      if (!name) continue;
      const previewEl = spans.find((s, i) => i > 0 && (s.textContent || '').trim() !== '·');
      const timeEl = a.querySelector('time[datetime]');
      const ts = timeEl ? Date.parse(timeEl.getAttribute('datetime')) : NaN;
      byId.set(id, {
        id,
        name,
        preview: (previewEl?.textContent || '').trim(),
        // Threads bolds the preview of a conversation with unread messages.
        unread: Boolean(previewEl && isBoldEl(previewEl.firstElementChild || previewEl)),
        timestamp: Number.isFinite(ts) ? ts : null,
        timeLabel: timeEl ? (timeEl.textContent || '').trim() : '',
        avatarLetter: (name[0] || 'D').toUpperCase(),
        avatarColor: hashColor(name)
      });
    }
    return Array.from(byId.values());
  }

  function isDmMessageText(el, row, cell) {
    if (cell.contains(el)) return false;
    if (el.closest('a[href], [role="button"]') && row.contains(el.closest('a[href], [role="button"]'))) return false;
    return true;
  }

  function parseDmSharedPost(link) {
    const href = link.getAttribute('href') || '';
    const m = href.match(/^\/@([^/]+)\/post\/([A-Za-z0-9_-]+)/);
    const spans = Array.from(link.querySelectorAll('span[dir="auto"]'))
      .filter((s) => !s.querySelector('span[dir="auto"]') && !s.closest('time'));
    // Body text is regular-weight 14px+; the author name is bold and the
    // like / reply counts are small.
    const body = spans
      .filter((s) => !isBoldEl(s) && (parseFloat(getComputedStyle(s).fontSize) || 0) >= 14)
      .map((s) => (s.textContent || '').trim())
      .filter(Boolean)
      .join('\n');
    return {
      author: m ? decodeURIComponent(m[1]) : '',
      url: m ? `/@${m[1]}/post/${m[2]}` : '',
      text: body
    };
  }

  function findDmQuoteButton(row) {
    return Array.from(row.querySelectorAll('[role="button"][aria-label]'))
      .find((b) => /原始訊息|原始消息|original message/i.test(b.getAttribute('aria-label') || '')) || null;
  }

  // The bubble's own text lines (not the hover toolbar, cards or the quote button).
  function dmMessageTexts(row, cell) {
    return Array.from(row.querySelectorAll('span[dir="auto"]'))
      .filter((s) => !s.querySelector('span[dir="auto"]') && isDmMessageText(s, row, cell))
      .map((s) => (s.textContent || '').trim())
      .filter(Boolean);
  }

  // prevCell / nextCell are the neighbouring messages' cells, which bound the
  // message's own wrapper.
  function parseDmMessage(cell, prevCell, nextCell) {
    const row = cell.parentElement;
    if (!row) return null;
    const justify = getComputedStyle(row).justifyContent;
    const isMine = justify === 'flex-end' || justify === 'end' || justify === 'right';
    const texts = dmMessageTexts(row, cell);

    // A reply carries a 「前往原始訊息」 button with the quoted message: plain
    // text, or the post card the reply was about.
    const quoteBtn = findDmQuoteButton(row);
    let replyTo = null;
    if (quoteBtn) {
      const postLink = quoteBtn.querySelector('a[href*="/post/"]');
      replyTo = postLink
        ? { text: '', post: parseDmSharedPost(postLink) }
        : { text: (quoteBtn.innerText || '').trim(), post: null };
    }

    const inBubble = (el) => !cell.contains(el) && !quoteBtn?.contains(el);
    const sharedPosts = Array.from(row.querySelectorAll('a[href*="/post/"]'))
      .filter(inBubble)
      .map(parseDmSharedPost);

    const linkCards = Array.from(row.querySelectorAll('a[href^="http"]'))
      .filter(inBubble)
      .map((a) => ({
        href: a.getAttribute('href'),
        title: textLinesOf(a).slice(0, 2).join(' — ')
      }))
      .filter((c) => c.title);

    // Attachments: real images in the bubble, not avatars / shared-post or link-card thumbnails.
    const images = Array.from(row.querySelectorAll('img'))
      .filter((img) => inBubble(img) && !img.closest('a[href]') && img.src)
      .filter((img) => img.getBoundingClientRect().width >= 48)
      .map((img) => ({ src: img.currentSrc || img.src, alt: img.alt || '' }));
    const videoCount = Array.from(row.querySelectorAll('video')).filter((v) => !cell.contains(v)).length;

    // Date separators sit above the row and read-status lines below it, both
    // inside the message's own wrapper: the largest ancestor holding no other
    // message's cell. Cells are in document order, so the neighbours suffice.
    let wrapper = row;
    while (
      wrapper.parentElement &&
      !(prevCell && wrapper.parentElement.contains(prevCell)) &&
      !(nextCell && wrapper.parentElement.contains(nextCell))
    ) {
      wrapper = wrapper.parentElement;
    }
    // A reply's 「你已回覆」-style label also sits above the row, in a smaller font.
    const before = [];
    const after = [];
    let replyLabel = '';
    if (wrapper !== row) {
      for (const s of wrapper.querySelectorAll('span[dir="auto"]')) {
        if (row.contains(s) || s.querySelector('span[dir="auto"]') || s.closest('[role="button"]')) continue;
        const t = (s.textContent || '').trim();
        if (!t) continue;
        const isBefore = row.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_PRECEDING;
        if (isBefore && replyTo && !replyLabel && /回覆|回复|repl/i.test(t)) {
          replyLabel = t;
          continue;
        }
        (isBefore ? before : after).push(t);
      }
    }

    if (!texts.length && !sharedPosts.length && !linkCards.length && !images.length && !videoCount) {
      return null;
    }
    return {
      isMine,
      text: texts.join('\n'),
      replyTo,
      replyLabel,
      sharedPosts,
      linkCards,
      images,
      videoCount,
      dateLabel: before.join(' '),
      statusLabel: after.join(' ')
    };
  }

  function parseDmGrid(grid) {
    const seen = new Map();
    const out = [];
    const cells = Array.from(grid.querySelectorAll('[role="gridcell"]'));
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      const msg = parseDmMessage(cell, cells[i - 1], cells[i + 1]);
      if (!msg) continue;
      // Older messages load in above, so keys come from content, not position.
      const base = hashString(JSON.stringify([msg.isMine, msg.text, msg.replyTo, msg.sharedPosts, msg.images.length, msg.dateLabel]));
      const n = (seen.get(base) || 0) + 1;
      seen.set(base, n);
      out.push({ msg, key: `${base}-${n}`, cell });
    }
    return out;
  }

  // A quote preview may be cut short with an ellipsis.
  const quotePrefix = (s) => normText(s).replace(/(…|\.\.\.)$/, '');

  function isDmOriginalOf(msg, replyTo) {
    if (replyTo.post) return msg.sharedPosts.some((p) => p.url && p.url === replyTo.post.url);
    const q = quotePrefix(replyTo.text);
    return Boolean(q) && normText(msg.text).startsWith(q);
  }

  // The cell of the rendered message a reply quotes. A text quote only needs
  // each bubble's text, not a full parse.
  function findRenderedDmOriginal(grid, replyTo) {
    if (replyTo.post) return parseDmGrid(grid).find((m) => isDmOriginalOf(m.msg, replyTo))?.cell || null;
    return Array.from(grid.querySelectorAll('[role="gridcell"]')).find((cell) =>
      cell.parentElement &&
      isDmOriginalOf({ text: dmMessageTexts(cell.parentElement, cell).join('\n') }, replyTo)
    ) || null;
  }

  // Brings the message a reply quotes into Threads' rendered window. Threads
  // only renders the messages around its scroll position, and its own
  // 「前往原始訊息」 doesn't reach far-off ones, so this scrolls the chat up a
  // little under a screen at a time (older pages load in at the top) and
  // checks the rendered messages after each step. Resolves true once the
  // original is rendered, false at the start of the chat or after timeoutMs.
  async function revealDmOriginal(replyTo, timeoutMs = 25000) {
    const grid = findDmGrid();
    const scroller = findScrollParent(grid);
    if (!grid || !scroller || !replyTo) return false;
    const deadline = Date.now() + timeoutMs;
    let idleAtTop = 0;
    while (Date.now() < deadline) {
      if (!grid.isConnected) return false;
      const hit = findRenderedDmOriginal(grid, replyTo);
      if (hit) {
        hit.parentElement?.scrollIntoView({ block: 'center' });
        return true;
      }
      if (scroller.scrollTop <= 0) {
        // At the top: wait for an older page, or stop once none comes.
        if (!grid.querySelector('[role="status"]') && ++idleAtTop > 6) return false;
      } else {
        idleAtTop = 0;
        scrollDmThread('older');
      }
      await wait(250);
    }
    return false;
  }

  const dmHeaderCache = new Map();

  function scrapeDmThread(threadId) {
    const grid = findDmGrid();
    if (!grid) return null;

    // Header: the profile link above the grid holds the display name (bold) and
    // handle. It doesn't change within a thread, so it is looked up once.
    const cached = dmHeaderCache.get(threadId);
    let title = cached?.title || '';
    let handle = cached?.handle || '';
    let scope = cached ? null : grid.parentElement;
    for (let i = 0; i < 10 && scope && scope !== document.body; i++, scope = scope.parentElement) {
      const link = Array.from(scope.querySelectorAll('a[href^="/@"]')).find((a) =>
        !a.closest(DM_LINK_SEL) &&
        grid.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_PRECEDING
      );
      if (link) {
        const spans = Array.from(link.querySelectorAll('span[dir="auto"]'))
          .map((s) => (s.textContent || '').trim()).filter(Boolean);
        title = spans[0] || '';
        handle = (link.getAttribute('href') || '').replace(/^\/@/, '').split(/[/?#]/)[0];
        if (title && handle) dmHeaderCache.set(threadId, { title, handle });
        break;
      }
    }

    const messages = parseDmGrid(grid).map(({ msg, key }) => ({ ...msg, key }));

    return {
      id: threadId,
      title,
      handle,
      messages,
      isLoadingOlder: Boolean(grid.querySelector('[role="status"]')),
      atLatest: isDmAtLatest(grid)
    };
  }

  function scrapeMessagesPage() {
    const conversations = scrapeDmConversations();
    const threadId = getDmThreadIdFromUrl();
    const thread = threadId ? scrapeDmThread(threadId) : null;
    if (thread && !thread.title) {
      thread.title = conversations.find((c) => c.id === threadId)?.name || '';
    }
    return { mode: 'messages', conversations, threadId, thread };
  }

  function navigateToMessages() {
    const link = Array.from(document.querySelectorAll('a[href="/messages"], a[href="/messages/"]'))
      .find((a) => !a.closest('#to-outlook-root'));
    if (link) {
      link.click();
      return true;
    }
    if (/^https?:$/i.test(location.protocol)) {
      location.href = '/messages/';
      return true;
    }
    return false;
  }

  function openDmConversation(id) {
    const link = Array.from(document.querySelectorAll(DM_LINK_SEL))
      .find((a) => !a.closest('#to-outlook-root') && dmIdFromHref(a.getAttribute('href')) === id);
    if (link) {
      link.click();
      return true;
    }
    if (/^https?:$/i.test(location.protocol) && /^[A-Za-z0-9_-]+$/.test(id)) {
      location.href = `/messages/t/${id}/`;
      return true;
    }
    return false;
  }

  // Threads renders only the ~20 messages around its chat's scroll position,
  // and our pane shows exactly those, so moving through the chat means moving
  // Threads' window: 'older' / 'newer' by a little under a screen (so the
  // windows overlap), 'latest' to the end. Older pages load in at the top.
  function scrollDmThread(direction) {
    const scroller = findScrollParent(findDmGrid());
    if (!scroller) return false;
    if (direction === 'latest') scroller.scrollTop = scroller.scrollHeight;
    else scroller.scrollTop += (direction === 'older' ? -0.8 : 0.8) * scroller.clientHeight;
    return true;
  }

  function isDmAtLatest(grid) {
    const scroller = findScrollParent(grid);
    return !scroller || scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // Polls fn every ms, up to tries times; resolves its first truthy result, or null.
  async function waitFor(fn, tries, ms) {
    for (let i = 0; i < tries; i++) {
      await wait(ms);
      const v = fn();
      if (v) return v;
    }
    return null;
  }

  const SEND_BTN_RE = /^(傳送|發送|送出|Send)$/i;
  const isSendBtn = (b) => SEND_BTN_RE.test((b.textContent || '').trim());
  const normText = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  function placeCaretAtEnd(el) {
    el.focus();
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  // Lexical ignores execCommand('delete'), but handles backspace delivered as
  // beforeinput. It picks up DOM selection changes asynchronously, so every
  // step waits for the selection to settle first.
  async function clearDmComposer(box) {
    for (let i = 0; i < 20 && normText(box.textContent); i++) {
      box.focus();
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(box);
      sel.removeAllRanges();
      sel.addRange(range);
      await wait(40);
      box.dispatchEvent(new InputEvent('beforeinput', {
        inputType: 'deleteContentBackward', bubbles: true, cancelable: true
      }));
      await wait(40);
    }
    return !normText(box.textContent);
  }

  // Types text (line breaks included) into an empty Lexical box and checks the
  // result, retrying once. Never sends Enter: in some boxes Enter submits.
  async function typeIntoLexical(box, text) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!(await clearDmComposer(box))) return false;
      placeCaretAtEnd(box);
      await wait(40);
      const lines = text.split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (i > 0) {
          box.dispatchEvent(new InputEvent('beforeinput', {
            inputType: 'insertLineBreak', bubbles: true, cancelable: true
          }));
          await wait(20);
        }
        if (lines[i]) document.execCommand('insertText', false, lines[i]);
        await wait(20);
      }
      await wait(60);
      // innerText, not textContent: Lexical line breaks are <br>s.
      if (normText(box.innerText) === normText(text)) return true;
    }
    await clearDmComposer(box);
    return false;
  }

  // The composer area: everything under the grid's container that is not the grid.
  function composerArea(box, grid) {
    let area = box;
    while (area.parentElement && !area.parentElement.contains(grid)) area = area.parentElement;
    return area;
  }

  function composerButtons(box, grid) {
    return Array.from(composerArea(box, grid).querySelectorAll('[role="button"], button'));
  }

  // Replying to one message: its hover toolbar holds react, reply and 「更多」
  // (mirrored on your own messages), so reply is the middle one. Clicking it
  // shows a 「正在回覆…」 banner above the composer with a quote preview and
  // an unlabelled close button.
  // 「正在回覆 <name>」 for their messages, 「回覆你自己」 for your own.
  const DM_REPLY_BANNER_RE = /^(正在)?回[覆复]|^Replying to/i;

  function dmReplyButton(cell) {
    const btns = Array.from(cell.querySelectorAll('[role="button"]'));
    const isMore = (b) => /^(更多|More)$/i.test(getSvgActionLabel(b) || '');
    if (btns.length !== 3 || !(isMore(btns[0]) || isMore(btns[2]))) return null;
    return btns[1];
  }

  function findDmReplyBanner(box, grid) {
    const area = composerArea(box, grid);
    const label = Array.from(area.querySelectorAll('span[dir="auto"]'))
      .find((s) => DM_REPLY_BANNER_RE.test((s.textContent || '').trim()));
    if (!label) return null;
    let wrap = label.parentElement;
    while (wrap && wrap !== area && !wrap.contains(box) && !wrap.querySelector('[role="button"]')) {
      wrap = wrap.parentElement;
    }
    if (!wrap || wrap.contains(box)) return null;
    const preview = Array.from(wrap.querySelectorAll('span[dir="auto"]'))
      .filter((s) => s !== label && !s.querySelector('span[dir="auto"]'))
      .map((s) => (s.textContent || '').trim())
      .filter(Boolean)
      .join(' ');
    return { close: wrap.querySelector('[role="button"]'), preview };
  }

  async function cancelDmReplyBanner(box, grid) {
    for (let i = 0; i < 3; i++) {
      const banner = findDmReplyBanner(box, grid);
      if (!banner) return true;
      banner.close?.click();
      await wait(250);
    }
    return !findDmReplyBanner(box, grid);
  }

  // Arms Threads' reply banner on the message with this key and checks the
  // banner quotes it.
  async function armDmReply(box, grid, replyKey) {
    if (!(await cancelDmReplyBanner(box, grid))) return 'composer-busy';
    const hit = parseDmGrid(grid).find((m) => m.key === replyKey);
    const btn = hit && dmReplyButton(hit.cell);
    if (!btn) return 'reply-target-missing';
    btn.click();
    const banner = await waitFor(() => findDmReplyBanner(box, grid), 30, 50);
    if (!banner) return 'no-reply-banner';
    const a = quotePrefix(banner.preview);
    const b = normText(hit.msg.text);
    // Messages without text (a post, a photo) show a generic preview.
    if (a && b && !b.startsWith(a) && !a.startsWith(b)) {
      await cancelDmReplyBanner(box, grid);
      return 'reply-mismatch';
    }
    return null;
  }

  // Types text into Threads' own composer and clicks its send button.
  // expectedThreadId guards against sending into a conversation the user
  // is no longer looking at.
  // replyKey (optional) makes it a reply to that message; without it, any
  // reply banner left in Threads' composer is closed first, so a plain
  // message never goes out as a reply.
  async function sendDmMessage(text, expectedThreadId, replyKey) {
    const clean = String(text || '').replace(/\r\n?/g, '\n').trim();
    if (!clean) return { ok: false, reason: 'empty' };
    if (!expectedThreadId || getDmThreadIdFromUrl() !== expectedThreadId) {
      return { ok: false, reason: 'thread-changed' };
    }
    const grid = findDmGrid();
    const box = findDmComposer(grid);
    if (!box) return { ok: false, reason: 'no-composer' };
    if (!(await clearDmComposer(box))) return { ok: false, reason: 'composer-busy' };
    if (replyKey) {
      const err = await armDmReply(box, grid, replyKey);
      if (err) return { ok: false, reason: err };
    } else if (!(await cancelDmReplyBanner(box, grid))) {
      return { ok: false, reason: 'composer-busy' };
    }
    const res = await typeAndSendDm(box, grid, clean, expectedThreadId, Boolean(replyKey));
    if (!res.ok && replyKey && res.reason !== 'not-confirmed') await cancelDmReplyBanner(box, grid);
    return res;
  }

  async function typeAndSendDm(box, grid, clean, expectedThreadId, isReply) {
    const fail = async (reason) => {
      await clearDmComposer(box);
      return { ok: false, reason };
    };
    const before = new Set(composerButtons(box, grid));
    if (!(await typeIntoLexical(box, clean))) return { ok: false, reason: 'text-mismatch' };

    // The send button only exists while the composer has text.
    const sendBtn = await waitFor(() => {
      const now = composerButtons(box, grid);
      return now.find((b) => !before.has(b) && !b.closest('[role="gridcell"]')) || now.find(isSendBtn);
    }, 20, 50);
    if (!sendBtn) return fail('no-send-button');
    if (getDmThreadIdFromUrl() !== expectedThreadId) return fail('thread-changed');
    if (isReply !== Boolean(findDmReplyBanner(box, grid))) return fail('no-reply-banner');

    sendBtn.click();
    return (await waitFor(() => !normText(box.textContent), 40, 50))
      ? { ok: true }
      : { ok: false, reason: 'not-confirmed' };
  }

  // ================= FORWARD (分享 → 私訊) =================
  // A post's share button opens a dialog listing recipients as [role="option"]
  // (aria-selected), with a search <input>. Ticking one reveals a Lexical
  // note box and the send button.
  function findLivePostContainer(postId) {
    const cached = liveNodeMap.get(postId);
    if (cached && document.contains(cached)) return cached;
    const link = Array.from(document.querySelectorAll(`a[href*="/post/${CSS.escape(postId)}"]`))
      .find((a) => !a.closest('#to-outlook-root') && a.querySelector('time'));
    return link?.closest('[data-pressable-container="true"]') || null;
  }

  function findShareDialog() {
    // The recipient search box stays even when a search has no results.
    return Array.from(document.querySelectorAll('[role="dialog"]')).find((d) =>
      !d.closest('#to-outlook-root') && d.querySelector('input[type="text"]')
    ) || null;
  }

  function shareOptionInfo(opt) {
    const spans = Array.from(opt.querySelectorAll('span'))
      .filter((s) => !s.querySelector('span'))
      .map((s) => (s.textContent || '').trim())
      .filter(Boolean);
    return { username: spans[0] || '', displayName: spans[1] || '' };
  }

  // Threads only keeps the posts near its scroll position in the page, so a
  // post opened from further up or down the list may be unmounted. This
  // scrolls Threads' (hidden) feed towards it until it is mounted again.
  // feedOrder (post ids in feed order) says which way to go.
  async function revealLivePost(postId, feedOrder = [], timeoutMs = 10000) {
    const target = feedOrder.indexOf(postId);
    // Multi-column home: the main column scrolls, not the window (see triggerFeedScrollLoad).
    const cols = getFeedColumns();
    const sc = (cols.length > 1 && getMainFeedColumn(cols)) || document.scrollingElement;
    const deadline = Date.now() + timeoutMs;
    let found = findLivePostContainer(postId);
    while (!found && Date.now() < deadline) {
      const mounted = Array.from(document.querySelectorAll('a[href*="/post/"]'))
        .filter((a) => !a.closest('#to-outlook-root') && a.querySelector('time'))
        .map((a) => feedOrder.indexOf(postIdFromHref(a.getAttribute('href'))))
        .filter((i) => i >= 0);
      const up = target < 0 || !mounted.length || target < Math.min(...mounted);
      const before = sc.scrollTop;
      sc.scrollTop += (up ? -0.8 : 0.8) * sc.clientHeight;
      await wait(250);
      found = findLivePostContainer(postId);
      // At the top, or at the bottom with nothing more loading in.
      if (!found && sc.scrollTop === before) {
        await wait(600);
        found = findLivePostContainer(postId);
        if (!found && sc.scrollTop === before && (up || sc.scrollHeight <= before + sc.clientHeight + 2)) break;
      }
    }
    return found;
  }

  // The post's live container, scrolling Threads' feed to it if it was
  // unmounted. Only feed posts (in feedOrder) can be scrolled back to.
  async function resolveLivePost(postId, feedOrder = []) {
    return findLivePostContainer(postId) ||
      (feedOrder.includes(postId) ? await revealLivePost(postId, feedOrder) : null);
  }

  async function openShareDialog(postId, feedOrder) {
    if (findShareDialog()) return { ok: true };
    const container = await resolveLivePost(postId, feedOrder);
    if (!container) return { ok: false, reason: 'detached' };
    const btn = Array.from(container.querySelectorAll('[role="button"], button'))
      .find((b) => isOwnedBy(b, container) && /^(Share|分享)/i.test(getSvgActionLabel(b)));
    if (!btn) return { ok: false, reason: 'no-share-button' };
    btn.click();
    return (await waitFor(findShareDialog, 40, 100)) ? { ok: true } : { ok: false, reason: 'no-dialog' };
  }

  function getShareRecipients() {
    const dlg = findShareDialog();
    if (!dlg) return null;
    const seen = new Set();
    const list = [];
    for (const opt of dlg.querySelectorAll('[role="option"]')) {
      const info = shareOptionInfo(opt);
      if (!info.username || seen.has(info.username)) continue;
      seen.add(info.username);
      list.push({
        ...info,
        selected: opt.getAttribute('aria-selected') === 'true',
        avatarLetter: (info.displayName || info.username)[0]?.toUpperCase() || 'U',
        avatarColor: hashColor(info.username)
      });
    }
    return list;
  }

  function searchShareRecipients(query) {
    const input = findShareDialog()?.querySelector('input[type="text"]');
    if (!input) return false;
    // React tracks the value through the native setter.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(query || ''));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  function shareDialogButtons(dlg) {
    return Array.from(dlg.querySelectorAll('[role="button"], button'))
      .filter((b) => !b.closest('[role="option"]'));
  }

  async function closeShareDialog() {
    const dlg = findShareDialog();
    if (!dlg) return true;
    for (const opt of dlg.querySelectorAll('[role="option"][aria-selected="true"]')) opt.click();
    await wait(100);
    const btn = dlg.querySelector('header [role="button"]') ||
      shareDialogButtons(dlg).find((b) => /^(取消|關閉|Cancel|Close)$/i.test((b.textContent || '').trim()));
    btn?.click();
    return Boolean(await waitFor(() => !findShareDialog(), 20, 100));
  }

  // Sends the post to exactly one recipient, with an optional note.
  async function sendShareToRecipient(username, note) {
    const dlg = findShareDialog();
    if (!dlg) return { ok: false, reason: 'no-dialog' };
    const options = () => Array.from(dlg.querySelectorAll('[role="option"]'));

    // Untick everyone else, then tick the target.
    for (const opt of options()) {
      if (opt.getAttribute('aria-selected') === 'true' && shareOptionInfo(opt).username !== username) opt.click();
    }
    const target = options().find((o) => shareOptionInfo(o).username === username);
    if (!target) return { ok: false, reason: 'no-recipient' };
    const before = new Set(shareDialogButtons(dlg));
    if (target.getAttribute('aria-selected') !== 'true') target.click();

    const onlyTarget = () => {
      const selected = options().filter((o) => o.getAttribute('aria-selected') === 'true');
      return selected.length === 1 && shareOptionInfo(selected[0]).username === username;
    };
    const ready = await waitFor(() => {
      const box = dlg.querySelector('[role="textbox"][contenteditable="true"]');
      const now = shareDialogButtons(dlg);
      const sendBtn = now.find((b) => !before.has(b) && isSendBtn(b)) || now.find(isSendBtn);
      return box && sendBtn && { box, sendBtn };
    }, 30, 100);
    if (!ready) return { ok: false, reason: 'no-send-button' };
    if (!onlyTarget()) return { ok: false, reason: 'recipient-mismatch' };

    const cleanNote = String(note || '').replace(/\r\n?/g, '\n').trim();
    if (cleanNote) {
      if (!(await typeIntoLexical(ready.box, cleanNote))) return { ok: false, reason: 'text-mismatch' };
    } else if (!(await clearDmComposer(ready.box))) {
      return { ok: false, reason: 'composer-busy' };
    }
    // Threads briefly pushes /messages while this dialog is open, so check the
    // dialog itself rather than the URL.
    if (findShareDialog() !== dlg || !onlyTarget()) return { ok: false, reason: 'dialog-changed' };

    ready.sendBtn.click();
    return (await waitFor(() => !document.contains(dlg) || !findShareDialog(), 40, 100))
      ? { ok: true }
      : { ok: false, reason: 'not-confirmed' };
  }

  function scrapePage() {
    if (isMessagesPage()) return scrapeMessagesPage();
    const sidebar = scrapeSidebar();
    const containers = getTopLevelContainers().filter(
      (c) => !sidebar.roots.some((r) => r.contains(c))
    );
    const entries = [];
    const seenIds = new Set();

    for (const c of containers) {
      const post = parsePostContainer(c, false);
      if (post && !seenIds.has(post.id)) {
        seenIds.add(post.id);
        entries.push({ post, container: c });
      }
    }

    const detailId = getPostDetailIdFromUrl();
    if (detailId) {
      const mainEntry = entries.find((e) => e.post.id === detailId) || null;
      if (!mainEntry) {
        // Detail screen is still transitioning / hydrating; don't mistake background feed posts for replies
        return {
          mode: 'detail-loading',
          detailId,
          mainPost: null,
          replies: []
        };
      }

      const mainPost = mainEntry.post;
      const mainContainer = mainEntry.container;
      const mainRect = mainContainer.getBoundingClientRect();

      // Only include replies in the SAME main column & strictly AFTER the main post (excludes hidden feed + right sidebar "引用內容")
      const replyEntries = entries.filter((e) => {
        if (e.post.id === mainPost.id) return false;
        const pos = mainContainer.compareDocumentPosition(e.container);
        if (!(pos & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
        const r = e.container.getBoundingClientRect();
        // Must align horizontally with the main column (rejects right sidebar panels)
        const overlapX = Math.min(mainRect.right, r.right) - Math.max(mainRect.left, r.left);
        if (overlapX < Math.min(mainRect.width, r.width) * 0.45) return false;
        return true;
      });

      // Group replies into nested clusters (樓中樓) by shared thread-group wrapper
      const clusterRoots = new Map();
      const clusterContainers = new Map();

      for (const entry of replyEntries) {
        const anchor = findReplyClusterAnchor(entry.container, mainContainer);
        if (mainPost && entry.post.author === mainPost.author) {
          entry.post.isAuthor = true;
        }

        if (anchor && clusterRoots.has(anchor)) {
          const rootPost = clusterRoots.get(anchor);
          entry.post.replyDepth = 1;
          entry.post.parentAuthor = rootPost.author;
          clusterContainers.get(anchor).push(entry);
        } else {
          entry.post.replyDepth = 0;
          entry.post.parentAuthor = '';
          if (anchor) {
            clusterRoots.set(anchor, entry.post);
            clusterContainers.set(anchor, [entry]);
          }
        }
      }

      // Attach any "顯示回覆 / View replies" expand button found on each reply cluster
      for (const [anchor, groupEntries] of clusterContainers.entries()) {
        const lastEntry = groupEntries[groupEntries.length - 1];
        const found = findExpandRepliesButton(
          anchor,
          groupEntries.map((g) => g.container)
        );
        if (found) {
          lastEntry.post.hasExpandReplies = true;
          lastEntry.post.expandRepliesLabel = found.label;
          expandRepliesBtnMap.set(lastEntry.post.id, found.el);
        }
      }

      return {
        mode: 'detail',
        sidebar: sidebar.data,
        detailId,
        mainPost,
        replies: replyEntries.map((e) => e.post)
      };
    }

    return {
      mode: 'feed',
      sidebar: sidebar.data,
      detailId: null,
      // Real feed posts always carry a /@user/post/ID time link; cards without
      // one (follow suggestions, promos) are not mail.
      posts: entries.map((e) => e.post).filter((p) => Boolean(p.postHref))
    };
  }

  async function triggerAction(postId, actionType, feedOrder) {
    const container = await resolveLivePost(postId, feedOrder);
    if (!container) return { ok: false, reason: 'detached' };

    const actions = extractActions(container);
    const btn =
      actionType === 'like' ? actions.likeBtn :
      actionType === 'repost' ? actions.repostBtn :
      actionType === 'reply' ? actions.replyBtn : null;

    if (!btn) return { ok: false, reason: 'not-found' };

    btn.click();
    return { ok: true };
  }

  function navigateToPostDetail(post) {
    const container = liveNodeMap.get(post.id);
    if (container && document.contains(container)) {
      const timeLink = Array.from(container.querySelectorAll('a[href*="/post/"]'))
        .find((a) => isOwnedBy(a, container) && a.querySelector('time'));
      if (timeLink) {
        timeLink.click();
        return true;
      }
    }
    if (post.url) {
      location.href = post.url;
      return true;
    }
    return false;
  }

  function isOnHomeFeed() {
    if (!/^https?:$/i.test(location.protocol)) return true;
    return location.pathname === '/' || /^\/(for_you|following)\/?$/i.test(location.pathname);
  }

  function navigateToHomeFeed() {
    const candidates = Array.from(document.querySelectorAll('nav a[href="/"], [role="navigation"] a[href="/"], header a[href="/"], a[href="/"]'))
      .filter((a) => !a.closest('#to-outlook-root'));

    const preferred = candidates.find((a) => {
      const txt = (a.innerText || a.textContent || '').trim();
      const lbl = getSvgActionLabel(a);
      return /^(Home|For you|首頁|為你推薦)$/i.test(txt) || /^(Home|For you|首頁|為你推薦)$/i.test(lbl);
    });

    const navLink = preferred || candidates.find((a) => a.closest('nav, [role="navigation"]')) || candidates[0];
    if (navLink) {
      navLink.click();
      return true;
    }

    if (/^https?:$/i.test(location.protocol)) {
      location.href = '/';
      return true;
    }
    return false;
  }

  function navigateBackToFeed() {
    const backBtn = Array.from(document.querySelectorAll('button, [role="button"]')).find((b) => {
      if (b.closest('#to-outlook-root')) return false;
      const lbl = getSvgActionLabel(b);
      return /^(Back|返回)$/i.test(lbl);
    });
    if (backBtn) {
      backBtn.click();
      return true;
    }
    if (history.length > 1) {
      history.back();
      return true;
    }
    return navigateToHomeFeed();
  }

  function triggerFeedScrollLoad() {
    // Multi-column mode: window.scrollBy() does nothing, so scroll the main feed column.
    // Like getTopLevelContainers(), only with two or more columns: a single column
    // keeps the original window scroll.
    const cols = getFeedColumns();
    const main = cols.length > 1 ? getMainFeedColumn(cols) : null;
    if (main) {
      main.scrollBy({ top: Math.max(main.clientHeight * 1.4, 900), behavior: 'auto' });
      return;
    }
    const step = Math.max(window.innerHeight * 1.4, 900);
    window.scrollBy({ top: step, behavior: 'auto' });
  }

  function triggerNativeCreate() {
    const createBtn = Array.from(document.querySelectorAll('button, [role="button"], a')).find((el) => {
      if (el.closest('#to-outlook-root')) return false;
      const lbl = getSvgActionLabel(el);
      return /^(Create|建立|發文|新串文)$/i.test(lbl);
    });
    if (createBtn) {
      createBtn.click();
      return true;
    }
    return false;
  }

  function triggerExpandSubReplies(replyId) {
    const btn = expandRepliesBtnMap.get(replyId);
    if (btn && document.contains(btn)) {
      btn.click();
      return { ok: true, mode: 'inline' };
    }
    const container = liveNodeMap.get(replyId);
    if (container && document.contains(container)) {
      const scope = container.parentElement?.parentElement || container.parentElement;
      const found = findExpandRepliesButton(scope, [container]);
      if (found?.el) {
        found.el.click();
        return { ok: true, mode: 'inline' };
      }
    }
    return { ok: false };
  }

  const MORE_REPLIES_RE = /^(顯示更多回覆|查看其他回覆|View more replies|Show more replies|Load more replies)/i;

  function findMoreRepliesButton() {
    const candidates = Array.from(document.querySelectorAll('button, [role="button"], a'))
      .filter((el) => !el.closest('#to-outlook-root'));
    return candidates.find((el) => MORE_REPLIES_RE.test((el.innerText || el.textContent || '').trim())) || null;
  }

  function hasMoreRepliesButton() {
    return Boolean(findMoreRepliesButton());
  }

  function loadMoreReplies() {
    const moreBtn = findMoreRepliesButton();
    if (moreBtn) moreBtn.click();
    // Always scroll as before: Threads also lazy-loads replies on scroll when
    // there is no "顯示更多回覆" button.
    triggerFeedScrollLoad();
    return Boolean(moreBtn);
  }

  function getLiveVideo(videoKey) {
    const ref = videoNodeMap.get(videoKey);
    if (!ref) return null;
    if (ref.video && document.contains(ref.video)) {
      return ref.video;
    }
    const container =
      (ref.container && document.contains(ref.container) ? ref.container : null) ||
      (ref.postId ? liveNodeMap.get(ref.postId) : null);
    if (container && document.contains(container)) {
      const list = Array.from(container.querySelectorAll('video'))
        .filter((v) => isOwnedBy(v, container));
      const fresh = list[ref.idx] || list[0] || null;
      if (fresh) {
        ref.video = fresh;
        ref.container = container;
        return fresh;
      }
    }
    return null;
  }

  window.TO_PARSER = {
    scrapePage,
    triggerAction,
    triggerExpandSubReplies,
    loadMoreReplies,
    hasMoreRepliesButton,
    navigateToPostDetail,
    navigateBackToFeed,
    navigateToHomeFeed,
    isOnHomeFeed,
    triggerFeedScrollLoad,
    triggerNativeCreate,
    getPostDetailIdFromUrl,
    openSidebarItem,
    followSidebarSuggestion,
    getLiveVideo,
    isMessagesPage,
    isDmOriginalOf,
    navigateToMessages,
    openDmConversation,
    scrollDmThread,
    revealDmOriginal,
    sendDmMessage,
    openShareDialog,
    getShareRecipients,
    searchShareRecipients,
    sendShareToRecipient,
    closeShareDialog
  };
})();
