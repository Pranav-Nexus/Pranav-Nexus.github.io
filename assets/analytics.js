/**
 * Pranav H Portfolio - Production PostHog Telemetry Bridge
 * Captures high-intent recruiter engagement, session replays, section dwell time,
 * resume downloads, project clicks, and corporate award views directly to your PostHog dashboard.
 */
(function () {
  'use strict';

  // Safe PostHog Event Dispatcher
  function captureEvent(eventName, properties) {
    const payload = Object.assign(
      {
        path: window.location.pathname,
        referrer: document.referrer || 'direct',
        timestamp: new Date().toISOString()
      },
      properties || {}
    );

    if (window.posthog && typeof window.posthog.capture === 'function') {
      try {
        window.posthog.capture(eventName, payload);
      } catch (err) {
        console.warn('[PostHog] Capture error:', err);
      }
    } else {
      // Safe fallback / dev preview when API key has not yet been pasted
      if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
        console.log('[Analytics Preview]', eventName, payload);
      }
    }
  }

  // Unified global namespace for external triggers
  window.portfolioAnalytics = {
    capture: captureEvent,
    logEvent: function (category, action, label, extra) {
      captureEvent(action, Object.assign({ category: category, label: label }, extra || {}));
    }
  };

  // ==========================================
  // 1. SECTION DWELL TIME & SCROLL TRACKING
  // ==========================================
  let activeSection = 'home';
  let activeSectionStartTime = Date.now();
  let isTabActive = !document.hidden;

  function flushActiveSectionDwell() {
    if (!activeSection || !isTabActive) return;
    const now = Date.now();
    const elapsedSeconds = Math.round((now - activeSectionStartTime) / 1000);
    if (elapsedSeconds >= 2) {
      captureEvent('section_dwell_time', {
        section: activeSection,
        dwell_seconds: elapsedSeconds
      });
    }
    activeSectionStartTime = now;
  }

  // Pause dwell timer when recruiter changes browser tab
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      flushActiveSectionDwell();
      isTabActive = false;
    } else {
      isTabActive = true;
      activeSectionStartTime = Date.now();
    }
  });

  // Track active section with IntersectionObserver
  const trackedSections = document.querySelectorAll('section[id]');
  if ('IntersectionObserver' in window && trackedSections.length > 0) {
    const sectionObserver = new IntersectionObserver(
      function (entries) {
        let maxVisibleRatio = 0;
        let mostVisibleSection = null;

        entries.forEach(function (entry) {
          if (entry.isIntersecting && entry.intersectionRatio > maxVisibleRatio) {
            maxVisibleRatio = entry.intersectionRatio;
            mostVisibleSection = entry.target.getAttribute('id');
          }
        });

        if (mostVisibleSection && mostVisibleSection !== activeSection) {
          flushActiveSectionDwell();
          activeSection = mostVisibleSection;
          activeSectionStartTime = Date.now();
          captureEvent('section_view', { section: mostVisibleSection });
        }
      },
      {
        threshold: [0.25, 0.5, 0.75]
      }
    );

    trackedSections.forEach(function (sec) {
      sectionObserver.observe(sec);
    });
  }

  // Send pending dwell time when navigating away
  window.addEventListener('beforeunload', flushActiveSectionDwell);

  // Periodic flush every 15s to capture dwell time even during long reads
  setInterval(flushActiveSectionDwell, 15000);

  // ==========================================
  // 2. SCROLL DEPTH MILESTONES (25%, 50%, 75%, 100%)
  // ==========================================
  const scrollMilestones = { 25: false, 50: false, 75: false, 100: false };

  window.addEventListener(
    'scroll',
    function () {
      const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
      const docHeight = document.documentElement.scrollHeight - document.documentElement.clientHeight;
      if (docHeight <= 0) return;

      const scrollPercent = Math.round((scrollTop / docHeight) * 100);

      [25, 50, 75, 100].forEach(function (milestone) {
        if (scrollPercent >= milestone && !scrollMilestones[milestone]) {
          scrollMilestones[milestone] = true;
          captureEvent('scroll_depth', { depth_percent: milestone });
        }
      });
    },
    { passive: true }
  );

  // ==========================================
  // 3. HIGH-INTENT CLICK DELEGATION
  // ==========================================
  document.addEventListener('click', function (e) {
    // A. Resume downloads
    const resumeLink = e.target.closest('a[download], a[href*="Profile.pdf"], a[href*="Resume"]');
    if (resumeLink) {
      captureEvent('resume_download', {
        href: resumeLink.getAttribute('href') || 'Resume PDF',
        button_text: resumeLink.innerText.trim()
      });
      return;
    }

    // B. Envestnet Awards and Certifications inspection
    const awardTrigger = e.target.closest('[data-award-inspect], .award-card, .certifications__card');
    if (awardTrigger) {
      const title =
        awardTrigger.getAttribute('data-award-inspect') ||
        awardTrigger.querySelector('.award-card__title, .certifications__title')?.innerText.trim() ||
        awardTrigger.innerText.trim();
      captureEvent('award_view', {
        award_name: title,
        context: awardTrigger.classList.contains('award-card') ? 'envestnet_experience' : 'certifications_carousel'
      });
      return;
    }

    // C. Project links (GitHub repos, live demos, IEEE papers)
    const projectBtn = e.target.closest('.portfolio__button, a[href*="github.com"], a[href*="npmjs.com"], a[href*="ieeexplore"]');
    if (projectBtn) {
      const href = projectBtn.getAttribute('href') || '';
      const text = projectBtn.innerText.trim();
      const parentSlide = projectBtn.closest('.portfolio__content');
      const projectTitle = parentSlide ? parentSlide.querySelector('.portfolio__title')?.innerText.trim() : 'Project Showcase';
      captureEvent('project_click', {
        project_title: projectTitle,
        action_text: text,
        destination_url: href
      });
      return;
    }

    // D. Skills Accordion Expansions
    const skillsHeader = e.target.closest('.skills__header');
    if (skillsHeader) {
      const title = skillsHeader.querySelector('.skills__title')?.innerText.trim() || 'Skill Category';
      captureEvent('skills_category_toggle', { category: title });
      return;
    }

    // E. Contact form triggers
    const contactBtn = e.target.closest('a[href="#contact"]');
    if (contactBtn) {
      captureEvent('contact_button_click', { label: contactBtn.innerText.trim() });
      return;
    }

    // F. Social links (LinkedIn, GitHub, LeetCode)
    const socialLink = e.target.closest('.home__social-icon, .footer__social');
    if (socialLink) {
      const platform = socialLink.getAttribute('aria-label') || socialLink.getAttribute('href') || 'Social Link';
      captureEvent('social_profile_click', { platform: platform, url: socialLink.getAttribute('href') });
      return;
    }
  });

  // Track Contact Form Submission
  const contactForm = document.getElementById('contact-form');
  if (contactForm) {
    contactForm.addEventListener('submit', function () {
      captureEvent('contact_form_submitted', {
        timestamp: new Date().toISOString()
      });
    });
  }
})();
