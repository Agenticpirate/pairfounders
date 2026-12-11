// Shared by the browser and the Worker: one source of truth for allowed values.
export const INTENTS = {
  any: 'Just have a conversation',
  brainstorm: 'Brainstorm startup ideas',
  cofounder: 'Find a co-founder',
  feedback: 'Get product feedback',
  growth: 'Growth & marketing',
  collab: 'Find collaborators',
  fundraising: 'Discuss fundraising',
  struggles: 'Share founder struggles',
  tech: 'Exchange technical knowledge',
  customers: 'Find potential customers',
};

export const INDUSTRIES = {
  saas: 'SaaS', ai: 'AI product', mobile: 'Mobile app', devtool: 'Developer tool',
  ecom: 'E-commerce', marketplace: 'Marketplace', agency: 'Agency', content: 'Content business',
  consumer: 'Consumer startup', oss: 'Open-source project', exploring: 'Exploring ideas', other: 'Other',
};

// Order matters: adjacent stages count as partly compatible.
export const STAGES = {
  idea: 'Exploring ideas', mvp: 'Building MVP', prelaunch: 'Pre-launch', launched: 'Launched',
  customers: 'First customers', revenue: 'Growing revenue', scaling: 'Scaling', experienced: 'Experienced founder',
};

export const REPORT_REASONS = {
  spam: 'Spam', harassment: 'Harassment', sexual: 'Sexual content', scam: 'Scam or fraud',
  impersonation: 'Impersonation', promotion: 'Unwanted promotion', threats: 'Threats',
  doxxing: 'Sharing private information', other: 'Other inappropriate behavior',
};

export const CARD_FIELDS = {
  name: 'Name', x: 'X profile', linkedin: 'LinkedIn', github: 'GitHub', website: 'Website',
  startup: 'Startup', email: 'Email',
};
// Asked for up front on the setup screen: X plus the three most useful links for founders.
export const SOCIALS = ['x', 'linkedin', 'github', 'website'];

// Brand marks for X, LinkedIn and GitHub (filled); simple line icons for the rest.
export const ICONS = {
  x: ['fill', 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z'],
  linkedin: ['fill', 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.948 1.637-1.95 3.368-1.95 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125zM7.119 20.452H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0z'],
  // LinkedIn's "in" letters alone, for a white mark on a blue badge.
  'linkedin-in': ['fill', 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.948 1.637-1.95 3.368-1.95 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125zM7.119 20.452H3.555V9h3.564v11.452z'],
  github: ['fill', 'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12'],
  name: ['line', 'M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z'],
  website: ['line', 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20'],
  startup: ['line', 'M4 21V7l8-4 8 4v14M9 21v-6h6v6M9 10h.01M15 10h.01'],
  email: ['line', 'M3 5h18v14H3zM3 6l9 7 9-7'],
};

// Quick reactions on a message (WhatsApp-style); the server accepts only these.
export const REACTIONS = ['👍', '❤️', '😂', '😮', '🙏', '🔥'];

// Homepage "conversations started today": a display number, not a measurement. Starts at 4,896 each UTC day and
// climbs 4–14 a minute, the same for every visitor at the same moment; real conversations are added on top.
export const SHOWN_START = 4896, SHOWN_MAX = 1_000_000;
export function shownToday(now = Date.now(), real = 0) {
  const day = Math.floor(now / 86_400_000), mins = (now % 86_400_000) / 60_000;
  let n = SHOWN_START;
  for (let m = 0; m < Math.floor(mins); m++) n += perMinute(day, m);
  n += Math.floor(perMinute(day, Math.floor(mins)) * (mins % 1));
  return Math.min(SHOWN_MAX, n + (real || 0));
}
function perMinute(day, m) { // stable pseudo-random 4..14
  let h = Math.imul(day ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(m + 1, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return 4 + ((h >>> 0) % 11);
}
