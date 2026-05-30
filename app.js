/* ============================================================
   TERRA · Atlas interactivo 3D — lógica principal
   ============================================================ */
(function () {
  "use strict";

  const GEO = window.COUNTRIES_GEO;
  const DATA = window.COUNTRIES_DATA;

  // Estado
  let world = null;
  let selectedIso = null;
  let hoverIso = null;
  let autoRotate = true;
  const DEFAULT_POV = { lat: 18, lng: -10, altitude: 2.5 };

  // --- Paleta de polígonos ---
  const CAP_BASE = "rgba(240, 198, 116, 0.04)";
  const CAP_HOVER = "rgba(240, 198, 116, 0.38)";
  const CAP_SELECTED = "rgba(255, 217, 138, 0.6)";
  const SIDE = "rgba(46, 142, 152, 0.25)";
  const SIDE_SEL = "rgba(111, 224, 230, 0.55)";
  const STROKE_BASE = "rgba(154, 166, 189, 0.25)";
  const STROKE_HOT = "rgba(255, 217, 138, 0.95)";

  const isoOf = (d) => d && d.properties && d.properties.iso3;

  function capColor(d) {
    const iso = isoOf(d);
    if (iso === selectedIso) return CAP_SELECTED;
    if (iso === hoverIso) return CAP_HOVER;
    return CAP_BASE;
  }
  function sideColor(d) { return isoOf(d) === selectedIso ? SIDE_SEL : SIDE; }
  function strokeColor(d) {
    const iso = isoOf(d);
    return iso === selectedIso || iso === hoverIso ? STROKE_HOT : STROKE_BASE;
  }
  function altitude(d) {
    const iso = isoOf(d);
    if (iso === selectedIso) return 0.08;
    if (iso === hoverIso) return 0.05;
    return 0.008;
  }

  function refreshPolygons() {
    if (!world) return;
    world
      .polygonCapColor(capColor)
      .polygonSideColor(sideColor)
      .polygonStrokeColor(strokeColor)
      .polygonAltitude(altitude);
  }

  /* ---------------- Inicializar globo ---------------- */
  function initGlobe() {
    // Red de seguridad: ocultar el loader pase lo que pase
    const safety = setTimeout(hideLoader, 4000);

    try {
      // controlType es una opción del CONSTRUCTOR (no un método encadenable)
      world = Globe({ controlType: "orbit", animateIn: true })(document.getElementById("globe"))
        .backgroundColor("rgba(0,0,0,0)")
        .globeImageUrl("https://cdn.jsdelivr.net/npm/three-globe@2.45.2/example/img/earth-dark.jpg")
        .bumpImageUrl("https://cdn.jsdelivr.net/npm/three-globe@2.45.2/example/img/earth-topology.png")
        .showAtmosphere(true)
        .atmosphereColor("#6fe0e6")
        .atmosphereAltitude(0.2)
        .polygonsData(GEO.features)
        .polygonCapColor(capColor)
        .polygonSideColor(sideColor)
        .polygonStrokeColor(strokeColor)
        .polygonAltitude(altitude)
        .polygonsTransitionDuration(300)
        .onPolygonHover(onHover)
        .onPolygonClick(onPolygonClick)
        .onGlobeClick(function () { /* clic en océano: no cierra el panel */ });

      world.pointOfView(DEFAULT_POV, 0);

      // Rotación automática (requiere controles tipo "orbit")
      const controls = world.controls();
      if (controls) {
        controls.autoRotate = true;
        controls.autoRotateSpeed = 0.45;
        controls.enableDamping = true;
        controls.dampingFactor = 0.12;
        controls.enablePan = false;
        controls.minDistance = 140;
        controls.maxDistance = 600;
      }

      // Readout de coordenadas al mover la vista
      if (typeof world.onZoom === "function") {
        world.onZoom(function (pov) { updateReadout(pov.lat, pov.lng); });
      }
      updateReadout(DEFAULT_POV.lat, DEFAULT_POV.lng);

      // Ocultar loader cuando el globo esté listo (con respaldo)
      if (typeof world.onGlobeReady === "function") {
        world.onGlobeReady(function () { clearTimeout(safety); hideLoader(); });
      }
      setTimeout(function () { clearTimeout(safety); hideLoader(); }, 700);
    } catch (err) {
      clearTimeout(safety);
      console.error("Error al inicializar el globo:", err);
      hideLoader();
      const hint = document.getElementById("hint");
      if (hint) {
        hint.textContent = "Ocurrió un error al cargar el globo 3D. Revisa la consola del navegador.";
        hint.style.display = "block";
        hint.style.opacity = "1";
      }
    }
  }

  /* ---------------- Hover ---------------- */
  const tooltip = document.getElementById("tooltip");
  let mouseX = 0, mouseY = 0;
  document.getElementById("globe").addEventListener("mousemove", (e) => {
    mouseX = e.clientX; mouseY = e.clientY;
    if (!tooltip.hidden) {
      tooltip.style.left = mouseX + "px";
      tooltip.style.top = mouseY + "px";
    }
  });

  function onHover(poly) {
    const iso = isoOf(poly);
    hoverIso = iso || null;
    refreshPolygons();
    document.getElementById("globe").style.cursor = poly ? "pointer" : "grab";
    if (poly) {
      const info = DATA[iso];
      const name = (info && info.name) || poly.properties.name || "—";
      const flag = (info && info.flag) || "";
      tooltip.innerHTML = (flag ? flag + " " : "") + name;
      tooltip.hidden = false;
      tooltip.style.left = mouseX + "px";
      tooltip.style.top = mouseY + "px";
    } else {
      tooltip.hidden = true;
    }
  }

  /* ---------------- Clic en país ---------------- */
  function onPolygonClick(poly) {
    const iso = isoOf(poly);
    if (iso) selectCountry(iso, true);
  }

  function selectCountry(iso, fly) {
    const info = DATA[iso];
    if (!info) return;
    selectedIso = iso;
    refreshPolygons();
    hideHint();
    closeSearch();

    // Detener rotación al enfocar un país
    setRotate(false);

    if (fly && Array.isArray(info.latlng)) {
      world.pointOfView({ lat: info.latlng[0], lng: info.latlng[1], altitude: 1.6 }, 1100);
    }
    populatePanel(info);
    openPanel();
  }

  /* ---------------- Panel ---------------- */
  const panel = document.getElementById("panel");
  function openPanel() { panel.classList.add("is-open"); panel.setAttribute("aria-hidden", "false"); }
  function closePanel() {
    panel.classList.remove("is-open");
    panel.setAttribute("aria-hidden", "true");
    stopAudio();
    selectedIso = null;
    refreshPolygons();
  }

  const fmt = new Intl.NumberFormat("es-ES");

  function cell(label, valueHTML, wide) {
    return (
      '<div class="cell ' + (wide ? "cell--wide" : "") + '">' +
      '<div class="cell__label">' + label + "</div>" +
      '<div class="cell__value">' + valueHTML + "</div></div>"
    );
  }

  function populatePanel(info) {
    document.getElementById("panel-flag").textContent = info.flag || "🏳️";
    document.getElementById("panel-name").textContent = info.name || "—";
    const official = info.official && info.official !== info.name ? info.official : "";
    document.getElementById("panel-official").textContent = official;

    const capital = (info.capital && info.capital.length) ? info.capital.join(", ") : "Sin capital registrada";
    const langs = (info.languages && info.languages.length)
      ? info.languages.map((l) => '<span class="tag">' + l + "</span>").join("")
      : '<span class="sub">No disponible</span>';
    const pop = info.population != null ? fmt.format(info.population) + " hab." : "No disponible";
    const area = info.area != null ? fmt.format(info.area) + " km²" : "No disponible";
    const region = [info.subregion, info.region].filter(Boolean).join(" · ") || "—";
    const curr = (info.currencies && info.currencies.length)
      ? info.currencies.map((c) => c.name + (c.symbol ? " (" + c.symbol + ")" : "")).join(", ")
      : "No disponible";
    const density = (info.population != null && info.area) 
      ? Math.round(info.population / info.area) + " hab/km²" : null;
    const demonym = info.demonym || null;
    const borders = (info.borders && info.borders.length)
      ? info.borders.map((b) => (DATA[b] ? DATA[b].name : b)).join(", ")
      : (info.landlocked === false ? "País costero sin fronteras terrestres" : "—");
    const dom = info.tld ? '<span class="sub">Dominio ' + info.tld + "</span>" : "";

    let html = "";
    html += cell("Capital", capital);
    html += cell("Población", pop);
    html += cell("Idiomas", langs, true);
    html += cell("Región", region, true);
    html += cell("Superficie", area);
    html += cell("Densidad", density || "No disponible");
    html += cell("Moneda", curr, true);
    if (demonym) html += cell("Gentilicio", demonym + (dom ? " &nbsp; " + dom : ""), true);
    html += cell("Fronteras", borders, true);

    document.getElementById("panel-grid").innerHTML = html;

    // Reanimar celdas escalonadamente
    const cells = panel.querySelectorAll(".cell");
    cells.forEach((c, i) => { c.style.animationDelay = (i * 0.05) + "s"; });

    resetAudioUI();
  }

  /* ---------------- Audio (Web Speech API) ---------------- */
  const synth = window.speechSynthesis;
  const audioBtn = document.getElementById("btn-audio");
  const audioLabel = document.getElementById("audio-label");
  const audioWave = document.getElementById("audio-wave");
  const iconPlay = audioBtn.querySelector(".audio-btn__play");
  const iconStop = audioBtn.querySelector(".audio-btn__stop");
  let spanishVoice = null;
  let speaking = false;

  function loadVoices() {
    if (!synth) return;
    const voices = synth.getVoices();
    spanishVoice =
      voices.find((v) => /^es-ES/i.test(v.lang)) ||
      voices.find((v) => /^es-MX/i.test(v.lang)) ||
      voices.find((v) => /^es/i.test(v.lang)) || null;
  }

  if (synth) {
    loadVoices();
    if (typeof synth.onvoiceschanged !== "undefined") {
      synth.onvoiceschanged = loadVoices;
    }
  } else {
    audioBtn.disabled = true;
    audioLabel.textContent = "Audio no disponible";
    audioBtn.style.opacity = ".5";
  }

  function buildDescription(info) {
    const parts = [];
    parts.push(info.name + ".");
    if (info.official && info.official !== info.name) parts.push("Nombre oficial: " + info.official + ".");
    if (info.capital && info.capital.length) {
      parts.push("Su capital es " + info.capital.join(" y ") + ".");
    }
    if (info.subregion || info.region) {
      parts.push("Se ubica en " + [info.subregion, info.region].filter(Boolean).join(", ") + ".");
    }
    if (info.population != null) {
      parts.push("Tiene una población aproximada de " + fmt.format(info.population) + " habitantes.");
    }
    if (info.languages && info.languages.length) {
      const verb = info.languages.length > 1 ? "Los idiomas hablados son " : "El idioma hablado es ";
      parts.push(verb + info.languages.join(", ") + ".");
    }
    if (info.currencies && info.currencies.length) {
      const verb = info.currencies.length > 1 ? "Sus monedas son " : "Su moneda es ";
      parts.push(verb + info.currencies.map((c) => c.name).join(", ") + ".");
    }
    if (info.area != null) {
      parts.push("Su superficie es de " + fmt.format(info.area) + " kilómetros cuadrados.");
    }
    return parts.join(" ");
  }

  function speakCurrent() {
    if (!synth || !selectedIso) return;
    const info = DATA[selectedIso];
    if (!info) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(buildDescription(info));
    u.lang = spanishVoice ? spanishVoice.lang : "es-ES";
    if (spanishVoice) u.voice = spanishVoice;
    u.rate = 0.98;
    u.pitch = 1.0;
    u.onend = stopAudioUI;
    u.onerror = stopAudioUI;
    synth.speak(u);
    startAudioUI();
  }

  function startAudioUI() {
    speaking = true;
    audioBtn.classList.add("is-playing");
    iconPlay.hidden = true; iconStop.hidden = false;
    audioLabel.textContent = "Detener narración";
    audioWave.hidden = false;
  }
  function stopAudioUI() {
    speaking = false;
    audioBtn.classList.remove("is-playing");
    iconPlay.hidden = false; iconStop.hidden = true;
    audioLabel.textContent = "Escuchar descripción";
    audioWave.hidden = true;
  }
  function stopAudio() { if (synth) synth.cancel(); stopAudioUI(); }
  function resetAudioUI() { stopAudio(); }

  audioBtn.addEventListener("click", () => {
    if (speaking) stopAudio();
    else speakCurrent();
  });

  /* ---------------- Controles ---------------- */
  const btnRotate = document.getElementById("btn-rotate");
  function setRotate(on) {
    autoRotate = on;
    if (world) world.controls().autoRotate = on;
    btnRotate.classList.toggle("ctrl--active", on);
    btnRotate.setAttribute("aria-pressed", String(on));
  }
  btnRotate.addEventListener("click", () => setRotate(!autoRotate));

  document.getElementById("btn-reset").addEventListener("click", () => {
    closePanel();
    if (world) world.pointOfView(DEFAULT_POV, 1100);
    setRotate(true);
  });

  document.getElementById("panel-close").addEventListener("click", closePanel);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closePanel(); closeSearch(); }
  });

  /* ---------------- Coordenadas ---------------- */
  function fmtCoord(v, pos, neg) {
    const dir = v >= 0 ? pos : neg;
    return Math.abs(v).toFixed(1) + "° " + dir;
  }
  function updateReadout(lat, lng) {
    document.getElementById("readout-lat").textContent = "LAT " + fmtCoord(lat, "N", "S");
    document.getElementById("readout-lng").textContent = "LNG " + fmtCoord(lng, "E", "O");
  }

  /* ---------------- Buscador ---------------- */
  const searchInput = document.getElementById("search-input");
  const searchResults = document.getElementById("search-results");
  let activeIdx = -1;

  const normalize = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  const COUNTRY_LIST = Object.values(DATA)
    .filter((d) => d.name)
    .sort((a, b) => a.name.localeCompare(b.name, "es"));

  function openSearch() { searchResults.classList.add("is-open"); }
  function closeSearch() { searchResults.classList.remove("is-open"); activeIdx = -1; }

  function renderResults(query) {
    const q = normalize(query);
    let matches = [];
    if (q.length) {
      matches = COUNTRY_LIST.filter(
        (d) => normalize(d.name).includes(q) || normalize(d.nameEn).includes(q)
      ).slice(0, 8);
    }
    if (!q.length) { closeSearch(); searchResults.innerHTML = ""; return; }
    if (!matches.length) {
      searchResults.innerHTML = '<li class="empty">Sin resultados</li>';
      openSearch(); return;
    }
    searchResults.innerHTML = matches
      .map(
        (d, i) =>
          '<li role="option" data-iso="' + d.iso3 + '" data-idx="' + i + '">' +
          '<span class="flag">' + (d.flag || "🏳️") + "</span>" +
          "<span>" + d.name + "</span></li>"
      )
      .join("");
    activeIdx = -1;
    openSearch();
  }

  searchInput.addEventListener("input", (e) => renderResults(e.target.value));
  searchInput.addEventListener("focus", (e) => { if (e.target.value) renderResults(e.target.value); });

  searchResults.addEventListener("click", (e) => {
    const li = e.target.closest("li[data-iso]");
    if (!li) return;
    chooseResult(li.getAttribute("data-iso"));
  });

  function chooseResult(iso) {
    selectCountry(iso, true);
    searchInput.value = "";
    closeSearch();
    searchInput.blur();
  }

  searchInput.addEventListener("keydown", (e) => {
    const items = Array.from(searchResults.querySelectorAll("li[data-iso]"));
    if (!items.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeIdx = (activeIdx + 1) % items.length;
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeIdx = (activeIdx - 1 + items.length) % items.length;
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = activeIdx >= 0 ? items[activeIdx] : items[0];
      if (target) chooseResult(target.getAttribute("data-iso"));
      return;
    } else { return; }
    items.forEach((it, i) => it.classList.toggle("is-active", i === activeIdx));
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search")) closeSearch();
  });

  /* ---------------- Pista y loader ---------------- */
  let hintHidden = false;
  function hideHint() {
    if (hintHidden) return;
    hintHidden = true;
    const hint = document.getElementById("hint");
    hint.style.opacity = "0";
    setTimeout(() => (hint.style.display = "none"), 600);
  }
  function hideLoader() {
    document.getElementById("loader").classList.add("is-hidden");
  }

  // Pausar audio si se oculta la pestaña
  document.addEventListener("visibilitychange", () => { if (document.hidden) stopAudio(); });

  /* ---------------- Arranque ---------------- */
  if (!window.Globe) {
    document.getElementById("loader").innerHTML =
      '<p class="loader__text" style="position:static;color:#f0c674;max-width:320px;text-align:center;line-height:1.6">No se pudo cargar la librería del globo 3D. Verifica tu conexión a internet y recarga la página.</p>';
  } else if (!GEO || !DATA) {
    document.getElementById("loader").innerHTML =
      '<p class="loader__text" style="position:static;color:#f0c674">No se pudieron cargar los datos (data.js).</p>';
  } else {
    initGlobe();
    window.addEventListener("resize", () => {
      if (world) { world.width(window.innerWidth).height(window.innerHeight); }
    });
  }
})();
