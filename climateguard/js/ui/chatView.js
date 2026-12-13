/**
 * ClimateGuard AI Chatbot UI
 * Renders inline inside the Dashboard (prime section below Hero + Map)
 * and as a floating assistant drawer on other tabs, sharing one conversation.
 */
(function (global) {
  'use strict';

  const CG = (global.ClimateGuard = global.ClimateGuard || {});

  const QUICK_PROMPTS = [
    'How is the air quality right now?',
    'Can I jog outside today?',
    'Is Pokhara good next week?',
    'Is Mustang good in October?',
    '30-year warming trend here?',
    'Difference between weather and climate?'
  ];

  let isOpen = false;
  let showSettings = false;
  let isSending = false;
  let messages = [
    {
      role: 'bot',
      title: 'Hi, I am ClimateGuard AI',
      summary:
        'Ask me about live weather, air quality, hydration & outdoor safety, vacation suitability for any dates, or 30-year climate trends—in Nepal or anywhere worldwide.',
      bullets: [
        'Works instantly using live Open-Meteo telemetry (no API key needed).',
        'Try asking about a specific city, e.g. "Is Pokhara good in November?" or "Weather in Tokyo".'
      ],
      sourceLabel: 'ClimateGuard Assistant'
    }
  ];

  function renderMessagesHtml() {
    return messages
      .map((m, idx) => {
        if (m.role === 'user') {
          return `
            <div class="chat-msg chat-msg-user">
              <div class="chat-bubble chat-bubble-user">${CG.utils.escapeHtml(m.text)}</div>
            </div>
          `;
        }

        const bodyHtml = m.llmText
          ? `<div style="white-space:pre-wrap; font-size:0.9rem;">${CG.utils.escapeHtml(m.llmText)}</div>`
          : `
            ${m.title ? `<div class="chat-bot-title">${CG.utils.escapeHtml(m.title)}</div>` : ''}
            ${m.summary ? `<p class="chat-bot-summary">${CG.utils.escapeHtml(m.summary)}</p>` : ''}
            ${
              m.bullets && m.bullets.length
                ? `<ul class="chat-bot-list">${m.bullets.map((b) => `<li>${CG.utils.escapeHtml(b)}</li>`).join('')}</ul>`
                : ''
            }
          `;

        const actionButtons = [];
        if (m.actionTab) {
          actionButtons.push(
            `<button type="button" class="chip" data-chat-tab="${CG.utils.escapeHtml(m.actionTab.tab)}">${CG.utils.escapeHtml(m.actionTab.label)}</button>`
          );
        }
        if (
          m.resolvedLocation &&
          CG.utils.locationKey(m.resolvedLocation) !== CG.utils.locationKey(CG.state.location)
        ) {
          actionButtons.push(
            `<button type="button" class="chip" data-chat-loc-idx="${idx}">View ${CG.utils.escapeHtml(m.resolvedLocation.name)} on Dashboard</button>`
          );
        }

        return `
          <div class="chat-msg chat-msg-bot">
            <div class="chat-bubble chat-bubble-bot">
              ${bodyHtml}
              ${
                actionButtons.length
                  ? `<div style="display:flex; gap:0.4rem; flex-wrap:wrap; margin-top:0.55rem;">${actionButtons.join('')}</div>`
                  : ''
              }
              <div class="chat-source">${CG.utils.escapeHtml(m.sourceLabel || 'Live Data')}</div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderSharedInner(prefix, showCloseBtn) {
    const savedKey = CG.chatEngine.getSavedApiKey();
    return `
      <header class="chat-header">
        <div>
          <strong style="font-size:1.02rem;">💬 ClimateGuard AI Assistant</strong>
          <div class="chat-header-sub">
            Context: ${CG.utils.escapeHtml(CG.state.location.name)} &middot; ${savedKey ? 'Gemini + Live APIs' : 'Built-in Live Engine (No API Key Needed)'}
          </div>
        </div>
        <div style="display:flex; gap:0.4rem; align-items:center;">
          <button type="button" class="chip" data-chat-settings="${prefix}" title="Optional Gemini API Key">AI Key</button>
          <button type="button" class="chip" data-chat-clear="${prefix}" title="Clear conversation">Clear</button>
          ${showCloseBtn ? `<button type="button" class="icon-btn-outline" data-chat-close="1" style="width:28px; height:28px;" aria-label="Close chat">✕</button>` : ''}
        </div>
      </header>

      ${
        showSettings
          ? `
        <div class="chat-settings-box">
          <label class="form-label" for="${prefix}GeminiKeyInput">Optional Gemini API Key (for conversational phrasing)</label>
          <div style="display:flex; gap:0.45rem;">
            <input type="password" id="${prefix}GeminiKeyInput" class="form-input" placeholder="Leave blank to use built-in engine" value="${CG.utils.escapeHtml(savedKey)}" />
            <button type="button" class="btn btn-primary" data-chat-savekey="${prefix}" style="padding:0.45rem 0.85rem;">Save</button>
          </div>
          <small style="color:var(--text-muted); font-size:0.75rem;">Stored locally in your browser only. Works fully without any key.</small>
        </div>
      `
          : ''
      }

      <div id="${prefix}MessageList" class="chat-messages">
        ${renderMessagesHtml()}
        ${
          isSending
            ? `<div class="chat-msg chat-msg-bot"><div class="chat-bubble chat-bubble-bot">Querying live climate &amp; weather data...</div></div>`
            : ''
        }
      </div>

      <div class="chat-quick-row">
        ${QUICK_PROMPTS.map(
          (p) => `<button type="button" class="chip chat-prompt-chip" data-prompt="${CG.utils.escapeHtml(p)}">${CG.utils.escapeHtml(p)}</button>`
        ).join('')}
      </div>

      <form class="chat-input-bar" data-chat-form="${prefix}">
        <input
          type="text"
          id="${prefix}QueryInput"
          class="form-input"
          placeholder="Ask any weather, air quality, health, trip, or climate question..."
          autocomplete="off"
          ${isSending ? 'disabled' : ''}
        />
        <button type="submit" class="btn btn-primary" ${isSending ? 'disabled' : ''}>Ask AI</button>
      </form>
    `;
  }

  function bindContainerEvents(rootEl, prefix) {
    if (!rootEl) return;

    rootEl.querySelector(`[data-chat-settings="${prefix}"]`)?.addEventListener('click', () => {
      showSettings = !showSettings;
      CG.chatView.render();
    });

    rootEl.querySelector(`[data-chat-clear="${prefix}"]`)?.addEventListener('click', () => {
      messages = messages.slice(0, 1);
      CG.chatView.render();
    });

    rootEl.querySelector('[data-chat-close]')?.addEventListener('click', () => CG.chatView.toggle(false));

    rootEl.querySelector(`[data-chat-savekey="${prefix}"]`)?.addEventListener('click', () => {
      const val = document.getElementById(`${prefix}GeminiKeyInput`)?.value || '';
      CG.chatEngine.setSavedApiKey(val);
      showSettings = false;
      CG.chatView.render();
    });

    rootEl.querySelector(`[data-chat-form="${prefix}"]`)?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById(`${prefix}QueryInput`);
      if (input && input.value.trim()) {
        const val = input.value;
        input.value = '';
        CG.chatView.submitQuery(val);
      }
    });

    rootEl.querySelectorAll('.chat-prompt-chip').forEach((btn) => {
      btn.addEventListener('click', () => CG.chatView.submitQuery(btn.dataset.prompt));
    });

    rootEl.querySelectorAll('[data-chat-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        CG.switchTab(btn.dataset.chatTab);
        if (window.innerWidth < 768) CG.chatView.toggle(false);
      });
    });

    rootEl.querySelectorAll('[data-chat-loc-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const msg = messages[Number(btn.dataset.chatLocIdx)];
        if (msg && msg.resolvedLocation) {
          CG.selectLocation(msg.resolvedLocation);
          CG.switchTab('dashboard');
        }
      });
    });
  }

  CG.chatView = {
    init() {
      this.render();
    },

    toggle(forceState) {
      if (CG.state.activeTab === 'dashboard' && document.getElementById('dashboardInlineChat')) {
        const inlineEl = document.getElementById('dashboardInlineChat');
        inlineEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => document.getElementById('inlineChatQueryInput')?.focus(), 200);
        return;
      }
      isOpen = typeof forceState === 'boolean' ? forceState : !isOpen;
      this.render();
      if (isOpen) {
        setTimeout(() => document.getElementById('floatChatQueryInput')?.focus(), 60);
      }
    },

    async submitQuery(rawText) {
      const text = (rawText || '').trim();
      if (!text || isSending) return;

      messages.push({ role: 'user', text });
      isSending = true;
      this.render();
      this._scrollToBottom();

      try {
        const reply = await CG.chatEngine.answerQuery(text);
        messages.push({ role: 'bot', ...reply });
      } catch (err) {
        messages.push({
          role: 'bot',
          title: 'Could not complete query',
          summary: err.message || 'Unable to reach live weather services right now.',
          bullets: ['Check your internet connection or try specifying a city name like "Kathmandu" or "London".'],
          sourceLabel: 'Error'
        });
      } finally {
        isSending = false;
        this.render();
        this._scrollToBottom();
      }
    },

    _scrollToBottom() {
      ['inlineChatMessageList', 'floatChatMessageList'].forEach((id) => {
        const list = document.getElementById(id);
        if (list) list.scrollTop = list.scrollHeight;
      });
    },

    renderInline() {
      const mount = document.getElementById('dashboardInlineChat');
      if (!mount) return;

      const draft = document.getElementById('inlineChatQueryInput')?.value || '';
      mount.innerHTML = `<article class="chat-inline-card">${renderSharedInner('inlineChat', false)}</article>`;
      bindContainerEvents(mount, 'inlineChat');

      const inputAfter = document.getElementById('inlineChatQueryInput');
      if (inputAfter && draft) inputAfter.value = draft;
      const list = document.getElementById('inlineChatMessageList');
      if (list) list.scrollTop = list.scrollHeight;
    },

    render() {
      // 1. Update inline dashboard chat if mounted
      this.renderInline();

      // 2. Render floating widget (shown on non-dashboard tabs so dashboard doesn't duplicate chat)
      let root = document.getElementById('climateChatWidget');
      if (!root) {
        root = document.createElement('div');
        root.id = 'climateChatWidget';
        document.body.appendChild(root);
      }

      const hideFloatingOnDashboard = CG.state.activeTab === 'dashboard';
      if (hideFloatingOnDashboard) {
        root.innerHTML = '';
        return;
      }

      const draftInput = document.getElementById('floatChatQueryInput')?.value || '';

      root.innerHTML = `
        <button type="button" id="chatFabBtn" class="chat-fab" aria-expanded="${isOpen}" aria-label="Open ClimateGuard AI Assistant">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          <span>${isOpen ? 'Close AI' : 'Ask ClimateGuard AI'}</span>
        </button>

        <section class="chat-panel ${isOpen ? '' : 'hidden'}" role="dialog" aria-label="ClimateGuard AI Chatbot">
          ${renderSharedInner('floatChat', true)}
        </section>
      `;

      document.getElementById('chatFabBtn')?.addEventListener('click', () => this.toggle());
      bindContainerEvents(root, 'floatChat');

      const inputAfter = document.getElementById('floatChatQueryInput');
      if (inputAfter && draftInput) inputAfter.value = draftInput;
      this._scrollToBottom();
    }
  };
})(window);
