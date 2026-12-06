import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Boxes, ChevronDown, ChevronUp, Download, FileDown, FileUp, Grid3X3, Layers3, Map, SlidersHorizontal } from 'lucide-react';
import { dispatchStudioCommand, STUDIO_EXPORT_STATE_EVENT } from './studioCommands';

const modules = {
  map: lazy(() => import('./tools/map/App')),
  relief: lazy(() => import('./tools/relief/App')),
  panels: lazy(() => import('./tools/panels/App')),
};
type Tool = keyof typeof modules;
type Route = Tool | 'home';
const tools: {id: Tool; label: string; detail: string; description: string; Icon: typeof Map}[] = [
  {id: 'map', label: 'Map Create', detail: 'City maps', description: 'Turn places into layered, printable 3D maps with terrain, streets, buildings and frames.', Icon: Map},
  {id: 'relief', label: 'ChromaLayer', detail: 'Image relief', description: 'Transform an image into a color-layered relief with filament planning and print-ready plates.', Icon: Layers3},
  {id: 'panels', label: 'Wall Panels', detail: 'Modular surfaces', description: 'Explore 25 parametric tile systems, tune the geometry and compose architectural surfaces.', Icon: Grid3X3},
];
function initialRoute(): Route {
  const key = location.hash.slice(1).split('/')[0];
  return key in modules ? key as Tool : 'home';
}
function Landing() {
  return <main className="studio-landing">
    <div className="landing-intro">
      <div className="landing-eyebrow"><span className="eyebrow-line"/> NORHOLM DIGITAL WORKSHOP</div>
      <h1>Make ideas<br/><em>tangible.</em></h1>
      <p>Three focused creation tools. One place to design, preview and prepare your next print, entirely in your browser.</p>
      <a className="landing-start" href="#tools" onClick={(event) => { event.preventDefault(); document.getElementById("tools")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>Explore the tools <ArrowUpRight size={18}/></a>
    </div>
    <div className="landing-grid" id="tools" aria-label="Creation tools">
      {tools.map(({id,label,detail,description,Icon}) => <a className={`tool-card card-${id}`} href={`#${id}`} key={id}>
        <div className="card-art" aria-hidden="true"><img src={`${import.meta.env.BASE_URL}brand/tool-${id}.svg`} alt=""/></div>
        <div className="card-top"><span>{label}</span><Icon size={20}/></div>
        <div className="card-bottom"><span className="card-category">{detail}</span><p>{description}</p><span className="card-open">{id === "map" ? "Create a map" : id === "relief" ? "Create image relief" : "Design wall panels"} <ArrowUpRight size={17}/></span></div>
      </a>)}
    </div>
    <footer className="landing-footer"><span><Boxes size={16}/> DESIGNED FOR MAKING</span><span>MAPS · RELIEF · ARCHITECTURAL SURFACES</span><span>CLIENT-SIDE STUDIO</span></footer>
  </main>;
}
export default function Studio() {
  const [route, setRoute] = useState<Route>(initialRoute);
  const [reliefPanel, setReliefPanel] = useState<'create'|'layers'>('create');
  const [sidebarOpen, setSidebarOpen] = useState(() => !window.matchMedia('(max-width:900px)').matches);
  const inputRef = useRef<HTMLInputElement>(null);
  const [exportState, setExportState] = useState<{status:'preparing'|'ready'|'exporting'|'blocked'; reason?:string}>({status:'preparing'});
  useEffect(() => {
    const onHash = () => { setRoute(initialRoute()); setSidebarOpen(!window.matchMedia('(max-width:900px)').matches); };
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    setExportState({status:'preparing'});
    const onExportState = (event: Event) => {
      const state = (event as CustomEvent<{tool: Tool; status:'preparing'|'ready'|'exporting'|'blocked'; reason?:string}>).detail;
      if (state.tool === route) setExportState({status:state.status,reason:state.reason});
    };
    addEventListener(STUDIO_EXPORT_STATE_EVENT, onExportState);
    return () => removeEventListener(STUDIO_EXPORT_STATE_EVENT, onExportState);
  }, [route]);
  const active = tools.find(t => t.id === route);
  const Current = route === 'home' ? null : modules[route];
  return <div className="studio-shell">
    <header className="studio-header">
      <a className="studio-brand" href="#home" aria-label="NORHOLM Digital Workshop home"><img src={`${import.meta.env.BASE_URL}brand/norholm-icon.png`} alt=""/><span>NORHOLM <strong>Digital Workshop</strong></span></a>
      <nav className="studio-nav" aria-label="Tools"><a href="#home" className={route === 'home' ? 'selected' : ''} aria-current={route === 'home' ? 'page' : undefined}>Overview</a>{tools.map(({id,label,Icon}) => <a key={id} href={`#${id}`} aria-label={label} className={route === id ? 'selected' : ''} aria-current={route === id ? 'page' : undefined}><Icon size={17}/><span>{label}</span></a>)}</nav>
    </header>
    {active && <div className="studio-toolbar">
      <div className="studio-tool-title"><span className="studio-tool-icon"><active.Icon size={18}/></span><div><strong>{active.label}</strong><small>{active.detail}</small></div></div>
      <button className="studio-config-toggle" onClick={() => setSidebarOpen(v => !v)} aria-label={sidebarOpen ? 'Hide settings' : 'Show settings'} aria-expanded={sidebarOpen}><SlidersHorizontal size={17}/><span className="studio-config-label">Settings</span>{sidebarOpen ? <ChevronUp size={14}/> : <ChevronDown size={14}/>}</button>
      <div className="studio-mobile-switch" role="group" aria-label="Tool view"><button type="button" aria-pressed={sidebarOpen} onClick={() => setSidebarOpen(true)}>Settings</button><button type="button" aria-pressed={!sidebarOpen} onClick={() => setSidebarOpen(false)}>Preview</button></div>
      <div className="studio-actions">
        <input ref={inputRef} className="sr-only" type="file" accept=".json,application/json" aria-label="Import configuration JSON" onChange={event => {const file=event.target.files?.[0]; if(file) dispatchStudioCommand({action:'importConfig',file}); event.target.value='';}}/>
        <details className="studio-config-menu"><summary aria-label="Configuration files" title="Configuration files">Config <span aria-hidden="true">↕</span></summary><div className="studio-config-menu-items"><button type="button" onClick={() => {inputRef.current?.click(); document.querySelector<HTMLDetailsElement>('.studio-config-menu')?.removeAttribute('open');}}><FileUp size={16}/> Import config</button><button type="button" onClick={() => {dispatchStudioCommand({action:'exportConfig'}); document.querySelector<HTMLDetailsElement>('.studio-config-menu')?.removeAttribute('open');}}><FileDown size={16}/> Export config</button></div></details>
        <button type="button" className="primary" disabled={exportState.status !== 'ready'} onClick={() => dispatchStudioCommand({action:'export3mf'})} title={exportState.reason ?? ({preparing:'Preparing 3MF geometry',ready:'Export 3MF',exporting:'Exporting 3MF',blocked:'Export unavailable'}[exportState.status])}><Download size={16}/><span>Export 3MF</span></button>
      </div>
    </div>}
    {Current && active ? <div className={`tool-host tool-${route} relief-${reliefPanel} ${sidebarOpen ? '' : 'sidebar-closed'}`} key={route}>
      <Suspense fallback={<div className="studio-loading">Opening {active.label}…</div>}><Current /></Suspense>
      {sidebarOpen && <div className="studio-sidebar-header"><span><SlidersHorizontal size={15}/> SETTINGS</span><button type="button" onClick={() => setSidebarOpen(false)} aria-label="Hide settings"><ChevronDown size={17}/></button></div>}
      {route === 'relief' && sidebarOpen && <div className="studio-sidebar-tabs"><button onClick={() => setReliefPanel('create')} aria-pressed={reliefPanel === 'create'}>Image & colors</button><button onClick={() => setReliefPanel('layers')} aria-pressed={reliefPanel === 'layers'}>Layers & print</button></div>}
    </div> : <Landing/>}
  </div>;
}
