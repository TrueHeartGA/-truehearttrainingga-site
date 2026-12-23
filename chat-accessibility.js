/*
 * True Heart Training GA — Jotform chat accessibility wrapper
 * Dec 23, 2026
 *
 * Why this exists: the Jotform embed's minimized avatar is a plain <div>
 * (not keyboard-focusable, accessible name only "agent"), and while the
 * chat is closed its iframe controls stay in the tab order invisibly.
 * The chat UI itself lives in a cross-origin iframe (#form-agent-helper)
 * that site code cannot modify, so this wrapper fixes everything that is
 * reachable from the parent page:
 *
 *  1. A real <button> launcher ("Chat with True Heart Assistant") that
 *     opens/closes the chat by clicking Jotform's avatar element.
 *     Jotform's own avatar + greeting tooltip are hidden (CSS in
 *     style.css) so there is exactly one launcher, with a proper name.
 *  2. While closed, the chat panel is `inert` + aria-hidden and the
 *     iframe is removed from the tab order — no invisible tab stops.
 *  3. aria-expanded on the launcher stays in sync with Jotform's own
 *     open/closed state (.embedded-agent-container.opened), including
 *     when the visitor closes via Jotform's in-chat Close button.
 *  4. Closing returns focus to the launcher instead of leaving it on
 *     the hidden iframe/Close button.
 *  5. Escape closes the chat when focus is in the parent page.
 *     (Known limit: keystrokes inside the cross-origin iframe never
 *     reach this page, so Escape while typing in the chat cannot be
 *     intercepted site-side. The in-chat "Close chatbot" button and,
 *     on wider screens, the visible "Close chat" launcher remain
 *     keyboard-reachable. This needs a Jotform-side fix.)
 *
 * If the embed never loads (blocked/offline), no launcher is shown and
 * the page remains fully usable; phone/email contact stays available.
 */
(function () {
  'use strict';

  var AVATAR_SELECTOR = '.ai-agent-chat-avatar';
  var CONTAINER_SELECTOR = '.embedded-agent-container';
  var PANEL_SELECTOR = '.ai-agent-chat-animation-container';
  var IFRAME_SELECTOR = '#form-agent-helper';

  var launcher = null;
  var avatar = null;
  var container = null;
  var panel = null;
  var iframe = null;
  var isOpen = false;
  var focusWasInChat = false;
  var ready = false;
  var desiredOpen = null; // null = no pending toggle request
  var retryTimer = null;

  function buildLauncher() {
    launcher = document.createElement('button');
    launcher.type = 'button';
    launcher.id = 'th-chat-launcher';
    launcher.className = 'th-chat-launcher';
    launcher.textContent = 'Chat with True Heart Assistant';
    launcher.setAttribute('aria-expanded', 'false');
    launcher.setAttribute('aria-haspopup', 'dialog');
    launcher.hidden = true; // shown only once the embed is ready
    launcher.addEventListener('click', requestToggle);
    document.body.appendChild(launcher);
  }

  // The avatar's click handler is not live until Jotform finishes
  // loading, so an early click can be swallowed. Keep requesting the
  // desired state until Jotform's own state matches (max ~10 seconds).
  function requestToggle() {
    desiredOpen = !isOpen;
    attemptToggle(0);
  }
  function attemptToggle(tries) {
    if (desiredOpen === null || desiredOpen === isOpen) {
      desiredOpen = null;
      return;
    }
    if (avatar) avatar.click();
    if (tries < 12) {
      window.clearTimeout(retryTimer);
      retryTimer = window.setTimeout(function () { attemptToggle(tries + 1); }, 800);
    } else {
      desiredOpen = null;
    }
  }

  function positionLauncher() {
    if (!launcher) return;
    launcher.style.right = '';
    launcher.classList.remove('th-chat-launcher--hidden-open');
    if (!isOpen || !panel) return;
    var rect = panel.getBoundingClientRect();
    // On wide screens keep the (now "Close chat") launcher visible to the
    // left of the panel so it stays keyboard- and mouse-reachable without
    // covering the chat. On narrow screens the panel fills the width, so
    // hide the launcher while open; the in-chat Close button is used and
    // focus returns here on close.
    if (rect.width > 0 && rect.left > 280) {
      launcher.style.right = (window.innerWidth - rect.left + 16) + 'px';
    } else {
      launcher.classList.add('th-chat-launcher--hidden-open');
    }
  }

  function syncState() {
    if (!container || !panel || !iframe) return;
    var nowOpen = container.classList.contains('opened');
    var changed = nowOpen !== isOpen;
    isOpen = nowOpen;

    if (isOpen) {
      panel.removeAttribute('inert');
      panel.removeAttribute('aria-hidden');
      iframe.removeAttribute('tabindex');
    } else {
      panel.setAttribute('inert', '');
      panel.setAttribute('aria-hidden', 'true');
      iframe.setAttribute('tabindex', '-1');
    }

    if (launcher) {
      launcher.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      launcher.textContent = isOpen
        ? 'Close chat'
        : 'Chat with True Heart Assistant';
      if (isOpen) {
        launcher.setAttribute('aria-label', 'Close chat with True Heart Assistant');
      } else {
        launcher.removeAttribute('aria-label');
      }
    }
    if (desiredOpen !== null && desiredOpen === isOpen) {
      desiredOpen = null;
      window.clearTimeout(retryTimer);
    }
    positionLauncher();
    if (changed && isOpen) {
      // Panel animates in; re-check launcher placement once it settles
      // so it is not left hidden/overlapping by an early measurement.
      [150, 400, 800, 1400].forEach(function (ms) {
        window.setTimeout(positionLauncher, ms);
      });
    }

    if (changed && !isOpen && focusWasInChat) {
      // Jotform leaves focus on the hidden iframe/Close button; bring it
      // back to the launcher so keyboard users are not stranded.
      focusWasInChat = false;
      if (launcher) launcher.focus();
    }
    if (changed && isOpen) {
      // Focus normally moves into the chat input by Jotform itself.
      focusWasInChat = true;
    }
  }

  function init() {
    avatar = document.querySelector(AVATAR_SELECTOR);
    container = document.querySelector(CONTAINER_SELECTOR);
    panel = document.querySelector(PANEL_SELECTOR);
    iframe = document.querySelector(IFRAME_SELECTOR);
    if (!avatar || !container || !panel || !iframe) return false;

    // Name the frame/panel for assistive tech (Jotform ships the generic
    // title "Embedded Agent").
    iframe.title = 'True Heart Assistant chat';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'True Heart Assistant chat');

    // Keep the launcher after the embed in DOM/tab order so Tabbing out
    // of the chat reaches "Close chat" next.
    var root = container.closest('[id^="JotformAgent-"]') || container;
    if (root.parentNode === document.body && launcher.parentNode === document.body) {
      document.body.insertBefore(launcher, root.nextSibling);
    }

    var observer = new MutationObserver(syncState);
    observer.observe(container, { attributes: true, attributeFilter: ['class'] });
    observer.observe(panel, { attributes: true, attributeFilter: ['class'] });

    document.addEventListener('focusin', function (event) {
      if (event.target === iframe) focusWasInChat = true;
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && isOpen) {
        event.preventDefault();
        requestToggle(); // focus returns via syncState
      }
    });
    window.addEventListener('resize', positionLauncher);

    launcher.hidden = false;
    ready = true;
    syncState();
    return true;
  }

  // The Dun & Bradstreet badge script injects an untitled iframe; the
  // footer already has a text link to the same profile, so name the
  // frame and take it out of the tab order.
  function fixBadgeIframe() {
    document.querySelectorAll('iframe').forEach(function (frame) {
      var src = frame.getAttribute('src') || '';
      if (frame.id === 'Iframe1' || src.indexOf('dunsregistered') !== -1) {
        if (!frame.title) frame.title = 'Dun & Bradstreet business profile badge';
        frame.setAttribute('tabindex', '-1');
        frame.setAttribute('aria-hidden', 'true');
      }
    });
  }
  fixBadgeIframe();
  new MutationObserver(fixBadgeIframe).observe(document.body, {
    childList: true, subtree: true
  });

  buildLauncher();

  if (!init()) {
    // Embed script loads async; watch for it, but do not wait forever.
    var watcher = new MutationObserver(function () {
      if (init()) watcher.disconnect();
    });
    watcher.observe(document.body, { childList: true, subtree: true });
    window.setTimeout(function () {
      watcher.disconnect();
      if (!ready && launcher) launcher.remove();
    }, 30000);
  }
})();
