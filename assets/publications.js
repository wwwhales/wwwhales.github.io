// Local bibliography helpers. No requests are sent as readers search or cite.
const journalNames = {
  'Nature Medicine': ['Nat Med'],
  'Nature Aging': ['Nat Aging', 'Nature Ageing'],
  'Cell Reports Medicine': ['Cell Rep Med'],
  'Alzheimer’s & Dementia': ['Alzheimers Dement'],
  'Journal of Neuroinflammation': ['J Neuroinflammation'],
  'Journal of Advanced Research': ['J Adv Res'],
  'Translational Psychiatry': ['Transl Psychiatry'],
  'Molecular Neurobiology': ['Mol Neurobiol'],
  'Journal of Neurology': ['J Neurol'],
  'Journal of Neurochemistry': ['J Neurochem'],
  'Translational Neurodegeneration': ['Transl Neurodegener'],
  'Journal of Alzheimer’s Disease': ['J Alzheimers Dis'],
  'BMC Neurology': ['BMC Neurol'],
  'New England Journal of Medicine': ['NEJM', 'N Engl J Med'],
  'Ageing Research Reviews': ['Ageing Res Rev'],
  'Journal of Sport and Health Science': ['J Sport Health Sci', 'JSHS'],
  'Alzheimer’s Research & Therapy': ['Alzheimers Res Ther'],
  'Chinese Medical Journal': ['Chin Med J'],
  'Frontiers in Aging Neuroscience': ['Front Aging Neurosci'],
  'npj Parkinson’s Disease': ['NPJ Parkinsons Dis'],
  'European Journal of Neurology': ['Eur J Neurol']
};

export const isSelf = name => /^zhi-?bo wang$/i.test(name);
export const position = p => p.author_list.findIndex(isSelf) + 1;
export function matchesRole(p, role) {
  const joint = p.role_en.startsWith('Co-first author');
  switch (role) {
    case 'lead': return p.tier==='first';
    case 'listed': return position(p)===1;
    case 'first': return p.tier==='first' && !joint;
    case 'sole': return p.role_en==='Sole first author';
    case 'joint': return joint;
    case 'joint1': case 'joint2': case 'joint3': return joint && position(p)===Number(role.slice(-1));
    case 'coauthor': return p.role_en==='Co-author';
    default: return !role;
  }
}

const roleSearch = {
  lead:['第一或共同第一作者','第一或共同第一','一作/共一','一作','first or co-first','first or co first','first/co-first'],
  listed:['第一署名','first listed','first listed author'],
  first:['第一作者','first author','first-author'],
  sole:['独立第一作者','独立一作','sole first author','sole first'],
  joint:['共同第一作者','共同第一','共同一作','共一','co-first author','co-first','co first author','co first'],
  joint1:['共同第一作者（第一署名）','co-first author first-listed'],
  joint2:['第二署名共同第一作者','共同第一作者（第二署名）','co-first author second-listed'],
  joint3:['第三署名共同第一作者','共同第一作者（第三署名）','co-first author third-listed'],
  coauthor:['合作作者','合作论文','co-author','collaborating author']
};

// A year belongs to the publication year field, never a DOI fragment or study date.
// Keep punctuation in identifiers. Human text has a separate, accent-insensitive index.
function normalize(s) {
  return s.normalize('NFKD').toLowerCase().replace(/[’‘'\u0300-\u036f]/g,'')
    .replace(/[-‐‑‒–—]/g,'').replaceAll('β','beta').replaceAll('α','alpha')
    .replaceAll('&',' and ').replaceAll('阿尔兹海默','阿尔茨海默')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim()
    .replace(/\b([pt]) tau/g,'$1tau');
}
const lookup = pairs => new Map(pairs.flatMap(([k,names])=>names.map(n=>[normalize(n),k]))
  .sort(([a],[b])=>b.length-a.length));
const journalLookup = lookup(Object.entries(journalNames).map(([j,short])=>[j,[j,...short]]));
const roleLookup = lookup(Object.entries(roleSearch));
const authorLookup = lookup([
  ['self',['王智博','Zhibo Wang','Wang Zhibo','Zhi Bo Wang','Wang Zhi Bo','Wang Z','Wang ZB','Z Wang','ZB Wang']],
  ['jia',['贾建平','Jianping Jia','Jia Jianping','Jian Ping Jia','Jia Jian Ping','Jia J','Jia JP','J Jia','JP Jia']]
]);
const byAuthor = (p,key) => p.author_list.some(n=>key==='self'?isSelf(n):normalize(n)==='jianping jia');

function indexPaper(p, topics) {
  const areas=topics.filter(q=>q.papers.includes(p.id));
  const text=normalize([
    p.title,...p.author_list,p.journal, ...(journalNames[p.journal]||[]),
    p.kind_zh,p.kind_en,p.finding_zh,p.finding_en,p.role_zh,p.role_en,
    ...areas.flatMap(q=>[q.title_en,q.title_zh]),
    byAuthor(p,'self')?'王智博':'',byAuthor(p,'jia')?'贾建平':''
  ].join(' '));
  const words=new Set(text.split(' '));
  if (text.includes('alzheimer')) words.add('ad');
  if (text.includes('alzheimers disease neuroimaging initiative')) words.add('adni');
  if (/\b(?:amyloid ?beta|beta ?amyloid|abeta)/.test(text)) {
    for(const word of ['amyloidbeta','betaamyloid','abeta','amyloid','beta']) words.add(word);
  }
  return {text,words,terms:[...words],areas:areas.map(q=>q.id)};
}

function queryTests(value) {
  const tests=[];
  let s=value.trim().normalize('NFKC');
  // Resolve only text embedded in pasted links, without visiting the publisher.
  s=s.replace(/%2f/ig,'/').replace(/https?:\/\/[^\s]+/ig,link=>{
    const path=link.split(/[?#]/,1)[0];
    const doi=path.match(/\/(10\.\d{4,9}\/.+)$/i);
    if (doi) return doi[1];
    const article=path.match(/^https?:\/\/(?:www\.)?nature\.com\/articles\/([a-z0-9-]+)\/?$/i);
    if(article) return '10.1038/'+article[1];
    const pmc=path.match(/\/articles\/(PMC\d+)\/?$/i);
    return pmc?pmc[1]:link;
  });
  s=s.replace(/\bPMC(\d+)\b/ig,(_,id)=>{
    tests.push(p=>p.pmc_url?.toUpperCase().includes('/PMC'+id+'/'));
    return ' ';
  });
  // Accept a record copied from PubMed or a DOI resolver, including trailing punctuation.
  s=s.replace(/(?:https?:\/\/)?(?:www\.)?pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)\/?\S*|\bpmid\s*:?\s*(\d+)/ig,
    (_,url,id)=>{ tests.push(p=>p.pmid===(url||id)); return ' '; });
  s=s.replace(/(?:doi\s*:?\s*)?(?:https?:\/\/(?:dx\.)?doi\.org\/)?(10\.\d{4,9}(?:\/[^\s?#,;，；]*)?)(?:[?#]\S*)?/ig,
    (_,id)=>{
      const doi=id.replace(/[.)。】>]+$/,'').toLowerCase();
      tests.push(p=>p.doi.toLowerCase().startsWith(doi));
      return ' ';
    });
  s=s.replace(/\b((?:19|20)\d\d)年?|\b(\d{7,9})\b/g,(num,y,pmid,at,raw)=>{
    if(y && /\d/.test(raw[at+num.length]||'')) return num;
    tests.push(y ? p=>p.year===y : p=>p.pmid===pmid);
    return ' ';
  });
  let phrase=normalize(s);
  // Recognise full field names before token matching. Most-specific labels win.
  const fields=[
    [roleLookup,(p,k)=>matchesRole(p,k)],
    [journalLookup,(p,k)=>p.journal===k],
    [authorLookup,byAuthor]
  ];
  for (const [map,match] of fields) {
    // A search can include both authors, including their bibliographic initials.
    for (const [key,field] of map) {
      const padded=' '+phrase+' ';
      if(!padded.includes(' '+key+' ')) continue;
      tests.push(p=>match(p,field));
      phrase=padded.replace(' '+key+' ',' ').trim();
      if(map!==authorLookup) break;
    }
  }
  for(const word of phrase.split(' ').filter(Boolean)) {
    if (/\p{Script=Han}/u.test(word)) tests.push((_,x)=>x.text.includes(word));
    else if(word.length<=2) tests.push((_,x)=>x.words.has(word));
    else tests.push((_,x)=>x.words.has(word)||x.terms.some(w=>w.startsWith(word)));
  }
  return tests;
}

export function createBibliography({papers,topics}) {
  const index=new Map(papers.map(p=>[p,indexPaper(p,topics)]));
  const inArea=(p,area)=>area==='none' ? !index.get(p).areas.length : index.get(p).areas.includes(area);
  function filter(current,f) {
    const tests=queryTests(f.term||'');
    const matches=current.filter(p=>
      (!f.year || f.year===p.year) && (!f.kind || f.kind===p.kind_en) &&
      (!f.journal || f.journal===p.journal) && (!f.role || matchesRole(p,f.role)) &&
      (!f.area || inArea(p,f.area)) && (!f.featured || f.featured.includes(p.id)) &&
      tests.every(test=>test(p,index.get(p))));
    if (f.order==='cites') matches.sort((a,b)=>(b.cites??-1)-(a.cites??-1));
    else if (f.order==='oldest') matches.sort((a,b)=>a.year.localeCompare(b.year));
    return matches;
  }
  return {filter,inArea};
}

// Build portable references from the published byline, never from the shortened row.
// Keep an organisation together, including “for the” when present in the record.
const collective=name=>name.includes('Neuroimaging Initiative');
function inverted(name) {
  if(collective(name)) return name;
  const parts=name.split(' ');
  return parts.pop()+', '+parts.join(' ');
}
function bibSafe(text) {
  return String(text).replace(/[&%$_#{}]/g,'\\$&');
}
export function references(p) {
  const [,volume,issue,first,last] = /^(\d+)(?:\(([^)]+)\))?:([^–-]+)(?:[–-](.+))?$/.exec(p.detail)||[];
  const locator=first && (last?first+'--'+last:first);
  const canonical=p.record_url||'https://doi.org/'+p.doi;
  const details=p.detail ? p.year+';'+p.detail : 'Published online '+p.online;
  const plain=`${p.author_list.join(', ')}. ${p.title}${/[.?!]$/.test(p.title)?'':'.'} ${p.journal}. ${details}. doi:${p.doi}${p.pmid?'. PMID: '+p.pmid:''}`;
  const bibAuthors=p.author_list.map(n=>collective(n)?'{'+bibSafe(n)+'}':bibSafe(inverted(n))).join(' and ');
  const fields={
    author:bibAuthors,title:'{'+bibSafe(p.title)+'}',journal:bibSafe(p.journal),
    year:p.year,volume,number:issue,pages:locator,doi:p.doi,pmid:p.pmid,url:canonical,
    note:p.tier==='abstract'?'Conference abstract':!p.detail?'Published online '+p.online:undefined
  };
  const bib='@article{'+p.id.replace(/-/g,'')+p.year+',\n'+Object.entries(fields)
    .filter(([,value])=>value).map(([key,value])=>'  '+key+' = {'+value+'}').join(',\n')+'\n}\n';
  const ris=[
    ['TY','JOUR'],['TI',p.title],...p.author_list.map(n=>['AU',inverted(n)]),
    ['JO',p.journal],['PY',p.year],['VL',volume],['IS',issue],['SP',first],['EP',last],
    ['M3',p.kind_en],['DO',p.doi],['UR',canonical],['AN',p.pmid],['DB',p.pmid&&'PubMed']
  ].filter(([,v])=>v).map(([k,v])=>k+'  - '+v).concat('ER  - ','').join('\r\n');
  return {plain,bib,ris};
}
