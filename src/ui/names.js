'use strict';
// Friendly names for apps and sites.
const NAMES = {
  'site:instagram': 'Instagram', 'site:youtube': 'YouTube', 'site:reddit': 'Reddit', 'site:x': 'X', 'site:facebook': 'Facebook', 'site:tiktok': 'TikTok', 'site:netflix': 'Netflix', 'site:whatsapp': 'WhatsApp Web',
  'chrome.exe': 'Chrome', 'msedge.exe': 'Edge', 'code.exe': 'VS Code', 'afterfx.exe': 'After Effects', 'winword.exe': 'Word', 'powerpnt.exe': 'PowerPoint', 'explorer.exe': 'File Explorer', 'windowsterminal.exe': 'Terminal', 'applicationframehost.exe': 'this Windows app',
};
const nameOf = (a) => NAMES[a.key] || a.label.charAt(0).toUpperCase() + a.label.slice(1);
