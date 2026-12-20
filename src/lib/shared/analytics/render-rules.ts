export const AI_USER_FETCH_AGENTS: readonly string[] = [
  "chatgpt-user",
  "claude-user",
  "perplexity-user",
];

export const AI_CRAWLER_AGENTS: readonly string[] = [
  "gptbot",
  "oai-searchbot",
  "claudebot",
  "anthropic-ai",
  "perplexitybot",
  "ccbot",
  "bytespider",
  "amazonbot",
];

export const SEARCH_BOT_AGENTS: readonly string[] = [
  "googlebot",
  "bingbot",
  "applebot",
  "duckduckbot",
  "yandexbot",
  "baiduspider",
];

export const GENERIC_AUTOMATION_AGENTS: readonly string[] = [
  "bot",
  "crawler",
  "spider",
  "headless",
  "curl",
  "wget",
  "python-requests",
  "go-http-client",
  "node-fetch",
  "axios",
];

export const AI_ASSISTANT_HOSTS: readonly string[] = [
  "chatgpt.com",
  "chat.openai.com",
  "perplexity.ai",
  "claude.ai",
  "gemini.google.com",
  "copilot.microsoft.com",
  "copilot.com",
  "chat.mistral.ai",
  "you.com",
  "phind.com",
];

export const MESSAGING_HOSTS: readonly string[] = [
  "wa.me",
  "whatsapp.com",
  "t.me",
  "telegram.org",
  "mail.google.com",
  "outlook.live.com",
  "outlook.office.com",
  "outlook.office365.com",
  "l.wl.co",
  "l.messenger.com",
  "messenger.com",
  "web.telegram.org",
  "mail.yahoo.com",
  "mail.proton.me",
];

export const SEARCH_HOSTS: readonly string[] = [
  "google.com",
  "google.pt",
  "google.es",
  "google.com.br",
  "bing.com",
  "duckduckgo.com",
  "ecosia.org",
  "search.yahoo.com",
  "search.brave.com",
  "startpage.com",
  "qwant.com",
  "yandex.com",
  "yandex.ru",
  "baidu.com",
  "ask.com",
];

export const GOOGLE_SEARCH_HOST = "google.com";
export const GOOGLE_SEARCH_PATTERN = /^google\.(com|[a-z]{2}|(co|com)\.[a-z]{2})$/;

export const PINTEREST_HOST = "pinterest.com";
export const PINTEREST_PATTERN = /^([a-z]{2}\.)?pinterest\.(com|[a-z]{2}|(co|com)\.[a-z]{2})$/;

export const SOCIAL_HOSTS: readonly string[] = [
  "facebook.com",
  "instagram.com",
  "pinterest.com",
  "pin.it",
  "tiktok.com",
  "t.co",
  "x.com",
  "twitter.com",
  "linkedin.com",
  "youtube.com",
  "reddit.com",
  "youtu.be",
  "fb.me",
  "fb.com",
  "lnkd.in",
  "threads.net",
  "threads.com",
  "bsky.app",
  "snapchat.com",
  "vk.com",
  "away.vk.com",
  "tumblr.com",
];

export const InAppAgent = {
  Instagram: "instagram",
  Facebook: "facebook",
  TikTok: "tiktok",
  Pinterest: "pinterest",
} as const;

export const IN_APP_AGENT_TOKENS: readonly (readonly [string, string, string])[] = [
  ["instagram", InAppAgent.Instagram, "instagram.com"],
  ["fban", InAppAgent.Facebook, "facebook.com"],
  ["fbav", InAppAgent.Facebook, "facebook.com"],
  ["musical_ly", InAppAgent.TikTok, "tiktok.com"],
  ["bytedancewebview", InAppAgent.TikTok, "tiktok.com"],
  ["trill", InAppAgent.TikTok, "tiktok.com"],
  ["pinterest", InAppAgent.Pinterest, "pinterest.com"],
];
