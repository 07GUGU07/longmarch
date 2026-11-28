/* 红军长征路线图 — interaction layer */
(function () {
  "use strict";

  const D = window.LM_DATA;
  const ARMIES = D.ARMIES;
  const ROUTES = D.ROUTES;
  const NODES = D.NODES;
  const KIND_LABELS = D.KIND_LABELS;
  const POEM = D.POEM;

  const nodeById = new Map(NODES.map((n) => [n.id, n]));
  const routeById = new Map(ROUTES.map((r) => [r.id, r]));

  const MULTI_ARMY = {
    maogong: ["r1", "r4"],
    huining: ["r1", "r4"],
    jiangtaibao: ["r1", "r2"],
    ganzi: ["r2", "r4"],
    yongping: ["r25"]
  };

  const KEY_NODES = {
    r1: ["yudu", "xiangjiang", "zunyi", "sidu", "wumeng_c", "jinsha", "luding", "maogong", "lazikou", "wuqi", "jiangtaibao"],
    r2: ["sangzhi", "wumeng", "shigu", "ganzi", "jiangtaibao"],
    r4: ["jialing", "maogong", "baozuo", "baizhang", "ganzi", "huining"],
    r25: ["dushuzhen", "yujiahe", "yuanjiagou", "sifocun", "yongping"]
  };

  const CHINA_BOUNDS = L.latLngBounds([[17, 73], [54, 135]]);
  const ROUTE_BOUNDS = L.latLngBounds([[23.0, 98.6], [38.8, 116.6]]);

  const isMobile = () => window.innerWidth <= 760;
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /* ---------------------------------------------------------------- map */
  const map = L.map("map", {
    zoomControl: false,
    attributionControl: false,
    minZoom: 3,
    maxZoom: 8.5,
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    wheelPxPerZoomLevel: 85,
    wheelDebounceTime: 24,
    touchZoom: true,
    bounceAtZoomLimits: true,
    inertia: true,
    maxBounds: [[3, 62], [60, 148]],
    maxBoundsViscosity: 0.72
  });

  function makePane(name, z, pointerEvents) {
    const pane = map.createPane(name);
    pane.style.zIndex = String(z);
    if (pointerEvents === false) pane.style.pointerEvents = "none";
    return pane;
  }

  makePane("terrainPane", 100, false);
  makePane("riverPane", 210, false);
  makePane("boundaryPane", 220, false);
  makePane("labelPane", 300, false);
  makePane("routePane", 400, true);
  makePane("nodePane", 500, true);

  const terrain = L.imageOverlay("assets/terrain.webp", CHINA_BOUNDS, {
    pane: "terrainPane",
    className: "terrain-layer",
    interactive: false,
    alt: "中国地形晕渲图"
  }).addTo(map);

  let loaded = false;
  const loader = $("#loader");
  function finishLoader() {
    if (loaded) return;
    loaded = true;
    loader.classList.add("done");
    window.setTimeout(() => { loader.style.display = "none"; }, 700);
    window.setTimeout(showHint, 900);
  }
  terrain.once("load", finishLoader);
  const terrainImg = terrain.getElement();
  if (terrainImg) {
    terrainImg.addEventListener("error", () => {
      if (terrainImg.src.indexOf("terrain.jpg") === -1) terrainImg.src = "assets/terrain.jpg";
    });
  }
  window.setTimeout(finishLoader, 5200);

  function fitHome(animate) {
    map.fitBounds(ROUTE_BOUNDS, {
      paddingTopLeft: isMobile() ? [8, 96] : [44, 104],
      paddingBottomRight: isMobile() ? [8, 38] : [44, 52],
      animate: !!animate,
      duration: 0.65
    });
  }
  fitHome(false);

  L.control.zoom({ position: "topright" }).addTo(map);
  L.control.scale({
    position: "bottomleft",
    metric: true,
    imperial: false,
    maxWidth: 128
  }).addTo(map);

  /* ---------------------------------------------------------------- labels */
  const provinceLabelLayer = L.layerGroup().addTo(map);
  const capitalLabelLayer = L.layerGroup().addTo(map);
  const riverLabelLayer = L.layerGroup().addTo(map);
  const provinceLabelMarkers = [];
  const capitalMarkers = [];
  const riverLabelMarkers = [];
  let nodesReady = false;

  D.PROVINCE_LABELS.forEach(([name, lon, lat]) => {
    const minZoom = name === "香港" || name === "澳门" ? 5.9 : 0;
    const marker = L.marker([lat, lon], {
      pane: "labelPane",
      interactive: false,
      keyboard: false,
      icon: L.divIcon({
        className: "province-marker",
        html: '<span class="prov-label">' + name + "</span>",
        iconSize: [1, 1],
        iconAnchor: [0, 0]
      })
    }).addTo(provinceLabelLayer);
    marker._provinceName = name;
    marker._minZoom = minZoom;
    provinceLabelMarkers.push(marker);
  });

  const CAPITAL_PRIORITY = {
    "江西省": 1, "湖南省": 2, "贵州省": 3, "云南省": 4, "四川省": 5,
    "甘肃省": 6, "陕西省": 7, "宁夏回族自治区": 8, "广西壮族自治区": 9,
    "广东省": 10, "湖北省": 11, "重庆市": 12, "福建省": 13,
    "青海省": 14, "西藏自治区": 15, "新疆维吾尔自治区": 16
  };

  function addCapitalLabels(features) {
    features.forEach((f) => {
      const p = f.properties || {};
      if (!p.capital || !p.capitalCoord || !p.capitalCoord.length) return;
      if (p.name === "北京市" || p.name === "天津市" || p.name === "上海市" || p.name === "重庆市") return;
      if (p.name === "香港特别行政区" || p.name === "澳门特别行政区") return;
      const [lon, lat] = p.capitalCoord;
      const marker = L.marker([lat, lon], {
        pane: "labelPane",
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: "capital-marker",
          html: '<span class="cap-wrap"><i class="cap-dot"></i><em class="cap-name">' + p.capital + "</em></span>",
          iconSize: [1, 1],
          iconAnchor: [0, 0]
        })
      }).addTo(capitalLabelLayer);
      marker._priority = CAPITAL_PRIORITY[p.name] || 99;
      marker._capitalName = p.capital;
      capitalMarkers.push(marker);
    });
  }

  D.RIVER_LABELS.forEach(([name, lon, lat]) => {
    const marker = L.marker([lat, lon], {
      pane: "labelPane",
      interactive: false,
      keyboard: false,
      icon: L.divIcon({
        className: "river-marker",
        html: '<span class="river-label">' + name + "</span>",
        iconSize: [1, 1],
        iconAnchor: [0, 0]
      })
    }).addTo(riverLabelLayer);
    riverLabelMarkers.push(marker);
  });

  function rectsOverlap(a, b, pad) {
    const p = pad || 0;
    return !(a.right + p < b.left || a.left - p > b.right || a.bottom + p < b.top || a.top - p > b.bottom);
  }

  function labelRect(marker, selector) {
    const el = marker.getElement();
    if (!el) return null;
    const target = selector ? el.querySelector(selector) : el;
    if (!target) return null;
    const r = target.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    return r;
  }

  function scheduleLabels() {
    if (scheduleLabels._raf) return;
    scheduleLabels._raf = window.requestAnimationFrame(() => {
      scheduleLabels._raf = 0;
      updateLabels();
    });
  }

  function updateLabels() {
    const zoom = map.getZoom();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    provinceLabelMarkers.forEach((m) => {
      const el = m.getElement();
      if (!el) return;
      const visible = zoom >= m._minZoom;
      el.style.opacity = visible ? "" : "0";
      el.style.visibility = visible ? "" : "hidden";
    });

    const provinceRects = [];
    provinceLabelMarkers.forEach((m) => {
      if (zoom < m._minZoom) return;
      const r = labelRect(m, ".prov-label");
      if (r && r.right > 0 && r.left < vw && r.bottom > 0 && r.top < vh) provinceRects.push(r);
    });

    const showCapitals = zoom >= 4.2;
    const placed = [];
    capitalMarkers
      .slice()
      .sort((a, b) => a._priority - b._priority)
      .forEach((m) => {
        const el = m.getElement();
        if (!el) return;
        const wrap = el.querySelector(".cap-wrap");
        if (!wrap) return;
        if (!showCapitals) {
          wrap.classList.add("hidden");
          return;
        }
        const r = wrap.getBoundingClientRect();
        const outside = r.right < 0 || r.left > vw || r.bottom < 0 || r.top > vh;
        if (outside) {
          wrap.classList.add("hidden");
          return;
        }
        const hitProvince = provinceRects.some((p) => rectsOverlap(r, p, 2));
        const hitCapital = placed.some((p) => rectsOverlap(r, p, 3));
        const hidden = hitProvince || hitCapital;
        wrap.classList.toggle("hidden", hidden);
        if (!hidden) placed.push(r);
      });

    riverLabelMarkers.forEach((m) => {
      const el = m.getElement();
      if (!el) return;
      const on = zoom >= 5.15;
      el.style.opacity = on ? "" : "0";
      el.style.visibility = on ? "" : "hidden";
    });

    updateNodeLabels();
  }

  /* ---------------------------------------------------------------- routes */
  const routeVisuals = new Map();
  const hitWeight = 26;
  const baseWeight = () => (isMobile() ? 3.1 : 4.2);

  function addRoute(route) {
    const army = ARMIES[route.army];
    const group = L.layerGroup().addTo(map);
    const visual = { group, lines: [], casings: [], flows: [], hits: [], segments: route.segments.length };

    route.segments.forEach((segment, segIndex) => {
      const latlngs = segment.map(([lon, lat]) => [lat, lon]);
      const dashed = route.army === "r4" && segIndex === 1;
      const dashArray = dashed ? "8 7" : null;

      const casing = L.polyline(latlngs, {
        pane: "routePane",
        color: "#fffdf7",
        weight: baseWeight() + 2.8,
        opacity: 0.92,
        lineCap: "round",
        lineJoin: "round",
        dashArray,
        interactive: false
      }).addTo(group);

      const line = L.polyline(latlngs, {
        pane: "routePane",
        color: army.color,
        weight: baseWeight(),
        opacity: 0.97,
        lineCap: "round",
        lineJoin: "round",
        dashArray,
        interactive: false
      }).addTo(group);

      const flow = L.polyline(latlngs, {
        pane: "routePane",
        color: "#fffdf7",
        weight: 1.55,
        opacity: 0,
        lineCap: "round",
        dashArray: "1 17",
        className: "route-flow",
        interactive: false
      }).addTo(group);

      const hit = L.polyline(latlngs, {
        pane: "routePane",
        color: army.color,
        weight: hitWeight,
        opacity: 0.001,
        lineCap: "round",
        lineJoin: "round",
        bubblingMouseEvents: false,
        interactive: true
      }).addTo(group);

      hit.on("click", (e) => {
        L.DomEvent.stopPropagation(e);
        hideHint();
        selectRoute(route.id);
      });

      if (!isMobile()) {
        hit.on("mouseover", () => {
          if (activeRoute) return;
          line.setStyle({ weight: baseWeight() + 1.2 });
          casing.setStyle({ weight: baseWeight() + 3.8 });
        });
        hit.on("mouseout", () => {
          if (activeRoute) return;
          line.setStyle({ weight: baseWeight() });
          casing.setStyle({ weight: baseWeight() + 2.8 });
        });
      }

      visual.casings.push(casing);
      visual.lines.push(line);
      visual.flows.push(flow);
      visual.hits.push(hit);
    });

    routeVisuals.set(route.id, visual);
  }

  ["r25", "r4", "r2", "r1"].forEach((id) => addRoute(routeById.get(id)));

  let activeRoute = null;

  function setMarkerState() {
    if (!nodesReady) return;
    NODES.forEach((n) => {
      const marker = nodeMarkers.get(n.id);
      if (!marker) return;
      const el = marker.getElement();
      if (!el) return;
      const icon = el.querySelector(".node-icon") || el;
      const related = MULTI_ARMY[n.id] || [n.army];
      const relevant = !activeRoute || related.includes(activeRoute) || n.army === activeRoute;
      icon.classList.toggle("dim", !relevant);
    });
  }

  function applyRouteStyles() {
    const bw = baseWeight();
    routeVisuals.forEach((v, id) => {
      const on = activeRoute === id;
      v.lines.forEach((line) => {
        line.setStyle({ opacity: on || !activeRoute ? 0.97 : 0.10, weight: on ? bw + 0.8 : bw });
      });
      v.casings.forEach((casing) => {
        casing.setStyle({ opacity: on || !activeRoute ? 0.92 : 0.025 });
      });
      v.flows.forEach((flow) => {
        flow.setStyle({ opacity: on ? 0.62 : 0 });
      });
      if (on) {
        v.casings.forEach((l) => l.bringToFront());
        v.lines.forEach((l) => l.bringToFront());
        v.flows.forEach((l) => l.bringToFront());
        v.hits.forEach((l) => l.bringToFront());
      }
    });
    setMarkerState();
    updateNodeLabels();
  }

  function frameRouteForSheet(route) {
    if (!isMobile() || !route) return;
    const points = [];
    route.segments.forEach((seg) => seg.forEach((p) => points.push([p[1], p[0]])));
    if (!points.length) return;
    const center = L.latLngBounds(points).getCenter();
    const pt = map.latLngToContainerPoint(center);
    const targetY = Math.max(150, window.innerHeight * 0.21);
    const dy = pt.y - targetY;
    if (Math.abs(dy) < 35) return;
    window.setTimeout(() => {
      map.panBy([0, dy], { animate: true, duration: 0.5 });
    }, 170);
  }

  function selectRoute(id) {
    if (!routeById.has(id)) return;
    if (activeRoute === id) {
      showSummary(id);
      return;
    }
    activeRoute = id;
    map.closePopup();
    hideHint();
    applyRouteStyles();
    showSummary(id);
    frameRouteForSheet(routeById.get(id));
    $$(".route-item").forEach((el) => {
      const on = el.dataset.route === id;
      el.classList.toggle("active", on);
      el.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const route = routeById.get(id);
    const army = ARMIES[route.army];
    document.documentElement.style.setProperty("--active-army", army.color);
  }

  function clearRoute(silent) {
    if (!activeRoute && !silent) {
      hideSummary();
      return;
    }
    activeRoute = null;
    applyRouteStyles();
    hideSummary();
    $$(".route-item").forEach((el) => {
      el.classList.remove("active");
      el.setAttribute("aria-pressed", "false");
    });
  }

  /* ---------------------------------------------------------------- nodes */
  const nodeMarkers = new Map();
  const POPUP_OPTS = {
    className: "lm-popup",
    maxWidth: 360,
    minWidth: 250,
    offset: [0, -12],
    closeButton: true,
    autoPan: true,
    autoPanPaddingTopLeft: [14, 100],
    autoPanPaddingBottomRight: [14, 34],
    keepInView: false
  };

  function quoteHtml(n) {
    if (!n.quote) return "";
    const q = n.quote;
    const isPoem = q.type === "poem";
    const text = q.text.indexOf("“") === 0 ? q.text : "“" + q.text + "”";
    return '<blockquote class="lm-quote' + (isPoem ? " poem" : "") + '">' +
      "<p>" + text + "</p>" +
      "<cite>" + q.source + "</cite>" +
      "</blockquote>";
  }

  function popupHtml(n) {
    const army = ARMIES[n.army] || ARMIES.r1;
    const kind = KIND_LABELS[n.kind] || "史事";
    const linkup = n.linkup
      ? '<div class="lm-linkup"><b>会师部队</b>' + n.linkup + "</div>"
      : "";
    const detail = n.detail && n.detail !== n.summary
      ? '<details class="lm-more"><summary>史事详述</summary><p>' + n.detail + "</p></details>"
      : "";
    return '<article class="lm-card" style="--army:' + army.color + '">' +
      '<div class="lm-top"><span class="lm-badge">' + kind + '</span><time class="lm-date">' + n.date + "</time></div>" +
      "<h3>" + n.name + "</h3>" +
      '<p class="lm-place">' + (n.place || "") + "</p>" +
      linkup +
      '<p class="lm-summary">' + n.summary + "</p>" +
      detail +
      quoteHtml(n) +
      '<div class="lm-foot"><span class="lm-army"><i></i>' + army.name + "</span>" +
      '<button class="lm-route-link" type="button" data-route-link="' + n.army + '">查看路线概况 →</button>' +
      "</div>" +
      "</article>";
  }

  function sideFor(n) {
    return n.side === "left" ? "side-left" : "";
  }

  NODES.forEach((n) => {
    const army = ARMIES[n.army] || ARMIES.r1;
    const marker = L.marker([n.lat, n.lon], {
      pane: "nodePane",
      riseOnHover: true,
      keyboard: true,
      title: n.name,
      alt: n.name + "，" + n.date,
      icon: L.divIcon({
        className: "node-marker-wrap",
        html: '<div class="node-icon" style="--army:' + army.color + '">' +
          '<span class="node-shape ' + n.kind + '"></span>' +
          '<span class="node-name ' + sideFor(n) + '">' + n.name + "</span>" +
          "</div>",
        iconSize: [16, 16],
        iconAnchor: [8, 8],
        popupAnchor: [0, -10]
      })
    }).addTo(map);

    marker.options.nodeId = n.id;
    marker.bindPopup(() => popupHtml(n), Object.assign({}, POPUP_OPTS, {
      maxWidth: isMobile() ? Math.min(330, window.innerWidth - 34) : 360
    }));

    marker.on("click", (e) => {
      L.DomEvent.stopPropagation(e);
      hideHint();
      if (isMobile()) hideSummary();
    });

    marker.on("popupopen", () => {
      const el = marker.getElement();
      const icon = el ? el.querySelector(".node-icon") : null;
      if (icon) icon.classList.add("active");
    });

    marker.on("popupclose", () => {
      const el = marker.getElement();
      const icon = el ? el.querySelector(".node-icon") : null;
      if (icon) icon.classList.remove("active");
    });

    nodeMarkers.set(n.id, marker);
  });

  nodesReady = true;

  function nodePriority(n) {
    if (n.labelPriority) return n.labelPriority;
    if (n.kind === "linkup" || n.kind === "start" || n.kind === "end") return 1;
    if (n.kind === "meeting") return 2;
    return 3;
  }

  function updateNodeLabels() {
    if (!nodesReady) return;
    const zoom = map.getZoom();

    NODES.forEach((n) => {
      const marker = nodeMarkers.get(n.id);
      if (!marker) return;
      const el = marker.getElement();
      if (!el) return;
      const icon = el.querySelector(".node-icon") || el;
      const p = nodePriority(n);
      let show;
      if (activeRoute) {
        const onRoute = n.army === activeRoute || (MULTI_ARMY[n.id] || []).includes(activeRoute);
        if (onRoute) show = p === 1 ? zoom >= 4.5 : p === 2 ? zoom >= 5.7 : zoom >= 6.3;
        else show = p === 1 && zoom >= 6.2;
      } else {
        show = p === 1 ? zoom >= 4.65 : p === 2 ? zoom >= 5.35 : zoom >= 6.05;
      }
      icon.classList.toggle("show-label", show);
    });

    // Screen-space collision pass: keep the more important label.
    const shown = [];
    NODES.forEach((n) => {
      const marker = nodeMarkers.get(n.id);
      const el = marker && marker.getElement();
      if (!el) return;
      const icon = el.querySelector(".node-icon");
      if (!icon || !icon.classList.contains("show-label")) return;
      const label = icon.querySelector(".node-name");
      if (!label) return;
      const r = label.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      shown.push({ n, icon, r, p: nodePriority(n) });
    });
    shown.sort((a, b) => a.p - b.p || a.r.top - b.r.top || a.r.left - b.r.left);
    const placed = [];
    shown.forEach((item) => {
      const hit = placed.some((r) => rectsOverlap(item.r, r, 1));
      if (hit) {
        item.icon.classList.remove("show-label");
      } else {
        placed.push(item.r);
      }
    });
  }

  /* ---------------------------------------------------------------- summary */
  const summary = $("#summary");
  const summaryBody = $("#summaryBody");

  function showSummary(id) {
    const route = routeById.get(id);
    if (!route) return;
    const army = ARMIES[route.army];
    const s = route.summary;
    const keys = KEY_NODES[id] || [];
    const chips = keys.map((nid) => {
      const n = nodeById.get(nid);
      if (!n) return "";
      return '<button class="key-chip" type="button" data-node-id="' + n.id + '">' + n.name + "</button>";
    }).join("");

    summary.style.setProperty("--army", army.color);
    summaryBody.innerHTML =
      '<div class="summary-eyebrow">路线概况 · ' + army.short + "</div>" +
      '<h2 class="summary-title">' + army.fullName + "</h2>" +
      '<p class="summary-sub">' + s.period + " · " + s.duration + "</p>" +
      '<div class="summary-rule"></div>' +
      '<dl class="metrics">' +
        '<div class="metric wide"><dt>起止</dt><dd>' + s.from + " → " + s.to + "</dd></div>" +
        '<div class="metric"><dt>时间段</dt><dd>' + s.period + "<small>" + s.duration + "</small></dd></div>" +
        '<div class="metric"><dt>地点范围</dt><dd>' + s.area + "</dd></div>" +
        '<div class="metric"><dt>里程</dt><dd>' + s.distance + "</dd></div>" +
        '<div class="metric"><dt>人数变化</dt><dd>' + s.strength + "</dd></div>" +
        '<div class="metric wide"><dt>战斗次数</dt><dd>' + s.battles + "<small>" + s.battleNote + "</small></dd></div>" +
      "</dl>" +
      '<p class="summary-text">' + s.text + "</p>" +
      '<h3 class="key-title">关键节点</h3>' +
      '<div class="key-chips">' + chips + "</div>" +
      '<button class="summary-clear" type="button" data-clear-routes="1">显示全部路线</button>' +
      '<p class="summary-note"><b>读图说明：</b>路线为示意性连线，非 GPS 行军轨迹；省界按今制标绘，历史地名保留当时称谓。点击节点可查看时间、事件与诗词。</p>';
    summary.inert = false;
    summary.classList.add("open");
    summary.setAttribute("aria-hidden", "false");
    if (summary.scrollTop) summary.scrollTop = 0;
  }

  function hideSummary() {
    summary.classList.remove("open");
    summary.setAttribute("aria-hidden", "true");
    summary.inert = true;
  }

  $("#summaryClose").addEventListener("click", hideSummary);

  /* ---------------------------------------------------------------- route rail */
  function shortPeriod(period) {
    return period
      .replace(/(\d{4})年(\d{1,2})月/g, "$1.$2")
      .replace(/(\d{4})年/g, "$1")
      .replace(/月/g, "");
  }

  const routeItems = $("#routeItems");
  routeItems.innerHTML = ROUTES.map((r) => {
    const a = ARMIES[r.army];
    const shortPeriodText = shortPeriod(r.summary.period);
    return '<button class="route-item" type="button" data-route="' + r.id + '" style="--c:' + a.color + '" aria-pressed="false">' +
      '<span class="route-swatch" aria-hidden="true"></span>' +
      '<span class="route-name">' + a.name + "</span>" +
      '<span class="route-meta">' + shortPeriodText + " · " + r.summary.distance.split("（")[0] + "</span>" +
      "</button>";
  }).join("");

  routeItems.addEventListener("click", (e) => {
    const btn = e.target.closest(".route-item");
    if (!btn) return;
    hideHint();
    selectRoute(btn.dataset.route);
  });

  $("#showAll").addEventListener("click", () => {
    clearRoute();
    hideHint();
  });

  /* ---------------------------------------------------------------- popup links */
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-clear-routes]")) {
      e.preventDefault();
      clearRoute();
      return;
    }
    const routeLink = e.target.closest("[data-route-link]");
    if (routeLink) {
      e.preventDefault();
      map.closePopup();
      selectRoute(routeLink.dataset.routeLink);
      return;
    }
    const nodeLink = e.target.closest("[data-node-id]");
    if (nodeLink) {
      e.preventDefault();
      openNode(nodeLink.dataset.nodeId);
    }
  });

  function openNode(id) {
    const n = nodeById.get(id);
    const marker = nodeMarkers.get(id);
    if (!n || !marker) return;
    hideHint();
    closeModal("poemModal");
    closeModal("infoModal");
    if (isMobile()) hideSummary();
    map.closePopup();

    const targetZoom = Math.max(map.getZoom(), isMobile() ? 5.9 : 5.7);
    const target = L.latLng(n.lat, n.lon);
    const already = map.getZoom() >= targetZoom - 0.01 && map.getBounds().contains(target);
    if (already) {
      window.setTimeout(() => marker.openPopup(), 40);
    } else {
      map.flyTo(target, targetZoom, { duration: prefersReduced ? 0 : 0.65 });
      map.once("moveend", () => window.setTimeout(() => marker.openPopup(), 70));
    }
  }

  /* ---------------------------------------------------------------- map events */
  map.on("click", () => {
    map.closePopup();
    if (activeRoute) clearRoute();
  });
  map.on("moveend zoomend", scheduleLabels);
  map.on("dragstart zoomstart", hideHint);
  map.on("popupopen", () => hideHint());

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
      applyRouteStyles();
      scheduleLabels();
    }, 120);
  });

  window.addEventListener("orientationchange", () => {
    window.setTimeout(() => {
      map.invalidateSize();
      scheduleLabels();
    }, 260);
  });

  /* ---------------------------------------------------------------- data layers */
  function addProvinces(data) {
    const boundaryPane = "boundaryPane";
    L.geoJSON(data, {
      pane: boundaryPane,
      interactive: false,
      style: {
        color: "#fffdf7",
        weight: isMobile() ? 2.6 : 3.2,
        opacity: 0.55,
        fill: false
      }
    }).addTo(map);
    L.geoJSON(data, {
      pane: boundaryPane,
      interactive: false,
      style: {
        color: "#4b473f",
        weight: isMobile() ? 0.9 : 1.15,
        opacity: 0.84,
        fill: false,
        lineJoin: "round"
      }
    }).addTo(map);
    addCapitalLabels(data.features || []);
    scheduleLabels();
  }

  function addOutline(data) {
    L.geoJSON(data, {
      pane: "boundaryPane",
      interactive: false,
      style: {
        color: "#fffdf7",
        weight: isMobile() ? 3.8 : 4.6,
        opacity: 0.62,
        fill: false
      }
    }).addTo(map);
    L.geoJSON(data, {
      pane: "boundaryPane",
      interactive: false,
      style: {
        color: "#25231f",
        weight: isMobile() ? 1.7 : 2.1,
        opacity: 0.96,
        fill: false,
        lineJoin: "round"
      }
    }).addTo(map);
  }

  function addRivers(data) {
    L.geoJSON(data, {
      pane: "riverPane",
      interactive: false,
      style: (f) => ({
        color: "#fffdf7",
        weight: (f.properties && f.properties.manual ? 2.6 : 2.2),
        opacity: 0.38,
        fill: false
      })
    }).addTo(map);
    L.geoJSON(data, {
      pane: "riverPane",
      interactive: false,
      style: (f) => ({
        color: f.properties && f.properties.manual ? "#5f7a86" : "#708892",
        weight: f.properties && f.properties.manual ? 1.25 : 0.95,
        opacity: f.properties && f.properties.manual ? 0.56 : 0.40,
        fill: false,
        lineCap: "round"
      })
    }).addTo(map);
  }

  Promise.all([
    fetch("data/provinces.geojson").then((r) => {
      if (!r.ok) throw new Error("provinces");
      return r.json();
    }),
    fetch("data/china-outline.geojson").then((r) => {
      if (!r.ok) throw new Error("outline");
      return r.json();
    }),
    fetch("data/rivers.geojson").then((r) => {
      if (!r.ok) throw new Error("rivers");
      return r.json();
    })
  ]).then(([provinces, outline, rivers]) => {
    addProvinces(provinces);
    addOutline(outline);
    addRivers(rivers);
  }).catch((err) => {
    console.error("地图数据加载失败", err);
  });

  /* ---------------------------------------------------------------- modals */
  const modalStack = [];
  let lastFocused = null;

  function openModal(id) {
    const modal = $("#" + id);
    if (!modal) return;
    lastFocused = document.activeElement;
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    modalStack.push(id);
    const close = modal.querySelector(".modal-close");
    if (close) window.setTimeout(() => close.focus({ preventScroll: true }), 40);
  }

  function closeModal(id) {
    const modal = $("#" + id);
    if (!modal) return;
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    const i = modalStack.indexOf(id);
    if (i >= 0) modalStack.splice(i, 1);
    if (lastFocused && typeof lastFocused.focus === "function") {
      lastFocused.focus({ preventScroll: true });
    }
  }

  function closeAllModals() {
    $$(".modal.open").forEach((m) => closeModal(m.id));
  }

  $$("[data-close]").forEach((el) => {
    el.addEventListener("click", () => closeModal(el.dataset.close));
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (modalStack.length) {
        closeModal(modalStack[modalStack.length - 1]);
      } else if (summary.classList.contains("open")) {
        hideSummary();
      } else {
        map.closePopup();
      }
    }
  });

  /* ---------------------------------------------------------------- poem modal */
  const poemBody = $("#poemBody");
  poemBody.innerHTML =
    '<div class="poem-head">' +
      '<div class="poem-seal">七律<br>长征</div>' +
      "<div><h2 id=\"poemTitle\">" + POEM.title + "</h2><p>" + POEM.author + " · " + POEM.date + "</p></div>" +
    "</div>" +
    '<p class="poem-intro">点击任一句，查看它在长征路线上的对应节点。诗句与地点的对应为教学性系联；“五岭”“乌蒙”“金沙”“大渡”“岷山”为诗中实指。</p>' +
    '<div class="poem-lines">' +
      POEM.lines.map((line) =>
        '<button class="poem-line" type="button" data-node-id="' + line.node + '">' +
          "<b>" + line.text + "</b><small>" + line.note + "</small>" +
        "</button>"
      ).join("") +
    "</div>" +
    '<p class="poem-foot">' + POEM.note + "</p>";

  $("#poemBtn").addEventListener("click", () => openModal("poemModal"));
  $("#poemFab").addEventListener("click", () => openModal("poemModal"));

  /* ---------------------------------------------------------------- info modal */
  const infoBody = $("#infoBody");
  infoBody.innerHTML =
    '<div class="info-head">' +
      '<p class="kicker">READ ME · 资料与口径</p>' +
      '<h2 id="infoTitle">关于这张图</h2>' +
      "<p>一张可以缩放、点选的红军长征路线科普图。黑白地形只作地理背景，彩色线条才是历史路线。</p>" +
    "</div>" +
    '<section class="info-section"><h3>怎么用</h3><ul>' +
      "<li><b>双指缩放 / 滚轮缩放</b>：地图会随比例尺变化；左下角有公制比例尺。</li>" +
      "<li><b>点击彩色路线或左上角路线名</b>：其他路线淡化，右侧 / 底部弹出该路红军的总体概况。</li>" +
      "<li><b>点击节点</b>：弹出指向该地点的卡片，包含时间、地点、事件；会师节点另标会师部队。</li>" +
      "<li><b>“七律”按钮</b>：查看《七律·长征》八句与八个节点的对应，点诗句即可跳转。</li>" +
      "<li><b>“全部显示”</b>：恢复四路路线；<b>“⌂”</b>：回到长征路线全景。</li>" +
      "<li><b>省名常显，省会名随缩放逐步出现</b>：这是为了避免小屏幕上文字互相遮挡；放大后可以看到全部省会。</li>" +
    "</ul></section>" +
    '<section class="info-section"><h3>四路红军主要数据</h3>' +
      '<table class="data-table"><thead><tr><th>路线</th><th>时间</th><th>里程</th><th>人数</th><th>战斗</th></tr></thead><tbody>' +
        "<tr><td>红一方面军</td><td>1934.10—1935.10</td><td>二万五千里</td><td>8.6万→6000余人</td><td>380余次</td></tr>" +
        "<tr><td>红二方面军</td><td>1935.11—1936.10</td><td>近二万里</td><td>1.7万→1.1万余人</td><td>110次</td></tr>" +
        "<tr><td>红四方面军</td><td>1935.03—1936.10</td><td>一万余里</td><td>8万→4.2万余人</td><td>数百次*</td></tr>" +
        "<tr><td>红二十五军</td><td>1934.11—1935.09</td><td>近一万里</td><td>2980→3400余人</td><td>数十次*</td></tr>" +
      "</tbody></table>" +
      '<p class="summary-note">* 红四方面军、红二十五军的长征战斗总数在不同战史著作中统计口径不一。本图对红四方面军采用“数百次”、对红二十五军采用“数十次”的概括表述，并在图中标注其关键战役；不把未核实的总数写成确定数字。</p>' +
    "</section>" +
    '<section class="info-section"><h3>史料与统计口径</h3>' +
      "<p>路线、时间、里程、人数与战斗次数主要依据《人民日报》2016年10月21日《数说长征》、人民网《长征知多少》、中国青年网《长征概况》及各地党史部门公开资料。红一方面军“380余次”、红二方面军“110次”采用上述报道口径。</p>" +
      "<p>省界按今制标绘；历史地名保留当时称谓，并在释文中注明今地（如懋功今小金、将台堡今属宁夏西吉）。路线为根据历史文献和地名整理的示意性连线，不是 GPS 行军轨迹；山区路段尤其做了概化处理。</p>" +
      "<p>《七律·长征》写于1935年10月，诗中“三军”指1936年10月会师后的红一、红二、红四方面军。诗句与节点的对应为教学性系联，首联总写长征，并非每一句都实指某一地点。</p>" +
    "</section>" +
    '<section class="info-section"><h3>底图与数据</h3><ul>' +
      "<li>地形：Esri World Hillshade（灰度晕渲，经提亮处理，仅作地形背景）。</li>" +
      "<li>省界、国界、九段线：DataV 公开中国省级行政区划数据；南海诸岛另作插图。</li>" +
      "<li>河流：Natural Earth 1:10m Rivers，另补绘湘江、乌江、赤水河、大渡河、嘉陵江、于都河、渭水等历史相关河流。</li>" +
      "<li>投影：Web Mercator；比例尺随缩放变化。省界数据与地形底图的坐标基准可能存在数百米级差异，本图用于宏观示意，不作边界勘测依据。</li>" +
    "</ul></section>" +
    '<section class="info-section"><h3>主要参考</h3><ol class="source-list">' +
      '<li><a href="http://dangshi.people.com.cn/gb/n1/2016/1021/c85037-28795603.html" target="_blank" rel="noopener">《数说长征：英勇转战十几省 到达陕甘六万人》，《人民日报》2016-10-21</a></li>' +
      '<li><a href="http://dangshi.people.com.cn/GB/n1/2016/1021/c85037-28797113.html" target="_blank" rel="noopener">《长征知多少》，人民网 2016-10-21</a></li>' +
      '<li><a href="http://military.people.com.cn/BIG5/n1/2016/1025/c1011-28804180.html" target="_blank" rel="noopener">《长征·光辉历程》，《人民日报》2016-10-25</a></li>' +
      '<li><a href="https://news.cri.cn/20160727/2d0bbc15-6916-67ad-c980-4ab278e233e5-4.html" target="_blank" rel="noopener">《长征概况》，中国青年网 / 国际在线 2016-07-27</a></li>' +
      '<li><a href="https://www.gzstv.com/a/c773d5bd6351484f8cc0392409741d99" target="_blank" rel="noopener">《馆长说党史丨毛泽东谈遵义会议》，贵州广播电视台 2021-06-21</a></li>' +
      '<li><a href="https://www.whdsw.org.cn/hyyjn/415.jhtml" target="_blank" rel="noopener">《红色铁流转战万里——纪念红二十五军英勇长征暨红军长征胜利70周年》，武汉党史网</a></li>' +
      '<li>毛泽东《七律·长征》《忆秦娥·娄山关》《清平乐·六盘山》《六言诗·给彭德怀同志》《论反对日本帝国主义的策略》。</li>' +
      '<li>中共中央党史研究室《中国共产党历史》第一卷；《中国工农红军长征史》相关卷册。</li>' +
    "</ol></section>" +
    '<div class="info-callout">本页为学习与科普用途。若用于出版、教学课件或展览，请以权威党史著作和纪念馆展陈为准，并核对最新研究成果。</div>';

  $("#infoBtn").addEventListener("click", () => openModal("infoModal"));

  /* ---------------------------------------------------------------- reset + hint */
  $("#resetBtn").addEventListener("click", () => {
    clearRoute();
    map.closePopup();
    hideHint();
    fitHome(true);
  });

  const hint = $("#hint");
  let hintTimer = 0;
  function showHint() {
    if (!hint) return;
    hint.classList.add("show");
    window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(hideHint, 9500);
  }
  function hideHint() {
    if (!hint) return;
    hint.classList.remove("show");
    window.clearTimeout(hintTimer);
  }
  $("#hintClose").addEventListener("click", hideHint);

  /* ---------------------------------------------------------------- initial */
  // Fit after the first layout pass so mobile browser chrome settles.
  window.setTimeout(() => {
    fitHome(false);
    scheduleLabels();
  }, 160);

  // Optional deep links: ?route=r1, ?node=zunyi, ?poem=1, ?info=1
  window.setTimeout(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("nohint")) hideHint();
    if (params.get("route")) selectRoute(params.get("route"));
    if (params.get("poem")) openModal("poemModal");
    if (params.get("info")) openModal("infoModal");
    if (params.get("node")) openNode(params.get("node"));
  }, 1000);

  // Expose a tiny debug handle for screenshots / verification.
  window.__LM__ = {
    map,
    selectRoute,
    clearRoute,
    openNode,
    get activeRoute() { return activeRoute; },
    routeVisuals,
    nodeMarkers
  };
})();
