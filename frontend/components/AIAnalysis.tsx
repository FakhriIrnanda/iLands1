'use client'
import { useEffect, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import {
  ComposedChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine, Line, Area,
} from 'recharts'
import { ArrowLeft, Brain, RefreshCw, ChevronRight, Activity } from 'lucide-react'
import { C, fade } from '@/lib/theme'
import ThemeToggle from '@/components/ThemeToggle'


function riskColor(r: string) {
  if (r==='HIGH'||r==='CRITICAL') return C.critical
  if (r==='MEDIUM'||r==='WARNING') return C.warning
  if (r==='WATCH') return C.watch
  return C.normal
}
function riskLabel(r: string) {
  if (r==='HIGH') return 'CRITICAL'
  if (r==='MEDIUM') return 'WARNING'
  if (r==='LOW') return 'NORMAL'
  return r
}

import { STATION_LIST } from '@/lib/stations'
import { useLiveData } from '@/lib/LiveDataContext'
import { useStationRisk } from '@/lib/useStationRisk'
import { displayRisk } from '@/lib/displayRisk'
const STATIONS = STATION_LIST.map(s => ({ id: s.id, name: s.name, location: s.place }))

function PanelHeader({ label, icon }: { label: string; icon?: React.ReactNode }) {
  return (
    <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:14 }}>
      <span style={{ width:3, height:12, background:C.accent, display:'inline-block', flexShrink:0 }}/>
      {icon}
      <span style={{ fontSize:9, fontWeight:700, color:C.textSecondary, letterSpacing:'0.12em', fontFamily:"'IBM Plex Mono',monospace" }}>{label}</span>
    </div>
  )
}

function Panel({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return <div style={{ background:C.surface, border:`1px solid ${C.border}`, padding:'16px 18px', ...style }}>{children}</div>
}

function PredictionHorizonChart({ horizons, riskClass }: { horizons:{label:string;risk:number;low:number;high:number}[]; riskClass:string }) {
  const col = riskColor(riskClass)
  return (
    <div>
      <div style={{ fontSize:9, color:C.textSecondary, letterSpacing:'0.08em', marginBottom:8, fontFamily:"'IBM Plex Mono',monospace" }}>DEMO PROJECTION — NOT A MODEL FORECAST</div>
      <ResponsiveContainer width="100%" height={160}>
        <ComposedChart data={horizons} margin={{top:4,right:4,bottom:4,left:-20}}>
          <CartesianGrid strokeDasharray="3 2" stroke={C.border} vertical={false}/>
          <XAxis dataKey="label" tick={{fontSize:9,fill:C.textSecondary}} axisLine={false} tickLine={false}/>
          <YAxis tick={{fontSize:9,fill:C.textSecondary}} domain={[0,100]} axisLine={false} tickLine={false}/>
          <Tooltip contentStyle={{background:C.surfaceElevated,border:`1px solid ${C.border}`,borderRadius:0,fontSize:10,color:C.textPrimary}}/>
          <ReferenceLine y={70} stroke={C.critical} strokeDasharray="4 2" strokeWidth={1}/>
          <ReferenceLine y={35} stroke={C.warning}  strokeDasharray="4 2" strokeWidth={1}/>
          <Area type="monotone" dataKey="high" stroke="none" fill={col} fillOpacity={0.12} legendType="none"/>
          <Area type="monotone" dataKey="low"  stroke="none" fill={C.surfaceDeep} fillOpacity={1} legendType="none"/>
          <Line type="monotone" dataKey="risk" stroke={col} strokeWidth={2} dot={{fill:col,r:3}} name="Risk score"/>
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

export default function AIAnalysis() {
  const router = useRouter()
  const [selectedId,  setSelectedId]  = useState('BAKO')
  const [multiData,   setMultiData]   = useState<any>(null)
  const { liveMap } = useLiveData()      // shared live readings (one poller for the whole app)
  const { riskMap } = useStationRisk()   // weather risk, used while a site has no GNSS reading yet
  const levelFor = (id: string) => displayRisk(liveMap[id], riskMap[id]?.level ?? null)
  const [predData,    setPredData]    = useState<any>(null)
  const [loading,     setLoading]     = useState(false)
  const [lastUpdate,  setLastUpdate]  = useState<Date|null>(null)

  const fetchAll = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/multisource')
      setMultiData(await res.json())
      setLastUpdate(new Date())
    } catch(e) {}
    setLoading(false)
  }, [])

  useEffect(() => {
    setPredData(null)
    fetch(`/api/predict?id=${selectedId}&days=30`).then(r=>r.json()).then(setPredData).catch(()=>{})
  }, [selectedId])

  useEffect(() => { fetchAll() }, [])

  const selectedStation = STATIONS.find(s=>s.id===selectedId)!
  const selectedLive    = liveMap[selectedId]
  const selected        = levelFor(selectedId)
  const selectedRisk    = selected.level                      // null = no level known: never shown as LOW
  const selectedCol     = selectedRisk ? riskColor(selectedRisk) : C.textSecondary
  const selectedHasGnss = !!selectedLive?.current
  const selectedTag     = selectedRisk ? riskLabel(selectedRisk) + (selected.source === 'weather' ? ' (WEATHER)' : '') : (selectedLive ? 'AWAITING DATA' : '—')

  const siteData = multiData?.allData?.find((d:any)=>d.id===selectedId||d.meta?.id===selectedId)
  const baseScore = selectedLive?.current?.score ?? 0
  const horizons = [
    { label:'NOW',  risk:baseScore,                                low:Math.max(0,baseScore-5),  high:Math.min(100,baseScore+5)  },
    { label:'+6h',  risk:Math.min(100,baseScore+baseScore*0.05),   low:Math.max(0,baseScore-8),  high:Math.min(100,baseScore+12) },
    { label:'+12h', risk:Math.min(100,baseScore+baseScore*0.10),   low:Math.max(0,baseScore-12), high:Math.min(100,baseScore+18) },
    { label:'+24h', risk:Math.min(100,baseScore+baseScore*0.18),   low:Math.max(0,baseScore-15), high:Math.min(100,baseScore+25) },
    { label:'+48h', risk:Math.min(100,baseScore+baseScore*0.28),   low:Math.max(0,baseScore-18), high:Math.min(100,baseScore+32) },
  ]

  const RANK: Record<string, number> = { HIGH: 3, MEDIUM: 2, LOW: 1 }
  const networkRows = STATIONS.map(s => {
    const { level, source } = levelFor(s.id)
    return {
      ...s, level,
      col: level ? riskColor(level) : C.textSecondary,
      lbl: level ? riskLabel(level) + (source === 'weather' ? ' (WEATHER)' : '') : 'AWAITING DATA',
      score: liveMap[s.id]?.current?.score ?? 0,
    }
  }).sort((a,b)=> (RANK[b.level ?? ''] ?? 0) - (RANK[a.level ?? ''] ?? 0) || b.score - a.score)

  return (
    <div style={{ minHeight:'100vh', background:C.surfaceDeep, fontFamily:"'IBM Plex Sans','Segoe UI',sans-serif", color:C.textPrimary }}>

      {/* Header */}
      <div className="rsp-header" style={{ background:C.surface, borderBottom:`1px solid ${C.border}`, padding:'12px 18px', display:'flex', alignItems:'center', justifyContent:'space-between', gap:12 }}>
        <div style={{ display:'flex', alignItems:'center', gap:12 }}>
          <button onClick={()=>router.push('/')} style={{ display:'flex', alignItems:'center', gap:5, background:C.surfaceElevated, color:C.textSecondary, border:`1px solid ${C.border}`, padding:'6px 10px', fontSize:9, fontWeight:700, letterSpacing:'0.08em', cursor:'pointer', fontFamily:"'IBM Plex Mono',monospace" }}>
            <ArrowLeft size={11}/> COMMAND CENTER
          </button>
          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
            <Brain size={14} color={C.accent}/>
            <div>
              <div style={{ fontSize:12, fontWeight:700, color:C.textPrimary, letterSpacing:'0.05em' }}>AI ANALYSIS</div>
              <div style={{ fontSize:9, color:C.textSecondary }}>Multi-Source · Prediction Horizon</div>
            </div>
          </div>
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:8 }}>
          {lastUpdate&&<span style={{ fontSize:9, color:C.textSecondary, fontFamily:"'IBM Plex Mono',monospace" }}>UPDATED {lastUpdate.toLocaleTimeString('en-GB')}</span>}
          <button onClick={fetchAll} disabled={loading} style={{ display:'flex', alignItems:'center', gap:4, background:C.surfaceElevated, color:C.textSecondary, border:`1px solid ${C.border}`, padding:'6px 10px', fontSize:9, cursor:'pointer', fontFamily:"'IBM Plex Mono',monospace" }}>
            <RefreshCw size={11} style={{animation:loading?'spin 1s linear infinite':'none'}}/> REFRESH
          </button>
          <ThemeToggle />
        </div>
      </div>

      {/* Station selector */}
      <div style={{ background:C.surface, borderBottom:`1px solid ${C.border}`, padding:'10px 18px', display:'flex', gap:6, flexWrap:'wrap' }}>
        {STATIONS.map(s => {
          const lv=levelFor(s.id).level, col=lv?riskColor(lv):C.textSecondary, isAct=selectedId===s.id
          return (
            <button key={s.id} onClick={()=>{ setSelectedId(s.id) }} style={{ display:'flex', alignItems:'center', gap:6, padding:'6px 12px', fontSize:9, fontWeight:700, letterSpacing:'0.06em', cursor:'pointer', fontFamily:"'IBM Plex Mono',monospace", background:isAct?C.surfaceElevated:'transparent', color:isAct?C.textPrimary:C.textSecondary, border:isAct?`1px solid ${col}`:`1px solid ${C.border}` }}>
              <span style={{ width:6, height:6, borderRadius:'50%', background:isAct?col:C.textSecondary, display:'inline-block' }}/>
              {s.name.toUpperCase()}
            </button>
          )
        })}
        <span style={{ marginLeft:'auto', fontSize:9, color:C.textSecondary, fontFamily:"'IBM Plex Mono',monospace", alignSelf:'center' }}>{selectedStation.name} · {selectedStation.location}</span>
      </div>

      {/* 3-panel layout */}
      <div className="rsp-analysis" style={{ display:'grid', gridTemplateColumns:'260px 1fr', gap:1, background:C.border, minHeight:'calc(100vh - 110px)' }}>

        {/* LEFT: Contributions */}
        <Panel style={{ display:'flex', flexDirection:'column', gap:0 }}>
          <PanelHeader label="DATA SOURCES"/>
          <div style={{ fontSize:8, color:C.textSecondary, letterSpacing:'0.1em', marginBottom:8, fontFamily:"'IBM Plex Mono',monospace" }}>SOURCE STATUS</div>
          {[
            { label:'GNSS',         ok:selectedHasGnss, detail:selectedHasGnss?`${Math.abs(selectedLive.current.h_vel??0).toFixed(2)} mm/day`:(selectedLive?'Awaiting live GNSS data':'—') },
            { label:'RAINFALL',     ok:true,  detail:'Open-Meteo' },
            { label:'SOIL MOISTURE',ok:false, detail:'Sensor offline' },
            { label:'TILT SENSOR',  ok:false, detail:'Not installed' },
          ].map(src=>(
            <div key={src.label} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'7px 0', borderBottom:`1px solid ${C.border}` }}>
              <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                <span style={{ width:6, height:6, borderRadius:'50%', background:src.ok?C.normal:C.textSecondary }}/>
                <span style={{ fontSize:9, color:src.ok?C.textPrimary:C.textSecondary, fontFamily:"'IBM Plex Mono',monospace" }}>{src.label}</span>
              </div>
              <span style={{ fontSize:8, color:C.textSecondary, fontFamily:"'IBM Plex Mono',monospace" }}>{src.detail}</span>
            </div>
          ))}
          <div style={{ marginTop:16 }}>
            <div style={{ fontSize:8, color:C.textSecondary, letterSpacing:'0.1em', marginBottom:8, fontFamily:"'IBM Plex Mono',monospace" }}>NETWORK OVERVIEW</div>
            {networkRows.map(r=>(
              <div key={r.id} onClick={()=>setSelectedId(r.id)} style={{ display:'flex', alignItems:'center', gap:6, padding:'6px 0', borderBottom:`1px solid ${C.border}`, cursor:'pointer' }}>
                <span style={{ width:6, height:6, borderRadius:'50%', background:r.col, flexShrink:0 }}/>
                <span style={{ fontSize:9, color:r.id===selectedId?C.textPrimary:C.textSecondary, flex:1, fontFamily:"'IBM Plex Mono',monospace" }}>{r.location}</span>
                <span style={{ fontSize:8, color:r.col, fontFamily:"'IBM Plex Mono',monospace", fontWeight:700 }}>{r.lbl}</span>
              </div>
            ))}
          </div>
        </Panel>

        {/* MAIN: current risk and prediction horizon */}
        <Panel style={{ display:'flex', flexDirection:'column', gap:0 }}>
          <div style={{ borderLeft:`3px solid ${selectedCol}`, background:`${fade(selectedCol,'08')}`, padding:'10px 14px', marginBottom:18, display:'flex', alignItems:'center', justifyContent:'space-between' }}>
            <div>
              <div style={{ fontSize:8, color:C.textSecondary, letterSpacing:'0.1em', marginBottom:4, fontFamily:"'IBM Plex Mono',monospace" }}>CURRENT RISK CLASS</div>
              <div style={{ fontSize:18, fontWeight:700, color:selectedCol, letterSpacing:'0.06em', fontFamily:"'IBM Plex Mono',monospace" }}>{selectedTag}</div>
            </div>
            <div style={{ textAlign:'right' }}>
              <div style={{ fontSize:8, color:C.textSecondary, marginBottom:2 }}>SCORE</div>
              <div style={{ fontSize:28, fontWeight:800, color:selectedCol, fontFamily:"'IBM Plex Mono',monospace", lineHeight:1 }}>{selectedLive?.current?.score??'—'}</div>
            </div>
          </div>
          <PanelHeader label="PREDICTION HORIZON"/>
          {selectedHasGnss
            ? <PredictionHorizonChart horizons={horizons} riskClass={selectedRisk ?? 'LOW'}/>
            : <div style={{ fontSize:10, color:C.textSecondary, lineHeight:1.6, padding:'8px 0' }}>{selectedLive ? 'Awaiting live GNSS data. The prediction horizon needs ground movement readings; the weather risk above is the current verdict.' : 'Loading…'}</div>}
          {predData&&!predData.awaitingGnss&&(
            <div style={{ marginTop:16 }}>
              <div style={{ fontSize:8, color:C.textSecondary, letterSpacing:'0.1em', marginBottom:8, fontFamily:"'IBM Plex Mono',monospace" }}>30-DAY REGRESSION TREND</div>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:6 }}>
                {[
                  { label:'TREND', val:predData.regression?.trend??'—', color:predData.regression?.trend==='Accelerating'?C.critical:predData.regression?.trend==='Decelerating'?C.normal:C.watch },
                  { label:'SLOPE', val:`${(predData.regression?.slope??0)>0?'+':''}${predData.regression?.slope} mm/d²`, color:C.textPrimary },
                  { label:'R²',    val:predData.regression?.r2??'—', color:(predData.regression?.r2??0)>0.7?C.normal:(predData.regression?.r2??0)>0.4?C.watch:C.critical },
                  { label:'PEAK',  val:predData.summary?.peakScore?`${predData.summary.peakScore} @ d+${predData.summary.peakDay}`:'—', color:C.textPrimary },
                ].map(item=>(
                  <div key={item.label} style={{ background:C.surfaceDeep, padding:'8px 10px', border:`1px solid ${C.border}` }}>
                    <div style={{ fontSize:8, color:C.textSecondary, letterSpacing:'0.08em', marginBottom:3, fontFamily:"'IBM Plex Mono',monospace" }}>{item.label}</div>
                    <div style={{ fontSize:11, fontWeight:700, color:item.color, fontFamily:"'IBM Plex Mono',monospace" }}>{item.val}</div>
                  </div>
                ))}
              </div>
              {predData.ai?.narrative&&(
                <div style={{ marginTop:10, background:C.surfaceDeep, border:`1px solid ${C.border}`, padding:'10px 12px' }}>
                  <div style={{ fontSize:8, color:C.textSecondary, letterSpacing:'0.08em', marginBottom:6, fontFamily:"'IBM Plex Mono',monospace" }}>30-DAY NARRATIVE</div>
                  <div style={{ fontSize:10, color:C.textSecondary, lineHeight:1.6 }}>{predData.ai.narrative}</div>
                </div>
              )}
            </div>
          )}
          <button onClick={()=>router.push(`/station/${selectedId}`)} style={{ marginTop:12, display:'flex', alignItems:'center', justifyContent:'center', gap:5, background:C.surfaceElevated, color:C.accent, border:`1px solid ${C.border}`, padding:'8px 0', fontSize:9, fontWeight:700, cursor:'pointer', letterSpacing:'0.1em', fontFamily:"'IBM Plex Mono',monospace" }}>
            VIEW SITE DETAIL <ChevronRight size={11}/>
          </button>
          <button onClick={()=>router.push('/simulate')} style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:5, background:'none', border:`1px solid ${C.border}`, padding:'8px 0', fontSize:9, color:C.textSecondary, cursor:'pointer', letterSpacing:'0.1em', fontFamily:"'IBM Plex Mono',monospace", marginTop:12 }}>
            <Activity size={10}/> SCENARIO SIMULATOR
          </button>
        </Panel>
      </div>

      <style>{`
        @keyframes spin { to{transform:rotate(360deg)} }
        ::-webkit-scrollbar { width:3px }
        ::-webkit-scrollbar-track { background:${C.surfaceDeep} }
        ::-webkit-scrollbar-thumb { background:${C.surfaceElevated} }
      `}</style>
    </div>
  )
}