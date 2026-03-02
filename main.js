const BINANCE = "https://api.binance.com/api/v3";
const COIN_COLORS = { bitcoin: "#22c55e", ethereum: "#3b82f6" };

const COIN_META = {
  bitcoin: {
    symbol: "BTCUSDT",
    name: "Bitcoin",
    short: "BTC",
    logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/4/46/Bitcoin.svg/64px-Bitcoin.svg.png",
  },
  ethereum: {
    symbol: "ETHUSDT",
    name: "Ethereum",
    short: "ETH",
    logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/6/6f/Ethereum-icon-purple.svg/64px-Ethereum-icon-purple.svg.png",
  },
};

const state = {
  coins: [],
  selection: { bitcoin: null, ethereum: null },
  moments: { bitcoin: [], ethereum: [] },
  comparisons: [],
  compareSelection: { bitcoin: [], ethereum: [] },
  nextComparisonId: 1,
};

const elements = {
  coinsGrid: document.getElementById("coinsGrid"),
  statusText: document.getElementById("statusText"),
  statusChip: document.getElementById("statusChip"),
  refreshBtn: document.getElementById("refreshBtn"),
  momentsBtcList: document.getElementById("momentsBtcList"),
  momentsEthList: document.getElementById("momentsEthList"),
  comparisonTable: document.getElementById("comparisonTable"),
  comparisonBody: document.getElementById("comparisonBody"),
  comparisonEmpty: document.getElementById("comparisonEmpty"),
};

let btcChart;
let ethChart;

function fmt(value, maxFrac = 2) {
  if (value == null || Number.isNaN(value)) return "-";
  return `$${Number(value).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFrac,
  })}`;
}

function fmtCompact(value) {
  if (value == null || Number.isNaN(value)) return "-";
  return Number(value).toLocaleString("en-US", {
    notation: "compact",
    maximumFractionDigits: 2,
  });
}

function fmtPct(value) {
  if (value == null || Number.isNaN(value)) return "-";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

function fmtTime(ms) {
  return new Date(ms).toLocaleString("nl-NL", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function shortTime(ms) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function setStatus(text, isError = false) {
  elements.statusText.textContent = text;
  elements.statusText.style.color = isError ? "#dc2626" : "#64748b";
  elements.statusChip.textContent = isError ? "Fout" : "Live";
  elements.statusChip.style.color = isError ? "#991b1b" : "#0f5132";
  elements.statusChip.style.background = isError ? "#fee2e2" : "#ecfdf3";
  elements.statusChip.style.borderColor = isError ? "#fecaca" : "#86efac";
}

function metricHTML(label, value) {
  return `<div><span class="metric-label">${label}</span><span class="metric-value">${value}</span></div>`;
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

async function fetchTicker(symbol) {
  const res = await fetch(`${BINANCE}/ticker/24hr?symbol=${symbol}`);
  if (!res.ok) throw new Error(`Ticker ${symbol} failed`);
  return res.json();
}

async function fetchHourlyKlines(symbol) {
  const res = await fetch(`${BINANCE}/klines?symbol=${symbol}&interval=1h&limit=24`);
  if (!res.ok) throw new Error(`Klines ${symbol} failed`);
  const raw = await res.json();
  return raw.map((k) => ({ x: Number(k[0]), y: Number(k[4]) }));
}

function renderCoinCards() {
  if (!state.coins.length) {
    elements.coinsGrid.innerHTML =
      '<article class="coin-card"><p>Geen data beschikbaar.</p></article>';
    return;
  }
  elements.coinsGrid.innerHTML = state.coins
    .map((coin) => {
      const up = coin.change24h >= 0;
      return `
      <article class="coin-card">
        <div class="coin-head">
          <div class="coin-id">
            <img class="coin-logo" src="${coin.logo}" alt="${coin.name}" />
            <div><h3>${coin.name}</h3><p>${coin.short}</p></div>
          </div>
          <div class="coin-price">
            <strong>${fmt(coin.price)}</strong>
            <div class="change-row">
              <span class="pill ${up ? "up" : "down"}">24h ${fmtPct(coin.change24h)}</span>
            </div>
          </div>
        </div>
        <div class="coin-metrics">
          ${metricHTML("24h High", fmt(coin.high24h))}
          ${metricHTML("24h Low", fmt(coin.low24h))}
          ${metricHTML("24h Volume", fmtCompact(coin.volume))}
          ${metricHTML("Gewogen gem.", fmt(coin.weightedAvg))}
        </div>
      </article>`;
    })
    .join("");
}

function buildGradient(ctx, area, colorHex) {
  const g = ctx.createLinearGradient(0, area.top, 0, area.bottom);
  if (colorHex === "#22c55e") {
    g.addColorStop(0, "rgba(34,197,94,0.30)");
    g.addColorStop(1, "rgba(34,197,94,0.02)");
  } else {
    g.addColorStop(0, "rgba(59,130,246,0.28)");
    g.addColorStop(1, "rgba(59,130,246,0.02)");
  }
  return g;
}

function getChartForCoin(coinKey) {
  return coinKey === "bitcoin" ? btcChart : ethChart;
}

function updateMarkerDataset(coinKey) {
  const chart = getChartForCoin(coinKey);
  const moments = state.moments[coinKey];
  const sel = state.selection[coinKey];

  const markerPoints = moments.map((m) => ({ x: m.timestamp, y: m.price }));
  if (sel && !moments.some((m) => m.timestamp === sel.timestamp)) {
    markerPoints.push({ x: sel.timestamp, y: sel.price });
  }

  if (chart.data.datasets.length < 2) {
    chart.data.datasets.push({
      data: markerPoints,
      borderColor: "transparent",
      backgroundColor: coinKey === "bitcoin" ? "#166534" : "#1e40af",
      pointRadius: 7,
      pointHoverRadius: 9,
      pointStyle: "circle",
      pointBorderColor: "#fff",
      pointBorderWidth: 2,
      showLine: false,
      fill: false,
    });
  } else {
    chart.data.datasets[1].data = markerPoints;
  }
  chart.update();
}

function handleChartClick(coinKey, event, chartInstance) {
  const points = chartInstance.getElementsAtEventForMode(
    event, "nearest", { intersect: false }, false
  );
  if (!points.length) return;

  const idx = points[0].index;
  const ds = points[0].datasetIndex;
  if (ds !== 0) return;

  const dataPoint = chartInstance.data.datasets[0].data[idx];
  if (!dataPoint) return;

  state.selection[coinKey] = {
    timestamp: dataPoint.x,
    price: dataPoint.y,
  };

  updateMarkerDataset(coinKey);
  saveMoment(coinKey);
}

function isDuplicateTimestamp(coinKey, timestamp) {
  return state.moments[coinKey].some((m) => m.timestamp === timestamp);
}

function saveMoment(coinKey) {
  const sel = state.selection[coinKey];
  if (!sel) return;

  if (isDuplicateTimestamp(coinKey, sel.timestamp)) return;

  if (state.moments[coinKey].length >= 2) {
    state.moments[coinKey].shift();
    state.comparisons = state.comparisons.filter((c) => c.coin !== coinKey);
  }

  state.moments[coinKey].push({
    id: uid(),
    coin: coinKey,
    coinName: COIN_META[coinKey].name,
    coinShort: COIN_META[coinKey].short,
    timestamp: sel.timestamp,
    price: sel.price,
    favorite: false,
    savedAt: Date.now(),
  });

  state.selection[coinKey] = null;

  renderMomentsList(coinKey);
  updateMarkerDataset(coinKey);
  autoCompare(coinKey);
}

function deleteMoment(coinKey, momentId) {
  state.moments[coinKey] = state.moments[coinKey].filter((m) => m.id !== momentId);
  state.compareSelection[coinKey] = state.compareSelection[coinKey].filter((id) => id !== momentId);
  state.comparisons = state.comparisons.filter(
    (c) => c.favorite || (c.moment1.id !== momentId && c.moment2.id !== momentId)
  );
  renderMomentsList(coinKey);
  renderComparisons();
  updateMarkerDataset(coinKey);
}

function toggleFavorite(coinKey, momentId) {
  const moment = state.moments[coinKey].find((m) => m.id === momentId);
  if (moment) moment.favorite = !moment.favorite;
  renderMomentsList(coinKey);
  renderComparisons();
}

function autoCompare(coinKey) {
  const moments = state.moments[coinKey];
  if (moments.length < 2) return;

  const last = moments[moments.length - 1];
  const prev = moments[moments.length - 2];

  const alreadyExists = state.comparisons.some(
    (c) =>
      c.coin === coinKey &&
      ((c.moment1.id === prev.id && c.moment2.id === last.id) ||
       (c.moment1.id === last.id && c.moment2.id === prev.id))
  );
  if (alreadyExists) return;

  createComparison(coinKey, prev.id, last.id);
}

function createComparison(coinKey, id1, id2) {
  const m1 = state.moments[coinKey].find((m) => m.id === id1);
  const m2 = state.moments[coinKey].find((m) => m.id === id2);
  if (!m1 || !m2) return;

  const diff = m2.price - m1.price;
  const pct = m1.price !== 0 ? (diff / m1.price) * 100 : 0;

  state.comparisons.push({
    id: state.nextComparisonId++,
    coin: coinKey,
    coinName: COIN_META[coinKey].name,
    coinShort: COIN_META[coinKey].short,
    moment1: { ...m1 },
    moment2: { ...m2 },
    diff,
    pct,
    favorite: m1.favorite || m2.favorite,
  });

  renderComparisons();
}

function deleteComparison(compId) {
  state.comparisons = state.comparisons.filter((c) => c.id !== compId);
  renderComparisons();
}

function reCompare(compId) {
  const comp = state.comparisons.find((c) => c.id === compId);
  if (!comp) return;

  const m1 = state.moments[comp.coin].find((m) => m.id === comp.moment1.id);
  const m2 = state.moments[comp.coin].find((m) => m.id === comp.moment2.id);
  if (!m1 || !m2) return;

  comp.moment1 = { ...m1 };
  comp.moment2 = { ...m2 };
  comp.diff = m2.price - m1.price;
  comp.pct = m1.price !== 0 ? (comp.diff / m1.price) * 100 : 0;

  renderComparisons();
}

function toggleComparisonFavorite(compId) {
  const comp = state.comparisons.find((c) => c.id === compId);
  if (comp) comp.favorite = !comp.favorite;
  renderComparisons();
}

function renderMomentsList(coinKey) {
  const listEl = coinKey === "bitcoin" ? elements.momentsBtcList : elements.momentsEthList;
  const moments = state.moments[coinKey];
  const compareSelected = state.compareSelection[coinKey];

  if (!moments.length) {
    listEl.innerHTML = '<p class="empty-msg">Nog geen momenten opgeslagen.</p>';
    return;
  }

  listEl.innerHTML = moments
    .map((m) => {
      const isCompSel = compareSelected.includes(m.id);
      return `
      <div class="moment-item ${isCompSel ? "selected-for-compare" : ""} ${m.favorite ? "favorite" : ""}"
           data-id="${m.id}" data-coin="${coinKey}">
        <div class="moment-info">
          <span>${fmtTime(m.timestamp)}</span>
          <strong>${fmt(m.price)}</strong>
        </div>
        <div class="moment-actions">
          <button type="button" class="btn-fav" data-action="fav" title="Favoriet">${m.favorite ? "&#9733;" : "&#9734;"}</button>
          <button type="button" class="btn-del" data-action="del" title="Verwijder">&#10005;</button>
        </div>
      </div>`;
    })
    .join("");
}

function renderComparisons() {
  const rows = state.comparisons;

  if (!rows.length) {
    elements.comparisonTable.classList.remove("has-rows");
    elements.comparisonEmpty.style.display = "";
    elements.comparisonBody.innerHTML = "";
    return;
  }

  elements.comparisonTable.classList.add("has-rows");
  elements.comparisonEmpty.style.display = "none";

  elements.comparisonBody.innerHTML = rows
    .map((c) => {
      const cls = c.diff >= 0 ? "diff-positive" : "diff-negative";
      const sign = c.diff >= 0 ? "+" : "";
      return `
      <tr data-comp-id="${c.id}">
        <td><strong>${c.coinShort}</strong></td>
        <td>${fmtTime(c.moment1.timestamp)}<br/>${fmt(c.moment1.price)}</td>
        <td>${fmtTime(c.moment2.timestamp)}<br/>${fmt(c.moment2.price)}</td>
        <td class="${cls}">${sign}${fmt(Math.abs(c.diff))}</td>
        <td class="${cls}">${fmtPct(c.pct)}</td>
        <td class="actions-cell">
          <button type="button" data-action="fav-comp" title="Favoriet">${c.favorite ? "&#9733;" : "&#9734;"}</button>
          <button type="button" class="btn-row-del" data-action="del-comp" title="Verwijder">&#10005;</button>
        </td>
      </tr>`;
    })
    .join("");
}

function createChart(canvasId, color, coinKey) {
  const chart = new Chart(document.getElementById(canvasId), {
    type: "line",
    data: {
      datasets: [
        {
          data: [],
          borderColor: color,
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.35,
          borderWidth: 2.2,
          fill: true,
          backgroundColor(context) {
            const { ctx, chartArea } = context.chart;
            if (!chartArea) return "rgba(0,0,0,0)";
            return buildGradient(ctx, chartArea, color);
          },
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: "nearest", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#0f172a",
          titleColor: "#f8fafc",
          bodyColor: "#e2e8f0",
          padding: 10,
          displayColors: false,
          filter(tooltipItem) {
            return tooltipItem.datasetIndex === 0;
          },
          callbacks: {
            title(items) {
              if (!items.length) return "";
              return fmtTime(items[0].raw.x);
            },
            label(item) {
              return `Prijs: ${fmt(item.raw.y)}`;
            },
          },
        },
      },
      scales: {
        x: {
          type: "linear",
          grid: { color: "#edf2f7" },
          ticks: {
            color: "#64748b",
            maxTicksLimit: 7,
            callback(value) {
              return shortTime(value);
            },
          },
        },
        y: {
          grid: { color: "#edf2f7" },
          ticks: {
            color: "#64748b",
            callback(value) {
              return fmt(value, 0);
            },
          },
        },
      },
      onClick(event) {
        handleChartClick(coinKey, event, chart);
      },
    },
  });
  return chart;
}

function showSkeleton() {
  elements.coinsGrid.innerHTML =
    '<article class="coin-card skeleton-card"></article><article class="coin-card skeleton-card"></article>';
}

async function refreshDashboard() {
  showSkeleton();
  setStatus("Data laden...");
  try {
    const [btcTicker, ethTicker, btcKlines, ethKlines] = await Promise.all([
      fetchTicker("BTCUSDT"),
      fetchTicker("ETHUSDT"),
      fetchHourlyKlines("BTCUSDT"),
      fetchHourlyKlines("ETHUSDT"),
    ]);

    state.coins = [
      {
        ...COIN_META.bitcoin,
        price: Number(btcTicker.lastPrice),
        change24h: Number(btcTicker.priceChangePercent),
        high24h: Number(btcTicker.highPrice),
        low24h: Number(btcTicker.lowPrice),
        volume: Number(btcTicker.quoteVolume),
        weightedAvg: Number(btcTicker.weightedAvgPrice),
      },
      {
        ...COIN_META.ethereum,
        price: Number(ethTicker.lastPrice),
        change24h: Number(ethTicker.priceChangePercent),
        high24h: Number(ethTicker.highPrice),
        low24h: Number(ethTicker.lowPrice),
        volume: Number(ethTicker.quoteVolume),
        weightedAvg: Number(ethTicker.weightedAvgPrice),
      },
    ];

    renderCoinCards();

    btcChart.data.datasets[0].data = btcKlines;
    btcChart.update();
    updateMarkerDataset("bitcoin");

    ethChart.data.datasets[0].data = ethKlines;
    ethChart.update();
    updateMarkerDataset("ethereum");

    setStatus(`Laatste update: ${new Date().toLocaleString("nl-NL")}`);
  } catch (error) {
    console.error(error);
    setStatus("Data kon niet geladen worden. Check je internet.", true);
  }
}

function handleMomentsClick(event) {
  const btn = event.target.closest("[data-action]");
  if (!btn) return;
  const item = btn.closest(".moment-item");
  if (!item) return;
  const coinKey = item.dataset.coin;
  const momentId = item.dataset.id;

  switch (btn.dataset.action) {
    case "del":
      deleteMoment(coinKey, momentId);
      break;
    case "fav":
      toggleFavorite(coinKey, momentId);
      break;
  }
}

function handleComparisonClick(event) {
  const btn = event.target.closest("[data-action]");
  if (!btn) return;
  const row = btn.closest("tr");
  if (!row) return;
  const compId = Number(row.dataset.compId);

  switch (btn.dataset.action) {
    case "del-comp":
      deleteComparison(compId);
      break;
    case "recompare":
      reCompare(compId);
      break;
    case "fav-comp":
      toggleComparisonFavorite(compId);
      break;
  }
}

function bindEvents() {
  elements.refreshBtn.addEventListener("click", refreshDashboard);

  elements.momentsBtcList.addEventListener("click", handleMomentsClick);
  elements.momentsEthList.addEventListener("click", handleMomentsClick);
  elements.comparisonBody.addEventListener("click", handleComparisonClick);
}

function init() {
  btcChart = createChart("btcChart", COIN_COLORS.bitcoin, "bitcoin");
  ethChart = createChart("ethChart", COIN_COLORS.ethereum, "ethereum");

  bindEvents();
  refreshDashboard();

  setInterval(refreshDashboard, 60 * 60 * 1000);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
