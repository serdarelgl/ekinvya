(() => {
  const categories = ["Taban gübresi", "Üst gübre", "Yaprak gübresi", "İlaç (genel)", "Herbisit", "Fungisit", "İnsektisit", "Tohum", "Mazot / Yakıt", "İşçilik", "Sulama", "Kira", "Makine / Hizmet", "Nakliye", "Diğer"];
  const $ = id => document.getElementById(id);
  const safe = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const amount = value => Number(String(value ?? "").trim().replace(",", ".")) || 0;
  const allSeason = "ALL";
  let pendingDelete = null;
  let editingCostId = null;
  let draftId = null;
  let saving = false;
  let opener = null;

  // Maliyet görünümü gizliyken de asistan ve parsel ekranlarından açılabilsin.
  const dialog = $("farmCostDialog");
  dialog.closest?.(".view")?.after(dialog);

  const fieldsNow = () => getFields();
  const costsNow = () => getCosts();
  const recordSeasonId = row => window.ekinvyaRecordSeasonId?.(row) || String(row.seasonId || String(row.date || "").slice(0, 4));
  const seasonLabel = id => window.ekinvyaSeasonLabel?.(id) || (String(id).includes("/") ? String(id) : String(id) + " sezonu");
  const seasonOptionsFor = fieldId => window.ekinvyaGetSeasonOptions?.(fieldId) || [];

  function uniqueSeasons(fields, costs) {
    const ids = new Set();
    fields.forEach(field => seasonOptionsFor(field.id).forEach(id => ids.add(String(id))));
    costs.forEach(row => {
      if (row.seasonId) ids.add(recordSeasonId(row));
    });
    return [...ids].sort((a, b) => {
      const startA = Number(String(a).match(/^\d{4}/)?.[0] || 0);
      const startB = Number(String(b).match(/^\d{4}/)?.[0] || 0);
      const endA = Number(String(a).match(/\/(\d{4})$/)?.[1] || startA);
      const endB = Number(String(b).match(/\/(\d{4})$/)?.[1] || startB);
      return endB - endA || startB - startA || b.localeCompare(a);
    });
  }

  function refreshSeasonFilter(fields, costs) {
    const select = $("farmCostYear"), previous = select.value;
    const seasons = uniqueSeasons(fields, costs);
    select.innerHTML = '<option value="ALL">Tüm sezonlar</option>' + seasons.map(id => '<option value="' + safe(id) + '">' + safe(seasonLabel(id)) + '</option>').join("");
    select.value = seasons.includes(previous) ? previous : (seasons[0] || allSeason);
  }

  function refreshFormSeasons(preferred) {
    const scope = $("farmCostFormField").value;
    const fields = fieldsNow().filter(field => scope === allSeason || String(field.id) === scope);
    const choices = uniqueSeasons(fields, costsNow());
    const date = $("farmCostFormDate").value;
    const dateSeason = draftId && date ? window.EkinvyaSeasonModel.defaultSeasonId(new Date(date + "T12:00:00")) : "";
    if (dateSeason && !choices.includes(dateSeason)) choices.unshift(dateSeason);
    const select = $("farmCostFormSeason"), previous = preferred || select.value;
    select.innerHTML = choices.map(id => '<option value="' + safe(id) + '">' + safe(seasonLabel(id)) + '</option>').join("");
    select.value = dateSeason || (choices.includes(previous) ? previous : (choices[0] || ""));
    select.disabled = choices.length === 0;
  }

  function refreshSelectors(fields, costs) {
    const fieldFilter = $("farmCostFieldFilter"), previousFilter = fieldFilter.value;
    fieldFilter.innerHTML = '<option value="ALL">Tüm parseller</option>' + fields.map(field => {
      const title = (field.name || "Parsel") + (field.crop ? " · " + field.crop : "");
      return '<option value="' + safe(field.id) + '">' + safe(title) + '</option>';
    }).join("");
    fieldFilter.value = fields.some(field => String(field.id) === previousFilter) ? previousFilter : allSeason;

    const formField = $("farmCostFormField"), previousFormField = formField.value;
    const firstOption = draftId ? '<option value="">Parsel seçin</option>' : '<option value="ALL">Tüm parsellere alanına göre dağıt</option>';
    formField.innerHTML = firstOption + fields.map(field => {
      return '<option value="' + safe(field.id) + '">' + safe(field.name || "Parsel") + ' · ' + safe(field.area) + ' da</option>';
    }).join("");
    formField.value = fields.some(field => String(field.id) === previousFormField) || (!draftId && previousFormField === allSeason)
      ? previousFormField
      : (draftId ? "" : fields.length === 1 ? String(fields[0].id) : allSeason);
    refreshSeasonFilter(fields, costs);

    const categorySelect = $("farmCostCategoryFilter"), categoryPrior = categorySelect.value;
    const usedCategories = [...new Set(costs.map(cost => cost.cat).filter(Boolean))];
    const allCategories = [...new Set([...categories, ...usedCategories])];
    categorySelect.innerHTML = '<option value="ALL">Tüm kategoriler</option>' + allCategories.map(category => '<option value="' + safe(category) + '">' + safe(category) + '</option>').join("");
    categorySelect.value = allCategories.includes(categoryPrior) ? categoryPrior : allSeason;
    const category = $("farmCostFormCategory"), previousCategory = category.value;
    category.innerHTML = (draftId ? '<option value="">Gider türü seçin</option>' : "") + categories.map(cat => '<option>' + safe(cat) + '</option>').join("");
    if (categories.includes(previousCategory)) category.value = previousCategory;
  }

  function totalForSeason(fields, seasonId) {
    if (!window.ekinvyaGetSeasonSummary) return { cost: 0, income: 0, harvestKg: 0, straw: 0, support: 0, other: 0 };
    const summaries = fields.flatMap(field => {
      const seasons = seasonId === allSeason ? seasonOptionsFor(field.id) : [seasonId];
      return [...new Set(seasons)].map(id => window.ekinvyaGetSeasonSummary(field.id, id));
    });
    return summaries.reduce((result, row) => ({
      cost: result.cost + amount(row.totalCost),
      income: result.income + amount(row.income),
      harvestKg: result.harvestKg + amount(row.harvestKg),
      straw: result.straw + amount(row.strawIncome),
      support: result.support + amount(row.supportIncome),
      other: result.other + amount(row.otherIncome)
    }), { cost: 0, income: 0, harvestKg: 0, straw: 0, support: 0, other: 0 });
  }

  function render() {
    const fields = fieldsNow(), costs = costsNow();
    refreshSelectors(fields, costs);
    const fieldFilter = $("farmCostFieldFilter").value;
    const seasonFilter = $("farmCostYear").value;
    const categoryFilter = $("farmCostCategoryFilter").value;
    const scopedFields = fields.filter(field => fieldFilter === allSeason || String(field.id) === fieldFilter);
    const scopedIds = new Set(scopedFields.map(field => String(field.id)));
    const scopedCosts = costs.filter(cost => scopedIds.has(String(cost.fieldId ?? cost.parcelId ?? cost.parcel_id))
      && (seasonFilter === allSeason || recordSeasonId(cost) === seasonFilter));
    const displayed = scopedCosts.filter(cost => categoryFilter === allSeason || cost.cat === categoryFilter);
    const total = scopedCosts.reduce((sum, row) => sum + amount(row.amount), 0);
    const area = scopedFields.reduce((sum, field) => sum + amount(field.area), 0);
    const areaReady = scopedFields.length > 0 && scopedFields.every(field => amount(field.area) > 0);
    const overview = totalForSeason(scopedFields, seasonFilter);
    const net = overview.income - total;

    $("farmCostTotal").textContent = fmt(total) + " ₺";
    $("farmCostPeriod").textContent = (seasonFilter === allSeason ? "Tüm sezonlar" : seasonLabel(seasonFilter)) + " · " + scopedFields.length + " parsel";
    $("farmCostPerDa").textContent = areaReady ? fmt(total / area) + " ₺/da" : "Alan eksik; dekara hesap yapılamıyor";
    $("farmGrossRevenue").textContent = fmt(overview.income) + " ₺";
    $("farmGrossNote").textContent = "Ürün " + fmt(Math.max(0, overview.income - overview.straw - overview.support - overview.other)) + " ₺ · saman " + fmt(overview.straw) + " ₺ · destek " + fmt(overview.support) + " ₺ · diğer " + fmt(overview.other) + " ₺";
    $("farmNetLabel").textContent = "GELİR − GİDER";
    $("farmNetResult").textContent = fmt(net) + " ₺";
    $("farmBreakEven").textContent = overview.harvestKg > 0
      ? "Kaydedilen gelir ve gider farkı · başabaş " + fmt(Math.max(0, (total - overview.straw - overview.support - overview.other) / overview.harvestKg)) + " ₺/kg"
      : "Kaydedilen gelir ve gider farkı · satış kaydı eksik olabilir";
    $("farmCostCalculationNote").textContent = areaReady
      ? "Sonuç = kaydedilen gelir − gider. Dekara maliyet toplam gider / " + fmt(area) + " da alan üzerinden hesaplanır. Gelir eksik olabilir."
      : "Tarla alanı eksik veya sıfır. Toplam tutar saklanır; dekara hesap için geçerli alan gerekir.";

    const byCategory = new Map();
    scopedCosts.forEach(row => byCategory.set(row.cat || "Diğer", (byCategory.get(row.cat || "Diğer") || 0) + amount(row.amount)));
    const categoryRows = [...byCategory].sort((a, b) => b[1] - a[1]);
    $("farmCostCategoryCount").textContent = categoryRows.length + " kategori";
    $("farmCostCategoryBars").innerHTML = categoryRows.length ? categoryRows.map(([category, sum]) => {
      const percent = total ? sum / total * 100 : 0;
      return '<div class="farm-cost-category-row"><div><strong>' + safe(category) + '</strong><span>' + fmt(sum) + ' ₺ · %' + fmt(percent) + '</span></div><div class="farm-cost-track" role="img" aria-label="' + safe(category) + ' gider payı yüzde ' + fmt(percent) + '"><i style="width:' + Math.max(0, Math.min(100, percent)) + '%"></i></div></div>';
    }).join("") : '<p class="emptyhint">Bu filtrelerde gider kaydı bulunmuyor.</p>';

    $("farmCostRowsSummary").textContent = displayed.length + " gider kaydı · " + (areaReady ? fmt(area) + " da kapsam alanı" : "alan bilgisi eksik") + " · toplam " + fmt(total) + " ₺";
    $("farmCostRows").innerHTML = displayed.length ? displayed.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).map(cost => {
      const field = fields.find(row => String(row.id) === String(cost.fieldId ?? cost.parcelId ?? cost.parcel_id));
      const confirmed = String(pendingDelete) === String(cost.id);
      const fieldArea = amount(field?.area);
      return '<tr><td>' + safe(cost.date ? new Date(cost.date + 'T12:00:00').toLocaleDateString("tr-TR") : "—") + '</td><td>' + safe(field?.name || "Parsel silinmiş") + '</td><td>' + safe(seasonLabel(recordSeasonId(cost))) + '</td><td><span class="pill">' + safe(cost.cat || "Diğer") + '</span></td><td class="farm-cost-description-cell">' + safe(cost.desc || "—") + '</td><td>' + (fieldArea > 0 ? fmt(amount(cost.amount) / fieldArea) + " ₺" : "Alan eksik") + '</td><td><strong>' + fmt(amount(cost.amount)) + ' ₺</strong></td><td><div class="farm-cost-row-actions"><button class="secondary" type="button" data-cost-edit="' + safe(cost.id) + '" aria-label="' + safe(field?.name || "Parsel") + ' ' + safe(cost.cat || "Diğer") + ' giderini düzenle">Düzenle</button><button class="farm-cost-delete" type="button" data-cost-delete="' + safe(cost.id) + '" aria-label="' + safe(field?.name || "Parsel") + ' ' + safe(cost.cat || "Diğer") + ' gider kaydını sil">' + (confirmed ? "Tekrar bas: sil" : "Sil") + '</button></div></td></tr>';
    }).join("") : '<tr><td colspan="8" class="emptyhint">Henüz gider kaydı yok. “Yeni gider ekle” düğmesiyle başlayabilirsin.</td></tr>';
  }

  function updateAmountPreview() {
    const scope = $("farmCostFormField").value;
    const fields = fieldsNow().filter(field => scope === allSeason || String(field.id) === scope);
    const raw = amount($("farmCostFormAmount").value);
    const unitMode = $("farmCostEntryMode").value === "unit";
    const area = fields.reduce((sum, field) => sum + amount(field.area), 0);
    const total = unitMode ? raw * area : raw;
    // Yazılan alana dokunma. Ara değerleri ve imleci korumak için yalnızca karşı alanı biçimlendir.
    if (unitMode) {
      $("farmCostTotalInput").value = raw > 0 && area > 0 ? total.toFixed(2) : "";
    } else {
      $("farmCostUnitInput").value = raw > 0 && area > 0 ? (total / area).toFixed(2) : "";
    }
    const preview = $("farmCostAmountPreview");
    if (draftId && !scope) preview.textContent = "Bu giderin ait olduğu parseli seçin.";
    else if (unitMode && area <= 0) preview.textContent = "₺/da girişi için geçerli parsel alanı gerekli.";
    else if (!raw && fields.some(field => amount(field.area) <= 0)) preview.textContent = "Alanı olmayan parselde toplam tutar kaydedilir; dekara maliyet alan girilince gösterilir.";
    else if (!raw) preview.textContent = scope === allSeason ? "Tutar, seçili sezonla birlikte kayıtlı parsellere alan payına göre dağıtılır." : "Toplam tutarı veya dekar başına değeri gir.";
    else preview.textContent = unitMode
      ? fmt(raw) + " ₺/da × " + fmt(area) + " da = " + fmt(total) + " ₺ toplam" + (fields.length > 1 ? " · " + fields.length + " parsele alan payına göre dağıtılır." : ".")
      : fmt(total) + " ₺ toplam" + (fields.length > 1 ? " · " + fields.length + " parsele alan payına göre dağıtılır." : (area > 0 ? " · " + fmt(total / area) + " ₺/da." : " · dekara hesap alan bilgisi bekliyor."));
  }

  function openDialog(fieldId, costId, draft = null) {
    if (saving || dialog.hidden === false) return false;
    const fields = fieldsNow();
    if (!fields.length) { toast("Önce Parsellerim bölümünden bir parsel ekle."); return false; }
    draftId = draft?.draftId || null;
    refreshSelectors(fields, costsNow());
    opener = document.activeElement;
    const form = $("farmCostForm");
    form.reset();
    editingCostId = costId == null ? null : String(costId);
    const editCost = editingCostId == null ? null : costsNow().find(row => String(row.id) === editingCostId);
    $("farmCostDialogTitle").textContent = draftId ? "Gider taslağını incele" : editCost ? "Gider kaydını düzenle" : "Yeni gider ekle";
    $("saveFarmCostButton").textContent = editCost ? "Değişikliği kaydet" : "＋ Gideri kaydet";
    $("farmCostFormField").disabled = Boolean(editCost);
    $("farmCostFormDate").value = editCost?.date || todayStr();
    $("farmCostFormCategory").value = editCost?.cat || categories[0];
    $("farmCostFormDescription").value = editCost?.desc || "";
    $("farmCostEntryMode").value = "total";
    $("farmCostFormAmount").value = "";
    $("farmCostTotalInput").value = editCost ? amount(editCost.amount).toFixed(2) : "";
    $("farmCostUnitInput").value = editCost?.unitAmount ? amount(editCost.unitAmount).toFixed(2) : "";
    if (draftId) {
      $("farmCostFormField").value = fields.some(field => String(field.id) === String(draft.fieldId)) ? String(draft.fieldId) : "";
      $("farmCostFormCategory").value = categories.includes(draft.category) ? draft.category : "";
      $("farmCostFormDate").value = draft.date || "";
      $("farmCostFormDescription").value = String(draft.description || "").slice(0, 120);
      const total = Number.isFinite(draft.amount) && draft.amount > 0 ? String(draft.amount) : "";
      $("farmCostFormAmount").value = total;
      $("farmCostTotalInput").value = total;
      refreshFormSeasons();
    } else if (editCost) {
      $("farmCostFormField").value = String(editCost.fieldId);
      refreshFormSeasons(recordSeasonId(editCost));
      $("farmCostFormAmount").value = String(editCost.amount);
    } else {
      $("farmCostFormDate").value = todayStr();
      $("farmCostFormField").value = fieldId && fields.some(field => String(field.id) === String(fieldId))
        ? String(fieldId)
        : ($("farmCostFieldFilter").value !== allSeason ? $("farmCostFieldFilter").value : (fields.length === 1 ? String(fields[0].id) : allSeason));
      refreshFormSeasons($("farmCostYear").value === allSeason ? undefined : $("farmCostYear").value);
    }
    $("farmCostDialog").hidden = false;
    document.body.classList.add("field-dialog-open");
    updateAmountPreview();
    $("farmCostFormField").focus();
    return true;
  }

  function openExpenseDraft(draft) {
    if (typeof draft?.draftId !== "string" || !draft.draftId) { toast("Gider taslağı bulunamadı."); return false; }
    if (costsNow().some(row => row.assistantDraftId === draft.draftId)) { toast("Bu gider taslağı zaten kaydedildi."); return false; }
    return openDialog(null, null, draft);
  }

  function closeDialog() {
    if (saving) return;
    $("farmCostDialog").hidden = true;
    $("farmCostFormField").disabled = false;
    document.body.classList.remove("field-dialog-open");
    editingCostId = null;
    draftId = null;
    $("farmCostDialogTitle").textContent = "Yeni gider ekle";
    $("saveFarmCostButton").textContent = "＋ Gideri kaydet";
    if (opener?.isConnected) opener.focus();
    opener = null;
  }

  function syncAndRefresh(previousOps, cost, deleted) {
    if (!cost?.id || !window.ekinvyaSyncCostLedgerChange) return true;
    const success = window.ekinvyaSyncCostLedgerChange(cost, deleted);
    if (!success && previousOps) window.ekinvyaSetOperations?.(previousOps);
    return success;
  }

  $("farmCostFieldFilter").addEventListener("change", () => { refreshFormSeasons(); render(); });
  $("farmCostYear").addEventListener("change", render);
  $("farmCostCategoryFilter").addEventListener("change", render);
  $("farmCostFormField").addEventListener("change", () => { refreshFormSeasons(); updateAmountPreview(); });
  $("farmCostFormDate").addEventListener("change", () => { if (draftId) refreshFormSeasons(); });
  $("farmCostFormSeason").addEventListener("change", updateAmountPreview);
  $("openFarmCostForm").addEventListener("click", () => openDialog());
  $("closeFarmCostForm").addEventListener("click", closeDialog);
  $("cancelFarmCostForm").addEventListener("click", closeDialog);
  $("farmCostDialog").addEventListener("click", event => { if (event.target === $("farmCostDialog")) closeDialog(); });
  $("farmCostDialog").querySelector(".field-dialog").addEventListener("keydown", event => {
    if (event.key === "Escape") { event.preventDefault(); closeDialog(); return; }
    if (draftId && event.key === "Enter" && event.target.tagName === "INPUT") { event.preventDefault(); return; }
    if (event.key !== "Tab") return;
    const items = [...$("farmCostDialog").querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled])')].filter(item => !item.closest("[hidden]"));
    if (!items.length) return;
    if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1).focus(); }
    else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0].focus(); }
  });

  $("farmCostForm").addEventListener("submit", async event => {
    event.preventDefault();
    if (saving || dialog.hidden || (draftId && event.submitter !== $("saveFarmCostButton"))) return;
    const scope = $("farmCostFormField").value, seasonId = $("farmCostFormSeason").value;
    if (draftId && (scope === allSeason || !scope || !categories.includes($("farmCostFormCategory").value))) {
      toast("Bir parsel ve gider türü seçin."); return;
    }
    const date = $("farmCostFormDate").value, entered = amount($("farmCostFormAmount").value);
    const selectedFields = fieldsNow().filter(field => scope === allSeason || String(field.id) === scope);
    const area = selectedFields.reduce((sum, field) => sum + amount(field.area), 0);
    const unitMode = $("farmCostEntryMode").value === "unit";
    if (!selectedFields.length || !date || !seasonId || !Number.isFinite(entered) || !(entered > 0)) {
      toast("Parsel, sezon, tarih ve geçerli bir tutar gerekli."); return;
    }
    if (scope === allSeason && selectedFields.some(field => !(amount(field.area) > 0))) {
      toast("Toplu dağıtım için tüm parsellerin alanı pozitif olmalı."); return;
    }
    if (unitMode && !(area > 0)) { toast("₺/da tutarı için geçerli parsel alanı gerekli."); return; }
    const rawTotal = unitMode ? entered * area : entered;
    if (!Number.isSafeInteger(Math.round(rawTotal * 100)) || Math.round(rawTotal * 100) < 1) { toast("Geçerli bir toplam gider tutarı girin."); return; }

    const previous = costsNow(),previousOps = window.ekinvyaGetOperations?.() || [],next = previous.slice();
    if (draftId && previous.some(row => row.assistantDraftId === draftId)) { toast("Bu gider taslağı zaten kaydedildi."); return; }
    if (editingCostId != null) {
      const index = next.findIndex(row => String(row.id) === editingCostId);
      if (index < 0) { toast("Düzenlenecek gider bulunamadı. Listeyi yenile."); return; }
      const old = next[index],field = selectedFields[0];
      next[index] = {...old,fieldId:field.id,seasonId,date,cat:$("farmCostFormCategory").value,desc:$("farmCostFormDescription").value.trim(),amount:Number(rawTotal.toFixed(2)),unitAmount:field && amount(field.area)>0?Number((rawTotal/amount(field.area)).toFixed(6)):null};
    } else {
      const totalCents = Math.round(rawTotal * 100);
      let allocations;
      try { allocations = window.EkinvyaSeasonModel.allocateCostCents(totalCents, selectedFields); }
      catch (error) { toast(error.message || "Gider seçili parsellere dağıtılamadı."); return; }
      const baseId = Date.now(),description = $("farmCostFormDescription").value.trim();
      allocations.forEach(({field,cents,unitAmount},index)=>{
        const totalAmount = cents/100;
        next.push({id:baseId+index,fieldId:field.id,seasonId,date,cat:$("farmCostFormCategory").value,desc:selectedFields.length>1?(description||"Toplu gider")+" · alan payı":description,amount:totalAmount,unitAmount,...(draftId ? {assistantDraftId:draftId} : {})});
      });
    }

    const wasEditing=editingCostId!=null,saveButton = $("saveFarmCostButton");
    saving=true;saveButton.disabled=true;saveButton.textContent="Buluta kaydediliyor…";
    let wrote = false;
    try {
      const cloud=window.ekinvyaCloud,client=window.ekinvyaSupabaseClient;
      if(!cloud||!client)throw new Error("Bulut bağlantısı bulunamadı. Yeniden giriş yapıp tekrar dene.");
      const {data:{user},error}=await client.auth.getUser();
      if(error||!user||!cloud.isReadyFor(user.id))throw new Error("Hesap verileri bulutla eşitleniyor. Birkaç saniye sonra tekrar dene.");
      if(!setCosts(next))throw new Error("Gider yerel kayda yazılamadı.");
      wrote = true;
      if(editingCostId!=null){
        const updated=next.find(row=>String(row.id)===editingCostId);
        if(!syncAndRefresh(previousOps,updated,false))throw new Error("Bağlı işlem kaydı güncellenemedi.");
      }
      await cloud.flush();
    } catch(error) {
      if(wrote) setCosts(previous);
      if(wrote&&wasEditing&&previousOps.length&&window.ekinvyaSetOperations)window.ekinvyaSetOperations(previousOps);
      render();
      toast(error.message||"Gider buluta kaydedilemedi. Formdaki bilgiler korunuyor.");
      return;
    } finally {saving=false;saveButton.disabled=false;saveButton.textContent=wasEditing?"Değişikliği kaydet":"＋ Gideri kaydet";}
    const savedDraft = draftId ? next.at(-1) : null;
    closeDialog();
    if (savedDraft) {
      const {assistantDraftId, id, fieldId, cat, date, amount, desc} = savedDraft;
      window.dispatchEvent(new CustomEvent("ekinvya:expense-draft-saved", {
        detail: {draftId: assistantDraftId, costId: id, fieldId: String(fieldId), category: cat, date, amount, description: desc}
      }));
    }
    render();
    if(typeof renderSeason==="function")renderSeason();
    if(typeof renderFields==="function")renderFields();
    toast(selectedFields.length>1?"Gider seçili sezonda parsellere alan payına göre dağıtıldı.":(wasEditing?"Gider kaydı ve sezon özeti güncellendi.":"Gider kaydedildi."));
  });

  for (const [mode, input] of [["total", $("farmCostTotalInput")], ["unit", $("farmCostUnitInput")]]) {
    input.addEventListener("input", () => {
      $("farmCostEntryMode").value = mode;
      $("farmCostFormAmount").value = input.value;
      updateAmountPreview();
    });
  }
  $("farmCostExport").addEventListener("click",()=>{
    const fields=fieldsNow(),fieldFilter=$("farmCostFieldFilter").value,seasonFilter=$("farmCostYear").value,categoryFilter=$("farmCostCategoryFilter").value;
    const names=new Map(fields.map(field=>[String(field.id),field]));
    const rows=costsNow().filter(cost=>(fieldFilter===allSeason||String(cost.fieldId)===fieldFilter)
      &&(seasonFilter===allSeason||recordSeasonId(cost)===seasonFilter)&&(categoryFilter===allSeason||cost.cat===categoryFilter));
    const cell=value=>{let text=String(value??"");if(/^[\s]*[=+@-]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"';};
    const csv=[["Tarih","Parsel","Üretim sezonu","Alan (da)","Kategori","Açıklama","Maliyet (₺/da)","Toplam (₺)"],...rows.map(cost=>{
      const field=names.get(String(cost.fieldId)),total=amount(cost.amount),fieldArea=amount(field?.area);
      return[cost.date||"",field?.name||"Parsel silinmiş",seasonLabel(recordSeasonId(cost)),fieldArea||"",cost.cat||"Diğer",cost.desc||"",fieldArea>0?total/fieldArea:"Alan eksik",total];
    })].map(row=>row.map(cell).join(";")).join("\r\n");
    const blob=new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),link=document.createElement("a");
    link.href=url;link.download="ekinvya-giderler-"+(seasonFilter===allSeason?"tum-sezonlar":seasonFilter.replace("/","-"))+".csv";link.click();URL.revokeObjectURL(url);
  });

  $("farmCostRows").addEventListener("click",event=>{
    const edit=event.target.closest("[data-cost-edit]"),button=event.target.closest("[data-cost-delete]");
    if(edit){openDialog(null,edit.dataset.costEdit);return}
    if(!button)return;
    const id=String(button.dataset.costDelete),cost=costsNow().find(row=>String(row.id)===id);
    if(String(pendingDelete)!==id){pendingDelete=id;render();toast("Silmek için aynı düğmeye yeniden bas.");return}
    pendingDelete=null;
    const previous=costsNow(),previousOps=window.ekinvyaGetOperations?.()||[];
    if(setCosts(previous.filter(row=>String(row.id)!==id))){
      if(!syncAndRefresh(previousOps,cost,true)){setCosts(previous);render();toast("Bağlı işlem değiştirilemedi; gider korundu.");return}
      render();if(typeof renderSeason==="function")renderSeason();if(typeof renderFields==="function")renderFields();toast("Gider silindi; sezon özeti güncellendi.");
    }
  });

  window.ekinvyaRenderFarmCosts=render;
  window.ekinvyaOpenFarmCostDialog=openDialog;
  window.ekinvyaOpenExpenseDraft=openExpenseDraft;
  render();
})();
