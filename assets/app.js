/* All public records live in data/site.json. Routes are hash links so the
   site works in a subdirectory and needs no server-side router. */
import {createBibliography,isSelf,matchesRole,position,references} from './publications.js';

(() => {
  'use strict';
  const $ = sel => document.querySelector(sel);
  const $$ = sel => [...document.querySelectorAll(sel)];
  const main = $('#main');
  const langs = ['en', 'zh'];
  const langFromUrl = () => new URLSearchParams(location.search).get('lang');
  function preference() {
    try { return localStorage.getItem('academic-language'); }
    catch { return null; }
  }
  let lang = [langFromUrl(), preference(), 'en'].find(l => langs.includes(l));
  let db, profile, papers, byID, groups, scrollTimer, mapAssets, activeKey;
  let route = '', section = '', referrer = null;
  let bibliography;
  const filterKeys=['term','year','kind','journal','role','area','order'];
  const freshFilters=()=>({
    ...Object.fromEntries(filterKeys.map(k=>[k,''])),group:'',featured:false,
    panel:false,openYears:null,fullAuthors:[],summaries:[]
  });
  const filters=freshFilters();
  const meeting = { year: '', scope: 'world', active: '', focused: false };
  const t = (en, zh) => lang === 'zh' ? zh : en;
  const field = (o, key) => o[key + '_' + lang] || o[key + '_en'] || '';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, x =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[x]));
  const date = (iso, monthOnly = false) => {
    if (!iso) return t('Present', '至今');
    const [y, m, d] = iso.split('-').map(Number);
    const when = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
    return when.toLocaleDateString(t('en-GB', 'zh-CN'), {
      year: 'numeric', month: 'short', day: d && !monthOnly ? 'numeric' : undefined, timeZone: 'UTC'
    });
  };
  const range = (start, end) => {
    if (end && start.slice(0, 7) === end.slice(0, 7) && start.length === 10) {
      return t(`${Number(start.slice(8))}–${date(end)}`,
        `${date(start).replace(/日$/, '')}–${Number(end.slice(8))}日`);
    }
    return date(start) + ' – ' + date(end);
  };
  const count = n => Number(n).toLocaleString('en-US');
  const original = p => p.kind_en === 'Original research';
  const styleName = a => isSelf(a) ? `<strong>${esc(a)}</strong>` :
    a.includes('Neuroimaging Initiative')?esc(a):`<span class="author-name">${esc(a)}</span>`;
  const routeUrl = path => '#/' + path;
  const link = (path, label, cls = '') => `<a href="${esc(routeUrl(path))}" class="${cls}">${label}</a>`;
  const ext = (url, label, cls = '') => `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  const icons = {
    visits:'<path d="M4 20h16M6 16v-4m6 4V4m6 12V8"/>',
    arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
    external:'<path d="M6 18 18 6M7 6h11v11"/>',
    info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.35"/>',
    back:'<path d="M20 12H5m6 6-6-6 6-6"/>',
    chevron:'<path d="m5 9 7 7 7-7"/>',
    mail:'<rect x="2" y="4.5" width="20" height="15" rx="1.6"/><path d="m3 6 9 7 9-7"/>',
    cap:'<path d="m1 9 11-5 11 5-11 5zM5 11v6c4 2.7 10 2.7 14 0v-6m3-1v7"/>',
    orcid:'<circle cx="12" cy="12" r="10"/><path d="M7.6 10v7m0-10v.1m4 0h2.1a4.9 4.9 0 0 1 0 9.8h-2.1z"/>',
    search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
    copy:'<path d="M8 8h12v13H8zM4 16V3h11"/>',
    expand:'<path d="M4 10V4h6m4 0h6v6M4 14v6h6m4 0h6v-6"/>',
    close:'<path d="m5 5 14 14M19 5 5 19"/>'
  };
  const icon = name => `<svg class="icon i-${name}" aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
  const more = (path, text) => link(path, text + icon('arrow'), 'more');
  const back = (path, text) => link(path, icon('back') + text, 'more back');
  const dot = '<span aria-hidden="true" class="dot">·</span>';
  const responsive = (wide, small) => `<span class="wide">${wide}</span><span class="compact">${small}</span>`;
  function emailChoices(quick=false) {
    const copyLabel=quick?t('Copy','复制'):t('Copy email','复制邮箱');
    const copied=quick?`<strong class="copied" aria-hidden="true" hidden> · ${t('Copied','已复制')}</strong>`:'';
    return `<div class="${quick?'quick-addresses':'contact-emails'}">
      ${[profile.email,profile.email_alt].map((address,i)=>`<div class="contact-address">
        <span>${i?t('Personal · 163','个人邮箱 · 163'):t('University email','学校邮箱')}${copied}</span>
        <a href="mailto:${esc(address)}">${quick?'':icon('mail')}${esc(address)}</a>
        <button id="${i?'copy-alt':'copy'}" type="button" class="text-button" aria-label="${copyLabel} ${esc(address)}">${icon('copy')}${copyLabel}</button>
      </div>`).join('')}
      <p class="minor ${quick?'sr':''}" role="status" id="copy-feedback"></p>
    </div>`;
  }
  function networks() {
    return `<div class="links">
      <details class="reach">
        <summary>${icon('mail')}${t('Contact me','联系我')}${icon('chevron')}</summary>
        ${emailChoices(true)}
      </details>
      ${ext(db.scholar.url, icon('cap') + responsive(t('Google Scholar','谷歌学术'),t('Scholar','谷歌学术')))}
      ${ext(profile.orcid, icon('orcid') + 'ORCID')}
    </div>`;
  }
  function closeAddressPicker(event) {
    // WebKit can focus main[tabindex=-1] between pressing a copy button and
    // dispatching the click. Let the actual click decide whether it is outside.
    if (event.type==='focusin' && event.target===main) return;
    const picker=$('.reach[open]');
    if (picker && !picker.contains(event.target)) picker.open=false;
  }
  function fitAddressPicker(picker) {
    const trigger=picker.getBoundingClientRect();
    const panel=picker.querySelector('.quick-addresses');
    const needed=panel.getBoundingClientRect().height+15;
    const above=trigger.top-Math.max(0,$('.masthead').getBoundingClientRect().bottom);
    picker.classList.toggle('opens-up',innerHeight-trigger.bottom<needed && above>=needed);
    // Rotating a phone can move even an upward-opening menu below the viewport.
    const box=panel.getBoundingClientRect();
    const top=Math.min(trigger.top,box.top);
    const bottom=Math.max(trigger.bottom,box.bottom);
    if (top<8) window.scrollBy(0,top-8);
    else if (bottom>innerHeight-8) window.scrollBy(0,Math.min(bottom-innerHeight+9,top-8));
  }
  function resetAddressFeedback(picker) {
    const feedback=picker.querySelector('#copy-feedback');
    feedback.textContent='';
    feedback.classList.add('sr');
    picker.querySelectorAll('.copied').forEach(note=>note.hidden=true);
  }
  function bindAddressPicker() {
    const picker=$('.reach');
    picker.addEventListener('toggle',()=>{
      if (!picker.isConnected) return;
      resetAddressFeedback(picker);
      if (picker.open) fitAddressPicker(picker);
    });
  }
  const navItems = () => [
    ['',t('Home','首页')],['papers/all',t('Publications','论文')],['research',t('Research','研究方向')],
    ['coverage',t('Coverage','报道与解读')],['journey',t('Conferences','学术会议')],
    ['record',t('CV','个人简历')],['contact',t('Contact','联系')]
  ];
  const groupNames = () => ({
    all:t('All articles','全部期刊论文'), first:t('First or co-first','第一或共同第一作者'),
    collab:t('Co-author','合作论文'), abstract:t('Conference abstracts','会议摘要')
  });
  const newsGroups = () => ({
    journal:t('Journal features','期刊专题'), china:t('Chinese media','中文媒体'),
    international:t('International coverage','国际报道与科普'), institution:t('Institutions and authors','机构与作者解读')
  });
  const localeName = {en:'en',zh:'zh-CN',fr:'fr',es:'es'};
  function heading(name, right = '', level = 2) {
    return `<div class="section-head"><h${level}>${name}</h${level}>${right}</div>`;
  }
  // Footnotes are local to the display. Search, citations and exports use
  // the publisher's unmodified author_list, including consortium names.
  const creditTypes = ['co_first','corresponding'];
  const creditSymbol = key => key==='co_first' ? '†' : '*';
  function creditLabel(key,paper) {
    if (key==='co_first') return t('Co-first author','共同第一作者');
    if (paper?.tier==='abstract') return t('Abstract correspondence','摘要通讯作者');
    if (paper?.corresponding?.length>1) return t('Co-corresponding author','共同通讯作者');
    return t('Corresponding author','通讯作者');
  }
  function authorLegend(records) {
    const entries=creditTypes.filter(k=>records.some(p=>p[k]?.length));
    if (!entries.length) return '';
    const context=records.length===1 || records[0].tier==='abstract' ? records[0] : null;
    return `<div class="author-key">${entries.map(key=>
      `<span><b class="credit-${key}" aria-hidden="true">${creditSymbol(key)}</b> ${creditLabel(key,context)}</span>`
    ).join('')}</div>`;
  }
  function markedName(p,name) {
    const marks=creditTypes.filter(key=>p[key]?.includes(name)).map(key=>{
      const label=creditLabel(key,p);
      return `<sup class="credit-${key}" role="img" lang="${localeName[lang]}" aria-label="${label}" title="${label}">${creditSymbol(key)}</sup>`;
    }).join('');
    return marks ? `<span class="marked-author">${styleName(name)}${marks}</span>` : styleName(name);
  }
  function compactAuthors(p) {
    const names=p.author_list;
    // Always include the profile owner and all verified roles, in order.
    return names.map((name,i)=>i).filter(i=>names.length<=4 || i<2 || isSelf(names[i]) ||
      creditTypes.some(key=>p[key]?.includes(names[i])));
  }
  function authors(p, full = false) {
    const a=p.author_list, keep=compactAuthors(p);
    if (full || keep.length===a.length) {
      if (a.length===1) return markedName(p,a[0]);
      const conjunction = a.at(-1).startsWith('for the ') ? ', ' : ' &amp; ';
      return a.slice(0,-1).map(name=>markedName(p,name)).join(', ') + conjunction + markedName(p,a.at(-1));
    }
    return keep.map((index, i) => (i && index - keep[i-1] > 1 ? ' … ' : i ? ', ' : '') + markedName(p,a[index])).join('') +
      (keep.at(-1) < a.length - 1 ? ',&nbsp;<i>et al.</i>' : '');
  }
  function journal(p, full = false) {
    const pages = p.detail ? ', ' + esc(p.detail) : (p.online ? dot + t('Online '+date(p.online),'在线发表 '+date(p.online)) : '');
    return `<span class="journal" lang="en">${esc(p.journal)}</span>${dot}${p.year}${full ? pages : ''}`;
  }
  const pmLink = (p, full = false) => p.pmid ? ext('https://pubmed.ncbi.nlm.nih.gov/' + p.pmid + '/', full ? 'PMID ' + p.pmid : 'PubMed') : '';
  const doiLink = (p, full = false) => ext(p.record_url || 'https://doi.org/' + p.doi, full ? 'DOI ' + esc(p.doi) : (p.record_url === p.pmc_url && p.pmc_url ? 'PMC' : 'DOI') + icon('external'));
  const relatedMedia = p => db.news.filter(n => n.papers.includes(p.id));
  const workLink = (p, title, cls) => link('paper/' + p.id, title, cls);
  // Resolve each issue against both the record id and DOI.
  function publicationImage(p) {
    const image = db.publication_images?.[p?.id];
    return image && image.doi===p.doi ? image : null;
  }
  function editionAttr(p) {
    const edition = publicationImage(p);
    return edition ? ` data-edition="${edition.edition}"` : '';
  }
  function coverLabel(p) {
    const kind=publicationImage(p)?.kind;
    if (kind==='article') return t('First page','论文首页');
    if (kind==='volume') return t('Volume art','当卷刊图');
    if (p.id==='nature' || p.id==='crm') return '';
    return kind==='cover-study'? t('Cover study','封面研究') : t('Issue cover','当期封面');
  }
  const missingCovers=new Set();
  function issueContents(e) {
    return e.kind==='volume'?t('Volume contents','当卷目录'):t('Issue contents','当期目录');
  }
  function imageCredit(e) {
    const row=(label,value)=>`<dt>${label}</dt><dd lang="en">${esc(value)}</dd>`;
    const source=e.source ? ext(e.source,esc(e.credit)+icon('external')) : esc(e.credit);
    return `<dl class="art-credit">
      <dt>${t('Image source','图片来源')}</dt><dd lang="en">${source}</dd>
      ${e.artist?row(t('Artwork','图像作者'),e.artist):''}
      ${e.designer?row(t('Cover design','封面设计'),e.designer):''}
    </dl>`;
  }
  function issueImage(p,modal=false) {
    const e = publicationImage(p);
    if (!e) return '';
    if(!e.asset || missingCovers.has(p.id)) {
      const volume=e.kind==='volume', study=e.kind==='cover-study';
      const label=study?t('Cover study','封面研究'):volume?t('Volume','当卷目录'):t('Issue','当期目录');
      const destination=issueContents(e);
      const month=t(new Date(e.date.slice(0,7)+'-01T00:00:00Z').toLocaleString('en-US',{month:'short',timeZone:'UTC'}),Number(e.date.slice(5,7))+'月');
      const name=[p.journal,date(e.date,true),e.issue,study?label:'',destination].filter(Boolean).join(' · ');
      return `<a class="issue issue-link" data-cover="${esc(p.id)}" href="${esc(e.url)}" target="_blank" rel="noopener noreferrer" title="${esc(name)}">
        <time datetime="${esc(e.date.slice(0,7))}"><strong>${month}</strong> <small>${esc(e.date.slice(0,4))}</small></time>
        <span>${label}${icon('external')}</span><i class="sr"> · ${esc(p.journal)} · ${esc(e.issue)}${study?' · '+destination:''}</i></a>`;
    }
    const label=coverLabel(p);
    const alt = [p.journal,date(e.date,true),e.issue,label].filter(Boolean).join(' · ');
    const help=t('View image credits and publication details','查看图片来源及卷期信息');
    const img = `<img src="./${esc(e.asset)}" alt="${esc(alt)}" width="${e.width}" height="${e.height}" decoding="async">`;
    const caption=label ? `<span>${label}${icon('info')}</span>` : '';
    return modal ? img : `<button type="button" class="issue" data-cover="${esc(p.id)}" aria-haspopup="dialog" aria-controls="issue-dialog" title="${help} · ${esc(e.credit)}" aria-label="${esc(alt)} · ${help}">${img}${caption}</button>`;
  }
  function openCover(p) {
    const e=publicationImage(p);
    if(!e?.asset) return;
    const d=$('#issue-dialog');
    d.setAttribute('aria-labelledby','issue-title');
    d.innerHTML=`<form method="dialog"><button class="close-reader" aria-label="${t('Close','关闭')}">×</button></form>
      <div class="issue-display${e.kind!=='article'?' from-thumb':''}"${editionAttr(p)}>
        ${issueImage(p,true)}
        <div class="caption">
          <div class="issue-heading">
            <p class="category">${coverLabel(p) || t('Issue details','卷期信息')}</p>
            <h2 id="issue-title" lang="en">${esc(p.journal)}</h2>
            <div class="stamp">${date(e.date)}${dot}${esc(e.issue)}</div>
          </div>
          ${imageCredit(e)}
          <div class="issue-context">
            ${e.title?`<h3 lang="en">${esc(e.title)}</h3>`:''}
            <p>${esc(field(e,'caption'))}</p>
          </div>
          <div class="actions">${ext(e.url,issueContents(e)+icon('external'))}
            ${e.license?ext(e.license,'CC BY 4.0'+icon('external')):''}${doiLink(p)}</div>
        </div>
      </div>`;
    d.showModal(); d.scrollTop=0;
  }
  function listing(p,showRole=true,showKind=false) {
    const citation=p.detail?p.year+', '+esc(p.detail):t('Online ','在线发表 ')+date(p.online);
    return `<div class="citation-line"><span lang="en" class="outlet">${esc(p.journal)}</span>
      <span class="bibdata">${citation}</span>
      ${showRole?`<span class="authorship">${esc(field(p,'role'))}</span>`:''}${showKind&&!original(p)&&p.tier!=='abstract'?`<span class="paper-type">${esc(field(p,'kind'))}</span>`:''}</div>`;
  }
  function studyCitation(id) {
    const p=byID[id], image=publicationImage(p);
    return workLink(p,`<i lang="en">${esc(p.journal)}</i> ${p.year}${icon('arrow')}`,
      image?'study-ref '+image.edition:'');
  }
  function feature(p,primary=false) {
    return `<article class="feature${primary?' primary':''}" data-id="${p.id}"${editionAttr(p)}>
      ${issueImage(p)}
      ${listing(p)}
      <h3 lang="en">${workLink(p, esc(p.title))}</h3>
      <p class="finding">${esc(field(p,'short'))}</p>
      <div class="actions">${workLink(p,t('Study details','研究详情')+icon('arrow'))}${doiLink(p)}${pmLink(p)}</div>
    </article>`;
  }
  const columnName = n => n.id==='cover' ? t('Issue cover','期刊封面') : n.section || '';
  function journalGroup(p) {
    const isInterview=p.id==='crm';
    const items=relatedMedia(p).filter(n=>isInterview?n.id==='cell':n.kind==='journal');
    if (!items.length) return '';
    return `<section class="companion" data-study="${p.id}"${editionAttr(p)} aria-label="${esc(p.journal)} · ${t('Related coverage','相关报道')}">
      ${items.map(n=>`<div class="feature-note" data-item="${n.id}">
        <div class="label-line">
          <span lang="en">${isInterview?'Cell Press':esc(n.source_en)}</span>
          <span lang="${n.id==='cover'||isInterview?localeName[lang]:'en'}">${isInterview?t('Interview','对话科学家'):esc(columnName(n))}</span>
          <time datetime="${n.date}">${date(n.date)}</time>
        </div>
        <h3 lang="${localeName[n.language]}">${ext(n.url,esc(n.title)+icon('external'))}</h3>
        ${n.byline?`<div lang="en" class="byline">${esc(n.byline)}</div>`:''}
        ${(n.id==='highlight'||isInterview)?`<p>${esc(field(n,'note'))}</p>`:''}
      </div>`).join('')}
    </section>`;
  }
  function compactMedia(item) {
    return `<article class="aside-item">
      <div class="meta"><span>${esc(field(item,'source'))}</span>${dot}<time datetime="${item.date}">${date(item.date)}</time></div>
      <h3 lang="${localeName[item.language]}">${ext(item.url,esc(item.title)+icon('external'))}</h3>
    </article>`;
  }
  function focusTerms(p) {
    const terms=field(p,'headline').split(' · ');
    return terms.map(term=>`<span>${esc(term)}</span>`).join('<span class="term-break"> · </span>');
  }
  function introCopy(person, key='intro') {
    const text=esc(field(person,key)).replace(/人群随访|蛋白组学|基础实验|认知韧性|生物标志物|阿尔茨海默病/g,
      term=>`<span class="research-term">${term}</span>`);
    return text.replace(/，(研究.*)$/, '，<span class="research-scope">$1</span>');
  }
  function mentorLine(appointment) {
    const mentor=field(appointment,'mentor');
    return mentor ? `<span>${t('Postdoctoral mentor','博士后合作导师')}</span>${dot}<span>${esc(mentor)}</span>` : '';
  }
  function home() {
    const p=profile;
    const mentor=mentorLine(db.employment.find(job=>!job.end)||{});
    const press=['people','fondation','health','mongevity'].map(id=>db.news.find(i=>i.id===id)).filter(Boolean);
    const selected=db.featured.map(id=>byID[id]);
    const primary=selected.slice(0,3), others=selected.slice(3);
    const papersHead=heading(t('Selected publications','代表性论文'),more('papers/all',responsive(t('All publications','全部论文'),t('All papers','全部论文'))));
    const spread=primary.map(entry=>`<div class="paired"${editionAttr(entry)}>${feature(entry,true)}${journalGroup(entry)}</div>`).join('');
    return `<div class="hero">
      <section class="profile-grid wrap">
        <img class="portrait" src="./${esc(p.portrait_asset)}" width="${p.portrait_width}" height="${p.portrait_height}" fetchpriority="high" alt="${esc(field(p,'portrait_alt'))}">
        <h1><span class="person">${esc(field(p,'name'))}</span><small lang="${t('zh-CN','en')}">${esc(t(p.name_zh,p.name_en))}</small><span lang="en">${esc(p.credentials)}</span></h1>
        <div class="affiliation">
          <p class="post"><span>${esc(field(p,'role'))}</span><span class="dot">·</span><span>${esc(field(p,'affiliation'))}</span></p>
          <p class="unit"><span>${esc(field(p,'department'))}</span>${dot}<span>${esc(field(p,'location'))}</span></p>
          ${mentor?`<p class="mentor">${mentor}</p>`:''}
        </div>
        <div class="statement"><p>${focusTerms(p)}</p><p>${introCopy(p)}</p></div>
        ${networks()}
      </section>
    </div>
    <div class="showcase wrap">
      <div class="spread-head">${papersHead}</div>
      <div class="spread">${spread}</div>
      <details class="home-more" id="more-studies">
        <summary>
          <span class="disclosure-title">
            <span class="closed-label">${t(`Show all ${selected.length} selected studies`,`展开全部 ${selected.length} 篇代表作`)}</span>
            <span class="open-label">${t(`Show only the first ${primary.length} studies`,`收起，仅显示前 ${primary.length} 篇`)}</span>
            ${icon('chevron')}
          </span>
          <span class="disclosure-hint">${t('News · Research areas · Publication record','媒体报道 · 研究方向 · 论文概览')}</span>
        </summary>
        <div class="additional">
          <section class="further-work">
            ${heading(t('More selected studies','其他代表作'))}
            ${others.map(study=>feature(study)).join('')}
            <div class="end-link">${more('papers/all', t('Browse all articles and conference abstracts','浏览所有期刊论文与会议摘要'))}</div>
          </section>
          <aside>
            <section>
              ${heading(t('In the news','媒体报道'),more('coverage',t('All coverage','全部报道')))}
              ${press.map(compactMedia).join('')}
            </section>
            <section>
              ${heading(t('Research areas','研究方向'))}
              ${db.topics.map(q=>`<div class="mini-row">${more('question/'+q.id,esc(field(q,'title')))}</div>`).join('')}
            </section>
            <section class="totals">
              ${heading(t('Publication record','论文概览'))}
              ${['all','first','collab','abstract'].map(k=>link('papers/'+k,`<span>${groupNames()[k]}</span><b>${groups[k].length}</b>`)).join('')}
              <p class="minor">${t('Abstracts listed separately.','会议摘要单列。')} ${date(db.last_updated)}</p>
            </section>
          </aside>
        </div>
        <button type="button" class="return-to-studies">${t('Show fewer studies','收起更多内容')}${icon('chevron')}</button>
      </details>
    </div>`;
  }
  function bindHome(expanded) {
    bindAddressPicker();
    const more=$('#more-studies');
    const control=more.querySelector('summary');
    more.open=!!expanded;
    // Make the extra studies visible when the control is at the bottom of a screen.
    control.addEventListener('click',()=>{
      if (more.open) return;
      requestAnimationFrame(()=>{
        if (more.open && more.isConnected && innerHeight-control.getBoundingClientRect().bottom<Math.min(innerHeight*.4,300)) {
          more.scrollIntoView({block:'start',behavior:'instant'});
        }
      });
    });
    more.addEventListener('toggle',()=>{
      if(more.isConnected) remember();
    });
    more.querySelector('.return-to-studies').addEventListener('click',()=>{
      more.open=false;
      control.focus({preventScroll:true});
      control.scrollIntoView({block:'center',behavior:'instant'});
      remember();
    });
  }
  // Common links stay in the same order on the list and on research pages.
  function recordLinks(p) {
    const cited=p.cites!=null && p.cited_by_url ?
      ext(p.cited_by_url,t('Cited&nbsp;<span class="by-word">by&nbsp;</span>','被引 ')+count(p.cites)+icon('external'),'cited'):'';
    return doiLink(p)+pmLink(p)+(p.pmc_url && p.pmc_url!==p.record_url ? ext(p.pmc_url,'PMC'):'')+cited;
  }
  function bylineRole(p) {
    const role=esc(field(p,'role'));
    // Byline positions count every name in the published list, including groups.
    if(p.role_en!=='Co-author') return role;
    const n=position(p);
    return role+t(' ('+n+' of '+p.author_list.length+')','（署名第 '+n+' 位）');
  }
  function authorToggleLabel(p,expanded) {
    const n=p.author_list.length;
    return (expanded?t('Fewer authors','收起作者'):t('All authors','全部作者')+' ('+n+')')+icon('chevron');
  }
  function byline(p) {
    const expanded=filters.fullAuthors.includes(p.id);
    const lead=p.tier==='first'||position(p)===1;
    const control=compactAuthors(p).length<p.author_list.length ? `<button type="button" class="author-toggle" aria-expanded="${expanded}" aria-controls="names-${p.id}" aria-describedby="title-${p.id}">${authorToggleLabel(p,expanded)}</button>`:'';
    return `<div class="byline">
      <div id="names-${p.id}" class="authors" lang="en">${authors(p,expanded)}</div>
      <span class="author-tools"><span class="authorship${lead?' lead-role':''}">${bylineRole(p)}</span>${control}</span>
    </div>`;
  }
  function paperRow(p, summary = false) {
    const text=esc(field(p,'short') || field(p,'finding'));
    const open=filters.summaries.includes(p.id);
    const intro=summary?'':`<button type="button" class="show-finding" aria-expanded="${open}" aria-controls="finding-${p.id}" aria-describedby="title-${p.id}">${t('Summary','要点')}${icon('chevron')}</button>`;
    const heading=summary ? (publicationImage(p) ? issueImage(p)+listing(p) :
      `<div class="meta">${journal(p,true)}<span class="role">${esc(field(p,'role'))}${!original(p) && p.tier !== 'abstract' ? dot + esc(field(p,'kind')) : ''}</span></div>`) :
      issueImage(p)+listing(p,false,true);
    return `<article data-id="${p.id}" class="paper-row"${editionAttr(p)}>
      ${heading}
      <h3 id="title-${p.id}" lang="en">${workLink(p,esc(p.title))}</h3>
      ${summary?`<p>${text}</p>`:byline(p)}
      <div class="actions">${workLink(p,t('Details','详情')+icon('arrow'))}${intro}${recordLinks(p)}</div>
      ${summary?'':`<p class="row-finding" id="finding-${p.id}"${open?'':' hidden'}>${text}</p>`}
    </article>`;
  }
  const options = (values, selected) => values.map(([k, v]) => `<option value="${esc(k)}"${k===selected?' selected':''}>${esc(v)}</option>`).join('');
  function counts() {
    const first = groups.first;
    const ord = [0,1,2].map(i=>first.filter(p=>isSelf(p.author_list[i])).length);
    const n = groups.all.filter(original).length;
    const sole=first.filter(p=>matchesRole(p,'sole')).length;
    const shared=first.filter(p=>matchesRole(p,'joint')).length;
    return `<div class="publication-heading">
       <h1>${t('Publications','论文与摘要')}</h1>
       <div class="count-note">
         <button type="button" aria-expanded="false" aria-controls="count-body">${t('Counts and authorship','统计与署名说明')}${icon('chevron')}</button>
         <span class="data-date">${t('Data as of ','数据截至 ')}<time datetime="${db.last_updated}">${date(db.last_updated)}</time></span>
       </div>
       ${ext(db.scholar.url,'Google Scholar'+icon('external'),'more')}
       </div>
       <div class="count-body" id="count-body" hidden>
         <p>${t(`${groups.all.length} unique journal articles include ${n} original studies. I am first or co-first author on ${first.length} and a collaborating author on ${groups.collab.length}. The ${groups.abstract.length} conference abstracts and the author-written Research Briefing are separate.`,
           `期刊论文按 DOI 去重，共 ${groups.all.length} 篇，含 ${n} 篇原创研究。第一或共同第一作者 ${first.length} 篇，合作作者 ${groups.collab.length} 篇。另列 ${groups.abstract.length} 篇会议摘要，作者撰写的 Research Briefing 也不计入期刊论文。`)}</p>
         <p>${t(`Of the ${first.length} first or co-first author articles, ${ord[0]} list me first, ${ord[1]} second and ${ord[2]} third. “Co-first author” (${shared}) reflects published equal credit. “Sole first author” (${sole}) denotes an unshared first position based on the byline and author notes. Where only the order is clear, I use “First author”. Group names count as byline entries.`,
           `在这 ${first.length} 篇论文中，第一署名 ${ord[0]} 篇、第二署名 ${ord[1]} 篇、第三署名 ${ord[2]} 篇。共同第一作者（${shared} 篇）依据原文同等贡献说明认定。独立第一作者（${sole} 篇）依据署名及作者说明核对，指第一署名且未标注共同第一。仅能确认排序时标作“第一作者”。署名次序包含合署组织。`)}</p>
         <p>${t('Journal articles include reviews, meta-analyses, correspondence and commentary. Years follow the issue date, or the online date if no issue is available. Within a year, first and co-first authorship is listed first.',
           '期刊论文还包括综述、荟萃分析、通信和短评。按卷期年份归组，尚无卷期时采用在线发表年份。同年优先列出第一或共同第一作者论文。')}</p>
         <p>${t('The symbols mark verified co-first and corresponding authors. For conference abstracts, the asterisk identifies the contact listed for that abstract only.',
           '署名符号仅标注已核实的共同第一作者和通讯作者。会议摘要中的星号只表示该摘要列出的通讯作者。')}</p>
         <p>${scholarNote()}</p>
       </div>`;
  }
  function scholarNote() {
    const sc = db.scholar;
    return `${ext(sc.url, 'Google Scholar')} · ${date(sc.retrieved)} · ${t(
      `${sc.works_listed} entries, ${count(sc.citations)} citations, h-index ${sc.h_index}, i10-index ${sc.i10_index}. This profile has its own coverage. Per-item counts are shown when available.`,
      `个人主页收录 ${sc.works_listed} 条，引用 ${count(sc.citations)} 次，h 指数 ${sc.h_index}，i10 指数 ${sc.i10_index}。收录范围与本站不同。单篇引用数仅在有记录时展示。`)}`;
  }

  function filterChoices(current) {
    const years=[...new Set(current.map(p=>p.year))].sort().reverse();
    const kinds=new Map(current.map(p=>[p.kind_en,field(p,'kind')]));
    const journals=[...new Set(current.map(p=>p.journal))].sort((a,b)=>a.localeCompare(b,'en'));
    const roles=[
      ['listed',section==='abstract'?t('First listed','第一署名'):t('First listed (including co-first)','第一署名（含共同第一）')],
      ['first',t('First author (no co-first note)','第一作者（未标共同第一）')],
      ['sole',t('Sole first author','独立第一作者')],
      ['joint',t('Co-first author (all)','共同第一作者（全部）')],
      ['joint1',t('Co-first, listed first','共同第一 · 第一署名')],
      ['joint2',t('Co-first, listed second','共同第一 · 第二署名')],
      ['joint3',t('Co-first, listed third','共同第一 · 第三署名')],
      ['coauthor',t('Co-author','合作作者')]
    ].filter(([key])=>current.some(p=>matchesRole(p,key)));
    const areas=db.topics.map(q=>[q.id,field(q,'title')]).filter(([key])=>current.some(p=>bibliography.inArea(p,key)));
    if (areas.length && current.some(p=>bibliography.inArea(p,'none'))) areas.push(['none',t('Outside these selections','未收录于研究专题')]);
    const order=[['oldest',t('Oldest first','年份从早到晚')]];
    if(current.some(p=>p.cites!=null)) order.push(['cites',t('Most cited first','被引次数从高到低')]);
    return {
      year:[t('Year','年份'),t('All years','全部年份'),years.map(y=>[y,y])],
      kind:[t('Article type','文章类型'),t('All types','全部类型'),[...kinds]],
      journal:[t('Journal','期刊'),t('All journals','全部期刊'),journals.map(j=>[j,j])],
      role:[t('Authorship','本人署名'),t('All roles','全部署名'),roles],
      area:[t('Research area','研究专题'),t('All topics','全部专题'),areas],
      order:[t('Sort by','排序方式'),t('Newest first','年份从晚到早'),order]
    };
  }
  function publications() {
    const current=groups[section];
    if(filters.group!==section) {
      filters.group=section;
      filters.openYears=null;
    }
    const choices=filterChoices(current);
    const select=(key,primary=false)=>{
      const [label,all,values]=choices[key];
      const available=values.length>1 || key==='order';
      if(!available || !values.some(([k])=>k===filters[key])) filters[key]='';
      if(!available) return '';
      const selectedText=values.find(([v])=>v===filters[key])?.[1]||all;
      return `<label class="filter-field ${primary?'primary-filter':''}">
        <span class="field-label">${label}${key==='area'?`<span class="topic-total"> (${inTopics}/${current.length})</span>`:''}</span>
        <span class="choice">
          <span class="choice-value" aria-hidden="true">${esc(selectedText)}</span>${icon('chevron')}
          <select id="${key}" name="${key}" aria-label="${label}">${options([['',all],...values],filters[key])}</select>
        </span></label>`;
    };
    const featured=current.filter(p=>db.featured.includes(p.id)).length;
    if(!featured) filters.featured=false;
    const shortNames={all:t('Articles','期刊论文'),first:t('First/co-first','一作/共一'),collab:t('Co-author','合作'),abstract:t('Abstracts','会议摘要')};
    const inTopics=current.filter(p=>!bibliography.inArea(p,'none')).length;
    return `<section class="bibliography">
      ${counts()}
      <nav class="tabs" aria-label="${t('Publication groups','论文分组')}">
        ${Object.entries(groupNames()).map(([k,label])=>`<a href="#/papers/${k}" ${section===k?'aria-current="page"':''} title="${label}">
        <span class="long-tab">${label}</span><span class="short-tab">${shortNames[k]}</span> <span class="tab-total">${groups[k].length}</span></a>`).join('')}
      </nav>
      <form class="search" role="search">
        <div class="search-line">
          <label class="query">${icon('search')}<input type="search" name="term" id="term" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"
            aria-label="${t('Search titles, authors, journals, keywords, year, DOI or PMID','检索标题、作者、期刊、关键词、年份、DOI 或 PMID')}"
            placeholder="${t('Title, author, journal, DOI','标题、作者、期刊、DOI')}" value="${esc(filters.term)}"></label>
          <div class="primary-fields">${select('year',true)}${select('kind',true)}</div>
          <button id="show-filters" type="button" aria-expanded="${filters.panel}" aria-controls="advanced-filters">
            <svg class="icon sliders" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M1 6h4M9 6h10M1 14h10M15 14h4"/><circle cx="7" cy="6" r="2"/><circle cx="13" cy="14" r="2"/></svg>
            <span class="filter-wide">${t('Filters &amp; sort','筛选与排序')}</span><span class="filter-short">${t('Filters','筛选')}</span>${icon('chevron')}
          </button>
        </div>
        <div id="advanced-filters"${filters.panel?'':' hidden'}>
          <div class="advanced-fields">${['journal','role','area','order'].map(k=>select(k)).join('')}</div>
          <div class="filter-footer">${featured?`<label class="featured-only"><input type="checkbox" id="featured"${filters.featured?' checked':''}><span>${t('Selected<span class="papers-word"> papers</span><span class="only-word"> only</span>','仅看代表作')} (${featured})</span></label>`:''}
            <div class="minor">${t('Search also accepts keywords, years, PMID and DOI links.','也可搜索关键词、年份、PMID 或 DOI 链接。')}${inTopics?t(` Research areas cover ${inTopics} of these ${current.length} articles.`,`研究专题已收录本组 ${current.length} 篇中的 ${inTopics} 篇。`):''}</div>
            <button type="button" class="view-results" aria-controls="results"></button>
          </div>
        </div>
        <div class="filter-state">
          <span class="result-count" role="status" aria-atomic="true"></span>
          <div class="filter-tags"></div>
          <button type="reset" class="text-button" hidden>${t('Reset','重置')}</button>
        </div>
      </form>
      <div id="byline-key"></div>
      <div id="results" role="region" aria-label="${t('Search results','检索结果')}" tabindex="-1"></div>
    </section>`;
  }
  // Keep shareable search choices inside the fragment. The local web server
  // never receives them. Scroll and reading state stay in this history entry.
  function filteredPath() {
    const query=new URLSearchParams();
    for(const key of filterKeys) if(filters[key]) query.set(key,filters[key]);
    if(filters.featured) query.set('featured','1');
    return 'papers/'+section+(query.toString()?'?'+query:'');
  }
  function loadFilterLink(key) {
    const params=new URLSearchParams(key.slice(key.indexOf('?')+1));
    Object.assign(filters,freshFilters());
    for(const k of filterKeys) filters[k]=params.get(k)||'';
    filters.featured=params.get('featured')==='1';
  }
  function hasFilters() {
    return filters.term.trim()!=='' || ['year','kind','journal','area','role','featured'].some(k=>filters[k]);
  }
  function describeResults(n) {
    const active=!!(hasFilters()||filters.order);
    const label=t(`${n} ${n===1?'result':'results'}`,`匹配 ${n} 条`);
    const tags=[];
    for(const select of $$('.search select')) {
      const option=select.selectedOptions[0];
      select.closest('.choice').querySelector('.choice-value').textContent=option.text;
      if(select.value) tags.push([select.id,option.text]);
    }
    if(filters.featured) tags.push(['featured',t('Selected papers','代表作')]);
    $('.filter-tags').innerHTML=tags.map(([id,value])=>`<button type="button" class="filter-tag" data-clear="${id}" aria-label="${t('Remove ','移除 ')}${esc(value)}">${esc(value)}${icon('close')}</button>`).join('');
    $('.filter-state').classList.toggle('active',active);
    $('.result-count').textContent=label;
    $('.view-results').textContent=t(`See results (${n})`,`查看结果（${n}）`);
    $('.search [type=reset]').hidden=!active;
    $('#show-filters').classList.toggle('has-selection',tags.length>0);
  }
  function yearRows(matches) {
    const years=new Map();
    for(const p of matches) {
      if(!years.has(p.year)) years.set(p.year,[]);
      years.get(p.year).push(p);
    }
    const expanded=filters.openYears??(hasFilters()?[...years.keys()]:[years.keys().next().value]);
    const all=[...years.keys()].every(y=>expanded.includes(y));
    const unit=section==='abstract'?t('abstract','篇'):t('article','篇');
    const sizeLabel=n=>t(n+' '+unit+(n===1?'':'s'),n+' 篇');
    // Jump without filtering away the surrounding years or rebuilding any rows.
    const jumpLabel=t('Jump to year','跳至年份');
    const jump=years.size>1?`<label class="year-jump">
        <span aria-hidden="true">${jumpLabel}</span>${icon('chevron')}
        <select aria-label="${jumpLabel}">
          <option value="" disabled selected>${jumpLabel}</option>
          ${options([...years].map(([year,rows])=>[year,year+' · '+sizeLabel(rows.length)]),'')}
          <option value="search">${t('Back to search','返回检索')}</option>
        </select>
      </label>`:'';
    return [...years].map(([year,list],i)=>{
      const open=expanded.includes(year);
      return `<section class="year-group" data-year="${year}">
        <div class="year-bar">
          <h2 class="year-heading"><button type="button" aria-expanded="${open}" aria-controls="year-${year}">${icon('chevron')}<span>${year}</span><span class="year-count">${t(`<span class="year-unit">${sizeLabel(list.length)}</span><span class="year-total">(${list.length})</span>`,sizeLabel(list.length))}</span></button></h2>
          ${jump}
          ${!i&&years.size>1?`<button id="toggle-years" type="button">${yearsLabel(all)}</button>`:''}
        </div>
        <div class="year-list" id="year-${year}"${open?'':' hidden'}>${list.map(p=>paperRow(p)).join('')}</div>
      </section>`;
    }).join('');
  }
  const yearsLabel=all=>all?t('Collapse all','全部收起'):t('Expand all','展开全部');
  function emptyResults() {
    const term=filters.term.trim();
    const choices=[];
    if(term) {
      // Offer a deliberate change of scope. Abstracts never inflate article counts.
      const scopes=section==='abstract'?['abstract','all']:['all','abstract'];
      for(const key of scopes) {
        const n=bibliography.filter(groups[key],{term}).length;
        if(!n) continue;
        const target='papers/'+key+'?'+new URLSearchParams({term});
        const title=key==='abstract'?t('Conference abstracts','会议摘要'):t('All journal articles','全部期刊论文');
        choices.push(more(target,title+' ('+n+')'));
      }
    }
    const hint=choices.length ? t('No matches here. These groups have results for your search term.','当前筛选下无匹配。以下分组中有符合检索词的结果。') :
      t('No results in this group. Try another term or reset the filters.','本组没有匹配的记录。请更换关键词或重置筛选。');
    return `<div class="empty"><p>${hint}</p>${choices.length?`<div class="actions">${choices.join('')}</div>`:''}</div>`;
  }
  function updateResults() {
    const matches=bibliography.filter(groups[section],{...filters,featured:filters.featured?db.featured:null});
    describeResults(matches.length);
    $('#byline-key').innerHTML=authorLegend(matches);
    const results=$('#results');
    if(!matches.length) {
      results.innerHTML=emptyResults();
    } else if(filters.order==='cites') {
      results.innerHTML=`<h2 class="sr">${t('Most cited first','按被引次数排序')}</h2>
        <p class="citation-hint minor">${t('Google Scholar counts as of ','Google Scholar 被引数据截至 ')}${date(db.scholar.retrieved)}${t('. Records without a count appear last.','，未记录被引次数的条目排在最后。')}</p>`+
        matches.map(p=>paperRow(p)).join('');
    } else {
      results.innerHTML=yearRows(matches);
    }
  }
  function toggleYears(button) {
    const group=button.closest('.year-group');
    const pinned=group.getBoundingClientRect().top < -1;
    const headings=$$('.year-heading button');
    const targets=button.id==='toggle-years'?headings:[button];
    const show=targets.some(b=>b.getAttribute('aria-expanded')!=='true');
    for(const trigger of targets) {
      trigger.setAttribute('aria-expanded',String(show));
      document.getElementById(trigger.getAttribute('aria-controls')).hidden=!show;
    }
    filters.openYears=$$('.year-group').filter(g=>!g.querySelector('.year-list').hidden).map(g=>g.dataset.year);
    const toggle=$('#toggle-years');
    if(toggle) toggle.textContent=yearsLabel(filters.openYears.length===headings.length);
    if(pinned && !show) group.scrollIntoView({block:'start',behavior:'instant'});
  }
  function jumpToYear(select) {
    const value=select.value;
    select.value='';
    if(value==='search') {
      $('#term').focus({preventScroll:true});
      $('.search').scrollIntoView({block:'start',behavior:'instant'});
    } else {
      const group=document.getElementById('year-'+value)?.closest('.year-group');
      if(!group) return;
      const button=group.querySelector('.year-heading button');
      if(button.getAttribute('aria-expanded')!=='true') toggleYears(button);
      button.focus({preventScroll:true});
      group.scrollIntoView({block:'start',behavior:'instant'});
    }
    remember();
  }
  function togglePaperInfo(button) {
    const row=button.closest('.paper-row');
    const p=byID[row.dataset.id];
    const names=button.classList.contains('author-toggle');
    const key=names?'fullAuthors':'summaries';
    const show=button.getAttribute('aria-expanded')!=='true';
    const panel=document.getElementById(button.getAttribute('aria-controls'));
    filters[key]=show?[...filters[key],p.id]:filters[key].filter(id=>id!==p.id);
    button.setAttribute('aria-expanded',String(show));
    if(names) {
      panel.innerHTML=authors(p,show);
      button.innerHTML=authorToggleLabel(p,show);
    } else panel.hidden=!show;
    if(show) {
      // On short phones keep the new text in view without losing the title
      // behind the current year's pinned heading.
      const bar=row.closest('.year-group')?.querySelector('.year-bar');
      const ceiling=bar && getComputedStyle(bar).position==='sticky'?bar.offsetHeight+6:6;
      const rect=row.getBoundingClientRect();
      const bottom=innerHeight-6;
      let delta=0;
      if(rect.height<=bottom-ceiling) {
        if(rect.bottom>bottom) delta=rect.bottom-bottom;
        else if(rect.top<ceiling) delta=rect.top-ceiling;
      } else {
        const area=panel.getBoundingClientRect();
        const top=names?area.top:button.getBoundingClientRect().top;
        if(area.bottom>bottom) delta=Math.min(area.bottom-bottom,top-ceiling);
        if(top<ceiling) delta=top-ceiling;
      }
      if(delta) window.scrollBy({top:delta,behavior:'instant'});
    }
  }
  // Keep the native controls and their values when rotating a phone or resizing.
  const compactSearch=matchMedia('(max-width:820px)');
  function positionReset() {
    // While the mobile form is open its inputs and result button already
    // show the selection. Keep a single reset and a live count for readers.
    const within=compactSearch.matches && !$('#advanced-filters').hidden;
    const reset=$('.search [type=reset]');
    if(within) $('.view-results').before(reset);
    else $('.filter-state').append(reset);
    $('.filter-state .result-count').classList.toggle('sr',within);
    $('.filter-tags').hidden=within;
  }
  function positionFilters() {
    const primary=$('.primary-fields');
    if(!primary) return;
    if(compactSearch.matches) $('.advanced-fields').prepend(primary);
    else $('#show-filters').before(primary);
    positionReset();
  }
  compactSearch.addEventListener?.('change',positionFilters);
  function bindSearch() {
    positionFilters();
    const form = $('.search');
    const panel = $('#advanced-filters');
    const button = $('#show-filters');
    const refresh=()=>{
      for(const el of form.querySelectorAll('input,select')) {
        filters[el.id]=el.type==='checkbox'?el.checked:el.value;
      }
      filters.openYears=null;
      updateResults();
      remember();
    };
    function showPanel(open) {
      filters.panel=open;
      button.setAttribute('aria-expanded',String(open));
      panel.hidden=!open;
      positionReset();
      remember();
    }
    button.addEventListener('click',()=>showPanel(!filters.panel));
    const finishSearch=()=>{
      if(filters.panel) showPanel(false);
      const results=$('#results');
      results.focus({preventScroll:true});
      // Keep the selection and its reset control visible above the first result.
      const top=form.getBoundingClientRect().top;
      if(top<0 || results.getBoundingClientRect().top>innerHeight*.55) {
        form.scrollIntoView({block:'start',behavior:'instant'});
      }
      remember();
    };
    $('.view-results').addEventListener('click',finishSearch);
    form.addEventListener('keydown',e=>{
      if(e.key==='Escape' && filters.panel && e.target.id!=='term') {
        showPanel(false);
        button.focus();
      }
    });
    form.addEventListener('submit',e=>{ e.preventDefault(); finishSearch(); });
    form.addEventListener('input',e=>{ if(e.target.id==='term'&&!e.isComposing) refresh(); });
    form.addEventListener('compositionend',refresh);
    form.addEventListener('change',e=>{ if(e.target.id!=='term') refresh(); });
    form.addEventListener('reset',e=>{
      e.preventDefault();
      form.querySelectorAll('input,select').forEach(el=>{
        if(el.type==='checkbox') el.checked=false;
        else el.value='';
      });
      refresh();
      (compactSearch.matches && !panel.hidden?button:$('#term')).focus({preventScroll:true});
    });
    $('.filter-tags').addEventListener('click',e=>{
      const tag=e.target.closest('[data-clear]');
      if(!tag) return;
      const el=document.getElementById(tag.dataset.clear);
      if(el.type==='checkbox') el.checked=false;
      else el.value='';
      refresh();
      ($('.filter-tag')||button).focus({preventScroll:true});
    });
    $('#results').addEventListener('change',e=>{
      if(e.target.matches('.year-jump select')) jumpToYear(e.target);
    });
    $('#results').addEventListener('click',e=>{
      const control=e.target.closest('button');
      if(!control) return;
      if(control.matches('#toggle-years,.year-heading button')) toggleYears(control);
      else if(control.matches('.author-toggle,.show-finding')) togglePaperInfo(control);
      else return;
      remember();
    });
    updateResults();
  }

  function citePanel(p) {
    return `<details class="reference">
      <summary>${t('Cite this work','引用与导出')}${icon('chevron')}</summary>
      <div class="reference-body">
        <p class="reference-text" lang="en">${esc(references(p).plain)}</p>
        <div class="reference-tools">
          <button type="button" data-export="plain">${icon('copy')}${t('Copy citation','复制引文')}</button>
          <button type="button" data-export="bib" aria-label="${t('Download BibTeX','下载 BibTeX')}">BibTeX ↓</button>
          <button type="button" data-export="ris" aria-label="${t('Download RIS','下载 RIS')}">RIS ↓</button>
        </div>
        <div role="status" class="minor"></div>
      </div></details>`;
  }
  function bindCitations(p) {
    const panel=$('.reference');
    panel.addEventListener('click',async e=>{
      const format=e.target.closest('[data-export]')?.dataset.export;
      if(!format) return;
      const status=panel.querySelector('[role=status]');
      const value=references(p)[format];
      if(format==='plain') {
        try {
          await navigator.clipboard.writeText(value);
          status.textContent=t('Citation copied.','引文已复制。');
        } catch {
          const range=document.createRange();
          range.selectNodeContents(panel.querySelector('.reference-text'));
          const selection=window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          status.textContent=t('Citation selected. Use your device’s Copy command.','已选中引文，请使用设备的复制功能。');
        }
        return;
      }
      const type=format==='bib'?'application/x-bibtex':'application/x-research-info-systems';
      const url=URL.createObjectURL(new Blob([value],{type:type+';charset=utf-8'}));
      const a=document.createElement('a');
      a.href=url;
      a.download=`${p.id}-${p.year}.${format}`;
      panel.append(a);
      a.click();
      a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      status.textContent='';
    });
  }

  function article(p) {
    if (!p) return missing();
    const related = relatedMedia(p);
    const jif = db.journal_metrics;
    const metric = jif.values[p.journal];
    const topicLinks = db.topics.filter(q=>q.papers.includes(p.id));
    const conference = db.events.find(e=>e.paper===p.id);
    const returnTo = referrer!=null && !referrer.startsWith('paper/') ? referrer : 'papers/'+p.tier;
    const returnLabel = returnTo.startsWith('papers') ? t('Publications','论文与摘要') :
      returnTo.startsWith('question') ? t('Research area','研究方向') :
      returnTo.startsWith('coverage') ? t('Coverage','报道与解读') :
      navItems().find(([key])=>key===returnTo)?.[1] || t('Back','返回');
    const illustrated=publicationImage(p);
    const title=`<h1 lang="en">${esc(p.title)}</h1>`;
    const role=`<p class="role-note"><span>${bylineRole(p)}</span>${dot}<span>${esc(field(p,'kind'))}</span></p>`;
    return `<article class="paper-detail">
      ${back(returnTo,returnLabel)}
      <header class="${illustrated?'paper-banner':'plain-banner'}"${editionAttr(p)}>
        ${issueImage(p)}${listing(p,false)}
        ${title}${role}
      </header>
      <div class="columns">
      <div>
        <p class="authors" lang="en">${authors(p,true)}</p>
        ${authorLegend([p])}
        <div class="actions ids">${doiLink(p,true)}${pmLink(p,true)}${p.pmc_url && p.pmc_url!==p.record_url?ext(p.pmc_url,t('Full text at PMC','PMC 全文')):''}</div>
        ${field(p,'source_note')?`<p class="source-note minor">${esc(field(p,'source_note'))}</p>`:''}
        ${citePanel(p)}
        <section class="prose">
          <h2>${p.tier==='abstract' ? t('Conference abstract','会议摘要') : (original(p) ? t('Overview','研究简介') : t('Overview','内容简介'))}</h2>
          <p>${esc(field(p,'finding'))}</p>
          ${field(p,'contribution')?`<h2>${t('My contribution','本人贡献')}</h2><p>${esc(field(p,'contribution'))}</p>`:''}
          ${conference ? more('journey/'+conference.id, esc(field(conference,'title'))):''}
        </section>
      </div>
      <aside>
        <section>${heading(t('Publication details','发表信息'))}
          <dl class="facts">
            <dt>${t('Journal','期刊')}</dt><dd lang="en">${esc(p.journal)}</dd>
            ${p.detail ? `<dt>${t('Year and issue','年份与卷期')}</dt><dd>${p.year} · ${esc(p.detail)}</dd>` : ''}
            ${p.online ? `<dt>${t('Published online','在线发表')}</dt><dd>${date(p.online)}</dd>` : ''}
            ${p.print_date ? `<dt>${t('Issue date','卷期日期')}</dt><dd>${date(p.print_date)}</dd>` : ''}
            ${illustrated ? `<dt>${t('Journal issue','原刊')}</dt><dd>${ext(illustrated.url,issueContents(illustrated)+icon('external'))}</dd>
              <dt>${t('Image source','图片来源')}</dt><dd class="image-origin">${ext(illustrated.source||'https://doi.org/'+p.doi,`<span lang="en">${esc(illustrated.credit)}</span>`+icon('external'))}${illustrated.license?dot+ext(illustrated.license,'CC BY 4.0'+icon('external')):''}</dd>` : ''}
            ${p.scholar_url ? `<dt>Google Scholar</dt>
              <dd>${ext(p.scholar_url,t('Record','学术记录')+icon('external'))}${p.cites ? dot + ext(p.cited_by_url,t('Cited by ','被引 ')+count(p.cites)) + `<span class="metric-date">${dot}<time datetime="${db.scholar.retrieved}">${date(db.scholar.retrieved)}</time></span>` : ''}</dd>` : ''}
            ${metric && p.tier!=='abstract' ? `<dt>${responsive(t('Journal Impact Factor','期刊影响因子')+' · '+jif.year, t(`<abbr title="Journal Impact Factor">JIF</abbr> ${jif.year}`, jif.year+' 影响因子'))}</dt><dd>${ext(jif.urls[p.journal],metric.toFixed(1)+icon('external'))} · ${ext(jif.source,'JCR '+jif.edition)}</dd>` : ''}
          </dl>
        </section>
        ${topicLinks.length?`<section>${heading(t('Research areas','研究方向'))}${topicLinks.map(q=>`<div class="mini-row">${more('question/'+q.id,esc(field(q,'title')))}</div>`).join('')}</section>`:''}
        <section>${more('papers/'+p.tier,groupNames()[p.tier])}</section>
      </aside></div>
      ${related.length ? `<section class="related coverage">
        ${heading(related.some(n=>n.kind==='journal') ? responsive(t('Journal features and coverage','期刊专题与报道'),t('Journal &amp; media','期刊与报道')) : t('Related coverage','相关报道与解读'),more('coverage',t('All coverage','全部报道')))}
        ${related.map(n=>newsRow(n,false)).join('')}
      </section>` : ''}
    </article>`;
  }

  function newsRow(n, showStudies = true) {
    const type = columnName(n);
    return `<article class="news-row" data-news="${n.id}"${n.kind==='journal'||n.id==='cell'?editionAttr(byID[n.papers[0]]):''}>
      <div class="meta"><span class="source">${esc(field(n,'source'))}</span>${type ? dot + `<span class="press-type" lang="${n.id==='cover'?localeName[lang]:'en'}">${esc(type)}</span>` : ''}${dot}<time datetime="${n.date}">${date(n.date)}</time></div>
      <div class="news-body">
      <h3 lang="${localeName[n.language]}">${ext(n.url,esc(n.title)+icon('external'))}</h3>
      <p>${esc(field(n,'note'))}</p>
      ${n.doi ? `<div class="minor">${n.detail} · ${doiLink(n,true)} ${n.pmid ? dot + pmLink(n,true) : ''}</div>` : ''}
      ${n.based_on ? `<div class="minor">${t('Source cited','解读依据')} · ${ext(db.news.find(x=>x.id===n.based_on).url,n.based_on==='briefing'?'Nature Aging · Research Briefing':'Nature · Research Highlight')}</div>` : ''}
      ${n.translation ? `<div class="minor">${t('Romanian adaptation','罗马尼亚语编译')} · ${ext(n.translation.url,esc(n.translation.source)+icon('external'))} · ${date(n.translation.date)}</div>` : ''}
      ${showStudies ? `<div class="linked"><span>${t(n.papers.length>1?'Studies':'Study','对应论文')}</span> ${n.papers.map(studyCitation).join('')}</div>` : ''}
      </div>
    </article>`;
  }
  function coverage() {
    const titles = newsGroups();
    const group = Object.hasOwn(titles,section) ? section : '';
    const nItems = key => db.news.filter(n=>n.kind===key);
    return `<section class="coverage">
      ${heading(t('Journal features and coverage','期刊专题与研究报道'),'',1)}
      <p class="lead">${t('Headlines link to their original sources. Follow the journal names below each item to read about the corresponding studies.',
       '标题保留原文，点击可查看来源。每条下方列出对应研究，同一篇报道涉及多篇论文时分别标注。')}</p>
      <nav class="tabs" aria-label="${t('Coverage type','报道分类')}">
       ${[['',t('All','全部')],...Object.entries(titles)].map(([k,v])=>`<a href="#/coverage${k?'/'+k:''}" ${k===group?'aria-current="page"':''}>${v}<span>${k?nItems(k).length:db.news.length}</span></a>`).join('')}
      </nav>
      ${Object.entries(titles).filter(([k])=>!group||k===group).map(([k,v])=>`<section class="news-section">
        <h2>${v}</h2><div>${nItems(k).map(n=>newsRow(n)).join('')}</div>
      </section>`).join('')}
    </section>`;
  }
  function topicTitle(q) {
    return esc(field(q,'title')).replace('阿尔茨海默病','<span class="disease-name">阿尔茨海默病</span>');
  }
  function research() {
    return `<section>
      ${heading(t('Research','研究方向'),more('papers/all',t('Publications','论文与摘要')),1)}
      <p class="lead">${introCopy(profile,'bio')} <span class="cohorts">${esc(field(profile,'research'))}</span></p>
      ${db.topics.map(q=>`<article class="topic">
        <h2>${link('question/'+q.id,topicTitle(q)+icon('arrow'))}</h2>
        <div><h3>${esc(field(q,'question'))}</h3>
          <p>${esc(field(q,'text'))}</p>
          <div class="linked">${q.papers.slice(0,3).map(studyCitation).join('')}</div>
          ${more('question/'+q.id,t('Related studies','相关研究')+' ('+q.papers.length+')')}
        </div>
      </article>`).join('')}
    </section>`;
  }
  function question() {
    const q = db.topics.find(x=>x.id===section);
    if (!q) return missing();
    return `<section class="topic-detail">
      ${back('research',t('Research','研究方向'))}
      <h1>${esc(field(q,'title'))}</h1>
      <p class="lead">${esc(field(q,'question'))} ${esc(field(q,'text'))}</p>
      ${heading(t('Related studies','相关研究'),more('papers/all', t('All publications','全部论文')))}
      ${q.papers.map(id=>paperRow(byID[id],true)).join('')}
    </section>`;
  }
  function funding() {
    return `<section id="grants">
      ${heading(t('Research funding','主持项目'))}
      <div class="grants-role">${t('Principal investigator','项目负责人')} · ${esc(field(profile,'name'))}</div>
      <ul class="grants-list">${db.grants.map(g=>`<li>${esc(field(g,'title'))}</li>`).join('')}</ul>
    </section>`;
  }
  function honorsByYear() {
    const years = [...new Set(db.honors.map(h=>h.year))].sort((a,b)=>b-a);
    return years.map(year => `<div class="award-year">
        <h3><time datetime="${year}">${year}</time></h3>
        <ul class="honors">${db.honors.filter(h=>h.year===year).map(h=>`<li>${esc(field(h,'title'))}</li>`).join('')}</ul>
      </div>`).join('');
  }
  function reviewerService() {
    const years=[...new Set(db.service.map(entry=>entry.year))].sort((a,b)=>b-a);
    return `<section id="service">
      ${heading(t('Peer review','同行评审'))}
      ${years.map(year=>{
        const entries=db.service.filter(entry=>entry.year===year);
        return `<h3 class="review-role"><time datetime="${year}">${year}${t('',' 年')}</time> · ${esc(field(entries[0],'role'))}</h3>
          <ul class="review-journals">${entries.map(entry=>`<li><i lang="en">${esc(entry.journal)}</i></li>`).join('')}</ul>`;
      }).join('')}
    </section>`;
  }
  function profileRecord() {
    const training = [...db.employment,...db.education.slice().reverse()].map(r => {
      const mentors = field(r,'supervisors');
      return `<div class="appointment">
        <div class="minor">${range(r.start,r.end)}</div>
        <div><h3>${esc(field(r,'role') || field(r,'degree_label'))}</h3>
          <p>${esc(field(r,'institution'))}</p>
          <p class="minor">${mentors ? t(mentors.length>1?'Supervisors · ':'Supervisor · ','导师 · ') + esc(mentors.join(t(' and ','、'))) : esc(field(profile,'department'))}</p>
          ${field(r,'mentor')?`<p class="minor appointment-mentor">${mentorLine(r)}</p>`:''}
        </div>
      </div>`;
    }).join('');
    return `<section class="record">
      ${heading(t('Curriculum Vitae','个人简历'),'',1)}
      <div class="columns">
        <div>
          <section id="education">
            <h2>${t('Appointments and education','任职与教育经历')}</h2>
            ${training}
          </section>
          <section id="honors">
            ${heading(t('Selected honors and awards','部分荣誉与奖励'))}
            ${honorsByYear()}
          </section>
        </div>
        <aside>
          <section>
            <h2>${t('Research profile','研究简介')}</h2>
            <p>${introCopy(profile,'bio')}</p>
            ${more('research',t('Research areas','研究方向'))}
          </section>
          ${funding()}
          ${reviewerService()}
          <section>
            ${heading(t('Academic links','学术档案'))}
            <div class="stack">
              ${ext(profile.orcid,'ORCID '+profile.orcid_id+icon('external'))}
              ${ext(db.scholar.url,'Google Scholar'+icon('external'))}
              ${more('journey',t('Conferences','学术会议'))}
              ${more('coverage',t('Coverage','报道与解读'))}
              ${more('contact',t('Contact','联系方式'))}
            </div>
          </section>
        </aside>
      </div>
    </section>`;
  }
  function contact() {
    const p=profile;
    return `<section class="contact">
      ${heading(t('Contact','联系方式'),'',1)}
      <div class="columns">
      <div>
        <h2>${esc(field(p,'name'))}<span lang="en"> · ${p.credentials}</span></h2>
        <address>
          ${['role','department','affiliation','location'].map(k=>`<span>${esc(field(p,k))}</span>`).join('')}
        </address>
        ${emailChoices()}
      </div>
      <aside><section>
        <h2>${t('Academic profiles','学术档案')}</h2>
        <div class="stack">
        ${ext(profile.orcid,'ORCID '+profile.orcid_id+icon('external'))}
        ${ext(db.scholar.url,'Google Scholar'+icon('external'))}
        ${more('record',t('Appointments and education','任职与教育经历'))}
        </div>
      </section>
      ${funding()}
      </aside>
      </div>
    </section>`;
  }
  async function copyEmail(event) {
    if (document.activeElement===main) event.currentTarget.focus({preventScroll:true});
    const row=event.currentTarget.closest('.contact-address');
    const picker=row.closest('.reach');
    const anchor=row.querySelector('a');
    const address=anchor.textContent.trim();
    const feedback = $('#copy-feedback');
    if (picker) resetAddressFeedback(picker);
    try {
      await navigator.clipboard.writeText(address);
      if (!anchor.isConnected || (picker && !picker.open)) return;
      if (picker) {
        row.querySelector('.copied').hidden=false;
        fitAddressPicker(picker);
      }
      feedback.textContent = t('Copied ','已复制 ')+address;
    } catch {
      if (!anchor.isConnected || (picker && !picker.open)) return;
      const range = document.createRange();
      range.selectNodeContents(anchor);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      feedback.classList.remove('sr');
      feedback.textContent = t('Address selected. Use your device’s copy command.','已选中邮箱地址，请使用系统复制功能。');
      if (picker) fitAddressPicker(picker);
    }
  }

  function meetings() {
    return db.events.filter(e => (meeting.scope !== 'china' || e.country_en === 'China') &&
      (!meeting.year || e.event_start.startsWith(meeting.year)));
  }
  function photoType(pic) {
    if (pic.kind==='personal') return t('On site','参会现场');
    return pic.kind==='venue' ? t('Venue photo','会场外景') : t('City view','城市风光');
  }
  function photoCredit(pic,full=false) {
    if (!pic.source) return t('Provided by Zhibo Wang','王智博提供');
    const creator=ext(pic.source,esc(pic.author));
    const license=ext(pic.license_url,esc(pic.license));
    return full
      ? `${esc(pic.work)} · ${creator} · ${license} · ${t('Scaled WebP copy','等比压缩为 WebP')}`
      : `${creator} · ${license}`;
  }
  function thumbnail(event) {
    if (!event.photos?.length) return '';
    const pic=event.photos[0], title=field(pic,'title');
    const count=event.photos.length;
    const action=count>1?t(count+' photos',count+' 张照片'):t('Enlarge','放大');
    return `<figure class="meeting-photo">
      <button type="button" class="photo-open" aria-haspopup="dialog" aria-controls="photo-dialog" aria-label="${esc(action+' · '+title)}">
        <img src="./${esc(pic.thumb)}" width="${pic.width}" height="${pic.height}" alt="${esc(title)}">
        <span>${icon('expand')}${action}</span>
      </button>
      <figcaption>
        <span>${photoType(pic)} · ${pic.kind==='personal'?pic.year:t(pic.year,'摄于 '+pic.year)}</span>
        <small>${photoCredit(pic)}</small>
      </figcaption>
    </figure>`;
  }
  function photoViewer() {
    return `<dialog class="viewer" id="photo-dialog" aria-labelledby="photo-heading">
      <div class="dialog-bar">
        <h2 id="photo-heading">${t('Photo archive','会议相册')}</h2>
        <span class="image-number"></span>
        <button type="button" class="dialog-close" aria-label="${t('Close photos','关闭照片')}" autofocus>${icon('close')}</button>
      </div>
      <figure aria-live="polite" aria-atomic="true"></figure>
      <div class="album-nav">
        <button class="photo-prev" type="button">${icon('back')}${t('Previous','上一张')}</button>
        <button class="photo-next" type="button">${t('Next','下一张')}${icon('arrow')}</button>
      </div>
    </dialog>`;
  }
  function bindPhotos(list) {
    const dialog=$('#photo-dialog');
    const album=list.flatMap(event=>(event.photos||[]).map(pic=>({event,pic})));
    let index=0, start;
    const renderPhoto=i=>{
      index=(i+album.length)%album.length;
      const {event,pic}=album[index];
      $('.image-number').textContent=(index+1)+' / '+album.length;
      const label=field(event,'city')+' · '+field(event,'title');
      const description=pic.kind==='personal' ? photoType(pic)+' · '+pic.year :
        t('Reference photo from '+pic.year+', separate from the meeting.','摄于 '+pic.year+' 年的资料照片，非本次会议现场拍摄。');
      const figure=dialog.querySelector('figure');
      figure.innerHTML=`<div class="photo-frame">
        <img src="./${esc(pic.asset)}" width="${pic.width}" height="${pic.height}" alt="${esc(field(pic,'title'))}">
      </div>
      <figcaption>
        <div class="photo-context">${esc(label)}</div>
        <strong>${esc(field(pic,'title'))}</strong>
        <div>${description}</div>
        <small>${photoCredit(pic,true)}</small>
      </figcaption>`;
      // Keep the local preview visible during decoding or on a slow connection.
      const large=figure.querySelector('img');
      large.style.backgroundImage='url("./'+pic.thumb+'")';
      large.onload=()=>{large.style.backgroundImage='';};
      large.onerror=()=>{
        large.onerror=null;
        large.src='./'+pic.thumb;
      };
      dialog.scrollTop=0;
    };
    dialog.querySelector('.album-nav').hidden=album.length<2;
    dialog.querySelector('.photo-prev').onclick=()=>renderPhoto(index-1);
    dialog.querySelector('.photo-next').onclick=()=>renderPhoto(index+1);
    dialog.onkeydown=e=>{
      if (['ArrowLeft','ArrowRight'].includes(e.key)) {
        e.preventDefault();
        renderPhoto(index+(e.key==='ArrowLeft'?-1:1));
      }
    };
    dialog.addEventListener('touchstart',e=>{
      start=e.touches.length===1 && e.target.closest('.photo-frame') ? e.touches[0] : null;
    },{passive:true});
    dialog.addEventListener('touchend',e=>{
      if (!start || e.touches.length) return;
      const dx=e.changedTouches[0].clientX-start.clientX, dy=e.changedTouches[0].clientY-start.clientY;
      start=null;
      if (Math.abs(dx)>50 && Math.abs(dx)>2*Math.abs(dy)) renderPhoto(index+(dx<0?1:-1));
    },{passive:true});
    $('#event-detail').addEventListener('click',e=>{
      if (!e.target.closest('.photo-open')) return;
      const i=album.findIndex(row=>row.event.id===meeting.active);
      if (i<0) return;
      renderPhoto(i);
      dialog.showModal();
    });
  }


  function eventDetail(e) {
    if (!e) return '';
    const sourceIds = e.sources.filter(id => !id.endsWith('-abstract') && id !== 'aaic-archive');
    const venue = field(e,'venue');
    const title = field(e,'presentation_title');
    const study = e.paper && byID[e.paper];
    const abstract = study ? workLink(study,esc(title || study.title)+icon('arrow')) : esc(title);
    const titleLang = title ? localeName[lang] : 'en';
    const talk = e.participation_date ? `<span class="talk-date">${dot}${t('Talk on ','报告日期 ')}<time datetime="${e.participation_date}">${date(e.participation_date)}</time></span>` : '';
    const cites = sourceIds.map(k=>{
      const label = k==='cns26-personal' ? t('Personal programme','个人日程') :
        k.endsWith('-proceedings') ? t('Proceedings','会议论文集') : k.endsWith('-venue') ? t('Venue','会议地点') :
        k.endsWith('-dates') ? t('Dates','会期') : t('Conference information','会议信息');
      return ext(db.sources[k].url,label+icon('external'));
    }).join('');
    return `<div class="event-info"><div class="meta"><span class="source">${e.ordinal} · ${esc(field(e,'city'))}${t(', ','，')}${esc(field(e,'country'))}</span>${dot}${range(e.event_start,e.event_end)}</div>
      <h2>${esc(field(e,'title'))}</h2>
      <div class="event-role">${esc(field(e,'role'))}${e.poster_number? ' · '+e.poster_number : ''}${talk}</div>
      ${venue ? `<p class="minor">${esc(venue)}</p>` : ''}
      ${abstract ? `<p class="event-abstract" lang="${titleLang}">${abstract}</p>` : ''}
      <div class="actions">${cites}</div></div>${thumbnail(e)}`;
  }
  function loadMap() {
    function script(src) {
      return new Promise((resolve,reject) => {
        const el=document.createElement('script');
        el.src='./assets/'+src;
        el.onload=resolve;
        el.onerror=reject;
        document.head.appendChild(el);
      });
    }
    if (!mapAssets) mapAssets=script('vendor/d3.v7.min.js').then(()=>script('map.js')).catch(err=>{
      mapAssets=null;
      throw err;
    });
    return mapAssets;
  }
  function journey() {
    const domestic=meeting.scope==='china';
    const years=[...new Set(db.events.filter(e=>!domestic||e.country_en==='China').map(e=>e.event_start.slice(0,4)))];
    if (!years.includes(meeting.year)) meeting.year='';
    const list=meetings();
    if (!list.some(e=>e.id===meeting.active)) meeting.active=list.at(-1)?.id;
    const active=list.find(e=>e.id===meeting.active);
    const guide=t('Choose a city or meeting to zoom in and see photos.','点选城市或会议，放大地图并查看照片。');
    return `<section class="journey">
      ${heading(t('Conferences','学术会议'),'',1)}
      <p class="map-note"><strong>${guide}</strong> ${esc(field(db.conference_map,'caption'))}</p>
      <div class="journey-controls">
        <div class="scope-buttons" role="group" aria-label="${t('Region','区域')}">
          <button data-scope="world" aria-pressed="${!domestic}">${t('World','全球')}</button>
          <button data-scope="china" aria-pressed="${domestic}">${t('China','中国')}</button>
        </div>
        <select id="meeting-year" aria-label="${t('Meeting year','会议年份')}">${options([['',t('All years','全部年份')],...years.map(y=>[y,y])],meeting.year)}</select>
        <button id="map-expand" aria-label="${t('Expand map','放大地图')}" type="button" class="text-button" aria-haspopup="dialog" aria-controls="map-dialog">${icon('expand')}<span>${t('Expand','放大')}<span class="map-word">${t(' map','地图')}</span></span></button>
        <button id="map-reset" type="button" class="text-button">${t('Reset','重置')}</button>
      </div>
      <div class="map-grid">
        <div class="map-home">
          <div class="map-panel">
            <div id="map"><p class="map-loading">${t('Loading map…','正在加载地图…')}</p></div>
            <div id="event-detail" aria-live="polite" aria-atomic="true">${eventDetail(active)}</div>
          </div>
        </div>
        <div class="events">
          <h2>${t('By date','会议时间线')} <span>${list.length}</span></h2>
          <ol>${list.map(e=>`<li><button type="button" data-meeting="${e.id}" aria-pressed="${e.id===meeting.active}">
            <span class="ordinal">${e.ordinal}</span>
            <span class="place">${esc(field(e,'city'))}<span>${esc(field(e,'role'))}</span></span>
            <span class="when">${date(e.event_start,true)}</span>
          </button></li>`).join('')}</ol>
        </div>
      </div>
      <dialog class="viewer" id="map-dialog" aria-labelledby="map-heading">
        <div class="dialog-bar">
          <h2 id="map-heading">${t('Conference map','会议地图')}</h2>
          <select id="map-picker" aria-label="${t('Select a meeting','选择会议')}">${options(list.map(e=>[e.id,e.ordinal+' · '+field(e,'city')+' · '+e.event_start.slice(0,4)]),meeting.active)}</select>
          <button class="dialog-close" type="button" aria-label="${t('Close map','关闭地图')}" autofocus>${icon('close')}</button>
        </div>
      </dialog>
      ${photoViewer()}
    </section>`;
  }
  function showEvent(e) {
    if (!e || !$('#event-detail')) return;
    meeting.active=e.id;
    meeting.focused=true;
    $$('#main [data-meeting]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.meeting===e.id)));
    $('#map-picker').value=e.id;
    $('#event-detail').innerHTML=eventDetail(e);
    // Keep both the focussed location and its picture visible when the
    // timeline is stacked below the map. Do not shift keyboard focus.
    const panel=$('.map-panel'), dialog=$('#map-dialog');
    if (dialog.open) dialog.scrollTop=0;
    else {
      const bounds=panel.getBoundingClientRect();
      const photo=$('.photo-open')?.getBoundingClientRect();
      if (bounds.top<0 || (photo?.bottom||bounds.bottom)>innerHeight-8) {
        if (bounds.height+28<=innerHeight) panel.scrollIntoView({block:'nearest'});
        else $('#event-detail').scrollIntoView({block:'center'});
      }
    }
    remember();
  }
  function bindMap() {
    const host=$('#map'), list=meetings(), mapDialog=$('#map-dialog');
    const expanded=$('#map-expand'), panel=$('.map-panel'), slot=$('.map-home');
    const resetView=selector=>{
      meeting.focused=false;
      window.AcademicMap?.destroy();
      main.innerHTML=journey();
      bindMap();
      $(selector)?.focus({preventScroll:true});
      remember();
    };
    $('#meeting-year').onchange=e=>{
      meeting.year=e.target.value;
      resetView('#meeting-year');
    };
    $$('[data-scope]').forEach(b=>b.onclick=()=>{
      meeting.scope=b.dataset.scope;
      resetView('[data-scope="'+meeting.scope+'"]');
    });
    $('#map-reset').onclick=()=>{
      Object.assign(meeting,{scope:'world',year:'',active:''});
      resetView('#map-reset');
    };
    const select=id=>{
      const e=list.find(x=>x.id===id);
      if (e && !window.AcademicMap?.select(id)) showEvent(e);
    };
    $$('[data-meeting]').forEach(b=>b.onclick=()=>select(b.dataset.meeting));
    $('#map-picker').onchange=e=>select(e.target.value);
    $$('.viewer').forEach(dialog=>{
      dialog.querySelector('.dialog-close').onclick=()=>dialog.close();
      dialog.onclick=e=>{
        if (e.target!==dialog) return;
        const r=dialog.getBoundingClientRect();
        if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dialog.close();
      };
    });
    // One map instance and one details panel, including in the larger view.
    expanded.onclick=()=>{
      slot.style.minHeight=panel.offsetHeight+'px';
      mapDialog.append(panel);
      mapDialog.showModal();
      mapDialog.scrollTop=0;
      // On phones the larger panel adds height but little width. Focus the
      // selected city so the extra space gives a more detailed map.
      if (innerWidth<=760 && host.dataset.zoomed!=='true' && meeting.active) {
        meeting.focused=true;
        window.AcademicMap?.select(meeting.active,true,false);
        remember();
      }
    };
    mapDialog.onclose=()=>{
      if (!slot.isConnected || mapDialog.open) return;
      slot.append(panel);
      slot.style.minHeight='';
      expanded.focus({preventScroll:true});
    };
    bindPhotos(list);
    loadMap().then(()=>{
      if (!host.isConnected) return;
      host.replaceChildren();
      const map=window.AcademicMap.mount(host,list,{
        language:lang,reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,
        onSelect:showEvent,
        onOverview(){meeting.focused=false;remember();}
      });
      map.setView(meeting.scope);
      map.select(meeting.active,meeting.focused,false);
    }).catch(()=>{
      if (host.isConnected) host.textContent=t('The map is unavailable. Select a meeting from the list.','地图暂时无法加载，请使用会议时间线查看详情与照片。');
    });
  }


  const views = {home, papers:publications, paper:()=>article(byID[section]), research, question,
    journey, record:profileRecord, coverage, contact};
  const getKey = () => location.hash.replace(/^#\/?/,'').replace(/\/+$/,'');
  function missing() {
    return `<section class="fallback"><h1>${t('Page not found','未找到页面')}</h1>${more('',t('Home','回到首页'))}</section>`;
  }
  function setMenu(open) {
    $('#menu').setAttribute('aria-expanded',String(open));
    $('#menu .sr').textContent=open?t('Close menu','关闭菜单'):t('Open menu','打开菜单');
    $('#nav').classList.toggle('is-open',open);
  }
  function themeLabel() {
    const dark=document.documentElement.dataset.theme==='dark';
    const button=$('#theme');
    const label=dark?t('Switch to light mode','切换至日间模式'):t('Switch to dark mode','切换至夜间模式');
    button.querySelector('span').textContent=dark?t('Light','日间'):t('Dark','夜间');
    button.setAttribute('aria-label',label);
    button.title=label;
    button.hidden=typeof window.toggleAcademicTheme!=='function';
  }
  // A network or module failure in the optional counter must never block a page.
  let traffic;
  function showTraffic() {
    const button=$('#visit-counts');
    if(location.origin!=='https://wwwhales.github.io') {
      button.replaceWith(Object.assign(document.createElement('span'),{
        className:'visit-preview',textContent:t('Visitor counts on the live site only','访问统计仅在正式站显示')
      }));
      return;
    }
    const page=main.querySelector('.fallback') ? '' :
      ['paper','question'].includes(route) ? route+'/'+section : route;
    traffic ??= import('./traffic.js?v=20261229-traffic')
      .then(({createTraffic})=>createTraffic({t,date,count,icon,ext}));
    traffic.then(show=>{
      if(button.isConnected) show(button,$('#visit-detail'),page);
    }).catch(()=>{button.hidden=true;});
  }
  function chrome() {
    document.documentElement.lang=localeName[lang];
    $('meta[name="description"]').content=field(profile,'name')+' · '+field(profile,'affiliation')+' · '+field(profile,'intro');
    $('meta[property="og:description"]').content=field(profile,'bio');
    $('#menu').hidden=false;
    $('.languages').hidden=false;
    themeLabel();
    $('.languages').setAttribute('aria-label',t('Language','语言'));
    $('.skip').textContent=t('Skip to content','跳至正文');
    $('#nav').setAttribute('aria-label',t('Main navigation','主导航'));
    const selected=({paper:'papers',question:'research',home:''})[route]??route;
    $('#nav').innerHTML=navItems().map(([path,label])=>`<a href="#/${path}" ${selected===path.split('/')[0]?'aria-current="page"':''}>${label}</a>`).join('');
    setMenu(false);
    $$('[data-lang]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.lang===lang)));
    $('.footer').innerHTML=`<div>${link('',esc(field(profile,'name')))}${dot}<span>${t('Updated ','更新于 ')}${date(db.site_updated||db.last_updated)}</span></div>
      <button type="button" id="visit-counts" aria-expanded="false" aria-controls="visit-detail" hidden></button>
      <div>${link('contact',t('Contact','联系'))}${dot}${ext(profile.orcid,'ORCID')}${dot}${link('coverage',t('Coverage','报道与解读'))}</div>
      <section id="visit-detail" aria-labelledby="visits-title" hidden></section>`;
  }
  function remember() {
    if (getKey()!==activeKey) return;
    try {
      const key=route==='papers'?filteredPath():activeKey;
      const state={key, y:scrollY, referrer, filters:{...filters},citation:!!$('.reference')?.open,
        meeting:{...meeting}, note:$('.count-note button')?.getAttribute('aria-expanded')==='true', expanded:!!$('#more-studies')?.open};
      // Layout and font readiness often resolve with the same scroll offset.
      if (JSON.stringify(history.state)!==JSON.stringify(state)) {
        if(key===activeKey) history.replaceState(state,'');
        else { history.replaceState(state,'',routeUrl(key)); activeKey=key; }
      }
    } catch { /* Browsers may limit history writes during fast scrolling. */ }
  }
  function render({restore=false,keep=false,focus=false}={}) {
    clearTimeout(scrollTimer);
    const reader=$('#issue-dialog');
    if (reader.open) reader.close();
    const prev=activeKey;
    activeKey=getKey();
    const saved=restore && history.state?.key===activeKey ? history.state : null;
    if (!keep) referrer=saved ? saved.referrer : prev ?? null;
    const y=keep?scrollY:saved?.y||0;
    const opened=keep ? $('.count-note button')?.getAttribute('aria-expanded')==='true' : saved?.note;
    const citation=keep ? $('.reference')?.open : saved?.citation;
    const expanded=keep ? $('#more-studies')?.open : saved?.expanded;
    window.AcademicMap?.destroy();
    [route,section='']=activeKey.split('?')[0].split('/');
    if (!route || route==='cover') route='home';
    if (route==='record' && section==='news') { route='coverage'; section=''; }
    if (route==='papers' && section==='short') section='first';
    if (route==='papers' && (!Object.hasOwn(groups,section) || !Array.isArray(groups[section]))) section='all';
    if (saved) {
      Object.assign(filters,saved.filters);
      Object.assign(meeting,saved.meeting);
    } else if(!keep && route==='papers') {
      if(activeKey.includes('?')) loadFilterLink(activeKey);
      else if(!prev?.startsWith('papers/') || restore) Object.assign(filters,freshFilters());
    } else if (!keep && route==='journey' && section && db.events.some(e=>e.id===section)) {
      Object.assign(meeting,{year:'',scope:'world',active:section,focused:true});
    }
    document.body.dataset.page=route;
    chrome();
    main.innerHTML=Object.hasOwn(views,route)?views[route]():missing();
    if (route==='papers') {
      bindSearch();
      const explain=$('.count-note button');
      const showCounts=visible=>{
        explain.setAttribute('aria-expanded',String(visible));
        $('#count-body').hidden=!visible;
      };
      showCounts(!!opened);
      explain.addEventListener('click',()=>{showCounts($('#count-body').hidden);remember()});
    }
    if (route==='paper' && $('.reference')) {
      bindCitations(byID[section]);
      $('.reference').open=!!citation;
      $('.reference').addEventListener('toggle',remember);
    }
    if (route==='journey') bindMap();
    if (route==='home') bindHome(expanded);
    if (route==='home' || route==='contact') $$('.contact-address button').forEach(b=>b.onclick=copyEmail);
    const title=$('main h1')?.textContent || '';
    document.title=route==='home' ? t('Zhibo Wang · 王智博 | Alzheimer’s disease research','王智博 · Zhibo Wang | 阿尔茨海默病研究') :
      title+' | '+field(profile,'name');
    $('meta[property="og:title"]').content=document.title;
    document.body.classList.add('is-ready');
    showTraffic();
    if (focus) main.focus({preventScroll:true});
    const target=!saved && !keep && route==='record' && ['honors','service','education','grants'].includes(section) ? $('#'+section):null;
    function position() {
      if (target) target.scrollIntoView();
      else window.scrollTo(0,y);
    }
    position();
    const key=activeKey;
    const before=scrollY;
    document.fonts.ready.then(()=>{
      if (activeKey===key && scrollY===before) { position(); remember(); }
    });
    remember();
  }
  function go(path) {
    if (path===getKey() || (route==='papers' && path===activeKey.split('?')[0])) { setMenu(false); main.focus({preventScroll:true}); window.scrollTo(0,0); return; }
    remember();
    if (route==='paper' && referrer===path && history.state?.referrer===path && history.length>1) {
      history.back();
      return;
    }
    history.pushState(null,'',routeUrl(path));
    render({focus:true});
  }
  function setLanguage(newLang) {
    if (!langs.includes(newLang) || lang===newLang) return;
    const anchor = [...document.querySelectorAll('.feature, .paper-row, .news-row, .topic, .paper-detail, .events li, #event-detail, #more-studies summary')]
      .find(el=>el.getBoundingClientRect().bottom>0 && el.getBoundingClientRect().top<80);
    const attr=anchor?.dataset.id ? 'id' : anchor?.dataset.news ? 'news' : null;
    const offset=anchor?.getBoundingClientRect().top;
    lang=newLang;
    const url=new URL(location);
    url.searchParams.set('lang',lang);
    try { history.replaceState(history.state,'',url); } catch { /* Keep reading even if the URL is temporarily locked. */ }
    try { localStorage.setItem('academic-language',lang); } catch { /* Private browsing */ }
    render({keep:true});
    const same=attr ? $('[data-'+attr+'="'+anchor.dataset[attr]+'"]') : null;
    if (same && scrollY>0) window.scrollBy(0,same.getBoundingClientRect().top-offset);
    remember();
  }
  function init(data) {
    db=data;
    window.addEventListener('academic-theme',themeLabel);
    $('#theme').addEventListener('click',()=>{
      setMenu(false);
      window.toggleAcademicTheme();
    });
    const reader=$('#issue-dialog');
    let opener;
    // Preserve the issue link even on a partial download or a stale asset cache.
    main.addEventListener('error',event=>{
      if(!event.target.matches?.('button[data-cover] img')) return;
      const button=event.target.closest('button[data-cover]');
      const p=byID[button.dataset.cover];
      if(!p || !button.isConnected) return;
      missingCovers.add(p.id);
      button.outerHTML=issueImage(p);
    },true);
    main.addEventListener('click',e=>{
      const control=e.target.closest('button[data-cover]');
      if (!control) return;
      opener=control;
      openCover(byID[control.dataset.cover]);
    });
    reader.addEventListener('click',e=>{
      if (e.target===reader) reader.close();
    });
    reader.addEventListener('close',()=>{
      if (reader.open) return;
      reader.replaceChildren();
      reader.removeAttribute('aria-labelledby');
      if (opener?.isConnected) opener.focus({preventScroll:true});
      opener=null;
    });
    profile=db.profile;
    papers=db.papers;
    byID=Object.assign(Object.create(null),Object.fromEntries(papers.map(p=>[p.id,p])));
    bibliography=createBibliography(db);
    const sorted = items => items.slice().sort((a,b)=>b.year.localeCompare(a.year) ||
      (a.tier===b.tier?a.display_order-b.display_order:a.tier==='first'?-1:1));
    groups={all:sorted(papers.filter(x=>x.tier!=='abstract'))};
    for (const tier of ['first','collab','abstract']) groups[tier]=sorted(papers.filter(x=>x.tier===tier));
    history.scrollRestoration='manual';
    document.addEventListener('focusin',closeAddressPicker);
    window.addEventListener('resize',()=>{
      const picker=$('.reach[open]');
      if (picker) fitAddressPicker(picker);
    });
    document.addEventListener('click',e=>{
      closeAddressPicker(e);
      if (!e.target.closest('.masthead')) setMenu(false);
      const a=e.target.closest('a[href^="#/"]');
      if (!a || e.defaultPrevented || e.button!==0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      go(a.getAttribute('href').slice(2));
    });
    $('.skip').onclick=e=>{e.preventDefault();main.focus();main.scrollIntoView();};
    $('#menu').onclick=()=>setMenu($('#menu').getAttribute('aria-expanded')!=='true');
    $$('[data-lang]').forEach(b=>b.onclick=()=>setLanguage(b.dataset.lang));
    document.addEventListener('keydown',e=>{
      if (e.key!=='Escape') return;
      const picker=$('.reach[open]');
      if (picker) {
        e.preventDefault();
        picker.open=false;
        picker.querySelector('summary').focus({preventScroll:true});
      } else if ($('#nav').classList.contains('is-open')) {
        setMenu(false); $('#menu').focus();
      }
    });
    $('.masthead').addEventListener('focusout',e=>{
      if (e.relatedTarget && !$('.masthead').contains(e.relatedTarget)) setMenu(false);
    });
    window.addEventListener('scroll',()=>{
      clearTimeout(scrollTimer);
      scrollTimer=setTimeout(remember,140);
    },{passive:true});
    const historyChange=()=>{
      if (getKey()===activeKey) return;
      if (history.state?.key===getKey() && langFromUrl()!==lang) {
        const url=new URL(location);
        url.searchParams.set('lang',lang);
        try { history.replaceState(history.state,'',url); } catch { /* Same restriction as setLanguage. */ }
      }
      render({restore:true,focus:true});
    };
    window.addEventListener('popstate',historyChange);
    window.addEventListener('hashchange',historyChange);
    render({restore:true});
  }
  fetch('./data/site.json?v=20261229-traffic').then(r=>{
    if (!r.ok) throw new Error('HTTP '+r.status);
    return r.json();
  }).then(init).catch(error=>{
    console.error(error);
    main.insertAdjacentHTML('beforeend',`<p role="alert">${t('The full site could not load. Please refresh the page.','网站内容暂时无法加载，请刷新页面。')}</p>`);
  });
})();
