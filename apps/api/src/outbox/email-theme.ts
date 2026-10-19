import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';

/**
 * Email look and feel, matching the website: charcoal and gold, serif headings, square corners,
 * a dashed gold rule under the header, and the same business details in the footer.
 *
 * Email clients differ from browsers, so everything is inline-styled table markup with solid colours
 * (no gradients, shadows, flexbox or web-font downloads) and web-safe font fallbacks.
 */
const LIGHT = {
  page: '#F3F1EC',
  card: '#FFFFFF',
  panel: '#F8F6F0',
  head: '#EFEBDF',
  border: '#E5E7EB',
  text: '#1F2933',
  strong: '#0E1215',
  muted: '#5F6B76',
  gold: '#8A6D1C', // accent text on a light card (the bright brand gold is too faint on white)
  goldTint: '#FBF6E6',
  goldBorder: '#E3D3A0',
  positive: '#15803D'
} as const;

/** The same roles for devices set to dark: the website's own dark palette. */
const DARK: Record<keyof typeof LIGHT, string> = {
  page: '#0A0D10',
  card: '#141A1F',
  panel: '#182026',
  head: '#11161B',
  border: '#232B32',
  text: '#E2E8F1',
  strong: '#FFFFFE',
  muted: '#8E9BA6',
  gold: '#D7B65D',
  goldTint: '#1F1D17',
  goldBorder: '#5E5230',
  positive: '#4ADE80'
};

export const THEME = {
  ...LIGHT,
  // identical in both modes: the website's brand gold and charcoal bands (header and footer)
  brand: '#D7B65D',
  band: '#192026',
  bandText: '#E2E8F1',
  bandMuted: '#9AA7B2',
  bandLine: '#4A4126',
  charcoal: '#192026'
} as const;

const DARK_MAP = new Map<string, string>(
  (Object.keys(LIGHT) as Array<keyof typeof LIGHT>).map((k) => [LIGHT[k].toLowerCase(), DARK[k]])
);

/**
 * The inline colours above are the light design. Devices that report a dark theme (Apple Mail, iOS Mail,
 * Outlook) get a stylesheet that swaps each light colour for its dark counterpart, so the text always has
 * strong contrast in both modes. Gmail ignores that stylesheet and runs its own dark conversion, which
 * works well from a light base.
 */
function withDarkMode(html: string): string {
  const rules = new Map<string, string>();
  const out = html.replace(/<([a-zA-Z0-9]+)([^>]*)>/g, (tag, name: string, attrs: string) => {
    const sm = /style="([^"]*)"/.exec(attrs);
    if (!sm) return tag;
    const classes: string[] = [];
    for (const decl of sm[1].split(';')) {
      const i = decl.indexOf(':');
      if (i < 0) continue;
      const prop = decl.slice(0, i).trim().toLowerCase();
      const hex = /#[0-9a-fA-F]{6}/.exec(decl.slice(i + 1))?.[0].toLowerCase();
      const dark = hex && DARK_MAP.get(hex);
      if (!dark) continue;
      if (prop === 'color') {
        classes.push(`dc${hex!.slice(1)}`);
        rules.set(`dc${hex!.slice(1)}`, `color:${dark} !important;`);
      } else if (prop === 'background-color') {
        classes.push(`db${hex!.slice(1)}`);
        rules.set(`db${hex!.slice(1)}`, `background-color:${dark} !important;`);
      } else if (prop.startsWith('border')) {
        classes.push(`dr${hex!.slice(1)}`);
        rules.set(`dr${hex!.slice(1)}`, `border-color:${dark} !important;`);
      }
    }
    if (!classes.length) return tag;
    const cm = /class="([^"]*)"/.exec(attrs);
    const newAttrs = cm
      ? attrs.replace(cm[0], `class="${cm[1]} ${classes.join(' ')}"`)
      : `${attrs} class="${classes.join(' ')}"`;
    return `<${name}${newAttrs}>`;
  });
  const css = [...rules].map(([c, r]) => `.${c}{${r}}`).join('');
  return out.replace('/*DARK*/', css);
}

const SERIF = "Taviraj, Georgia, 'Times New Roman', serif";
const SANS = "Mulish, 'Helvetica Neue', Helvetica, Arial, sans-serif";

export const LOGO_CID = 'cc-logo';

export const esc = (v: unknown): string =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

/** Small uppercase gold heading above a block of content. */
export const sectionTitle = (text: string): string =>
  `<div style="font-family:${SANS};font-size:11px;font-weight:700;letter-spacing:1.6px;color:${THEME.gold};text-transform:uppercase;margin:0 0 8px 0;">${esc(text)}</div>`;

/** Label / value rows. A value may contain trusted HTML only when `html` is true. */
export const detailsTable = (rows: Array<{ label: string; value: string; highlight?: boolean; html?: boolean }>): string => {
  const body = rows
    .filter((r) => r.value)
    .map(
      (r) => `<tr>
  <td valign="top" style="padding:11px 14px;border-bottom:1px solid ${THEME.border};color:${THEME.muted};font-family:${SANS};font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;width:34%;">${esc(r.label)}</td>
  <td valign="top" style="padding:11px 14px;border-bottom:1px solid ${THEME.border};color:${r.highlight ? THEME.gold : THEME.strong};font-family:${SANS};font-size:14px;font-weight:${r.highlight ? 700 : 500};line-height:1.5;">${r.html ? r.value : esc(r.value)}</td>
</tr>`
    )
    .join('');
  if (!body) return '';
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${THEME.panel}" style="width:100%;border-collapse:collapse;background-color:${THEME.panel};border:1px solid ${THEME.border};">${body}</table>`;
};

/** A quoted block of free text (message, summary), line breaks preserved. */
export const messageBox = (label: string, text: string): string =>
  `<div style="margin:22px 0;">${sectionTitle(label)}<div style="background-color:${THEME.panel};border-left:3px solid ${THEME.gold};padding:16px 18px;color:${THEME.text};font-family:${SANS};font-size:14.5px;line-height:1.7;white-space:pre-wrap;">${esc(text)}</div></div>`;

export const codeBox = (code: string, note: string): string =>
  `<div style="background-color:${THEME.page};border:1px dashed ${THEME.gold};padding:20px;text-align:center;margin:24px 0;"><div style="font-family:${SANS};font-size:11px;letter-spacing:2px;color:${THEME.muted};text-transform:uppercase;margin-bottom:8px;">Your verification code</div><div style="font-family:'Courier New',Courier,monospace;font-size:34px;letter-spacing:8px;color:${THEME.gold};font-weight:700;">${esc(code)}</div><div style="font-family:${SANS};font-size:12px;color:${THEME.muted};margin-top:8px;">${esc(note)}</div></div>`;

/** Square gold button, as on the website. Bulletproof for Outlook (a padded table cell, not a styled link). */
export const button = (label: string, url: string): string =>
  `<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:30px auto 8px auto;"><tr><td align="center" bgcolor="${THEME.brand}" style="background-color:${THEME.brand};"><a href="${esc(url)}" target="_blank" style="display:inline-block;padding:15px 34px;font-family:${SERIF};font-size:14px;font-weight:600;letter-spacing:1.6px;text-transform:uppercase;color:${THEME.charcoal};text-decoration:none;">${esc(label)}</a></td></tr></table>`;

export interface LayoutOptions {
  title: string;
  badge?: string;
  reference?: string;
  dateLine?: string;
  contentHtml: string;
  cta?: { label: string; url: string };
  /** true when the logo is attached inline (cid:cc-logo); otherwise a text wordmark is used */
  hasLogo: boolean;
  webBaseUrl: string;
  /** hidden preview text shown by mail apps next to the subject */
  preheader?: string;
}

const hoursText = BUSINESS_INFO.operatingHours;

export function emailLayout(o: LayoutOptions): string {
  const year = new Date().getFullYear();
  const site = o.webBaseUrl.replace(/\/$/, '');
  const masthead = o.hasLogo
    ? `<a href="${esc(site)}" target="_blank" style="text-decoration:none;"><img src="cid:${LOGO_CID}" width="220" alt="Comfort Chauffeurs" style="display:block;margin:0 auto;border:0;outline:none;width:220px;max-width:100%;height:auto;"></a>`
    : `<a href="${esc(site)}" target="_blank" style="text-decoration:none;font-family:${SERIF};font-size:24px;font-weight:600;letter-spacing:3px;color:${THEME.brand};text-transform:uppercase;">Comfort Chauffeurs</a>`;

  const meta =
    o.reference || o.dateLine
      ? `<div style="font-family:${SANS};font-size:12px;color:${THEME.muted};margin-top:10px;">${
          o.reference
            ? `<span style="background-color:${THEME.panel};border:1px solid ${THEME.border};color:${THEME.gold};font-family:'Courier New',Courier,monospace;font-size:12px;font-weight:700;padding:3px 8px;">REF: ${esc(o.reference)}</span>`
            : ''
        }${o.reference && o.dateLine ? '<span style="margin:0 8px;">&bull;</span>' : ''}${o.dateLine ? `<span>${esc(o.dateLine)}</span>` : ''}</div>`
      : '';

  const html = `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(o.title)}</title>
<style>:root{color-scheme:light dark;supported-color-schemes:light dark;}@media (prefers-color-scheme:dark){/*DARK*/}@media only screen and (max-width:480px){.cc-pad{padding:24px 14px !important;}.cc-outer{padding:12px 6px !important;}}</style>
</head>
<body style="margin:0;padding:0;background-color:${THEME.page};-webkit-text-size-adjust:100%;">
${o.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${THEME.page};font-size:1px;line-height:1px;">${esc(o.preheader)}</div>` : ''}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${THEME.page}" style="background-color:${THEME.page};">
<tr><td align="center" class="cc-outer" style="padding:28px 12px;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${THEME.card}" style="max-width:620px;width:100%;background-color:${THEME.card};border:1px solid ${THEME.goldBorder};">
    <tr><td bgcolor="${THEME.brand}" style="background-color:${THEME.brand};height:3px;font-size:0;line-height:0;">&nbsp;</td></tr>

    <tr><td align="center" bgcolor="${THEME.band}" style="background-color:${THEME.band};padding:26px 32px 22px 32px;border-bottom:1px dashed ${THEME.bandLine};">${masthead}</td></tr>

    <tr><td class="cc-pad" style="padding:32px;font-family:${SANS};color:${THEME.text};">
      ${o.badge ? `<div style="display:inline-block;background-color:${THEME.goldTint};border:1px solid ${THEME.goldBorder};color:${THEME.gold};font-family:${SANS};font-size:10.5px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;padding:5px 11px;margin-bottom:14px;">${esc(o.badge)}</div>` : ''}
      <h1 style="font-family:${SERIF};font-size:26px;font-weight:500;color:${THEME.strong};margin:0 0 4px 0;line-height:1.3;">${esc(o.title)}</h1>
      ${meta}
      <div style="margin-top:22px;">${o.contentHtml}</div>
      ${o.cta ? button(o.cta.label, o.cta.url) : ''}
    </td></tr>

    <tr><td bgcolor="${THEME.band}" style="background-color:${THEME.band};padding:26px 32px;border-top:1px dashed ${THEME.bandLine};text-align:center;font-family:${SANS};">
      <div style="font-family:${SERIF};font-size:16px;font-weight:600;color:${THEME.brand};letter-spacing:2px;text-transform:uppercase;margin-bottom:10px;">Comfort Chauffeurs</div>
      <div style="font-size:13px;color:${THEME.bandMuted};line-height:1.8;">
        <a href="${esc(BUSINESS_INFO.phoneTel)}" style="color:${THEME.bandText};text-decoration:none;">${esc(BUSINESS_INFO.phone)}</a><br>
        <a href="${esc(BUSINESS_INFO.emailMailto)}" style="color:${THEME.brand};text-decoration:none;">${esc(BUSINESS_INFO.email)}</a><br>
        ${esc(BUSINESS_INFO.address)}<br>
        ${esc(hoursText)}
      </div>
      <div style="font-size:11px;color:${THEME.bandMuted};margin-top:16px;padding-top:14px;border-top:1px solid ${THEME.bandLine};">
        <a href="${esc(site)}" target="_blank" style="color:${THEME.bandMuted};text-decoration:underline;">${esc(site.replace(/^https?:\/\//, ''))}</a> &nbsp;&bull;&nbsp; &copy; ${year} ${esc(BUSINESS_INFO.name)}
      </div>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
  return withDarkMode(html);
}

/** Plain-text footer shared by every email. */
export const plainFooter = (): string =>
  `\n\n--\n${BUSINESS_INFO.name}\n${BUSINESS_INFO.phone}\n${BUSINESS_INFO.email}\n${BUSINESS_INFO.address}\n${BUSINESS_INFO.operatingHours}\n`;
