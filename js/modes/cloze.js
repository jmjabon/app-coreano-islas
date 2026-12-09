import { speakKorean } from '../audio.js';
import { escapeHtml } from '../app.js';

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Construye la oración con el hueco pegado al sustantivo (stem + [ ___ ])
 * respetando que en coreano las partículas van sin espacio tras el sustantivo.
 */
function buildMaskedSentence(item) {
  const { stem, target } = item.cloze;
  const fullToken = `${stem}${target}`;
  const idx = item.ko.indexOf(fullToken);
  if (idx === -1) {
    return `${escapeHtml(stem)}<span class="inline-block mx-0.5 px-3 py-0.5 rounded-lg bg-amber-100 border-2 border-amber-400 text-amber-900 font-extrabold">___</span>`;
  }
  const before = escapeHtml(item.ko.slice(0, idx + stem.length));
  const after = escapeHtml(item.ko.slice(idx + fullToken.length));
  return `${before}<span class="inline-block mx-0.5 px-3 py-0.5 rounded-lg bg-amber-100 border-2 border-amber-400 text-amber-900 font-extrabold">___</span>${after}`;
}

export function renderClozeMode(ctx) {
  const {
    container,
    deck,
    prefs,
    targetSize = 10,
    onRecordAttempt,
    onToggleFlag,
    isFlagged,
    registerRerender,
    onSizeAdjusted,
    onAbort,
    onComplete
  } = ctx;

  // 1. Pre-filtrado estricto de frases con partícula evaluable para evitar saltos de contador
  const validClozeItems = (deck || []).filter(
    (item) => item && item.cloze && item.cloze.stem && item.cloze.target && Array.isArray(item.cloze.distractors)
  );

  if (validClozeItems.length === 0) {
    container.innerHTML = `
      <div class="animate-view bg-white rounded-3xl p-6 card-shadow border border-amber-200 text-center space-y-4 mt-4">
        <div class="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
          <i data-lucide="target" class="w-6 h-6"></i>
        </div>
        <h3 class="font-extrabold text-lg text-slate-900">Sin partículas evaluables en esta selección</h3>
        <p class="text-sm text-slate-600">Las islas seleccionadas actualmente no tienen frases con partículas marcadas para este modo. Añade más islas e inténtalo de nuevo.</p>
        <button id="cloze-empty-back" type="button" class="tap-scale w-full py-3.5 rounded-2xl bg-slate-900 text-white font-extrabold text-sm">
          Volver al Menú
        </button>
      </div>
    `;
    window.lucide?.createIcons();
    document.getElementById('cloze-empty-back')?.addEventListener('click', onAbort);
    return;
  }

  // Cola dinámica Leitner (+3 posiciones al fallar)
  const queue = validClozeItems.slice(0, targetSize);
  const initialTotal = queue.length;

  // Notifica al orquestador el tamaño real filtrado
  if (typeof onSizeAdjusted === 'function') {
    onSizeAdjusted(initialTotal);
  }

  let masteredCount = 0;
  let totalAttempts = 0;
  let firstTryCorrect = 0;
  const seenFailedIds = new Set();
  const failedItems = [];

  let currentOptions = [];
  let chosenOption = null;
  let isCurrentCorrect = null;

  function prepareCurrentTurn() {
    const item = queue[0];
    if (!item) return;
    const pool = [item.cloze.target, ...item.cloze.distractors.slice(0, 3)];
    currentOptions = shuffle([...new Set(pool)]);
    chosenOption = null;
    isCurrentCorrect = null;
  }

  function renderView() {
    if (queue.length === 0) {
      onComplete({
        title: 'Tiro a Partículas Completado',
        subtitle: `Dominadas ${masteredCount} de ${initialTotal} frases (${firstTryCorrect} a la primera)`,
        total: initialTotal,
        correct: firstTryCorrect,
        failedItems
      });
      return;
    }

    const item = queue[0];
    const flagged = isFlagged(item.id);
    const progressPct = Math.round((masteredCount / initialTotal) * 100);

    container.innerHTML = `
      <div class="animate-view space-y-4">
        <!-- Barra Superior -->
        <div class="flex items-center justify-between gap-2">
          <button id="cloze-abort-btn" type="button"
            class="tap-scale p-2.5 rounded-xl bg-white card-shadow border border-slate-200 text-slate-600"
            title="Salir sin guardar estadísticas">
            <i data-lucide="x" class="w-5 h-5 pointer-events-none"></i>
          </button>

          <div class="flex-1 mx-2">
            <div class="flex justify-between text-[11px] font-extrabold text-slate-500 mb-1">
              <span>Partículas (Leitner +3)</span>
              <span>Dominadas: ${masteredCount} / ${initialTotal}</span>
            </div>
            <div class="h-2 bg-slate-200 rounded-full overflow-hidden">
              <div class="h-full bg-amber-500 transition-all duration-300" style="width: ${progressPct}%"></div>
            </div>
          </div>

          <button id="cloze-skip-btn" type="button"
            class="tap-scale px-3 py-2 rounded-xl bg-white card-shadow border border-slate-200 text-xs font-extrabold text-slate-600 flex items-center gap-1"
            title="Saltar tarjeta">
            <span>⏭️</span>
            <span class="hidden sm:inline">Saltar</span>
          </button>
        </div>

        <!-- Tarjeta de Partícula -->
        <div class="bg-white rounded-3xl p-6 sm:p-8 card-shadow border border-slate-200/80 space-y-5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-extrabold uppercase tracking-wider text-amber-600">
              Elige la partícula correcta (fíjate en el batchim)
            </span>
            <button id="cloze-flag-btn" type="button"
              class="tap-scale px-2.5 py-1 rounded-xl border text-xs font-bold ${
                flagged ? 'bg-amber-100 border-amber-300 text-amber-800' : 'bg-slate-50 border-slate-200 text-slate-400'
              }">
              📌
            </button>
          </div>

          <div class="text-center space-y-2 py-2">
            <div class="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-relaxed">
              ${chosenOption === null ? buildMaskedSentence(item) : escapeHtml(item.ko)}
            </div>

            <div class="text-sm sm:text-base font-semibold text-slate-600">
              ${escapeHtml(item.es)}
            </div>

            ${
              chosenOption !== null
                ? `<div class="pt-1 space-y-1">
                    ${
                      prefs.showPron && item.pron
                        ? `<div class="text-xs font-extrabold text-emerald-600">[${escapeHtml(item.pron)}]</div>`
                        : ''
                    }
                    ${
                      prefs.showRomaji
                        ? `<div class="text-xs font-semibold text-indigo-600">${escapeHtml(item.rom)}</div>`
                        : ''
                    }
                  </div>`
                : ''
            }
          </div>

          <!-- 4 Opciones de Partículas -->
          <div class="grid grid-cols-2 gap-3">
            ${currentOptions
              .map((opt) => {
                let btnStyle = 'border-slate-200 bg-slate-50/70 text-slate-900 hover:border-amber-400';
                if (chosenOption !== null) {
                  if (opt === item.cloze.target) {
                    btnStyle = 'border-emerald-500 bg-emerald-50 text-emerald-800';
                  } else if (opt === chosenOption) {
                    btnStyle = 'border-rose-500 bg-rose-50 text-rose-800';
                  } else {
                    btnStyle = 'border-slate-100 bg-slate-50 text-slate-300';
                  }
                }
                return `
                  <button type="button" data-opt="${escapeHtml(opt)}" ${chosenOption !== null ? 'disabled' : ''}
                    class="cloze-opt-btn tap-scale py-4 px-4 rounded-2xl border-2 font-extrabold text-xl transition ${btnStyle}">
                    ${escapeHtml(opt)}
                  </button>
                `;
              })
              .join('')}
          </div>

          ${
            chosenOption !== null
              ? `<div class="p-3.5 rounded-2xl ${
                  isCurrentCorrect ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'
                } text-xs font-bold flex items-center justify-between gap-2">
                  <span>
                    ${
                      isCurrentCorrect
                        ? '✅ ¡Exacto! Partícula dominada.'
                        : `🔁 Fallo: se re-encola 3 posiciones más adelante para reforzar (${escapeHtml(item.cloze.stem + item.cloze.target)}).`
                    }
                  </span>
                  <button id="cloze-audio-btn" type="button" class="tap-scale p-2 rounded-xl bg-white/80 text-slate-800 shrink-0">
                    <i data-lucide="volume-2" class="w-4 h-4 pointer-events-none"></i>
                  </button>
                </div>`
              : ''
          }
        </div>

        ${
          chosenOption !== null
            ? `<button id="cloze-next-btn" type="button"
                class="tap-scale w-full py-4 rounded-2xl bg-slate-900 text-white font-extrabold text-sm">
                Continuar
              </button>`
            : ''
        }
      </div>
    `;

    window.lucide?.createIcons();

    document.getElementById('cloze-abort-btn')?.addEventListener('click', onAbort);

    document.getElementById('cloze-skip-btn')?.addEventListener('click', () => {
      // Saltar retira la tarjeta actual sin alterar estadísticas ni contador de aciertos
      queue.shift();
      prepareCurrentTurn();
      renderView();
    });

    document.getElementById('cloze-flag-btn')?.addEventListener('click', () => {
      onToggleFlag(item.id);
      renderView();
    });

    document.querySelectorAll('.cloze-opt-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const picked = e.currentTarget.dataset.opt;
        chosenOption = picked;
        isCurrentCorrect = picked === item.cloze.target;
        totalAttempts += 1;

        onRecordAttempt(item.id, isCurrentCorrect);

        if (isCurrentCorrect) {
          if (!seenFailedIds.has(item.id)) {
            firstTryCorrect += 1;
          }
        } else {
          if (!seenFailedIds.has(item.id)) {
            seenFailedIds.add(item.id);
            failedItems.push(item);
          }
        }

        speakKorean(item.ko);
        renderView();
      });
    });

    document.getElementById('cloze-audio-btn')?.addEventListener('click', () => {
      speakKorean(item.ko);
    });

    document.getElementById('cloze-next-btn')?.addEventListener('click', () => {
      const finishedItem = queue.shift();
      if (isCurrentCorrect) {
        masteredCount += 1;
      } else if (finishedItem) {
        // Mastery Learning: re-encola 3 posiciones más adelante y no avanza el contador real
        const insertAt = Math.min(3, queue.length);
        queue.splice(insertAt, 0, finishedItem);
      }
      prepareCurrentTurn();
      renderView();
    });
  }

  prepareCurrentTurn();
  registerRerender(renderView);
  renderView();
}