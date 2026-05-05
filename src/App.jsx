import { useState, useRef, useCallback, useEffect, useMemo } from "react";

/* ════════════════════════════════════════════════════════════════
   QUESTION DESIGN LAB
   Spec convergence tool for Lesson Forge.
   Pipeline: drop reference material → extract → group by type →
   evaluate (5 per round, pass/fail+reason) → refine prompt → lock → export spec.
   Renderers below are pasted VERBATIM from Lesson Forge develop@src/App.jsx.
   When Lesson Forge renderers change, manually re-sync this section.
   ════════════════════════════════════════════════════════════════ */

/* ── Brand (verbatim from Lesson Forge) ── */
const C = {
  green:"#5CB89B", greenDk:"#3D9A7E", greenLt:"#EDF7F3", greenMd:"#A3D9C6",
  black:"#1E293B", white:"#FFFFFF", cream:"#FAF6F0",
  purple:"#7C3AED", purpleLt:"#F5F3FF", purpleMd:"#DDD6FE",
  orange:"#D97706", orangeLt:"#FFFBEB", orangeMd:"#FDE68A",
  red:"#DC2626", redLt:"#FEF2F2", redMd:"#FCA5A5",
  slate:"#64748B", slateLt:"#F1F5F9", slateXlt:"#F8FAFC",
};
const SERIF = "'Newsreader',serif";
const SANS  = "'Libre Franklin',sans-serif";
const MONO  = "'DM Mono',monospace";
const FONTS = "https://fonts.googleapis.com/css2?family=Newsreader:ital,wght@0,400;0,600;0,700;1,400&family=Libre+Franklin:wght@400;500;600;700&family=DM+Mono:wght@400;500&family=STIX+Two+Text:ital,wght@0,400;0,700;1,400;1,700&display=swap";
const BP = { background:`linear-gradient(135deg,${C.green},${C.greenDk})`, color:"#fff", border:"none", padding:"11px 24px", fontSize:"14px", fontWeight:700, cursor:"pointer", fontFamily:SANS };
const BS = { background:"#fff", color:C.slate, border:"1.5px solid #E2E8F0", padding:"10px 20px", fontSize:"14px", fontWeight:600, cursor:"pointer", fontFamily:SANS };
const BO = { background:`linear-gradient(135deg,${C.orange},#B45309)`, color:"#fff", border:"none", padding:"11px 24px", fontSize:"14px", fontWeight:700, cursor:"pointer", fontFamily:SANS };

/* ═══════════════════════════════════════════
   CORE — SCHEMA  (verbatim)
═══════════════════════════════════════════ */
const QUESTION_TYPES = ["mcq","short_answer","diagram","table","graph","classify"];
const TYPE_META = {
  mcq:          { label:"Multiple Choice", icon:"🔘" },
  short_answer: { label:"Short Answer",    icon:"✏️"  },
  diagram:      { label:"Diagram",         icon:"📐" },
  table:        { label:"Table",           icon:"📊" },
  graph:        { label:"Graph",           icon:"📈" },
  classify:     { label:"Classify",        icon:"🏷️"  },
};

/* ═══════════════════════════════════════════
   CORE — MATH RENDERING  (verbatim)
═══════════════════════════════════════════ */
const MATH_FONT = "'STIX Two Text',Georgia,'Times New Roman',serif";
const MATH_SIZE = "16px";
const MATH_FUNCTIONS = new Set(['sin','cos','tan','sec','csc','cot','log','ln','exp','lim','max','min','inf','abs','mod','div','gcd','lcm','det']);
const ENGLISH_WORDS = new Set(["find","solve","show","given","hence","write","state","prove","using","where","when","then","with","from","into","over","that","this","each","both","left","right","true","false","note","case","let","the","and","for","not","but","any","all","use","add","sub","see","set","put","get","out","one","two","six","ten","per","check","expand","collect","simplify","divide","multiply","subtract"]);

function renderLetters(tok, key) {
  const lower = tok.toLowerCase();
  if (MATH_FUNCTIONS.has(lower) || ENGLISH_WORDS.has(lower) || tok.length > 4)
    return <span key={key} style={{fontFamily:MATH_FONT,fontSize:MATH_SIZE,fontStyle:"normal"}}>{tok}</span>;
  return <span key={key} style={{fontFamily:MATH_FONT,fontStyle:"italic",fontSize:MATH_SIZE,fontWeight:400}}>{tok}</span>;
}
function renderMathText(s, key) {
  if (!s) return null;
  const tokens = s.match(/[a-zA-Z]+|[^a-zA-Z]+/g) || [s];
  return <span key={key} style={{fontFamily:MATH_FONT,fontSize:MATH_SIZE,lineHeight:1.6,fontStyle:"normal"}}>
    {tokens.map((tok,ti) => /^[a-zA-Z]+$/.test(tok) ? renderLetters(tok,ti) : <span key={ti} style={{fontFamily:MATH_FONT,fontStyle:"normal"}}>{tok}</span>)}
  </span>;
}
function MathFrac({ num, den }) {
  const p = { display:"block", textAlign:"center", fontFamily:MATH_FONT, fontSize:MATH_SIZE, lineHeight:1.2, padding:"0 4px" };
  return <span style={{display:"inline-flex",flexDirection:"column",alignItems:"center",verticalAlign:"middle",margin:"0 2px",gap:0}}>
    <span style={{...p,borderBottom:"1px solid "+C.black,paddingBottom:"1px"}}>{renderMathText(num,"num")}</span>
    <span style={{...p,paddingTop:"1px"}}>{renderMathText(den,"den")}</span>
  </span>;
}
function MathExpr({ text }) {
  if (!text) return null;
  const str = String(text);
  const wd = str.replace(/([^\s÷(]+|\([^)]+\))\s*÷\s*(\([^)]+\)|[^\s÷]+)/g, (_,n,d) => `${n.trim()}/${d.trim()}`);
  const fracRe = /(\([^)]+\)|[\w−\-]+)\s*\/\s*(\([^)]+\)|[\w−\-]+)/g;
  const segs = []; let last=0, m; fracRe.lastIndex=0;
  while ((m = fracRe.exec(wd)) !== null) {
    const num=m[1].replace(/^\(|\)$/g,''), den=m[2].replace(/^\(|\)$/g,'');
    if (num.trim()==='d' && /^d[a-zA-Z]/.test(den.trim())) continue;
    if (m.index>last) segs.push({type:'text',val:wd.slice(last,m.index)});
    segs.push({type:'frac',num,den});
    last = m.index+m[0].length;
  }
  if (last<wd.length) segs.push({type:'text',val:wd.slice(last)});
  return <span style={{display:'inline-flex',alignItems:'center',flexWrap:'wrap',verticalAlign:'middle'}}>
    {segs.map((seg,si) => seg.type==='frac' ? <MathFrac key={si} num={seg.num} den={seg.den}/> : renderMathText(seg.val,si))}
  </span>;
}
function NumberLine({ nl }) {
  if (!nl) return null;
  const val=nl.value??0, dir=nl.direction||(nl.right?"right":"left"), open=nl.open!==false&&!nl.closed;
  const rW=nl.range||8, min=nl.min??(val-rW/2), max=nl.max??(val+rW/2);
  const W=320,H=48,PL=24,PR=24,plotW=W-PL-PR,toX=v=>PL+(v-min)/(max-min)*plotW,cx=toX(val);
  const ticks=[];
  for (let i=Math.ceil(min);i<=Math.floor(max);i++) {
    const tx=toX(i);
    ticks.push(<g key={i}><line x1={tx} y1={H/2-5} x2={tx} y2={H/2+5} stroke="#94A3B8" strokeWidth="1"/><text x={tx} y={H/2+16} textAnchor="middle" fontSize="9" fill="#94A3B8" fontFamily="sans-serif">{i}</text></g>);
  }
  const al=10; let lp,ah;
  if (dir==="right") { const ex=Math.min(W-PR+8,W-4); lp=`M${cx},${H/2} L${ex},${H/2}`; ah=`M${ex},${H/2} L${ex-al},${H/2-5} L${ex-al},${H/2+5} Z`; }
  else { const ex=Math.max(PL-8,4); lp=`M${cx},${H/2} L${ex},${H/2}`; ah=`M${ex},${H/2} L${ex+al},${H/2-5} L${ex+al},${H/2+5} Z`; }
  return <svg width={W} height={H} style={{display:"block",margin:"6px 0",overflow:"visible"}}>
    <line x1={PL} y1={H/2} x2={W-PR} y2={H/2} stroke="#CBD5E1" strokeWidth="1.5"/>
    <path d={lp} stroke={C.green} strokeWidth="2.5" fill="none"/>
    <path d={ah} fill={C.green}/>
    <circle cx={cx} cy={H/2} r={6} fill={open?"white":C.green} stroke={C.green} strokeWidth="2"/>
    {ticks}
    <text x={cx} y={H/2-12} textAnchor="middle" fontSize="10" fontWeight="700" fill={C.greenDk} fontFamily="sans-serif">{val}</text>
  </svg>;
}

/* ═══════════════════════════════════════════
   CORE — UI PRIMITIVES  (verbatim)
═══════════════════════════════════════════ */
function Instruction({ text, worksheet }) {
  return <p style={{fontFamily:SERIF,fontSize:worksheet?"16px":"15px",color:C.black,lineHeight:1.65,margin:"0 0 10px"}}>{text}</p>;
}
function PartLabel({ label }) {
  return <span style={{fontWeight:700,color:C.green,fontFamily:SERIF,fontSize:"15px",minWidth:"24px",flexShrink:0}}>{label})</span>;
}
function WorkArea({ worksheet }) {
  if (worksheet) return null;
  return <div style={{border:"1.5px dashed #CBD5E1",background:"#FAFAFA",height:"80px",margin:"8px 0 4px"}}/>;
}
function WorkedAnswer({ resp }) {
  if (!resp) return null;
  const nl = resp.number_line || null;
  const block = () => {
    if (Array.isArray(resp.steps) && resp.steps.length > 0) {
      return <div style={{display:"flex",flexDirection:"column",gap:"2px"}}>
        {resp.steps.map((step,si) => {
          const ci=step.indexOf(":"), hc=ci>0&&ci<step.length-1;
          const ln=hc?step.slice(0,ci).trim():null, rm=hc?step.slice(ci+1).trim():step.trim();
          const ai=rm.indexOf("←"), mp=ai>0?rm.slice(0,ai).trim():rm, ap=ai>0?rm.slice(ai).trim():null;
          return <div key={si} style={{display:"grid",gridTemplateColumns:"20px minmax(0,1fr) minmax(0,1.6fr) auto",gap:"2px 10px",alignItems:"start",padding:"4px 0",borderBottom:`1px solid ${C.greenLt}`}}>
            <span style={{fontFamily:MONO,fontSize:"10px",fontWeight:700,color:C.greenDk,textAlign:"right"}}>{si+1}.</span>
            <span style={{fontFamily:SANS,fontSize:"12px",color:C.slate,fontStyle:"italic",lineHeight:1.5}}>{ln||""}</span>
            <span style={{fontSize:"14px",fontWeight:700,lineHeight:1.5}}><MathExpr text={mp}/></span>
            {ap&&<span style={{fontFamily:SANS,fontSize:"11px",fontWeight:700,color:C.orange,background:C.orangeLt,padding:"1px 7px",border:`1px solid ${C.orangeMd}`,whiteSpace:"nowrap"}}>{ap}</span>}
          </div>;
        })}
        {resp.final&&<div style={{marginTop:"8px",paddingTop:"6px",borderTop:`2px solid ${C.green}`,fontSize:"14px",fontWeight:700,color:C.greenDk,padding:"6px 10px",display:"inline-block"}}><MathExpr text={resp.final}/></div>}
      </div>;
    }
    const lines=(resp.text||"").split("\n").filter(l=>l.trim());
    if (!lines.length) return null;
    if (lines.length===1) return <div style={{fontFamily:SERIF,fontSize:"14px",lineHeight:1.6}}>{resp.text}</div>;
    return <div style={{display:"flex",flexDirection:"column",gap:"4px"}}>{lines.map((line,li)=><div key={li} style={{fontSize:"14px",lineHeight:1.6}}><MathExpr text={line}/></div>)}</div>;
  };
  return <div style={{background:C.greenLt,borderLeft:`3px solid ${C.green}`,padding:"10px 14px",display:"flex",flexDirection:"column",gap:"6px"}}>{block()}{nl&&<NumberLine nl={nl}/>}</div>;
}

/* ═══════════════════════════════════════════
   DOMAIN — GEOMETRY  (verbatim)
═══════════════════════════════════════════ */
function GeometryDiagram({ data }) {
  if (!data||typeof data!=="object") return null;
  if (Array.isArray(data.diagrams)&&data.diagrams.length>0) return (
    <div style={{display:"flex",alignItems:"flex-end",gap:"40px",flexWrap:"wrap",margin:"8px 0",padding:"8px 12px 16px",overflow:"visible"}}>
      {data.diagrams.map((d,di)=><div key={di} style={{overflow:"visible",padding:"0 8px 8px 8px"}}>
        {d.label&&<div style={{textAlign:"center",fontSize:"11px",fontWeight:700,color:C.greenDk,fontFamily:MONO,marginBottom:"4px"}}>{d.label}</div>}
        <GeometryDiagram data={d}/>
      </div>)}
    </div>
  );
  const sd={...data,shapes:(data.shapes||[]).filter(Boolean),angles:(data.angles||[]).filter(Boolean),points:(data.points||[]).filter(Boolean),labels:(data.labels||[]).filter(Boolean),construction_lines:(data.construction_lines||[]).filter(Boolean)};
  const W=sd.width||320,H=sd.height||280,GS=sd.grid_size||30,grid=sd.grid||"none",G=C.green,GDK=C.greenDk,GMD=C.greenMd;
  const d2r=d=>d*Math.PI/180;
  function rPP(sides,cx,cy,r,rot=0){return Array.from({length:sides},(_,i)=>{const a=d2r(rot+i*360/sides-90);return[+(cx+r*Math.cos(a)).toFixed(2),+(cy+r*Math.sin(a)).toFixed(2)];});}
  function pPath(pts,close=true){return pts.map((p,i)=>{const px=Array.isArray(p)?p[0]:p.x,py=Array.isArray(p)?p[1]:p.y;return(i===0?"M":"L")+px+","+py;}).join(" ")+(close?" Z":"");}
  function arcMP(cx,cy,r,f,t){const x1=+(cx+r*Math.cos(d2r(f))).toFixed(2),y1=+(cy+r*Math.sin(d2r(f))).toFixed(2),x2=+(cx+r*Math.cos(d2r(t))).toFixed(2),y2=+(cy+r*Math.sin(d2r(t))).toFixed(2),lg=Math.abs(t-f)>180?1:0;return`M${x1},${y1} A${r},${r} 0 ${lg},1 ${x2},${y2}`;}
  function arcMid(cx,cy,r,f,t){const m=(f+t)/2;return[+(cx+r*Math.cos(d2r(m))).toFixed(2),+(cy+r*Math.sin(d2r(m))).toFixed(2)];}
  function HT({x,y,text,size=11,bold=false,color,anchor="middle",baseline="central"}){const st={fontSize:size,textAnchor:anchor,dominantBaseline:baseline,fontFamily:"Libre Franklin,Arial,sans-serif",fontWeight:bold?"700":"400"};return<g><text {...st} x={x} y={y} fill="white" stroke="white" strokeWidth="3" strokeLinejoin="round">{text}</text><text {...st} x={x} y={y} fill={color||G}>{text}</text></g>;}
  const gridLines=[];
  if (grid==="square"){for(let x=0;x<=W;x+=GS)gridLines.push(<line key={"gx"+x} x1={x} y1={0} x2={x} y2={H} stroke={GMD} strokeWidth="0.5" opacity="0.5"/>);for(let y=0;y<=H;y+=GS)gridLines.push(<line key={"gy"+y} x1={0} y1={y} x2={W} y2={y} stroke={GMD} strokeWidth="0.5" opacity="0.5"/>);}
  else if (grid==="iso"){const step=GS;for(let i=-H;i<=W+H;i+=step){gridLines.push(<line key={"il"+i} x1={i} y1={0} x2={i+H} y2={H} stroke={GMD} strokeWidth="0.4" opacity="0.4"/>);gridLines.push(<line key={"ir"+i} x1={i} y1={0} x2={i-H} y2={H} stroke={GMD} strokeWidth="0.4" opacity="0.4"/>);}for(let y=0;y<=H;y+=step*Math.sin(d2r(60)))gridLines.push(<line key={"ih"+y} x1={0} y1={y} x2={W} y2={y} stroke={GMD} strokeWidth="0.4" opacity="0.4"/>);}
  const consE=sd.construction_lines.map((l,i)=><line key={"cl"+i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke={GDK} strokeWidth="1" strokeDasharray="6,4" opacity="0.6"/>);
  const shapeE=sd.shapes.flatMap((s,si)=>{const el=[];
    if(s.shape==="regular_polygon"){const pts=rPP(s.sides,s.cx,s.cy,s.radius,s.rotation_deg||0),d=pPath(pts);el.push(<path key={"sp"+si} d={d} fill={s.fill===false?"none":`${G}22`} stroke={s.stroke_dash?GDK:G} strokeWidth={s.stroke_width||2} strokeDasharray={s.stroke_dash?"8,4":undefined} strokeLinejoin="round"/>);if(s.side_label){const p0=pts[0],p1=pts[1],mx=(p0[0]+p1[0])/2,my=(p0[1]+p1[1])/2,nx=-(p1[1]-p0[1]),ny=(p1[0]-p0[0]),nl=Math.sqrt(nx*nx+ny*ny)||1;el.push(<HT key={"sl"+si} x={mx+nx/nl*14} y={my+ny/nl*14} text={s.side_label} size={10} color={C.black}/>);}if(s.angle_label)el.push(<HT key={"al"+si} x={s.cx} y={s.cy-(s.radius?s.radius*0.25:15)} text={s.angle_label} size={11} bold color={C.black}/>);if(s.label_inside)el.push(<HT key={"li"+si} x={s.cx} y={s.cy+(s.label_inside_offset||0)} text={s.label_inside} size={10} color={GDK}/>);}
    else if(s.shape==="polygon")el.push(<path key={"sp"+si} d={pPath(s.points,s.closed!==false)} fill={s.fill===false?"none":`${G}22`} stroke={s.stroke_dash?GDK:G} strokeWidth={s.stroke_width||2} strokeDasharray={s.stroke_dash?"8,4":undefined} strokeLinejoin="round"/>);
    else if(s.shape==="line"){el.push(<line key={"sl"+si} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={G} strokeWidth={s.stroke_width||2} strokeDasharray={s.dash?"6,3":undefined} markerEnd={s.arrow?"url(#arr)":undefined}/>);if(s.label){const mx=(s.x1+s.x2)/2,my=(s.y1+s.y2)/2;el.push(<HT key={"ll"+si} x={mx+(s.label_offset_x||0)} y={my+(s.label_offset_y||-10)} text={s.label} size={10} color={C.black}/>);}}
    else if(s.shape==="circle")el.push(<circle key={"sc"+si} cx={s.cx} cy={s.cy} r={s.r} fill={s.fill===false?"none":`${G}15`} stroke={G} strokeWidth={s.stroke_width||2}/>);
    else if(s.shape==="semicircle"){const rot=s.rotation_deg||0,rad=d2r(rot),cos=Math.cos(rad),sin2=Math.sin(rad),x1=+(s.cx-s.r*cos).toFixed(2),y1=+(s.cy-s.r*sin2).toFixed(2),x2=+(s.cx+s.r*cos).toFixed(2),y2=+(s.cy+s.r*sin2).toFixed(2);el.push(<path key={"ss"+si} d={`M${x1},${y1} A${s.r},${s.r} 0 0,1 ${x2},${y2} Z`} fill={s.fill===false?"none":`${G}15`} stroke={G} strokeWidth={s.stroke_width||2}/>);}
    else if(s.shape==="arc_shape"){const r=s.r||50,x1=+(s.cx+r*Math.cos(d2r(s.from_deg||0))).toFixed(2),y1=+(s.cy+r*Math.sin(d2r(s.from_deg||0))).toFixed(2),x2=+(s.cx+r*Math.cos(d2r(s.to_deg||180))).toFixed(2),y2=+(s.cy+r*Math.sin(d2r(s.to_deg||180))).toFixed(2),lg=Math.abs((s.to_deg||180)-(s.from_deg||0))>180?1:0;el.push(<path key={"sa"+si} d={s.closed?`M${x1},${y1} A${r},${r} 0 ${lg},1 ${x2},${y2} Z`:`M${x1},${y1} A${r},${r} 0 ${lg},1 ${x2},${y2}`} fill={s.closed?(s.fill===false?"none":`${G}15`):"none"} stroke={G} strokeWidth={s.stroke_width||2}/>);}
    return el;
  });
  const angleE=sd.angles.flatMap((a,ai)=>{const r=a.radius||28,el=[<path key={"aa"+ai} d={arcMP(a.cx,a.cy,r,a.from_deg,a.to_deg)} fill="none" stroke={G} strokeWidth="1.8"/>];if(a.double)el.push(<path key={"aa2"+ai} d={arcMP(a.cx,a.cy,r+6,a.from_deg,a.to_deg)} fill="none" stroke={G} strokeWidth="1.8"/>);if(a.label){const lr=r+(a.double?24:20),[lx,ly]=arcMid(a.cx,a.cy,lr,a.from_deg,a.to_deg);el.push(<HT key={"al"+ai} x={lx} y={ly} text={a.label} size={11} bold color={C.black}/>);}return el;});
  const ptE=sd.points.map((pt,pi)=>{const offs={above:[0,-14],below:[0,14],left:[-14,0],right:[14,0]},[ox,oy]=offs[pt.label_pos||"above"]||[0,-14];return<g key={"pt"+pi}><circle cx={pt.x} cy={pt.y} r={3.5} fill={GDK} stroke="white" strokeWidth="1.5"/>{pt.label&&<HT x={pt.x+ox} y={pt.y+oy} text={pt.label} size={11} bold color={GDK}/>}</g>;});
  const lblE=sd.labels.map((l,li)=><HT key={"lb"+li} x={l.x} y={l.y} text={l.text} size={l.size||11} bold={l.bold} color={l.color||C.black} anchor={l.anchor||"middle"}/>);
  return <svg width={W} height={H} viewBox={`-10 -5 ${W+20} ${H+20}`} style={{display:"block",overflow:"visible",maxWidth:"100%",margin:"8px 0"}}>
    <defs><marker id="arr" markerWidth="7" markerHeight="5" refX="6" refY="2.5" orient="auto"><path d="M0,0 L7,2.5 L0,5" fill={G}/></marker></defs>
    <rect width={W} height={H} fill="#FEFFFE"/>
    {gridLines}{consE}{shapeE}{angleE}{ptE}{lblE}
  </svg>;
}

function CTTriangleDiagram({item}){
  if(!item||!item.triangles||!item.triangles.length)return null;
  const GAP=50,G=C.green;
  const dist=(a,b)=>Math.sqrt((a.x-b.x)**2+(a.y-b.y)**2);
  const cen=v=>({x:v.reduce((s,p)=>s+p.x,0)/v.length,y:v.reduce((s,p)=>s+p.y,0)/v.length});
  const d2r=d=>d*Math.PI/180;
  const pn=s=>{if(!s)return null;const n=parseFloat(String(s).replace(/[°cms\s]/g,""));return isNaN(n)?null:n;};
  function eN(p1,p2,c){let bx=(p2.y-p1.y),by=-(p2.x-p1.x);const l=Math.sqrt(bx*bx+by*by)||1;bx/=l;by/=l;if((c.x-p1.x)*bx+(c.y-p1.y)*by>0){bx=-bx;by=-by;}return[bx,by];}
  function aP(v,pv,nx,r){const a1=Math.atan2(pv.y-v.y,pv.x-v.x),a2=Math.atan2(nx.y-v.y,nx.x-v.x);const x1=(v.x+r*Math.cos(a1)).toFixed(2),y1=(v.y+r*Math.sin(a1)).toFixed(2),x2=(v.x+r*Math.cos(a2)).toFixed(2),y2=(v.y+r*Math.sin(a2)).toFixed(2);let d=a2-a1;while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;return"M"+x1+","+y1+" A"+r+","+r+" 0 "+(Math.abs(d)>Math.PI?1:0)+","+(d>0?1:0)+" "+x2+","+y2;}
  function HT({x,y,text,fill,size,bold,anchor}){const c={x,y,fontSize:size||11,textAnchor:anchor||"middle",dominantBaseline:"central",fontFamily:"Libre Franklin,Arial,sans-serif",fontWeight:bold?"700":"400"};return<g><text {...c} fill="white" stroke="white" strokeWidth="4" strokeLinejoin="round">{text}</text><text {...c} fill={fill||G}>{text}</text></g>;}
  function buildC(tri){const al=tri.angle_labels||[],sl=tri.side_labels||[],mk=tri.marks||{};const aM={};al.forEach(a=>{const v=pn(a.text);if(v!==null)aM[a.at]=v;});(mk.angles||[]).forEach(m=>{if(m.type==="right_angle")aM[m.at]=90;});const sM={};sl.forEach(s=>{const v=pn(s.text);if(v!==null)sM[s.from+"-"+s.to]=v;});const gS=(a,b)=>sM[a+"-"+b]||sM[b+"-"+a]||null;const s01=gS(0,1),s12=gS(1,2),s02=gS(0,2);if(s01&&s12&&s02&&Object.keys(aM).length<2){const c0=(s01*s01+s02*s02-s12*s12)/(2*s01*s02),c1=(s01*s01+s12*s12-s02*s02)/(2*s01*s12),c2=(s12*s12+s02*s02-s01*s01)/(2*s12*s02);if(!aM[0])aM[0]=Math.acos(Math.max(-1,Math.min(1,c0)))*180/Math.PI;if(!aM[1])aM[1]=Math.acos(Math.max(-1,Math.min(1,c1)))*180/Math.PI;if(!aM[2])aM[2]=Math.acos(Math.max(-1,Math.min(1,c2)))*180/Math.PI;}const kn=Object.keys(aM).map(Number);if(kn.length===2){const m=[0,1,2].find(i=>!kn.includes(i));aM[m]=180-aM[kn[0]]-aM[kn[1]];}const A0=aM[0],A1=aM[1],A2=aM[2];if(A0==null||A1==null||A2==null||Math.abs(A0+A1+A2-180)>5)return null;let b=s01||(s02?s02*Math.sin(d2r(A2))/Math.sin(d2r(A1)):(s12?s12*Math.sin(d2r(A2))/Math.sin(d2r(A0)):80));const sa=s02||b*Math.sin(d2r(A1))/Math.sin(d2r(A2));return[{x:0,y:0},{x:b,y:0},{x:sa*Math.cos(d2r(A0)),y:-sa*Math.sin(d2r(A0))}];}
  let cRaw=null;for(const tri of item.triangles){cRaw=buildC(tri);if(cRaw)break;}if(!cRaw&&item.triangles[0]?.vertices)cRaw=item.triangles[0].vertices;if(!cRaw)return null;
  const tA=v=>Math.abs((v[1].x-v[0].x)*(v[2].y-v[0].y)-(v[2].x-v[0].x)*(v[1].y-v[0].y))/2,lS=v=>Math.max(dist(v[0],v[1]),dist(v[1],v[2]),dist(v[2],v[0]))||1,isDeg=v=>!v||v.length<3||tA(v)/lS(v)<0.15;
  if(isDeg(cRaw)){cRaw=null;for(const tri of item.triangles){if(tri.vertices&&!isDeg(tri.vertices)){cRaw=tri.vertices;break;}}if(!cRaw)return null;}
  const mxS=Math.max(dist(cRaw[0],cRaw[1]),dist(cRaw[1],cRaw[2]),dist(cRaw[2],cRaw[0]))||1,cR2=cen(cRaw),uV=cRaw.map(v=>({x:(v.x-cR2.x)/mxS,y:(v.y-cR2.y)/mxS}));
  const LM=30,MIN_S=90,MAX_S=200,TW=260-2*LM,TH=200-2*LM;
  function aTx(v,t){if(!t||t==="none")return v;if(t==="flip_h")return v.map(p=>({x:-p.x,y:p.y}));if(t==="flip_v")return v.map(p=>({x:p.x,y:-p.y}));if(t==="rot90")return v.map(p=>({x:p.y,y:-p.x}));if(t==="rot180")return v.map(p=>({x:-p.x,y:-p.y}));if(t==="rot270")return v.map(p=>({x:-p.y,y:p.x}));if(t==="flip_h_rot90")return v.map(p=>({x:p.y,y:p.x}));return v;}
  function bb(v){const xs=v.map(p=>p.x),ys=v.map(p=>p.y);return{x0:Math.min(...xs),x1:Math.max(...xs),y0:Math.min(...ys),y1:Math.max(...ys),w:(Math.max(...xs)-Math.min(...xs))||1,h:(Math.max(...ys)-Math.min(...ys))||1};}
  const tVs=item.triangles.map(tri=>aTx(uV,tri.transform||"none")),bxs=tVs.map(bb);
  const sS=Math.min(MAX_S,Math.max(MIN_S,Math.min(...bxs.flatMap(b=>[TW/b.w,TH/b.h])))),cWs=bxs.map(b=>Math.ceil(b.w*sS+2*LM+10)),sH=Math.ceil(Math.max(...bxs.map(b=>b.h*sS))+2*LM+10);
  function pCell(ox,tv,box){const cw=Math.ceil(box.w*sS+2*LM+10),ox2=ox+(cw-box.w*sS)/2-box.x0*sS,oy=(sH-box.h*sS)/2-box.y0*sS;return tv.map(v=>({x:+(v.x*sS+ox2).toFixed(2),y:+(v.y*sS+oy).toFixed(2)}));}
  const svgW=cWs.reduce((s,w)=>s+w,0)+(item.triangles.length-1)*GAP,svgH=sH;
  const cells=item.triangles.map((tri,ti)=>{
    const ox=cWs.slice(0,ti).reduce((s,w)=>s+w+GAP,0),vs=pCell(ox,tVs[ti],bxs[ti]),cn=cen(vs),nv=vs.length,pts=vs.map(v=>v.x+","+v.y).join(" "),mk=tri.marks||{},sp=Math.max(...vs.map(v=>dist(v,cn))),AR=Math.max(12,Math.min(20,sp*0.20)),ss=Math.min(dist(vs[0],vs[1]),dist(vs[1],vs[2]),dist(vs[2],vs[0])),RA=Math.max(8,Math.min(13,ss*0.13));
    const ticks=(mk.sides||[]).flatMap((m,mi)=>{const p1=vs[m.from],p2=vs[m.to],mx=(p1.x+p2.x)/2,my=(p1.y+p2.y)/2,le=dist(p1,p2)||1,ex=(p2.x-p1.x)/le,ey=(p2.y-p1.y)/le,nx=-ey,ny=ex,TL=6,SP=4,n=m.ticks||1;return Array.from({length:n},(_,k)=>{const sh=(k-(n-1)/2)*SP,cx2=mx+ex*sh,cy2=my+ey*sh;return<line key={mi+"_"+k} x1={(cx2+nx*TL).toFixed(2)} y1={(cy2+ny*TL).toFixed(2)} x2={(cx2-nx*TL).toFixed(2)} y2={(cy2-ny*TL).toFixed(2)} stroke={G} strokeWidth="1.8" strokeLinecap="round"/>;});});
    const mks=(mk.angles||[]).filter(m=>!m.dot&&m.type!=="dot").map((m,mi)=>{const v=vs[m.at],pv=vs[(m.at+nv-1)%nv],nx=vs[(m.at+1)%nv];if(m.type==="right_angle"){const al=dist(pv,v)||1,bl=dist(nx,v)||1,d1x=(pv.x-v.x)/al,d1y=(pv.y-v.y)/al,d2x=(nx.x-v.x)/bl,d2y=(nx.y-v.y)/bl,p1x=v.x+d1x*RA,p1y=v.y+d1y*RA,p2x=v.x+d2x*RA,p2y=v.y+d2y*RA,pmx=p1x+d2x*RA,pmy=p1y+d2y*RA;return<path key={mi} d={"M"+p1x.toFixed(2)+","+p1y.toFixed(2)+" L"+pmx.toFixed(2)+","+pmy.toFixed(2)+" L"+p2x.toFixed(2)+","+p2y.toFixed(2)} fill="none" stroke={G} strokeWidth="1.5"/>;}return<g key={mi}>{Array.from({length:m.arcs||1},(_,k)=><path key={k} d={aP(v,pv,nx,AR+k*5)} fill="none" stroke={G} strokeWidth="1.4"/>)}</g>;});
    const raS=new Set((mk.angles||[]).filter(m=>m.type==="right_angle").map(m=>m.at));
    const aByV={};(tri.angle_labels||[]).forEach(al=>{if(!aByV[al.at])aByV[al.at]=[];aByV[al.at].push(al.text);});
    const aLbls=Object.entries(aByV).flatMap(([ats,txts])=>{const at=parseInt(ats),v=vs[at],pv=vs[(at+nv-1)%nv],nx=vs[(at+1)%nv],[bx,by]=eN(v,pv,nx),av=((180/Math.PI)*Math.atan2(Math.abs((pv.x-v.x)*(nx.y-v.y)-(pv.y-v.y)*(nx.x-v.x)),(pv.x-v.x)*(nx.x-v.x)+(pv.y-v.y)*(nx.y-v.y)))||90;if(raS.has(at)||Math.round(av)===90)return[];const r=av>100?AR*1.3:AR,ld=r+(av<45?18:14),el=[<path key={"a"+ats} d={aP(v,pv,nx,r)} fill="none" stroke={G} strokeWidth="1.4"/>];txts.forEach((txt,i)=>el.push(<HT key={"l"+ats+"_"+i} x={(v.x+bx*(ld+i*16)).toFixed(2)} y={(v.y+by*(ld+i*16)).toFixed(2)} text={txt} fill={C.black}/>));return el;});
    const sLbls=(tri.side_labels||[]).map((sl,si)=>{const p1=vs[sl.from],p2=vs[sl.to],[nx2,ny2]=eN(p1,p2,cn),mx=(p1.x+p2.x)/2,my=(p1.y+p2.y)/2,ll=(sl.text||"").length,ea=Math.abs(Math.atan2(p2.y-p1.y,p2.x-p1.x)*180/Math.PI),isVert=(ea>70&&ea<110),isHoriz=(ea<20||ea>160),off=28+Math.max(0,(ll-4)*2)+(isVert?8:0)+(isHoriz?4:0);return<HT key={"sl"+si} x={(mx+nx2*off).toFixed(2)} y={(my+ny2*off).toFixed(2)} text={sl.text} fill={C.black}/>;});
    const vLbls=vs.map((v,vi)=>{if(!v.label)return null;const dx=v.x-cn.x,dy=v.y-cn.y,dl=Math.hypot(dx,dy)||1;return<HT key={"vl"+vi} x={(v.x+dx/dl*20).toFixed(2)} y={(v.y+dy/dl*20).toFixed(2)} text={v.label} fill={G} bold/>;});
    return<g key={ti}><polygon points={pts} fill={G+"18"} stroke={G} strokeWidth="2" strokeLinejoin="round"/>{ticks}{mks}{aLbls}{sLbls}{vLbls}</g>;
  });
  return<svg width={svgW} height={svgH} viewBox={"0 0 "+svgW+" "+svgH} style={{display:"block",overflow:"visible",maxWidth:"100%"}}>{cells}</svg>;
}

/* ═══════════════════════════════════════════
   CORE — RENDERER REGISTRY  (verbatim)
═══════════════════════════════════════════ */
const _renderers = {};
function registerRenderer(type, Comp) { _renderers[type] = Comp; }
function getRenderer(type) { return _renderers[type] || ShortAnswerRenderer; }

function DiagramBlock({ diagram }) {
  if (!diagram) return null;
  if (diagram.type==="svg_inline"&&diagram.value) return <div style={{margin:"10px 0",lineHeight:0}} dangerouslySetInnerHTML={{__html:diagram.value}}/>;
  if (diagram.type==="ct_triangle"&&diagram.data) return <CTTriangleDiagram item={diagram.data}/>;
  if (diagram.type==="geometry"&&diagram.data)    return <GeometryDiagram data={diagram.data}/>;
  return null;
}

/* ═══════════════════════════════════════════
   CORE — RENDERERS  (verbatim)
═══════════════════════════════════════════ */
function McqRenderer({ q, isAnswer, worksheet }) {
  const opts=q.content?.options||[], correct=q.answer?.correct;
  return <div>
    <Instruction text={q.instruction} worksheet={worksheet}/>
    <div style={{display:"flex",flexDirection:"column",gap:"6px"}}>
      {opts.map(opt=>{const hit=isAnswer&&opt.key===correct;return<div key={opt.key} style={{display:"flex",alignItems:"flex-start",gap:"10px",padding:"8px 12px",background:hit?C.greenLt:"#FAFAFA",border:`1.5px solid ${hit?C.green:"#E2E8F0"}`}}>
        <span style={{fontWeight:700,color:hit?C.greenDk:C.slate,fontFamily:MONO,fontSize:"13px",minWidth:"20px",flexShrink:0}}>{opt.key}</span>
        <span style={{fontSize:"14px",lineHeight:1.5,flex:1}}><MathExpr text={opt.text}/></span>
        {hit&&<span style={{color:C.greenDk,fontWeight:700,fontSize:"13px",flexShrink:0}}>✓</span>}
      </div>;})}
    </div>
    {isAnswer&&q.answer?.explanation&&<div style={{marginTop:"10px",padding:"9px 13px",background:C.greenLt,borderLeft:`3px solid ${C.green}`,fontSize:"13px",fontFamily:SANS,lineHeight:1.5}}>{q.answer.explanation}</div>}
  </div>;
}

function cleanPrompt(text) { return (text||"").replace(/\s*\([^)]*first[^)]*\)/gi,"").replace(/\s*\[[^\]]*\]/g,"").trim(); }

function ShortAnswerRenderer({ q, isAnswer, worksheet }) {
  const parts=q.content?.parts, responses=q.answer?.responses||[];
  if (!parts||parts.length===0) {
    const resp=responses[0];
    return <div><Instruction text={q.instruction} worksheet={worksheet}/><DiagramBlock diagram={q.content?.diagram}/>{isAnswer&&resp?<WorkedAnswer resp={resp}/>:!isAnswer&&<WorkArea worksheet={worksheet}/>}</div>;
  }
  return <div>
    <Instruction text={q.instruction} worksheet={worksheet}/>
    <DiagramBlock diagram={q.content?.diagram}/>
    <div style={{display:"flex",flexDirection:"column",gap:"8px",marginTop:"8px"}}>
      {parts.map((part,pi)=>{
        const resp=responses.find(r=>r.label===part.label), mainP=cleanPrompt(part.prompt);
        const hint=part.hint||(part.prompt!==mainP?part.prompt.match(/\(([^)]+first[^)]*)\)/i)?.[1]:null);
        return <div key={pi} style={{padding:"10px 0",borderBottom:`1px solid ${C.slateLt}`}}>
          <div style={{display:"flex",alignItems:"baseline",gap:"10px"}}><PartLabel label={part.label}/><MathExpr text={mainP}/></div>
          {hint&&!isAnswer&&<div style={{marginLeft:"32px",fontSize:"12px",color:C.slate,fontFamily:SANS,fontStyle:"italic",marginTop:"2px"}}>Hint: {hint}</div>}
          {isAnswer&&resp?<div style={{marginLeft:"32px",marginTop:"4px"}}><WorkedAnswer resp={resp}/></div>:!isAnswer&&<div style={{marginLeft:"32px"}}><WorkArea worksheet={worksheet}/></div>}
        </div>;
      })}
    </div>
  </div>;
}

function DiagramRenderer({ q, isAnswer, worksheet }) {
  const parts=q.content?.parts, responses=q.answer?.responses||[];
  return <div>
    <Instruction text={q.instruction}/>
    <DiagramBlock diagram={q.content?.diagram}/>
    {parts&&parts.length>0
      ? <div style={{display:"flex",flexDirection:"column",gap:"0",marginTop:"8px"}}>
          {parts.map((part,pi)=>{const resp=responses.find(r=>r.label===part.label);return<div key={pi} style={{padding:"8px 0",borderBottom:`1px solid ${C.slateLt}`}}>
            <div style={{display:"flex",alignItems:"baseline",gap:"10px",marginBottom:isAnswer&&resp?"6px":0}}><PartLabel label={part.label}/><span style={{fontSize:"14px",flex:1,lineHeight:1.5}}><MathExpr text={part.prompt}/></span></div>
            {isAnswer&&resp?<div style={{marginLeft:"32px"}}><WorkedAnswer resp={resp}/></div>:!isAnswer&&<div style={{marginLeft:"32px"}}><WorkArea worksheet={worksheet}/></div>}
          </div>;})}
        </div>
      : isAnswer&&q.answer?.text
        ? <div style={{marginTop:"10px",padding:"10px 14px",background:C.greenLt,borderLeft:`3px solid ${C.green}`,fontFamily:SERIF,fontSize:"14px",lineHeight:1.6}}>{q.answer.text}</div>
        : !isAnswer?<WorkArea worksheet={worksheet}/>:null}
  </div>;
}

function TableRenderer({ q, isAnswer, worksheet }) {
  const cols=q.content?.columns||[], qRows=q.content?.rows||[], aRows=q.answer?.rows||[];
  const display=isAnswer&&aRows.length?aRows:qRows, blanks=new Set();
  qRows.forEach((row,ri)=>row.forEach((cell,ci)=>{if(cell===""||cell===null)blanks.add(ri+"-"+ci);}));
  return <div>
    <Instruction text={q.instruction}/>
    <div style={{overflowX:"auto",marginTop:"8px"}}>
      <table style={{borderCollapse:"collapse",width:"100%",fontFamily:SANS,fontSize:"13px"}}>
        <thead><tr>{cols.map((col,ci)=><th key={ci} style={{padding:"8px 14px",background:C.black,color:"#fff",fontWeight:700,textAlign:"left",border:`1px solid ${C.black}`}}>{col}</th>)}</tr></thead>
        <tbody>{display.map((row,ri)=><tr key={ri} style={{background:ri%2===0?"#fff":C.slateXlt}}>{row.map((cell,ci)=>{const was=blanks.has(ri+"-"+ci);return<td key={ci} style={{padding:"8px 14px",border:"1px solid #E2E8F0",minWidth:"80px",background:isAnswer&&was?C.greenLt:undefined,fontWeight:isAnswer&&was?700:400,color:isAnswer&&was?C.greenDk:C.black}}>{cell?<MathExpr text={cell}/>:(isAnswer?"":"▢")}</td>;})}</tr>)}</tbody>
      </table>
    </div>
  </div>;
}

/* ═══════════════════════════════════════════
   DOMAIN — GRAPH  (verbatim)
═══════════════════════════════════════════ */
function GraphRenderer({ q, isAnswer, worksheet }) {
  const grid=q.content?.grid||{},{xMin=-5,xMax=5,yMin=-5,yMax=5,step=1}=grid;
  const pts=isAnswer?(q.answer?.points||[]):[], rule=q.content?.rule_expression||q.answer?.rule_expression;
  const PAD=32,W=260,H=260,toX=x=>(x-xMin)/(xMax-xMin||1)*(W-PAD*2)+PAD,toY=y=>(yMax-y)/(yMax-yMin||1)*(H-PAD*2)+PAD,curve=[];
  if(isAnswer&&rule){const m=rule.match(/y\s*=\s*(.+)/i);if(m){let expr=m[1].trim().replace(/(\d)x/g,"$1*x").replace(/x\^(\d+)/g,"(Math.pow(x,$1))");for(let xi=xMin;xi<=xMax;xi+=0.1){try{const y=Function("x","Math",`"use strict";return(${expr})`)(xi,Math);if(isFinite(y)&&y>=yMin-1&&y<=yMax+1)curve.push([toX(xi),toY(y)]);}catch(e){}}}}
  const xT=Array.from({length:Math.floor((xMax-xMin)/step)+1},(_,i)=>xMin+i*step),yT=Array.from({length:Math.floor((yMax-yMin)/step)+1},(_,i)=>yMin+i*step);
  return <div>
    <Instruction text={q.instruction} worksheet={worksheet}/>
    {q.content?.task&&<p style={{fontFamily:SERIF,fontSize:"13px",color:C.slate,marginBottom:"8px"}}>{q.content.task}</p>}
    <svg width={W} height={H} style={{display:"block",border:"1px solid #E2E8F0",background:"#FEFEFE"}}>
      {xT.map(x=><line key={"gx"+x} x1={toX(x)} y1={PAD} x2={toX(x)} y2={H-PAD} stroke="#E2E8F0" strokeWidth="0.5"/>)}
      {yT.map(y=><line key={"gy"+y} x1={PAD} y1={toY(y)} x2={W-PAD} y2={toY(y)} stroke="#E2E8F0" strokeWidth="0.5"/>)}
      {yMin<=0&&yMax>=0&&<line x1={PAD} y1={toY(0)} x2={W-PAD} y2={toY(0)} stroke={C.black} strokeWidth="1.5"/>}
      {xMin<=0&&xMax>=0&&<line x1={toX(0)} y1={PAD} x2={toX(0)} y2={H-PAD} stroke={C.black} strokeWidth="1.5"/>}
      {xT.filter(x=>x!==0).map(x=><text key={"tx"+x} x={toX(x)} y={toY(0)+13} fontSize="8" fill={C.slate} textAnchor="middle">{x}</text>)}
      {yT.filter(y=>y!==0).map(y=><text key={"ty"+y} x={toX(0)-6} y={toY(y)+3} fontSize="8" fill={C.slate} textAnchor="end">{y}</text>)}
      {curve.length>1&&<polyline points={curve.map(p=>p.join(",")).join(" ")} fill="none" stroke={C.green} strokeWidth="2"/>}
      {pts.map((pt,pi)=><g key={pi}><circle cx={toX(pt.x)} cy={toY(pt.y)} r={5} fill={C.green} stroke="#fff" strokeWidth="1.5"/>{pt.label&&<text x={toX(pt.x)+8} y={toY(pt.y)-6} fontSize="10" fontWeight="700" fill={C.greenDk}>{pt.label}</text>}</g>)}
      <text x={W-PAD+4} y={toY(0)+4} fontSize="10" fill={C.slate}>x</text>
      <text x={toX(0)+4} y={PAD-4} fontSize="10" fill={C.slate}>y</text>
    </svg>
  </div>;
}

/* ═══════════════════════════════════════════
   DOMAIN — ALGEBRA (classify)  (verbatim)
═══════════════════════════════════════════ */
function ClassifyRenderer({ q, isAnswer, worksheet }) {
  const cats=q.content?.categories||[], items=q.content?.items||[], mapping=q.answer?.mapping||{};
  return <div>
    <Instruction text={q.instruction} worksheet={worksheet}/>
    <DiagramBlock diagram={q.content?.diagram}/>
    {isAnswer
      ? <div style={{display:"flex",gap:"12px",flexWrap:"wrap",marginTop:"8px"}}>
          {cats.map(cat=>{const ci=items.filter(it=>mapping[it]===cat);return<div key={cat} style={{flex:"1 1 140px",border:`1.5px solid ${C.greenMd}`,background:C.greenLt,padding:"10px 14px"}}>
            <div style={{fontWeight:700,fontSize:"11px",color:C.greenDk,fontFamily:SANS,marginBottom:"8px",textTransform:"uppercase",letterSpacing:"0.05em"}}>{cat}</div>
            {ci.map(it=><div key={it} style={{fontSize:"13px",padding:"3px 0",borderBottom:`1px solid ${C.greenMd}`,lineHeight:1.4}}><MathExpr text={it}/></div>)}
          </div>;})}
        </div>
      : <div style={{marginTop:"8px"}}>
          <div style={{display:"flex",gap:"12px",marginBottom:"10px",flexWrap:"wrap"}}>
            {cats.map(cat=><div key={cat} style={{flex:"1 1 140px",border:"1.5px dashed #CBD5E1",background:C.slateXlt,padding:"10px 14px",minHeight:"56px"}}>
              <div style={{fontWeight:700,fontSize:"11px",color:C.slate,fontFamily:SANS,textTransform:"uppercase",letterSpacing:"0.05em"}}>{cat}</div>
            </div>)}
          </div>
          <div style={{display:"flex",flexWrap:"wrap",gap:"6px"}}>
            {items.map(it=><span key={it} style={{padding:"4px 12px",border:"1.5px solid #E2E8F0",background:"white",fontSize:"13px"}}><MathExpr text={it}/></span>)}
          </div>
        </div>}
  </div>;
}

/* Register all domain renderers */
registerRenderer("mcq",          McqRenderer);
registerRenderer("short_answer", ShortAnswerRenderer);
registerRenderer("diagram",      DiagramRenderer);
registerRenderer("table",        TableRenderer);
registerRenderer("graph",        GraphRenderer);
registerRenderer("classify",     ClassifyRenderer);

/* ═══════════════════════════════════════════
   CORE — QUESTION CARD  (verbatim)
═══════════════════════════════════════════ */
function QuestionCard({ q, index, isAnswer, issues, worksheet }) {
  if (!q) return null;
  const meta=TYPE_META[q.type]||{label:"Unknown",icon:"?"}, Renderer=getRenderer(q.type);
  const cardIssues=(!worksheet&&issues||[]).filter(v=>v.field&&v.field.includes(q.id||`Q${index+1}`));
  if (worksheet) return <div style={{background:"white",border:"1.5px solid #E2E8F0",padding:"16px 20px"}}>
    <div style={{display:"flex",alignItems:"center",gap:"10px",marginBottom:"10px",paddingBottom:"8px",borderBottom:`1px solid ${C.slateLt}`}}>
      <span style={{fontFamily:SANS,fontSize:"14px",fontWeight:700,color:C.black,minWidth:"28px",flexShrink:0}}>{index+1}.</span>
      {q.section&&<span style={{fontSize:"10px",color:C.slate,fontFamily:MONO}}>§ {q.section}</span>}
    </div>
    <Renderer q={q} isAnswer={isAnswer} worksheet={worksheet}/>
  </div>;
  return <div style={{background:"white",border:`1.5px solid ${cardIssues.length?C.redMd:"#E2E8F0"}`,padding:"20px 24px"}}>
    <div style={{display:"flex",alignItems:"center",gap:"10px",marginBottom:"12px",paddingBottom:"10px",borderBottom:`1px solid ${C.slateLt}`}}>
      <div style={{width:"28px",height:"28px",background:`linear-gradient(135deg,${C.green},${C.greenDk})`,color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",fontWeight:700,fontSize:"13px",fontFamily:MONO,flexShrink:0}}>{index+1}</div>
      <span style={{fontSize:"10px",fontWeight:700,color:C.green,fontFamily:MONO,letterSpacing:"0.08em",textTransform:"uppercase"}}>{meta.icon} {meta.label}</span>
      {q.section&&<span style={{fontSize:"10px",color:C.slate,fontFamily:MONO,marginLeft:"auto"}}>§ {q.section}</span>}
      {q.meta?.difficulty&&<span style={{fontSize:"9px",fontWeight:700,color:C.slate,fontFamily:MONO,background:C.slateLt,padding:"2px 7px",textTransform:"uppercase"}}>{q.meta.difficulty}</span>}
    </div>
    {cardIssues.map((iss,ii)=><div key={ii} style={{fontSize:"11px",color:C.orange,fontFamily:MONO,background:C.orangeLt,padding:"4px 10px",marginBottom:"8px",border:`1px solid ${C.orangeMd}`}}>⚠ {iss.msg}</div>)}
    <Renderer q={q} isAnswer={isAnswer} worksheet={worksheet}/>
  </div>;
}

/* ════════════════════════════════════════════════════════════════
   ════════ DESIGN LAB — NEW CODE BELOW (not in Lesson Forge) ══════
   ════════════════════════════════════════════════════════════════ */

/* ── Anthropic API key from Vite env ── */
const API_KEY = import.meta.env.VITE_ANTHROPIC_KEY || "";
const MODEL = "claude-sonnet-4-20250514";

/* ── Per-type starter prompts (verbatim from brief) ── */
const STARTER_PROMPTS = {
  mcq: `Generate a multiple choice question with exactly 4 options (A, B, C, D).
One correct answer. Three plausible distractors based on common misconceptions.
Include a one-sentence explanation for the correct answer.
content.options must have key and text fields.
answer.correct must match one of the option keys.
answer.explanation must be present.`,

  short_answer: `Generate a worked solution question with 2-4 parts (a, b, c...).
Each part has a prompt that is a mathematical expression or question.
The answer for each part must include steps[] array where each step
follows the format "Operation label: algebra result".
Each part must have a final field with the boxed answer.
For inequalities include a number_line object on the response.
content.parts must have label and prompt.
answer.responses must have label, steps, and final for each part.`,

  diagram: `Generate a geometry question with a diagram and 1-3 parts.
The diagram must use type "geometry" with a valid data object.
Shapes must be proportional and not degenerate.
Labels must be positioned outside shapes.
Angle arcs must appear at the correct vertices.
Right angles must use a square marker not an arc.
content.diagram.type must be "geometry".
content.diagram.data must have width, height, shapes, and labels.
answer.responses must have label and text for each part.`,

  table: `Generate a table completion question.
Columns must have clear headers.
Some cells must be blank (empty string "") for the student to fill in.
answer.rows must have identical dimensions to content.rows with blanks filled in.
content.columns must be present.
content.rows must have at least 3 rows.
answer.rows must fill in every blank cell.`,

  graph: `Generate a coordinate graph question with a grid and task.
content.grid must have xMin, xMax, yMin, yMax, step.
content.task must describe what to plot or find.
answer.points must be an array of objects with label, x, y.
If a line is involved include rule_expression in the format "y = mx + c".`,

  classify: `Generate a classification question with exactly 2-3 categories.
All items in content.items must appear as keys in answer.mapping.
Every mapping value must exactly match one of the category names.
content.categories must have 2-3 entries.
content.items must have 4-8 items.
answer.mapping must account for every item — no item left unmapped.`,
};

/* Schema reminder appended to every generation call (mirrors Lesson Forge SCHEMA_DEF) */
const SCHEMA_REMINDER = `
QUESTION SCHEMA (output JSON array of 5 objects):
{"id":"Q1","type":"<type>","section":"...","instruction":"...","content":{...},"answer":{...},"meta":{"difficulty":"easy|medium|hard"}}

mcq: content:{options:[{key,text}]} answer:{correct,explanation}
short_answer: content:{parts:[{label,prompt}]} answer:{responses:[{label,steps:[],final,number_line?}]}
  steps format: "Operation label: algebra result"
diagram: content:{diagram:{type:"geometry",data:{...}},parts:[]} answer:{responses:[{label,text}]}
  geometry.data:{width,height,grid("square"|"iso"|"none"),grid_size,shapes:[{shape:"regular_polygon"|"polygon"|"line"|"circle"|"semicircle"|"arc_shape",...}],angles:[{cx,cy,from_deg,to_deg,radius?,label?}],points:[{x,y,label,label_pos}],labels:[{x,y,text,size?,bold?,color?}]}
  SVG y=DOWN: 0=right,90=down,180=left,270=up
table: content:{columns:[],rows:[[]]} answer:{rows:[[]]}
graph: content:{grid:{xMin,xMax,yMin,yMax,step},task} answer:{points:[{label,x,y}],rule_expression}
classify: content:{categories:[],items:[]} answer:{mapping:{}}

Output ONLY a valid JSON array of exactly 5 question objects. No prose, no code fences, no commentary.`;

/* ── API helpers ── */
async function callClaude({ system, userContent, maxTokens = 8000 }) {
  if (!API_KEY) throw new Error("Missing VITE_ANTHROPIC_KEY in .env.local");
  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": API_KEY,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content: userContent }],
    }),
  });
  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`API ${resp.status}: ${txt.slice(0, 300)}`);
  }
  const data = await resp.json();
  if (data.error) throw new Error(data.error.message || "API error");
  return (data.content?.find((c) => c.type === "text")?.text || "").trim();
}

function stripFences(text) {
  return text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
}

async function fileToBase64(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result.split(",")[1]);
    r.onerror = () => rej(new Error("File read failed"));
    r.readAsDataURL(file);
  });
}

/* ── EXTRACTION: drop screenshots/PDFs, get question objects grouped by type ── */
const EXTRACTION_SYSTEM = `You are a maths question extractor. The user will give you screenshots and/or PDFs of real maths lesson material (textbook pages, worksheets, slides, etc.).

Extract every distinct question you can identify and classify each into ONE of: mcq, short_answer, diagram, table, graph, classify.

CLASSIFICATION RULES:
- mcq: question offers explicit lettered/numbered options to pick from
- short_answer: a worked-solution question, often multi-part (a, b, c...), may include algebraic steps
- diagram: question references or includes a geometric figure that the student must reason about
- table: question presents tabular data with cells to complete or interpret
- graph: question requires plotting, reading, or analysing a coordinate graph
- classify: question asks the student to sort items into 2+ categories

For each extracted question return:
{
  "type": "<one of the 6>",
  "section": "<topic if visible, else null>",
  "instruction": "<the question stem, exactly as written>",
  "raw_text": "<full question text including parts/options/answers>",
  "notes": "<anything noteworthy: difficulty hints, formatting quirks, source>"
}

Output ONLY a valid JSON object: { "questions": [ ... ] }
No prose, no fences, no commentary. If you cannot identify any questions, return { "questions": [] }.`;

async function extractQuestionsFromFiles(files, onLog) {
  const userContent = [];
  for (const f of files) {
    onLog?.(`Encoding ${f.name} (${(f.size / 1024).toFixed(0)}KB)…`);
    const b64 = await fileToBase64(f);
    if (f.type === "application/pdf") {
      userContent.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: b64 } });
    } else if (f.type.startsWith("image/")) {
      userContent.push({ type: "image", source: { type: "base64", media_type: f.type, data: b64 } });
    } else {
      onLog?.(`Skipping unsupported file ${f.name} (${f.type})`);
    }
  }
  if (!userContent.length) throw new Error("No supported files (need PDF or image)");
  userContent.push({ type: "text", text: "Extract every question from the attached material and return the JSON object." });
  onLog?.("Calling Claude for extraction…");
  const raw = await callClaude({ system: EXTRACTION_SYSTEM, userContent, maxTokens: 8000 });
  const parsed = JSON.parse(stripFences(raw));
  if (!parsed.questions || !Array.isArray(parsed.questions)) throw new Error("Extraction returned no questions array");
  return parsed.questions;
}

/* ── GENERATION: 5 questions per round for the active type ── */
function buildGenSystem(type, currentPrompt, extractedRefs, feedbackBlock) {
  const refs = (extractedRefs || []).slice(0, 5).map((r, i) =>
    `--- Reference ${i + 1} ---\nInstruction: ${r.instruction}\n${r.raw_text || ""}`
  ).join("\n\n");
  return `You are a maths question generator for the Lesson Forge platform.
You are generating exactly 5 questions of type "${type}".

GENERATION PROMPT (this is the current spec — follow it precisely):
${currentPrompt}

${SCHEMA_REMINDER}

REFERENCE MATERIAL (real questions extracted from lesson source — emulate their style, level and topic, but do not copy verbatim):
${refs || "(none provided)"}

${feedbackBlock || ""}

Return ONLY a JSON array of exactly 5 question objects. Vary difficulty and surface form across the 5 so the user sees a representative spread.`;
}

async function generateRound({ type, currentPrompt, extractedRefs, feedback }) {
  const feedbackBlock = feedback
    ? `FEEDBACK FROM PREVIOUS ROUNDS — incorporate every lesson, especially the FAIL reasons. Do not repeat any failure pattern.\n${feedback}`
    : "";
  const system = buildGenSystem(type, currentPrompt, extractedRefs, feedbackBlock);
  const raw = await callClaude({
    system,
    userContent: [{ type: "text", text: `Generate 5 ${type} questions now. Output the JSON array only.` }],
    maxTokens: 8000,
  });
  const arr = JSON.parse(stripFences(raw));
  if (!Array.isArray(arr)) throw new Error("Generation did not return an array");
  return arr.map((q, i) => ({ ...q, id: q.id || `R${Date.now()}-${i + 1}`, type }));
}

/* ── PROMPT REFINEMENT: take pass/fail+reasons, return new prompt ── */
const REFINEMENT_SYSTEM = `You are refining a generation prompt for a maths question type, based on human evaluator feedback.

You will receive:
1. The current generation prompt
2. The 5 questions just generated
3. The evaluator's pass/fail verdict and written reason for each

Your job: emit an UPDATED generation prompt that:
- KEEPS what works (everything that scored pass)
- ADDS explicit rules to prevent every fail reason (be specific — name the failure, then state the constraint)
- Stays in the same imperative-rules style as the original
- Does not bloat: aim for the original length plus 1-3 short bullet rules per fail pattern
- Does not output the questions themselves, only the refined prompt text

Output ONLY the refined prompt text. No JSON, no fences, no preamble, no commentary.`;

async function refinePrompt({ currentPrompt, ratedQuestions }) {
  const evalLines = ratedQuestions.map((rq, i) =>
    `Q${i + 1}: ${rq.verdict.toUpperCase()}${rq.reason ? ` — ${rq.reason}` : ""}\n${JSON.stringify(rq.q, null, 2)}`
  ).join("\n\n");
  const userContent = [{
    type: "text",
    text: `CURRENT PROMPT:\n${currentPrompt}\n\nROUND EVALUATION:\n${evalLines}\n\nReturn the refined prompt only.`,
  }];
  return await callClaude({ system: REFINEMENT_SYSTEM, userContent, maxTokens: 2000 });
}

/* ─────────────────────────────────────────────────────
   LAB UI — Header + Tabs
   ───────────────────────────────────────────────────── */
function LabHeader({ session }) {
  const counts = QUESTION_TYPES.reduce((acc, t) => {
    acc[t] = (session.types[t]?.locked ? "locked" : (session.types[t]?.rounds.length || 0));
    return acc;
  }, {});
  return (
    <div style={{ background: "#0F172A", padding: "14px 24px", color: "white" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
        <div style={{ width: "36px", height: "36px", background: `linear-gradient(135deg,${C.green},${C.greenDk})`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: "16px", flexShrink: 0 }}>🔬</div>
        <div style={{ flex: 1 }}>
          <h1 style={{ fontFamily: SERIF, fontSize: "18px", fontWeight: 700, margin: 0 }}>
            Question Design Lab <span style={{ fontSize: "9px", opacity: 0.5, fontFamily: MONO, fontWeight: 400 }}>v0.1</span>
          </h1>
          <p style={{ fontSize: "10px", color: "#94A3B8", fontFamily: MONO, margin: 0 }}>
            {QUESTION_TYPES.map(t => `${t}:${counts[t] === "locked" ? "🔒" : counts[t]}`).join(" · ")}
          </p>
        </div>
      </div>
    </div>
  );
}

function LabTabs({ view, setView, session }) {
  const lockedCount = QUESTION_TYPES.filter(t => session.types[t]?.locked).length;
  const tabs = [
    { k: "import", l: "📥 Import" },
    { k: "evaluate", l: "🧪 Evaluate" },
    { k: "locked", l: `🔒 Locked${lockedCount ? ` (${lockedCount})` : ""}` },
  ];
  return (
    <div style={{ background: "white", borderBottom: "1px solid #E2E8F0", position: "sticky", top: 0, zIndex: 10 }}>
      <div style={{ display: "flex", alignItems: "stretch", padding: "0 8px" }}>
        {tabs.map(t => (
          <button key={t.k} onClick={() => setView(t.k)}
            style={{ padding: "10px 16px", background: "none", border: "none",
              borderBottom: view === t.k ? `3px solid ${C.green}` : "3px solid transparent",
              color: view === t.k ? C.green : C.slate, fontWeight: view === t.k ? 700 : 500,
              fontSize: "13px", cursor: "pointer", fontFamily: SANS }}>{t.l}</button>
        ))}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────
   IMPORT VIEW
   ───────────────────────────────────────────────────── */
function ImportView({ session, setSession, setView }) {
  const [files, setFiles] = useState([]);
  const [extracting, setExtracting] = useState(false);
  const [log, setLog] = useState([]);
  const [error, setError] = useState(null);
  const fileRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);

  const addLog = (msg) => setLog(prev => [...prev, { msg, ts: Date.now() }]);

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const dropped = Array.from(e.dataTransfer.files);
    setFiles(prev => [...prev, ...dropped]);
  };
  const handlePick = (e) => {
    const picked = Array.from(e.target.files || []);
    setFiles(prev => [...prev, ...picked]);
  };
  const removeFile = (i) => setFiles(prev => prev.filter((_, ix) => ix !== i));

  const runExtraction = async () => {
    if (!files.length) return;
    setError(null);
    setExtracting(true);
    setLog([]);
    try {
      const extracted = await extractQuestionsFromFiles(files, addLog);
      addLog(`Extracted ${extracted.length} questions`);
      // Group by type and merge into session
      const grouped = {};
      QUESTION_TYPES.forEach(t => { grouped[t] = []; });
      extracted.forEach(q => {
        if (QUESTION_TYPES.includes(q.type)) grouped[q.type].push(q);
      });
      setSession(prev => {
        const next = { ...prev, types: { ...prev.types } };
        QUESTION_TYPES.forEach(t => {
          const existing = next.types[t] || { rounds: [], locked: false, prompt: STARTER_PROMPTS[t], extracted: [], starred: [] };
          next.types[t] = { ...existing, extracted: [...(existing.extracted || []), ...grouped[t]] };
        });
        return next;
      });
      QUESTION_TYPES.forEach(t => addLog(`  ${t}: ${grouped[t].length}`));
      setFiles([]);
    } catch (e) {
      setError(e.message);
      addLog("ERROR: " + e.message);
    }
    setExtracting(false);
  };

  // Type queue: fixed order, show counts and status
  const queue = QUESTION_TYPES.map(t => ({
    type: t,
    extracted: session.types[t]?.extracted?.length || 0,
    rounds: session.types[t]?.rounds?.length || 0,
    locked: !!session.types[t]?.locked,
  }));

  return (
    <div style={{ padding: "20px 24px" }}>
      <h2 style={{ fontFamily: SERIF, fontSize: "20px", fontWeight: 700, color: "#0F172A", marginBottom: "4px" }}>📥 Import Reference Material</h2>
      <p style={{ fontSize: "13px", color: C.slate, marginBottom: "20px" }}>
        Drop screenshots and PDFs of real lesson questions. Claude extracts and groups them by type.
      </p>

      {error && <div style={{ background: C.redLt, border: `1px solid ${C.redMd}`, padding: "10px 16px", marginBottom: "16px", fontSize: "13px", color: C.red, fontFamily: MONO }}>⚠ {error}</div>}

      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => fileRef.current?.click()}
        style={{
          border: `2px dashed ${dragOver ? C.green : "#CBD5E1"}`,
          background: dragOver ? C.greenLt : "#FAFAFA",
          padding: "44px 28px", textAlign: "center", cursor: "pointer",
          marginBottom: "16px", transition: "all 0.15s",
        }}>
        <div style={{ fontSize: "36px", marginBottom: "8px" }}>📎</div>
        <div style={{ fontFamily: SERIF, fontSize: "16px", fontWeight: 600, color: C.black, marginBottom: "6px" }}>
          {dragOver ? "Drop files to add" : "Drop screenshots or PDFs"}
        </div>
        <div style={{ fontSize: "12px", color: C.slate, fontFamily: SANS }}>
          or click to browse — PDF, PNG, JPG accepted
        </div>
        <input ref={fileRef} type="file" multiple accept="image/*,application/pdf"
          onChange={handlePick} style={{ display: "none" }} />
      </div>

      {files.length > 0 && (
        <div style={{ background: "white", border: "1.5px solid #E2E8F0", padding: "12px 16px", marginBottom: "16px" }}>
          <div style={{ fontSize: "10px", fontWeight: 700, color: C.slate, fontFamily: MONO, letterSpacing: "0.07em", marginBottom: "8px", textTransform: "uppercase" }}>
            Queued ({files.length})
          </div>
          {files.map((f, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "4px 0", fontSize: "12px", fontFamily: MONO, color: C.black }}>
              <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
              <span style={{ color: C.slate }}>{(f.size / 1024).toFixed(0)}KB</span>
              <button onClick={(e) => { e.stopPropagation(); removeFile(i); }}
                style={{ background: "none", border: "none", color: C.red, cursor: "pointer", fontSize: "14px" }}>✕</button>
            </div>
          ))}
          <button onClick={runExtraction} disabled={extracting}
            style={{ ...BP, marginTop: "10px", opacity: extracting ? 0.5 : 1 }}>
            {extracting ? "Extracting…" : `Extract ${files.length} file${files.length !== 1 ? "s" : ""}`}
          </button>
        </div>
      )}

      {log.length > 0 && (
        <div style={{ background: "#0F172A", padding: "12px 16px", marginBottom: "16px", fontFamily: MONO, fontSize: "11px" }}>
          <div style={{ color: C.green, fontWeight: 700, fontSize: "9px", letterSpacing: "0.1em", marginBottom: "6px", textTransform: "uppercase" }}>Log</div>
          {log.map((e, ei) => (
            <div key={ei} style={{ color: "#94A3B8", padding: "2px 0" }}>{e.msg}</div>
          ))}
        </div>
      )}

      {/* Type queue */}
      <h3 style={{ fontFamily: SERIF, fontSize: "16px", fontWeight: 700, color: "#0F172A", marginTop: "24px", marginBottom: "10px" }}>Type Queue</h3>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "10px" }}>
        {queue.map(({ type, extracted, rounds, locked }) => {
          const meta = TYPE_META[type];
          return (
            <div key={type}
              onClick={() => { setSession(prev => ({ ...prev, activeType: type })); setView("evaluate"); }}
              style={{
                background: locked ? C.greenLt : "white",
                border: `1.5px solid ${locked ? C.green : "#E2E8F0"}`,
                padding: "14px 16px", cursor: "pointer",
                opacity: extracted === 0 && !locked ? 0.55 : 1,
              }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
                <span style={{ fontSize: "18px" }}>{meta.icon}</span>
                <span style={{ fontFamily: SERIF, fontSize: "15px", fontWeight: 700, color: C.black }}>{meta.label}</span>
                {locked && <span style={{ marginLeft: "auto", fontSize: "10px", fontFamily: MONO, fontWeight: 700, color: C.greenDk }}>🔒 LOCKED</span>}
              </div>
              <div style={{ display: "flex", gap: "12px", fontSize: "11px", fontFamily: MONO, color: C.slate }}>
                <span>{extracted} ref{extracted !== 1 ? "s" : ""}</span>
                <span>{rounds} round{rounds !== 1 ? "s" : ""}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────
   EVALUATE VIEW — the core loop
   ───────────────────────────────────────────────────── */
function EvaluateView({ session, setSession }) {
  const activeType = session.activeType;
  const typeState = session.types[activeType] || { rounds: [], prompt: STARTER_PROMPTS[activeType], extracted: [], starred: [], locked: false };
  const [ratings, setRatings] = useState({}); // index -> {verdict, reason}
  const [generating, setGenerating] = useState(false);
  const [refining, setRefining] = useState(false);
  const [error, setError] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const [editingPrompt, setEditingPrompt] = useState(null); // string when editing

  const currentRound = typeState.rounds[typeState.rounds.length - 1] || null;
  const previousRound = typeState.rounds.length >= 2 ? typeState.rounds[typeState.rounds.length - 2] : null;

  // When switching round/type, reset ratings to whatever was previously saved on the round
  useEffect(() => {
    if (currentRound?.ratings) setRatings(currentRound.ratings);
    else setRatings({});
  }, [activeType, typeState.rounds.length]);

  const setRating = (idx, patch) => {
    setRatings(prev => ({ ...prev, [idx]: { ...(prev[idx] || { verdict: null, reason: "" }), ...patch } }));
  };

  const persistRatings = () => {
    setSession(prev => {
      const t = prev.types[activeType];
      if (!t || !t.rounds.length) return prev;
      const rounds = [...t.rounds];
      rounds[rounds.length - 1] = { ...rounds[rounds.length - 1], ratings };
      return { ...prev, types: { ...prev.types, [activeType]: { ...t, rounds } } };
    });
  };

  // Persist ratings whenever they change (for any non-empty round)
  useEffect(() => {
    if (currentRound) persistRatings();
    // eslint-disable-next-line
  }, [ratings]);

  const toggleStar = (qId) => {
    setSession(prev => {
      const t = prev.types[activeType];
      const starred = new Set(t.starred || []);
      if (starred.has(qId)) starred.delete(qId); else starred.add(qId);
      return { ...prev, types: { ...prev.types, [activeType]: { ...t, starred: [...starred] } } };
    });
  };

  const handleGenerate = async () => {
    setError(null); setGenerating(true);
    try {
      // Build feedback block from all prior rounds (full history)
      const feedback = typeState.rounds.length
        ? typeState.rounds.map((r, ri) => {
          const lines = (r.questions || []).map((q, qi) => {
            const rt = r.ratings?.[qi];
            if (!rt) return null;
            return `  Q${qi + 1}: ${rt.verdict || "(unrated)"}${rt.reason ? " — " + rt.reason : ""}`;
          }).filter(Boolean).join("\n");
          return `Round ${ri + 1}:\n${lines}`;
        }).join("\n\n")
        : "";

      const questions = await generateRound({
        type: activeType,
        currentPrompt: typeState.prompt,
        extractedRefs: typeState.extracted || [],
        feedback,
      });

      setSession(prev => {
        const t = prev.types[activeType];
        const newRound = {
          roundNum: (t.rounds.length || 0) + 1,
          ts: Date.now(),
          prompt: t.prompt,
          questions,
          ratings: {},
        };
        return { ...prev, types: { ...prev.types, [activeType]: { ...t, rounds: [...t.rounds, newRound] } } };
      });
      setRatings({});
    } catch (e) {
      setError(e.message);
    }
    setGenerating(false);
  };

  const handleRefine = async () => {
    if (!currentRound) return;
    setError(null); setRefining(true);
    try {
      const rated = currentRound.questions.map((q, i) => ({
        q, verdict: ratings[i]?.verdict || "unrated", reason: ratings[i]?.reason || "",
      }));
      const newPrompt = await refinePrompt({ currentPrompt: typeState.prompt, ratedQuestions: rated });
      setSession(prev => ({
        ...prev,
        types: { ...prev.types, [activeType]: { ...prev.types[activeType], prompt: newPrompt.trim() } },
      }));
    } catch (e) {
      setError(e.message);
    }
    setRefining(false);
  };

  const handleLock = () => {
    const passes = currentRound ? currentRound.questions.filter((_, i) => ratings[i]?.verdict === "pass") : [];
    const starredCount = (typeState.starred || []).length;
    if (starredCount < 3 && !confirm(`Only ${starredCount} starred fixture${starredCount === 1 ? "" : "s"} (recommended: 3). Lock anyway?`)) return;

    // Aggregate fail reasons across all rounds → fail_patterns
    const failReasons = [];
    const passReasons = [];
    typeState.rounds.forEach(r => {
      r.questions.forEach((q, i) => {
        const rt = r.ratings?.[i];
        if (rt?.reason) {
          if (rt.verdict === "fail") failReasons.push(rt.reason);
          else if (rt.verdict === "pass") passReasons.push(rt.reason);
        }
      });
    });

    setSession(prev => ({
      ...prev,
      types: {
        ...prev.types,
        [activeType]: {
          ...prev.types[activeType],
          locked: true,
          lockedAt: Date.now(),
          fail_patterns: failReasons,
          pass_patterns: passReasons,
        },
      },
    }));
  };

  const startEditPrompt = () => setEditingPrompt(typeState.prompt);
  const savePromptEdit = () => {
    setSession(prev => ({
      ...prev,
      types: { ...prev.types, [activeType]: { ...prev.types[activeType], prompt: editingPrompt } },
    }));
    setEditingPrompt(null);
  };

  if (!activeType) {
    return (
      <div style={{ padding: "60px 24px", textAlign: "center", color: C.slate, fontFamily: SANS }}>
        <div style={{ fontSize: "48px", marginBottom: "12px" }}>👈</div>
        <div style={{ fontSize: "14px" }}>Pick a type from the Import view to start evaluating.</div>
      </div>
    );
  }

  const meta = TYPE_META[activeType];
  const allRated = currentRound ? currentRound.questions.every((_, i) => ratings[i]?.verdict) : false;
  const passCount = currentRound ? currentRound.questions.filter((_, i) => ratings[i]?.verdict === "pass").length : 0;
  const totalCount = currentRound ? currentRound.questions.length : 0;
  const lastTwoRoundsClean = (() => {
    if (typeState.rounds.length < 2) return false;
    const last = typeState.rounds[typeState.rounds.length - 1];
    const prev = typeState.rounds[typeState.rounds.length - 2];
    const allPass = (r) => r.questions.length > 0 && r.questions.every((_, i) => r.ratings?.[i]?.verdict === "pass");
    return allPass(last) && allPass(prev);
  })();

  // Diff highlighting helper
  const diffPrompt = (a, b) => {
    if (!a || !b || a === b) return null;
    const aLines = a.split("\n"), bLines = b.split("\n");
    const aSet = new Set(aLines);
    return bLines.map((line, i) => ({
      line, added: !aSet.has(line), key: i,
    }));
  };
  const promptDiff = previousRound ? diffPrompt(previousRound.prompt, typeState.prompt) : null;

  return (
    <div style={{ display: "grid", gridTemplateColumns: historyOpen ? "1fr 320px" : "1fr", gap: 0 }}>
      <div style={{ padding: "20px 24px" }}>
        {/* Header bar */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "12px", flexWrap: "wrap" }}>
          <div style={{ fontSize: "24px" }}>{meta.icon}</div>
          <div style={{ flex: 1 }}>
            <h2 style={{ fontFamily: SERIF, fontSize: "20px", fontWeight: 700, color: "#0F172A", margin: 0 }}>{meta.label}</h2>
            <div style={{ fontSize: "11px", fontFamily: MONO, color: C.slate, marginTop: "2px" }}>
              Round {typeState.rounds.length} · {typeState.extracted?.length || 0} ref{(typeState.extracted?.length || 0) !== 1 ? "s" : ""} · {(typeState.starred || []).length} ⭐
              {typeState.locked && <span style={{ marginLeft: "8px", color: C.greenDk, fontWeight: 700 }}>🔒 LOCKED</span>}
            </div>
          </div>
          <button onClick={() => setHistoryOpen(v => !v)} style={{ ...BS, padding: "7px 14px", fontSize: "12px" }}>
            {historyOpen ? "Hide history" : `History (${typeState.rounds.length})`}
          </button>
        </div>

        {/* Type selector */}
        <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", marginBottom: "16px" }}>
          {QUESTION_TYPES.map(t => {
            const ts = session.types[t];
            const active = t === activeType;
            return (
              <button key={t} onClick={() => setSession(prev => ({ ...prev, activeType: t }))}
                style={{
                  padding: "5px 11px", fontSize: "11px", fontFamily: MONO, fontWeight: active ? 700 : 500,
                  background: active ? C.green : "white", color: active ? "white" : C.slate,
                  border: `1.5px solid ${active ? C.green : "#E2E8F0"}`, cursor: "pointer",
                }}>
                {TYPE_META[t].icon} {t}{ts?.locked ? " 🔒" : ""}
              </button>
            );
          })}
        </div>

        {error && <div style={{ background: C.redLt, border: `1px solid ${C.redMd}`, padding: "10px 16px", marginBottom: "14px", fontSize: "12px", color: C.red, fontFamily: MONO }}>⚠ {error}</div>}

        {/* Prompt panel */}
        <div style={{ background: "white", border: "1.5px solid #E2E8F0", marginBottom: "16px" }}>
          <div onClick={() => setPromptOpen(v => !v)}
            style={{ padding: "10px 14px", display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", borderBottom: promptOpen ? "1px solid #E2E8F0" : "none" }}>
            <span style={{ fontSize: "10px", fontWeight: 700, color: C.slate, fontFamily: MONO, letterSpacing: "0.07em", textTransform: "uppercase" }}>
              Generation prompt {promptDiff ? <span style={{ color: C.orange, marginLeft: "6px" }}>· refined</span> : null}
            </span>
            <span style={{ marginLeft: "auto", fontSize: "12px", color: C.slate }}>{promptOpen ? "▾" : "▸"}</span>
          </div>
          {promptOpen && (
            <div style={{ padding: "12px 14px" }}>
              {editingPrompt !== null ? (
                <>
                  <textarea value={editingPrompt} onChange={(e) => setEditingPrompt(e.target.value)}
                    style={{ width: "100%", minHeight: "200px", padding: "10px", fontFamily: MONO, fontSize: "11px", lineHeight: 1.6, border: "1.5px solid #E2E8F0", outline: "none", resize: "vertical", boxSizing: "border-box" }} />
                  <div style={{ display: "flex", gap: "6px", marginTop: "8px" }}>
                    <button onClick={savePromptEdit} style={{ ...BP, padding: "7px 14px", fontSize: "12px" }}>Save</button>
                    <button onClick={() => setEditingPrompt(null)} style={{ ...BS, padding: "7px 14px", fontSize: "12px" }}>Cancel</button>
                  </div>
                </>
              ) : (
                <>
                  <pre style={{ fontFamily: MONO, fontSize: "11px", lineHeight: 1.7, color: C.black, whiteSpace: "pre-wrap", margin: 0 }}>
                    {promptDiff
                      ? promptDiff.map(({ line, added, key }) => (
                        <div key={key} style={{ background: added ? C.greenLt : "transparent", display: "block" }}>
                          {added && <span style={{ color: C.greenDk, fontWeight: 700, marginRight: "6px" }}>+</span>}
                          {line || " "}
                        </div>
                      ))
                      : typeState.prompt}
                  </pre>
                  <button onClick={startEditPrompt} style={{ ...BS, padding: "5px 12px", fontSize: "11px", marginTop: "8px" }}>✎ Edit manually</button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Action bar */}
        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap", marginBottom: "16px" }}>
          {!typeState.locked && (
            <button onClick={handleGenerate} disabled={generating}
              style={{ ...BP, opacity: generating ? 0.5 : 1, display: "flex", alignItems: "center", gap: "8px" }}>
              {generating
                ? <><span style={{ width: "12px", height: "12px", border: "2px solid white", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} /> Generating…</>
                : currentRound ? `▶ Generate Round ${typeState.rounds.length + 1}` : "▶ Generate Round 1"}
            </button>
          )}
          {currentRound && !typeState.locked && (
            <button onClick={handleRefine} disabled={refining || !allRated}
              style={{ ...BO, opacity: (refining || !allRated) ? 0.4 : 1 }}
              title={!allRated ? "Rate all 5 first" : "Refine prompt from feedback"}>
              {refining ? "Refining…" : "↻ Refine prompt"}
            </button>
          )}
          {currentRound && (
            <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "10px" }}>
              <div style={{ fontSize: "11px", fontFamily: MONO, color: C.slate }}>
                {passCount}/{totalCount} pass
              </div>
              {!typeState.locked && (
                <button onClick={handleLock}
                  style={{
                    ...BS, padding: "8px 16px", fontSize: "12px",
                    background: lastTwoRoundsClean ? C.greenLt : "white",
                    borderColor: lastTwoRoundsClean ? C.green : "#E2E8F0",
                    color: lastTwoRoundsClean ? C.greenDk : C.slate, fontWeight: 700,
                  }}>
                  🔒 Lock {activeType}
                </button>
              )}
              {lastTwoRoundsClean && !typeState.locked && (
                <span style={{ fontSize: "10px", fontFamily: MONO, color: C.greenDk, fontWeight: 700 }}>
                  ✓ 5/5 ×2 — ready
                </span>
              )}
            </div>
          )}
        </div>

        {/* Rating grid */}
        {!currentRound && (
          <div style={{ background: "white", border: "2px dashed #E2E8F0", padding: "44px 28px", textAlign: "center", color: C.slate, fontFamily: SANS }}>
            <div style={{ fontSize: "36px", marginBottom: "8px" }}>🧪</div>
            <div style={{ fontFamily: SERIF, fontSize: "16px", fontWeight: 600, color: C.black, marginBottom: "6px" }}>No questions yet</div>
            <div style={{ fontSize: "13px", maxWidth: "340px", margin: "0 auto", lineHeight: 1.6 }}>
              Click <strong>Generate Round 1</strong> to produce 5 questions using the starter prompt and your extracted references.
            </div>
          </div>
        )}

        {currentRound && (
          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            {currentRound.questions.map((q, i) => {
              const rt = ratings[i] || { verdict: null, reason: "" };
              const starred = (typeState.starred || []).includes(q.id);
              const cardBorder = rt.verdict === "pass" ? C.green : rt.verdict === "fail" ? C.red : "#E2E8F0";
              return (
                <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: "12px", border: `2px solid ${cardBorder}`, background: "white", padding: "0" }}>
                  <div style={{ padding: "0", borderRight: "1px solid #E2E8F0" }}>
                    <QuestionCard q={q} index={i} isAnswer={false} worksheet={false} issues={[]} />
                    <div style={{ borderTop: "2px dashed #E2E8F0", margin: "8px 24px" }} />
                    <QuestionCard q={q} index={i} isAnswer={true} worksheet={false} issues={[]} />
                  </div>
                  <div style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "10px", background: "#FAFAFA" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={{ fontSize: "10px", fontWeight: 700, color: C.slate, fontFamily: MONO, letterSpacing: "0.07em", textTransform: "uppercase" }}>
                        Q{i + 1} verdict
                      </span>
                      <button onClick={() => toggleStar(q.id)}
                        title={starred ? "Unstar" : "Star as fixture"}
                        style={{ marginLeft: "auto", background: "none", border: "none", cursor: "pointer", fontSize: "18px", color: starred ? C.orange : "#CBD5E1" }}>
                        {starred ? "★" : "☆"}
                      </button>
                    </div>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <button onClick={() => setRating(i, { verdict: "pass" })}
                        style={{
                          flex: 1, padding: "10px", fontSize: "12px", fontWeight: 700, fontFamily: SANS, cursor: "pointer",
                          background: rt.verdict === "pass" ? C.green : "white",
                          color: rt.verdict === "pass" ? "white" : C.green,
                          border: `1.5px solid ${C.green}`,
                        }}>✓ Pass</button>
                      <button onClick={() => setRating(i, { verdict: "fail" })}
                        style={{
                          flex: 1, padding: "10px", fontSize: "12px", fontWeight: 700, fontFamily: SANS, cursor: "pointer",
                          background: rt.verdict === "fail" ? C.red : "white",
                          color: rt.verdict === "fail" ? "white" : C.red,
                          border: `1.5px solid ${C.red}`,
                        }}>✗ Fail</button>
                    </div>
                    <textarea
                      value={rt.reason}
                      onChange={(e) => setRating(i, { reason: e.target.value })}
                      placeholder={rt.verdict === "fail" ? "What's wrong? (used for prompt refinement)" : rt.verdict === "pass" ? "What's good? (optional)" : "Reason"}
                      style={{
                        width: "100%", minHeight: "100px", padding: "8px 10px", fontFamily: SANS, fontSize: "12px",
                        lineHeight: 1.5, border: "1.5px solid #E2E8F0", outline: "none", resize: "vertical", boxSizing: "border-box",
                        background: "white",
                      }} />
                    {starred && <div style={{ fontSize: "10px", fontFamily: MONO, color: C.orange, fontWeight: 700 }}>★ Starred as fixture</div>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* History sidebar */}
      {historyOpen && <HistorySidebar typeState={typeState} />}
    </div>
  );
}

function HistorySidebar({ typeState }) {
  const [openRounds, setOpenRounds] = useState(new Set([typeState.rounds.length]));
  const toggle = (n) => {
    setOpenRounds(prev => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n); else next.add(n);
      return next;
    });
  };
  return (
    <div style={{ background: "#0F172A", color: "#94A3B8", padding: "16px", overflowY: "auto", maxHeight: "calc(100vh - 130px)", position: "sticky", top: 50 }}>
      <div style={{ fontSize: "10px", fontWeight: 700, color: C.green, fontFamily: MONO, letterSpacing: "0.1em", marginBottom: "10px", textTransform: "uppercase" }}>
        Round History
      </div>
      {typeState.rounds.length === 0 && <div style={{ fontSize: "11px", fontFamily: MONO, opacity: 0.6 }}>No rounds yet.</div>}
      {typeState.rounds.map((r, ri) => {
        const open = openRounds.has(r.roundNum);
        const passCount = (r.questions || []).filter((_, i) => r.ratings?.[i]?.verdict === "pass").length;
        const total = (r.questions || []).length;
        return (
          <div key={ri} style={{ marginBottom: "10px", border: "1px solid #1E293B" }}>
            <div onClick={() => toggle(r.roundNum)}
              style={{ padding: "8px 10px", display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", background: "#1E293B" }}>
              <span style={{ fontSize: "11px", fontFamily: MONO, fontWeight: 700, color: "white" }}>R{r.roundNum}</span>
              <span style={{ fontSize: "10px", fontFamily: MONO, color: passCount === total ? "#4ADE80" : passCount > 0 ? "#F59E0B" : "#F87171" }}>
                {passCount}/{total}
              </span>
              <span style={{ marginLeft: "auto", fontSize: "10px" }}>{open ? "▾" : "▸"}</span>
            </div>
            {open && (
              <div style={{ padding: "8px 10px", fontSize: "10px", fontFamily: MONO, lineHeight: 1.7 }}>
                {(r.questions || []).map((q, i) => {
                  const rt = r.ratings?.[i];
                  const v = rt?.verdict;
                  const color = v === "pass" ? "#4ADE80" : v === "fail" ? "#F87171" : "#64748B";
                  return (
                    <div key={i} style={{ paddingBottom: "4px", borderBottom: i < r.questions.length - 1 ? "1px solid #1E293B" : "none", marginBottom: "4px" }}>
                      <div style={{ color }}>
                        Q{i + 1}: {v ? v.toUpperCase() : "—"}
                      </div>
                      {rt?.reason && <div style={{ color: "#94A3B8", paddingLeft: "8px" }}>{rt.reason}</div>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ─────────────────────────────────────────────────────
   LOCKED VIEW
   ───────────────────────────────────────────────────── */
function LockedView({ session, setSession }) {
  const lockedTypes = QUESTION_TYPES.filter(t => session.types[t]?.locked);

  const buildSpec = (type) => {
    const t = session.types[type];
    const starredIds = new Set(t.starred || []);
    const fixtures = [];
    // Walk all rounds to collect starred questions
    t.rounds.forEach(r => {
      (r.questions || []).forEach(q => {
        if (starredIds.has(q.id)) fixtures.push(q);
      });
    });
    return {
      type,
      version: "1.0",
      locked_at: t.lockedAt ? new Date(t.lockedAt).toISOString() : null,
      rounds: t.rounds.length,
      generation_prompt: t.prompt,
      qa_rubric: {
        data_checks: deriveDataChecks(t.fail_patterns || []),
        visual_checks: deriveVisualChecks(t.fail_patterns || []),
      },
      fixtures,
      fail_patterns: t.fail_patterns || [],
      pass_patterns: t.pass_patterns || [],
    };
  };

  const exportSpec = (type) => {
    const spec = buildSpec(type);
    const json = JSON.stringify(spec, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `spec-${type}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); document.body.removeChild(a); }, 100);
  };

  const unlock = (type) => {
    if (!confirm(`Unlock ${type}? You'll be able to run more rounds.`)) return;
    setSession(prev => ({
      ...prev,
      types: { ...prev.types, [type]: { ...prev.types[type], locked: false, lockedAt: null } },
    }));
  };

  if (!lockedTypes.length) {
    return (
      <div style={{ padding: "60px 24px", textAlign: "center", color: C.slate, fontFamily: SANS }}>
        <div style={{ fontSize: "48px", marginBottom: "12px" }}>🔓</div>
        <div style={{ fontSize: "14px" }}>No types locked yet. Converge in the Evaluate view, then lock.</div>
      </div>
    );
  }

  return (
    <div style={{ padding: "20px 24px" }}>
      <h2 style={{ fontFamily: SERIF, fontSize: "20px", fontWeight: 700, color: "#0F172A", marginBottom: "4px" }}>🔒 Locked Specs</h2>
      <p style={{ fontSize: "13px", color: C.slate, marginBottom: "20px" }}>
        Export a spec JSON per type. Import into Lesson Forge.
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        {lockedTypes.map(t => {
          const ts = session.types[t];
          const meta = TYPE_META[t];
          const starredCount = (ts.starred || []).length;
          return (
            <div key={t} style={{ background: "white", border: `1.5px solid ${C.green}`, padding: "16px 20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "10px" }}>
                <span style={{ fontSize: "22px" }}>{meta.icon}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: SERIF, fontSize: "16px", fontWeight: 700, color: C.black }}>{meta.label}</div>
                  <div style={{ fontSize: "11px", fontFamily: MONO, color: C.slate, marginTop: "2px" }}>
                    {ts.rounds.length} rounds · {starredCount} fixture{starredCount !== 1 ? "s" : ""} ⭐ · locked {ts.lockedAt ? new Date(ts.lockedAt).toLocaleString() : ""}
                  </div>
                </div>
                <button onClick={() => exportSpec(t)} style={{ ...BP, padding: "8px 16px", fontSize: "12px" }}>📤 Export spec</button>
                <button onClick={() => unlock(t)} style={{ ...BS, padding: "8px 14px", fontSize: "12px" }}>🔓 Unlock</button>
              </div>
              {(ts.fail_patterns || []).length > 0 && (
                <div style={{ marginTop: "8px", padding: "8px 12px", background: C.redLt, fontSize: "11px", fontFamily: SANS, color: "#7F1D1D" }}>
                  <strong style={{ fontFamily: MONO, fontSize: "10px", letterSpacing: "0.05em", textTransform: "uppercase" }}>Fail patterns</strong>
                  <ul style={{ margin: "4px 0 0", paddingLeft: "16px", lineHeight: 1.5 }}>
                    {(ts.fail_patterns || []).slice(0, 5).map((p, i) => <li key={i}>{p}</li>)}
                  </ul>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* Heuristics: turn fail reasons into terse data/visual checks for the rubric */
function deriveDataChecks(failReasons) {
  const checks = new Set();
  failReasons.forEach(r => {
    const lower = r.toLowerCase();
    if (lower.match(/answer|correct|wrong|incorrect|mismatch/)) checks.add("answer matches the question stem");
    if (lower.match(/option|distractor|key/)) checks.add("MCQ options are unique and answer.correct matches an option key");
    if (lower.match(/step|working|missing/)) checks.add("steps[] is present and complete for short_answer");
    if (lower.match(/blank|fill|cell|column|row/)) checks.add("table content/answer dimensions match");
    if (lower.match(/category|mapping|item|unmapped/)) checks.add("classify: every item appears in answer.mapping");
    if (lower.match(/grid|axis|point|coordinate/)) checks.add("graph grid bounds contain all answer points");
    if (lower.match(/instruction|prompt|stem/)) checks.add("instruction is unambiguous");
  });
  return [...checks];
}
function deriveVisualChecks(failReasons) {
  const checks = new Set();
  failReasons.forEach(r => {
    const lower = r.toLowerCase();
    if (lower.match(/overlap|cut off|truncat|overflow|clipped/)) checks.add("no overflow or clipping");
    if (lower.match(/label|outside|inside|position/)) checks.add("labels positioned correctly outside shapes");
    if (lower.match(/angle|arc|right angle|degree/)) checks.add("angle arcs at correct vertices, right angles use square markers");
    if (lower.match(/proport|degener|small|large|size/)) checks.add("shapes proportional and not degenerate");
    if (lower.match(/diagram|figure|svg/)) checks.add("diagram renders within bounds");
  });
  return [...checks];
}

/* ─────────────────────────────────────────────────────
   SESSION SAVE / LOAD
   ───────────────────────────────────────────────────── */
function blankSession() {
  const types = {};
  QUESTION_TYPES.forEach(t => {
    types[t] = { rounds: [], locked: false, prompt: STARTER_PROMPTS[t], extracted: [], starred: [], fail_patterns: [], pass_patterns: [] };
  });
  return { version: "0.1", createdAt: Date.now(), activeType: null, types };
}

function saveSession(session) {
  const json = JSON.stringify(session, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `design-lab-session-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); document.body.removeChild(a); }, 100);
}

/* ─────────────────────────────────────────────────────
   ROOT APP
   ───────────────────────────────────────────────────── */
export default function App() {
  const [session, setSession] = useState(() => blankSession());
  const [view, setView] = useState("import");
  const loadRef = useRef(null);

  const handleLoad = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed.types) throw new Error("Not a valid session file");
        // Backfill any missing types with defaults
        QUESTION_TYPES.forEach(t => {
          if (!parsed.types[t]) parsed.types[t] = { rounds: [], locked: false, prompt: STARTER_PROMPTS[t], extracted: [], starred: [] };
        });
        setSession(parsed);
        alert("Session loaded.");
      } catch (err) {
        alert("Load failed: " + err.message);
      }
    };
    reader.readAsText(f);
    e.target.value = "";
  };

  const newSession = () => {
    if (!confirm("Start a new session? Unsaved progress will be lost.")) return;
    setSession(blankSession());
    setView("import");
  };

  return (
    <div style={{ fontFamily: SANS, minHeight: "100vh", background: C.cream }}>
      <link href={FONTS} rel="stylesheet" />
      <span style={{ position: "absolute", left: "-9999px", fontFamily: "'STIX Two Text',serif", fontStyle: "italic", fontSize: "16px", opacity: 0, pointerEvents: "none" }}>xyzabcmnpqr</span>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>

      <LabHeader session={session} />
      <LabTabs view={view} setView={setView} session={session} />

      {/* Session controls strip */}
      <div style={{ background: "#F8FAFC", padding: "8px 24px", display: "flex", gap: "8px", alignItems: "center", borderBottom: "1px solid #E2E8F0" }}>
        <button onClick={newSession} style={{ ...BS, padding: "5px 12px", fontSize: "11px" }}>＋ New session</button>
        <button onClick={() => saveSession(session)} style={{ ...BS, padding: "5px 12px", fontSize: "11px" }}>💾 Save session</button>
        <button onClick={() => loadRef.current?.click()} style={{ ...BS, padding: "5px 12px", fontSize: "11px" }}>📂 Load session</button>
        <input ref={loadRef} type="file" accept="application/json" onChange={handleLoad} style={{ display: "none" }} />
        {!API_KEY && (
          <span style={{ marginLeft: "auto", fontSize: "11px", color: C.red, fontFamily: MONO }}>
            ⚠ Missing VITE_ANTHROPIC_KEY in .env.local
          </span>
        )}
      </div>

      {view === "import" && <ImportView session={session} setSession={setSession} setView={setView} />}
      {view === "evaluate" && <EvaluateView session={session} setSession={setSession} />}
      {view === "locked" && <LockedView session={session} setSession={setSession} />}
    </div>
  );
}
