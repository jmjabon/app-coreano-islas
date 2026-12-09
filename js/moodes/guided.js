import { speakKorean } from '../audio.js';
import { escapeHtml, ALL_ISLANDS } from '../app.js';

export function renderGuidedMode(ctx) {
  const { container, deck, prefs, onToggleFlag, isFlagged, registerRerender, onAbort, onComplete } = ctx;

  if (!deck || deck.length === 0) {
    onAbort();
    return;
  }

  let index = 0;

  function renderView() {
    const item = deck[index];
    const flagged = isFlagged(item.id);
    const islandObj = ALL_ISLANDS.find((i) => i.id === item.island);
    const progressPct = Math.round(((index + 1) / deck.length) * 100);

    container.innerHTML = `
      <div class="animate-view space-y-4">
        <!-- Barra Superior de Sesión -->
        <div class="flex items-center justify-between gap-2">
          <button id="guided-abort-btn" type="button"
            class="tap-scale p-2.5 rounded-xl bg-white card-shadow border border-slate-200 text-slate-600"
            title="Salir al menú">
            <i data-lucide="x" class="w-5 h-5 pointer-events-none"></i>
          </button>

          <div class="flex-1 mx-2">
            <div class="flex justify-between text-[11px] font-extrabold text-slate-500 mb-1">
              <span>Estudio Guiado</span>
              <span>${index + 1} / ${deck.length}</span>
            </div>
            <div class="h-2 bg-slate-200 rounded-full overflow-hidden">
              <div class="h-full bg-sky-500 transition-all duration-300" style="width: ${progressPct}%"></div>
            </div>
          </div>

          <button id="guided-skip-btn" type="button"
            class="tap-scale px-3 py-2 rounded-xl bg-white card-shadow border border-slate-200 text-xs font-extrabold text-slate-600 flex items-center gap-1"
            title="Saltar frase">
            <span>⏭️</span>
            <span class="hidden sm:inline">Saltar</span>
          </button>
        </div>

        <!-- Tarjeta Principal de Estudio -->
        <div class="bg-white rounded-3xl p-6 sm:p-8 card-shadow border border-slate-200/80 space-y-6">
          <div class="flex items-center justify-between gap-2">
            <span class="px-3 py-1 rounded-full bg-sky-50 text-sky-700 text-xs font-extrabold">
              ${islandObj ? `${islandObj.icon} ${escapeHtml(islandObj.name)}` : escapeHtml(item.island)}
            </span>

            <button id="guided-flag-btn" type="button"
              class="tap-scale px-3 py-1.5 rounded-xl border text-xs font-extrabold transition ${
                flagged
                  ? 'bg-amber-100 border-amber-300 text-amber-800'
                  : 'bg-slate-50 border-slate-200 text-slate-400'
              }">
              📌 ${flagged ? 'Guardada' : 'Marcar duda'}
            </button>
          </div>

          <!-- Bloque Coreano -->
          <div class="text-center space-y-2.5 py-2">
            <div class="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight leading-snug">
              ${escapeHtml(item.ko)}
            </div>

            ${
              prefs.showPron && item.pron
                ? `<div class="inline-block px-3 py-1 rounded-xl bg-emerald-50 text-emerald-700 text-sm font-extrabold">
                    Pronunciación real: [${escapeHtml(item.pron)}]
                  </div>`
                : ''
            }

            ${
              prefs.showRomaji
                ? `<div class="text-base font-semibold text-indigo-600">
                    ${escapeHtml(item.rom)}
                  </div>`
                : ''
            }
          </div>

          <!-- Controles de Audio (Normal / Lento) -->
          <div class="flex items-center justify-center gap-3">
            <button id="guided-play-normal" type="button"
              class="tap-scale px-5 py-3 rounded-2xl bg-sky-600 text-white font-extrabold text-sm flex items-center gap-2 shadow-xs">
              <i data-lucide="volume-2" class="w-5 h-5 pointer-events-none"></i>
              <span>Escuchar</span>
            </button>

            <button id="guided-play-slow" type="button"
              class="tap-scale px-4 py-3 rounded-2xl bg-slate-100 text-slate-700 font-extrabold text-sm flex items-center gap-1.5">
              <span>🐢</span>
              <span>Lento</span>
            </button>
          </div>

          <!-- Significado en Español -->
          <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200/70 text-center space-y-1">
            <div class="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">Significado</div>
            <div class="text-lg sm:text-xl font-extrabold text-slate-900">${escapeHtml(item.es)}</div>
          </div>

          <!-- Desglose por bloques SOV si existe -->
          ${
            Array.isArray(item.chunks) && item.chunks.length > 1
              ? `<div class="space-y-1.5">
                  <div class="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 text-center">
                    Bloques sintácticos (SOV)
                  </div>
                  <div class="flex flex-wrap justify-center gap-1.5">
                    ${item.chunks
                      .map(
                        (ch) =>
                          `<span class="px-3 py-1.5 rounded-xl bg-indigo-50/70 border border-indigo-100 text-sm font-extrabold text-indigo-900">${escapeHtml(ch)}</span>`
                      )
                      .join('')}
                  </div>
                </div>`
              : ''
          }
        </div>

        <!-- Navegación Inferior -->
        <div class="flex gap-3">
          <button id="guided-prev-btn" type="button" ${index === 0 ? 'disabled' : ''}
            class="tap-scale px-5 py-4 rounded-2xl font-extrabold text-sm border transition ${
              index === 0
                ? 'bg-slate-100 border-slate-200 text-slate-300 cursor-not-allowed'
                : 'bg-white border-slate-200 text-slate-700 card-shadow'
            }">
            Anterior
          </button>

          <button id="guided-next-btn" type="button"
            class="tap-scale flex-1 py-4 rounded-2xl bg-slate-900 text-white font-extrabold text-sm flex items-center justify-center gap-2">
            <span>${index === deck.length - 1 ? 'Finalizar Estudio' : 'Siguiente Frase'}</span>
            <i data-lucide="arrow-right" class="w-4 h-4 pointer-events-none"></i>
          </button>
        </div>
      </div>
    `;

    window.lucide?.createIcons();
    speakKorean(item.ko);

    document.getElementById('guided-abort-btn')?.addEventListener('click', onAbort);

    document.getElementById('guided-skip-btn')?.addEventListener('click', () => {
      advanceNext();
    });

    document.getElementById('guided-flag-btn')?.addEventListener('click', () => {
      onToggleFlag(item.id);
      renderView();
    });

    document.getElementById('guided-play-normal')?.addEventListener('click', () => {
      speakKorean(item.ko, { rate: 0.92 });
    });

    document.getElementById('guided-play-slow')?.addEventListener('click', () => {
      speakKorean(item.ko, { rate: 0.65 });
    });

    document.getElementById('guided-prev-btn')?.addEventListener('click', () => {
      if (index > 0) {
        index -= 1;
        renderView();
      }
    });

    document.getElementById('guided-next-btn')?.addEventListener('click', () => {
      advanceNext();
    });
  }

  function advanceNext() {
    if (index < deck.length - 1) {
      index += 1;
      renderView();
    } else {
      onComplete({
        title: 'Estudio Guiado Completado',
        subtitle: `Has revisado ${deck.length} frase(s) de supervivencia.`,
        total: deck.length,
        correct: deck.length,
        failedItems: []
      });
    }
  }

  registerRerender(renderView);
  renderView();
}