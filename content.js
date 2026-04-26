// Email & Name Extractor - Content Script

function extractEmailsAndNames() {
  const text = document.body.innerText || document.body.textContent;
  const html = document.body.innerHTML;

  // Extract emails
  const emailRegex = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;
  const emails = [...new Set(text.match(emailRegex) || [])];

  const results = [];

  emails.forEach(email => {
    let name = "";

    // Strategy 1: Check mailto links with name
    const mailtoRegex = new RegExp(`mailto:${escapeRegex(email)}[^"]*"[^>]*>([^<]+)<`, 'gi');
    const mailtoMatch = html.match(mailtoRegex);
    if (mailtoMatch) {
      const innerMatch = mailtoMatch[0].match(/>([^<]+)</);
      if (innerMatch) name = cleanName(innerMatch[1]);
    }

    // Strategy 2: Look for name before/after email in text
    if (!name) {
      const emailIdx = text.indexOf(email);
      if (emailIdx !== -1) {
        // Check before the email (within 100 chars)
        const before = text.substring(Math.max(0, emailIdx - 120), emailIdx).trim();
        // Check after the email
        const after = text.substring(emailIdx + email.length, emailIdx + email.length + 120).trim();

        // Name patterns: "John Doe <email>" or "Name: John Doe" or nearby capitalized words
        const nameBeforePatterns = [
          /([A-Z][a-z]+ [A-Z][a-z]+(?:\s[A-Z][a-z]+)?)\s*[:<\-]?\s*$/,  // Full name before
          /([A-Z][a-z]{2,})\s*$/,  // Single name before
        ];
        const nameAfterPatterns = [
          /^\s*[:\-]?\s*([A-Z][a-z]+ [A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/,
          /^\s*[:\-]?\s*([A-Z][a-z]{2,})/,
        ];

        for (const pattern of nameBeforePatterns) {
          const m = before.match(pattern);
          if (m) { name = cleanName(m[1]); break; }
        }

        if (!name) {
          for (const pattern of nameAfterPatterns) {
            const m = after.match(pattern);
            if (m) { name = cleanName(m[1]); break; }
          }
        }
      }
    }

    // Strategy 3: Try to derive name from email itself
    if (!name) {
      name = deriveNameFromEmail(email);
    }

    results.push({ email, name });
  });

  return results;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cleanName(name) {
  return name
    .replace(/[\n\r\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[^a-zA-Z\s\-'\.]/g, '')
    .trim()
    .substring(0, 50);
}

function deriveNameFromEmail(email) {
  const localPart = email.split('@')[0];
  // Remove numbers and special chars, split by dots/underscores/hyphens
  const parts = localPart
    .replace(/[0-9]+/g, '')
    .split(/[._\-]+/)
    .filter(p => p.length > 1)
    .map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase());

  if (parts.length >= 2) return parts.slice(0, 2).join(' ');
  if (parts.length === 1) return parts[0];
  return '';
}

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'extract') {
    const results = extractEmailsAndNames();
    sendResponse({ results });
  }
  return true;
});
