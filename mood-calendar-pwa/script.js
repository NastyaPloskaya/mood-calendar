const STORAGE_KEY = 'mood-calendar-entries-v2';
const INSTALL_DISMISSED_KEY = 'mood-calendar-install-dismissed';

const MOODS = {
  good: { label: 'Хорошее', color: '#BCE4AA' },
  okay: { label: 'Удовлетворительно', color: '#FFFA7D' },
  neutral_bad: { label: 'Могло быть лучше', color: '#FFD294' },
  bad: { label: 'Плохое', color: '#FF867D' },
  awful: { label: 'Ужасное', color: '#444444' },
  apathetic: { label: 'Апатичное', color: '#698EFF' },
};

const state = {
  currentMonthDate: startOfMonth(new Date()),
  currentYear: new Date().getFullYear(),
  statsMonthDate: startOfMonth(new Date()),
  selectedDate: null,
  selectedMood: null,
  entries: loadEntries(),
};

let deferredPrompt = null;

const els = {
  monthViewBtn: document.getElementById('monthViewBtn'),
  yearViewBtn: document.getElementById('yearViewBtn'),
  statsViewBtn: document.getElementById('statsViewBtn'),

  monthView: document.getElementById('monthView'),
  yearView: document.getElementById('yearView'),
  statsView: document.getElementById('statsView'),

  monthTitle: document.getElementById('monthTitle'),
  yearTitle: document.getElementById('yearTitle'),
  statsTitle: document.getElementById('statsTitle'),

  prevMonthBtn: document.getElementById('prevMonthBtn'),
  nextMonthBtn: document.getElementById('nextMonthBtn'),
  prevYearBtn: document.getElementById('prevYearBtn'),
  nextYearBtn: document.getElementById('nextYearBtn'),
  statsPrevMonthBtn: document.getElementById('statsPrevMonthBtn'),
  statsNextMonthBtn: document.getElementById('statsNextMonthBtn'),

  monthGrid: document.getElementById('monthGrid'),
  yearGrid: document.getElementById('yearGrid'),
  chart: document.getElementById('chart'),

  weekdayRow: document.getElementById('weekdayRow'),
  moodOptions: document.getElementById('moodOptions'),
  legend: document.getElementById('legend'),
  selectedDateLabel: document.getElementById('selectedDateLabel'),
  saveMoodBtn: document.getElementById('saveMoodBtn'),
  deleteMoodBtn: document.getElementById('deleteMoodBtn'),
  filledDaysCount: document.getElementById('filledDaysCount'),
  emptyDaysCount: document.getElementById('emptyDaysCount'),
  installBanner: document.getElementById('installBanner'),
  installBtn: document.getElementById('installBtn'),
  dismissInstallBtn: document.getElementById('dismissInstallBtn'),
};

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const MONTH_FMT = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' });
const MONTH_ONLY_FMT = new Intl.DateTimeFormat('ru-RU', { month: 'long' });
const DATE_FMT = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

init();

function init() {
  renderStaticParts();
  bindEvents();
  registerServiceWorker();
  setupInstallFlow();
  renderAll();
}

function renderStaticParts() {
  els.weekdayRow.innerHTML = WEEKDAYS.map((day) => `<div class="weekday">${day}</div>`).join('');

  const moodEntries = Object.entries(MOODS);

  els.moodOptions.innerHTML = moodEntries.map(([key, mood]) => `
    <button class="mood-option" data-mood="${key}">
      <span class="mood-color" style="background:${mood.color}"></span>
      <span>${mood.label}</span>
    </button>
  `).join('');

  els.legend.innerHTML = moodEntries.map(([_, mood]) => `
    <div class="legend-item">
      <span class="mood-color" style="background:${mood.color}"></span>
      <span>${mood.label}</span>
    </div>
  `).join('');
}

function bindEvents() {
  els.monthViewBtn.addEventListener('click', () => switchView('month'));
  els.yearViewBtn.addEventListener('click', () => switchView('year'));
  els.statsViewBtn.addEventListener('click', () => switchView('stats'));

  els.prevMonthBtn.addEventListener('click', () => {
    state.currentMonthDate = addMonths(state.currentMonthDate, -1);
    renderMonthView();
  });

  els.nextMonthBtn.addEventListener('click', () => {
    state.currentMonthDate = addMonths(state.currentMonthDate, 1);
    renderMonthView();
  });

  els.prevYearBtn.addEventListener('click', () => {
    state.currentYear -= 1;
    renderYearView();
  });

  els.nextYearBtn.addEventListener('click', () => {
    state.currentYear += 1;
    renderYearView();
  });

  els.statsPrevMonthBtn.addEventListener('click', () => {
    state.statsMonthDate = addMonths(state.statsMonthDate, -1);
    renderStatsView();
  });

  els.statsNextMonthBtn.addEventListener('click', () => {
    state.statsMonthDate = addMonths(state.statsMonthDate, 1);
    renderStatsView();
  });

  els.moodOptions.addEventListener('click', (event) => {
    const btn = event.target.closest('.mood-option');
    if (!btn) return;
    state.selectedMood = btn.dataset.mood;
    syncMoodSelectionUI();
  });

  els.saveMoodBtn.addEventListener('click', () => {
    if (!state.selectedDate || !state.selectedMood) {
      alert('Сначала выберите день и настроение.');
      return;
    }

    const key = formatDateKey(state.selectedDate);
    const now = new Date().toISOString();
    const existing = state.entries[key];

    state.entries[key] = {
      date: key,
      mood: state.selectedMood,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    persistEntries();
    state.currentMonthDate = startOfMonth(state.selectedDate);
    state.statsMonthDate = startOfMonth(state.selectedDate);
    switchView('month');
    renderAll();
  });

  els.deleteMoodBtn.addEventListener('click', () => {
    if (!state.selectedDate) {
      alert('Сначала выберите день.');
      return;
    }

    const key = formatDateKey(state.selectedDate);
    if (state.entries[key]) {
      delete state.entries[key];
      persistEntries();
      renderAll();
    }
  });

  els.installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    updateInstallBanner();
  });

  els.dismissInstallBtn.addEventListener('click', () => {
    localStorage.setItem(INSTALL_DISMISSED_KEY, '1');
    updateInstallBanner();
  });
}

function switchView(view) {
  const views = ['month', 'year', 'stats'];
  views.forEach((name) => {
    const isActive = name === view;
    els[`${name}View`].classList.toggle('hidden', !isActive);
    els[`${name}ViewBtn`].classList.toggle('active', isActive);
  });

  if (view === 'year') renderYearView();
  if (view === 'stats') renderStatsView();
  if (view === 'month') renderMonthView();
}

function renderAll() {
  renderMonthView();
  renderYearView();
  renderStatsView();
  syncMoodSelectionUI();
  updateSelectedDateLabel();
}

function renderMonthView() {
  const current = state.currentMonthDate;
  els.monthTitle.textContent = capitalize(MONTH_FMT.format(current));

  const days = getCalendarDays(current);
  els.monthGrid.innerHTML = days.map((dateObj) => {
    const key = formatDateKey(dateObj.date);
    const entry = state.entries[key];
    const isCurrentMonth = dateObj.date.getMonth() === current.getMonth();
    const isSelected = state.selectedDate && formatDateKey(state.selectedDate) === key;
    const background = entry ? MOODS[entry.mood].color : '#ffffff';

    return `
      <button
        class="day-cell ${!isCurrentMonth ? 'muted' : ''} ${isSelected ? 'selected' : ''}"
        data-date="${key}"
        style="background:${background}"
      >
        <span class="day-number">${dateObj.date.getDate()}</span>
        ${entry ? `<span class="day-dot" style="background:${MOODS[entry.mood].color}"></span>` : ''}
      </button>
    `;
  }).join('');

  els.monthGrid.querySelectorAll('.day-cell').forEach((btn) => {
    btn.addEventListener('click', () => {
      const date = parseDateKey(btn.dataset.date);
      state.selectedDate = date;
      const entry = state.entries[btn.dataset.date];
      state.selectedMood = entry?.mood || null;
      updateSelectedDateLabel();
      syncMoodSelectionUI();
      renderMonthView();
    });
  });
}

function renderYearView() {
  els.yearTitle.textContent = String(state.currentYear);

  const monthsHtml = Array.from({ length: 12 }, (_, monthIndex) => {
    const monthDate = new Date(state.currentYear, monthIndex, 1);
    const days = getCalendarDays(monthDate);

    const miniWeekdays = WEEKDAYS.map((day) => `<div class="mini-weekday">${day}</div>`).join('');
    const miniDays = days.map((dateObj) => {
      const key = formatDateKey(dateObj.date);
      const entry = state.entries[key];
      const isCurrentMonth = dateObj.date.getMonth() === monthIndex;
      const background = entry ? MOODS[entry.mood].color : '#ffffff';

      return `
        <button
          class="mini-day ${!isCurrentMonth ? 'muted' : ''}"
          style="background:${background}"
          data-date="${key}"
          title="${DATE_FMT.format(dateObj.date)}"
        >
          ${dateObj.date.getDate()}
        </button>
      `;
    }).join('');

    return `
      <div class="mini-month">
        <div class="mini-month-title">${capitalize(MONTH_ONLY_FMT.format(monthDate))}</div>
        <div class="mini-weekday-row">${miniWeekdays}</div>
        <div class="mini-grid">${miniDays}</div>
      </div>
    `;
  }).join('');

  els.yearGrid.innerHTML = monthsHtml;

  els.yearGrid.querySelectorAll('.mini-day').forEach((btn) => {
    btn.addEventListener('click', () => {
      const date = parseDateKey(btn.dataset.date);
      state.selectedDate = date;
      const entry = state.entries[btn.dataset.date];
      state.selectedMood = entry?.mood || null;
      state.currentMonthDate = startOfMonth(date);
      updateSelectedDateLabel();
      syncMoodSelectionUI();
      switchView('month');
      renderAll();
    });
  });
}

function renderStatsView() {
  const monthDate = state.statsMonthDate;
  els.statsTitle.textContent = `Статистика: ${capitalize(MONTH_FMT.format(monthDate))}`;

  const stats = getMonthlyStats(monthDate);
  const maxValue = Math.max(1, ...Object.values(stats.counts));

  els.filledDaysCount.textContent = String(stats.filledDays);
  els.emptyDaysCount.textContent = String(stats.emptyDays);

  els.chart.innerHTML = Object.entries(MOODS).map(([key, mood]) => {
    const value = stats.counts[key];
    const width = `${(value / maxValue) * 100}%`;

    return `
      <div class="chart-row">
        <div class="chart-label">
          <span class="mood-color" style="background:${mood.color}"></span>
          <span>${mood.label}</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${width}; background:${mood.color}"></div>
        </div>
        <div class="chart-value">${value}</div>
      </div>
    `;
  }).join('');
}

function syncMoodSelectionUI() {
  els.moodOptions.querySelectorAll('.mood-option').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mood === state.selectedMood);
  });
}

function updateSelectedDateLabel() {
  if (!state.selectedDate) {
    els.selectedDateLabel.textContent = 'Нажмите на день в календаре';
    return;
  }

  const key = formatDateKey(state.selectedDate);
  const entry = state.entries[key];
  const moodText = entry ? ` — ${MOODS[entry.mood].label}` : '';
  els.selectedDateLabel.textContent = `${DATE_FMT.format(state.selectedDate)}${moodText}`;
}

function getMonthlyStats(monthDate) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const daysInMonth = getDaysInMonth(year, month);
  const counts = Object.fromEntries(Object.keys(MOODS).map((key) => [key, 0]));
  let filledDays = 0;

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(year, month, day);
    const key = formatDateKey(date);
    const entry = state.entries[key];
    if (entry) {
      counts[entry.mood] += 1;
      filledDays += 1;
    }
  }

  return { counts, filledDays, emptyDays: daysInMonth - filledDays };
}

function getCalendarDays(monthDate) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const firstDay = new Date(year, month, 1);
  const firstWeekday = mondayBasedWeekday(firstDay);
  const startDate = new Date(year, month, 1 - firstWeekday);

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(startDate);
    date.setDate(startDate.getDate() + index);
    return { date };
  });
}

function mondayBasedWeekday(date) { return (date.getDay() + 6) % 7; }
function getDaysInMonth(year, month) { return new Date(year, month + 1, 0).getDate(); }
function startOfMonth(date) { return new Date(date.getFullYear(), date.getMonth(), 1); }
function addMonths(date, delta) { return new Date(date.getFullYear(), date.getMonth() + delta, 1); }

function formatDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateKey(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function capitalize(str) { return str.charAt(0).toUpperCase() + str.slice(1); }

function loadEntries() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function persistEntries() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.entries));
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./service-worker.js');
    });
  }
}

function setupInstallFlow() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    updateInstallBanner();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    localStorage.removeItem(INSTALL_DISMISSED_KEY);
    updateInstallBanner();
  });

  updateInstallBanner();
}

function updateInstallBanner() {
  const dismissed = localStorage.getItem(INSTALL_DISMISSED_KEY) === '1';
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const shouldShow = Boolean(deferredPrompt) && !dismissed && !isStandalone;
  els.installBanner.classList.toggle('hidden', !shouldShow);
}
