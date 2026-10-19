import React from 'react';

/**
 * Renders plain text written in a tiny, safe subset of Markdown (no raw HTML is ever emitted):
 *   ## Heading        ### Sub-heading        - list item        **bold**        [text](https://link)
 * Blank lines separate paragraphs. Used for pages that staff edit in Admin > CMS Content.
 */
const INLINE = /(\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\))/g;

function inline(text: string, keyBase: string): React.ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    const key = `${keyBase}-${i}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={key}>{part.slice(2, -2)}</strong>;
    const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part);
    if (link) {
      return (
        <a key={key} href={link[2]} target="_blank" rel="noopener noreferrer" className="link-accent">
          {link[1]}
        </a>
      );
    }
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

export const RichText: React.FC<{ text: string }> = ({ text }) => {
  const blocks: React.ReactNode[] = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let para: string[] = [];
  let list: string[] = [];

  const flushPara = () => {
    if (para.length) {
      blocks.push(<p key={`p${blocks.length}`} style={{ marginBottom: '1rem' }}>{inline(para.join(' '), `p${blocks.length}`)}</p>);
      para = [];
    }
  };
  const flushList = () => {
    if (list.length) {
      const k = `l${blocks.length}`;
      blocks.push(
        <ul key={k} style={{ margin: '0 0 1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {list.map((li, i) => <li key={i}>{inline(li, `${k}-${i}`)}</li>)}
        </ul>
      );
      list = [];
    }
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { flushPara(); flushList(); continue; }
    if (line.startsWith('### ')) { flushPara(); flushList(); blocks.push(<h3 key={`h${blocks.length}`} style={{ fontSize: '1.15rem', margin: '24px 0 8px' }}>{line.slice(4)}</h3>); continue; }
    if (line.startsWith('## ')) { flushPara(); flushList(); blocks.push(<h2 key={`h${blocks.length}`} style={{ fontSize: '1.4rem', margin: '32px 0 12px' }}>{line.slice(3)}</h2>); continue; }
    if (/^[-*] /.test(line)) { flushPara(); list.push(line.slice(2)); continue; }
    flushList();
    para.push(line);
  }
  flushPara();
  flushList();
  return <>{blocks}</>;
};
