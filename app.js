const currencyTable = document.getElementById('currency-table');
const searchInput = document.getElementById('currency-search');
const detailPanel = document.getElementById('detail-panel');
const emptyState = document.getElementById('empty-state');
const quickCards = document.getElementById('quick-cards');
const statsGrid = document.getElementById('stats-grid');
const chartContainer = document.getElementById('chart-container');
const chartStatus = document.getElementById('chart-status');
const chartSubtitle = document.getElementById('chart-subtitle');
const refreshBtn = document.getElementById('btn-refresh');
const refreshIcon = document.getElementById('refresh-icon');
const lastUpdatedEl = document.getElementById('last-updated');
const heroUsdIdrEl = document.getElementById('hero-usd-idr');
const liveLabel = document.getElementById('live-label');
const apiStatus = document.getElementById('api-status');
const currencyCount = document.getElementById('currency-count');

const CURRENCIES = [
  { code: 'USD', name: 'US Dollar', flag: '🇺🇸', region: 'Mata uang utama dunia', group: 'Utama' },
  { code: 'JPY', name: 'Yen Jepang', flag: '🇯🇵', region: 'Asia Timur', group: 'Asia' },
  { code: 'SGD', name: 'Dollar Singapura', flag: '🇸🇬', region: 'Asia Tenggara', group: 'Asia' },
  { code: 'CNY', name: 'Yuan Tiongkok', flag: '🇨🇳', region: 'Asia Timur', group: 'Asia' },
  { code: 'HKD', name: 'Dollar Hong Kong', flag: '🇭🇰', region: 'Asia Timur', group: 'Asia' },
  { code: 'KRW', name: 'Won Korea Selatan', flag: '🇰🇷', region: 'Asia Timur', group: 'Asia' },
  { code: 'SAR', name: 'Riyal Saudi', flag: '🇸🇦', region: 'Timur Tengah / Mitra Asia', group: 'Asia' },
  { code: 'AED', name: 'Dirham UEA', flag: '🇦🇪', region: 'Timur Tengah / Mitra Asia', group: 'Asia' },
  { code: 'MYR', name: 'Ringgit Malaysia', flag: '🇲🇾', region: 'Asia Tenggara', group: 'Asia' },
  { code: 'THB', name: 'Baht Thailand', flag: '🇹🇭', region: 'Asia Tenggara', group: 'Asia' },
  { code: 'EUR', name: 'Euro', flag: '🇪🇺', region: 'Eropa', group: 'Dunia' },
  { code: 'GBP', name: 'Pound Sterling', flag: '🇬🇧', region: 'Eropa', group: 'Dunia' },
  { code: 'CHF', name: 'Franc Swiss', flag: '🇨🇭', region: 'Eropa', group: 'Dunia' },
  { code: 'AUD', name: 'Dollar Australia', flag: '🇦🇺', region: 'Pasifik', group: 'Dunia' }
];

let ratesByCode = {}; // code -> IDR per 1 unit
let previousRatesByCode = {}; // code -> previous IDR per 1 unit
let filteredCurrencies = [...CURRENCIES];
let selectedCode = 'USD';
let selectedRange = 30;
let chart = null;
let areaSeries = null;
let refreshTimer = null;
let isLoading = false;

const idrFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 2
});

const compactNumber = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 2
});

function formatIDR(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return '-';
  // For large values (like USD/IDR) show no decimals, for small show decimals
  const abs = Math.abs(value);
  const digits = abs >= 100 ? 2 : abs >= 1 ? 4 : 6;
  return 'Rp' + new Intl.NumberFormat('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: digits }).format(value);
}

function formatChange(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return '0,00%';
  const sign = value > 0 ? '+' : '';
  return sign + value.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
}

function getChange(code) {
  const current = ratesByCode[code];
  const prev = previousRatesByCode[code];
  if (!current || !prev) return null;
  return ((current - prev) / prev) * 100;
}

function setStatus(ok, message) {
  liveLabel.textContent = message;
  apiStatus.textContent = `STATUS DATA: ${ok ? 'AKTIF' : 'GANGGUAN'}`;
  apiStatus.className = `text-[10px] font-bold px-2 py-1 rounded border ${ok ? 'text-red-700 bg-red-50 border-red-100' : 'text-red-700 bg-red-50 border-red-100'}`;
}

function setLoading(loading) {
  isLoading = loading;
  refreshBtn.disabled = loading;
  refreshBtn.classList.toggle('opacity-70', loading);
  refreshBtn.classList.toggle('cursor-not-allowed', loading);
  refreshIcon.classList.toggle('animate-spin', loading);
}

async function fetchRates() {
  // Primary: open.er-api.com (free, CORS-friendly). USD base gives rates in other currencies.
  // We need IDR per 1 unit of each currency: IDR_per_CODE = USDIDR / USDCODE
  const res = await fetch('https://open.er-api.com/v6/latest/USD', { cache: 'no-store' });
  if (!res.ok) throw new Error('Gagal mengambil data kurs');
  const data = await res.json();
  if (data.result !== 'success' || !data.rates || !data.rates.IDR) {
    throw new Error('Format data kurs tidak valid');
  }
  const usdToIdr = data.rates.IDR;
  const usdRates = data.rates;
  const next = {};
  for (const c of CURRENCIES) {
    const usdToCode = usdRates[c.code];
    if (!usdToCode) continue;
    next[c.code] = usdToIdr / usdToCode; // IDR per 1 CODE
  }
  // Sanity: USD should equal usdToIdr
  next['USD'] = usdToIdr;

  // Keep previous for change indicator (only if we already had data)
  if (Object.keys(ratesByCode).length > 0) {
    previousRatesByCode = { ...ratesByCode };
  } else {
    // Seed previous from a tiny offset-less copy so first render is calm
    previousRatesByCode = { ...next };
  }
  ratesByCode = next;

  const updateTime = data.time_last_update_utc ? new Date(data.time_last_update_utc) : new Date();
  lastUpdatedEl.textContent = updateTime.toLocaleString('id-ID', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short'
  });
  heroUsdIdrEl.textContent = formatIDR(ratesByCode['USD']);
  return data;
}

function renderTable() {
  const list = filteredCurrencies;
  currencyCount.textContent = `${list.length} mata uang`;

  if (list.length === 0) {
    currencyTable.innerHTML = `
      <tr>
        <td class="p-8 text-center text-sm text-gray-500">
          Mata uang tidak ditemukan. Coba kata kunci lain.
        </td>
      </tr>`;
    return;
  }

  currencyTable.innerHTML = list.map(c => {
    const rate = ratesByCode[c.code];
    const change = getChange(c.code);
    const isUp = change !== null && change > 0;
    const isDown = change !== null && change < 0;
    const changeColor = isUp ? 'text-red-600' : isDown ? 'text-slate-600' : 'text-gray-500';
    const changeIcon = isUp ? '▲' : isDown ? '▼' : '•';
    const selected = c.code === selectedCode ? 'selected-row bg-red-50/40' : '';

    return `
      <tr data-code="${c.code}" onclick="window.selectCurrency('${c.code}')"
          class="cursor-pointer hover:bg-red-50/60 border-b border-gray-100 transition-all ${selected}">
        <td class="py-4 px-4 md:px-5">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-white border border-red-300 flex items-center justify-center text-lg shadow-sm flex-shrink-0">${c.flag}</div>
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="text-base font-extrabold text-gray-900">${c.code}</span>
                <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 uppercase tracking-wide">${c.group}</span>
              </div>
              <div class="text-xs text-gray-500 truncate">${c.name}</div>
            </div>
          </div>
        </td>
        <td class="py-4 px-4 md:px-5 text-right">
          <div class="price-val mono text-base md:text-lg font-bold text-gray-900">${rate ? formatIDR(rate) : '-'}</div>
          <div class="change-val text-[11px] ${changeColor} font-black mt-0.5">
            ${changeIcon} ${change === null ? 'stabil' : formatChange(change)}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function renderStats(code) {
  const c = CURRENCIES.find(x => x.code === code);
  const rate = ratesByCode[code];
  const change = getChange(code);
  const isUp = change !== null && change >= 0;
  const usdRate = ratesByCode['USD'];
  const perUsd = (code === 'USD') ? 1 : (usdRate && rate ? (usdRate / rate) : null); // how many CODE per 1 USD

  const cards = [
    {
      label: 'Kurs ke Rupiah',
      value: formatIDR(rate),
      note: `1 ${code} = Rupiah`,
      accent: 'text-red-600'
    },
    {
      label: 'Perubahan (sesi ini)',
      value: change === null ? 'Stabil' : formatChange(change),
      note: 'Dibanding pembaruan sebelumnya',
      accent: isUp ? 'text-red-600' : 'text-slate-700'
    },
    {
      label: 'Nilai per 1 USD',
      value: perUsd ? (compactNumber.format(perUsd) + ' ' + code) : '-',
      note: 'Referensi silang USD',
      accent: 'text-gray-800'
    },
    {
      label: 'Kategori',
      value: c ? c.group : '-',
      note: c ? c.region : '',
      accent: 'text-gray-800'
    }
  ];

  statsGrid.innerHTML = cards.map(card => `
    <div class="bg-gray-50 p-4 md:p-5 border border-gray-100 rounded-xl">
      <div class="text-[10px] text-gray-400 font-black uppercase tracking-widest mb-2">${card.label}</div>
      <div class="text-base md:text-lg font-bold ${card.accent} mono leading-tight">${card.value}</div>
      <div class="text-[11px] text-gray-500 mt-2 leading-snug">${card.note}</div>
    </div>
  `).join('');
}

function renderQuickCards(activeCode) {
  const others = CURRENCIES.filter(c => c.code !== activeCode).slice(0, 6);
  quickCards.innerHTML = others.map(c => {
    const rate = ratesByCode[c.code];
    const change = getChange(c.code);
    const isUp = change !== null && change >= 0;
    const color = isUp ? 'text-red-600' : 'text-slate-600';
    return `
      <button onclick="window.selectCurrency('${c.code}')" class="text-left bg-white p-4 border border-gray-100 rounded-xl hover:border-red-400 hover:shadow-sm transition-all group">
        <div class="flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-9 h-9 rounded-lg bg-white border border-red-300 flex items-center justify-center text-base">${c.flag}</div>
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="text-sm font-extrabold text-gray-900">${c.code}</span>
                <span class="text-[10px] text-gray-400 font-semibold truncate">${c.name}</span>
              </div>
              <div class="text-[11px] text-gray-500 mono">${formatIDR(rate)}</div>
            </div>
          </div>
          <div class="text-[11px] font-black ${color}">${change === null ? '•' : formatChange(change)}</div>
        </div>
      </button>
    `;
  }).join('');
}

function setActiveRow(code) {
  document.querySelectorAll('#currency-table tr[data-code]').forEach(row => {
    row.classList.toggle('selected-row', row.dataset.code === code);
    row.classList.toggle('bg-red-50/40', row.dataset.code === code);
  });
}

async function fetchHistory(code, days) {
  // Frankfurter supports many currencies but not all (e.g. SAR, AED may be missing).
  // We'll request USD->CODE and USD->IDR and compute IDR per CODE = IDR / CODE.
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - days);
  const fmt = (d) => d.toISOString().slice(0, 10);
  const symbols = encodeURIComponent(['IDR', code].filter((v, i, a) => a.indexOf(v) === i).join(','));
  const url = `https://api.frankfurter.dev/v1/${fmt(start)}..${fmt(end)}?base=USD&symbols=${symbols}`;

  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('Riwayat tidak tersedia');
  const data = await res.json();
  if (!data.rates) throw new Error('Data riwayat tidak valid');

  const points = Object.entries(data.rates)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, r]) => {
      const usdToIdr = r.IDR;
      const usdToCode = code === 'USD' ? 1 : r[code];
      if (!usdToIdr || !usdToCode) return null;
      return { time: date, value: usdToIdr / usdToCode };
    })
    .filter(Boolean);

  if (points.length < 2) throw new Error('Titik data riwayat tidak cukup');
  return points;
}

function renderChart(points, code) {
  if (!chartContainer || typeof LightweightCharts === 'undefined') return;
  chartContainer.innerHTML = '';

  chart = LightweightCharts.createChart(chartContainer, {
    width: chartContainer.clientWidth,
    height: 420,
    layout: { background: { color: '#ffffff' }, textColor: '#4b5563', fontFamily: 'Plus Jakarta Sans' },
    grid: { vertLines: { color: '#f3f4f6' }, horzLines: { color: '#f3f4f6' } },
    timeScale: { borderColor: '#e5e7eb', timeVisible: false },
    rightPriceScale: { borderColor: '#e5e7eb' },
    crosshair: { vertLine: { color: '#94a3b8' }, horzLine: { color: '#94a3b8' } },
    localization: { locale: 'id-ID' }
  });

  areaSeries = chart.addSeries(LightweightCharts.AreaSeries, {
    lineColor: '#dc2626',
    topColor: 'rgba(220, 38, 38, 0.18)',
    bottomColor: 'rgba(220, 38, 38, 0.01)',
    lineWidth: 3,
    priceFormat: { type: 'custom', formatter: (p) => formatIDR(p) }
  });

  areaSeries.setData(points);
  chart.timeScale().fitContent();

  // show latest/first for status
  const first = points[0].value;
  const last = points[points.length - 1].value;
  const diff = ((last - first) / first) * 100;
  const up = diff >= 0;
  chartStatus.innerHTML = `
    <span class="font-semibold ${up ? 'text-red-700' : 'text-slate-700'}">${up ? 'Naik' : 'Turun'} ${formatChange(diff)}</span>
    <span class="text-gray-400 mx-2">•</span>
    <span>Rentang ${points.length} hari data (${points[0].time} s/d ${points[points.length - 1].time})</span>
    <span class="text-gray-400 mx-2">•</span>
    <span class="text-gray-500">Sumber riwayat: Frankfurter (ECB)</span>
  `;
}

async function loadChart(code, rangeDays) {
  chartSubtitle.textContent = `Pergerakan ${code}/IDR (${rangeDays} hari terakhir)`;
  chartStatus.textContent = 'Memuat data grafik...';
  chartContainer.innerHTML = '<div class="p-10"><div class="skeleton h-64 w-full"></div></div>';
  try {
    const points = await fetchHistory(code, rangeDays);
    renderChart(points, code);
  } catch (err) {
    console.warn('Chart error:', err);
    chartContainer.innerHTML = `
      <div class="h-[320px] flex flex-col items-center justify-center text-center px-6 bg-gray-50">
        <div class="w-12 h-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mb-3">
          <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M12 2a10 10 0 100 20 10 10 0 000-20z"></path></svg>
        </div>
        <p class="text-sm font-bold text-gray-800 mb-1">Grafik riwayat belum tersedia untuk ${code}</p>
        <p class="text-xs text-gray-500 max-w-md">Kurs real-time tetap ditampilkan di atas. Beberapa mata uang (mis. SAR/AED) tidak disediakan oleh sumber riwayat gratis.</p>
      </div>`;
    chartStatus.textContent = 'Grafik riwayat tidak tersedia untuk mata uang ini. Kurs saat ini tetap akurat dari sumber utama.';
  }
}

function showDetail(code) {
  const c = CURRENCIES.find(x => x.code === code);
  const rate = ratesByCode[code];
  if (!c || !rate) return;

  emptyState.classList.add('hidden');
  detailPanel.classList.remove('hidden');

  document.getElementById('detail-flag').textContent = c.flag;
  document.getElementById('detail-name').textContent = c.name;
  document.getElementById('detail-code-pill').textContent = c.code;
  document.getElementById('detail-pair').textContent = `${c.code} / IDR`;
  document.getElementById('detail-region').textContent = `${c.region} • ${c.group}`;
  document.getElementById('detail-price').textContent = formatIDR(rate);

  const change = getChange(c.code);
  const changeEl = document.getElementById('detail-change');
  const isUp = change !== null && change >= 0;
  changeEl.textContent = change === null ? 'Stabil' : formatChange(change);
  changeEl.className = `text-sm md:text-base font-black px-3 py-1.5 rounded-lg ${change === null ? 'bg-gray-100 text-gray-600' : isUp ? 'bg-red-100 text-red-700' : 'bg-red-100 text-red-700'}`;

  renderStats(code);
  renderQuickCards(code);
  setActiveRow(code);
  loadChart(code, selectedRange);
}

window.selectCurrency = function(code) {
  selectedCode = code;
  showDetail(code);
  // On mobile, scroll detail into view after selection
  if (window.innerWidth < 1024) {
    detailPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};

function applySearch() {
  const term = searchInput.value.trim().toUpperCase();
  filteredCurrencies = CURRENCIES.filter(c => {
    if (!term) return true;
    return c.code.includes(term) || c.name.toUpperCase().includes(term) || c.region.toUpperCase().includes(term) || c.group.toUpperCase().includes(term);
  });
  renderTable();
}

function setRange(range) {
  selectedRange = range;
  document.querySelectorAll('.range-btn').forEach(btn => {
    const active = Number(btn.dataset.range) === range;
    btn.className = `range-btn px-3 py-1.5 text-xs font-bold rounded-lg border ${active ? 'border-red-600 bg-red-600 text-white' : 'border-gray-200 bg-white text-gray-600 hover:border-red-400'}`;
  });
  if (selectedCode) loadChart(selectedCode, selectedRange);
}

async function refreshData(manual = false) {
  if (isLoading) return;
  setLoading(true);
  try {
    if (manual) setStatus(true, 'Memperbarui...');
    await fetchRates();
    setStatus(true, 'Real-time aktif');
    applySearch(); // re-render table with current filter
    // Refresh detail numbers without reloading chart on auto refresh
    if (selectedCode && ratesByCode[selectedCode]) {
      const c = CURRENCIES.find(x => x.code === selectedCode);
      document.getElementById('detail-price').textContent = formatIDR(ratesByCode[selectedCode]);
      const change = getChange(selectedCode);
      const changeEl = document.getElementById('detail-change');
      const isUp = change !== null && change >= 0;
      changeEl.textContent = change === null ? 'Stabil' : formatChange(change);
      changeEl.className = `text-sm md:text-base font-black px-3 py-1.5 rounded-lg ${change === null ? 'bg-gray-100 text-gray-600' : isUp ? 'bg-red-100 text-red-700' : 'bg-red-100 text-red-700'}`;
      renderStats(selectedCode);
      renderQuickCards(selectedCode);
      setActiveRow(selectedCode);
      chartSubtitle.textContent = `Pergerakan ${selectedCode}/IDR (${selectedRange} hari terakhir)`;
    }
  } catch (err) {
    console.error(err);
    setStatus(false, 'Gagal memuat');
    apiStatus.textContent = 'STATUS DATA: GANGGUAN';
    if (!Object.keys(ratesByCode).length) {
      currencyTable.innerHTML = `
        <tr>
          <td class="p-8 text-center">
            <p class="text-sm font-semibold text-red-600 mb-2">Gagal memuat data kurs.</p>
            <p class="text-xs text-gray-500 mb-4">Periksa koneksi internet lalu coba lagi.</p>
            <button onclick="location.reload()" class="px-4 py-2 bg-red-600 text-white text-xs font-bold rounded-lg">Muat ulang</button>
          </td>
        </tr>`;
    }
  } finally {
    setLoading(false);
  }
}

async function init() {
  renderTable();
  await refreshData(false);

  // Default selection
  if (ratesByCode[selectedCode]) {
    showDetail(selectedCode);
  } else {
    const first = CURRENCIES.find(c => ratesByCode[c.code]);
    if (first) { selectedCode = first.code; showDetail(first.code); }
  }

  // Auto refresh every 60 seconds
  refreshTimer = setInterval(() => refreshData(false), 60000);
}

searchInput.addEventListener('input', applySearch);

refreshBtn.addEventListener('click', () => refreshData(true));

document.querySelectorAll('.range-btn').forEach(btn => {
  btn.addEventListener('click', () => setRange(Number(btn.dataset.range)));
});

window.addEventListener('resize', () => {
  if (chart && chartContainer) {
    chart.applyOptions({ width: chartContainer.clientWidth });
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (refreshTimer) clearInterval(refreshTimer);
  } else {
    refreshData(false);
    refreshTimer = setInterval(() => refreshData(false), 60000);
  }
});

init();
