/*! ShipNote widget — dependency-free embed script (static + hosted modes).
 *
 * Static mode (works on any static host, no server):
 *   <script src="widget.js"
 *           data-shipnote-mode="static"
 *           data-shipnote-widget="drawer"
 *           data-shipnote-position="bottom-right"
 *           data-shipnote-config="BASE64_UTF8_JSON"></script>
 *
 * Hosted mode (Cloudflare Worker + D1):
 *   <script src="widget.js"
 *           data-shipnote-mode="hosted"
 *           data-shipnote-site="my-product"
 *           data-shipnote-endpoint="https://shipnote.example.workers.dev/api/public/site/my-product"
 *           data-shipnote-widget="drawer"></script>
 *
 * Config shape: { v:1, site:{name,slug,color}, plan:'free'|'pro',
 *                 widget:{type,position}, posts:[{id,title,category,date,body}] }
 */
(function () {
  'use strict';

  var script = document.currentScript;
  if (!script) return;
  if (window.__shipnoteWidgetBooted) return;
  window.__shipnoteWidgetBooted = true;

  function attr(n) {
    return (script && script.getAttribute('data-shipnote-' + n)) || '';
  }

  var baseUrl = '';
  try { baseUrl = new URL('.', script.src).href; } catch (e) { baseUrl = ''; }

  var CAT = { 'new': 'New', improved: 'Improved', fixed: 'Fixed' };
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function fmtDate(iso) {
    var p = String(iso || '').split('-');
    if (p.length < 3) return String(iso || '');
    var d = new Date(+p[0], (+p[1] || 1) - 1, +p[2] || 1);
    if (isNaN(d.getTime())) return String(iso || '');
    return MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  }

  function inlineMd(escaped) {
    var codes = [];
    var out = escaped.replace(/`([^`]+)`/g, function (m, c) {
      codes.push(c);
      return '\u0000' + (codes.length - 1) + '\u0000';
    });
    out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, text, url) {
      if (/^(https?:\/\/|mailto:|\/|#)/i.test(url)) {
        return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + text + '</a>';
      }
      return m;
    });
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    out = out.replace(/(^|[^_])_([^_\n]+)_/g, '$1<em>$2</em>');
    out = out.replace(/\u0000(\d+)\u0000/g, function (m, i) {
      return '<code>' + codes[+i] + '</code>';
    });
    return out;
  }

  function mdToHtml(src) {
    var lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
    var html = [];
    var para = [];
    var list = null;

    function flushPara() {
      if (!para.length) return;
      html.push('<p>' + para.map(inlineMd).join('<br>') + '</p>');
      para = [];
    }
    function flushList() {
      if (!list) return;
      html.push('</' + list + '>');
      list = null;
    }

    lines.forEach(function (raw) {
      var line = raw.replace(/\s+$/, '');
      var m;
      if (!line.trim()) { flushPara(); flushList(); return; }
      if ((m = line.match(/^(#{1,3})\s+(.*)$/))) {
        flushPara(); flushList();
        var lvl = Math.min(3, m[1].length) + 3;
        html.push('<h' + lvl + '>' + inlineMd(escHtml(m[2])) + '</h' + lvl + '>');
        return;
      }
      if ((m = line.match(/^\s*[-*]\s+(.*)$/))) {
        flushPara();
        if (list !== 'ul') { flushList(); html.push('<ul>'); list = 'ul'; }
        html.push('<li>' + inlineMd(escHtml(m[1])) + '</li>');
        return;
      }
      if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
        flushPara();
        if (list !== 'ol') { flushList(); html.push('<ol>'); list = 'ol'; }
        html.push('<li>' + inlineMd(escHtml(m[1])) + '</li>');
        return;
      }
      if (/^>\s?/.test(line)) {
        flushPara(); flushList();
        html.push('<blockquote>' + inlineMd(escHtml(line.replace(/^>\s?/, ''))) + '</blockquote>');
        return;
      }
      flushList();
      para.push(escHtml(line));
    });
    flushPara(); flushList();
    return html.join('');
  }

  function decodeConfig(b64) {
    try {
      var clean = String(b64 || '').replace(/-/g, '+').replace(/_/g, '/').trim();
      var bin = atob(clean);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var json = (typeof TextDecoder !== 'undefined')
        ? new TextDecoder().decode(bytes)
        : decodeURIComponent(escape(bin));
      return JSON.parse(json);
    } catch (e) {
      return null;
    }
  }

  var CSS = [
    ':host{all:initial}',
    '*,*:before,*:after{box-sizing:border-box}',
    '[hidden]{display:none!important}',
    '.sn-launcher{position:fixed;bottom:20px;right:20px;z-index:2147483000;display:inline-flex;align-items:center;gap:8px;',
    '  background:__ACCENT__;color:#fff;border:none;border-radius:999px;padding:11px 16px;',
    '  font:600 14px/1 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;cursor:pointer;',
    '  box-shadow:0 12px 28px -10px rgba(16,17,20,.5)}',
    '.sn-launcher.pos-bottom-left{right:auto;left:20px}',
    '.sn-launcher:focus-visible{outline:2px solid #14161A;outline-offset:2px}',
    '.sn-spark{font-size:12px;line-height:1}',
    '.sn-count{background:#fff;color:#14161A;border-radius:999px;min-width:19px;height:19px;padding:0 5px;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:700}',
    '.sn-backdrop{position:fixed;inset:0;background:rgba(15,17,20,.42);z-index:2147483001}',
    '.sn-panel{position:fixed;z-index:2147483002;background:#fff;color:#14161A;display:flex;flex-direction:column;overflow:hidden;',
    '  font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;box-shadow:0 30px 80px -20px rgba(16,17,20,.55);text-align:left}',
    '.sn-panel.type-drawer{top:0;bottom:0;right:0;width:min(400px,92vw);border-left:1px solid #E7E2D8}',
    '.sn-panel.type-drawer.pos-bottom-left{right:auto;left:0;border-left:none;border-right:1px solid #E7E2D8}',
    '.sn-panel.type-popup{left:50%;top:50%;transform:translate(-50%,-50%);width:min(430px,92vw);max-height:82vh;border-radius:16px}',
    '.sn-panel.type-badge{right:20px;bottom:76px;width:min(360px,90vw);max-height:72vh;border:1px solid #E7E2D8;border-radius:16px}',
    '.sn-panel.type-badge.pos-bottom-left{right:auto;left:20px}',
    '.sn-panel.open{animation:snIn .18s ease-out}',
    '@keyframes snIn{from{opacity:0}to{opacity:1}}',
    '.sn-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:15px 16px;border-bottom:1px solid #E7E2D8;background:#FCFBF8}',
    '.sn-head-t b{display:block;font-size:15px;letter-spacing:-.01em;font-weight:650}',
    '.sn-head-t span{font-size:11.5px;color:#6E7278}',
    '.sn-close{background:none;border:1px solid #E7E2D8;border-radius:8px;width:28px;height:28px;font-size:17px;line-height:1;color:#4C5057;cursor:pointer;flex:none;padding:0}',
    '.sn-close:hover{background:#fff}',
    '.sn-feed{overflow:auto;padding:4px 16px 12px;flex:1}',
    '.sn-item{padding:13px 0;border-bottom:1px solid #F1EEE7}',
    '.sn-item:last-child{border-bottom:none}',
    '.sn-item-top{display:flex;align-items:center;gap:8px;margin-bottom:4px}',
    '.sn-item-top time{font-size:11.5px;color:#9A9EA4}',
    '.sn-cat{font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;border-radius:999px;padding:2px 7px}',
    '.sn-cat.cat-new{background:#E7F2EC;color:#2F7D5B}',
    '.sn-cat.cat-improved{background:#FDF1E3;color:#8A5520}',
    '.sn-cat.cat-fixed{background:#E8F0F8;color:#2F5F8A}',
    '.sn-title{margin:3px 0 0;font-size:14px;letter-spacing:-.01em;font-weight:650}',
    '.sn-body{font-size:13px;color:#3C4046;margin-top:4px}',
    '.sn-body p{margin:6px 0 0}',
    '.sn-body ul,.sn-body ol{margin:6px 0 0;padding-left:18px}',
    '.sn-body h4,.sn-body h5,.sn-body h6{margin:8px 0 0;font-size:13px;font-weight:650}',
    '.sn-body code{font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:#F4F2EC;border-radius:4px;padding:1px 4px}',
    '.sn-body a{color:#8A5520}',
    '.sn-body blockquote{margin:6px 0 0;padding-left:10px;border-left:2px solid #E7E2D8;color:#6E7278}',
    '.sn-empty{padding:26px 4px;color:#6E7278;font-size:13px}',
    '.sn-foot{border-top:1px solid #E7E2D8;padding:9px 16px;text-align:center;font-size:11.5px;color:#6E7278;background:#FCFBF8}',
    '.sn-foot a{color:inherit;text-decoration:none}',
    '.sn-foot a:hover{text-decoration:underline}'
  ].join('\n');

  function boot(cfg) {
    if (!cfg || typeof cfg !== 'object') return;
    var site = cfg.site || {};
    var widgetCfg = cfg.widget || {};
    var type = ['badge', 'popup', 'drawer'].indexOf(attr('widget')) >= 0 ? attr('widget')
      : (['badge', 'popup', 'drawer'].indexOf(widgetCfg.type) >= 0 ? widgetCfg.type : 'drawer');
    var position = ['bottom-right', 'bottom-left'].indexOf(attr('position')) >= 0 ? attr('position')
      : (['bottom-right', 'bottom-left'].indexOf(widgetCfg.position) >= 0 ? widgetCfg.position : 'bottom-right');
    var accent = /^#[0-9a-fA-F]{6}$/.test(site.color || '') ? site.color : '#E2964A';
    var plan = cfg.plan === 'pro' ? 'pro' : 'free';
    var posts = Array.isArray(cfg.posts) ? cfg.posts.filter(function (p) {
      return p && (p.title || p.body);
    }) : [];

    posts = posts.slice().sort(function (a, b) {
      if (a.date !== b.date) return String(a.date || '') < String(b.date || '') ? 1 : -1;
      return (+b.createdAt || 0) - (+a.createdAt || 0);
    });

    var old = document.getElementById('shipnote-widget');
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var host = document.createElement('div');
    host.id = 'shipnote-widget';
    host.setAttribute('data-shipnote-widget-type', type);
    host.setAttribute('data-shipnote-position', position);
    var root = host.attachShadow({ mode: 'open' });

    var style = document.createElement('style');
    style.textContent = CSS.replace(/__ACCENT__/g, accent);
    root.appendChild(style);

    var launcher = document.createElement('button');
    launcher.type = 'button';
    launcher.className = 'sn-launcher pos-' + position;
    launcher.setAttribute('aria-expanded', 'false');
    launcher.setAttribute('aria-haspopup', 'dialog');
    launcher.setAttribute('aria-label', "What's new — open changelog");
    launcher.innerHTML = '<span class="sn-spark" aria-hidden="true">✦</span><span>What\'s new</span>' +
      (posts.length ? '<span class="sn-count">' + posts.length + '</span>' : '');

    var backdrop = document.createElement('div');
    backdrop.className = 'sn-backdrop';
    backdrop.hidden = true;

    var panel = document.createElement('section');
    panel.className = 'sn-panel type-' + type + ' pos-' + position;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', (site.name || 'Product') + ' changelog');
    panel.hidden = true;

    var feedHtml;
    if (!posts.length) {
      feedHtml = '<div class="sn-empty">No updates yet.</div>';
    } else {
      feedHtml = posts.map(function (p) {
        var cat = ['new', 'improved', 'fixed'].indexOf(p.category) >= 0 ? p.category : 'new';
        return '<article class="sn-item">' +
          '<div class="sn-item-top"><span class="sn-cat cat-' + cat + '">' + CAT[cat] + '</span>' +
          '<time>' + escHtml(fmtDate(p.date)) + '</time></div>' +
          '<div class="sn-title">' + escHtml(p.title || 'Untitled post') + '</div>' +
          (p.body ? '<div class="sn-body">' + mdToHtml(p.body) + '</div>' : '') +
          '</article>';
      }).join('');
    }

    var footHtml = plan === 'free'
      ? '<div class="sn-foot"><a href="' + escHtml(baseUrl || '#') + '" target="_blank" rel="noopener">Powered by <b>ShipNote</b></a></div>'
      : '';

    panel.innerHTML =
      '<div class="sn-head"><div class="sn-head-t"><b>' + escHtml(site.name || 'Changelog') + '</b>' +
      '<span>Changelog &amp; product updates</span></div>' +
      '<button type="button" class="sn-close" aria-label="Close changelog">×</button></div>' +
      '<div class="sn-feed">' + feedHtml + '</div>' + footHtml;

    root.appendChild(launcher);
    root.appendChild(backdrop);
    root.appendChild(panel);
    (document.body || document.documentElement).appendChild(host);

    function open() {
      panel.hidden = false;
      backdrop.hidden = false;
      panel.classList.add('open');
      launcher.setAttribute('aria-expanded', 'true');
      var closeBtn = panel.querySelector('.sn-close');
      if (closeBtn && closeBtn.focus) {
        try { closeBtn.focus(); } catch (e) {}
      }
    }
    function close() {
      if (panel.hidden) return;
      panel.hidden = true;
      backdrop.hidden = true;
      panel.classList.remove('open');
      launcher.setAttribute('aria-expanded', 'false');
      try { launcher.focus(); } catch (e) {}
    }

    launcher.addEventListener('click', function () {
      if (panel.hidden) open(); else close();
    });
    backdrop.addEventListener('click', close);
    panel.querySelector('.sn-close').addEventListener('click', close);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !panel.hidden) close();
    });
    if (type === 'badge') {
      document.addEventListener('click', function (e) {
        if (panel.hidden) return;
        var path = typeof e.composedPath === 'function' ? e.composedPath() : [];
        if (path.indexOf(host) < 0) close();
      });
    }
  }

  var mode = attr('mode');
  var configAttr = attr('config');
  var siteSlug = attr('site');

  if (configAttr) {
    var cfg = decodeConfig(configAttr);
    if (cfg) boot(cfg);
  } else if (siteSlug) {
    var endpoint = attr('endpoint');
    if (!endpoint) endpoint = baseUrl + 'api/public/site/' + encodeURIComponent(siteSlug);
    if (typeof fetch === 'function') {
      fetch(endpoint, { headers: { accept: 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (data) {
          if (!data) return;
          var c = data.config ? data.config : data;
          if (c && c.site) boot(c);
        })
        .catch(function () {});
    }
  } else if (mode === 'static') {
    /* nothing to render */
  }
})();
