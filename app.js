(() => {
  "use strict";

  const DEFAULT_STATE = {
    settings: {
      githubUsername: "arsanygeniusmina-star",
      githubToken: "",
      vercelToken: "",
      vercelTeamId: "team_CFwpXUsgbasM2Se1NcmPQcjM",
      vercelTeamSlug: "arsear",
      refreshMinutes: 5
    },
    vercelProjects: [],
    githubRepos: [],
    manualItems: [],
    hiddenIds: [],
    overrides: {},
    sync: { vercel: null, github: null, last: null, vercelError: "", githubError: "" }
  };

  let state = structuredClone(DEFAULT_STATE);
  let view = "vercel";
  let layout = "grid";
  let query = "";
  let filter = "all";
  let sort = "updated";
  let syncing = false;
  let autoTimer = null;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const hasExtensionStorage = !!(globalThis.chrome && chrome.storage && chrome.storage.local);

  async function loadState() {
    try {
      if (hasExtensionStorage) {
        const result = await chrome.storage.local.get("atlasState");
        if (result.atlasState) state = mergeState(result.atlasState);
      } else {
        const raw = localStorage.getItem("arsear-project-atlas");
        if (raw) state = mergeState(JSON.parse(raw));
      }
    } catch (error) {
      console.warn("Project Atlas could not load local preferences.", error);
    }
  }

  function mergeState(saved) {
    return {
      ...structuredClone(DEFAULT_STATE),
      ...saved,
      settings: { ...DEFAULT_STATE.settings, ...(saved.settings || {}) },
      sync: { ...DEFAULT_STATE.sync, ...(saved.sync || {}) },
      vercelProjects: Array.isArray(saved.vercelProjects) ? saved.vercelProjects : [],
      githubRepos: Array.isArray(saved.githubRepos) ? saved.githubRepos : [],
      manualItems: Array.isArray(saved.manualItems) ? saved.manualItems : [],
      hiddenIds: Array.isArray(saved.hiddenIds) ? saved.hiddenIds : [],
      overrides: saved.overrides && typeof saved.overrides === "object" ? saved.overrides : {}
    };
  }

  async function saveState() {
    try {
      if (hasExtensionStorage) {
        await chrome.storage.local.set({ atlasState: state });
      } else {
        localStorage.setItem("arsear-project-atlas", JSON.stringify(state));
      }
    } catch (error) {
      toast("Could not save browser settings: " + error.message, "error");
    }
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[char]));
  }

  function cleanURL(value) {
    try {
      const url = new URL(value);
      return ["https:", "http:"].includes(url.protocol) ? url.href : "";
    } catch {
      return "";
    }
  }

  function shortDate(value) {
    if (!value) return "No date";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Recently";
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date);
  }

  function timeAgo(value) {
    if (!value) return "Awaiting sync";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Recently";
    const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
    if (seconds < 60) return "Just now";
    if (seconds < 3600) return Math.floor(seconds / 60) + "m ago";
    if (seconds < 86400) return Math.floor(seconds / 3600) + "h ago";
    if (seconds < 604800) return Math.floor(seconds / 86400) + "d ago";
    return shortDate(date);
  }

  function initials(name) {
    const parts = String(name || "A").replace(/[^a-zA-Z0-9 -]/g, " ").trim().split(/[\s-]+/).filter(Boolean);
    return (parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] || "A").slice(0, 2)).toUpperCase();
  }

  function toast(message, kind = "success") {
    const node = document.createElement("div");
    node.className = "toast " + kind;
    node.textContent = message;
    $("#toast-stack").appendChild(node);
    window.setTimeout(() => node.remove(), 3400);
  }

  function getCollection() {
    const base = view === "vercel" ? state.vercelProjects : state.githubRepos;
    const manual = state.manualItems.filter((item) => item.collection === view);
    return [...base, ...manual].filter((item) => !state.hiddenIds.includes(item.id));
  }

  function displayItem(item) {
    const override = state.overrides[item.id] || {};
    return { ...item, ...override, title: override.title || item.title, description: override.description ?? item.description, url: cleanURL(override.url || item.url || "") };
  }

  function getFilteredItems() {
    let items = getCollection().map(displayItem);
    if (filter === "private") items = items.filter((item) => item.private === true);
    if (filter === "public") items = items.filter((item) => item.private === false);
    if (filter === "custom") items = items.filter((item) => item.source === "manual");
    if (query.trim()) {
      const needle = query.trim().toLowerCase();
      items = items.filter((item) => [item.title, item.description, item.language, item.framework, item.fullName, item.status, ...(item.topics || [])].filter(Boolean).join(" ").toLowerCase().includes(needle));
    }
    items.sort((a, b) => {
      if (sort === "name") return String(a.title).localeCompare(String(b.title));
      if (sort === "created") return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
    });
    return items;
  }

  function currentCount(collection) {
    return collection.filter((item) => !state.hiddenIds.includes(item.id)).length;
  }

  function getOpenURL(item) {
    if (item.url) return item.url;
    if (item.source === "vercel") return "https://vercel.com/" + encodeURIComponent(state.settings.vercelTeamSlug || "arsear") + "/" + encodeURIComponent(item.slug || item.title);
    return item.htmlUrl || "https://github.com/" + (item.fullName || "");
  }

  function renderCard(rawItem, index) {
    const item = displayItem(rawItem);
    const color = item.source === "github" ? "violet" : item.source === "manual" ? "mint" : "cyan";
    const badge = item.source === "github"
      ? (item.private ? "PRIVATE" : "PUBLIC")
      : item.source === "manual" ? "CUSTOM ENTRY" : (item.status || "VERCEL PROJECT");
    const badgeClass = item.private ? "private" : item.source === "manual" ? "neutral" : item.source === "github" ? "public" : "";
    const meta = item.source === "github"
      ? (item.language || (item.fork ? "Forked repository" : "Repository"))
      : item.source === "manual" ? "Personal collection" : (item.framework || "Web application");
    const updated = item.updatedAt ? timeAgo(item.updatedAt) : "Added manually";
    const openLabel = item.source === "github" ? "View repository" : "Open project";
    const detail = item.source === "github" ? (item.fullName || "GitHub repository") : item.source === "manual" ? "Personal gallery entry" : "Vercel workspace";
    const mark = initials(item.title);
    const artVariants = ["planet", "glass", "orbit", "avatar", "terrain", "matrix", "portal", "wave"];
    const artHash = Array.from(String(item.id || item.title)).reduce((total, char) => (total * 31 + char.charCodeAt(0)) >>> 0, 7);
    const art = artVariants[artHash % artVariants.length];
    const artNumber = String(index + 1).padStart(2, "0");
    const artLabel = item.source === "github" ? "SOURCE / OBJECT" : item.source === "manual" ? "PERSONAL / PIECE" : "LIVE / EXPERIENCE";
    return `
      <article class="project-card" data-id="${escapeHTML(item.id)}" style="--card-accent:var(--${color});--card-glow:${color === "violet" ? "rgba(163,135,255,.14)" : color === "mint" ? "rgba(110,228,188,.12)" : "rgba(84,196,255,.13)"};--mark-a:${color === "violet" ? "rgba(155,130,255,.23)" : color === "mint" ? "rgba(104,223,183,.20)" : "rgba(89,194,239,.21)"}">
        <div class="card-art art-${art}" aria-hidden="true">
          <span class="art-kicker">ARSEAR / INFINITE COLLECTION</span>
          <span class="art-index">${artNumber}</span>
          <div class="art-grid-lines"></div>
          <div class="art-ring"></div>
          <div class="art-sphere"></div>
          <div class="art-object"><span>${escapeHTML(mark)}</span></div>
          <span class="art-caption">${escapeHTML(artLabel)}</span>
          <span class="art-star">✳</span>
        </div>
        <div class="card-head">
          <div class="project-mark">${escapeHTML(mark)}</div>
          <span class="status-chip ${badgeClass}">${escapeHTML(badge)}</span>
        </div>
        <h3>${escapeHTML(item.title || "Untitled project")}</h3>
        <p class="card-description">${escapeHTML(item.description || detail)}</p>
        <div class="card-meta">
          <span>${escapeHTML(meta)}</span>
          <span title="${escapeHTML(shortDate(item.updatedAt))}">${escapeHTML(updated)}</span>
        </div>
        <div class="card-footer">
          <button class="open-link" type="button" data-open="${escapeHTML(item.id)}">${escapeHTML(openLabel)} <span>↗</span></button>
          <div class="card-tools">
            <button class="card-tool" type="button" data-edit="${escapeHTML(item.id)}" aria-label="Edit card" title="Edit card">✎</button>
            <button class="card-tool" type="button" data-remove="${escapeHTML(item.id)}" aria-label="Remove from gallery" title="Remove from gallery">⌫</button>
          </div>
        </div>
      </article>`;
  }

  function render() {
    const isVercel = view === "vercel";
    const items = getFilteredItems();
    const visibleVercel = currentCount([...state.vercelProjects, ...state.manualItems.filter((item) => item.collection === "vercel")]);
    const visibleGithub = currentCount([...state.githubRepos, ...state.manualItems.filter((item) => item.collection === "github")]);
    $("#vercel-nav-count").textContent = visibleVercel;
    $("#github-nav-count").textContent = visibleGithub;
    $("#stat-vercel").textContent = state.vercelProjects.length || "0";
    $("#stat-github").textContent = state.githubRepos.length || "0";
    $("#stat-custom").textContent = state.manualItems.length;
    $("#stat-sync").textContent = state.sync.last ? timeAgo(state.sync.last) : "Not yet";
    $("#stat-sync-detail").textContent = state.sync.last ? shortDate(state.sync.last) : "Waiting for first refresh";
    $("#section-overline").textContent = isVercel ? "VERCEL / WORKSPACE" : "GITHUB / SOURCE CONTROL";
    $("#section-title").innerHTML = (isVercel ? "Your projects " : "Your repositories ") + '<span class="heading-count">' + items.length + "</span>";
    $("#heading-count").textContent = items.length;
    $("#section-subtitle").textContent = isVercel ? "Your Vercel workspace, refreshed straight from the platform." : "Your repositories, read directly from your connected GitHub account.";
    $("#hero-title").innerHTML = isVercel ? "A universe of<br><span>things you made.</span>" : "Every idea.<br><span>In its own orbit.</span>";
    $("#hero-description").textContent = isVercel ? "A living canvas for every website, experiment, and digital creation." : "Source code, experiments, and shipped projects — arranged as one collection.";
    $$(".nav-tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.view === view));
    $$(".view-toggle").forEach((button) => button.classList.toggle("active", button.dataset.layout === layout));
    $("#project-grid").classList.toggle("list-layout", layout === "list");
    $("#project-grid").innerHTML = items.map(renderCard).join("");
    $("#empty-state").hidden = items.length > 0;
    $("#project-grid").hidden = items.length === 0;
    $("#empty-title").textContent = query ? "No matches found" : isVercel ? "Connect your Vercel workspace" : "No repositories found";
    $("#empty-description").textContent = query ? "Try another search or clear your filters." : isVercel && !state.settings.vercelToken ? "Add your Vercel read token in Settings to load your live projects." : "The collection is empty. Sync your account or add a custom card.";
    $("#empty-action").textContent = query ? "Clear search" : "Open settings";
    $("#result-summary").textContent = "SHOWING " + items.length + " OF " + (isVercel ? visibleVercel : visibleGithub) + " " + (isVercel ? "PROJECTS" : "REPOSITORIES");
    $("#sync-label").textContent = syncing ? "SYNC: RUNNING" : "SYNC: " + (isVercel ? (state.sync.vercelError ? "CHECK CONNECTION" : state.sync.vercel ? "CONNECTED" : "SETUP NEEDED") : (state.sync.githubError ? "CHECK CONNECTION" : state.sync.github ? "CONNECTED" : "READY"));
    const indicator = $("#connection-indicator");
    indicator.classList.toggle("connected", !!state.sync.github && (!state.settings.vercelToken || !!state.sync.vercel));
    indicator.classList.toggle("warning", (!!state.sync.vercelError || !!state.sync.githubError) || (!state.settings.vercelToken && isVercel));
    indicator.querySelector("span").textContent = state.settings.vercelToken && state.sync.vercel ? "Connected" : state.sync.github ? "GitHub ready" : "Local mode";
    renderNotice();
  }

  function renderNotice() {
    const notice = $("#source-notice");
    if (view === "vercel" && !state.settings.vercelToken) {
      notice.hidden = false;
      notice.innerHTML = '<span><strong>Connect your Vercel account.</strong> Add a read-only Vercel API token to load your actual projects and deployment metadata. The token stays in this browser.</span><a href="https://vercel.com/account/tokens" target="_blank" rel="noopener">Create token ↗</a>';
      return;
    }
    if (view === "vercel" && state.sync.vercelError) {
      notice.hidden = false;
      notice.innerHTML = '<span><strong>Vercel sync needs attention.</strong> ' + escapeHTML(state.sync.vercelError) + '</span><a href="#" data-open-settings>Review settings ↗</a>';
      return;
    }
    if (view === "github" && !state.settings.githubToken) {
      notice.hidden = false;
      notice.innerHTML = '<span><strong>Public repositories are connected.</strong> Add a GitHub read-only token in Settings to include private repositories too.</span><a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener">Create token ↗</a>';
      return;
    }
    if (view === "github" && state.sync.githubError) {
      notice.hidden = false;
      notice.innerHTML = '<span><strong>GitHub sync needs attention.</strong> ' + escapeHTML(state.sync.githubError) + '</span><a href="#" data-open-settings>Review settings ↗</a>';
      return;
    }
    notice.hidden = true;
    notice.innerHTML = "";
  }

  const IS_EXTENSION_CONTEXT = location.protocol === "chrome-extension:";

  async function fetchJSON(url, headers = {}) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 15000);
    let response;
    try {
      response = await fetch(url, {
        method: "GET", headers, cache: "no-store", signal: controller.signal
      });
    } catch (error) {
      if (error?.name === "AbortError") throw new Error("The connection timed out after 15 seconds. Check your connection and retry.");
      if (error instanceof TypeError) throw new Error("The browser could not reach the provider. The request may have been blocked by network or cross-origin settings.");
      throw error;
    } finally {
      window.clearTimeout(timeoutId);
    }
    let body;
    try { body = await response.json(); } catch { body = {}; }
    if (!response.ok) {
      const message = body?.error?.message || body?.message || body?.error || ("HTTP " + response.status);
      throw new Error(String(message).slice(0, 240));
    }
    return body;
  }

  async function syncVercel() {
    const token = String(state.settings.vercelToken || "").trim().replace(/^Bearer\s+/i, "");
    if (!token) {
      state.sync.vercel = null;
      state.sync.vercelError = "";
      state.vercelProjects = [];
      return;
    }
    const params = new URLSearchParams({ limit: "100" });
    if (state.settings.vercelTeamId.trim()) params.set("teamId", state.settings.vercelTeamId.trim());
    if (state.settings.vercelTeamSlug.trim()) params.set("slug", state.settings.vercelTeamSlug.trim());
    const endpoint = IS_EXTENSION_CONTEXT
      ? "https://api.vercel.com/v9/projects?" + params.toString()
      : "/api/vercel?" + params.toString();
    const data = await fetchJSON(endpoint, {
      Authorization: "Bearer " + token,
      Accept: "application/json"
    });
    const projects = Array.isArray(data.projects) ? data.projects : [];
    state.vercelProjects = projects.map((project) => {
      const productionTarget = project.targets?.production;
      const domains = Array.isArray(project.domains) ? project.domains : [];
      const aliases = Array.isArray(productionTarget?.alias) ? productionTarget.alias : [];
      const domain = domains[0] || aliases[0] || productionTarget?.url || "";
      const appURL = domain ? (String(domain).startsWith("http") ? domain : "https://" + domain) : "";
      const status = productionTarget?.readyState || (productionTarget ? "PRODUCTION" : "PROJECT");
      return {
        id: "vercel:" + project.id,
        source: "vercel",
        slug: project.name,
        title: project.name,
        description: project.link?.repo ? "Connected repository · " + project.link.repo : (project.framework ? project.framework + " application" : "Vercel project"),
        framework: project.framework || "Web application",
        status,
        url: cleanURL(appURL),
        dashboardUrl: "https://vercel.com/" + encodeURIComponent(state.settings.vercelTeamSlug || "arsear") + "/" + encodeURIComponent(project.name),
        repoURL: project.link?.org && project.link?.repo ? "https://github.com/" + project.link.org + "/" + project.link.repo : "",
        updatedAt: project.updatedAt || project.createdAt || null,
        createdAt: project.createdAt || null,
        private: false
      };
    });
    state.sync.vercel = new Date().toISOString();
    state.sync.vercelError = "";
  }

  async function syncGithub() {
    const username = String(state.settings.githubUsername || "arsanygeniusmina-star").trim();
    const token = String(state.settings.githubToken || "").trim();
    if (!username) throw new Error("Enter a GitHub username in Settings.");
    const publicEndpoint = "https://api.github.com/users/" + encodeURIComponent(username) + "/repos?per_page=100&sort=updated&type=owner";
    const privateEndpoint = "https://api.github.com/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member";
    const endpoint = IS_EXTENSION_CONTEXT
      ? (token ? privateEndpoint : publicEndpoint)
      : "/api/github?username=" + encodeURIComponent(username) + "&private=" + (token ? "1" : "0");
    const headers = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28"
    };
    if (token) headers.Authorization = "Bearer " + token;
    const data = await fetchJSON(endpoint, headers);
    if (!Array.isArray(data)) throw new Error("GitHub returned an unexpected repository response.");
    state.githubRepos = data.map((repo) => ({
      id: "github:" + repo.id,
      source: "github",
      title: repo.name,
      fullName: repo.full_name,
      description: repo.description || (repo.fork ? "Forked repository" : "GitHub repository"),
      language: repo.language || "Repository",
      private: !!repo.private,
      fork: !!repo.fork,
      stars: repo.stargazers_count || 0,
      htmlUrl: cleanURL(repo.html_url),
      url: cleanURL(repo.html_url),
      topics: Array.isArray(repo.topics) ? repo.topics : [],
      updatedAt: repo.pushed_at || repo.updated_at || null,
      createdAt: repo.created_at || null
    }));
    state.sync.github = new Date().toISOString();
    state.sync.githubError = "";
  }

  async function syncAll(silent = false) {
    if (syncing) return;
    syncing = true;
    $("#sync-button").classList.add("syncing");
    $("#sync-button").disabled = true;
    $("#sync-button").querySelector("span:last-child").textContent = "Syncing…";
    render();
    const results = await Promise.allSettled([syncVercel(), syncGithub()]);
    results.forEach((result, index) => {
      const key = index === 0 ? "vercel" : "github";
      if (result.status === "rejected") {
        state.sync[key + "Error"] = result.reason?.message || "Unable to connect.";
        if (key === "github") state.sync.github = state.sync.github || null;
        if (key === "vercel") state.sync.vercel = state.sync.vercel || null;
      }
    });
    state.sync.last = new Date().toISOString();
    await saveState();
    syncing = false;
    $("#sync-button").classList.remove("syncing");
    $("#sync-button").disabled = false;
    $("#sync-button").querySelector("span:last-child").textContent = "Sync now";
    render();
    if (!silent) {
      const successCount = (state.sync.githubError ? 0 : state.githubRepos.length) + (state.sync.vercelError || !state.settings.vercelToken ? 0 : state.vercelProjects.length);
      toast("Sync complete · " + successCount + " connected items", state.sync.githubError || state.sync.vercelError ? "error" : "success");
    }
  }

  function openExternal(url) {
    const safe = cleanURL(url);
    if (!safe) {
      toast("No destination URL is available for this card.", "error");
      return;
    }
    if (hasExtensionStorage && chrome.tabs?.create) chrome.tabs.create({ url: safe });
    else window.open(safe, "_blank", "noopener,noreferrer");
  }

  function openModal(html) {
    $("#modal-root").innerHTML = '<div class="modal-backdrop"><section class="modal" role="dialog" aria-modal="true">' + html + "</section></div>";
    const backdrop = $(".modal-backdrop");
    backdrop.addEventListener("click", (event) => { if (event.target === backdrop) closeModal(); });
    const close = $(".close-modal");
    if (close) close.addEventListener("click", closeModal);
  }

  function closeModal() {
    $("#modal-root").innerHTML = "";
  }

  function settingsModal() {
    const hidden = state.hiddenIds.map((id) => {
      const item = [...state.vercelProjects, ...state.githubRepos, ...state.manualItems].find((entry) => entry.id === id);
      return item ? { id, title: item.title } : null;
    }).filter(Boolean);
    const hiddenHTML = hidden.length ? hidden.map((item) => '<div class="hidden-row"><span>' + escapeHTML(item.title) + '</span><button type="button" data-restore="' + escapeHTML(item.id) + '">Restore</button></div>').join("") : '<p class="form-help">Nothing is hidden from the gallery.</p>';
    openModal(`
      <div class="modal-head">
        <div><div class="modal-kicker">CONNECTION CONTROL</div><h3>Project Atlas settings</h3><p>Connect your accounts and control your private gallery.</p></div>
        <button class="close-modal" type="button" aria-label="Close">×</button>
      </div>
      <div class="form-field full"><label for="setting-vercel-token">VERCEL API TOKEN</label><div class="token-input-wrap"><input id="setting-vercel-token" type="password" autocomplete="off" placeholder="Paste a read-only Vercel token" value="${escapeHTML(state.settings.vercelToken)}"><button class="token-visibility-toggle" type="button" data-token-toggle="vercel" aria-label="Show Vercel token" title="Show Vercel token"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button></div><span class="form-help">Create a token from <a class="modal-link" href="https://vercel.com/account/tokens" target="_blank" rel="noopener">Vercel Account Tokens ↗</a>. Choose the Arsear team and read-only access where available.</span></div>
      <div class="form-grid">
        <div class="form-field"><label for="setting-team-id">VERCEL TEAM ID</label><input id="setting-team-id" value="${escapeHTML(state.settings.vercelTeamId)}" spellcheck="false"></div>
        <div class="form-field"><label for="setting-team-slug">VERCEL TEAM SLUG</label><input id="setting-team-slug" value="${escapeHTML(state.settings.vercelTeamSlug)}"></div>
      </div>
      <div class="form-field full"><label for="setting-github-user">GITHUB USERNAME</label><input id="setting-github-user" value="${escapeHTML(state.settings.githubUsername)}" spellcheck="false"></div>
      <div class="form-field full"><label for="setting-github-token">GITHUB READ-ONLY TOKEN (OPTIONAL)</label><div class="token-input-wrap"><input id="setting-github-token" type="password" autocomplete="off" placeholder="Only needed for private repositories" value="${escapeHTML(state.settings.githubToken)}"><button class="token-visibility-toggle" type="button" data-token-toggle="github" aria-label="Show GitHub token" title="Show GitHub token"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button></div><span class="form-help">For a fine-grained token, select the repositories and grant Metadata: read-only. <a class="modal-link" href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener">Create GitHub token ↗</a></span></div>
      <div class="form-field"><label for="setting-refresh">AUTO-REFRESH</label><select id="setting-refresh"><option value="2" ${state.settings.refreshMinutes === 2 ? "selected" : ""}>Every 2 minutes</option><option value="5" ${state.settings.refreshMinutes === 5 ? "selected" : ""}>Every 5 minutes</option><option value="15" ${state.settings.refreshMinutes === 15 ? "selected" : ""}>Every 15 minutes</option><option value="0" ${state.settings.refreshMinutes === 0 ? "selected" : ""}>Off</option></select></div>
      <div class="privacy-note"><strong>Privacy by design.</strong> Tokens are saved in this browser's local storage and used only for direct requests to Vercel and GitHub. They are not uploaded to the Project Atlas hosting server.</div>
      <div class="modal-head" style="margin:23px 0 8px"><div><div class="modal-kicker">GALLERY CLEANUP</div><h3 style="font-size:15px">Hidden cards</h3></div></div>
      <div class="hidden-list">${hiddenHTML}</div>
      <div class="modal-actions"><button class="secondary-button" id="cancel-settings" type="button">Close</button><button class="primary-button" id="save-settings" type="button">Save & sync</button></div>
    `);
    const eyeOpen = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
    const eyeClosed = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 3 18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a16.8 16.8 0 0 1-3.1 3.9M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7c1.2 0 2.3-.2 3.3-.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
    document.querySelectorAll("[data-token-toggle]").forEach((button) => button.addEventListener("click", () => {
      const provider = button.dataset.tokenToggle;
      const input = $("#setting-" + provider + "-token");
      if (!input) return;
      const reveal = input.type === "password";
      input.type = reveal ? "text" : "password";
      const label = (reveal ? "Hide " : "Show ") + (provider === "vercel" ? "Vercel" : "GitHub") + " token";
      button.setAttribute("aria-label", label);
      button.title = label;
      button.innerHTML = reveal ? eyeClosed : eyeOpen;
    }));
    $("#cancel-settings").addEventListener("click", closeModal);
    $("#save-settings").addEventListener("click", async () => {
      state.settings.vercelToken = $("#setting-vercel-token").value.trim();
      state.settings.vercelTeamId = $("#setting-team-id").value.trim();
      state.settings.vercelTeamSlug = $("#setting-team-slug").value.trim();
      state.settings.githubUsername = $("#setting-github-user").value.trim() || "arsanygeniusmina-star";
      state.settings.githubToken = $("#setting-github-token").value.trim();
      state.settings.refreshMinutes = Number($("#setting-refresh").value);
      await saveState();
      closeModal();
      setAutoRefresh();
      toast("Settings saved in this browser.");
      await syncAll(true);
      toast("Connections refreshed.", "success");
    });
    $$("[data-restore]").forEach((button) => button.addEventListener("click", async () => {
      state.hiddenIds = state.hiddenIds.filter((id) => id !== button.dataset.restore);
      await saveState();
      settingsModal();
      render();
      toast("Card restored to your gallery.");
    }));
    $$("[data-open-settings]").forEach((link) => link.addEventListener("click", (event) => { event.preventDefault(); settingsModal(); }));
  }

  function editModal(id) {
    const raw = [...state.vercelProjects, ...state.githubRepos, ...state.manualItems].find((entry) => entry.id === id);
    if (!raw) return;
    const item = displayItem(raw);
    openModal(`
      <div class="modal-head"><div><div class="modal-kicker">GALLERY PERSONALIZATION</div><h3>Edit card</h3><p>These changes affect how the item appears in your gallery, not the original Vercel project or GitHub repository.</p></div><button class="close-modal" type="button" aria-label="Close">×</button></div>
      <div class="form-field"><label for="edit-title">DISPLAY NAME</label><input id="edit-title" value="${escapeHTML(item.title)}" maxlength="100"></div>
      <div class="form-field"><label for="edit-description">DESCRIPTION</label><textarea id="edit-description" maxlength="280">${escapeHTML(item.description || "")}</textarea></div>
      <div class="form-field"><label for="edit-url">DESTINATION URL</label><input id="edit-url" type="url" value="${escapeHTML(item.url || item.htmlUrl || item.dashboardUrl || "")}" placeholder="https://example.com"></div>
      <div class="modal-actions"><button class="secondary-button" id="cancel-edit" type="button">Cancel</button><button class="primary-button" id="save-edit" type="button">Save card</button></div>
    `);
    $("#cancel-edit").addEventListener("click", closeModal);
    $("#save-edit").addEventListener("click", async () => {
      const title = $("#edit-title").value.trim();
      const description = $("#edit-description").value.trim();
      const urlInput = $("#edit-url").value.trim();
      const url = urlInput ? cleanURL(urlInput) : "";
      if (!title) return toast("A display name is required.", "error");
      if (urlInput && !url) return toast("Enter a valid http or https URL.", "error");
      if (raw.source === "manual") {
        const target = state.manualItems.find((entry) => entry.id === id);
        Object.assign(target, { title, description, url });
      } else {
        state.overrides[id] = { ...(state.overrides[id] || {}), title, description, url };
      }
      await saveState();
      closeModal();
      render();
      toast("Gallery card updated.");
    });
  }

  function addModal() {
    openModal(`
      <div class="modal-head"><div><div class="modal-kicker">EXPAND YOUR UNIVERSE</div><h3>Add a gallery card</h3><p>Add a personal link, prototype, side project, or external creation.</p></div><button class="close-modal" type="button" aria-label="Close">×</button></div>
      <div class="form-field"><label for="add-title">PROJECT NAME</label><input id="add-title" placeholder="e.g. My new AI tool" maxlength="100"></div>
      <div class="form-field"><label for="add-url">PROJECT URL</label><input id="add-url" type="url" placeholder="https://your-project.vercel.app"></div>
      <div class="form-field"><label for="add-description">SHORT DESCRIPTION</label><textarea id="add-description" placeholder="What does this creation do?" maxlength="280"></textarea></div>
      <div class="form-field"><label for="add-collection">SHOW UNDER</label><select id="add-collection"><option value="vercel">Vercel projects</option><option value="github">GitHub repositories</option></select></div>
      <div class="modal-actions"><button class="secondary-button" id="cancel-add" type="button">Cancel</button><button class="primary-button" id="save-add" type="button">Add to gallery</button></div>
    `);
    $("#cancel-add").addEventListener("click", closeModal);
    $("#save-add").addEventListener("click", async () => {
      const title = $("#add-title").value.trim();
      const rawURL = $("#add-url").value.trim();
      const url = cleanURL(rawURL);
      if (!title) return toast("Give your project a name first.", "error");
      if (!url) return toast("Enter a valid http or https project URL.", "error");
      const collection = $("#add-collection").value;
      state.manualItems.unshift({
        id: "manual:" + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36)),
        source: "manual",
        collection,
        title,
        description: $("#add-description").value.trim() || "A creation added to your personal gallery.",
        url,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        private: false
      });
      await saveState();
      closeModal();
      view = collection;
      render();
      toast("Your new card is in the gallery.");
    });
  }

  async function removeFromGallery(id) {
    const item = [...state.vercelProjects, ...state.githubRepos, ...state.manualItems].find((entry) => entry.id === id);
    if (!item) return;
    const accepted = window.confirm(item.source === "manual"
      ? "Remove this custom card from the local gallery?"
      : "Hide this card from Project Atlas? The real Vercel project or GitHub repository will NOT be deleted.");
    if (!accepted) return;
    if (item.source === "manual") state.manualItems = state.manualItems.filter((entry) => entry.id !== id);
    else state.hiddenIds = [...new Set([...state.hiddenIds, id])];
    await saveState();
    render();
    toast(item.source === "manual" ? "Custom card removed." : "Card hidden. Restore it in Settings.");
  }

  function setAutoRefresh() {
    if (autoTimer) window.clearInterval(autoTimer);
    const minutes = Number(state.settings.refreshMinutes);
    if (minutes > 0) {
      autoTimer = window.setInterval(() => {
        if (document.visibilityState === "visible") syncAll(true);
      }, minutes * 60 * 1000);
    }
  }

  function setView(nextView) {
    view = nextView;
    filter = "all";
    $("#filter-select").value = "all";
    $("#search-input").value = "";
    query = "";
    render();
  }

  function bindEvents() {
    $$(".nav-tab").forEach((tab) => tab.addEventListener("click", () => setView(tab.dataset.view)));
    $$(".view-toggle").forEach((button) => button.addEventListener("click", () => {
      layout = button.dataset.layout;
      render();
    }));
    $("#sync-button").addEventListener("click", () => syncAll(false));
    $("#settings-button").addEventListener("click", settingsModal);
    $("#manage-button").addEventListener("click", settingsModal);
    $("#add-button").addEventListener("click", addModal);
    $("#empty-action").addEventListener("click", () => {
      if (query) {
        query = "";
        $("#search-input").value = "";
        filter = "all";
        $("#filter-select").value = "all";
        render();
      } else settingsModal();
    });
    $("#search-input").addEventListener("input", (event) => { query = event.target.value; render(); });
    $("#filter-select").addEventListener("change", (event) => { filter = event.target.value; render(); });
    $("#sort-select").addEventListener("change", (event) => { sort = event.target.value; render(); });
    $("#project-grid").addEventListener("pointermove", (event) => {
      if (event.pointerType === "touch") return;
      const card = event.target.closest(".project-card");
      if (!card) return;
      const rect = card.getBoundingClientRect();
      const px = (event.clientX - rect.left) / rect.width;
      const py = (event.clientY - rect.top) / rect.height;
      card.style.setProperty("--tilt-x", ((px - 0.5) * 7).toFixed(2) + "deg");
      card.style.setProperty("--tilt-y", ((0.5 - py) * 6).toFixed(2) + "deg");
      card.classList.add("tilting");
    });
    $("#project-grid").addEventListener("pointerout", (event) => {
      const card = event.target.closest(".project-card");
      if (card && !card.contains(event.relatedTarget)) {
        card.classList.remove("tilting");
        card.style.removeProperty("--tilt-x");
        card.style.removeProperty("--tilt-y");
      }
    });
    $("#project-grid").addEventListener("click", (event) => {
      const target = event.target.closest("button");
      if (!target) return;
      if (target.dataset.open) {
        const item = [...state.vercelProjects, ...state.githubRepos, ...state.manualItems].find((entry) => entry.id === target.dataset.open);
        if (item) {
          const displayed = displayItem(item);
          openExternal(displayed.url || item.dashboardUrl || item.htmlUrl || "");
        }
      }
      if (target.dataset.edit) editModal(target.dataset.edit);
      if (target.dataset.remove) removeFromGallery(target.dataset.remove);
    });
    $("#source-notice").addEventListener("click", (event) => {
      if (event.target.closest("[data-open-settings]")) {
        event.preventDefault();
        settingsModal();
      }
    });
    document.addEventListener("keydown", (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        $("#search-input").focus();
      }
      if (event.key === "Escape") closeModal();
    });
    if (hasExtensionStorage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && changes.atlasState?.newValue) {
          state = mergeState(changes.atlasState.newValue);
          render();
        }
      });
    }
  }

  async function init() {
    await loadState();
    bindEvents();
    render();
    setAutoRefresh();
    await syncAll(true);
  }

  init();
})();