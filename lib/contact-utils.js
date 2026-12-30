export const CHANNEL_TYPES = [
  'email',
  'team_email',
  'symphony',
  'teams',
  'zoom',
  'slack',
  'servicenow',
  'jira',
  'phone',
  'url',
];

/** Build the launch URL / protocol for a contact channel. */
export function channelHref(channel) {
  if (!channel) return '';
  const value = String(channel.value || '').trim();
  if (!value) return '';
  switch (channel.type) {
    case 'email':
    case 'team_email':
      return `mailto:${value}`;
    case 'symphony':
      return value.includes('://') ? value : `symphony://${value}`;
    case 'teams':
      return value.startsWith('http')
        ? value
        : `https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(value)}`;
    case 'zoom':
      return value.startsWith('http') ? value : `https://zoom.us/j/${encodeURIComponent(value)}`;
    case 'slack':
      return value.startsWith('http') ? value : `https://slack.com/app_redirect?channel=${encodeURIComponent(value.replace(/^#/, ''))}`;
    case 'servicenow':
      return value.startsWith('http') ? value : `https://service-now.com/sn_customerservice_case.do?sys_id=${encodeURIComponent(value)}`;
    case 'jira':
      return value.startsWith('http') ? value : `https://jira/browse/${encodeURIComponent(value)}`;
    case 'phone':
      return `tel:${value.replace(/[^\d+]/g, '')}`;
    case 'url':
    default:
      return value.startsWith('http') ? value : `https://${value}`;
  }
}

export function primaryChannel(contact) {
  const channels = contact?.channels || [];
  return channels.find((c) => c.primary) || channels[0] || null;
}

/** Parse an Outlook recipient string ("Name <a@b.com>; c@d.com") into email entries. */
export function parseEmailString(input) {
  const out = [];
  for (const raw of String(input || '').split(/[;,]/)) {
    const part = raw.trim();
    if (!part) continue;
    const angle = /^(.*)<([^>]+)>$/.exec(part);
    if (angle) out.push({ name: angle[1].trim().replace(/^["']|["']$/g, ''), email: angle[2].trim() });
    else if (/@/.test(part)) out.push({ name: '', email: part });
  }
  return out;
}

export function contactEmailString(contact) {
  return (contact?.channels || [])
    .filter((c) => c.type === 'email' || c.type === 'team_email')
    .map((c) => c.value)
    .join('; ');
}

/** Local time in the contact's timezone plus offset label. */
export function localTimeFor(timezone, now = new Date()) {
  if (!timezone) return null;
  try {
    const formatter = new Intl.DateTimeFormat('zh-CN', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const time = formatter.format(now);
    const dateFormatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      timeZoneName: 'shortOffset',
    });
    const offset = dateFormatter.formatToParts(now).find((p) => p.type === 'timeZoneName')?.value || '';
    return { time, offset, timezone };
  } catch {
    return null;
  }
}
