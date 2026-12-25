'use client';

import { useEffect, useRef } from 'react';
import css from './Draft.module.css';

/** Runs on the page the reader is on: takes the selected sentence and the first paper that page names. */
const code = (site: string) => `javascript:(()=>{const d=document,s=String(getSelection()).trim().replace(/\\s+/g,' ').slice(0,300),m=n=>d.querySelector('meta[name="'+n+'" i]')?.content,id=/10\\.\\d{4,9}\\/[^\\s?#"<>]+|PMC\\d{4,}/i,u=h=>{try{return decodeURIComponent(h)}catch{return h}},l=[...d.links].map(a=>u(a.href)).find(h=>/doi\\.org\\/10\\.|\\/PMC\\d{4,}/i.test(h)),p=m('citation_doi')||m('prism.doi')||(id.exec(location.href)||[])[0]||(l&&id.exec(l)[0])||'';if(!s)return alert('Select a sentence first.');open('${site}/check#'+new URLSearchParams({claim:s,paper:p||prompt('Which paper does it cite? Paste a DOI.')||''}))})()`;

export function Bookmark() {
  const link = useRef<HTMLAnchorElement>(null);
  // React does not render javascript: links, so the address is set on the element.
  useEffect(() => { link.current?.setAttribute('href', code(location.origin)); }, []);
  return (
    <div className={css.mark} data-ground="yellow">
      <h2>Check a claim from any web page</h2>
      <p><span className={css.drag}>Drag</span> <a ref={link} href="#draft" onClick={e => e.preventDefault()}><span>Check this claim</span></a> <span className={css.to}>to your bookmarks bar.</span> <span className={css.then}>On a news story or a paper, select a sentence and press the bookmark. It opens here with the paper that the page links to.</span></p>
    </div>
  );
}
