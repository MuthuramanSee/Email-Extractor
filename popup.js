// Email & Name Extractor Pro - Popup Script

let extractedData = [];
let pageMetadata = {};

const extractBtn = document.getElementById('extractBtn');
const nameToggle = document.getElementById('nameToggle');
const statsBar = document.getElementById('statsBar');
const resultsSection = document.getElementById('resultsSection');
const resultsList = document.getElementById('resultsList');
const loading = document.getElementById('loading');
const emptyState = document.getElementById('emptyState');
const emailCount = document.getElementById('emailCount');
const nameCount = document.getElementById('nameCount');
const copyAllBtn = document.getElementById('copyAllBtn');
const downloadBtn = document.getElementById('downloadBtn');
const toast = document.getElementById('toast');

extractBtn.addEventListener('click', async () => {
  setLoading(true);
  hideAll();
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [emailResult, metaResult] = await Promise.all([
      chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractEmailsAndNamesFromPage }),
      chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractPageMetadata }),
    ]);
    setLoading(false);
    pageMetadata = metaResult?.[0]?.result || {};
    extractedData = emailResult?.[0]?.result || [];
    renderMeta(pageMetadata);
    if (extractedData.length === 0) { showEmpty(); return; }
    renderResults(extractedData);
  } catch (e) {
    setLoading(false);
    showEmpty();
  }
});

function extractPageMetadata() {
  function getMeta(selectors) {
    for (const sel of selectors) {
      try {
        const el = document.querySelector(sel);
        if (el) {
          const val = (el.getAttribute('content') || el.innerText || el.textContent || '').trim();
          if (val) return val;
        }
      } catch(e) {}
    }
    return '';
  }
  const title = getMeta([
    'meta[name="citation_title"]', 'meta[property="og:title"]', 'meta[name="dc.title"]',
    'h1.title', 'h1.article-title', '.article-title h1', '.article__title h1', '.title-box h1', 'h1'
  ]);
  const journal = getMeta([
    'meta[name="citation_journal_title"]', 'meta[property="og:site_name"]', 'meta[name="dc.source"]',
    '.journal-title', '.journal-name', '.journal_title', '[class*="journal-title"]',
    'header .logo-text', '.navbar-brand span'
  ]);
  let doi = getMeta(['meta[name="citation_doi"]', 'meta[name="dc.identifier"]']);
  if (!doi) {
    const a = document.querySelector('a[href*="doi.org"]');
    if (a) doi = (a.getAttribute('href') || '').replace(/^https?:\/\/doi\.org\//i, '');
  }
  return { title, journal, doi };
}

function extractEmailsAndNamesFromPage() {
  const emailRegex = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,7}/;
  const allEmails = new Map();

  function getNameBeforeAnchor(anchor) {
    let container = anchor.parentElement;
    for (let i = 0; i < 4; i++) {
      if (!container) break;
      const tag = container.tagName || '';
      if (['P','DIV','SECTION','ARTICLE','LI','SPAN','TD','TH'].includes(tag)) break;
      container = container.parentElement;
    }
    if (!container) container = anchor.parentElement;
    const fullText = container.innerText || container.textContent || '';
    const anchorText = anchor.innerText || anchor.textContent || '';
    const anchorIdx = fullText.indexOf(anchorText.trim());
    const before = anchorIdx > 0 ? fullText.substring(0, anchorIdx) : fullText;
    const cleaned = before.replace(/\d+[\s,\d]*/g, ' ').replace(/\band\b/gi, ' ').replace(/[,;]/g, ' ').trim();
    const namePattern = /(\p{Lu}[\p{L}\-']+(?:\s+\p{Lu}[\p{L}\-']+){1,4})/gu;
    const matches = [...cleaned.matchAll(namePattern)];
    if (matches.length > 0) return matches[matches.length - 1][1].trim();
    return '';
  }

  function getNameFromAttrs(anchor) {
    const aria = anchor.getAttribute('aria-label') || '';
    if (aria && !aria.includes('@') && aria.length > 1) return aria.trim();
    const title = anchor.getAttribute('title') || '';
    if (title && !title.includes('@') && title.length > 1) return title.trim();
    return '';
  }

  document.querySelectorAll('a[href*="mailto:"]').forEach(anchor => {
    const href = anchor.getAttribute('href') || '';
    const match = href.match(/mailto:([^?&"'\s>]+)/i);
    if (!match) return;
    const email = match[1].trim().toLowerCase();
    if (!emailRegex.test(email)) return;
    let name = '';
    const anchorText = (anchor.innerText || anchor.textContent || '').trim();
    if (anchorText && !anchorText.includes('@') && anchorText.length > 2 && anchorText.length < 100 && /[a-zA-Z]{3,}/.test(anchorText)) name = anchorText;
    if (!name) name = getNameFromAttrs(anchor);
    if (!name) name = getNameBeforeAnchor(anchor);
    if (!allEmails.has(email)) allEmails.set(email, { email, name: name.replace(/\s+/g, ' ').trim() });
    else if (!allEmails.get(email).name && name) allEmails.get(email).name = name.replace(/\s+/g, ' ').trim();
  });

  const text = document.body.innerText || document.body.textContent || '';
  (text.match(/[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,7}/g) || []).forEach(email => {
    const e = email.trim().toLowerCase();
    if (allEmails.has(e)) return;
    let name = '';
    const idx = text.indexOf(email);
    if (idx !== -1) {
      const before = text.substring(Math.max(0, idx - 150), idx);
      const m = before.match(/(\p{Lu}[\p{L}\-']+(?:\s+\p{Lu}[\p{L}\-']+){1,4})\s*$/u);
      if (m) name = m[1].trim();
    }
    allEmails.set(e, { email: e, name });
  });

  allEmails.forEach((val, key) => {
    if (!val.name) {
      const parts = key.split('@')[0].replace(/[0-9]+/g, '').split(/[._\-]+/)
        .filter(p => p.length > 1).map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase());
      if (parts.length >= 2) val.name = parts.slice(0, 2).join(' ');
      else if (parts.length === 1) val.name = parts[0];
    }
  });

  return [...allEmails.values()];
}

function renderMeta(meta) {
  const section = document.getElementById('metaSection');
  if (!meta || (!meta.title && !meta.journal && !meta.doi)) { section.classList.add('hidden'); return; }
  section.classList.remove('hidden');
  document.getElementById('metaTitle').textContent = meta.title || '—';
  document.getElementById('metaJournal').textContent = meta.journal || '—';
  const doiRow = document.getElementById('metaDoiRow');
  if (meta.doi) { document.getElementById('metaDoi').textContent = meta.doi; doiRow.style.display = ''; }
  else doiRow.style.display = 'none';
}

function renderResults(data) {
  statsBar.classList.remove('hidden');
  emailCount.textContent = data.length;
  nameCount.textContent = data.filter(d => d.name && d.name.length > 1).length;
  resultsSection.classList.remove('hidden');
  resultsList.innerHTML = '';
  data.forEach((item, i) => {
    const tr = document.createElement('tr');
    tr.style.animationDelay = `${i * 0.04}s`;
    const hasRealName = item.name && item.name.length > 1;
    const displayName = item.name || '—';
    tr.innerHTML = `
      <td class="td-name"><span class="name-text ${!hasRealName ? 'derived' : ''}" title="${displayName}">${displayName}</span></td>
      <td class="td-email"><span class="email-text" title="${item.email}">${item.email}</span></td>
      <td class="td-copy">⧉</td>`;
    tr.addEventListener('click', () => { copyText(`${item.name || ''}\t${item.email}`.trim()); showToast('✓ Copied!'); });
    resultsList.appendChild(tr);
  });
}

copyAllBtn.addEventListener('click', () => {
  copyText(extractedData.map(d => d.name ? `${d.name}\t${d.email}` : d.email).join('\n'));
  showToast(`✓ Copied ${extractedData.length} entries!`);
});

downloadBtn.addEventListener('click', () => {
  let csv = '';
  if (pageMetadata.title || pageMetadata.journal) {
    csv += `"Article Title","${(pageMetadata.title || '').replace(/"/g, '""')}"\n`;
    csv += `"Journal","${(pageMetadata.journal || '').replace(/"/g, '""')}"\n`;
    if (pageMetadata.doi) csv += `"DOI","${pageMetadata.doi}"\n`;
    csv += '\n';
  }
  csv += 'Name,Email\n';
  extractedData.forEach(d => { csv += `"${(d.name || '').replace(/"/g, '""')}","${d.email}"\n`; });
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'extracted_data.csv'; a.click();
  URL.revokeObjectURL(url);
  showToast('✓ CSV downloaded!');
});

nameToggle.addEventListener('change', () => { if (extractedData.length > 0) renderResults(extractedData); });

function setLoading(val) { loading.classList.toggle('hidden', !val); extractBtn.disabled = val; }
function hideAll() {
  ['statsBar','resultsSection','emptyState','loading','metaSection'].forEach(id => document.getElementById(id).classList.add('hidden'));
}
function showEmpty() { emptyState.classList.remove('hidden'); }
function copyText(text) {
  navigator.clipboard.writeText(text).catch(() => {
    const el = document.createElement('textarea'); el.value = text;
    document.body.appendChild(el); el.select(); document.execCommand('copy'); document.body.removeChild(el);
  });
}
function showToast(msg) {
  toast.textContent = msg; toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2200);
}
