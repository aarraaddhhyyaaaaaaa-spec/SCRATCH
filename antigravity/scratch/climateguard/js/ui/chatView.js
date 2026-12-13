/**
 * ClimateGuard AI Chatbot Drawer UI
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
          ? `<div style="white-space:pre-wrap; font-size:0.86rem;">${CG.utils.escapeHtml(m.llmText)}</div>`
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

  CG.chatView = {
    init() {
      this.render();
    },

    toggle(forceState) {
      isOpen = typeof forceState === 'boolean' ? forceState : !isOpen;
      this.render();
      if (isOpen) {
        setTimeout(() => document.getElementById('chatQueryInput')?.focus(), 60);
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
      const list = document.getElementById('chatMessageList');
      if (list) list.scrollTop = list.scrollHeight;
    },

    render() {
      let root = document.getElementById('climateChatWidget');
      if (!root) {
        root = document.createElement('div');
        root.id = 'climateChatWidget';
        document.body.appendChild(root);
      }

      const savedKey = CG.chatEngine.getSavedApiKey();
      const draftInput = document.getElementById('chatQueryInput')?.value || '';

      root.innerHTML = `
        <button type="button" id="chatFabBtn" class="chat-fab" aria-expanded="${isOpen}" aria-label="Open ClimateGuard AI Assistant">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          <span>${isOpen ? 'Close AI' : 'Ask ClimateGuard AI'}</span>
        </button>

        <section class="chat-panel ${isOpen ? '' : 'hidden'}" role="dialog" aria-label="ClimateGuard AI Chatbot">
          <header class="chat-header">
            <div>
              <strong>ClimateGuard AI</strong>
              <div class="chat-header-sub">
                Context: ${CG.utils.escapeHtml(CG.state.location.name)} &middot; ${savedKey ? 'Gemini + Live APIs' : 'Built-in Live Engine'}
              </div>
            </div>
            <div style="display:flex; gap:0.35rem; align-items:center;">
              <button type="button" id="chatSettingsBtn" class="chip" title="Optional Gemini API Key">AI Key</button>
              <button type="button" id="chatClearBtn" class="chip" title="Clear conversation">Clear</button>
              <button type="button" id="chatCloseBtn" class="icon-btn-outline" style="width:28px; height:28px;" aria-label="Close chat">✕</button>
            </div>
          </header>

          ${
            showSettings
              ? `
            <div class="chat-settings-box">
              <label class="form-label" for="chatGeminiKeyInput">Optional Gemini API Key (for natural LLM phrasing)</label>
              <div style="display:flex; gap:0.4rem;">
                <input type="password" id="chatGeminiKeyInput" class="form-input" placeholder="Leave blank to use built-in engine" value="${CG.utils.escapeHtml(savedKey)}" />
                <button type="button" id="chatSaveKeyBtn" class="btn btn-primary" style="padding:0.4rem 0.7rem;">Save</button>
              </div>
              <small style="color:var(--text-muted); font-size:0.73rem;">Stored locally in your browser only. ClimateGuard AI works fully without any key.</small>
            </div>
          `
              : ''
          }

          <div id="chatMessageList" class="chat-messages">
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

          <form id="chatInputForm" class="chat-input-bar">
            <input
              type="text"
              id="chatQueryInput"
              class="form-input"
              placeholder="Ask about weather, health, trips, or climate..."
              autocomplete="off"
              ${isSending ? 'disabled' : ''}
            />
            <button type="submit" class="btn btn-primary" ${isSending ? 'disabled' : ''}>Send</button>
          </form>
        </section>
      `;

      this._bindEvents();
      const inputAfter = document.getElementById('chatQueryInput');
      if (inputAfter && draftInput) inputAfter.value = draftInput;
      this._scrollToBottom();
    },

    _bindEvents() {
      document.getElementById('chatFabBtn')?.addEventListener('click', () => this.toggle());
      document.getElementById('chatCloseBtn')?.addEventListener('click', () => this.toggle(false));
      document.getElementById('chatSettingsBtn')?.addEventListener('click', () => {
        showSettings = !showSettings;
        this.render();
      });
      document.getElementById('chatClearBtn')?.addEventListener('click', () => {
        messages = messages.slice(0, 1);
        this.render();
      });
      document.getElementById('chatSaveKeyBtn')?.addEventListener('click', () => {
        const val = document.getElementById('chatGeminiKeyInput')?.value || '';
        CG.chatEngine.setSavedApiKey(val);
        showSettings = false;
        this.render();
      });

      document.getElementById('chatInputForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById('chatQueryInput');
        if (input && input.value.trim()) {
          const val = input.value;
          input.value = '';
          this.submitQuery(val);
        }
      });

      document.querySelectorAll('.chat-prompt-chip').forEach((btn) => {
        btn.addEventListener('click', () => this.submitQuery(btn.dataset.prompt));
      });

      document.querySelectorAll('[data-chat-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          CG.switchTab(btn.dataset.chatTab);
          if (window.innerWidth < 768) this.toggle(false);
        });
      });

      document.querySelectorAll('[data-chat-loc-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const msg = messages[Number(btn.dataset.chatLocIdx)];
          if (msg && msg.resolvedLocation) {
            CG.selectLocation(msg.resolvedLocation);
            CG.switchTab('dashboard');
          }
        });
      });
    }
  };
})(window);
