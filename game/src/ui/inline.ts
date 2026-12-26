// The manuscript's inline marks: '**bold**', '*italic*', '[text](#anchor)', and line breaks. Pure, so that tests can read it.
export type Node = { k: 't'; s: string } | { k: 'b' | 'i'; c: Node[] } | { k: 'a'; href: string; c: Node[] } | { k: 'br' };

export function inline(src: string): Node[] {
  const s = src.replace(/<br\s*\/?>\n?/g, '\n');
  let i = 0;
  const run = (end: '' | '**' | '*' | ']'): Node[] => {
    const out: Node[] = [];
    let t = '';
    const flush = (): void => { if (t) out.push({ k: 't', s: t }); t = ''; };
    while (i < s.length) {
      if (end === ']' && s[i] === ']') break;
      // '***Name** and more*' is an italic that opens with bold words: what closes first is the inner one.
      if (s.startsWith('***', i) && end === '' && /^\*\*(?!\*)/.test(/\*+/.exec(s.slice(i + 3))?.[0] ?? '')) {
        const at = i++, c = run('*');
        if (s[i] === '*') { i++; flush(); out.push({ k: 'i', c }); continue; }
        i = at;
      }
      if (s.startsWith('**', i)) {
        // '***' inside an italic run closes the italic first.
        if (end === '**' || (end === '*' && s[i + 2] === '*')) break;
        const at = i;
        i += 2;
        const c = run('**');
        if (s.startsWith('**', i)) { i += 2; flush(); out.push({ k: 'b', c }); } else { i = at + 2; t += '**'; }
        continue;
      }
      if (s[i] === '*') {
        if (end === '*') break;
        const at = i;
        if (/\s/.test(s[i + 1] ?? ' ')) { t += s[i++]; continue; }
        i++;
        const c = run('*');
        if (s[i] === '*') { i++; flush(); out.push({ k: 'i', c }); } else { i = at + 1; t += '*'; }
        continue;
      }
      if (s[i] === '[' && end !== ']') {
        const m = /^\[((?:[^[\]]|\[[^\]]*\])*)\]\((#[^)\s]+)\)/.exec(s.slice(i, i + 600));
        if (m) { flush(); out.push({ k: 'a', href: m[2], c: inline(m[1]) }); i += m[0].length; continue; }
      }
      if (s[i] === '\n') { flush(); out.push({ k: 'br' }); i++; continue; }
      t += s[i++];
    }
    flush();
    return out;
  };
  return run('');
}
/** What stands inside a paragraph that is in italics from end to end, or null. */
export function allItalic(x: string): string | null {
  const s = x.trim(), n = s.startsWith('*') && s.endsWith('*') ? inline(s) : [];
  return n.length === 1 && n[0].k === 'i' ? s.slice(1, -1) : null;
}
export const plain = (n: Node[] | string): string => (typeof n === 'string' ? plain(inline(n)) : n.map((x) => (x.k === 't' ? x.s : x.k === 'br' ? ' ' : plain(x.c))).join(''));
/** 'Giant Tarantula [Skirmisher]' to the name and its banner tag. */
export function titleTag(x: string): [name: string, tag: string | null] {
  const m = /^(.*?)\s*\[([^\]]+)\]\s*$/.exec(x);
  return m ? [m[1], m[2]] : [x, null];
}
/** '5.5.2 Dodge [1 AP]' to its number, title, and tag. '2. Core Mechanics' and 'Appendix A. Learn to Play' are chapters. */
export function headParts(x: string): { num: string | null; title: string; tag: string | null } {
  const [name, tag] = titleTag(plain(x));
  const m = /^((?:\d{1,2}|[ABC])(?:\.\d{1,2})+|\d{1,2})\.?\s+(.*)$/.exec(name) ?? /^Appendix ([ABC])\. (.*)$/.exec(name);
  return m ? { num: m[1], title: m[2], tag } : { num: null, title: name, tag };
}
