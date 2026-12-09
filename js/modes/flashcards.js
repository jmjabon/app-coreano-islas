import { speakKorean } from '../audio.js';
import { escapeHtml, ALL_ISLANDS } from '../app.js';

export function renderFlashcardsMode(ctx) {
  const {
    container,
    deck,
    prefs,
    updatePrefs,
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
  let isFlipped = false;
  let correctCount = 0;
  let answeredCount = 0;
  const failedItems = [];

  function renderView() {
    const item = deck[index];
    const flagged = isFlagged(item.id);
    const islandObj = ALL_ISLANDS.find((i) => i.id === item.island);
    const progressPct = Math.round(((index + 1) / deck.length) * 100);

    const hideEsOnFront = Boolean(prefs.blindEs) && !isFlipped;
    const hideKoOnFront = Boolean(prefs.blindKo) && !isFlipped;

    container.innerHTML = `
      <div class="animate-view space-y-4">
        <!-- Barra Superior -->
        <div class="flex items-center justify-between gap-2">
          <button id="fc-abort-btn" type="button"
            class="tap-scale p-2.5 rounded-xl bg-white card-shadow border border-slate-200 text-slate-600">
            <i data-lucide="x" class="w-5 h-5 pointer-events-none"></i>
          </button>

          <div class="flex-1 mx-2">
            <div class="flex justify-between text-[11px] font-extrabold text-slate-500 mb-1">
              <span>Flashcards Activas</span>
              <span>${index + 1} / ${deck.length}</span>
            </div>
            <div class="h-2 bg-slate-200 rounded-full overflow-hidden">
              <div class="h-full bg-indigo-600 transition-all duration-300" style="width: ${progressPct}%"></div>
            </div>
          </div>

          <button id="fc-skip-btn" type="button"
            class="tap-scale px-3 py-2 rounded-xl bg-white card-shadow border border-slate-200 text-xs font-extrabold text-slate-600 flex items-center gap-1"
            title="Saltar tarjeta">
            <span>⏭️</span>
            <span class="hidden sm:inline">Saltar</span>
          </button>
        </div>

        <!-- Doble Modo Ciego (blindEs / blindKo) -->
        <div class="bg-white rounded-2xl p-2.5 card-shadow border border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
          <span class="text-[11px] font-extrabold text-slate-400 uppercase px-2">Modo Ciego:</span>
          <div class="flex items-center gap-2">
            <button id="toggle-blind-ko" type="button"
              class="tap-scale px-3 py-1.5 rounded-xl text-xs font-extrabold border transition ${
                prefs.blindKo
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }">
              🙈 Ocultar Coreano
            </button>

            <button id="toggle-blind-es" type="button"
              class="tap-scale px-3 py-1.5 rounded-xl text-xs font-extrabold border transition ${
                prefs.blindEs
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }">
              🙈 Ocultar Español
            </button>
          </div>
        </div>

        <!-- Tarjeta Interactiva -->
        <div id="fc-card-surface"
          class="bg-white rounded-3xl p-6 sm:p-8 card-shadow border-2 ${
            isFlipped ? 'border-indigo-200' : 'border-slate-200/80'
          } min-h-[290px] flex flex-col justify-between cursor-pointer select-none">

          <div class="flex items-center justify-between gap-2">
            <span class="px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-extrabold">
              ${islandObj ? `${islandObj.icon} ${escapeHtml(islandObj.name)}` : escapeHtml(item.island)}
            </span>

            <div class="flex items-center gap-2">
              <button id="fc-audio-btn" type="button"
                class="tap-scale p-2.5 rounded-xl bg-indigo-50 text-indigo-600">
                <i data-lucide="volume-2" class="w-5 h-5 pointer-events-none"></i>
              </button>

              <button id="fc-flag-btn" type="button"
                class="tap-scale p-2.5 rounded-xl border text-xs font-bold ${
                  flagged
                    ? 'bg-amber-100 border-amber-300 text-amber-800'
                    : 'bg-slate-50 border-slate-200 text-slate-400'
                }">
                📌
              </button>
            </div>
          </div>

          <!-- Contenido Central -->
          <div class="my-auto py-6 text-center space-y-3">
            ${
              hideKoOnFront
                ? `<div class="py-4 space-y-2">
                    <div class="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                      <i data-lucide="ear" class="w-7 h-7 pointer-events-none"></i>
                    </div>
                    <div class="text-sm font-extrabold text-slate-500">Coreano oculto · Escucha o toca para revelar</div>
                  </div>`
                : `<div class="space-y-2">
                    <div class="text-3xl sm:text-4xl font-extrabold text-slate-900 leading-snug">
                      ${escapeHtml(item.ko)}
                    </div>
                    ${
                      prefs.showPron && item.pron
                        ? `<div class="text-xs font-extrabold text-emerald-600">[${escapeHtml(item.pron)}]</div>`
                        : ''
                    }
                    ${
                      prefs.showRomaji
                        ? `<div class="text-sm font-semibold text-indigo-600">${escapeHtml(item.rom)}</div>`
                        : ''
                    }
                  </div>`
            }

            <div class="border-t border-slate-100 pt-4">
              ${
                hideEsOnFront
                  ? `<div class="text-sm font-bold text-slate-400 italic">Traducción oculta · Toca la tarjeta para ver</div>`
                  : `<div class="text-lg sm:text-xl font-extrabold text-slate-800">${escapeHtml(item.es)}</div>`
              }
            </div>
          </div>

          <div class="text-center text-[11px] font-bold text-slate-400">
            ${isFlipped ? 'Evalúa tu recuerdo abajo' : 'Toca la tarjeta para girar / revelar'}
          </div>
        </div>

        <!-- Botones de Evaluación SRS -->
        ${
          !isFlipped
            ? `<button id="fc-reveal-btn" type="button"
                class="tap-scale w-full py-4 rounded-2xl bg-indigo-600 text-white font-extrabold text-sm">
                Mostrar Respuesta
              </button>`
            : `<div class="grid grid-cols-2 gap-3">
                <button id="fc-fail-btn" type="button"
                  class="tap-scale py-4 rounded-2xl bg-rose-50 border-2 border-rose-200 text-rose-700 font-extrabold text-sm flex items-center justify-center gap-2">
                  <span>❌</span>
                  <span>Repasar (+2)</span>
                </button>

                <button id="fc-pass-btn" type="button"
                  class="tap-scale py-4 rounded-2xl bg-emerald-600 text-white font-extrabold text-sm flex items-center justify-center gap-2">
                  <span>✅</span>
                  <span>Dominada</span>
                </button>
              </div>`
        }
      </div>
    `;

    window.lucide?.createIcons();

    document.getElementById('fc-abort-btn')?.addEventListener('click', onAbort);

    document.getElementById('fc-skip-btn')?.addEventListener('click', () => {
      moveNext();
    });

    document.getElementById('toggle-blind-ko')?.addEventListener('click', () => {
      updatePrefs({ blindKo: !prefs.blindKo });
      renderView();
    });

    document.getElementById('toggle-blind-es')?.addEventListener('click', () => {
      updatePrefs({ blindEs: !prefs.blindEs });
      renderView();
    });

    document.getElementById('fc-audio-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      speakKorean(item.ko);
    });

    document.getElementById('fc-flag-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      onToggleFlag(item.id);
      renderView();
    });

    document.getElementById('fc-card-surface')?.addEventListener('click', () => {
      isFlipped = !isFlipped;
      if (isFlipped) speakKorean(item.ko);
      renderView();
    });

    document.getElementById('fc-reveal-btn')?.addEventListener('click', () => {
      isFlipped = true;
      speakKorean(item.ko);
      renderView();
    });

    document.getElementById('fc-fail-btn')?.addEventListener('click', () => {
      answeredCount += 1;
      onRecordAttempt(item.id, false);
      failedItems.push(item);
      moveNext();
    });

    document.getElementById('fc-pass-btn')?.addEventListener('click', () => {
      answeredCount += 1;
      correctCount += 1;
      onRecordAttempt(item.id, true);
      moveNext();
    });
  }

  function moveNext() {
    if (index < deck.length - 1) {
      index += 1;
      isFlipped = false;
      renderView();
      speakKorean(deck[index].ko);
    } else {
      onComplete({
        title: 'Flashcards Completadas',
        subtitle: `Aciertos: ${correctCount} de ${answeredCount} evaluadas`,
        total: answeredCount,
        correct: correctCount,
        failedItems
      });
    }
  }

  registerRerender(renderView);
  renderView();
  speakKorean(deck[0].ko);
}