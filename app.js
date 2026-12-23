(() => {
  'use strict';

  const STORAGE_KEY = 'autoprofit_cars_v1';
  const INIT_FLAG_KEY = 'autoprofit_initialized_v1';

  // --- Utilities ---
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function parseMoney(val) {
    if (typeof val === 'number') return Math.round(val);
    const cleaned = String(val || '').replace(/[^\d-]/g, '');
    const num = parseInt(cleaned, 10);
    return Number.isNaN(num) ? 0 : num;
  }

  function formatNumber(num) {
    const n = Math.round(Number(num) || 0);
    return n.toLocaleString('vi-VN');
  }

  function formatVND(num) {
    return `${formatNumber(num)} đ`;
  }

  function formatShortVND(num) {
    const n = Number(num) || 0;
    const abs = Math.abs(n);
    const sign = n < 0 ? '-' : '';
    if (abs >= 1_000_000_000) {
      const ty = Math.floor(abs / 1_000_000_000);
      const tr = Math.round((abs % 1_000_000_000) / 1_000_000);
      return tr > 0 ? `${sign}${ty} tỷ ${tr} tr` : `${sign}${ty} tỷ`;
    }
    if (abs >= 1_000_000) {
      const tr = abs / 1_000_000;
      const formatted = Number.isInteger(tr) ? tr : tr.toFixed(1).replace(/\.0$/, '');
      return `${sign}${formatted} triệu`;
    }
    if (abs >= 1_000) {
      return `${sign}${Math.round(abs / 1_000)} nghìn`;
    }
    return `${sign}${abs} đ`;
  }

  function formatPercent(num) {
    const n = Number(num) || 0;
    return `${n.toFixed(1).replace(/\.0$/, '')}%`;
  }

  function formatDateVN(isoDate) {
    if (!isoDate) return '—';
    const parts = isoDate.split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function escapeHTML(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function generateId() {
    return `car_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  // --- Core Calculation Engine ---
  function computeCarMetrics(car) {
    const purchasePrice = parseMoney(car.purchasePrice);
    const brokerFee = parseMoney(car.brokerFee);
    const buyingTripFee = parseMoney(car.buyingTripFee);
    const spaFee = parseMoney(car.spaFee);
    const docWithdrawalFee = parseMoney(car.docWithdrawalFee);
    const notaryFee = parseMoney(car.notaryFee);

    const customExpenses = Array.isArray(car.customExpenses) ? car.customExpenses : [];
    const customTotal = customExpenses.reduce((sum, item) => sum + parseMoney(item.amount), 0);

    const sellStaffFee = parseMoney(car.sellStaffFee);
    const sellDeliveryFee = parseMoney(car.sellDeliveryFee);
    const sellGiftFee = parseMoney(car.sellGiftFee);
    const sellBrokerFee = parseMoney(car.sellBrokerFee);
    const customSellExpenses = Array.isArray(car.customSellExpenses) ? car.customSellExpenses : [];
    const customSellTotal = customSellExpenses.reduce((sum, item) => sum + parseMoney(item.amount), 0);

    const sellingExpensesTotal = sellStaffFee + sellDeliveryFee + sellGiftFee + sellBrokerFee + customSellTotal;
    const inputExtraExpenses = brokerFee + buyingTripFee + spaFee + docWithdrawalFee + notaryFee + customTotal;
    const extraExpenses = inputExtraExpenses + sellingExpensesTotal;
    const totalCost = purchasePrice + extraExpenses;
    const sellingPrice = parseMoney(car.sellingPrice);
    const isSold = car.status === 'sold';

    const hasProfitValue = isSold || sellingPrice > 0;
    const totalProfit = hasProfitValue ? sellingPrice - totalCost : null;

    let myCapitalPct = 100;
    let myCapital = totalCost;
    let myProfitPct = 100;

    if (car.invMode === 'partial') {
      if (car.invInputType === 'amount') {
        myCapital = Math.max(0, parseMoney(car.myCapitalAmount));
        myCapitalPct = totalCost > 0 ? Math.min(100, (myCapital / totalCost) * 100) : 0;
      } else {
        myCapitalPct = Math.min(100, Math.max(0, Number(car.myCapitalPct ?? 50)));
        myCapital = Math.round(totalCost * (myCapitalPct / 100));
      }

      if (car.customProfitSplit) {
        myProfitPct = Math.min(100, Math.max(0, Number(car.myProfitPct ?? myCapitalPct)));
      } else {
        myProfitPct = myCapitalPct;
      }
    }

    const partnerCapital = Math.max(0, totalCost - myCapital);
    const myProfit = totalProfit !== null ? Math.round(totalProfit * (myProfitPct / 100)) : null;
    const partnerProfit = totalProfit !== null ? totalProfit - myProfit : null;
    const myRoi = myCapital > 0 && myProfit !== null ? (myProfit / myCapital) * 100 : 0;
    const totalRoi = totalCost > 0 && totalProfit !== null ? (totalProfit / totalCost) * 100 : 0;

    let partnerDetails = [];
    if (car.invMode === 'partial') {
      if (Array.isArray(car.partners) && car.partners.length > 0) {
        partnerDetails = car.partners.map((p, idx) => {
          const capPct = Math.max(0, Number(p.capitalPct ?? 0));
          const profPct = car.customProfitSplit ? Math.max(0, Number(p.profitPct ?? capPct)) : capPct;
          return {
            name: (p.name || '').trim() || `Đối tác ${idx + 1}`,
            capitalPct: capPct,
            capital: Math.round(totalCost * (capPct / 100)),
            profitPct: profPct,
            profit: totalProfit !== null ? Math.round(totalProfit * (profPct / 100)) : null,
          };
        });
      } else {
        const capPct = Math.max(0, 100 - myCapitalPct);
        const profPct = Math.max(0, 100 - myProfitPct);
        partnerDetails = [
          {
            name: (car.partnerName || '').trim() || 'Đối tác góp vốn',
            capitalPct: capPct,
            capital: partnerCapital,
            profitPct: profPct,
            profit: partnerProfit,
          },
        ];
      }
    }

    const partnerSummaryText = partnerDetails
      .map((p) => `${p.name} (${formatPercent(p.capitalPct)})`)
      .join(', ');

    return {
      purchasePrice,
      brokerFee,
      buyingTripFee,
      spaFee,
      docWithdrawalFee,
      notaryFee,
      customTotal,
      sellStaffFee,
      sellDeliveryFee,
      sellGiftFee,
      sellBrokerFee,
      customSellTotal,
      sellingExpensesTotal,
      extraExpenses,
      totalCost,
      sellingPrice,
      isSold,
      totalProfit,
      myCapitalPct,
      myCapital,
      partnerCapital,
      myProfitPct,
      myProfit,
      partnerProfit,
      partnerDetails,
      partnerSummaryText,
      myRoi,
      totalRoi,
    };
  }

  // --- Sample Data ---
  function getSampleCars() {
    const year = new Date().getFullYear();
    return [
      {
        id: 'sample_1',
        name: 'Mazda 3 1.5 Luxury 2020',
        plate: '30G-682.19',
        buyDate: `${year}-02-05`,
        status: 'sold',
        sellDate: `${year}-02-18`,
        purchasePrice: 465000000,
        brokerFee: 3000000,
        buyingTripFee: 1500000,
        spaFee: 6500000,
        docWithdrawalFee: 2500000,
        notaryFee: 1200000,
        customExpenses: [{ name: 'Thay 2 lốp trước', amount: 4200000 }],
        sellingPrice: 515000000,
        invMode: 'full',
        invInputType: 'percent',
        myCapitalPct: 100,
        myCapitalAmount: 0,
        customProfitSplit: false,
        myProfitPct: 100,
        partnerName: '',
        notes: 'Xe đẹp 1 chủ, bán nhanh trong 2 tuần.',
      },
      {
        id: 'sample_2',
        name: 'Hyundai SantaFe Dầu Cao Cấp 2021',
        plate: '29A-915.42',
        buyDate: `${year}-03-02`,
        status: 'sold',
        sellDate: `${year}-03-21`,
        purchasePrice: 890000000,
        brokerFee: 5000000,
        buyingTripFee: 2500000,
        spaFee: 9000000,
        docWithdrawalFee: 3000000,
        notaryFee: 1500000,
        customExpenses: [{ name: 'Bảo dưỡng cấp 6 vạn', amount: 5500000 }],
        sellingPrice: 970000000,
        invMode: 'partial',
        invInputType: 'percent',
        myCapitalPct: 50,
        myCapitalAmount: 0,
        customProfitSplit: false,
        myProfitPct: 50,
        partnerName: 'Anh Hùng',
        notes: 'Góp vốn 50/50 cùng anh Hùng, chia đều lãi.',
      },
      {
        id: 'sample_3',
        name: 'Toyota Vios 1.5G CVT 2020',
        plate: '51H-441.08',
        buyDate: `${year}-05-10`,
        status: 'sold',
        sellDate: `${year}-05-28`,
        purchasePrice: 410000000,
        brokerFee: 2000000,
        buyingTripFee: 1200000,
        spaFee: 4500000,
        docWithdrawalFee: 2500000,
        notaryFee: 1000000,
        customExpenses: [],
        sellingPrice: 448000000,
        invMode: 'partial',
        invInputType: 'amount',
        myCapitalPct: 40,
        myCapitalAmount: 168480000,
        customProfitSplit: true,
        myProfitPct: 50,
        partnerName: 'Minh Auto',
        notes: 'Góp 40% vốn nhưng mình trực tiếp đi mua & bán nên chia lãi 50%.',
      },
      {
        id: 'sample_4',
        name: 'Kia Seltos 1.4 Premium 2022',
        plate: '30H-772.31',
        buyDate: `${year}-11-12`,
        status: 'in_stock',
        sellDate: '',
        purchasePrice: 545000000,
        brokerFee: 3000000,
        buyingTripFee: 1000000,
        spaFee: 5000000,
        docWithdrawalFee: 2000000,
        notaryFee: 1200000,
        customExpenses: [{ name: 'Phí bãi đỗ tháng', amount: 1500000 }],
        sellingPrice: 0,
        invMode: 'partial',
        invInputType: 'percent',
        myCapitalPct: 60,
        myCapitalAmount: 0,
        customProfitSplit: false,
        myProfitPct: 60,
        partnerName: 'Anh Tuấn',
        notes: 'Đang trưng bày tại bãi, dự kiến chào bán 595tr.',
      },
    ];
  }

  // --- State ---
  let cars = [];
  let currentReportPeriod = 'month';
  let selectedReportYear = new Date().getFullYear();
  let selectedDrilldownKey = null;

  const GH_CONFIG_KEY = 'autoprofit_gh_config_v1';
  const GH_FILENAME = 'autoprofit-data.json';
  const isHttpServer = location.protocol === 'http:' || location.protocol === 'https:';
  const isLocalServer = location.hostname === '127.0.0.1' || location.hostname === 'localhost';

  function getGitHubConfig() {
    try {
      const raw = localStorage.getItem(GH_CONFIG_KEY);
      return raw ? JSON.parse(raw) : { token: '', gistId: '' };
    } catch (_) {
      return { token: '', gistId: '' };
    }
  }

  function saveGitHubConfig(cfg) {
    localStorage.setItem(GH_CONFIG_KEY, JSON.stringify(cfg));
    updateCloudButtonState();
  }

  function updateCloudButtonState(statusText = null) {
    const btn = $('#btn-cloud-sync');
    if (!btn) return;
    const cfg = getGitHubConfig();
    if (cfg.token && cfg.gistId) {
      btn.classList.add('btn-cloud-connected');
      btn.textContent = statusText || 'GitHub ✓';
    } else {
      btn.classList.remove('btn-cloud-connected');
      btn.textContent = statusText || 'Đồng bộ GitHub';
    }
  }

  function loadCars() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        cars = JSON.parse(raw);
      } else if (!localStorage.getItem(INIT_FLAG_KEY)) {
        cars = getSampleCars();
        localStorage.setItem(INIT_FLAG_KEY, '1');
        saveLocalCars();
      } else {
        cars = [];
      }
    } catch (e) {
      console.error('Lỗi đọc dữ liệu:', e);
      cars = [];
    }
  }

  function saveLocalCars() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cars));
      localStorage.setItem(INIT_FLAG_KEY, '1');
    } catch (e) {
      console.error('Lỗi lưu dữ liệu:', e);
    }
  }

  function saveCarsToLocalServer() {
    if (!isLocalServer) return;
    fetch('/api/cars', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cars),
    }).catch((e) => console.warn('Không thể đồng bộ lên server:', e));
  }

  async function pushToGitHubGist(cfgOverride = null) {
    const cfg = cfgOverride || getGitHubConfig();
    if (!cfg.token) return false;
    try {
      updateCloudButtonState('Đang đẩy...');
      const payload = {
        description: 'AutoProfit Used Car Data (Private Sync)',
        public: false,
        files: {
          [GH_FILENAME]: {
            content: JSON.stringify(cars, null, 2),
          },
        },
      };
      const url = cfg.gistId
        ? `https://api.github.com/gists/${encodeURIComponent(cfg.gistId)}`
        : 'https://api.github.com/gists';
      const method = cfg.gistId ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`HTTP ${res.status}: ${errText.slice(0, 120)}`);
      }
      const data = await res.json();
      if (!cfg.gistId && data.id) {
        saveGitHubConfig({ token: cfg.token, gistId: data.id });
      } else {
        updateCloudButtonState('GitHub ✓');
      }
      return data.id || cfg.gistId;
    } catch (e) {
      console.warn('Lỗi đẩy GitHub:', e);
      updateCloudButtonState('Lỗi GitHub');
      throw e;
    }
  }

  async function pullFromGitHubGist(cfgOverride = null) {
    const cfg = cfgOverride || getGitHubConfig();
    if (!cfg.token || !cfg.gistId) return false;
    try {
      const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(cfg.gistId)}`, {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          Accept: 'application/vnd.github+json',
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const file = data.files && data.files[GH_FILENAME];
      if (!file || typeof file.content !== 'string') {
        throw new Error(`Không tìm thấy file ${GH_FILENAME} trong Gist.`);
      }
      const parsed = JSON.parse(file.content);
      if (Array.isArray(parsed)) {
        const nextJson = JSON.stringify(parsed);
        if (nextJson !== JSON.stringify(cars)) {
          cars = parsed;
          saveLocalCars();
          saveCarsToLocalServer();
          renderCarsTable();
          if ($('#tab-reports').classList.contains('active')) {
            renderReports();
          }
        }
        updateCloudButtonState('GitHub ✓');
        return true;
      }
      return false;
    } catch (e) {
      console.warn('Lỗi tải GitHub:', e);
      updateCloudButtonState('Lỗi GitHub');
      throw e;
    }
  }

  function saveCars() {
    saveLocalCars();
    saveCarsToLocalServer();
    const cfg = getGitHubConfig();
    if (cfg.token && cfg.gistId) {
      pushToGitHubGist(cfg).catch(() => {});
    }
  }

  async function syncFromServer() {
    const cfg = getGitHubConfig();
    if (cfg.token && cfg.gistId) {
      pullFromGitHubGist(cfg).catch(() => {});
      return;
    }
    if (!isLocalServer) return;
    try {
      const res = await fetch('/api/cars', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data)) {
        const nextJson = JSON.stringify(data);
        if (nextJson !== JSON.stringify(cars)) {
          cars = data;
          saveLocalCars();
          renderCarsTable();
          if ($('#tab-reports').classList.contains('active')) {
            renderReports();
          }
        }
      } else if (data && data.exists === false) {
        const hasRealUserData = cars.length > 0 && !cars.some((c) => String(c.id).startsWith('sample_'));
        if (hasRealUserData) {
          saveCars();
        }
      }
    } catch (e) {
      console.warn('Không thể tải dữ liệu từ server:', e);
    }
  }

  // --- Money Input Formatting ---
  function attachMoneyInputBehavior(input) {
    const updateHint = () => {
      const val = parseMoney(input.value);
      const hint = document.querySelector(`.money-hint[data-for="${input.id}"]`);
      if (hint) {
        hint.textContent = val > 0 ? formatShortVND(val) : '';
      }
    };

    input.addEventListener('input', () => {
      const raw = input.value.replace(/[^\d]/g, '');
      const cursorFromRight = input.value.length - (input.selectionStart || 0);
      const num = raw ? parseInt(raw, 10) : 0;
      const formatted = raw ? formatNumber(num) : '';
      input.value = formatted;

      const newPos = Math.max(0, formatted.length - cursorFromRight);
      try {
        input.setSelectionRange(newPos, newPos);
      } catch (_) {}

      updateHint();
      if (input.closest('#car-form')) updateModalPreview();
      if (input.closest('#quick-sell-form')) updateQuickSellPreview();
    });

    input.addEventListener('focus', () => {
      if (parseMoney(input.value) === 0) {
        input.select();
      }
    });

    updateHint();
  }

  function setMoneyInputValue(id, value) {
    const el = document.getElementById(id);
    if (!el) return;
    const num = parseMoney(value);
    el.value = num > 0 ? formatNumber(num) : '0';
    const hint = document.querySelector(`.money-hint[data-for="${id}"]`);
    if (hint) {
      hint.textContent = num > 0 ? formatShortVND(num) : '';
    }
  }

  // --- Rendering: Tab 1 (Cars) ---
  function getFilteredCars() {
    const q = $('#search-input').value.trim().toLowerCase();
    const statusFilter = $('#filter-status').value;
    const invFilter = $('#filter-investment').value;
    const sortBy = $('#sort-by').value;

    const list = cars
      .map((car) => ({ car, m: computeCarMetrics(car) }))
      .filter(({ car }) => {
        if (statusFilter !== 'all' && car.status !== statusFilter) return false;
        if (invFilter !== 'all' && car.invMode !== invFilter) return false;
        if (q) {
          const partnersText = (car.partners || []).map((p) => p.name || '').join(' ');
          const hay = `${car.name} ${car.plate || ''} ${car.partnerName || ''} ${partnersText} ${car.notes || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

    list.sort((a, b) => {
      if (sortBy === 'date_asc') {
        return (a.car.buyDate || '').localeCompare(b.car.buyDate || '');
      }
      if (sortBy === 'profit_desc') {
        return (b.m.totalProfit ?? -Infinity) - (a.m.totalProfit ?? -Infinity);
      }
      if (sortBy === 'my_profit_desc') {
        return (b.m.myProfit ?? -Infinity) - (a.m.myProfit ?? -Infinity);
      }
      // date_desc default
      return (b.car.buyDate || '').localeCompare(a.car.buyDate || '');
    });

    return list;
  }

  function renderCarsKPIs() {
    let inStockCount = 0;
    let inStockCapital = 0;
    let soldCount = 0;
    let soldRevenue = 0;
    let soldTotalCost = 0;
    let totalProfit = 0;
    let myTotalCapital = 0;
    let myTotalProfit = 0;

    for (const car of cars) {
      const m = computeCarMetrics(car);
      if (m.isSold) {
        soldCount++;
        soldRevenue += m.sellingPrice;
        soldTotalCost += m.totalCost;
        totalProfit += m.totalProfit || 0;
        myTotalCapital += m.myCapital;
        myTotalProfit += m.myProfit || 0;
      } else {
        inStockCount++;
        inStockCapital += m.myCapital;
      }
    }

    const myRoi = myTotalCapital > 0 ? (myTotalProfit / myTotalCapital) * 100 : 0;

    $('#nav-car-count').textContent = cars.length;
    $('#kpi-in-stock-count').textContent = `${inStockCount} xe`;
    $('#kpi-in-stock-capital').textContent = `Vốn của bạn đang kẹt: ${formatVND(inStockCapital)}`;
    $('#kpi-sold-count').textContent = `${soldCount} xe`;
    $('#kpi-sold-revenue').textContent = `Doanh thu: ${formatVND(soldRevenue)}`;
    $('#kpi-total-profit').textContent = formatVND(totalProfit);
    $('#kpi-total-profit').className = `kpi-value ${totalProfit < 0 ? 'profit-neg' : ''}`;
    $('#kpi-total-cost').textContent = `Tổng vốn đã bán: ${formatVND(soldTotalCost)}`;
    $('#kpi-my-profit').textContent = formatVND(myTotalProfit);
    $('#kpi-my-roi').textContent = `ROI vốn của bạn: ${formatPercent(myRoi)}`;
  }

  function renderCarsTable() {
    renderCarsKPIs();
    const filtered = getFilteredCars();
    const tbody = $('#cars-tbody');
    const emptyEl = $('#cars-empty');

    if (filtered.length === 0) {
      tbody.innerHTML = '';
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');
    tbody.innerHTML = filtered
      .map(({ car, m }) => {
        const statusBadge = m.isSold
          ? `<span class="status-pill status-sold">Đã bán</span><span class="sub-val">${formatDateVN(car.sellDate)}</span>`
          : `<span class="status-pill status-stock">Tồn kho</span><span class="sub-val">Mua ${formatDateVN(car.buyDate)}</span>`;

        const invBadge =
          car.invMode === 'partial'
            ? `<span class="inv-pill inv-partial">Góp ${formatPercent(m.myCapitalPct)} vốn</span>
               <span class="sub-val">Chia lãi: ${formatPercent(m.myProfitPct)}${m.partnerSummaryText ? ` · ${escapeHTML(m.partnerSummaryText)}` : ''}</span>`
            : `<span class="inv-pill inv-full">Tự đầu tư 100%</span>`;

        const sellingDisplay =
          m.isSold || m.sellingPrice > 0
            ? `${formatVND(m.sellingPrice)}${!m.isSold ? '<span class="sub-val">(Dự kiến)</span>' : ''}`
            : '<span class="sub-val">Chưa nhập</span>';

        const totalProfitDisplay =
          m.totalProfit !== null
            ? `<span class="${m.totalProfit >= 0 ? 'profit-pos' : 'profit-neg'}">${formatVND(m.totalProfit)}</span>
               <span class="sub-val">ROI: ${formatPercent(m.totalRoi)}</span>`
            : '<span class="sub-val">—</span>';

        const myProfitDisplay =
          m.myProfit !== null
            ? `<span class="${m.myProfit >= 0 ? 'profit-pos' : 'profit-neg'}">${formatVND(m.myProfit)}</span>
               <span class="sub-val">Vốn bạn: ${formatShortVND(m.myCapital)}</span>`
            : `<span class="sub-val">Vốn bạn: ${formatShortVND(m.myCapital)}</span>`;

        const quickSellBtn = !m.isSold
          ? `<button class="btn btn-success btn-sm" data-action="quick-sell" data-id="${car.id}">Chốt bán</button>`
          : '';

        return `
          <tr>
            <td>
              <span class="car-title">${escapeHTML(car.name)}</span>
              <div class="car-meta">
                ${car.plate ? `<span class="plate-tag">${escapeHTML(car.plate)}</span>` : ''}
                ${car.notes ? `<span>${escapeHTML(car.notes)}</span>` : ''}
              </div>
            </td>
            <td>${statusBadge}</td>
            <td class="num">${formatVND(m.purchasePrice)}</td>
            <td class="num" title="Hoa tiêu: ${formatVND(m.brokerFee)} | Đi mua: ${formatVND(m.buyingTripFee)} | Spa: ${formatVND(m.spaFee)} | Hồ sơ: ${formatVND(m.docWithdrawalFee)} | Công chứng: ${formatVND(m.notaryFee)} | Khác: ${formatVND(m.customTotal)}">
              ${formatVND(m.extraExpenses)}
              <span class="sub-val">Spa: ${formatShortVND(m.spaFee)}</span>
            </td>
            <td class="num"><strong>${formatVND(m.totalCost)}</strong></td>
            <td class="num">${sellingDisplay}</td>
            <td class="num">${totalProfitDisplay}</td>
            <td>${invBadge}</td>
            <td class="num">${myProfitDisplay}</td>
            <td class="actions-col">
              <div class="row-actions">
                ${quickSellBtn}
                <button class="btn btn-secondary btn-sm" data-action="receipt" data-id="${car.id}" title="Xuất ảnh / PDF chi phí">Phiếu</button>
                <button class="btn btn-secondary btn-sm" data-action="edit" data-id="${car.id}">Sửa</button>
                <button class="btn btn-danger-outline btn-sm" data-action="delete" data-id="${car.id}">Xóa</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  // --- Rendering: Tab 2 (Reports: Month / Quarter / Year / All) ---
  function getAvailableYears() {
    const years = new Set([new Date().getFullYear()]);
    for (const car of cars) {
      if (car.status === 'sold' && car.sellDate) {
        const y = parseInt(car.sellDate.slice(0, 4), 10);
        if (!Number.isNaN(y)) years.add(y);
      }
    }
    return Array.from(years).sort((a, b) => b - a);
  }

  function renderReports() {
    const yearSelect = $('#report-year-select');
    const years = getAvailableYears();
    if (!years.includes(selectedReportYear)) {
      selectedReportYear = years[0];
    }
    yearSelect.innerHTML = years.map((y) => `<option value="${y}">${y}</option>`).join('');
    yearSelect.value = String(selectedReportYear);
    yearSelect.disabled = currentReportPeriod === 'year' || currentReportPeriod === 'all';

    const soldCars = cars
      .filter((c) => c.status === 'sold' && c.sellDate)
      .map((c) => ({ car: c, m: computeCarMetrics(c) }));

    // Filter cars for KPI summary
    const kpiCars =
      currentReportPeriod === 'month' || currentReportPeriod === 'quarter'
        ? soldCars.filter(({ car }) => car.sellDate.startsWith(`${selectedReportYear}-`))
        : soldCars;

    let sumCount = 0;
    let sumRevenue = 0;
    let sumCost = 0;
    let sumProfit = 0;
    let sumMyCap = 0;
    let sumMyProfit = 0;
    let sumPartnerProfit = 0;

    // Breakdown of expenses
    const costParts = {
      'Giá mua tại chủ': 0,
      'Chi phí Spa / Sửa chữa': 0,
      'Hoa tiêu / Môi giới': 0,
      'Chi phí rút hồ sơ': 0,
      'Chi phí đi mua': 0,
      'Chi phí công chứng': 0,
      'Chi phí phát sinh đầu vào': 0,
      'Chi phí bán xe': 0,
    };

    for (const { m } of kpiCars) {
      sumCount++;
      sumRevenue += m.sellingPrice;
      sumCost += m.totalCost;
      sumProfit += m.totalProfit || 0;
      sumMyCap += m.myCapital;
      sumMyProfit += m.myProfit || 0;
      sumPartnerProfit += m.partnerProfit || 0;

      costParts['Giá mua tại chủ'] += m.purchasePrice;
      costParts['Chi phí Spa / Sửa chữa'] += m.spaFee;
      costParts['Hoa tiêu / Môi giới'] += m.brokerFee;
      costParts['Chi phí rút hồ sơ'] += m.docWithdrawalFee;
      costParts['Chi phí đi mua'] += m.buyingTripFee;
      costParts['Chi phí công chứng'] += m.notaryFee;
      costParts['Chi phí phát sinh đầu vào'] += m.customTotal;
      costParts['Chi phí bán xe'] += m.sellingExpensesTotal;
    }

    const avgProfit = sumCount > 0 ? sumMyProfit / sumCount : 0;
    const myRoi = sumMyCap > 0 ? (sumMyProfit / sumMyCap) * 100 : 0;

    const periodLabelMap = {
      month: `Năm ${selectedReportYear}`,
      quarter: `Năm ${selectedReportYear}`,
      year: 'Tất cả các năm',
      all: 'Tất cả thời gian',
    };
    $('#rep-period-label').textContent = periodLabelMap[currentReportPeriod];
    $('#rep-sold-count').textContent = `${sumCount} xe`;
    $('#rep-avg-profit').textContent = `Lãi TB của bạn/xe: ${formatVND(avgProfit)}`;
    $('#rep-revenue').textContent = formatVND(sumRevenue);
    $('#rep-total-cost').textContent = `Tổng vốn xe: ${formatVND(sumCost)}`;
    $('#rep-total-profit').textContent = formatVND(sumProfit);
    $('#rep-partner-profit').textContent = `Phần đối tác: ${formatVND(sumPartnerProfit)}`;
    $('#rep-my-profit').textContent = formatVND(sumMyProfit);
    $('#rep-my-roi').textContent = `ROI trên vốn của bạn: ${formatPercent(myRoi)}`;

    // Cost Breakdown list
    const breakdownEl = $('#cost-breakdown-list');
    if (sumCost === 0) {
      breakdownEl.innerHTML = '<p class="period-note">Chưa có dữ liệu xe đã bán trong kỳ.</p>';
    } else {
      breakdownEl.innerHTML = Object.entries(costParts)
        .filter(([, val]) => val > 0)
        .map(([label, val]) => {
          const pct = (val / sumCost) * 100;
          return `
            <div class="breakdown-item">
              <div class="breakdown-row">
                <span>${label}</span>
                <strong>${formatVND(val)} (${formatPercent(pct)})</strong>
              </div>
              <div class="breakdown-bar-bg">
                <div class="breakdown-bar-fill" style="width: ${Math.min(100, pct).toFixed(1)}%"></div>
              </div>
            </div>
          `;
        })
        .join('');
    }

    // Build buckets
    const buckets = [];
    if (currentReportPeriod === 'month') {
      $('#rep-table-title').textContent = `Tổng hợp theo từng tháng — Năm ${selectedReportYear} (Bấm vào từng tháng để xem xe)`;
      for (let m = 1; m <= 12; m++) {
        const key = `${selectedReportYear}-${String(m).padStart(2, '0')}`;
        const items = soldCars.filter(({ car }) => car.sellDate.startsWith(key));
        buckets.push({ key, label: `Tháng ${m}`, shortLabel: `T${m}`, items });
      }
    } else if (currentReportPeriod === 'quarter') {
      $('#rep-table-title').textContent = `Tổng hợp theo từng quý — Năm ${selectedReportYear} (Bấm vào từng quý để xem xe)`;
      for (let q = 1; q <= 4; q++) {
        const startM = (q - 1) * 3 + 1;
        const endM = q * 3;
        const items = soldCars.filter(({ car }) => {
          if (!car.sellDate.startsWith(`${selectedReportYear}-`)) return false;
          const m = parseInt(car.sellDate.slice(5, 7), 10);
          return m >= startM && m <= endM;
        });
        buckets.push({ key: `${selectedReportYear}-Q${q}`, label: `Quý ${q} (T${startM}-T${endM})`, shortLabel: `Quý ${q}`, items });
      }
    } else if (currentReportPeriod === 'year') {
      $('#rep-table-title').textContent = 'Tổng hợp theo từng năm (Bấm vào năm để xem xe)';
      for (const y of years.slice().sort((a, b) => a - b)) {
        const items = soldCars.filter(({ car }) => car.sellDate.startsWith(`${y}-`));
        buckets.push({ key: String(y), label: `Năm ${y}`, shortLabel: `${y}`, items });
      }
    } else {
      $('#rep-table-title').textContent = 'Tổng hợp toàn bộ thời gian';
      buckets.push({ key: 'ALL', label: 'Tất cả xe đã bán', shortLabel: 'Tất cả', items: soldCars });
    }

    // Aggregate buckets
    const rows = buckets.map((b) => {
      let count = 0;
      let rev = 0;
      let cost = 0;
      let prof = 0;
      let myCap = 0;
      let myProf = 0;
      let partProf = 0;
      for (const { m } of b.items) {
        count++;
        rev += m.sellingPrice;
        cost += m.totalCost;
        prof += m.totalProfit || 0;
        myCap += m.myCapital;
        myProf += m.myProfit || 0;
        partProf += m.partnerProfit || 0;
      }
      const roi = myCap > 0 ? (myProf / myCap) * 100 : 0;
      return { ...b, count, rev, cost, prof, myCap, myProf, partProf, roi };
    });

    const tbody = $('#reports-tbody');
    tbody.innerHTML = rows
      .map(
        (r) => `
      <tr class="clickable-row" data-bucket-key="${r.key}">
        <td><strong>${r.label}</strong></td>
        <td class="num">${r.count}</td>
        <td class="num">${formatVND(r.rev)}</td>
        <td class="num">${formatVND(r.cost)}</td>
        <td class="num ${r.prof >= 0 ? 'profit-pos' : 'profit-neg'}">${formatVND(r.prof)}</td>
        <td class="num">${formatVND(r.myCap)}</td>
        <td class="num ${r.myProf >= 0 ? 'profit-pos' : 'profit-neg'}"><strong>${formatVND(r.myProf)}</strong></td>
        <td class="num">${formatVND(r.partProf)}</td>
        <td class="num">${formatPercent(r.roi)}</td>
      </tr>
    `
      )
      .join('');

    renderChart(rows);
    renderDrilldown(rows);
  }

  function renderDrilldown(rows) {
    const card = $('#period-drilldown-card');
    if (!selectedDrilldownKey) {
      card.classList.add('hidden');
      return;
    }
    const bucket = rows.find((r) => r.key === selectedDrilldownKey);
    if (!bucket) {
      card.classList.add('hidden');
      return;
    }
    card.classList.remove('hidden');
    $('#drilldown-title').textContent = `Chi tiết xe đã bán — ${bucket.label} (${bucket.count} xe)`;
    const tbody = $('#drilldown-tbody');
    if (bucket.items.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#64748b;">Không có xe nào bán trong kỳ này.</td></tr>';
      return;
    }
    const sortedItems = bucket.items
      .slice()
      .sort((a, b) => (b.car.sellDate || '').localeCompare(a.car.sellDate || ''));
    tbody.innerHTML = sortedItems
      .map(
        ({ car, m }) => `
      <tr>
        <td>${formatDateVN(car.sellDate)}</td>
        <td><strong>${escapeHTML(car.name)}</strong> ${car.plate ? `<span class="plate-tag">${escapeHTML(car.plate)}</span>` : ''}</td>
        <td class="num">${formatVND(m.totalCost)}</td>
        <td class="num">${formatVND(m.sellingPrice)}</td>
        <td class="num ${m.totalProfit >= 0 ? 'profit-pos' : 'profit-neg'}">${formatVND(m.totalProfit)}</td>
        <td>${car.invMode === 'partial' ? `Góp ${formatPercent(m.myCapitalPct)} · Chia ${formatPercent(m.myProfitPct)}` : '100%'}</td>
        <td class="num ${m.myProfit >= 0 ? 'profit-pos' : 'profit-neg'}"><strong>${formatVND(m.myProfit)}</strong></td>
      </tr>
    `
      )
      .join('');
  }

  function renderChart(rows) {
    const container = $('#report-chart');
    const maxVal = Math.max(1, ...rows.map((r) => Math.max(r.rev, r.prof, r.myProf, 0)));
    if (rows.every((r) => r.rev === 0 && r.prof === 0)) {
      container.innerHTML = '<p class="period-note">Chưa có dữ liệu doanh thu/lợi nhuận để vẽ biểu đồ.</p>';
      return;
    }

    const width = Math.max(540, rows.length * 60);
    const height = 220;
    const padL = 16;
    const padR = 16;
    const padT = 20;
    const padB = 30;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const groupW = plotW / rows.length;
    const barW = Math.min(14, Math.max(6, (groupW - 12) / 3));

    const barsSvg = rows
      .map((r, i) => {
        const cx = padL + i * groupW + groupW / 2;
        const hRev = Math.max(0, (r.rev / maxVal) * plotH);
        const hProf = Math.max(0, (Math.max(0, r.prof) / maxVal) * plotH);
        const hMy = Math.max(0, (Math.max(0, r.myProf) / maxVal) * plotH);

        const x1 = cx - barW * 1.6;
        const x2 = cx - barW * 0.5;
        const x3 = cx + barW * 0.6;
        const baseY = padT + plotH;

        return `
          <g>
            <rect x="${x1}" y="${baseY - hRev}" width="${barW}" height="${hRev}" rx="2" fill="#93c5fd">
              <title>${r.label} - Doanh thu: ${formatVND(r.rev)}</title>
            </rect>
            <rect x="${x2}" y="${baseY - hProf}" width="${barW}" height="${hProf}" rx="2" fill="#60a5fa">
              <title>${r.label} - Tổng lãi: ${formatVND(r.prof)}</title>
            </rect>
            <rect x="${x3}" y="${baseY - hMy}" width="${barW}" height="${hMy}" rx="2" fill="#059669">
              <title>${r.label} - Lãi của bạn: ${formatVND(r.myProf)}</title>
            </rect>
            <text x="${cx}" y="${height - 10}" text-anchor="middle" font-size="11" fill="#64748b">${escapeHTML(r.shortLabel)}</text>
          </g>
        `;
      })
      .join('');

    container.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" style="max-width:100%;overflow:visible;">
        <line x1="${padL}" y1="${padT + plotH}" x2="${width - padR}" y2="${padT + plotH}" stroke="#e2e8f0" stroke-width="1" />
        ${barsSvg}
      </svg>
    `;
  }

  // --- Modal: Add / Edit Car ---
  function addCustomExpenseRow(name = '', amount = 0, listSelector = '#custom-expenses-list') {
    const list = $(listSelector);
    const row = document.createElement('div');
    row.className = 'custom-expense-row';
    row.innerHTML = `
      <input type="text" class="ce-name" placeholder="Tên khoản chi..." value="${escapeHTML(name)}" />
      <input type="text" inputmode="numeric" class="ce-amount money-input" value="${amount > 0 ? formatNumber(amount) : '0'}" />
      <button type="button" class="btn btn-danger-outline btn-sm ce-remove" title="Xóa dòng">&times;</button>
    `;
    list.appendChild(row);
    const amountInput = row.querySelector('.ce-amount');
    attachMoneyInputBehavior(amountInput);
    row.querySelector('.ce-remove').addEventListener('click', () => {
      row.remove();
      updateModalPreview();
    });
  }

  function addPartnerRow(name = '', capitalPct = null, profitPct = null) {
    const list = $('#partners-list');
    const customSplit = $('#inv-custom-split').checked;

    if (capitalPct === null) {
      const myPct = parseFloat($('#inv-capital-percent').value) || 0;
      const existingPct = $$('#partners-list .partner-row').reduce(
        (sum, r) => sum + (parseFloat(r.querySelector('.pt-cap-pct').value) || 0),
        0
      );
      capitalPct = Math.max(0, Math.round((100 - myPct - existingPct) * 10) / 10);
    }
    if (profitPct === null) {
      profitPct = capitalPct;
    }

    const row = document.createElement('div');
    row.className = `partner-row${customSplit ? '' : ' no-custom-split'}`;
    row.innerHTML = `
      <div class="partner-input-wrap">
        <span>Tên đối tác</span>
        <input type="text" class="pt-name" placeholder="VD: Long Khánh, Anh Hùng..." value="${escapeHTML(name)}" />
      </div>
      <div class="partner-input-wrap">
        <span>% vốn góp</span>
        <input type="number" class="pt-cap-pct" min="0" max="100" step="0.1" value="${capitalPct}" />
      </div>
      <div class="partner-input-wrap pt-prof-wrap${customSplit ? '' : ' hidden'}">
        <span>% chia lãi</span>
        <input type="number" class="pt-prof-pct" min="0" max="100" step="0.1" value="${profitPct}" />
      </div>
      <button type="button" class="btn btn-danger-outline btn-sm pt-remove" title="Xóa đối tác" style="align-self:end;height:32px;">&times;</button>
    `;
    list.appendChild(row);

    row.querySelector('.pt-name').addEventListener('input', updateModalPreview);
    row.querySelector('.pt-cap-pct').addEventListener('input', () => {
      if (!$('#inv-custom-split').checked) {
        row.querySelector('.pt-prof-pct').value = row.querySelector('.pt-cap-pct').value;
      }
      updateModalPreview();
    });
    row.querySelector('.pt-prof-pct').addEventListener('input', updateModalPreview);
    row.querySelector('.pt-remove').addEventListener('click', () => {
      row.remove();
      updateModalPreview();
    });
  }

  function readCustomExpenseList(listSelector) {
    return $$(`${listSelector} .custom-expense-row`)
      .map((row) => ({
        name: row.querySelector('.ce-name').value.trim(),
        amount: parseMoney(row.querySelector('.ce-amount').value),
      }))
      .filter((x) => x.name || x.amount > 0);
  }

  function readCarFormDraft() {
    const customExpenses = readCustomExpenseList('#custom-expenses-list');
    const customSellExpenses = readCustomExpenseList('#custom-sell-expenses-list');

    const partners = $$('#partners-list .partner-row')
      .map((row) => ({
        name: row.querySelector('.pt-name').value.trim(),
        capitalPct: parseFloat(row.querySelector('.pt-cap-pct').value) || 0,
        profitPct: parseFloat(row.querySelector('.pt-prof-pct').value) || 0,
      }))
      .filter((p) => p.name || p.capitalPct > 0);

    return {
      id: $('#car-id').value || generateId(),
      name: $('#car-name').value.trim(),
      plate: $('#car-plate').value.trim().toUpperCase(),
      buyDate: $('#car-buy-date').value,
      status: $('#car-status').value,
      sellDate: $('#car-status').value === 'sold' ? $('#car-sell-date').value : '',
      purchasePrice: parseMoney($('#cost-purchase').value),
      brokerFee: parseMoney($('#cost-broker').value),
      buyingTripFee: parseMoney($('#cost-trip').value),
      spaFee: parseMoney($('#cost-spa').value),
      docWithdrawalFee: parseMoney($('#cost-doc').value),
      notaryFee: parseMoney($('#cost-notary').value),
      customExpenses,
      sellStaffFee: parseMoney($('#cost-sell-staff').value),
      sellDeliveryFee: parseMoney($('#cost-sell-delivery').value),
      sellGiftFee: parseMoney($('#cost-sell-gift').value),
      sellBrokerFee: parseMoney($('#cost-sell-broker').value),
      customSellExpenses,
      sellingPrice: parseMoney($('#car-selling-price').value),
      invMode: $('#inv-mode').value,
      invInputType: $('#inv-input-type').value,
      myCapitalPct: parseFloat($('#inv-capital-percent').value) || 0,
      myCapitalAmount: parseMoney($('#inv-capital-amount').value),
      partners,
      partnerName: partners.map((p) => p.name).filter(Boolean).join(', '),
      customProfitSplit: $('#inv-custom-split').checked,
      myProfitPct: parseFloat($('#inv-profit-percent').value) || 0,
      notes: $('#car-notes').value.trim(),
    };
  }

  function updateModalPreview() {
    const draft = readCarFormDraft();
    // Force preview calculation if selling price > 0 even when status is still in_stock
    const m = computeCarMetrics(draft);
    const totalProfit = draft.sellingPrice > 0 ? draft.sellingPrice - m.totalCost : null;
    const myProfit = totalProfit !== null ? Math.round(totalProfit * (m.myProfitPct / 100)) : null;
    const partnerProfit = totalProfit !== null ? totalProfit - myProfit : null;

    if (draft.invMode === 'partial') {
      const partnersCapPct = draft.partners.reduce((s, p) => s + (p.capitalPct || 0), 0);
      const totalCapPct = Math.round((m.myCapitalPct + partnersCapPct) * 10) / 10;
      const badge = $('#partners-pct-summary');
      badge.textContent = `Tổng vốn: ${formatPercent(totalCapPct)}`;
      badge.classList.toggle('warn', Math.abs(totalCapPct - 100) > 0.1);
    }

    $('#prev-total-cost').textContent = formatVND(m.totalCost);
    $('#prev-total-profit').textContent = totalProfit !== null ? formatVND(totalProfit) : '—';
    $('#prev-my-cap-pct').textContent = formatPercent(m.myCapitalPct);
    $('#prev-my-capital').textContent = formatVND(m.myCapital);
    $('#prev-my-prof-pct').textContent = formatPercent(m.myProfitPct);
    $('#prev-my-profit').textContent = myProfit !== null ? formatVND(myProfit) : '—';
    $('#prev-partner-profit').textContent = partnerProfit !== null ? formatVND(partnerProfit) : '—';
  }

  function syncModalVisibility() {
    const status = $('#car-status').value;
    $('#sell-date-group').classList.toggle('hidden', status !== 'sold');
    if (status === 'sold' && !$('#car-sell-date').value) {
      $('#car-sell-date').value = todayISO();
    }

    const invMode = $('#inv-mode').value;
    $('#partial-box').classList.toggle('hidden', invMode !== 'partial');
    if (invMode === 'partial' && $$('#partners-list .partner-row').length === 0) {
      addPartnerRow('');
    }

    const inputType = $('#inv-input-type').value;
    $('#inv-percent-group').classList.toggle('hidden', inputType !== 'percent');
    $('#inv-amount-group').classList.toggle('hidden', inputType !== 'amount');

    const customSplit = $('#inv-custom-split').checked;
    $('#inv-profit-percent-group').classList.toggle('hidden', !customSplit);
    $$('#partners-list .partner-row').forEach((row) => {
      row.classList.toggle('no-custom-split', !customSplit);
      row.querySelector('.pt-prof-wrap').classList.toggle('hidden', !customSplit);
    });

    updateModalPreview();
  }

  function openCarModal(carId = null) {
    const modal = $('#car-modal');
    $('#custom-expenses-list').innerHTML = '';
    $('#custom-sell-expenses-list').innerHTML = '';
    $('#partners-list').innerHTML = '';

    if (carId) {
      const car = cars.find((c) => c.id === carId);
      if (!car) return;
      $('#modal-title').textContent = 'Cập nhật thông tin xe';
      $('#car-id').value = car.id;
      $('#car-name').value = car.name || '';
      $('#car-plate').value = car.plate || '';
      $('#car-buy-date').value = car.buyDate || todayISO();
      $('#car-status').value = car.status || 'in_stock';
      $('#car-sell-date').value = car.sellDate || '';

      setMoneyInputValue('cost-purchase', car.purchasePrice);
      setMoneyInputValue('cost-broker', car.brokerFee);
      setMoneyInputValue('cost-trip', car.buyingTripFee);
      setMoneyInputValue('cost-spa', car.spaFee);
      setMoneyInputValue('cost-doc', car.docWithdrawalFee);
      setMoneyInputValue('cost-notary', car.notaryFee);
      setMoneyInputValue('cost-sell-staff', car.sellStaffFee || 0);
      setMoneyInputValue('cost-sell-delivery', car.sellDeliveryFee || 0);
      setMoneyInputValue('cost-sell-gift', car.sellGiftFee || 0);
      setMoneyInputValue('cost-sell-broker', car.sellBrokerFee || 0);
      setMoneyInputValue('car-selling-price', car.sellingPrice);

      (car.customExpenses || []).forEach((ce) => addCustomExpenseRow(ce.name, ce.amount, '#custom-expenses-list'));
      (car.customSellExpenses || []).forEach((ce) => addCustomExpenseRow(ce.name, ce.amount, '#custom-sell-expenses-list'));

      $('#inv-mode').value = car.invMode || 'full';
      $('#inv-input-type').value = car.invInputType || 'percent';
      $('#inv-capital-percent').value = car.myCapitalPct ?? 50;
      setMoneyInputValue('inv-capital-amount', car.myCapitalAmount || 0);
      $('#inv-custom-split').checked = Boolean(car.customProfitSplit);
      $('#inv-profit-percent').value = car.myProfitPct ?? car.myCapitalPct ?? 50;
      $('#car-notes').value = car.notes || '';

      if (Array.isArray(car.partners) && car.partners.length > 0) {
        car.partners.forEach((p) => addPartnerRow(p.name || '', p.capitalPct ?? 0, p.profitPct ?? p.capitalPct ?? 0));
      } else if (car.invMode === 'partial') {
        const rem = Math.max(0, 100 - (car.myCapitalPct ?? 50));
        const remProf = Math.max(0, 100 - (car.myProfitPct ?? car.myCapitalPct ?? 50));
        addPartnerRow(car.partnerName || '', rem, remProf);
      }
    } else {
      $('#modal-title').textContent = 'Thêm xe mới';
      $('#car-id').value = '';
      $('#car-form').reset();
      $('#car-buy-date').value = todayISO();
      $('#car-status').value = 'in_stock';
      ['cost-purchase', 'cost-broker', 'cost-trip', 'cost-spa', 'cost-doc', 'cost-notary', 'cost-sell-staff', 'cost-sell-delivery', 'cost-sell-gift', 'cost-sell-broker', 'car-selling-price', 'inv-capital-amount'].forEach(
        (id) => setMoneyInputValue(id, 0)
      );
      $('#inv-mode').value = 'full';
      $('#inv-capital-percent').value = 50;
      $('#inv-profit-percent').value = 50;
    }

    syncModalVisibility();
    modal.classList.remove('hidden');
    $('#car-name').focus();
  }

  function closeCarModal() {
    $('#car-modal').classList.add('hidden');
  }

  // --- Modal: Quick Sell ---
  function openQuickSellModal(carId) {
    const car = cars.find((c) => c.id === carId);
    if (!car) return;
    const m = computeCarMetrics(car);

    $('#qs-car-id').value = car.id;
    $('#qs-car-name').textContent = `${car.name}${car.plate ? ` (${car.plate})` : ''}`;
    $('#qs-total-cost').textContent = formatVND(m.totalCost);
    $('#qs-share-info').textContent =
      car.invMode === 'partial'
        ? `Đầu tư 1 phần: Bạn góp ${formatPercent(m.myCapitalPct)} vốn · Chia lãi ${formatPercent(m.myProfitPct)}`
        : 'Tự đầu tư 100% (Hưởng trọn lãi)';

    setMoneyInputValue('qs-price', car.sellingPrice > 0 ? car.sellingPrice : 0);
    $('#qs-date').value = todayISO();
    updateQuickSellPreview();
    $('#quick-sell-modal').classList.remove('hidden');
    $('#qs-price').focus();
  }

  function updateQuickSellPreview() {
    const carId = $('#qs-car-id').value;
    const car = cars.find((c) => c.id === carId);
    if (!car) return;
    const price = parseMoney($('#qs-price').value);
    const m = computeCarMetrics({ ...car, status: 'sold', sellingPrice: price });
    $('#qs-total-profit').textContent = price > 0 ? formatVND(m.totalProfit) : '—';
    $('#qs-my-profit').textContent = price > 0 ? formatVND(m.myProfit) : '—';
  }

  function closeQuickSellModal() {
    $('#quick-sell-modal').classList.add('hidden');
  }

  // --- Export CSV / JSON ---
  function exportCSV() {
    const headers = [
      'Ten xe',
      'Bien so',
      'Ngay mua',
      'Trang thai',
      'Ngay ban',
      'Gia mua tai chu',
      'Hoa tieu',
      'Chi phi di mua',
      'Chi phi spa',
      'Chi phi rut ho so',
      'Chi phi cong chung',
      'Chi phi khac',
      'Tong von xe',
      'Gia ban',
      'Tong lai xe',
      'Hinh thuc von',
      'Ty le von ban (%)',
      'Von ban gop',
      'Ty le chia lai ban (%)',
      'Lai cua ban',
      'Lai doi tac',
      'Doi tac',
      'Ghi chu',
    ];

    const csvEscape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = cars.map((car) => {
      const m = computeCarMetrics(car);
      return [
        car.name,
        car.plate,
        car.buyDate,
        m.isSold ? 'Đã bán' : 'Tồn kho',
        car.sellDate,
        m.purchasePrice,
        m.brokerFee,
        m.buyingTripFee,
        m.spaFee,
        m.docWithdrawalFee,
        m.notaryFee,
        m.customTotal,
        m.totalCost,
        m.sellingPrice,
        m.totalProfit ?? '',
        car.invMode === 'partial' ? 'Đầu tư 1 phần' : 'Tự đầu tư 100%',
        m.myCapitalPct.toFixed(1),
        m.myCapital,
        m.myProfitPct.toFixed(1),
        m.myProfit ?? '',
        m.partnerProfit ?? '',
        car.partnerName || '',
        car.notes || '',
      ]
        .map(csvEscape)
        .join(',');
    });

    const csvContent = '\uFEFF' + [headers.map(csvEscape).join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `loi-nhuan-xe-cu_${todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportJSON() {
    const blob = new Blob([JSON.stringify(cars, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `autoprofit-backup_${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // --- Event Wiring ---
  function initEvents() {
    // Top Navigation Tabs
    $$('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        $$('.nav-tab').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const tab = btn.dataset.tab;
        $$('.tab-panel').forEach((p) => p.classList.remove('active'));
        $(`#tab-${tab}`).classList.add('active');
        if (tab === 'reports') {
          renderReports();
        } else {
          renderCarsTable();
        }
      });
    });

    // Backup bar
    $('#btn-backup-menu').addEventListener('click', () => {
      $('#backup-bar').classList.toggle('hidden');
    });
    $('#btn-close-backup').addEventListener('click', () => {
      $('#backup-bar').classList.add('hidden');
    });
    $('#btn-export-csv').addEventListener('click', exportCSV);
    $('#btn-export-json').addEventListener('click', exportJSON);

    $('#input-import-json').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!Array.isArray(parsed)) throw new Error('File không đúng định dạng.');
          cars = parsed;
          saveCars();
          renderCarsTable();
          renderReports();
          alert(`Đã khôi phục thành công ${cars.length} xe!`);
        } catch (err) {
          alert('Không thể đọc file sao lưu: ' + err.message);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    $('#btn-load-sample').addEventListener('click', () => {
      if (cars.length > 0 && !confirm('Nạp dữ liệu mẫu sẽ thay thế danh sách hiện tại. Bạn có chắc chắn?')) {
        return;
      }
      cars = getSampleCars();
      saveCars();
      renderCarsTable();
      renderReports();
    });

    $('#btn-clear-all').addEventListener('click', () => {
      if (!confirm('Xóa toàn bộ danh sách xe? Hành động này không thể hoàn tác.')) return;
      cars = [];
      saveCars();
      renderCarsTable();
      renderReports();
    });

    // Filters
    $('#search-input').addEventListener('input', renderCarsTable);
    $('#filter-status').addEventListener('change', renderCarsTable);
    $('#filter-investment').addEventListener('change', renderCarsTable);
    $('#sort-by').addEventListener('change', renderCarsTable);

    // Add car buttons
    $('#btn-add-car').addEventListener('click', () => openCarModal());
    $('#btn-empty-add').addEventListener('click', () => openCarModal());

    // Table row actions
    $('#cars-tbody').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const { action, id } = btn.dataset;
      if (action === 'receipt') openReceiptModal(id);
      if (action === 'edit') openCarModal(id);
      if (action === 'quick-sell') openQuickSellModal(id);
      if (action === 'delete') {
        const target = cars.find((c) => c.id === id);
        if (confirm(`Xóa xe "${target?.name || ''}"?`)) {
          cars = cars.filter((c) => c.id !== id);
          saveCars();
          renderCarsTable();
        }
      }
    });

    // Car modal controls
    $('#btn-close-modal').addEventListener('click', closeCarModal);
    $('#btn-cancel-modal').addEventListener('click', closeCarModal);
    $('#btn-add-expense').addEventListener('click', () => addCustomExpenseRow('', 0, '#custom-expenses-list'));
    $('#btn-add-sell-expense').addEventListener('click', () => addCustomExpenseRow('', 0, '#custom-sell-expenses-list'));
    $('#btn-add-partner').addEventListener('click', () => {
      addPartnerRow('');
      updateModalPreview();
    });
    $('#car-status').addEventListener('change', syncModalVisibility);
    $('#inv-mode').addEventListener('change', syncModalVisibility);
    $('#inv-input-type').addEventListener('change', syncModalVisibility);
    $('#inv-custom-split').addEventListener('change', syncModalVisibility);
    $('#inv-capital-percent').addEventListener('input', updateModalPreview);
    $('#inv-profit-percent').addEventListener('input', updateModalPreview);

    $('#car-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const draft = readCarFormDraft();
      if (!draft.name) {
        alert('Vui lòng nhập tên xe.');
        return;
      }
      const existingIdx = cars.findIndex((c) => c.id === draft.id);
      if (existingIdx >= 0) {
        cars[existingIdx] = draft;
      } else {
        cars.unshift(draft);
      }
      saveCars();
      closeCarModal();
      renderCarsTable();
      if ($('#tab-reports').classList.contains('active')) renderReports();
    });

    // Quick sell modal controls
    $('#btn-close-qs').addEventListener('click', closeQuickSellModal);
    $('#btn-cancel-qs').addEventListener('click', closeQuickSellModal);
    $('#quick-sell-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = $('#qs-car-id').value;
      const idx = cars.findIndex((c) => c.id === id);
      if (idx < 0) return;
      const price = parseMoney($('#qs-price').value);
      const sellDate = $('#qs-date').value || todayISO();
      cars[idx] = {
        ...cars[idx],
        status: 'sold',
        sellingPrice: price,
        sellDate,
      };
      saveCars();
      closeQuickSellModal();
      renderCarsTable();
    });

    // Report controls
    $$('.period-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        $$('.period-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        currentReportPeriod = btn.dataset.period;
        selectedDrilldownKey = null;
        renderReports();
      });
    });

    $('#report-year-select').addEventListener('change', (e) => {
      selectedReportYear = parseInt(e.target.value, 10);
      selectedDrilldownKey = null;
      renderReports();
    });

    $('#reports-tbody').addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-bucket-key]');
      if (!tr) return;
      const key = tr.dataset.bucketKey;
      selectedDrilldownKey = selectedDrilldownKey === key ? null : key;
      renderReports();
    });

    $('#btn-close-drilldown').addEventListener('click', () => {
      selectedDrilldownKey = null;
      renderReports();
    });

    // Receipt modal controls
    $('#btn-close-receipt').addEventListener('click', closeReceiptModal);
    $('#btn-cancel-receipt').addEventListener('click', closeReceiptModal);
    $('#receipt-hide-profit').addEventListener('change', renderReceiptPreview);
    $('#btn-export-png').addEventListener('click', exportReceiptPNG);
    $('#btn-export-pdf').addEventListener('click', exportReceiptPDF);

    // Cloud GitHub Sync modal controls
    $('#btn-cloud-sync').addEventListener('click', () => {
      const cfg = getGitHubConfig();
      $('#gh-token').value = cfg.token || '';
      $('#gh-gist-id').value = cfg.gistId || '';
      $('#gh-status-msg').textContent = cfg.token && cfg.gistId ? 'Đã kết nối với Private Gist.' : '';
      $('#cloud-modal').classList.remove('hidden');
    });
    $('#btn-close-cloud').addEventListener('click', () => $('#cloud-modal').classList.add('hidden'));

    $('#btn-gh-save-pull').addEventListener('click', async () => {
      const token = $('#gh-token').value.trim();
      const gistId = $('#gh-gist-id').value.trim();
      const msgEl = $('#gh-status-msg');
      if (!token || !gistId) {
        msgEl.textContent = 'Vui lòng nhập đủ GitHub Token và Gist ID.';
        msgEl.style.color = '#dc2626';
        return;
      }
      msgEl.textContent = 'Đang tải dữ liệu từ GitHub...';
      msgEl.style.color = '#2563eb';
      try {
        saveGitHubConfig({ token, gistId });
        await pullFromGitHubGist({ token, gistId });
        msgEl.textContent = `Đồng bộ thành công (${cars.length} xe)!`;
        msgEl.style.color = '#059669';
      } catch (err) {
        msgEl.textContent = 'Lỗi: ' + err.message;
        msgEl.style.color = '#dc2626';
      }
    });

    $('#btn-gh-create-push').addEventListener('click', async () => {
      const token = $('#gh-token').value.trim();
      const gistId = $('#gh-gist-id').value.trim();
      const msgEl = $('#gh-status-msg');
      if (!token) {
        msgEl.textContent = 'Vui lòng nhập GitHub Token.';
        msgEl.style.color = '#dc2626';
        return;
      }
      msgEl.textContent = gistId ? 'Đang đẩy dữ liệu lên Gist...' : 'Đang tạo Private Gist mới...';
      msgEl.style.color = '#2563eb';
      try {
        const newId = await pushToGitHubGist({ token, gistId });
        $('#gh-gist-id').value = newId;
        saveGitHubConfig({ token, gistId: newId });
        msgEl.textContent = `Đã lưu lên GitHub thành công! Gist ID: ${newId}`;
        msgEl.style.color = '#059669';
      } catch (err) {
        msgEl.textContent = 'Lỗi: ' + err.message;
        msgEl.style.color = '#dc2626';
      }
    });

    $('#btn-gh-disconnect').addEventListener('click', () => {
      saveGitHubConfig({ token: '', gistId: '' });
      $('#gh-token').value = '';
      $('#gh-gist-id').value = '';
      $('#gh-status-msg').textContent = 'Đã ngắt kết nối đồng bộ GitHub trên thiết bị này.';
      $('#gh-status-msg').style.color = '#64748b';
    });

    // Attach money input formatters
    $$('.money-input').forEach(attachMoneyInputBehavior);
  }

  // --- Receipt / Export PNG & PDF ---
  let activeReceiptCarId = null;

  function getCarExpenseGroups(car, m) {
    const inputLines = [{ label: 'Giá mua tại chủ', amount: m.purchasePrice }];
    if (m.brokerFee > 0) inputLines.push({ label: 'Hoa tiêu / Môi giới', amount: m.brokerFee });
    if (m.buyingTripFee > 0) inputLines.push({ label: 'Chi phí đi mua', amount: m.buyingTripFee });
    if (m.spaFee > 0) inputLines.push({ label: 'Chi phí Spa / Sửa chữa', amount: m.spaFee });
    if (m.docWithdrawalFee > 0) inputLines.push({ label: 'Chi phí rút hồ sơ', amount: m.docWithdrawalFee });
    if (m.notaryFee > 0) inputLines.push({ label: 'Chi phí công chứng', amount: m.notaryFee });
    (car.customExpenses || []).forEach((ce) => {
      const amt = parseMoney(ce.amount);
      if (amt > 0 || ce.name) {
        inputLines.push({ label: ce.name || 'Chi phí đầu vào khác', amount: amt });
      }
    });
    const inputTotal = inputLines.reduce((s, l) => s + l.amount, 0);

    const sellLines = [];
    if (m.sellStaffFee > 0) sellLines.push({ label: 'Chi phí lương nhân viên', amount: m.sellStaffFee });
    if (m.sellDeliveryFee > 0) sellLines.push({ label: 'Chi phí giao xe', amount: m.sellDeliveryFee });
    if (m.sellGiftFee > 0) sellLines.push({ label: 'Chi phí quà / ra lộc', amount: m.sellGiftFee });
    if (m.sellBrokerFee > 0) sellLines.push({ label: 'Chi phí hoa tiêu bán', amount: m.sellBrokerFee });
    (car.customSellExpenses || []).forEach((ce) => {
      const amt = parseMoney(ce.amount);
      if (amt > 0 || ce.name) {
        sellLines.push({ label: ce.name || 'Chi phí bán khác', amount: amt });
      }
    });
    const sellTotal = sellLines.reduce((s, l) => s + l.amount, 0);

    return { inputLines, inputTotal, sellLines, sellTotal };
  }

  function openReceiptModal(carId) {
    activeReceiptCarId = carId;
    $('#receipt-hide-profit').checked = false;
    renderReceiptPreview();
    $('#receipt-modal').classList.remove('hidden');
  }

  function closeReceiptModal() {
    $('#receipt-modal').classList.add('hidden');
    activeReceiptCarId = null;
  }

  function renderReceiptPreview() {
    const car = cars.find((c) => c.id === activeReceiptCarId);
    if (!car) return;
    const m = computeCarMetrics(car);
    const hideProfit = $('#receipt-hide-profit').checked;
    const { inputLines, inputTotal, sellLines, sellTotal } = getCarExpenseGroups(car, m);

    const renderGroupRows = (title, lines, total, cls = '') => {
      const headerRow = `
        <tr class="receipt-group-row ${cls}">
          <td>${title}</td>
          <td class="num">${formatVND(total)}</td>
        </tr>
      `;
      const itemRows = lines
        .map(
          (l) => `
        <tr>
          <td style="padding-left:12px;">${escapeHTML(l.label)}</td>
          <td class="num">${formatVND(l.amount)}</td>
        </tr>
      `
        )
        .join('');
      return headerRow + itemRows;
    };

    let rowsHtml = renderGroupRows('1. Chi phí đầu vào', inputLines, inputTotal);
    if (sellLines.length > 0) {
      rowsHtml += renderGroupRows('2. Chi phí bán', sellLines, sellTotal, 'sell');
    }

    const profitHtml =
      !hideProfit && m.totalProfit !== null
        ? `
      <div class="receipt-profit-box">
        <div class="receipt-profit-row">
          <span>Giá bán xe ${!m.isSold ? '(Dự kiến)' : ''}</span>
          <strong>${formatVND(m.sellingPrice)}</strong>
        </div>
        <div class="receipt-profit-row big">
          <span>Tổng lợi nhuận xe (ROI ${formatPercent(m.totalRoi)})</span>
          <span>${formatVND(m.totalProfit)}</span>
        </div>
      </div>
    `
        : '';

    const peopleList =
      car.invMode === 'partial'
        ? [
            {
              name: 'Bạn (Chủ trì)',
              capitalPct: m.myCapitalPct,
              capital: m.myCapital,
              profitPct: m.myProfitPct,
              profit: m.myProfit,
            },
            ...m.partnerDetails,
          ]
        : [];

    const splitHtml =
      !hideProfit && car.invMode === 'partial'
        ? `
      <div class="receipt-split-box">
        <div class="receipt-split-title">Phân chia vốn &amp; lợi nhuận từng người (Chung xe)</div>
        <div class="receipt-split-grid">
          ${peopleList
            .map(
              (p) => `
          <div class="receipt-person">
            <div class="receipt-person-name">${escapeHTML(p.name)}</div>
            <div class="receipt-person-line"><span>Vốn góp (${formatPercent(p.capitalPct)}):</span><strong>${formatVND(p.capital)}</strong></div>
            <div class="receipt-person-line"><span>Tỷ lệ chia lãi:</span><strong>${formatPercent(p.profitPct)}</strong></div>
            ${
              p.profit !== null
                ? `<div class="receipt-person-profit"><span>Lợi nhuận nhận:</span><span>${formatVND(p.profit)}</span></div>`
                : ''
            }
          </div>`
            )
            .join('')}
        </div>
      </div>
    `
        : '';

    $('#receipt-preview-card').innerHTML = `
      <div class="receipt-head">
        <div>
          <h4>${hideProfit ? 'BẢNG KÊ CHI PHÍ XE Ô TÔ' : 'PHIẾU CHI PHÍ & QUYẾT TOÁN XE'}</h4>
          <p class="receipt-sub">${escapeHTML(car.name)}${car.plate ? ` · Biển số: ${escapeHTML(car.plate)}` : ''}</p>
        </div>
        <div class="receipt-dates">
          <div>Ngày mua: ${formatDateVN(car.buyDate)}</div>
          ${m.isSold ? `<div>Ngày bán: ${formatDateVN(car.sellDate)}</div>` : '<div>Trạng thái: Đang tồn kho</div>'}
        </div>
      </div>

      <table class="receipt-table">
        <tbody>
          ${rowsHtml}
          <tr class="receipt-total">
            <td>TỔNG CHI PHÍ / TỔNG VỐN XE</td>
            <td class="num">${formatVND(m.totalCost)}</td>
          </tr>
        </tbody>
      </table>

      ${profitHtml}
      ${splitHtml}
      ${car.notes ? `<div class="receipt-notes">Ghi chú: ${escapeHTML(car.notes)}</div>` : ''}
    `;
  }

  function exportReceiptPDF() {
    document.body.classList.add('printing-receipt');
    window.print();
    setTimeout(() => {
      document.body.classList.remove('printing-receipt');
    }, 300);
  }

  function exportReceiptPNG() {
    const car = cars.find((c) => c.id === activeReceiptCarId);
    if (!car) return;
    const m = computeCarMetrics(car);
    const hideProfit = $('#receipt-hide-profit').checked;
    const { inputLines, inputTotal, sellLines, sellTotal } = getCarExpenseGroups(car, m);

    const hasProfit = !hideProfit && m.totalProfit !== null;
    const hasSplit = !hideProfit && car.invMode === 'partial';
    const peopleList = hasSplit
      ? [
          {
            name: 'Bạn (Chủ trì)',
            capitalPct: m.myCapitalPct,
            capital: m.myCapital,
            profitPct: m.myProfitPct,
            profit: m.myProfit,
          },
          ...m.partnerDetails,
        ]
      : [];
    const splitRowsCount = hasSplit ? Math.ceil(peopleList.length / 2) : 0;
    const splitBoxH = hasSplit ? 46 + splitRowsCount * 102 : 0;

    const scale = 2;
    const W = 760;
    const pad = 32;
    const rowH = 34;
    const groupHeaderH = 32;

    let H = pad + 72; // header
    H += groupHeaderH + inputLines.length * rowH; // group 1
    if (sellLines.length > 0) {
      H += groupHeaderH + sellLines.length * rowH + 6; // group 2
    }
    H += 50; // grand total
    if (hasProfit) H += 92;
    if (hasSplit) H += splitBoxH + 16;
    if (car.notes) H += 36;
    H += pad + 18;

    const canvas = document.createElement('canvas');
    canvas.width = W * scale;
    canvas.height = H * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    // Background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    // Outer subtle border
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(12, 12, W - 24, H - 24);

    let y = pad + 14;
    const fontBase = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';

    // Header
    ctx.fillStyle = '#0f172a';
    ctx.font = `800 18px ${fontBase}`;
    ctx.fillText(hideProfit ? 'BẢNG KÊ CHI PHÍ XE Ô TÔ' : 'PHIẾU CHI PHÍ & QUYẾT TOÁN XE', pad, y);

    ctx.fillStyle = '#64748b';
    ctx.font = `500 12px ${fontBase}`;
    ctx.textAlign = 'right';
    ctx.fillText(`Ngày mua: ${formatDateVN(car.buyDate)}`, W - pad, y - 2);
    if (m.isSold) {
      ctx.fillText(`Ngày bán: ${formatDateVN(car.sellDate)}`, W - pad, y + 16);
    }
    ctx.textAlign = 'left';

    y += 24;
    ctx.fillStyle = '#334155';
    ctx.font = `700 14px ${fontBase}`;
    ctx.fillText(`${car.name}${car.plate ? `  |  Biển số: ${car.plate}` : ''}`, pad, y);

    y += 14;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(W - pad, y);
    ctx.stroke();

    // Expense groups
    y += 10;
    const drawExpenseGroup = (title, groupLines, groupTotal, bgColor, textColor) => {
      ctx.fillStyle = bgColor;
      ctx.fillRect(pad, y, W - pad * 2, groupHeaderH - 4);
      ctx.fillStyle = textColor;
      ctx.font = `800 12px ${fontBase}`;
      ctx.textAlign = 'left';
      ctx.fillText(title, pad + 10, y + 19);
      ctx.textAlign = 'right';
      ctx.fillText(formatVND(groupTotal), W - pad - 10, y + 19);
      ctx.textAlign = 'left';
      y += groupHeaderH;

      groupLines.forEach((l) => {
        y += rowH - 8;
        ctx.fillStyle = '#1e293b';
        ctx.font = `500 14px ${fontBase}`;
        ctx.textAlign = 'left';
        ctx.fillText(l.label, pad + 12, y);

        ctx.font = `600 14px ${fontBase}`;
        ctx.textAlign = 'right';
        ctx.fillText(formatVND(l.amount), W - pad - 6, y);

        y += 8;
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad, y);
        ctx.lineTo(W - pad, y);
        ctx.stroke();
      });
    };

    drawExpenseGroup('1. CHI PHÍ ĐẦU VÀO', inputLines, inputTotal, '#eff6ff', '#1e40af');
    if (sellLines.length > 0) {
      y += 6;
      drawExpenseGroup('2. CHI PHÍ BÁN', sellLines, sellTotal, '#fef3c7', '#92400e');
    }

    // Total cost row
    y += 6;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(pad, y, W - pad * 2, 38);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad, y, W - pad * 2, 38);

    ctx.fillStyle = '#0f172a';
    ctx.font = `800 14px ${fontBase}`;
    ctx.textAlign = 'left';
    ctx.fillText('TỔNG CHI PHÍ / TỔNG VỐN XE', pad + 10, y + 24);
    ctx.textAlign = 'right';
    ctx.fillText(formatVND(m.totalCost), W - pad - 10, y + 24);
    ctx.textAlign = 'left';
    y += 54;

    // Profit Box
    if (hasProfit) {
      ctx.fillStyle = '#ecfdf5';
      ctx.fillRect(pad, y, W - pad * 2, 74);
      ctx.strokeStyle = '#a7f3d0';
      ctx.lineWidth = 1;
      ctx.strokeRect(pad, y, W - pad * 2, 74);

      ctx.fillStyle = '#1e293b';
      ctx.font = `600 14px ${fontBase}`;
      ctx.fillText(`Giá bán xe ${!m.isSold ? '(Dự kiến)' : ''}`, pad + 14, y + 26);
      ctx.textAlign = 'right';
      ctx.fillText(formatVND(m.sellingPrice), W - pad - 14, y + 26);

      ctx.textAlign = 'left';
      ctx.fillStyle = m.totalProfit >= 0 ? '#059669' : '#dc2626';
      ctx.font = `800 16px ${fontBase}`;
      ctx.fillText(`TỔNG LỢI NHUẬN XE (ROI ${formatPercent(m.totalRoi)})`, pad + 14, y + 56);
      ctx.textAlign = 'right';
      ctx.fillText(formatVND(m.totalProfit), W - pad - 14, y + 56);
      ctx.textAlign = 'left';
      y += 90;
    }

    // Co-investment Split Box
    if (hasSplit) {
      ctx.fillStyle = '#f5f3ff';
      ctx.fillRect(pad, y, W - pad * 2, splitBoxH);
      ctx.strokeStyle = '#ddd6fe';
      ctx.lineWidth = 1;
      ctx.strokeRect(pad, y, W - pad * 2, splitBoxH);

      ctx.fillStyle = '#5b21b6';
      ctx.font = `800 12px ${fontBase}`;
      ctx.fillText('PHÂN CHIA VỐN & LỢI NHUẬN TỪNG NGƯỜI (CHUNG XE)', pad + 14, y + 22);

      const boxW = (W - pad * 2 - 40) / 2;
      const drawPersonCard = (x, cardY, title, capPct, capAmt, profPct, profAmt) => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, cardY, boxW, 92);
        ctx.strokeStyle = '#e9d5ff';
        ctx.strokeRect(x, cardY, boxW, 92);

        ctx.fillStyle = '#0f172a';
        ctx.font = `700 13px ${fontBase}`;
        ctx.textAlign = 'left';
        ctx.fillText(title, x + 12, cardY + 20);

        ctx.fillStyle = '#475569';
        ctx.font = `500 12px ${fontBase}`;
        ctx.fillText(`Vốn góp (${formatPercent(capPct)}):`, x + 12, cardY + 40);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#0f172a';
        ctx.font = `600 12px ${fontBase}`;
        ctx.fillText(formatVND(capAmt), x + boxW - 12, cardY + 40);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#475569';
        ctx.font = `500 12px ${fontBase}`;
        ctx.fillText(`Tỷ lệ chia lãi:`, x + 12, cardY + 58);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#0f172a';
        ctx.font = `600 12px ${fontBase}`;
        ctx.fillText(formatPercent(profPct), x + boxW - 12, cardY + 58);

        if (profAmt !== null) {
          ctx.textAlign = 'left';
          ctx.fillStyle = profAmt >= 0 ? '#059669' : '#dc2626';
          ctx.font = `800 13px ${fontBase}`;
          ctx.fillText('Lãi nhận về:', x + 12, cardY + 80);
          ctx.textAlign = 'right';
          ctx.fillText(formatVND(profAmt), x + boxW - 12, cardY + 80);
        }
        ctx.textAlign = 'left';
      };

      peopleList.forEach((p, idx) => {
        const col = idx % 2;
        const rowIdx = Math.floor(idx / 2);
        const cardX = col === 0 ? pad + 14 : pad + 26 + boxW;
        const cardY = y + 32 + rowIdx * 102;
        drawPersonCard(cardX, cardY, p.name, p.capitalPct, p.capital, p.profitPct, p.profit);
      });
      y += splitBoxH + 16;
    }

    if (car.notes) {
      ctx.fillStyle = '#64748b';
      ctx.font = `italic 12px ${fontBase}`;
      ctx.fillText(`Ghi chú: ${car.notes}`, pad, y + 6);
    }

    const safeSlug = (car.plate || car.name || 'xe').replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase();
    const link = document.createElement('a');
    link.download = `chi-phi-${safeSlug}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  // --- Bootstrap ---
  loadCars();
  initEvents();
  updateCloudButtonState();
  renderCarsTable();
  syncFromServer();

  window.addEventListener('focus', syncFromServer);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncFromServer();
  });

  if (isHttpServer && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
})();
