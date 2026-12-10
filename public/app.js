(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Header behaviour and compact mobile navigation.
  const header = $('[data-header]');
  const nav = $('[data-nav]');
  const menuToggle = $('[data-menu-toggle]');
  const syncHeader = () => header?.classList.toggle('is-scrolled', window.scrollY > 12);
  syncHeader();
  window.addEventListener('scroll', syncHeader, { passive: true });

  const closeNav = () => {
    nav?.classList.remove('is-open');
    menuToggle?.setAttribute('aria-expanded', 'false');
  };
  menuToggle?.addEventListener('click', () => {
    const isOpen = menuToggle.getAttribute('aria-expanded') !== 'true';
    menuToggle.setAttribute('aria-expanded', String(isOpen));
    nav?.classList.toggle('is-open', isOpen);
  });
  $$('a', nav || document).forEach(link => link.addEventListener('click', closeNav));
  window.addEventListener('keydown', event => { if (event.key === 'Escape') closeNav(); });
  window.addEventListener('resize', () => { if (window.innerWidth > 800) closeNav(); }, { passive: true });

  // Scroll position indicator.
  const meter = $('[data-scroll-meter]');
  let meterQueued = false;
  const updateMeter = () => {
    if (!meter || meterQueued) return;
    meterQueued = true;
    window.requestAnimationFrame(() => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const progress = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
      meter.style.width = `${progress * 100}%`;
      meterQueued = false;
    });
  };
  window.addEventListener('scroll', updateMeter, { passive: true });
  updateMeter();

  // Content enters with a measured fade. Reduced-motion users receive the content immediately.
  const revealItems = $$('.reveal:not(.is-visible)');
  if ('IntersectionObserver' in window && !prefersReducedMotion) {
    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -34px 0px' });
    revealItems.forEach(item => revealObserver.observe(item));
  } else revealItems.forEach(item => item.classList.add('is-visible'));

  // Interactive reporting demonstration. All values are illustrative synthetic data.
  const report = $('[data-report]');
  if (report) {
    const units = {
      north: { name: 'Unit 01', sales: 4200000, margin: 29.4, transactions: 186, receivables: 820000, share: 0.43077 },
      central: { name: 'Unit 02', sales: 3100000, margin: 24.1, transactions: 149, receivables: 540000, share: 0.31795 },
      south: { name: 'Unit 03', sales: 2450000, margin: 27.2, transactions: 132, receivables: 680000, share: 0.25128 }
    };
    const periods = {
      7: { factor: 0.235, labels: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'], points: [0.22, 0.29, 0.25, 0.36, 0.34, 0.42, 0.48] },
      30: { factor: 1, labels: ['WEEK 01', 'WEEK 02', 'WEEK 03', 'WEEK 04'], points: [1.45, 1.68, 1.91, 2.25] },
      90: { factor: 2.82, labels: ['WEEK 01', 'WEEK 03', 'WEEK 05', 'WEEK 07', 'WEEK 09', 'WEEK 11', 'WEEK 13'], points: [1.10, 1.28, 1.34, 1.48, 1.62, 1.77, 1.96] }
    };
    const chartPath = $('#sales-line');
    const areaPath = $('#sales-area');
    const pointsGroup = $('#sales-points');
    const chartTooltip = $('#chart-tooltip');
    const yLabels = $$('#chart-y-labels text');
    const xLabels = $('#chart-x-labels');
    const unitFilter = $('#unit-filter');
    const periodButtons = $$('[data-period]', report);
    let activeUnit = 'all';
    let activePeriod = '30';

    const numberFormat = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });
    const formatMoney = (amount, compact = false) => {
      if (compact) return `PKR ${(amount / 1000000).toFixed(2)}m`;
      return `PKR ${numberFormat.format(Math.round(amount))}`;
    };
    const formatShort = amount => `${(amount / 1000000).toFixed(2)}m`;
    const svgElement = (name, attributes = {}) => {
      const element = document.createElementNS('http://www.w3.org/2000/svg', name);
      Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, String(value)));
      return element;
    };

    const visibleUnits = () => activeUnit === 'all'
      ? Object.entries(units)
      : Object.entries(units).filter(([key]) => key === activeUnit);

    const renderChart = (selectedSales, period) => {
      const source = periods[period];
      const weightsTotal = source.points.reduce((sum, value) => sum + value, 0);
      const values = source.points.map(value => (value / weightsTotal) * selectedSales);
      const maxValue = Math.max(...values) * 1.22;
      const chartTop = 23;
      const chartBottom = 218;
      const chartLeft = 49;
      const chartRight = 704;
      const xStep = values.length > 1 ? (chartRight - chartLeft) / (values.length - 1) : 0;
      const coords = values.map((value, index) => ({
        x: chartLeft + index * xStep,
        y: chartBottom - (value / maxValue) * (chartBottom - chartTop),
        value,
        label: source.labels[index]
      }));
      const d = coords.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
      chartPath?.setAttribute('d', d);
      areaPath?.setAttribute('d', `${d} L ${chartRight} ${chartBottom} L ${chartLeft} ${chartBottom} Z`);

      yLabels.forEach((label, index) => {
        const level = maxValue * (1 - index * 0.25);
        label.textContent = level >= 1000000 ? `${(level / 1000000).toFixed(1)}m` : `${Math.round(level / 1000)}k`;
      });
      if (xLabels) {
        xLabels.replaceChildren();
        source.labels.forEach(label => {
          const span = document.createElement('span');
          span.textContent = label;
          xLabels.append(span);
        });
      }

      pointsGroup?.replaceChildren();
      coords.forEach((point, index) => {
        const circle = svgElement('circle', { cx: point.x, cy: point.y, r: 4.2, class: 'chart-point', tabindex: 0, role: 'img', 'aria-label': `${point.label}: ${formatMoney(point.value)}` });
        const title = svgElement('title');
        title.textContent = `${point.label}: ${formatMoney(point.value)}`;
        circle.append(title);
        const showTooltip = event => {
          if (!chartTooltip) return;
          chartTooltip.textContent = `${point.label} · ${formatMoney(point.value)}`;
          chartTooltip.classList.add('is-visible');
          const svgRect = pointsGroup.ownerSVGElement.getBoundingClientRect();
          const wrapRect = $('.chart-wrap').getBoundingClientRect();
          const x = ((point.x / 720) * svgRect.width) + svgRect.left - wrapRect.left;
          const y = ((point.y / 250) * svgRect.height) + svgRect.top - wrapRect.top;
          chartTooltip.style.left = `${Math.max(0, Math.min(wrapRect.width - 150, x + 8))}px`;
          chartTooltip.style.top = `${Math.max(0, y - 28)}px`;
        };
        circle.addEventListener('pointerenter', showTooltip);
        circle.addEventListener('focus', showTooltip);
        circle.addEventListener('pointerleave', () => chartTooltip?.classList.remove('is-visible'));
        circle.addEventListener('blur', () => chartTooltip?.classList.remove('is-visible'));
        pointsGroup.append(circle);
      });
    };

    const renderUnitBars = selected => {
      const bars = $('#unit-bars');
      if (!bars) return;
      const list = selected === 'all' ? Object.values(units) : [units[selected]];
      const maximum = Math.max(...list.map(unit => unit.sales));
      bars.replaceChildren();
      list.forEach(unit => {
        const row = document.createElement('div');
        row.className = 'unit-bar-row';
        const label = document.createElement('span');
        label.textContent = unit.name;
        const track = document.createElement('div');
        track.className = 'unit-bar-track';
        const fill = document.createElement('i');
        fill.style.width = `${(unit.sales / maximum) * 100}%`;
        track.append(fill);
        const value = document.createElement('b');
        value.textContent = formatShort(unit.sales * periods[activePeriod].factor);
        row.append(label, track, value);
        bars.append(row);
      });
    };

    const renderTable = selected => {
      const body = $('#unit-table-body');
      if (!body) return;
      body.replaceChildren();
      visibleUnits().forEach(([, unit]) => {
        const tr = document.createElement('tr');
        const values = [unit.name, formatMoney(unit.sales * periods[activePeriod].factor), `${unit.margin.toFixed(1)}%`, formatMoney(unit.receivables), numberFormat.format(Math.round(unit.transactions * periods[activePeriod].factor))];
        values.forEach((value, index) => {
          const cell = document.createElement(index === 0 ? 'th' : 'td');
          if (index === 0) cell.setAttribute('scope', 'row');
          cell.textContent = value;
          tr.append(cell);
        });
        body.append(tr);
      });
    };

    const renderReport = () => {
      const factor = periods[activePeriod].factor;
      const selected = visibleUnits().map(([, unit]) => unit);
      const sales = selected.reduce((sum, unit) => sum + unit.sales, 0) * factor;
      const transactions = selected.reduce((sum, unit) => sum + unit.transactions, 0) * factor;
      const receivables = selected.reduce((sum, unit) => sum + unit.receivables, 0);
      const grossProfit = selected.reduce((sum, unit) => sum + unit.sales * unit.margin, 0);
      const baseSales = selected.reduce((sum, unit) => sum + unit.sales, 0);
      const margin = baseSales ? grossProfit / baseSales : 0;
      $('#metric-sales').textContent = formatMoney(sales, true);
      $('#metric-margin').textContent = `${margin.toFixed(1)}%`;
      $('#metric-transactions').textContent = numberFormat.format(Math.round(transactions));
      $('#metric-receivables').textContent = formatMoney(receivables, true);
      $('#metric-sales-note').textContent = `${periods[activePeriod].labels.length} reporting points · sample dataset`;
      renderChart(sales, activePeriod);
      renderUnitBars(activeUnit);
      renderTable(activeUnit);
      periodButtons.forEach(button => {
        const active = button.dataset.period === activePeriod;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      });
    };

    unitFilter?.addEventListener('change', () => { activeUnit = unitFilter.value; renderReport(); });
    periodButtons.forEach(button => button.addEventListener('click', () => { activePeriod = button.dataset.period; renderReport(); }));
    renderReport();
  }

  // Accessible, keyboard-operable delivery process selector.
  const approach = $('[data-approach]');
  if (approach) {
    const stages = [
      {
        kicker: 'START WITH THE CONTEXT',
        title: 'Understand how the work happens today.',
        description: 'We discuss the organisation’s reporting process, the people who use it, the information available and the problem that needs to be addressed.',
        output: 'A shared understanding of the requirement.'
      },
      {
        kicker: 'MAKE THE SCOPE EXPLICIT',
        title: 'Agree on what should be delivered.',
        description: 'We document deliverables, assumptions, dependencies, responsibilities, exclusions and commercial terms before development begins.',
        output: 'A written scope and delivery plan.'
      },
      {
        kicker: 'BUILD IN REVIEWABLE STAGES',
        title: 'Develop with visibility, not surprises.',
        description: 'Work is broken into manageable stages. Progress is reviewed against the agreed requirements so decisions can be made while the work is still underway.',
        output: 'A working solution reviewed in stages.'
      },
      {
        kicker: 'CHECK, DOCUMENT, HAND OVER',
        title: 'Make the result usable after launch.',
        description: 'We validate important outputs, document the agreed setup and hand over the relevant access and operating information. Ongoing support is scoped separately.',
        output: 'A documented handover with clear ownership.'
      }
    ];
    const tabs = $$('[data-approach-tab]', approach);
    const panel = $('#approach-panel', approach);
    const number = $('[data-approach-number]', approach);
    const kicker = $('[data-approach-kicker]', approach);
    const title = $('[data-approach-title]', approach);
    const description = $('[data-approach-description]', approach);
    const output = $('[data-approach-output]', approach);
    const progress = $('[data-approach-progress]', approach);

    const activate = (index, moveFocus = false) => {
      const stage = stages[index];
      tabs.forEach((tab, position) => {
        const active = position === index;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
        if (active && moveFocus) tab.focus();
      });
      number.textContent = String(index + 1).padStart(2, '0');
      kicker.textContent = stage.kicker;
      title.textContent = stage.title;
      description.textContent = stage.description;
      output.textContent = stage.output;
      panel.setAttribute('aria-labelledby', `approach-tab-${index}`);
      progress.style.width = `${((index + 1) / stages.length) * 100}%`;
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => activate(index));
      tab.addEventListener('keydown', event => {
        let next = index;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % tabs.length;
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = tabs.length - 1;
        else return;
        event.preventDefault();
        activate(next, true);
      });
    });
    activate(0);
  }

  // Contact form. The browser only sends data to the Worker API after Turnstile is ready.
  const form = $('#enquiry-form');
  if (form) {
    const previewMode = document.body.dataset.previewMode === 'true';
    const fallback = $('#form-direct-fallback');
    const submit = $('[data-submit]', form);
    const submitLabel = $('[data-submit-label]', form);
    const status = $('#form-status');
    const turnstileSlot = $('#turnstile-slot');
    const turnstileNote = $('#turnstile-note');
    const methodSelect = $('#contact-method');
    const contactInput = $('#contact-value');
    const contactLabel = $('#contact-value-label');
    let widgetId = null;
    let token = '';
    let ready = false;

    const fields = {
      name: $('[name="name"]', form),
      contact: $('[name="contact"]', form),
      area: $('[name="area"]', form),
      message: $('[name="message"]', form)
    };
    const errorNodes = Object.fromEntries(Object.keys(fields).map(key => [key, $(`[data-error="${key}"]`, form)]));

    const updateContactMethod = () => {
      const whatsapp = methodSelect.value === 'whatsapp';
      contactInput.type = whatsapp ? 'tel' : 'email';
      contactInput.autocomplete = whatsapp ? 'tel' : 'email';
      contactInput.placeholder = whatsapp ? '+92 3XX XXXXXXX' : 'you@business.com';
      contactLabel.innerHTML = whatsapp ? 'WhatsApp number <span>*</span>' : 'Email address <span>*</span>';
      if (fields.contact.getAttribute('aria-invalid') === 'true') validate();
    };

    const setError = (key, message) => {
      if (errorNodes[key]) errorNodes[key].textContent = message;
      fields[key]?.setAttribute('aria-invalid', message ? 'true' : 'false');
    };

    const validPhone = value => {
      const digits = value.replace(/[^0-9]/g, '');
      return digits.length >= 8 && digits.length <= 15;
    };

    const validate = () => {
      const contact = fields.contact.value.trim();
      const isWhatsApp = methodSelect.value === 'whatsapp';
      const contactValid = isWhatsApp
        ? validPhone(contact)
        : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contact) && contact.length <= 254;
      const checks = {
        name: fields.name.value.trim().length >= 2 ? '' : 'Enter your name (at least 2 characters).',
        contact: contactValid ? '' : (isWhatsApp ? 'Enter a valid WhatsApp number, including country code.' : 'Enter a valid email address.'),
        area: fields.area.value ? '' : 'Choose the area that best fits.',
        message: fields.message.value.trim().length >= 20 && fields.message.value.trim().length <= 2500 ? '' : 'Please add 20 to 2,500 characters about the requirement.'
      };
      let valid = form.elements.namedItem('privacyAccepted').checked;
      Object.entries(checks).forEach(([key, message]) => {
        setError(key, message);
        if (message) valid = false;
      });
      return valid;
    };

    const revealFallback = message => {
      form.hidden = true;
      fallback.hidden = false;
      if (message) turnstileNote.textContent = message;
    };

    const loadTurnstile = async siteKey => {
      if (!siteKey) return false;
      if (!window.turnstile) {
        await new Promise((resolve, reject) => {
          const current = $('script[data-turnstile-loader]');
          if (current) {
            current.addEventListener('load', resolve, { once: true });
            current.addEventListener('error', reject, { once: true });
            return;
          }
          const script = document.createElement('script');
          script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
          script.async = true;
          script.defer = true;
          script.dataset.turnstileLoader = 'true';
          script.onload = resolve;
          script.onerror = reject;
          document.head.append(script);
        });
      }
      if (!window.turnstile) return false;
      widgetId = window.turnstile.render(turnstileSlot, {
        sitekey: siteKey,
        action: 'contact',
        callback: value => {
          token = value;
          submit.disabled = false;
          turnstileNote.textContent = 'Security check complete.';
        },
        'expired-callback': () => {
          token = '';
          submit.disabled = true;
          turnstileNote.textContent = 'The security check expired. Please complete it again.';
        },
        'error-callback': () => {
          token = '';
          submit.disabled = true;
          turnstileNote.textContent = 'The security check could not load. Use the direct contact details instead.';
        }
      });
      return true;
    };

    const configure = async () => {
      if (previewMode) {
        form.hidden = false;
        fallback.hidden = true;
        ready = true;
        submit.disabled = false;
        turnstileSlot.hidden = true;
        turnstileNote.textContent = 'Preview mode: submission opens an email draft. No information is stored by this file.';
        return;
      }
      try {
        const response = await fetch('/api/config', { headers: { Accept: 'application/json' }, cache: 'no-store' });
        if (!response.ok) throw new Error('Configuration is unavailable');
        const config = await response.json();
        const loaded = await loadTurnstile(config.turnstileSiteKey);
        if (!loaded) throw new Error('Secure form configuration is incomplete');
        form.hidden = false;
        fallback.hidden = true;
        ready = true;
        turnstileNote.textContent = 'Complete the security check before sending.';
      } catch (_) {
        ready = false;
        revealFallback('The secure enquiry form is temporarily unavailable.');
      }
    };

    methodSelect.addEventListener('change', updateContactMethod);
    updateContactMethod();

    form.addEventListener('input', () => {
      Object.keys(fields).forEach(key => {
        if (fields[key].getAttribute('aria-invalid') === 'true') validate();
      });
    });

    form.addEventListener('submit', async event => {
      event.preventDefault();
      status.classList.remove('is-error');
      if (!ready) {
        status.textContent = 'The secure form is not ready. Please use email or WhatsApp.';
        status.classList.add('is-error');
        return;
      }
      if (!validate()) {
        status.textContent = 'Please check the highlighted fields and privacy acknowledgement.';
        status.classList.add('is-error');
        Object.values(fields).find(field => field.getAttribute('aria-invalid') === 'true')?.focus();
        return;
      }

      const payload = {
        name: fields.name.value.trim(),
        organisation: form.elements.namedItem('organisation').value.trim(),
        contactMethod: methodSelect.value,
        contact: fields.contact.value.trim(),
        area: fields.area.value,
        message: fields.message.value.trim(),
        privacyAccepted: form.elements.namedItem('privacyAccepted').checked,
        website: form.elements.namedItem('website').value,
        turnstileToken: token
      };

      if (previewMode) {
        const subject = encodeURIComponent(`Stratax enquiry: ${payload.area}`);
        const body = encodeURIComponent([
          `Name: ${payload.name}`,
          `Business: ${payload.organisation || 'Not provided'}`,
          `${payload.contactMethod === 'email' ? 'Email' : 'WhatsApp'}: ${payload.contact}`,
          `Area: ${payload.area}`,
          '',
          'Requirement:',
          payload.message
        ].join('\n'));
        status.textContent = 'Your email application should open with the enquiry prepared. Review it and send it from there.';
        window.location.href = `mailto:hello@stratax.tech?subject=${subject}&body=${body}`;
        return;
      }

      submit.disabled = true;
      if (submitLabel) submitLabel.textContent = 'Sending…';
      status.textContent = '';
      try {
        const response = await fetch('/api/enquiries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(payload)
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.message || 'We could not send this enquiry. Please try again.');
        form.reset();
        Object.keys(fields).forEach(key => setError(key, ''));
        updateContactMethod();
        status.textContent = 'Your enquiry has been received. Thank you. Stratax will respond using your preferred contact method.';
        if (window.turnstile && widgetId !== null) window.turnstile.reset(widgetId);
        token = '';
      } catch (error) {
        status.textContent = error.message || 'We could not send the enquiry. Contact us directly by email or WhatsApp.';
        status.classList.add('is-error');
        if (window.turnstile && widgetId !== null) window.turnstile.reset(widgetId);
        token = '';
      } finally {
        if (submitLabel) submitLabel.textContent = 'Send enquiry';
        submit.disabled = !token;
      }
    });

    configure();
  }

  const year = $('[data-year]');
  if (year) year.textContent = String(new Date().getFullYear());
})();
