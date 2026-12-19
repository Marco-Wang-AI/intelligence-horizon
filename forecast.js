// Only a confirmed response changes the radar. Drafts live inside the dialog.
export function setupForecasts({ zh, submit, retry }) {
  const types = ["agi", "asi"];
  const dialog = document.querySelector("#forecast-dialog");
  const form = dialog.querySelector("form");
  const close = document.querySelector("#forecast-close");
  const save = document.querySelector("#forecast-save");
  const error = document.querySelector("#forecast-error");
  const removal = document.querySelector("#forecast-removal");
  const feedback = document.querySelector("#forecast-feedback");
  const hero = document.querySelector("[data-forecast-open=both]");
  const labels = zh ? {
    add: "填年份", start: "预测年份", edit: "我的预测", save: "保存预测", saving: "保存中…",
    loading: "正在读取预测…", reload: "重新读取", unavailable: "暂时无法读取之前的预测，请重试。",
    invalid: name => `请为 ${name} 输入四位年份。`,
    saved: "预测已保存", withdrawn: "预测已撤回", clear: "撤回预测",
    removal: name => `保存后将撤回 ${name} 的预测。`,
    failed: "未能确认保存结果，填写的年份已保留，请重试。",
    limit: "提交频繁，请稍后重试。", storage: "请允许浏览器保存网站数据后重试。",
  } : {
    add: "Add year", start: "Predict the years", edit: "My forecast", save: "Save forecast", saving: "Saving…",
    loading: "Loading your forecast…", reload: "Try again", unavailable: "Could not load your previous forecast.",
    invalid: name => `Enter a four-digit year for ${name}.`,
    saved: "Forecast saved", withdrawn: "Forecast withdrawn", clear: "Withdraw forecast",
    removal: name => `Saving will withdraw your ${name} forecast.`,
    failed: "Could not confirm the change. Your draft is still here. Please retry.",
    limit: "Too many attempts. Please try again shortly.", storage: "Allow site storage and try again.",
  };
  const input = type => document.getElementById("forecast-" + type);
  const clear = type => dialog.querySelector(`[data-forecast-clear="${type}"]`);
  const fields = types.map(input);
  let results;
  let pending = false;
  let readFailed = false;
  let feedbackTimer;
  let currentTarget = "agi";

  function summary({ year, count, median }) {
    if (!year) return zh ? "提交后可查看站内预测，满 5 份显示中位数。" :
      "Submit a year to see the site median once 5 forecasts are in.";
    if (zh) return `已收到 ${count} 份预测` + (median === null ? "，满 5 份显示中位数。" : "，中位数仅统计站内预测。");
    return `${count} site forecast${count === 1 ? "" : "s"}` + (median === null ? " · Median after 5 forecasts." : "");
  }

  function render(data) {
    if (!types.every(type => {
      const item = data?.[type];
      if (!item || !Number.isInteger(item.count) || item.count < 0) return false;
      if (item.year === null) return item.count === 0 && item.median === null;
      return Number.isInteger(item.year) && item.year >= 1000 && item.year <= 9999 && item.count > 0 &&
        (item.count < 5 ? item.median === null : Number.isFinite(item.median));
    })) throw new Error("invalid");
    results = data;
    readFailed = false;
    hero.textContent = types.some(type => results[type].year) ? labels.edit : labels.start;
    for (const type of types) {
      const item = data[type];
      const card = document.querySelector(`[data-years="${type}"]`);
      card.querySelector("[data-median]").textContent = item.median ?? "—";
      card.querySelector("[data-own-year]").textContent = item.year ?? labels.add;
      const button = card.querySelector("[data-forecast-open]");
      button.classList.toggle("has-year", !!item.year);
      button.setAttribute("aria-label", type.toUpperCase() + " · " + (item.year ? item.year + (zh ? " 年，修改预测" : ", edit forecast") : labels.add));
      document.querySelector(`[data-year-note="${type}"]`).textContent = summary(item);
    }
  }

  function message(text = "") {
    error.textContent = text;
    error.hidden = !text;
  }

  function changes() {
    const result = {};
    for (const type of types) {
      const raw = input(type).value.trim();
      if (raw !== String(results[type].year ?? "")) result[type] = raw ? Number(raw) : null;
    }
    return result;
  }

  function refresh() {
    for (const type of types) {
      input(type).disabled = pending || !results;
      clear(type).hidden = !input(type).value || pending;
    }
    close.disabled = pending;
    const edits = results ? changes() : {};
    const removed = Object.keys(edits).filter(type => edits[type] === null);
    removal.hidden = !removed.length;
    removal.textContent = removed.length ? labels.removal(removed.join(" / ").toUpperCase()) : "";
    save.textContent = pending ? labels.saving : !results ? (readFailed ? labels.reload : labels.loading) :
      removed.length && removed.length === Object.keys(edits).length ? labels.clear : labels.save;
    save.disabled = pending || (!results ? !readFailed : !Object.keys(edits).length);
  }

  function initializeDraft() {
    message(readFailed ? labels.unavailable : "");
    for (const type of types) {
      input(type).value = results?.[type].year ?? "";
      input(type).removeAttribute("aria-invalid");
    }
    refresh();
  }

  hero.setAttribute("aria-haspopup", "dialog");
  hero.textContent = labels.start;
  for (const type of types) {
    const card = document.querySelector(`[data-years="${type}"]`);
    card.classList.add("has-forecasts");
    card.querySelector("[data-survey-year]").hidden = true;
    card.querySelector("[data-site-year]").hidden = false;
    card.querySelector("[data-personal-year]").hidden = false;
    document.querySelector(`[data-year-note="${type}"]`).textContent = labels.loading;
  }
  for (const button of document.querySelectorAll("[data-forecast-open]")) {
    button.addEventListener("click", event => {
      event.preventDefault();
      currentTarget = button.dataset.forecastOpen === "asi" ? "asi" : "agi";
      feedback.hidden = true;
      initializeDraft();
      dialog.showModal();
      input(currentTarget).select();
    });
  }
  dialog.addEventListener("cancel", event => { if (pending) event.preventDefault(); });
  close.onclick = () => dialog.close();
  for (const type of types) {
    const field = input(type);
    field.addEventListener("input", () => {
      message();
      field.removeAttribute("aria-invalid");
      refresh();
    });
    clear(type).onclick = () => {
      field.value = "";
      field.dispatchEvent(new Event("input"));
      field.focus();
    };
  }

  form.onsubmit = async event => {
    event.preventDefault();
    if (pending) return;
    if (!results) {
      readFailed = false;
      message();
      refresh();
      await retry();
      return;
    }
    for (const field of fields) {
      if (field.value && !/^[1-9][0-9]{3}$/.test(field.value.trim())) {
        message(labels.invalid(field.name.toUpperCase()));
        field.setAttribute("aria-invalid", "true");
        field.focus();
        return;
      }
    }
    const edits = changes();
    if (!Object.keys(edits).length) return;
    pending = true;
    refresh();
    message();
    try {
      const data = await submit(edits);
      if (!Object.entries(edits).every(([type, year]) => data?.[type]?.year === year)) throw new Error("unconfirmed");
      render(data);
      dialog.close();
      const years = types.filter(type => results[type].year).map(type => type.toUpperCase() + " " + results[type].year);
      const withdrawn = Object.values(edits).every(year => year === null);
      feedback.textContent = withdrawn ? labels.withdrawn : [labels.saved, ...years].join(" · ");
      feedback.hidden = false;
      clearTimeout(feedbackTimer);
      feedbackTimer = setTimeout(() => { feedback.hidden = true; }, 3300);
    } catch (cause) {
      message(cause.message === "limit" ? labels.limit : cause.message === "storage" ? labels.storage : labels.failed);
    } finally {
      pending = false;
      refresh();
    }
  };
  return {
    get pending() { return pending || (dialog.open && !!results); },
    restore(data) {
      if (pending || (dialog.open && results)) return;
      render(data.forecasts);
      if (dialog.open) { initializeDraft(); input(currentTarget).select(); }
    },
    failed() {
      if (results) return;
      readFailed = true;
      document.querySelectorAll("[data-year-note]").forEach(note => { note.textContent = labels.unavailable; });
      if (dialog.open) initializeDraft();
    },
  };
}
