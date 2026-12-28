/* Academic conference chronology map. D3 v7 is loaded locally before this file.
 * Natural Earth public domain: 1:110m countries and 1:50m host regions.
 * Conference cities and coordinates: data/site.json.
 * Lines indicate the order of conference participation, not physical travel.
 */
(function () {
  'use strict';
  const scriptURL = document.currentScript && document.currentScript.src;
  const worldURL = new URL('world.geojson', scriptURL || document.baseURI).href;
  const chinaURL = new URL('host-regions.geojson', scriptURL || document.baseURI).href;
  const countryISO = {
    'United States': 'USA', Netherlands: 'NLD', China: 'CHN', Japan: 'JPN', 'Republic of Korea': 'KOR', 'South Korea': 'KOR', 'United Kingdom': 'GBR'
  };
  const provinceByEvent = { 'cns-25': '重庆市', 'cns-2023': '四川省', 'cns-2024': '河南省' };
  let instance = null;
  let worldPromise = null;
  let chinaPromise = null;
  let uid = 0;

  const css = `
    .academic-map{position:relative;width:100%;height:100%;min-height:240px;background:var(--map-bg);overflow:hidden;isolation:isolate}
    .academic-map svg{display:block;width:100%;height:100%;touch-action:pan-y pinch-zoom;font-family:inherit;outline:none}
    .academic-map .am-country{fill:var(--land);stroke:var(--border);stroke-width:.7;vector-effect:non-scaling-stroke}
    .academic-map .am-country.is-visited{fill:var(--visited)}
    .academic-map.am-china .am-country[data-iso="CHN"]{fill:var(--land)}
    .academic-map .am-province{fill:var(--land);stroke:var(--border);stroke-width:.8;vector-effect:non-scaling-stroke;visibility:hidden}
    .academic-map .am-province.is-visited{fill:var(--province)}
    .academic-map .am-dash{fill:none;stroke:var(--edge);stroke-width:1.1;vector-effect:non-scaling-stroke;visibility:hidden}
    .academic-map.am-china .am-province,.academic-map.am-china .am-dash{visibility:visible}
    .academic-map .am-graticule{fill:none;stroke:var(--geo-line);stroke-width:.6;opacity:.7;vector-effect:non-scaling-stroke}
    .academic-map .am-route{fill:none;stroke:var(--route);stroke-width:1.65;stroke-opacity:.48;vector-effect:non-scaling-stroke;pointer-events:none}
    .academic-map .am-route.is-active{stroke:var(--pin);stroke-opacity:.85;stroke-width:2.1}
    .academic-map .am-point{cursor:pointer;outline:none}
    .academic-map .am-anchor{fill:var(--pin);stroke:var(--border);stroke-width:1.5}
    .academic-map .am-leader{stroke:var(--map-leader);stroke-width:1;fill:none}
    .academic-map .am-halo{fill:var(--halo);opacity:0}
    .academic-map .am-bubble{fill:var(--surface);stroke:var(--marker);stroke-width:1.7}
    .academic-map .am-number{fill:var(--marker);font-size:15px;font-weight:700;dominant-baseline:central;text-anchor:middle;pointer-events:none}
    .academic-map .am-city{fill:var(--ink);font-size:15px;font-weight:600;dominant-baseline:central;stroke:var(--map-bg);stroke-width:4px;stroke-linejoin:round;paint-order:stroke;pointer-events:none}
    .academic-map .am-point:hover .am-halo,.academic-map .am-point:focus-visible .am-halo{opacity:.85}
    .academic-map .am-point:focus-visible .am-bubble{stroke-width:3}
    .academic-map .am-point.is-selected .am-bubble{fill:var(--pin);stroke:var(--pin)}
    .academic-map .am-point.is-selected .am-number{fill:var(--marker-ink)}
    .academic-map .am-point.is-selected .am-anchor{fill:var(--pin)}
    .academic-map .am-point.is-selected .am-halo{fill:var(--halo);opacity:.95}
    .academic-map .am-point.is-selected .am-city{fill:var(--pin-title);font-weight:650}
    .am-current{position:absolute;display:none;top:8px;left:11px;color:var(--heading);font-weight:600;font-size:15px;pointer-events:none}.am-compact-world .am-current{display:block}.am-leader,.am-halo,.am-bubble{pointer-events:none}.academic-map .am-city,.academic-map .am-anchor{pointer-events:visiblePainted}
    .academic-map .am-zoom{position:absolute;top:10px;right:10px;display:flex;flex-direction:column;gap:4px;z-index:2}
    .academic-map .am-zoom button{width:38px;height:38px;padding:0;border:1px solid var(--edge);border-radius:4px;background:var(--surface);color:var(--ink);font-size:20px;font-weight:600;line-height:1;cursor:pointer}
    .academic-map .am-zoom button:hover{border-color:var(--marker);color:var(--marker)}
    .academic-map .am-credit{position:absolute;bottom:9px;right:12px;margin:0;color:var(--copy);font-size:13px;line-height:1.4;pointer-events:auto}
    .academic-map .am-credit a{color:inherit;text-decoration:none}.academic-map .am-credit a:hover{text-decoration:underline}
    .academic-map .am-status{position:absolute;inset:0;display:grid;place-items:center;padding:24px;color:var(--mute);font-size:13px;text-align:center;pointer-events:none}
    @media(max-width:600px){.academic-map .am-city{font-size:15px}.academic-map .am-credit{font-size:13px}}
  `;
  function text(s, en, zh) { return s.options.language === 'zh' ? zh : en; }
  function city(s, e) { return s.options.language === 'zh' ? (e.city_zh || e.city) : (e.city_en || e.city); }
  function normalize(events) {
    return (events || []).filter(e => e && e.id && e.event_start)
      .filter(e => Number.isFinite(e.latitude) && Number.isFinite(e.longitude) && Math.abs(e.latitude) <= 90 && Math.abs(e.longitude) <= 180)
      .sort((a, b) => (a.participation_date || a.event_start).localeCompare(b.participation_date || b.event_start) || String(a.id).localeCompare(String(b.id)));
  }
  function setCatalog(s, events) {
    for (const event of events) s.catalog.set(event.id, event);
    const ordered = normalize(Array.from(s.catalog.values()));
    s.ordinals = new Map(ordered.map((event, index) => [event.id, event.ordinal || index + 1]));
  }
  function shiftTo(s, transform, animate) {
    s.svg.interrupt();
    const target=animate && !s.options.reducedMotion ? s.svg.transition().duration(430) : s.svg;
    target.call(s.zoom.transform, transform);
  }
  function center(s, event, animate) {
    if (!s.projection || !event) return;
    const [x,y]=s.projection([event.longitude,event.latitude]);
    const k = s.view==='china' ? 11 : s.width<560 ? 6.2 : 4.6;
    const transform=window.d3.zoomIdentity.translate(s.width/2,s.height/2).scale(k).translate(-x,-y);
    shiftTo(s,transform,animate);
  }
  function choose(s,id,focus,notify) {
    const event=s.events.find(e=>e.id===id);
    if (!event) return false;
    s.selectedId=id;
    s.focused=focus;
    if (focus) center(s,event,notify);
    updateSelection(s);
    if (notify) s.options.onSelect?.(event);
    return true;
  }
  function updateSelection(s) {
    if (!s.markerLayer) return;
    s.markerLayer.selectAll('.am-point').classed('is-selected', e => e.id === s.selectedId).attr('aria-pressed', e => String(e.id === s.selectedId));
    s.routeLayer.selectAll('.am-route').classed('is-active', e => e.target.id === s.selectedId);
    s.host.dataset.selectedEvent = s.selectedId || '';
    const chosen=s.events.find(e=>e.id===s.selectedId);
    s.badge.textContent=chosen ? s.ordinals.get(chosen.id)+' · '+city(s,chosen) : '';
  }
  // Offsets separate cities at world scale. Leaders always begin at the
  // projected city coordinate. Further candidates handle zoom and narrow maps.
  const offsets = {
    'aaic-2022': [-22, 46, 'end'], 'aaic-2024': [-18, -49, 'end'],
    'aaic-2023': [23, 48, 'start'], 'aaic-2026': [-27, -43, 'end'],
    'cns-2024': [-34, -61, 'end'], 'ickda-asad-2025': [20, -77, 'start'],
    'aaic-adv-2024': [32, -8, 'start'], 'csha-2026': [32, 48, 'start'],
    'cns-25': [12, 91, 'start'], 'cns-2023': [-56, 47, 'end']
  };
  function positionMarkers(s) {
    if (!s.projection) return;
    const t = s.transform, w = s.width, h = s.height;
    const compact = w < 650 && s.view === 'world' && t.k<2.1;
    s.wrapper.classList.toggle('am-compact-world',compact);
    const items = [];
    s.markerLayer.selectAll('.am-point').each(function (e) {
      const group = window.d3.select(this);
      const [px,py] = t.apply(s.projection([e.longitude, e.latitude]));
      const visible = px >= 0 && px <= w && py >= 0 && py <= h;
      group.attr('display',visible?null:'none').attr('tabindex',visible?0:-1)
        .attr('transform','translate('+px+','+py+')');
      if (visible) items.push({group,e,px,py});
    });
    const marks = [];
    const avoid = [[w-58,0,w,100],[w-156,h-31,w,h]];
    if (!s.overview.hidden) avoid.push([0,h-52,100,h]);
    if (compact) avoid.push([0,0,140,34]);
    const inside = (x,y,box,r) => x>box[0]-r && y>box[1]-r && x<box[2]+r && y<box[3]+r;
    const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
    for (const item of items) {
      const {px,py,e,group}=item;
      const [dx,dy] = offsets[e.id] || [16,-35];
      const scale = (s.view==='china' || t.k>2.1) ? .68 : compact ? .84 : 1;
      const idealX = clamp(px+dx*scale,24,w-24);
      const idealY = clamp(py+dy*scale,24,h-35);
      let best=Infinity;
      function place(x,y) {
        if (x<23 || x>w-23 || y<23 || y>h-24 || avoid.some(b=>inside(x,y,b,22))) return;
        let cost = Math.hypot(x-idealX,y-idealY);
        for (const m of marks) cost+=Math.max(0,47-Math.hypot(m.x-x,m.y-y))*600;
        for (const other of items) cost+=Math.max(0,23-Math.hypot(other.px-x,other.py-y))*16;
        if (cost<best) {best=cost;item.x=x;item.y=y;}
      }
      place(idealX,idealY);
      if (best>0) {
        for (let r=12;r<=180 && r<=best+12;r+=8) {
          for (let i=0;i<20;i++) place(idealX+r*Math.cos(i*Math.PI/10),idealY+r*Math.sin(i*Math.PI/10));
        }
      }
      const x=item.x??idealX, y=item.y??idealY;
      marks.push({...item,x,y});
      const bx=x-px, by=y-py;
      group.select('.am-leader').attr('d','M0,0L'+bx+','+by);
      group.selectAll('.am-hit,.am-halo,.am-bubble').attr('cx',bx).attr('cy',by);
      group.select('.am-number').attr('x',bx).attr('y',by);
    }
    // Labels yield to the 44px target of any marker and to other labels.
    for (const {group,e,x,y,px,py} of marks) {
      const label=group.select('.am-city').attr('display',null);
      if (compact) {label.attr('display','none'); continue;}
      const length=label.node().getComputedTextLength()+5;
      const end=offsets[e.id]?.[2]==='end';
      const sides=end?[-1,1]:[1,-1];
      let drawn=false;
      for(const side of sides) {
        const left=side===1?x+20:x-20-length;
        const area=[left,y-10,left+length,y+10];
        if (left<5 || left+length>w-5 || marks.some(m=>m.e!==e && inside(m.x,m.y,area,20))) continue;
        if (avoid.some(b=>area[0]<b[2]+2 && b[0]<area[2]+2 && area[1]<b[3]+2 && b[1]<area[3]+2)) continue;
        label.attr('x',x-px+20*side).attr('y',y-py).attr('text-anchor',side===1?'start':'end');
        avoid.push(area); drawn=true; break;
      }
      label.attr('display',drawn?null:'none');
    }
    s.arrow.attr('markerWidth',6/t.k).attr('markerHeight',6/t.k);
  }
  function visitedCountryCodes(s) {
    const codes = new Set();
    for (const event of s.events) {
      const code = countryISO[event.country_en] || countryISO[event.country];
      if (code) codes.add(code);
    }
    return codes;
  }
  function visitedProvinceNames(s) {
    const names = new Set();
    for (const event of s.events) {
      const name = provinceByEvent[event.id];
      if (name) names.add(name);
    }
    return names;
  }
  function renderLand(s) {
    if (!s.world || !s.path || !s.landLayer) return;
    const countries = visitedCountryCodes(s);
    const provinces = visitedProvinceNames(s);
    s.landLayer.selectAll('.am-country').data(s.world.features).join('path')
      .attr('class', 'am-country')
      .attr('data-iso', feature => feature.properties.iso_a3 || '')
      .classed('is-visited', feature => countries.has(feature.properties.iso_a3))
      .attr('d', s.path);
    const features = s.china && Array.isArray(s.china.features) ? s.china.features : [];
    s.provinceLayer.selectAll('.am-region').data(features, feature => feature.properties.code).join('path')
      .attr('class', feature => feature.properties.name ? 'am-province am-region' : 'am-dash am-region')
      .classed('is-visited', feature => provinces.has(feature.properties.name))
      .attr('d', s.path);
  }
  function zoomBy(s, factor) {
    if (!s.svg || !s.zoom || !s.projection) return;
    const duration = s.options.reducedMotion ? 0 : 240;
    s.svg.interrupt();
    const selection=duration ? s.svg.transition().duration(duration) : s.svg;
    selection.call(s.zoom.scaleBy,factor);
  }
  function renderEvents(s) {
    if (!s.projection) return;
    renderLand(s);
    const routes = s.events.slice(1).map((target, i) => ({ source: s.events[i], target }));
    s.routeLayer.selectAll('.am-route').data(routes, d => `${d.source.id}:${d.target.id}`).join('path')
      .attr('class', 'am-route').attr('d', d => {
        // Continuous schematic chronology links in the projected plane, not flight paths.
        const [x0, y0] = s.projection([d.source.longitude, d.source.latitude]);
        const [x1, y1] = s.projection([d.target.longitude, d.target.latitude]);
        const lift = Math.min(48, Math.max(8, Math.hypot(x1 - x0, y1 - y0) * .12));
        return `M${x0},${y0}Q${(x0 + x1) / 2},${(y0 + y1) / 2 - lift},${x1},${y1}`;
      }).attr('marker-end', `url(#${s.arrowID})`);
    const points = s.markerLayer.selectAll('.am-point').data(s.events, e => e.id).join(enter => {
      const g = enter.append('g').attr('class', 'am-point').attr('role', 'button').attr('tabindex', 0);
      g.append('title');
      g.append('circle').attr('class', 'am-hit').attr('r', 22).attr('fill', 'transparent').attr('pointer-events', 'all');
      g.append('path').attr('class', 'am-leader');
      g.append('circle').attr('class', 'am-anchor').attr('r', 3.7);
      g.append('circle').attr('class', 'am-halo').attr('r', 19);
      g.append('circle').attr('class', 'am-bubble').attr('r', 14);
      g.append('text').attr('class', 'am-number');
      // Keep the SVG number and city separate in the accessible label as well.
      g.each(function () { this.appendChild(document.createTextNode(' ')); });
      g.append('text').attr('class', 'am-city');
      return g;
    });
    points.attr('data-event',e=>e.id).attr('aria-label', e => `${s.ordinals.get(e.id)} ${city(s, e)} — ${e[s.options.language === 'zh' ? 'title_zh' : 'title_en'] || e.title_en}, ${e.event_start}`)
      .on('click', (event, e) => { event.stopPropagation(); choose(s, e.id, true, true); })
      .on('keydown', (event, e) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(s, e.id, true, true); } });
    points.select('title').text(e => `${s.ordinals.get(e.id)} · ${city(s, e)} · ${e.event_start}\n${e[s.options.language === 'zh' ? 'title_zh' : 'title_en'] || e.title_en}`);
    points.select('.am-number').text(e => s.ordinals.get(e.id));
    points.select('.am-city').text(e => city(s, e));
    s.status.textContent = s.events.length ? '' : text(s, 'No conferences in this selection.', '当前筛选下没有会议记录。');
    updateSelection(s);
    positionMarkers(s);
  }
  function viewTransform(s, view) {
    const d3 = window.d3;
    if (view !== 'china') return d3.zoomIdentity;
    const feature = s.world.features.find(f => f.properties.name === 'China' || f.properties.iso_a3 === 'CHN');
    if (!feature) return d3.zoomIdentity;
    const [[x0, y0], [x1, y1]] = s.path.bounds(feature);
    const scale = Math.max(1, Math.min(6.5, .82 / Math.max((x1 - x0) / s.width, (y1 - y0) / s.height)));
    return d3.zoomIdentity.translate(s.width / 2, s.height / 2).scale(scale).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
  }
  function moveView(s, view, animate) {
    s.wrapper.classList.toggle('am-china', view === 'china');
    if (!s.projection) return;
    s.focused=false;
    s.start=viewTransform(s,view);
    shiftTo(s,s.start,animate);
  }
  function resize(s) {
    if (!s.world || instance !== s) return;
    const bounds = s.wrapper.getBoundingClientRect();
    const width = Math.max(220, bounds.width || s.host.clientWidth || 900);
    const height = Math.max(240, bounds.height || s.host.clientHeight || 430);
    if (s.width===width && s.height===height) return;
    const custom=s.projection && !s.focused && !s.overview.hidden ?
      s.projection.invert(s.transform.invert([s.width/2,s.height/2])) : null;
    s.width = width; s.height = height;
    s.svg.attr('viewBox', `0 0 ${width} ${height}`);
    s.projection = window.d3.geoNaturalEarth1().precision(.25).fitExtent([[12, 28], [width - 12, height - 22]], { type: 'Sphere' });
    s.path = window.d3.geoPath(s.projection);
    s.graticule.attr('d', s.path(window.d3.geoGraticule10()));
    s.zoom.extent([[0, 0], [width, height]]).translateExtent([[-width * .35, -height * .35], [width * 1.35, height * 1.35]]).scaleExtent([1, 18]);
    renderEvents(s);
    s.start=viewTransform(s,s.view);
    if (s.focused) center(s,s.events.find(e=>e.id===s.selectedId),false);
    else if (custom && custom.every(Number.isFinite)) {
      const [x,y]=s.projection(custom);
      shiftTo(s,window.d3.zoomIdentity.translate(width/2,height/2).scale(s.transform.k).translate(-x,-y),false);
    } else moveView(s,s.view,false);
  }
  function mount(container, events, options) {
    destroy();
    const host = typeof container === 'string' ? document.querySelector(container) : container;
    if (!host) throw new Error('AcademicMap.mount requires a map container.');
    const opts = { language: 'en', reducedMotion: false, ...options };
    const wrapper = document.createElement('div'); wrapper.className = 'academic-map';
    const style = document.createElement('style'); style.textContent = css; wrapper.appendChild(style);
    const status = document.createElement('div'); status.className = 'am-status'; status.setAttribute('role', 'status');
    status.textContent = opts.language === 'zh' ? '正在加载地图…' : 'Loading map…';
    host.appendChild(wrapper); wrapper.appendChild(status);
    const s = instance = { host, wrapper, status, options: opts, events: normalize(events), catalog: new Map(), ordinals: new Map(), selectedId: null, focused: false, view: 'world', frame: null };
    setCatalog(s, s.events);
    if (!window.d3 || !window.d3.geoNaturalEarth1) { status.textContent = opts.language === 'zh' ? '地图组件未能加载，请使用下方会议列表。' : 'The map could not load. The conference list remains available.'; return api; }
    const d3 = window.d3;
    s.badge=document.createElement('span');
    s.badge.className='am-current';
    s.badge.setAttribute('aria-hidden','true');
    wrapper.appendChild(s.badge);
    s.transform = d3.zoomIdentity;
    s.svg = d3.select(wrapper).insert('svg', '.am-status').attr('role', 'group').attr('aria-label', text(s, 'Interactive conference chronology map', '交互式学术会议时间轨迹地图'));
    s.svg.append('title').text(text(s, 'Conference participation chronology', '学术会议参与时间轨迹'));
    s.svg.append('desc').text(text(s, 'The numbers show meetings in date order. Select a number or a meeting to zoom in and view photos.', '序号按会议举办日期排列，选择编号或会议可放大并查看照片。'));
    s.arrowID = `academic-route-arrow-${++uid}`;
    s.arrow = s.svg.append('defs').append('marker').attr('id', s.arrowID).attr('viewBox', '0 -4 8 8').attr('refX', 7).attr('refY', 0).attr('markerUnits', 'userSpaceOnUse').attr('orient', 'auto');
    s.arrow.append('path').attr('d', 'M0,-3.3L7,0L0,3.3Z').attr('fill', '#6383a9');
    s.geometryLayer = s.svg.append('g').attr('aria-hidden', 'true');
    s.graticule = s.geometryLayer.append('path').attr('class', 'am-graticule');
    s.landLayer = s.geometryLayer.append('g');
    s.provinceLayer = s.geometryLayer.append('g');
    s.routeLayer = s.geometryLayer.append('g');
    s.markerLayer = s.svg.append('g');
    s.zoom = d3.zoom().scaleExtent([1, 18]).filter(event => {
      if (event.type === 'wheel') return event.ctrlKey || event.metaKey;
      if (event.type.startsWith('touch')) return !!host.closest('dialog[open]') && !event.target.closest('.am-point');
      if (event.target.closest('.am-point')) return false;
      const mouse = event.type === 'mousedown' || (event.type === 'pointerdown' && event.pointerType === 'mouse');
      if (mouse) return !event.button && s.transform.k > 1.01;
      return !event.button;
    }).on('zoom', event => {
      if (event.sourceEvent) s.focused=false;
      s.transform = event.transform;
      const t=s.transform, a=s.start;
      const atHome=a && Math.abs(a.k-t.k)<.001 && Math.abs(a.x-t.x)<.5 && Math.abs(a.y-t.y)<.5;
      s.overview.hidden=!!atHome;
      s.host.dataset.zoomed=String(!atHome);
      s.geometryLayer.attr('transform', s.transform);
      positionMarkers(s);
    });
    s.svg.call(s.zoom).on('dblclick.zoom', null).style('touch-action','pan-y pinch-zoom');
    const zoomBar = document.createElement('div'); zoomBar.className = 'am-zoom'; zoomBar.setAttribute('role', 'group'); zoomBar.setAttribute('aria-label', text(s, 'Zoom', '缩放'));
    for (const item of [['+', 1.6, 'Zoom in', '放大'], ['−', 1 / 1.6, 'Zoom out', '缩小']]) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = item[0]; button.setAttribute('aria-label', text(s, item[2], item[3]));
      button.addEventListener('click', () => zoomBy(s, item[1]));
      zoomBar.appendChild(button);
    }
    wrapper.appendChild(zoomBar);
    const overview = s.overview = document.createElement('button');
    overview.type='button';
    overview.className='am-overview';
    overview.hidden=true;
    overview.textContent=text(s,'Overview','全图');
    overview.addEventListener('click',()=>{
      const prev=overview.matches(':focus-visible');
      moveView(s,s.view,true);
      s.options.onOverview?.();
      if (prev) zoomBar.querySelector('button')?.focus({preventScroll:true});
    });
    wrapper.appendChild(overview);
    const credit = document.createElement('p'); credit.className = 'am-credit';
    const link = document.createElement('a'); link.href = 'https://www.naturalearthdata.com/'; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'Natural Earth';
    credit.appendChild(link); wrapper.appendChild(credit);
    s.observer = new ResizeObserver(() => { cancelAnimationFrame(s.frame); s.frame = requestAnimationFrame(() => resize(s)); });
    s.observer.observe(host);
    if (!worldPromise) worldPromise = fetch(worldURL).then(response => { if (!response.ok) throw new Error('Map geography unavailable'); return response.json(); }).catch(error => { worldPromise = null; throw error; });
    if (!chinaPromise) chinaPromise = fetch(chinaURL).then(response => { if (!response.ok) throw new Error('Province boundaries unavailable'); return response.json(); }).catch(() => { chinaPromise = null; return null; });
    Promise.all([worldPromise, chinaPromise]).then(([world, china]) => {
      if (instance !== s) return;
      s.world = world;
      s.china = china;
      resize(s);
      if (!s.selectedId && s.events.length) choose(s, s.events[0].id, false, true);
    }).catch(() => { if (instance === s) status.textContent = text(s, 'The map could not load. The conference list remains available.', '地图未能加载，请使用会议列表浏览。'); });
    return api;
  }
  function destroy() {
    const s = instance;
    if (!s) return;
    if (s.observer) s.observer.disconnect();
    cancelAnimationFrame(s.frame);
    if (s.svg) s.svg.interrupt().on('.zoom', null);
    s.wrapper.remove();
    delete s.host.dataset.selectedEvent;
    delete s.host.dataset.zoomed;
    instance = null;
  }
  const api = {
    mount,
    select(id,focus=true,notify=true) { return instance ? choose(instance,id,focus,notify) : false; },
    setView(view) {
      const s=instance;
      if (!s) return;
      s.view=view==='china'?'china':'world';
      moveView(s,s.view,false);
    },
    destroy
  };
  window.AcademicMap = api;
}());
