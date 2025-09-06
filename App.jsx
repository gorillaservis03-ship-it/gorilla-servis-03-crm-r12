import React, { useEffect, useState } from 'react';

async function safeFetch(url, options={}, timeoutMs=10000){
  const ctrl = new AbortController();
  const t = setTimeout(()=>ctrl.abort(), timeoutMs);
  try{
    const res = await fetch(url, { ...options, signal: ctrl.signal });
    const text = await res.text();
    try { return JSON.parse(text); } catch { return { _raw: text }; }
  }finally{ clearTimeout(t); }
}
const LS = { get(k,d){ try{const v=localStorage.getItem(k); return v?JSON.parse(v):d }catch{ return d } }, set(k,v){ try{localStorage.setItem(k,JSON.stringify(v))}catch{} } }
function genId(){ return Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8); }
function genNumber(list){ const year=new Date().getFullYear(); const seq=(list.length+1).toString().padStart(4,'0'); return `GS-${year}-${seq}`; }
function normalizeFuel(code){ const map={ NM:'Nafta', BA:'Benzín', LPG:'LPG', CNG:'CNG', E:'Elektro', HEV:'Hybrid', PHEV:'Plug-in Hybrid' }; return map[String(code||'').toUpperCase()]||code||'—'; }
function mapVehicle(json){ const d=json?.Data||json; return { make:d?.TovarniZnacka, model:d?.ObchodniOznaceni||d?.Typ, year:(d?.DatumPrvniRegistrace||'').slice(0,4), engine:d?.MotorTyp, fuel:normalizeFuel(d?.Palivo), vin:d?.VIN, status:d?.StatusNazev, techDue:(d?.PravidelnaTechnickaProhlidkaDo||'').slice(0,10) }; }
function Info({label,value}){ return (<div className="rounded-xl border border-gray-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900"><div className="text-xs text-gray-500 dark:text-neutral-400">{label}</div><div className="font-medium break-all text-gray-900 dark:text-neutral-50">{value||'—'}</div></div>); }
function Field({label,value,onChange,placeholder,type='text'}){ return (<label className="text-xs text-gray-600 dark:text-neutral-400"><div className="mb-1">{label}</div><input type={type} value={value||''} onChange={e=>onChange(e.target.value)} className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-neutral-800 dark:bg-neutral-950" placeholder={placeholder||''}/></label>); }

export default function App(){
  const [dark, setDark] = useState(()=> localStorage.getItem('gorilla_theme')==='dark' || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches));
  useEffect(()=>{ const r=document.documentElement; if(dark) r.classList.add('dark'); else r.classList.remove('dark'); localStorage.setItem('gorilla_theme', dark?'dark':'light'); },[dark]);

  const [active, setActive] = useState('board');
  const [message, setMessage] = useState(''); function toast(m){ setMessage(m); setTimeout(()=>setMessage(''),3000) }

  const [serverOK, setServerOK] = useState(true);
  useEffect(()=>{ (async()=>{ const j=await safeFetch('/api/orders'); if(!j?.ok) setServerOK(false); })() },[]);

  const [margin, setMargin] = useState({ defaultPercent:45, rules:[] });
  async function loadMargin(){ if(serverOK){ const j=await safeFetch('/api/margin'); if(j?.ok) setMargin({ defaultPercent:j.defaultPercent, rules:j.rules||[] }) } else { setMargin(LS.get('gs03_margin',{defaultPercent:45,rules:[]})) } }
  useEffect(()=>{ loadMargin() },[serverOK]);

  const [orders, setOrders] = useState([]);
  const [editing, setEditing] = useState(null);
  async function loadOrders(){ if(serverOK){ const j=await safeFetch('/api/orders'); if(j?.ok) setOrders(j.list||[]) } else { setOrders(LS.get('gs03_orders',[])) } }
  useEffect(()=>{ loadOrders() },[serverOK]);
  async function createOrder(){
    const list = serverOK ? (await safeFetch('/api/orders'))?.list||[] : LS.get('gs03_orders',[]);
    const draft = { id:genId(), number:genNumber(list), status:'draft', created_at:new Date().toISOString().slice(0,10), client:{name:'',email:'',phone:'',ico:'',dic:''}, vehicle:{plate:'',vin:'',make:'',model:'',year:'',engine:'',fuel:'',odometer:'',stk:''}, items:[], note:'' };
    setEditing(draft);
    if(serverOK){ const j=await safeFetch('/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(draft)}); if(j?.ok){ setEditing(j.order); loadOrders(); } else { toast('Server odmítl — místní režим'); setServerOK(false) } }
    else { const arr=[draft, ...LS.get('gs03_orders',[])]; LS.set('gs03_orders',arr); setOrders(arr); }
  }
  async function openOrder(id){ if(serverOK){ const j=await safeFetch('/api/orders?id='+encodeURIComponent(id)); if(j?.ok) setEditing(j.order) } else { const o=LS.get('gs03_orders',[]).find(x=>x.id===id); if(o) setEditing(o) } }
  async function saveOrder(){ if(!editing) return; if(serverOK){ const j=await safeFetch('/api/orders?id='+encodeURIComponent(editing.id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(editing)}); if(j?.ok){ setEditing(j.order); loadOrders(); toast('Uloženo') } else { toast('Chyba serveru — místně'); setServerOK(false); saveOrderLocal() } } else { saveOrderLocal() } }
  function saveOrderLocal(){ const arr=LS.get('gs03_orders',[]); const i=arr.findIndex(x=>x.id===editing.id); if(i>=0) arr[i]=editing; else arr.unshift(editing); LS.set('gs03_orders',arr); setOrders(arr); toast('Uloženo (místně)') }
  async function deleteOrder(id){ if(serverOK){ await safeFetch('/api/orders?id='+encodeURIComponent(id),{method:'DELETE'}); loadOrders() } else { const arr=LS.get('gs03_orders',[]).filter(x=>x.id!==id); LS.set('gs03_orders',arr); setOrders(arr) } if(editing?.id===id) setEditing(null); toast('Smazáno') }
  function addItem(type){ const it={type, title:'', code:'', qty:1, unit:type==='labor'?'hod':'ks', price:0}; setEditing({...editing, items:[...(editing.items||[]), it]}) }
  function updateItem(i, patch){ const items=(editing.items||[]).map((x,idx)=> idx===i?{...x,...patch}:x); setEditing({...editing, items}) }
  function removeItem(i){ const items=(editing.items||[]).filter((_,idx)=> idx!==i ); setEditing({...editing, items}) }
  const total=(editing?.items||[]).reduce((a,x)=>a+(Number(x.qty)||0)*(Number(x.price)||0),0);
  async function printOrder(){ if(!editing) return; const payload={ company:{name:'Gorilla Servis 03', email:'gorillaservis03@gmail.com', phone:'+420 720 680 646'}, client:editing.client, vehicle:editing.vehicle, order:{ number:editing.number, created_at:editing.created_at, description:editing.note||'', estimate:'' }, items:editing.items||[] }; const r=await fetch('/api/zakazkovy-list',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}); const html=await r.text(); const w=window.open('about:blank'); if(w){ w.document.write(html); w.document.close(); } }

  const [clients, setClients] = useState([]);
  const [clientForm, setClientForm] = useState({ name:'', phone:'', email:'', ico:'', dic:'', note:'' });
  async function loadClients(){ if(serverOK){ const j=await safeFetch('/api/clients'); if(j?.ok) setClients(j.list||[]) } else { setClients(LS.get('gs03_clients',[])) } }
  useEffect(()=>{ loadClients() },[serverOK]);
  async function saveClient(){ const rec={ ...clientForm, id:genId() }; if(serverOK){ const j=await safeFetch('/api/clients',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(rec)}); if(j?.ok){ setClientForm({ name:'', phone:'', email:'', ico:'', dic:'', note:'' }); loadClients(); toast('Klient přidán') } else { toast('Chyba serveru — místně'); setServerOK(false); saveClientLocal(rec) } } else { saveClientLocal(rec) } }
  function saveClientLocal(rec){ const arr=[rec, ...LS.get('gs03_clients',[])]; LS.set('gs03_clients',arr); setClients(arr); setClientForm({ name:'', phone:'', email:'', ico:'', dic:'', note:'' }); toast('Klient uložen (místně)') }
  async function deleteClient(id){ if(serverOK){ await safeFetch('/api/clients?id='+encodeURIComponent(id),{method:'DELETE'}); loadClients() } else { const arr=LS.get('gs03_clients',[]).filter(x=>x.id!==id); LS.set('gs03_clients',arr); setClients(arr) } toast('Klient smazán') }

  const [queryType, setQueryType] = useState('VIN');
  const [input, setInput] = useState('WAUZZZ4G0GN064476');
  const [useProxy, setUseProxy] = useState(true);
  const [proxyUrl, setProxyUrl] = useState(import.meta.env.VITE_PROXY_URL || '/api/vehicletechnicaldata');
  const [raw, setRaw] = useState(null);
  const [car, setCar] = useState({});
  const [garage, setGarage] = useState([]);
  async function loadGarage(){ if(serverOK){ const j=await safeFetch('/api/garage'); if(j?.ok) setGarage(j.list||[]) } else { setGarage(LS.get('gs03_garage',[])) } }
  useEffect(()=>{ loadGarage() },[serverOK]);
  useEffect(()=>{ if(!serverOK) setUseProxy(false); }, [serverOK]);

  const fetchVehicle = async () => {
    const pv = String(input||'').trim(); if(!pv){ toast('Zadej VIN/TP/ORV'); return; }
    if (useProxy && !serverOK) { setUseProxy(false); toast('Proxy vypnuto — server není k dispozici'); }
    const endpoint = (useProxy && serverOK && proxyUrl) ? proxyUrl : 'https://api.dataovozidlech.cz/api/vehicletechnicaldata/v2';
    const param = queryType.toLowerCase();
    const url = `${endpoint}?${param}=${encodeURIComponent(pv)}`;
    const json = await safeFetch(url, {}, 15000);
    setRaw(json);
    if (json?.Status === 1 || json?.Data) {
      setCar(mapVehicle(json));
      toast('Načteno');
    } else {
      const msg = json?.Message || json?.message || (json?._raw ? 'Chyba odpovědi API' : 'Neznámá chyba');
      toast(msg.includes('DOV_API_KEY') ? 'Nastav DOV_API_KEY na Vercel' : msg);
    }
  };
  async function saveCarToGarage(){ if(!car?.vin) return; if(serverOK){ const j=await safeFetch('/api/garage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(car)}); if(j?.ok){ loadGarage(); toast('Vozidlo uloženo') } else { setServerOK(false); saveCarLocal() } } else { saveCarLocal() } }
  function saveCarLocal(){ const arr=LS.get('gs03_garage',[]); const i=arr.findIndex(x=>x.vin===car.vin); if(i>=0) arr[i]=car; else arr.unshift(car); LS.set('gs03_garage',arr); setGarage(arr); toast('Uloženo (místně)') }
  async function removeFromGarage(vin){ if(serverOK){ await safeFetch('/api/garage?vin='+encodeURIComponent(vin),{method:'DELETE'}); loadGarage() } else { const arr=LS.get('gs03_garage',[]).filter(x=>x.vin!==vin); LS.set('gs03_garage',arr); setGarage(arr) } toast('Smazáno') }

  return (<div className="min-h-screen bg-gradient-to-br from-gray-50 to-white dark:from-neutral-950 dark:to-neutral-900">
    <header className="h-14 sticky top-0 z-40 border-b border-gray-200 bg-white/70 backdrop-blur dark:border-neutral-800 dark:bg-neutral-900/70">
      <div className="mx-auto max-w-6xl h-full flex items-center justify-between px-4">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 rounded-lg bg-black text-white px-2 py-1 dark:bg-emerald-600">
            <span className="font-bold">Gorilla Servis 03</span><span className="bg-emerald-500 px-2 py-0.5 rounded text-xs font-semibold dark:bg-black/30">CRM</span>
          </div>
          <span className="text-sm text-gray-500 dark:text-neutral-400">Lite • Theme</span>
        </div>
        <nav className="flex items-center gap-2">
          {['board','clients','cars','margin'].map(k=>(
            <button key={k} className={'px-3 py-1 rounded border '+(active===k?'bg-gray-900 text-white border-gray-900 dark:bg-neutral-800 dark:border-neutral-800':'border-gray-200 hover:bg-gray-100 text-gray-800 dark:border-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-800/70')} onClick={()=>{ setActive(k); if(k==='board'){ loadOrders(); loadMargin(); } if(k==='clients') loadClients(); if(k==='margin') loadMargin(); }}>
              {k==='board'?'Nástěnka':k==='clients'?'Klienti':k==='cars'?'Auta':'Marže'}
            </button>
          ))}
          <button onClick={()=>setDark(!dark)} className={'px-3 py-1 rounded border ml-2 '+(dark?'border-neutral-700 bg-neutral-800 text-white hover:bg-neutral-700':'border-gray-300 bg-white text-gray-800 hover:bg-gray-100')}>
            {dark ? '🌙' : '☀️'}
          </button>
        </nav>
      </div>
    </header>

    <main className="mx-auto max-w-6xl p-4 text-gray-900 dark:text-neutral-100">
      {!serverOK && <div className="mb-3 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 px-3 py-2 text-sm">Režim: <b>místní úložiště</b>. Na sdílené ukládání nastav na Vercel proměnné: <code>UPSTASH_REDIS_REST_URL</code>, <code>UPSTASH_REDIS_REST_TOKEN</code>.</div>}
      {!!message && <div className="mb-3 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-2 text-sm">{message}</div>}

      {active==='board' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-1 rounded-2xl border border-gray-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-center justify-between mb-3">
              <div className="font-semibold">Zakázky</div>
              <button onClick={createOrder} className="rounded-lg bg-emerald-600 text-white px-3 py-1.5 text-sm font-semibold hover:bg-emerald-700">Nová zakázka</button>
            </div>
            <div className="space-y-2">
              {orders.length===0 && <div className="text-sm text-gray-500 dark:text-neutral-400">Zatím žádné zakázky.</div>}
              {orders.map(o=>(
                <div key={o.id} className="rounded-lg border p-3 cursor-pointer border-gray-200 dark:border-neutral-800 hover:bg-gray-50 dark:hover:bg-neutral-800" onClick={()=>openOrder(o.id)}>
                  <div className="flex items-center justify-between">
                    <div className="font-semibold">{o.number}</div>
                    <span className="text-xs rounded px-2 py-0.5 border dark:border-neutral-700">{o.status}</span>
                  </div>
                  <div className="text-xs text-gray-600 dark:text-neutral-400">{o.client?.name||'-'} • {o.vehicle?.make||''} {o.vehicle?.model||''}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2 rounded-2xl border border-gray-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            {!editing && <div className="text-gray-500 dark:text-neutral-400">Vyber zakázku vlevo nebo vytvoř novou.</div>}
            {editing && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="text-lg font-semibold">Zakázka {editing.number}</div>
                  <div className="flex gap-2">
                    <select value={editing.status} onChange={e=>setEditing({...editing, status:e.target.value})} className="rounded border px-2 py-1 text-sm dark:border-neutral-700 dark:bg-neutral-900">
                      <option value="draft">draft</option><option value="in_progress">in_progress</option><option value="done">done</option>
                    </select>
                    <button onClick={saveOrder} className="rounded-lg border px-3 py-1.5 text-sm hover:bg-emerald-50 text-emerald-700 border-emerald-600 dark:border-emerald-500 dark:text-emerald-400 dark:hover:bg-emerald-950/40">Uložit</button>
                    <button onClick={printOrder} className="rounded-lg border px-3 py-1.5 text-sm hover:bg-gray-50 dark:hover:bg-neutral-800">Tisk</button>
                    <button onClick={()=>deleteOrder(editing.id)} className="rounded-lg border px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 dark:border-neutral-700 dark:hover:bg-neutral-800">Smazat</button>
                  </div>
                </div>

                <div className="rounded-xl border p-3 dark:border-neutral-800">
                  <div className="font-semibold mb-2">Rychlé přidání dílu s marží</div>
                  <PartAdder margin={margin} onAdd={(item)=> setEditing({...editing, items:[...(editing.items||[]), item]})} />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border p-3 dark:border-neutral-800">
                    <div className="font-semibold mb-2">Objednatel</div>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Jméno" value={editing.client.name} onChange={v=>setEditing({...editing, client:{...editing.client, name:v}})} />
                      <Field label="Telefon" value={editing.client.phone} onChange={v=>setEditing({...editing, client:{...editing.client, phone:v}})} />
                      <Field label="E-mail" value={editing.client.email} onChange={v=>setEditing({...editing, client:{...editing.client, email:v}})} />
                      <Field label="IČO" value={editing.client.ico} onChange={v=>setEditing({...editing, client:{...editing.client, ico:v}})} />
                      <Field label="DIČ" value={editing.client.dic} onChange={v=>setEditing({...editing, client:{...editing.client, dic:v}})} />
                    </div>
                  </div>
                  <div className="rounded-xl border p-3 dark:border-neutral-800">
                    <div className="font-semibold mb-2">Vozidlo</div>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="SPZ" value={editing.vehicle.plate} onChange={v=>setEditing({...editing, vehicle:{...editing.vehicle, plate:v}})} />
                      <Field label="VIN" value={editing.vehicle.vin} onChange={v=>setEditing({...editing, vehicle:{...editing.vehicle, vin:v}})} />
                      <Field label="Značka" value={editing.vehicle.make} onChange={v=>setEditing({...editing, vehicle:{...editing.vehicle, make:v}})} />
                      <Field label="Model" value={editing.vehicle.model} onChange={v=>setEditing({...editing, vehicle:{...editing.vehicle, model:v}})} />
                      <Field label="Rok" value={editing.vehicle.year} onChange={v=>setEditing({...editing, vehicle:{...editing.vehicle, year:v}})} />
                      <Field label="Motor" value={editing.vehicle.engine} onChange={v=>setEditing({...editing, vehicle:{...editing.vehicle, engine:v}})} />
                      <Field label="Palivo" value={editing.vehicle.fuel} onChange={v=>setEditing({...editing, vehicle:{...editing.vehicle, fuel:v}})} />
                      <Field label="Stav km" value={editing.vehicle.odometer} onChange={v=>setEditing({...editing, vehicle:{...editing.vehicle, odometer:v}})} />
                      <Field label="STK do" value={editing.vehicle.stk} onChange={v=>setEditing({...editing, vehicle:{...editing.vehicle, stk:v}})} />
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border p-3 dark:border-neutral-800">
                  <div className="flex items-center justify-between mb-2">
                    <div className="font-semibold">Položky</div>
                    <div className="flex gap-2">
                      <button onClick={()=>addItem('material')} className="rounded-lg border px-3 py-1 text-sm hover:bg-gray-50 dark:hover:bg-neutral-800">+ Materiál</button>
                      <button onClick={()=>addItem('labor')} className="rounded-lg border px-3 py-1 text-sm hover:bg-gray-50 dark:hover:bg-neutral-800">+ Práce</button>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm border-collapse">
                      <thead><tr className="bg-gray-50 dark:bg-neutral-800"><th className="border p-2 dark:border-neutral-800">Typ</th><th className="border p-2 dark:border-neutral-800">Název</th><th className="border p-2 dark:border-neutral-800">Kód</th><th className="border p-2 dark:border-neutral-800">Množství</th><th className="border p-2 dark:border-neutral-800">MJ</th><th className="border p-2 dark:border-neutral-800">Cena</th><th className="border p-2 dark:border-neutral-800">Mezisoučet</th><th className="border p-2 dark:border-neutral-800"></th></tr></thead>
                      <tbody>
                        {editing.items.map((it, idx)=>{
                          const sub=(Number(it.qty)||0)*(Number(it.price)||0);
                          return (<tr key={idx}>
                            <td className="border p-2 dark:border-neutral-800">
                              <select value={it.type} onChange={e=>updateItem(idx,{type:e.target.value})} className="rounded border px-2 py-1 dark:border-neutral-700 dark:bg-neutral-900">
                                <option value="material">Materiál</option><option value="labor">Práce</option>
                              </select>
                            </td>
                            <td className="border p-2 dark:border-neutral-800"><input value={it.title||''} onChange={e=>updateItem(idx,{title:e.target.value})} className="w-full rounded border px-2 py-1 dark:border-neutral-700 dark:bg-neutral-900" /></td>
                            <td className="border p-2 dark:border-neutral-800"><input value={it.code||''} onChange={e=>updateItem(idx,{code:e.target.value})} className="w-full rounded border px-2 py-1 dark:border-neutral-700 dark:bg-neutral-900" /></td>
                            <td className="border p-2 dark:border-neutral-800"><input type="number" step="0.01" value={it.qty||0} onChange={e=>updateItem(idx,{qty:e.target.value})} className="w-24 rounded border px-2 py-1 dark:border-neutral-700 dark:bg-neutral-900" /></td>
                            <td className="border p-2 dark:border-neutral-800"><input value={it.unit||''} onChange={e=>updateItem(idx,{unit:e.target.value})} className="w-20 rounded border px-2 py-1 dark:border-neutral-700 dark:bg-neutral-900" /></td>
                            <td className="border p-2 dark:border-neutral-800"><input type="number" step="0.01" value={it.price||0} onChange={e=>updateItem(idx,{price:e.target.value})} className="w-28 rounded border px-2 py-1 dark:border-neutral-700 dark:bg-neutral-900" /></td>
                            <td className="border p-2 dark:border-neutral-800 text-right">{sub.toFixed(2)}</td>
                            <td className="border p-2 dark:border-neutral-800 text-right"><button onClick={()=>removeItem(idx)} className="text-red-600 hover:underline">Smazat</button></td>
                          </tr>)
                        })}
                      </tbody>
                      <tfoot><tr><td colSpan="6" className="border p-2 dark:border-neutral-800 text-right font-semibold">Celkem</td><td className="border p-2 dark:border-neutral-800 text-right font-semibold">{total.toFixed(2)}</td><td className="border p-2 dark:border-neutral-800"></td></tr></tfoot>
                    </table>
                  </div>
                </div>

                <div className="rounded-xl border p-3 dark:border-neutral-800">
                  <div className="font-semibold mb-2">Poznámka</div>
                  <textarea value={editing.note||''} onChange={e=>setEditing({...editing, note:e.target.value})} className="w-full rounded-lg border border-gray-200 bg-white p-2 text-sm dark:border-neutral-800 dark:bg-neutral-950" rows={3}></textarea>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {active==='clients' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="font-semibold mb-2">Nový klient</div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Jméno / Firma" value={clientForm.name} onChange={v=>setClientForm({...clientForm, name:v})} />
              <Field label="Telefon" value={clientForm.phone} onChange={v=>setClientForm({...clientForm, phone:v})} />
              <Field label="E-mail" value={clientForm.email} onChange={v=>setClientForm({...clientForm, email:v})} />
              <Field label="IČO" value={clientForm.ico} onChange={v=>setClientForm({...clientForm, ico:v})} />
              <Field label="DIČ" value={clientForm.dic} onChange={v=>setClientForm({...clientForm, dic:v})} />
            </div>
            <label className="text-xs text-gray-600 dark:text-neutral-400 mt-2 block"><div className="mb-1">Poznámka</div><textarea value={clientForm.note} onChange={e=>setClientForm({...clientForm, note:e.target.value})} className="w-full rounded-lg border border-gray-200 bg-white p-2 text-sm dark:border-neutral-800 dark:bg-neutral-950" rows={3}></textarea></label>
            <div className="mt-3"><button onClick={saveClient} className="rounded-lg bg-emerald-600 text-white px-3 py-1.5 text-sm font-semibold hover:bg-emerald-700">Uložit klienta</button></div>
          </div>

          <div className="lg:col-span-2 rounded-2xl border border-gray-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="font-semibold mb-2">Klienti</div>
            {clients.length===0 ? (<div className="text-sm text-gray-500 dark:text-neutral-400">Zatím žádní klienti.</div>) : (
              <div className="space-y-2">
                {clients.map(c=>(
                  <div key={c.id} className="flex items-center justify-between rounded-lg border p-2 text-sm dark:border-neutral-800">
                    <div className="min-w-0"><div className="font-medium truncate">{c.name}</div><div className="text-xs text-gray-500 dark:text-neutral-400 truncate">{c.email} • {c.phone} • IČO: {c.ico} • DIČ: {c.dic}</div></div>
                    <button onClick={()=>deleteClient(c.id)} className="ml-3 rounded border px-2 py-1 text-xs hover:bg-red-50 text-red-600 border-red-200 dark:border-neutral-700 dark:hover:bg-neutral-800">Smazat</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {active==='cars' && (<CarsTab serverOK={serverOK} />)}
      {active==='margin' && (<MarginPage serverOK={serverOK} />)}
    </main>
  </div>);
}

function CarsTab({ serverOK }){
  const [queryType, setQueryType] = useState('VIN');
  const [input, setInput] = useState('WAUZZZ4G0GN064476');
  const [useProxy, setUseProxy] = useState(true);
  const [proxyUrl, setProxyUrl] = useState(import.meta.env.VITE_PROXY_URL || '/api/vehicletechnicaldata');
  const [raw, setRaw] = useState(null);
  const [car, setCar] = useState({});
  const [garage, setGarage] = useState([]);

  useEffect(()=>{ if(serverOK){ safeFetch('/api/garage').then(j=>{ if(j?.ok) setGarage(j.list||[]) }) } else { setGarage(LS.get('gs03_garage',[])) } },[serverOK]);
  useEffect(()=>{ if(!serverOK) setUseProxy(false); }, [serverOK]);

  const fetchVehicle = async () => {
    const pv=String(input||'').trim(); if(!pv){ alert('Zadej VIN/TP/ORV'); return; }
    if (useProxy && !serverOK) { setUseProxy(false); }
    const endpoint = (useProxy && serverOK && proxyUrl) ? proxyUrl : 'https://api.dataovozidlech.cz/api/vehicletechnicaldata/v2';
    const param=queryType.toLowerCase(); const url=`${endpoint}?${param}=${encodeURIComponent(pv)}`;
    const json=await safeFetch(url,{},15000); setRaw(json); if(json?.Status===1 || json?.Data) setCar(mapVehicle(json)); else { const msg=json?.Message||json?.message||'Chyba odpovědi API'; alert(msg.includes('DOV_API_KEY')?'Nastav DOV_API_KEY na Vercel':msg); }
  };
  async function saveCarToGarage(){
    if(!car?.vin) return;
    if(serverOK){
      const j=await safeFetch('/api/garage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(car)});
      if(j?.ok){ const r=await safeFetch('/api/garage'); if(r?.ok) setGarage(r.list||[]) }
    } else {
      const arr=LS.get('gs03_garage',[]); const i=arr.findIndex(x=>x.vin===car.vin); if(i>=0) arr[i]=car; else arr.unshift(car);
      LS.set('gs03_garage',arr); setGarage(arr);
    }
  }
  async function removeFromGarage(vin){
    if(serverOK){ await safeFetch('/api/garage?vin='+encodeURIComponent(vin),{method:'DELETE'}); const j=await safeFetch('/api/garage'); if(j?.ok) setGarage(j.list||[]) }
    else { const arr=LS.get('gs03_garage',[]).filter(x=>x.vin!==vin); LS.set('gs03_garage',arr); setGarage(arr) }
  }

  return (<div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
    <div className="lg:col-span-2 rounded-2xl border border-gray-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="mb-3 font-semibold">Data o vozidle (VIN / TP / ORV)</div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="md:col-span-2">
          <div className="flex gap-2 text-sm">
            {['VIN','TP','ORV'].map(t => (
              <label key={t} className={'flex items-center gap-2 border rounded px-2 py-1 '+(queryType===t?'bg-gray-900 text-white border-gray-900 dark:bg-neutral-800 dark:border-neutral-800':'border-gray-200 bg-white hover:bg-gray-100 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800/60')}>
                <input type="radio" name="qt" checked={queryType===t} onChange={()=>setQueryType(t)} /> {t}
              </label>
            ))}
          </div>
          <input value={input} onChange={e=>setInput(e.target.value)} className="mt-2 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm placeholder-gray-500 dark:border-neutral-800 dark:bg-neutral-950 dark:placeholder-neutral-500" placeholder={queryType==='VIN'?'WAUZZZ4G0GN064476':(queryType==='TP'?'TP000001':'ORV0001')} />
        </div>
        <div className="flex items-end gap-2">
          <button onClick={fetchVehicle} className="w-full rounded-xl bg-emerald-600 text-white px-3 py-2 text-sm font-semibold hover:bg-emerald-700">Načíst z API</button>
          <button onClick={saveCarToGarage} disabled={!car?.vin} className={"whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold border " + (car?.vin ? "border-emerald-600 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500 dark:text-emerald-400 dark:hover:bg-emerald-950/40" : "border-gray-200 text-gray-400 cursor-not-allowed dark:border-neutral-800")}>Uložit vozidlo</button>
        </div>
      </div>
      {raw && (<div className="mt-3 rounded-xl border border-gray-200 bg-white p-3 text-xs text-gray-700 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-300"><div className="font-semibold mb-1 text-gray-900 dark:text-neutral-200">Vrácený JSON</div><pre className="max-h-56 overflow-auto whitespace-pre-wrap">{JSON.stringify(raw, null, 2)}</pre></div>)}
      <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-3">
        <Info label="Značka" value={car.make} /><Info label="Model" value={car.model} /><Info label="Rok" value={car.year} /><Info label="Motor" value={car.engine} /><Info label="Palivo" value={car.fuel} /><Info label="Status" value={car.status} /><Info label="STK do" value={car.techDue} />
      </div>
    </div>

    <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="font-semibold mb-2">Garáž (server)</div>
      {garage.length===0 ? (<div className="text-sm text-gray-500 dark:text-neutral-400">Zatím prázdné. Ulož první vozidlo tlačítkem nahoře.</div>) : (
        <div className="space-y-2">
          {garage.map(g=>(
            <div key={g.vin} className="flex items-center justify-between rounded-lg border p-2 text-sm dark:border-neutral-800">
              <div className="min-w-0"><div className="font-medium truncate">{g.make} {g.model} • {g.year}</div><div className="text-xs text-gray-500 dark:text-neutral-400 truncate">{g.vin}</div></div>
              <button onClick={()=>removeFromGarage(g.vin)} className="ml-3 rounded border px-2 py-1 text-xs hover:bg-red-50 text-red-600 border-red-200 dark:border-neutral-700 dark:hover:bg-neutral-800">Smazat</button>
            </div>
          ))}
        </div>
      )}
    </div>
  </div>);
}

function PartAdder({ margin, onAdd }){
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [qty, setQty] = useState(1);
  const [unit, setUnit] = useState('ks');
  const [buy, setBuy] = useState(0);
  const [mode, setMode] = useState('default');
  const [customPercent, setCustomPercent] = useState('');
  const availableRules = Array.isArray(margin?.rules) ? margin.rules.filter(r => (r.applies_to==='parts'||r.applies_to==='all')) : [];
  const percent = mode==='default' ? (Number(margin?.defaultPercent)||0) : (mode==='custom' ? Number(customPercent)||0 : (availableRules.find(r=>r.id===mode)?.percent || 0));
  const sale = (Number(buy)||0) * (1 + percent/100);
  function handleAdd(){
    if (!title) return;
    const item = { type:'material', title, code, qty:Number(qty)||0, unit, price: Number(sale.toFixed(2)), _buy: Number(buy)||0, _margin: percent };
    onAdd(item);
    setTitle(''); setCode(''); setQty(1); setUnit('ks'); setBuy(0); setMode('default'); setCustomPercent('');
  }
  return (<div className="grid grid-cols-1 md:grid-cols-6 gap-2 items-end">
    <Field label="Název dílu" value={title} onChange={setTitle} />
    <Field label="Kód" value={code} onChange={setCode} />
    <Field label="Množství" value={qty} onChange={setQty} type="number" />
    <Field label="MJ" value={unit} onChange={setUnit} />
    <Field label="Nákup (Kč)" value={buy} onChange={setBuy} type="number" />
    <label className="text-xs text-gray-600 dark:text-neutral-400"><div className="mb-1">Marže</div>
      <select value={mode} onChange={e=>setMode(e.target.value)} className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-neutral-800 dark:bg-neutral-950">
        <option value="default">Výchozí ({Number(margin?.defaultPercent)||0}%)</option>
        {availableRules.map(r=>(<option key={r.id} value={r.id}>{r.name} ({r.percent}%)</option>))}
        <option value="custom">Vlastní…</option>
      </select>
    </label>
    {mode==='custom' && <Field label="Vlastní (%)" value={customPercent} onChange={setCustomPercent} type="number" />}
    <div className="md:col-span-6 flex items-center justify-between text-sm mt-1">
      <div>Prodej (auto): <b>{isFinite(sale) ? sale.toFixed(2) : '0.00'} Kč</b> • Marže: <b>{percent}%</b></div>
      <button onClick={handleAdd} className="rounded-lg bg-emerald-600 text-white px-3 py-1.5 text-sm font-semibold hover:bg-emerald-700">Přidat díl</button>
    </div>
  </div>);
}

function MarginPage({ serverOK }){
  const [state, setState] = useState({ defaultPercent:45, rules:[] });
  async function reload(){ if(serverOK){ const j=await safeFetch('/api/margin'); if(j?.ok) setState({ defaultPercent:j.defaultPercent, rules:j.rules||[] }) } else { setState(LS.get('gs03_margin',{defaultPercent:45,rules:[]})) } }
  useEffect(()=>{ reload() },[serverOK]);
  const [buy, setBuy] = useState(1000);
  const sale = (Number(buy)||0) * (1 + (Number(state.defaultPercent)||0)/100);
  async function setDefaultMargin(p){ if(serverOK){ await safeFetch('/api/margin',{method:'PATCH',headers:{'Content-Type':'application/json'},body: JSON.stringify({ defaultPercent:Number(p) })}); reload(); } else { const s={...state, defaultPercent:Number(p)||0}; setState(s); LS.set('gs03_margin',s) } }
  async function addMarginRule(name,percent,applies_to){ if(serverOK){ await safeFetch('/api/margin',{method:'POST',headers:{'Content-Type':'application/json'},body: JSON.stringify({ name, percent:Number(percent), applies_to })}); reload(); } else { const s={...state, rules:[{ id:genId(), name, percent:Number(percent), applies_to }, ...state.rules]}; setState(s); LS.set('gs03_margin', s) } }
  async function removeMarginRule(id){ if(serverOK){ await safeFetch('/api/margin?id='+encodeURIComponent(id),{method:'DELETE'}); reload(); } else { const s={...state, rules: state.rules.filter(r=>r.id!==id)}; setState(s); LS.set('gs03_margin', s) } }
  const [rName, setRName] = useState('Pravidlo'); const [rPercent, setRPercent] = useState(35); const [rType, setRType] = useState('parts');
  return (<div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
    <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="font-semibold mb-2">Výchozí marže (%)</div>
      <input type="number" value={state.defaultPercent} onChange={e=>setDefaultMargin(e.target.value)} className="w-32 rounded border px-2 py-1 dark:border-neutral-700 dark:bg-neutral-900" />
      <div className="mt-4 font-semibold">Kalkulačka</div>
      <div className="flex items-center gap-2 mt-2"><label className="text-sm">Nákup (Kč)</label><input type="number" value={buy} onChange={e=>setBuy(e.target.value)} className="w-32 rounded border px-2 py-1 dark:border-neutral-700 dark:bg-neutral-900" /></div>
      <div className="mt-2 text-sm">Prodej: <b>{sale.toFixed(2)} Kč</b> • Zisk: <b>{(sale-(Number(buy)||0)).toFixed(2)} Kč</b></div>
    </div>
    <div className="lg:col-span-2 rounded-2xl border border-gray-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="font-semibold mb-2">Pravidla marže</div>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Název" value={rName} onChange={setRName} />
        <Field label="Procento" value={rPercent} onChange={setRPercent} type="number" />
        <label className="text-xs text-gray-600 dark:text-neutral-400"><div className="mb-1">Typ</div><select value={rType} onChange={e=>setRType(e.target.value)} className="rounded border px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-900"><option value="parts">díly</option><option value="labor">práce</option><option value="all">vše</option></select></label>
        <button onClick={()=>addMarginRule(rName, rPercent, rType)} className="rounded-lg border px-3 py-2 text-sm hover:bg-gray-50 dark:hover:bg-neutral-800">Přidat</button>
      </div>
      <div className="mt-3 space-y-2">
        {(!state.rules || state.rules.length===0) ? <div className="text-sm text-gray-500 dark:text-neutral-400">Zatím žádná pravidla.</div> :
          state.rules.map(r=>(<div key={r.id} className="flex items-center justify-between rounded-lg border p-2 text-sm dark:border-neutral-800"><div>{r.name} • {r.percent}% • {r.applies_to}</div><button onClick={()=>removeMarginRule(r.id)} className="text-red-600 hover:underline">Smazat</button></div>))
        }
      </div>
    </div>
  </div>);
}
