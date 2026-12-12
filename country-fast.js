(() => {
  const CACHE_KEY = 'lexiTravelCountryRulesCacheV1';
  const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

  if (typeof loadAllData !== 'function' || typeof loadCountryRules !== 'function') return;

  const originalLoadAllData = loadAllData;
  const originalLoadCountryRules = loadCountryRules;

  function readCache() {
    try {
      const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (!parsed || !Array.isArray(parsed.countries)) return [];
      if (!Number.isFinite(parsed.savedAt) || Date.now() - parsed.savedAt > CACHE_MAX_AGE_MS) return [];
      return parsed.countries;
    } catch (error) {
      return [];
    }
  }

  function writeCache(countries) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        savedAt: Date.now(),
        countries: Array.isArray(countries) ? countries : []
      }));
    } catch (error) {
      // Cache failure should never block Plan.
    }
  }

  function showRules(countries, source = 'live') {
    const list = Array.isArray(countries) ? countries : [];
    renderCountries(list);
    countryStatus.textContent = source === 'cache'
      ? `Saved · ${list.length} country rules`
      : `Connected · ${list.length} country rules loaded`;
  }

  loadAllData = async function (...args) {
    const result = await originalLoadAllData(...args);
    writeCache(appData.countries || []);
    if (document.getElementById('countryView')?.classList.contains('active')) {
      showRules(appData.countries || [], 'live');
    }
    return result;
  };

  loadCountryRules = async function () {
    const key = localStorage.getItem(KEY_STORAGE);

    if (!key) {
      countryStatus.textContent = 'Enter your API key in Settings to load country rules.';
      countryList.innerHTML = '';
      return;
    }

    if (Array.isArray(appData.countries) && appData.countries.length) {
      showRules(appData.countries, 'live');
      return;
    }

    const cached = readCache();
    if (cached.length) {
      appData.countries = cached;
      showRules(cached, 'cache');
      return;
    }

    await originalLoadCountryRules();
  };

  const cached = readCache();
  if ((!Array.isArray(appData.countries) || !appData.countries.length) && cached.length) {
    appData.countries = cached;
    renderCountries(cached);
  }
})();

// Country Days hardening: the main renderer historically enforced only the
// calendar-year limit. Install the enhanced renderer after all synchronous
// scripts finish so numeric Rolling 12 Limit values are also measured.
setTimeout(() => {
  const list = document.getElementById('countryList');
  const status = document.getElementById('countryStatus');
  if (!list || !status || typeof normalizeDateString !== 'function') return;

  function keyFromUtcDate(date) {
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  }

  function addDaysKey(dateKey, days) {
    const [year, month, day] = String(dateKey).split('-').map(Number);
    return keyFromUtcDate(new Date(Date.UTC(year, month - 1, day + days)));
  }

  function dateKeyMs(dateKey) {
    const [year, month, day] = String(dateKey).split('-').map(Number);
    return Date.UTC(year, month - 1, day);
  }

  function formatStayDate(dateKey) {
    const [year, month, day] = String(dateKey).split('-').map(Number);
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
      .format(new Date(Date.UTC(year, month - 1, day)));
  }

  function enabled(value) {
    return value === true || String(value || '').toUpperCase() === 'TRUE';
  }

  function allCountryDates(country) {
    const dates = new Set();
    const countryName = String(country.Country || '').trim().toLowerCase();

    for (const location of appData.locations || []) {
      if (String(location.Country || '').trim().toLowerCase() !== countryName) continue;

      const start = normalizeDateString(location['Start Date']);
      const end = normalizeDateString(location['End Date']) || start;
      if (!start || !end || start > end) continue;

      for (let key = start; key <= end; key = addDaysKey(key, 1)) {
        dates.add(key);
      }
    }

    const code = String(country.Code || '').trim().toUpperCase();
    for (const override of appData.dayOverrides || []) {
      if (!code || String(override['Country Code'] || '').trim().toUpperCase() !== code) continue;
      const key = normalizeDateString(override.Date);
      if (!key) continue;

      const value = String(override['Count Override'] ?? '').trim().toUpperCase();
      if (['0', 'FALSE', 'NO', 'N'].includes(value)) dates.delete(key);
      else dates.add(key);
    }

    return [...dates].sort();
  }

  function rolling12Peak(dates) {
    if (!dates.length) return 0;
    let left = 0;
    let peak = 0;

    for (let right = 0; right < dates.length; right += 1) {
      const rightMs = dateKeyMs(dates[right]);
      while (left <= right && rightMs - dateKeyMs(dates[left]) > 364 * 86400000) {
        left += 1;
      }
      peak = Math.max(peak, right - left + 1);
    }

    return peak;
  }

  // Derive the displayed ranges from the same counted dates as the total.
  // This clips at the year boundary and includes/excludes day overrides.
  function countryStayRanges(yearDates) {
    const ranges = [];
    for (const key of yearDates) {
      const last = ranges[ranges.length - 1];
      if (last && key === addDaysKey(last.end, 1)) {
        last.end = key;
        last.days += 1;
      } else {
        ranges.push({ start: key, end: key, days: 1 });
      }
    }
    return ranges;
  }

  function renderCountryDaysEnhanced(countries) {
    const currentYear = new Date().getUTCFullYear();
    const years = [currentYear, currentYear + 1];
    const countryKey = name => String(name || '').trim().toLowerCase();
    const byName = new Map();
    for (const country of countries || []) {
      if (countryKey(country.Country)) byName.set(countryKey(country.Country), country);
    }
    for (const location of appData.locations || []) {
      const name = String(location.Country || '').trim();
      if (name && !byName.has(countryKey(name))) {
        byName.set(countryKey(name), { Country: name });
      }
    }
    const entries = [...byName.values()]
      .filter(country => String(country.Enabled).trim().toUpperCase() !== 'FALSE')
      .map(country => ({ country, allDates: allCountryDates(country) }))
      .sort((a, b) => a.country.Country.localeCompare(b.country.Country));
    list.innerHTML = '';

    for (const year of years) {
      const heading = document.createElement('h4');
      heading.className = 'country-year-heading';
      heading.textContent = String(year);
      heading.style.cssText = 'margin:8px 2px 2px;font-size:14px;font-weight:750';
      list.append(heading);

      let shown = 0;
      for (const { country, allDates } of entries) {
        const yearDates = allDates.filter(key => key.startsWith(`${year}-`));
        if (!yearDates.length && !enabled(country.Enabled)) continue;
        const ranges = countryStayRanges(yearDates);
        const used = yearDates.length;
        const calendarLimit = enabled(country.Enabled) ? Number(country['Calendar Year Limit'] || 0) : 0;
        shown += 1;
        const calendarRemaining = calendarLimit ? calendarLimit - used : null;
        const rollingLimit = enabled(country.Enabled) ? Number(country['Rolling 12 Limit'] || 0) : 0;
        const rollingUsed = rollingLimit ? rolling12Peak(allDates) : null;
        const over = Boolean(
          (calendarLimit && used > calendarLimit) ||
          (rollingLimit && rollingUsed > rollingLimit)
        );

        const card = document.createElement('article');
        card.className = 'country-card country-days-card';

        const head = document.createElement('div');
        head.className = 'country-days-head';

        const nameWrap = document.createElement('div');
        const name = document.createElement('div');
        name.className = 'country-name';
        name.textContent = country.Country || country.Code || 'Country';
        const code = document.createElement('div');
        code.className = 'country-code';
        code.textContent = `${country.Code || ''} · ${year}`;
        nameWrap.append(name, code);

        const total = document.createElement('div');
        total.className = `country-days-total${over ? ' over' : ''}`;

        const calendarLine = document.createElement('div');
        if (calendarLimit) {
          calendarLine.textContent = calendarRemaining >= 0
            ? `${used}/${calendarLimit} · ${calendarRemaining} left`
            : `${used}/${calendarLimit} · ${Math.abs(calendarRemaining)} over`;
        } else {
          calendarLine.textContent = `${used} ${used === 1 ? 'day' : 'days'} · no limit set`;
        }
        total.append(calendarLine);

        if (rollingLimit) {
          const rollingLine = document.createElement('div');
          rollingLine.className = 'country-rolling-limit';
          rollingLine.textContent = `Rolling 12m peak ${rollingUsed}/${rollingLimit}`;
          total.append(rollingLine);
        }

        head.append(nameWrap, total);
        card.append(head);

        const stays = document.createElement('div');
        stays.className = 'country-stay-list';

        if (!ranges.length) {
          const empty = document.createElement('div');
          empty.className = 'country-stay-row empty';
          empty.textContent = `No stays in ${year}`;
          stays.append(empty);
        } else {
          for (const range of ranges) {
            const row = document.createElement('div');
            row.className = 'country-stay-row';
            const label = range.start === range.end
              ? formatStayDate(range.start)
              : `${formatStayDate(range.start)}–${formatStayDate(range.end)}`;
            row.textContent = `${label} · ${range.days} ${range.days === 1 ? 'day' : 'days'}`;
            stays.append(row);
          }
        }
        card.append(stays);

        if (country['Rule Notes']) {
          const rule = document.createElement('div');
          rule.className = 'country-rule';
          rule.textContent = country['Rule Notes'];
          card.append(rule);
        }

        list.append(card);
      }
      if (!shown) {
        const empty = document.createElement('div');
        empty.className = 'country-stay-row empty';
        empty.textContent = 'No recorded or planned stays';
        list.append(empty);
      }
    }

    requestAnimationFrame(() => {
      status.textContent = `${years.join(' / ')} · stayed + planned · rolling 12m peak where configured`;
      status.classList.add('country-year-status');
    });
  }

  renderCountries = renderCountryDaysEnhanced;
  if (Array.isArray(appData.countries) && (appData.countries.length || appData.locations?.length)) {
    renderCountryDaysEnhanced(appData.countries);
  }
}, 0);
