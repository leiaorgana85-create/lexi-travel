(() => {
  function eventStartMinutes(event) {
    const raw = String(event?.Time || '').trim();
    if (!raw) return Number.POSITIVE_INFINITY;

    const twelveHour = raw.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\b/i);
    if (twelveHour) {
      let hour = Number(twelveHour[1]);
      const minute = Number(twelveHour[2] || 0);
      if (hour < 1 || hour > 12 || minute < 0 || minute > 59) {
        return Number.POSITIVE_INFINITY;
      }
      if (hour === 12) hour = 0;
      if (twelveHour[3].toUpperCase() === 'PM') hour += 12;
      return hour * 60 + minute;
    }

    const twentyFourHour = raw.match(/^(\d{1,2}):(\d{2})\b/);
    if (twentyFourHour) {
      const hour = Number(twentyFourHour[1]);
      const minute = Number(twentyFourHour[2]);
      if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
        return hour * 60 + minute;
      }
    }

    return Number.POSITIVE_INFINITY;
  }

  if (typeof eventsForDate === 'function') {
    const baseEventsForDate = eventsForDate;
    eventsForDate = function sortedEventsForDate(dateKey) {
      return baseEventsForDate(dateKey).slice().sort((a, b) => {
        return eventStartMinutes(a) - eventStartMinutes(b);
      });
    };
  }

  function compactClock(value) {
    return String(value || '')
      .trim()
      .replace(/^~\s*/, '')
      .replace(/\s*AM\b/i, 'a')
      .replace(/\s*PM\b/i, 'p');
  }

  function compactAppointmentClock(value) {
    return String(value || '')
      .trim()
      .replace(/^~\s*/, '')
      .replace(/\s*AM\b/i, 'am')
      .replace(/\s*PM\b/i, 'pm');
  }

  function appendLine(label, text, className) {
    const line = document.createElement('span');
    line.className = className;
    line.textContent = text;
    label.append(line);
    return line;
  }

  function appendTravelTimeLine(label, departure, arrival) {
    appendLine(
      label,
      `${compactClock(departure)}-${compactClock(arrival)}`,
      'day-event-flight-time-line'
    );
  }

  function applyLocationTone(cell) {
    const codeEl = cell.querySelector('.day-location-code');
    if (!codeEl) return;

    // Keep every city code visually neutral. Travel/location changes are still
    // communicated by the text itself without adding another calendar color.
    codeEl.classList.remove('city-pus', 'city-bkk', 'city-other');
    codeEl.style.color = 'var(--text)';
  }

  function refreshCalendarEventLabels() {
    document.querySelectorAll('.day-cell').forEach(cell => {
      const dateKey = cell.getAttribute('aria-label');
      if (!dateKey || typeof eventsForDate !== 'function') return;

      applyLocationTone(cell);

      const events = eventsForDate(dateKey).slice(0, 2);
      const labels = cell.querySelectorAll('.day-event');

      labels.forEach((label, index) => {
        const event = events[index];
        if (!event) return;

        const title = String(event.Title || event.Category || 'Event').trim();
        const time = String(event.Time || '').trim();
        const details = String(event.Details || '').trim();
        const category = String(event.Category || '').toLowerCase();
        label.textContent = '';
        label.classList.remove('travel-route');

        const routeMatch = title.match(/^\s*([A-Za-z]{3})\s*[→>-]+\s*([A-Za-z]{3})\s*$/);
        const timeParts = time.split(/\s*→\s*/);

        if ((category.includes('flight') || category.includes('travel')) && routeMatch) {
          const origin = routeMatch[1].toUpperCase();
          const destination = routeMatch[2].toUpperCase();
          label.classList.add('travel-route');

          if (timeParts.length === 2) {
            appendTravelTimeLine(label, timeParts[0], timeParts[1]);
          } else if (time) {
            appendLine(label, compactClock(time), 'day-event-flight-time-line');
          }

          appendLine(label, `${origin}→${destination}`, 'day-event-flight-line');

          if (details) {
            appendLine(label, details, 'day-event-generic-line');
          }
          return;
        }

        if (category.includes('appointment')) {
          if (time) {
            appendLine(label, compactAppointmentClock(time), 'day-event-generic-line');
          }
          appendLine(label, title, 'day-event-generic-line');
          return;
        }

        const generic = time ? `${compactClock(time)} ${title}` : title;
        appendLine(label, generic, 'day-event-generic-line');
      });
    });
  }

  const observer = new MutationObserver(refreshCalendarEventLabels);
  observer.observe(document.getElementById('calendarGrid'), { childList: true });
  refreshCalendarEventLabels();
})();
