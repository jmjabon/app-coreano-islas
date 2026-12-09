import { speakKorean } from '../audio.js';
import { escapeHtml } from '../app.js';

function normalizeKoreanOrRomaji(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[?.!,~"'()\-_/]/g, '')
    .replace(/\s+/g, '')
    .trim();
}

export function renderDictationMode(ctx) {
  const {
    container,
    deck,
    prefs,
    onRecordAttempt,
    onToggleFlag,
    isFlagged,
    registerRerender,
    onAbort,
    onComplete
  } = ctx;

  if (!deck || deck.length === 0) {
    onAbort();
    return;
  }

  let index = 0;
  let correctCount = 0;
  let evaluatedCount = 0;
  const failedItems = [];

  let userInput = '';
  let status = 'typing'; // 'typing' | 'correct' | 'wrong'

  function renderView() {
    const item = deck[index];
    const flagged = isFlagged(item.id);
    const progressPct = Math.round(((index + 1) / deck.length) * 100);

    container.innerHTML = `
      <div class="animate-view space-y-4">
        <!-- Barra Superior -->
        <div class="flex items-center justify-between gap-2">
          <button id="dic-abort-btn" type="button"
            class="tap-scale p-2.5 rounded-xl bg-white card-shadow border border-slate-200 text-slate-600">
            <i data-lucide="x" class="w-5 h-5 pointer-events-none"></i>
          </button>

          <div class="flex-1 mx-2">
            <div class="flex justify-between text-[11px] font-extrabold text-slate-500 mb-1">
              <span>Dictado Auditivo</span>
              <span>${index + 1} / ${deck.length}</span>
            </div>
            <div class="h-2 bg-slate-200 rounded-full overflow-hidden">
              <div class="h-full bg-teal-600 transition-all duration-300" style="width: ${progressPct}%"></div>
            </div>
          </div>

          <button id="dic-skip-btn" type="button"
            class="tap-scale px-3 py-2 rounded-xl bg-white card-shadow border border-slate-200 text-xs font-extrabold text-slate-600 flex items-center gap-1"
            title="Saltar dictado">
            <span>⏭️</span>
            <span class="hidden sm:inline">Saltar</span>
          </button>
        </div>

        <!-- Tarjeta de Dictado -->
        <div class="bg-white rounded-3xl p-6 sm:p-8 card-shadow border border-slate-200/80 space-y-5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-extrabold uppercase tracking-wider text-teal-600">
              Escucha y escribe (Hangul o Romaji)
            </span>
            <button id="dic-flag-btn" type="button"
              class="tap-scale px-2.5 py-1 rounded-xl border text-xs font-bold ${
                flagged ? 'bg-amber-100 border-amber-300 text-amber-800' : 'bg-slate-50 border-slate-200 text-slate-400'
              }">
              📌
            </button>
          </div>

          <!-- Botones de Audio -->
          <div class="flex items-center justify-center gap-3 py-2">
            <button id="dic-play-normal" type="button"
              class="tap-scale px-6 py-4 rounded-2xl bg-teal-600 text-white font-extrabold text-sm flex items-center gap-2 shadow-xs">
              <i data-lucide="volume-2" class="w-5 h-5 pointer-events-none"></i>
              <span>Escuchar Frase</span>
            </button>

            <button id="dic-play-slow" type="button"
              class="tap-scale px-4 py-4 rounded-2xl bg-slate-100 text-slate-700 font-extrabold text-sm flex items-center gap-1.5">
              <span>🐢</span>
              <span>Lento</span>
            </button>
          </div>

          <!-- Campo de Entrada -->
          <form id="dic-form" class="space-y-3">
            <input id="dic-input" type="text" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false"
              value="${escapeHtml(userInput)}" ${status !== 'typing' ? 'disabled' : ''}
              placeholder="Escribe en 한국어 o romanización..."
              class="w-full px-4 py-3.5 rounded-2xl border-2 text-center font-extrabold text-lg outline-none transition ${
                status === 'correct'
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                  : status === 'wrong'
                  ? 'border-rose-500 bg-rose-50 text-rose-900'
                  : 'border-slate-200 bg-slate-50 text-slate-900 focus:border-teal-500 focus:bg-white'
              }" />

            ${
              status === 'typing'
                ? `<button type="submit"
                    class="tap-scale w-full py-4 rounded-2xl bg-teal-600 text-white font-extrabold text-sm">
                    Comprobar Dictado
                  </button>`
                : ''
            }
          </form>

          <!-- Resultado tras comprobar -->
          ${
            status !== 'typing'
              ? `<div class="p-4 rounded-2xl ${
                  status === 'correct' ? 'bg-emerald-50 text-emerald-900' : 'bg-rose-50 text-rose-900'
                } space-y-1.5 text-center">
                  <div class="font-extrabold text-sm">
                    ${status === 'correct' ? '✅ ¡Oído afilado!' : '❌ Respuesta correcta:'}
                  </div>
                  <div class="text-2xl font-extrabold text-slate-900">${escapeHtml(item.ko)}</div>
                  ${
                    prefs.showPron && item.pron
                      ? `<div class="text-xs font-extrabold text-emerald-700">[${escapeHtml(item.pron)}]</div>`
                      : ''
                  }
                  ${
                    prefs.showRomaji
                      ? `<div class="text-xs font-semibold text-indigo-700">${escapeHtml(item.rom)}</div>`
                      : ''
                  }
                  <div class="text-sm font-bold text-slate-700 pt-1">${escapeHtml(item.es)}</div>
                </div>`
              : ''
          }
        </div>

        ${
          status !== 'typing'
            ? `<button id="dic-next-btn" type="button"
                class="tap-scale w-full py-4 rounded-2xl bg-slate-900 text-white font-extrabold text-sm">
                ${index === deck.length - 1 ? 'Ver Resultados' : 'Siguiente Dictado'}
              </button>`
            : ''
        }
      </div>
    `;

    window.lucide?.createIcons();

    document.getElementById('dic-abort-btn')?.addEventListener('click', onAbort);

    document.getElementById('dic-skip-btn')?.addEventListener('click', () => {
      advanceNext();
    });

    document.getElementById('dic-flag-btn')?.addEventListener('click', () => {
      onToggleFlag(item.id);
      renderView();
    });

    document.getElementById('dic-play-normal')?.addEventListener('click', () => {
      speakKorean(item.ko, { rate: 0.92 });
    });

    document.getElementById('dic-play-slow')?.addEventListener('click', () => {
      speakKorean(item.ko, { rate: 0.65 });
    });

    const inputEl = document.getElementById('dic-input');
    inputEl?.addEventListener('input', (e) => {
      userInput = e.target.value;
    });

    document.getElementById('dic-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (status !== 'typing') return;

      const normUser = normalizeKoreanOrRomaji(userInput);
      if (!normUser) return;

      const accepted = [
        normalizeKoreanOrRomaji(item.ko),
        normalizeKoreanOrRomaji(item.rom),
        item.pron ? normalizeKoreanOrRomaji(item.pron) : ''
      ].filter(Boolean);

      const isOk = accepted.includes(normUser);

      evaluatedCount += 1;
      onRecordAttempt(item.id, isOk);

      if (isOk) {
        status = 'correct';
        correctCount += 1;
      } else {
        status = 'wrong';
        failedItems.push(item);
      }

      renderView();
    });

    document.getElementById('dic-next-btn')?.addEventListener('click', () => {
      advanceNext();
    });
  }

  function advanceNext() {
    if (index < deck.length - 1) {
      index += 1;
      userInput = '';
      status = 'typing';
      renderView();
      speakKorean(deck[index].ko);
    } else {
      onComplete({
        title: 'Dictado Auditivo Completado',
        subtitle: `Has acertado ${correctCount} de ${evaluatedCount} dictados`,
        total: evaluatedCount,
        correct: correctCount,
        failedItems
      });
    }
  }

  registerRerender(renderView);
  renderView();
  speakKorean(deck[0].ko);
}