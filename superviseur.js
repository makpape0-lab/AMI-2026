/* ADEL INVEST – Espace superviseur (couche additive, à charger APRÈS le script principal) */
(() => {
const ST = {enregistre:"Nouveau",etude:"En cours",validation:"En validation",approuve:"Validé",rejete:"Rejeté"};
const REQ_DOCS = 6, PAGE = 15, PAL = ["#0b6b3a","#f4c20d","#d62828","#7cc89a","#2fa84f","#5d6f64"];
const chip = s => `<span class="chip s-${esc(s)}">${esc(ST[s]||s||"—")}</span>`;
const canWrite = () => space !== "lecteur";
const st = document.createElement("style");
st.textContent = `.s-rejete{background:#fde2e2;color:#a31d1d}.s-valide{background:#0b6b3a;color:#fff}.s-recu{background:#dff2e5;color:#0b6b3a}.s-manquant{background:#eee;color:#555}
#roBar{position:fixed;top:0;left:0;right:0;z-index:80;background:#f4c20d;color:#14281d;padding:10px 14px;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;font-weight:600}
body.ro{padding-top:56px}body.ro #grid button:not([data-dash-doc]):not([data-detail-doc]):not(#dlFiche):not(#backDash):not(#detail),body.ro #grid input[type=file],body.ro .cam{pointer-events:none;opacity:.5}
.svf{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}.svf select,.svf input{margin:0;width:auto;min-width:130px}`;
document.head.appendChild(st);

// ---------- Rôle superviseur + garde lecture seule ----------
const al0 = allowedSpaces; allowedSpaces = () => profile.role === "superviseur" ? ["admin"] : al0();
let RO = false, BK = null;
const dead = new Proxy(function(){}, { get:(_,p)=> p==="then" ? r=>r({data:null,error:{message:"Lecture seule"}}) : dead, apply:()=>dead });
const from0 = sb.from.bind(sb), sfrom0 = sb.storage.from.bind(sb.storage);
sb.from = t => RO ? new Proxy({}, { get:(_,k)=> ["insert","update","delete","upsert"].includes(k) ? ()=>dead : from0(t)[k] }) : from0(t);
sb.storage.from = b => { const o = sfrom0(b); return RO ? new Proxy(o, { get:(t,k)=> ["upload","remove","update","move","copy"].includes(k) ? ()=>dead : (typeof t[k]==="function" ? t[k].bind(t) : t[k]) }) : o; };

// ---------- Données ----------
let D = null;
async function load(force) {
  if (D && !force) return D;
  const [f,p,m,ds] = await Promise.all([sb.from("fiches").select("*").order("created_at",{ascending:false}), sb.from("profiles").select("*"),
    sb.from("messages").select("id,recipient_id,read_at"), sb.from("document_statuts").select("*")]);
  if (f.error||p.error||m.error) throw (f.error||p.error||m.error);
  const pm = Object.fromEntries(p.data.map(x=>[x.id,x]));
  const rows = f.data.filter(r=>!pm[r.user_id]||pm[r.user_id].role==="porteur").map(r=>({...r,c:pm[r.user_id]||{},files:[]}));
  for (let i=0;i<rows.length;i+=10) await Promise.all(rows.slice(i,i+10).map(async r=>{
    const l = await sb.storage.from(DOCS_BUCKET).list(`${r.user_id}/${r.id}`,{limit:100});
    r.files = (l.data||[]).filter(x=>x.name&&x.id); }));
  const dst = Object.fromEntries((ds.data||[]).map(x=>[x.path,x]));
  rows.forEach(r=>{ r.nb=r.files.length; r.filled=["titre","type_projet","localisation","superficie","description"].every(k=>String(r[k]??"").trim());
    r.complete = r.filled && r.nb>=REQ_DOCS; });
  return D = { rows, pm, dst, unread:(m.data||[]).filter(x=>x.recipient_id===user.id&&!x.read_at).length };
}
const shell = (t,body) => $("grid").innerHTML = `<div class="card" style="grid-column:1/-1"><h4>${t}</h4>${body}</div>`;
const fail = (t,e) => shell(t,`<p class="err">${esc(e.message||e)}</p><p style="color:var(--mu)">Avez-vous exécuté le script SQL superviseur ?</p>`);
const bars = (arr,max) => arr.map(([n,v,s])=>`<div class="lg"><span>${esc(n)}</span><span class="v"><b>${v}</b>${s?" · "+s:""}</span></div><div class="hb"><i style="width:${pc(v,max)}%"></i></div>`).join("")||'<p class="sub">Aucune donnée.</p>';
const group = (rows,fn) => { const g={}; rows.forEach(r=>{const k=(fn(r)||"Non renseigné").trim()||"Non renseigné"; (g[k.toLowerCase()]=g[k.toLowerCase()]||{n:k,v:0,h:0}); g[k.toLowerCase()].v++; g[k.toLowerCase()].h+=num(r.superficie);}); return Object.values(g).sort((a,b)=>b.v-a.v); };

// ---------- 2. Tableau de bord ----------
async function svDash() {
  shell("Tableau de bord superviseur","<p>Chargement…</p>");
  let d; try { d = await load(true); } catch(e){ return fail("Tableau de bord superviseur",e); }
  const R=d.rows, now=new Date(), d0=new Date(now.getFullYear(),now.getMonth(),now.getDate()), DAY=864e5;
  const since=t=>R.filter(r=>new Date(r.created_at)>=t).length;
  const tot=R.length, ha_=R.reduce((a,r)=>a+num(r.superficie),0), comp=R.filter(r=>r.complete).length;
  const kp=(c,l,v,s)=>`<div class="kpi ${c}"><small>${l}</small><b>${v}</b><span>${s}</span></div>`;
  const loc=group(R,r=>(r.localisation||"").split(",")[0]).slice(0,8), typ=group(R,r=>r.type_projet);
  const top=typ.slice(0,5), oth=typ.slice(5).reduce((a,x)=>a+x.v,0); if(oth) top.push({n:"Autres",v:oth});
  let acc=0; const ring=tot?top.map((x,i)=>{const s=acc;acc+=x.v/tot*100;return `${PAL[i]} ${s}% ${acc}%`}).join(","):"var(--bd) 0 100%";
  const days=[...Array(30)].map((_,i)=>{const a=new Date(d0-(29-i)*DAY);return R.filter(r=>{const t=new Date(r.created_at);return t>=a&&t<new Date(+a+DAY)}).length}), mx=Math.max(1,...days);
  const pts=days.map((v,i)=>`${i*20},${100-v/mx*90}`).join(" ");
  $("grid").innerHTML=`<div class="dash"><div class="kpis">
  ${kp("","Inscrits",tot,`${since(d0)} aujourd'hui · ${since(new Date(+d0-6*DAY))} cette semaine · ${since(new Date(now.getFullYear(),now.getMonth(),1))} ce mois`)}
  ${kp("l","Superficie totale",ha(ha_)+" ha",`Moyenne : ${ha(tot?ha_/tot:0)} ha`)}
  ${kp("y","Dossiers complets",comp,`${tot-comp} incomplet(s) · ${REQ_DOCS} pièces attendues`)}
  ${kp("r","Messages non lus",d.unread,"Reçus des clients")}</div>
  <div class="card c6"><h4>Par zone</h4>${bars(loc.map(x=>[x.n,x.v,ha(x.h)+" ha"]),loc[0]?.v||1)}</div>
  <div class="card c6"><h4>Par type de projet</h4><div class="donut"><div class="ring" style="background:conic-gradient(${ring})"><div>${tot}<small>projets</small></div></div><div style="flex:1;min-width:180px">${top.map((x,i)=>`<div class="lg"><i class="dot" style="background:${PAL[i]}"></i><span>${esc(x.n)}</span><span class="v"><b>${x.v}</b> · ${pc(x.v,tot)} %</span></div>`).join("")}</div></div></div>
  <div class="card c6"><h4>Par situation</h4>${bars(Object.keys(CATS).map(k=>[catName(k),R.filter(r=>r.categorie===k).length]),tot||1)}</div>
  <div class="card c6"><h4>Par statut</h4>${bars(Object.keys(ST).map(k=>[ST[k],R.filter(r=>r.statut===k).length]),tot||1)}</div>
  <div class="card"><h4>Inscriptions <small>30 derniers jours</small></h4><svg viewBox="0 0 580 100" preserveAspectRatio="none" style="width:100%;height:120px"><polyline points="${pts}" fill="none" stroke="#0b6b3a" stroke-width="2.5"/></svg></div>
  <div class="card"><h4>10 dernières inscriptions</h4><table><thead><tr><th>Date</th><th>Porteur</th><th>Projet</th><th>Statut</th></tr></thead><tbody>${R.slice(0,10).map(r=>`<tr><td>${fmt(r.created_at)}</td><td>${esc(nom(r.c))}</td><td>${esc(r.titre)}</td><td>${chip(r.statut)}</td></tr>`).join("")||'<tr><td colspan="4">Aucune inscription.</td></tr>'}</tbody></table></div></div>`;
}

// ---------- 3. Liste des clients ----------
let S={q:"",loc:"",type:"",cat:"",st:"",from:"",to:"",comp:"",sort:"created_at",dir:-1,page:1};
const val=(r,k)=>({nom:nom(r.c),titre:r.titre,type_projet:r.type_projet,loc:r.localisation,superficie:num(r.superficie),created_at:r.created_at,statut:r.statut,nb:r.nb})[k]??"";
function filtered(){ const q=S.q.toLowerCase(); return D.rows.filter(r=>(!q||JSON.stringify([nom(r.c),r.c.email,r.c.telephone,r.titre]).toLowerCase().includes(q))
  &&(!S.loc||(r.localisation||"").split(",")[0].trim()===S.loc)&&(!S.type||r.type_projet===S.type)&&(!S.cat||r.categorie===S.cat)&&(!S.st||r.statut===S.st)
  &&(!S.from||new Date(r.created_at)>=new Date(S.from))&&(!S.to||new Date(r.created_at)<=new Date(S.to+"T23:59:59"))&&(!S.comp||(S.comp==="1")===r.complete))
  .sort((a,b)=>{const x=val(a,S.sort),y=val(b,S.sort);return (x>y?1:x<y?-1:0)*S.dir}); }
const opts=(arr,cur,all)=>`<option value="">${all}</option>`+[...new Set(arr.filter(Boolean))].sort().map(v=>`<option ${v===cur?"selected":""}>${esc(v)}</option>`).join("");
async function svClients(keep) {
  if(!keep){ shell("Clients","<p>Chargement…</p>"); try{ await load(true);}catch(e){return fail("Clients",e);} }
  const R=D.rows, l=filtered(), pages=Math.max(1,Math.ceil(l.length/PAGE)); S.page=Math.min(S.page,pages);
  const th=(k,t)=>`<th data-sort="${k}" style="cursor:pointer">${t}${S.sort===k?(S.dir>0?" ▲":" ▼"):""}</th>`;
  $("grid").innerHTML=`<div class="card" style="grid-column:1/-1"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><h4>Clients (${l.length})</h4><button class="btn" id="svx">Exporter Excel</button></div>
  <div class="svf"><input id="f_q" placeholder="Nom, contact, projet…" value="${esc(S.q)}">
  <select id="f_loc">${opts(R.map(r=>(r.localisation||"").split(",")[0].trim()),S.loc,"Toutes zones")}</select>
  <select id="f_type">${opts(R.map(r=>r.type_projet),S.type,"Tous types")}</select>
  <select id="f_cat"><option value="">Toutes situations</option>${Object.keys(CATS).map(k=>`<option value="${k}" ${S.cat===k?"selected":""}>${esc(catName(k))}</option>`).join("")}</select>
  <select id="f_st"><option value="">Tous statuts</option>${Object.keys(ST).map(k=>`<option value="${k}" ${S.st===k?"selected":""}>${ST[k]}</option>`).join("")}</select>
  <select id="f_comp"><option value="">Complet / incomplet</option><option value="1" ${S.comp==="1"?"selected":""}>Complets</option><option value="0" ${S.comp==="0"?"selected":""}>Incomplets</option></select>
  <input id="f_from" type="date" value="${S.from}"><input id="f_to" type="date" value="${S.to}"></div>
  <div style="overflow-x:auto"><table><thead><tr>${th("nom","Nom complet")}<th>Contact</th>${th("titre","Projet")}${th("type_projet","Type")}${th("loc","Zone")}${th("superficie","Ha")}${th("created_at","Inscrit le")}${th("statut","Statut")}${th("nb","Documents")}<th></th></tr></thead><tbody>
  ${l.slice((S.page-1)*PAGE,S.page*PAGE).map(r=>`<tr><td>${esc(nom(r.c))}</td><td>${esc(r.c.telephone||"—")}<small>${esc(r.c.email||"")}</small></td><td>${esc(r.titre)}</td><td>${esc(r.type_projet||"—")}</td><td>${esc(r.localisation||"—")}</td><td>${esc(r.superficie||"—")}</td><td>${fmt(r.created_at)}</td><td>${chip(r.statut)}</td><td>${r.nb}/${REQ_DOCS}</td>
  <td style="white-space:nowrap"><button class="btn o" data-fiche="${esc(r.id)}">Voir la fiche</button> <button class="btn" data-as="${esc(r.id)}">Accéder au compte</button></td></tr>`).join("")||'<tr><td colspan="10" style="color:var(--mu)">Aucun résultat.</td></tr>'}</tbody></table></div>
  <div class="svf" style="justify-content:center;align-items:center"><button class="btn o" data-pg="-1">←</button> Page ${S.page} / ${pages} <button class="btn o" data-pg="1">→</button></div></div>`;
  const bind=(id,k,ev="onchange")=>$(id)[ev]=e=>{S[k]=e.target.value;S.page=1;svClients(true)};
  [["f_loc","loc"],["f_type","type"],["f_cat","cat"],["f_st","st"],["f_comp","comp"],["f_from","from"],["f_to","to"]].forEach(([i,k])=>bind(i,k));
  $("f_q").onchange=e=>{S.q=e.target.value;S.page=1;svClients(true)};
  $("svx").onclick=async()=>{ if(!l.length) return toast("Rien à exporter.");
    await xlsxStyled("ADEL-INVEST-clients-"+new Date().toISOString().slice(0,10)+".xlsx",[{name:"Clients",title:"Clients (liste filtrée)",widths:[26,18,30,30,24,24,12,14,16,12],
    rows:l.map(r=>({"Nom":nom(r.c),"Téléphone":r.c.telephone,"E-mail":r.c.email,"Projet":r.titre,"Type":r.type_projet,"Zone":r.localisation,"Superficie (ha)":num(r.superficie),"Inscrit le":fmt(r.created_at),"Statut":ST[r.statut]||r.statut,"Documents":r.nb+"/"+REQ_DOCS}))}]); };
  document.querySelectorAll("th[data-sort]").forEach(h=>h.onclick=()=>{S.dir=S.sort===h.dataset.sort?-S.dir:1;S.sort=h.dataset.sort;svClients(true)});
}

// ---------- 4. Fiche client ----------
async function signed(path,name,dl){ const s=await sb.storage.from(DOCS_BUCKET).createSignedUrl(path,60,dl?{download:name}:undefined); if(s.error){toast("Ouverture impossible : "+s.error.message);return null} return s.data.signedUrl; }
async function svFiche(id) {
  const r=D.rows.find(x=>x.id===id); if(!r) return svClients();
  const c=r.c, cid=r.user_id, w=canWrite();
  const [m,j,dl]=await Promise.all([sb.from("messages").select("*").or(`sender_id.eq.${cid},recipient_id.eq.${cid}`).order("created_at"),
    sb.from("journal_communications").select("*").eq("client_id",cid).order("created_at",{ascending:false}).limit(50),
    sb.from("journal_telechargements").select("*").eq("fiche",String(r.id)).order("created_at",{ascending:false}).limit(50)]);
  const dstat=f=>D.dst[`${cid}/${r.id}/${f.name}`]||{statut:"recu"};
  $("grid").innerHTML=`<div style="grid-column:1/-1;display:grid;gap:12px;min-width:0">
  <div><button class="btn o" id="bk">← Retour aux clients</button></div>
  <div class="card"><h4>${esc(nom(c))} — ${esc(r.titre)}</h4><div class="rows">${[["E-mail",c.email],["Téléphone",c.telephone],["Situation",catName(r.categorie)],["Type",r.type_projet],["Localisation",r.localisation],["Superficie",r.superficie?r.superficie+" ha":""],["Inscrit le",fmt(r.created_at)],["Description",r.description]].map(([k,v])=>`<div><b>${k} :</b><span>${esc(v||"—")}</span></div>`).join("")}</div>
  <p>Champs obligatoires : ${r.filled?"✓ remplis":"⚠ incomplets"} · Statut : ${chip(r.statut)}${r.motif_rejet?` <small>Motif : ${esc(r.motif_rejet)}</small>`:""}</p>
  ${w?`<div class="svf"><select id="ns">${Object.keys(ST).map(k=>`<option value="${k}" ${k===r.statut?"selected":""}>${ST[k]}</option>`).join("")}</select><button class="btn" id="sst">Changer le statut</button><button class="btn" data-as="${esc(r.id)}">Accéder au compte</button></div>`:""}</div>
  <div class="card"><h4>Documents insérés (${r.nb}/${REQ_DOCS})</h4>${r.files.map((f,i)=>{const s=dstat(f);return `<div class="li"><div>${esc(f.name.replace(/^\d+_/,""))}<small>${fmt(f.created_at)} · ${f.metadata?.size?(f.metadata.size/1048576).toFixed(2)+" Mo":""} · <span class="chip s-${s.statut}">${{recu:"Reçu",valide:"Validé",rejete:"Rejeté"}[s.statut]||s.statut}</span>${s.motif?" · "+esc(s.motif):""}</small></div>
  <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn o" data-prev="${i}">Aperçu</button><button class="btn o" data-dl="${i}">Télécharger</button>${w?`<button class="btn" data-ok="${i}">Valider</button><button class="btn d" data-ko="${i}">Rejeter</button>`:""}</div></div>`}).join("")||'<p style="color:var(--mu)">Aucun fichier. Statut : manquant.</p>'}<div id="prev"></div></div>
  <div class="card"><h4>Messages</h4><div style="display:grid;gap:8px;max-height:320px;overflow:auto">${(m.data||[]).map(x=>`<div class="msg-bubble ${x.sender_id===cid?"theirs":"mine"}"><b>${x.sender_id===cid?"Client":"Supervision"}</b><div style="white-space:pre-wrap">${esc(x.content)}</div><small>${messageTime(x.created_at)}</small></div>`).join("")||'<p style="color:var(--mu)">Aucun message.</p>'}</div>
  ${w?`<textarea id="mb" rows="3" placeholder="Écrire au client…"></textarea><button class="btn" id="ms">Envoyer</button>`:""}</div>
  <div class="card"><h4>Historique</h4><table><thead><tr><th>Date</th><th>Type</th><th>Détail</th></tr></thead><tbody>${[...(dl.data||[]).map(x=>[x.created_at,"Téléchargement",`${x.fichier||""} (${x.nom_complet||x.email||""})`]),...(j.data||[]).map(x=>[x.created_at,"WhatsApp",x.contenu])].sort((a,b)=>new Date(b[0])-new Date(a[0])).map(x=>`<tr><td>${messageTime(x[0])}</td><td>${x[1]}</td><td>${esc(x[2]||"")}</td></tr>`).join("")||'<tr><td colspan="3">Aucun historique.</td></tr>'}</tbody></table></div></div>`;
  $("bk").onclick=()=>svClients(true);
  const setDoc=async(i,statut,motif)=>{const f=r.files[i],path=`${cid}/${r.id}/${f.name}`;
    const {error}=await sb.from("document_statuts").upsert({fiche_id:String(r.id),path,statut,motif:motif||null,updated_by:user.id,updated_at:new Date().toISOString()},{onConflict:"path"});
    if(error) return toast("Erreur : "+error.message); D.dst[path]={statut,motif};
    sb.from("notifications").insert({user_id:cid,message:`Document « ${f.name.replace(/^\d+_/,"")} » ${statut==="valide"?"validé":"rejeté"+(motif?" : "+motif:"")}`}); svFiche(id);};
  document.querySelectorAll("[data-ok]").forEach(b=>b.onclick=()=>setDoc(+b.dataset.ok,"valide"));
  document.querySelectorAll("[data-ko]").forEach(b=>b.onclick=()=>{const mo=prompt("Motif du rejet (obligatoire) :"); if(mo&&mo.trim()) setDoc(+b.dataset.ko,"rejete",mo.trim());});
  document.querySelectorAll("[data-dl]").forEach(b=>b.onclick=async()=>{const f=r.files[+b.dataset.dl],n=f.name.replace(/^\d+_/,"");
    if(!(await logDl(n,r.id,"document"))) return; const u=await signed(`${cid}/${r.id}/${f.name}`,n,true); if(u) window.open(u,"_blank","noopener,noreferrer");});
  document.querySelectorAll("[data-prev]").forEach(b=>b.onclick=async()=>{const f=r.files[+b.dataset.prev],u=await signed(`${cid}/${r.id}/${f.name}`,f.name);
    if(u) $("prev").innerHTML=/\.(jpe?g|png)$/i.test(f.name)?`<img src="${esc(u)}" style="max-width:100%;margin-top:10px">`:`<iframe src="${esc(u)}" style="width:100%;height:480px;border:0;margin-top:10px"></iframe>`;});
  if(w){ $("sst").onclick=async()=>{const v=$("ns").value; let mo=null; if(v==="rejete"){mo=prompt("Motif du rejet (obligatoire) :"); if(!mo||!mo.trim()) return;}
      const {error}=await sb.from("fiches").update({statut:v,motif_rejet:mo,updated_at:new Date().toISOString()}).eq("id",r.id); if(error) return toast("Erreur : "+error.message);
      r.statut=v; r.motif_rejet=mo; sb.from("notifications").insert({user_id:cid,message:"Votre projet est passé à l'étape : "+(ST[v]||v)+(mo?" – "+mo:"")}); toast("Statut mis à jour."); svFiche(id);};
    $("ms").onclick=async()=>{const t=$("mb").value.trim(); if(!t) return; const {error}=await sb.from("messages").insert({sender_id:user.id,recipient_id:cid,subject:"Message ADEL INVEST",content:t}); if(error) return toast("Envoi impossible : "+error.message); svFiche(id);}; }
}

// ---------- Documents (vue globale) ----------
async function svDocs() {
  shell("Documents","<p>Chargement…</p>"); try{ await load(true);}catch(e){return fail("Documents",e);}
  const all=D.rows.flatMap(r=>r.files.map(f=>({r,f,s:(D.dst[`${r.user_id}/${r.id}/${f.name}`]||{statut:"recu"}).statut})));
  const draw=()=>{const q=$("dq").value.toLowerCase(),s=$("ds").value,l=all.filter(x=>(!s||x.s===s)&&JSON.stringify([nom(x.r.c),x.r.titre,x.f.name]).toLowerCase().includes(q));
    $("dtb").innerHTML=`<thead><tr><th>Date</th><th>Client</th><th>Fichier</th><th>Statut</th><th></th></tr></thead><tbody>${l.map(x=>`<tr><td>${fmt(x.f.created_at)}</td><td>${esc(nom(x.r.c))}</td><td>${esc(x.f.name.replace(/^\d+_/,""))}</td><td><span class="chip s-${x.s}">${{recu:"Reçu",valide:"Validé",rejete:"Rejeté"}[x.s]}</span></td><td><button class="btn o" data-fiche="${esc(x.r.id)}">Voir la fiche</button></td></tr>`).join("")||'<tr><td colspan="5">Aucun résultat.</td></tr>'}</tbody>`;};
  shell(`Documents (${all.length})`,`<div class="svf"><input id="dq" placeholder="Rechercher…"><select id="ds"><option value="">Tous statuts</option><option value="recu">Reçus</option><option value="valide">Validés</option><option value="rejete">Rejetés</option></select></div><div style="overflow-x:auto"><table id="dtb"></table></div>`);
  $("dq").oninput=draw; $("ds").onchange=draw; draw();
}

// ---------- 5. Accéder au compte (lecture seule) ----------
async function viewAs(rid) {
  const r=D.rows.find(x=>x.id===rid); if(!r||RO) return;
  const lg=await sb.from("admin_access_logs").insert({admin_id:user.id,client_id:r.user_id});
  if(lg.error) return toast("Accès refusé (journal indisponible) : "+lg.error.message);
  BK={user,profile,fiche,space,amc:activeMessageClientId};
  const nm=nom(r.c); RO=true; document.body.classList.add("ro");
  user={id:r.user_id,email:r.c.email,user_metadata:{}}; profile=r.c; fiche=r; space="client"; activeMessageClientId=null;
  const bar=document.createElement("div"); bar.id="roBar";
  bar.innerHTML=`<span>Vous consultez le compte de ${esc(nm)} en tant que superviseur</span><button class="btn" id="roBack" style="pointer-events:auto">Retour à la supervision</button>`;
  document.body.appendChild(bar);
  $("roBack").onclick=async()=>{ RO=false; document.body.classList.remove("ro"); bar.remove(); ({user,profile,fiche,space}=BK); activeMessageClientId=BK.amc; BK=null; $("hello").textContent="Bonjour "+nom(profile); await navigate("sv_clients"); };
  navigate("dash");
}

// ---------- Navigation ----------
const nav0 = navigate;
navigate = async function(view) {
  if (RO && !["dash","projet","docs","messages","detail","actualites"].includes(view)) view = "dash";
  if (!RO && isAdminSpace()) {
    const map = {dash:"sv_dash"}; if (space==="admin"&&map[view]) view=map[view]; if(view==="projet") view="sv_dash";
    if (view.startsWith("sv_")) {
      await nav0("sv_x"); setActiveMenu(view==="sv_dash"?"dash":view);
      return view==="sv_dash"?svDash():view==="sv_clients"?svClients():svDocs();
    }
  }
  if (!RO) document.querySelectorAll(".svm").forEach(a=>a.classList.toggle("hide",!isAdminSpace()));
  return nav0(view);
};
const out=$("out"); [["sv_clients","Clients"],["sv_docs","Documents"]].forEach(([v,t])=>{ const a=document.createElement("a"); a.href="#"; a.dataset.v=v; a.className="svm hide"; a.textContent=t;
  a.onclick=e=>{e.preventDefault();navigate(v)}; out.before(a); });
$("grid").addEventListener("click",e=>{ const b=e.target.closest("[data-fiche],[data-as],[data-pg]"); if(!b) return;
  if(b.dataset.fiche) svFiche(b.dataset.fiche); else if(b.dataset.as) viewAs(b.dataset.as); else { S.page=Math.max(1,S.page+ +b.dataset.pg); svClients(true); } });
if (typeof user!=="undefined" && user && !$("app").classList.contains("hide")) { setupSpaceSwitcher(); navigate("dash"); }
})();

