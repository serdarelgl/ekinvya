(() => {
  const el = id => document.getElementById(id);
  const dialog = el("dayDialog"), body = el("dayDialogBody");
  const TASK_KEY = "tarla360_tasks_v1";
  const paths = {
    home:"M3 10 12 3l9 7v11h-6v-7H9v7H3Z", fields:"m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
    plus:"M12 5v14M5 12h14", more:"M3 6h18M3 12h18M3 18h18", arrow:"M4 12h15m-6-6 6 6-6 6",
    close:"m6 6 12 12M6 18 18 6", calc:"M5 2h14v20H5zM8 6h8M8 10h.2M12 10h.2M16 10h.2M8 14h.2M12 14h.2M16 14v4M8 18h.2M12 18h.2",
    spark:"M10 3q1 9 9 10-8 1-9 9-1-8-9-9 8-1 9-10ZM19 2v6M16 5h6",user:"M4 21v-2a8 5 0 1 1 16 0v2M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
    weather:"M11 3V1M4 6 2 4m16 2 2-2M3 12H1m5 2a6 6 0 1 1 11-4M9 21a3 3 0 0 1-1-6 5.5 5.5 0 0 1 10.8-1A3.5 3.5 0 0 1 19 21Z",
    calendar:"M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-12 4h1m3 0h1m3 0h1m-9 4h1m3 0h1",
    book:"M12 6Q8 3 2 5v15q6-2 10 1 4-3 10-1V5q-6-2-10 1v15",
    wallet:"M21 10V6H5a2 2 0 0 1 0-4h13v4M3 4v15a2 2 0 0 0 2 2h16v-5M22 10h-6a3 3 0 0 0 0 6h6zM16 13h1",
    check:"m4 12 5 5L20 6",sat:"m3 6 3-3 5 5-3 3zM13 16l3-3 5 5-3 3zM9 14l-2 2M4 14a6 6 0 0 1 6 6M3 18a3 3 0 0 1 3 3m3-10 5-5 4 4-5 5zM16 8l4-4"
  };
  const icon = key => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+paths[key]+'"/></svg>';
  document.querySelectorAll("[data-icon]").forEach(node => { node.innerHTML = icon(node.dataset.icon); });
  const esc = escapeHtml;
  const niceDay = (iso, opts={day:"numeric",month:"short"}) => iso ?
    new Date(iso+"T12:00:00").toLocaleDateString("tr-TR",opts) : "";
  let user = "";
  const locked = () => document.body.matches(".auth-pending,.auth-locked");
  function tasks() {
    try {
      const values = JSON.parse(localStorage.getItem(TASK_KEY) || "[]");
      return Array.isArray(values) ? values.filter(t=>t && typeof t.title==="string" && typeof t.date==="string") : [];
    } catch { return []; }
  }
  function storeTasks(rows) {
    try {
      if (window.ekinvyaCloud && (!user || !window.ekinvyaCloud.isReadyFor(user))) {
        toast("Hesap eşitlenince tekrar dene.");
        return false;
      }
      localStorage.setItem(TASK_KEY,JSON.stringify(rows));
      window.ekinvyaCloud?.queueSave();
      render();
      return true;
    } catch {
      toast("İş kaydedilemedi. Cihaz depolamasını kontrol et.");
      return false;
    }
  }
  function model() {
    const fields = new Map(getFields().map(f=>[String(f.id),f]));
    for (const row of (window.ekinvyaGetParcels?.() || [])) {
      const key=String(row.id);
      if(!fields.has(key)) fields.set(key,row);
    }
    return EkinvyaInsights.build({ fields:[...fields.values()], costs:getCosts(), seasons:getSeasonData(), operations:getOperations(), tasks:tasks() });
  }
  const label = (m,id) => m.fields.find(f=>String(f.id)===String(id))?.name || "";
  const sprite = crop => ({"Buğday":"🌾","Arpa":"🌾","Ayçiçeği":"🌻","Kanola":"🌼","Mısır":"🌽"})[crop] || "🌱";

  // Mevsimsel ve bölgesel (Trakya) otomatik görev öneri motoru
  function getSeasonalSuggestions(m) {
    const month = Number((m.today || "").slice(5, 7)) || (new Date().getMonth() + 1);
    const existingKeys = new Set(
      [...tasks(), ...m.tasks].map(t => `${t.fieldId || ""}|${(t.title || "").trim().toLowerCase()}`)
    );
    const suggestions = [];
    const rules = [
      {
        crops: ["Buğday", "Arpa"],
        months: [12, 1],
        items: [
          { title: "Kışlık gelişim ve drenaj kontrolü", offsetDays: 3 },
          { title: "Toprak analizi hatırlatması", offsetDays: 10 },
          { title: "Üst gübreleme (üre) dönemi yaklaşımı", offsetDays: 25 }
        ]
      },
      {
        crops: ["Buğday", "Arpa"],
        months: [2, 3],
        items: [
          { title: "Üst gübreleme (azot) zamanlamasını kontrol et", offsetDays: 4 },
          { title: "Yabancı ot çıkışı ve saha kontrolü", offsetDays: 12 }
        ]
      },
      {
        crops: ["Kanola"],
        months: [12, 1, 2],
        items: [
          { title: "Rozet dönemi ve su birikintisi kontrolü", offsetDays: 5 }
        ]
      },
      {
        crops: ["Ayçiçeği"],
        months: [12, 1, 2, 3],
        items: [
          { title: "Toprak işleme ve taban hazırlığı", offsetDays: 14 },
          { title: "Tohum ve çeşit seçimi kontrolü", offsetDays: 21 }
        ]
      }
    ];

    const addDays = (iso, days) => {
      const d = new Date(iso + "T12:00:00");
      d.setDate(d.getDate() + days);
      return d.toISOString().slice(0, 10);
    };

    for (const field of m.fields) {
      if (!field.crop) continue;
      for (const rule of rules) {
        if (!rule.crops.includes(field.crop) || !rule.months.includes(month)) continue;
        for (const item of rule.items) {
          const key = `${field.id}|${item.title.toLowerCase()}`;
          if (existingKeys.has(key)) continue;
          existingKeys.add(key);
          suggestions.push({
            id: `sug-${field.id}-${item.title}`,
            title: item.title,
            fieldId: String(field.id),
            fieldName: field.name,
            crop: field.crop,
            date: addDays(m.today, item.offsetDays),
            suggested: true
          });
        }
      }
    }
    return suggestions;
  }

  function suggestedTaskRow(t) {
    const payload = esc(JSON.stringify({ title: t.title, fieldId: t.fieldId, date: t.date }));
    return `<button type="button" class="day-task" data-add-suggested="${payload}" style="border-style:dashed;opacity:.92;" title="Takvime eklemek için tıkla">
      <span class="day-date" style="background:#f0f7f2;color:#1f5e3e;"><b>${Number(t.date.slice(-2))}</b>${niceDay(t.date,{month:"short"})}</span>
      <span><b>${esc(t.title)}</b><small>${esc(t.fieldName || "Genel")} · ${esc(t.crop)} · Önerilen görev</small></span>
      <span style="font-size:.75rem;font-weight:600;color:#1f5e3e;white-space:nowrap;">+ Ekle</span>
    </button>`;
  }

  function fieldRow(f) {
    const crop = f.crop || "Ürün seçilmedi", sat = f.satellite;
    const cost = f.costCount ? (f.perDa == null ? fmt(f.cost)+" ₺" : fmt(f.perDa)+" ₺/da") : "";
    const status = f.planned ? "Ekim planlandı" : cost || "Gider girilmedi";
    const hint = sat.status==="low" ? "Uydu görüntüsü yetersiz" : sat.label;
    const be = f.breakEven ? " · " + f.breakEven.label : "";
    const detail = f.planned
      ? niceDay(f.plantingDate,{day:"numeric",month:"long",year:"numeric"})+(cost?" · "+cost:"")
      : f.costCount ? fmt(f.cost)+" ₺ gider" + be : "Bu sezon";
    return `<button class="day-field" data-field="${esc(f.id)}" type="button">
      <span class="day-crop" aria-hidden="true">${sprite(crop)}</span>
      <span class="day-field-name"><b>${esc(crop)}</b><small>${esc(f.name)} · ${fmt(f.area)} da</small></span>
      <span class="day-price ${f.planned ? "is-plan" : ""}"><b>${esc(status)}</b><small>${esc(detail)}</small></span>
      <span class="day-sat ${sat.status}" title="${esc(sat.detail)}">${icon("sat")}${esc(hint)}${sat.date?" · "+niceDay(sat.date):""}</span>
    </button>`;
  }
  function taskRow(t) {
    const manual=t.source==="manual", txt=esc(t.title), date=niceDay(t.date,{day:"numeric",month:"short",year:"numeric"});
    return `<button type="button" class="day-task" ${manual?'data-toggle-task="'+esc(t.id)+'"':'data-field="'+esc(t.fieldId || '')+'"'}>
      <span class="day-date"><b>${Number(t.date.slice(-2))}</b>${niceDay(t.date,{month:"short"})}</span>
      <span><b>${txt}</b><small>${esc(t.fieldName || "Genel")} · ${date}</small></span>
      ${manual?'<span class="day-check" aria-label="'+(t.done?"Yeniden aç":"Tamamla")+'">'+(t.done?icon("check"):"")+'</span>':icon("arrow")}
    </button>`;
  }
  function render() {
    if (locked()) return;
    const m=model();
    el("todayDate").textContent=niceDay(m.today,{weekday:"long",month:"long",day:"numeric",year:"numeric"});
    el("daySeason").textContent=m.seasonId+" sezonu";
    el("dayCount").textContent=m.fields.length;
    el("dayCost").textContent=fmt(m.total)+" ₺";
    el("dayFacts").textContent=m.fields.length+" tarla  ·  "+fmt(m.area)+" da  ·  "+m.costCount+" gider kaydı";
    el("dayFields").innerHTML=m.fields.slice(0,4).map(fieldRow).join("") || '<p class="day-empty">İlk tarlanı eklediğinde ürününü ve dekar maliyetini burada görebilirsin.</p>';

    const plannedHtml = m.tasks.slice(0,3).map(taskRow).join("");
    const suggestions = getSeasonalSuggestions(m).slice(0, Math.max(2, 4 - m.tasks.slice(0,3).length));
    const suggestedHtml = suggestions.length
      ? '<p style="margin:10px 0 4px;font-size:.78rem;color:#5b6b62;font-weight:600;">Mevsimsel öneriler (tek tıkla ekle)</p>' + suggestions.map(suggestedTaskRow).join("")
      : "";

    el("dayTasks").innerHTML = (plannedHtml + suggestedHtml) || '<p class="day-empty">Yaklaşan iş yok. Bir saha kontrolü veya ekim tarihi planlayabilirsin.</p>';
  }
  function pop(title,html) {
    el("dayDialogTitle").textContent=title;
    body.innerHTML=html;
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
  }
  const menus = {
    record:["Kayıt ekle",["expense","wallet","Gider ekle"],["compose","spark","Asistana gider yaz"],["task","calendar","Tarla işi planla"],["harvest","fields","Hasat miktarı gir"],["field","fields","Yeni tarla ekle"],["npk","calc","NPK hesabı yap"]],
    accounts:["Hesaplar",["costs","wallet","Maliyet tablosu"],["npk","calc","NPK hesaplayıcı"],["reports","book","Kayıtlı hesaplar"],["season","calendar","Sezon takibi"]],
    other:["Diğer",["ai","spark","Ekinvya Asistan"],["calendar","calendar","İş takvimi"],["weather","weather","Hava durumu"],["cultivation","book","Yetiştiricilik rehberi"],["profile","user","Profil ve hesap"]]
  };
  function menu(key) {
    if(key==="calendar")return calendar();
    const [title,...links]=menus[key];
    pop(title,links.map(([action,glyph,name])=>'<button class="day-choice" data-day="'+action+'">'+icon(glyph)+'<span>'+name+'</span>'+icon("arrow")+'</button>').join(""));
  }
  function calendar() {
    const m=model();
    const suggestions = getSeasonalSuggestions(m);
    const history=tasks().filter(t=>t.done||t.date<m.today).sort((a,b)=>b.date.localeCompare(a.date)).map(t=>taskRow({...t,source:"manual",fieldName:label(m,t.fieldId)}));
    pop("İş takvimi",'<button class="day-primary" data-day="task">＋ İş ekle</button><p>Bekleyen işler</p>'+
      (m.tasks.map(taskRow).join("")||"<small>Yaklaşan iş yok.</small>")+
      (suggestions.length?"<p>Mevsimsel öneriler</p>"+suggestions.map(suggestedTaskRow).join(""):"")+
      (history.length?"<p>Geçmiş ve tamamlanan işler</p>"+history.join(""):""));
  }
  function taskForm() {
    const m=model();
    pop("Tarla işi planla",`<form id="dayTaskForm">
      <label>İş adı<input name="title" required maxlength="90" placeholder="Örn. Tarlayı kontrol et"></label>
      <label>Tarla<select name="fieldId"><option value="">Genel</option>${m.fields.map(f=>'<option value="'+esc(f.id)+'">'+esc(f.name)+'</option>').join("")}</select></label>
      <label>Tarih<input type="date" name="date" min="${m.today}" value="${m.today}" required></label>
      <button class="day-primary">İşi kaydet</button></form>`);
    body.querySelector("input").focus();
  }
  body.addEventListener("submit",e=>{
    if(e.target.id!=="dayTaskForm")return;
    e.preventDefault();
    const row=Object.fromEntries(new FormData(e.target));
    row.title=row.title.trim();
    if(!row.title){
      const input=e.target.elements.title;
      input.value="";input.reportValidity();return;
    }
    if(storeTasks([...tasks(),{...row,id:crypto.randomUUID(),done:false}])){dialog.close();toast("İş takvimine eklendi.");}
  });
  function ask(text,fieldId="",open=false) {
    if(locked())return false;
    const m=model(),draft=EkinvyaExpenseDraft.parse(text,m.fields,fieldId,new Date());
    const reply=draft?"Gider taslağını hazırladım. Bilgileri kontrol et ve kaydet.":EkinvyaInsights.answer(text,m,fieldId);
    if(!reply)return false;
    if(open){showView("ai");el("aiParcelSelect").value=fieldId||"";}
    aiDisplayMessages.push({role:"user",content:text},{role:"assistant",content:reply,draft,local:true});
    el("aiModelName").textContent="Kayıtların · cihazda";
    if(!open){el("aiPrompt").value="";el("aiCharacterCount").textContent="0 / 3000";}
    renderAiMessages();
    setAiStatus(draft?"Henüz kaydedilmedi. Onaylamak için taslağı aç.":"Mevcut kayıtlarından hesaplandı. Bu soru Gemini’ye gönderilmedi.");
    if(open || innerWidth<=720) requestAnimationFrame(()=>el("aiMessages").scrollIntoView({block:"center"}));
    return true;
  }
  function draftCard(article,draft) {
    const card = document.createElement("div");
    card.className="day-draft";
    const field=label({fields:getFields()},draft.fieldId);
    card.innerHTML='<strong>'+(draft.saved?"Gider kaydedildi":"Gider taslağı")+'</strong>';
    for(const [name,value] of [["Tarla",field||"Tarla seç"],["Kategori",draft.category||"Kategori seç"],["Tarih",niceDay(draft.date,{day:"numeric",month:"long",year:"numeric"})||"Tarih gir"],["Tutar",draft.amount>0?fmt(draft.amount)+" ₺":"Tutar gir"]]){
      const line=document.createElement("div"), tag=document.createElement("span"), val=document.createElement("b");
      tag.textContent=name;val.textContent=value;line.append(tag,val);card.append(line);
    }
    if(!draft.saved){
      const open=document.createElement("button");
      open.type="button";open.className="day-primary";open.textContent="Taslağı incele";
      open.onclick=()=>window.ekinvyaOpenExpenseDraft(draft);
      card.append(open);
    }
    article.append(card);
  }
  window.addEventListener("ekinvya:expense-draft-saved",({detail})=>{
    const message=aiDisplayMessages.find(m=>m.draft?.draftId===detail.draftId);
    if(!message)return;
    message.draft={...detail,saved:true};
    message.content="Onayladığın gider kaydedildi.";
    renderAiMessages();render();setAiStatus("Maliyet tablosu güncellendi.");
  });
  const example="Bugün buğday tarlama 3.000 liralık mazot harcadım.";
  function compose(text) {
    showView("ai");
    if(el("aiSendButton").disabled)return;
    el("aiParcelSelect").value="";
    el("aiPrompt").value=text;
    el("aiPrompt").dispatchEvent(new Event("input"));
    el("aiPrompt").focus();
    el("aiPrompt").scrollIntoView({block:"center"});
  }
  el("dayAsk").addEventListener("submit",event=>{
    event.preventDefault();
    const text=el("dayQuestion").value.trim();
    if(!text)return;
    if(el("aiSendButton").disabled){toast("Önceki yanıtı bekle.");return;}
    if(!ask(text,"",true))compose(text);
    el("dayQuestion").value="";
  });
  document.addEventListener("click",event=>{
    const b=event.target.closest("button");
    if(!b)return;
    const {menu:key,day,field,toggleTask,addSuggested,shot}=b.dataset;
    if(shot){
      document.querySelectorAll("[data-shot]").forEach(node=>node.setAttribute("aria-pressed",String(node===b)));
      el("visitShot").src=el("visitZoom").href="./assets/ekinvya-"+shot+".jpg";
      el("visitShot").alt="Örnek verilerle Ekinvya "+b.textContent+" ekranı";
      return;
    }
    if(locked())return;
    if(key)return menu(key);
    if(addSuggested){
      try {
        const item = JSON.parse(addSuggested);
        if(storeTasks([...tasks(), { title: item.title, fieldId: item.fieldId, date: item.date, id: crypto.randomUUID(), done: false }])){
          if(dialog.open) calendar();
          toast("Önerilen görev iş takvimine eklendi.");
        }
      } catch {
        toast("Görev eklenemedi.");
      }
      return;
    }
    if(field){
      dialog.close();
      showView("fields");
      if(!window.ekinvyaShowParcelDetail?.(field))focusField(field);
      return;
    }
    if(toggleTask){
      const next=tasks().map(t=>String(t.id)===toggleTask?{...t,done:!t.done}:t);
      if(storeTasks(next)){
        if(dialog.open)calendar();
        else toast("İş takvimi güncellendi.");
      }
      return;
    }
    if(b.dataset.harvest){
      dialog.close();showView("season");openField(b.dataset.harvest);
      requestAnimationFrame(()=>{el("siHarvest").focus({preventScroll:true});el("seasonInfoPanel").scrollIntoView({block:"center"});});
      return;
    }
    if(!day)return;
    if(day==="task")return taskForm();
    if(day==="calendar")return calendar();
    dialog.close();
    if(day==="close")return;
    if(day==="expense"){
      if(!getFields().length)return pop("Önce bir tarla ekle",'<p>Giderini bir tarlaya bağlamak için parsel oluştur.</p><button data-day="field" class="day-primary">Tarla ekle</button>');
      return window.ekinvyaOpenFarmCostDialog();
    }
    if(day==="compose" || day==="example")return compose(day==="example"?example:"");
    if(day==="harvest"){
      const fields=getFields();
      const choices=fields.map(f=>'<button class="day-choice" data-harvest="'+esc(f.id)+'">'+icon("fields")+'<span>'+esc(f.name)+' · '+esc(f.crop||"Ürün seç")+'</span>'+icon("arrow")+'</button>').join("");
      pop("Hasat için tarlayı seç",choices||'<p>Önce bir tarla ekle.</p><button data-day="field" class="day-primary">Tarla ekle</button>');
      return;
    }
    if(day==="field"){
      showView("fields");
      if(!window.ekinvyaOpenTarlaHaritaStudyosu?.())openFieldDialog("new");
      return;
    }
    showView(day);
  });
  window.addEventListener("ekinvya:view-changed",({detail:{view}})=>{
    if(view!=="ai")stopDictation();
    if(view==="dashboard")render();
    for(const key of ["accounts","other"]){
      const button=el("mobilebar").querySelector('[data-menu="'+key+'"]');
      button.classList.toggle("active",menus[key].slice(1).some(entry=>entry[0]===view));
    }
  });
  for(const name of ["fields-updated","costs-updated","parcels-updated"]){
    window.addEventListener("ekinvya:"+name,()=>{if(el("view-dashboard").classList.contains("active"))render()});
  }
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)render()});
  function clearSession(){
    user="";
    stopDictation();
    aiSessionVersion++;
    aiDisplayMessages.length=0;aiConversation.length=0;
    clearAiImage();renderAiMessages();
    el("aiPrompt").value="";el("dayQuestion").value="";el("aiParcelSelect").value="";
    el("aiCharacterCount").textContent="0 / 3000";el("aiModelName").textContent="Kayıtlarım ve Gemini";
    setAiStatus("Yeni bir soru sorabilirsin.");
    dialog.close();body.replaceChildren();
    if(!el("farmCostDialog").hidden)el("cancelFarmCostForm").click();
  }
  function startSession(id){
    if(user && user!==id)clearSession();
    user=id;
  }
  let recognition=null;
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  const mic=el("dayDictate");
  function stopDictation(){
    const active=recognition;
    recognition=null;
    active?.abort();
    mic.textContent="Sesle yaz";
  }
  if(Speech){
    mic.hidden=false;
    mic.addEventListener("click",()=>{
      if(recognition){stopDictation();setAiStatus("Sesle giriş durdu.");return;}
      pop("Sesle yaz",'<p>Tarayıcın konuşmayı yazıya çevirmek için sesi kendi hizmet sağlayıcısına iletebilir. Yalnızca söylemek istediğin cümleyi oku. Metni kontrol ettikten sonra kendin gönder.</p><button class="day-primary" id="dayListen">Dinlemeyi başlat</button>');
      el("dayListen").onclick=()=>{
        dialog.close();
        if(locked() || el("aiPrompt").disabled)return;
        try{
          const speech=new Speech();
          recognition=speech;
          speech.lang="tr-TR";speech.continuous=false;speech.interimResults=false;
          let received=false;
          speech.onresult=event=>{
            if(recognition!==speech || locked())return;
            const prompt=el("aiPrompt");
            const words=event.results[0][0].transcript;
            prompt.value=(prompt.value+" "+words).trim().slice(0,3000);
            prompt.dispatchEvent(new Event("input"));prompt.focus();received=true;
            setAiStatus("Metni kontrol et. Henüz gönderilmedi.");
          };
          speech.onerror=()=>{
            if(recognition!==speech)return;
            received=true;
            setAiStatus("Ses alınamadı. Metni yazabilir veya klavyenin mikrofonunu kullanabilirsin.","error");
          };
          speech.onend=()=>{
            if(recognition!==speech)return;
            recognition=null;mic.textContent="Sesle yaz";
            if(!received)setAiStatus("Konuşma algılanmadı. Yeniden deneyebilirsin.");
          };
          speech.start();
          mic.textContent="Durdur";setAiStatus("Dinliyorum…");
        }catch{stopDictation();setAiStatus("Bu tarayıcıda sesle giriş başlatılamadı.","error");}
      };
    });
    el("aiForm").addEventListener("submit",stopDictation,true);
  }
  window.ekinvyaDay={ask,draftCard,render,tasks,storeTasks,startSession,clearSession};
  async function loadWeatherStrip() {
    const strip = el("dayWeatherStrip");
    if (!strip || locked() || !navigator.onLine) return;
    const fields = model().fields;
    let lat = null, lon = null;
    for (const f of fields) {
      const fLat = Number(f.latitude ?? f.lat), fLon = Number(f.longitude ?? f.lon ?? f.lng);
      if (Number.isFinite(fLat) && Number.isFinite(fLon) && fLat !== 0) { lat = fLat; lon = fLon; break; }
    }
    if (lat == null || lon == null) return;
    try {
      const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m,precipitation`);
      if (!res.ok) return;
      const data = await res.json();
      const cur = data?.current;
      if (!cur) return;
      const temp = Math.round(cur.temperature_2m);
      const wind = Math.round(cur.wind_speed_10m);
      const rain = Number(cur.precipitation || 0);
      const sprayOk = wind <= 15 && rain === 0;
      const statusText = sprayOk ? "İlaçlamaya uygun" : (rain > 0 ? "Yağışlı · ilaçlama uygun değil" : "Rüzgârlı · ilaçlamaya uygun değil");
      strip.textContent = `${rain > 0 ? "🌧" : "☁"} ${temp}°C · Rüzgâr ${wind} km/s · ${statusText}`;
      strip.style.display = "flex";
      strip.hidden = false;
      const btn = el("dayWeather");
      if (btn) btn.textContent = `${temp}°C · ${wind} km/s`;
    } catch {}
  }
  loadWeatherStrip();
  render();
})();
