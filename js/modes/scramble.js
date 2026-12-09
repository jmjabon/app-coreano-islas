import { speakKorean } from '../audio.js';
import { escapeHtml } from '../app.js';

function getChunksForPhrase(item) {
  if (Array.isArray(item.chunks) && item.chunks.length > 1) {
    return [...item.chunks];
  }
  const bySpace = String(item.ko || '').trim().split(/\s+/).filter(Boolean);
  if (bySpace.length > 1) return bySpace;
  return Array.from(String(item.ko || '').trim());
}

function shuffleWithDiff(arr) {
  const copy = [...arr];
  for (let attempt = 0; attempt < 6; attempt++) {
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    if (copy.join('|') !== arr.join('|')) break;
  }
  return copy;
}

export function renderScrambleMode(ctx) {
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

  let targetChunks = [];
  let bankTokens = [];
  let selectedTokens = [];
  let status = 'building'; // 'building' | 'correct' | 'wrong'

  function setupCard() {
    const item = deck[index];
    targetChunks = getChunksForPhrase(item);
    const shuffled = shuffleWithDiff(targetChunks);
    bankTokens = shuffled.map((text, idx) => ({ uid: `${idx}_${text}`, text, used: false }));
    selectedTokens = [];
    status = 'building';
  }

  function renderView() {
    const item = deck[index];
    const flagged = isFlagged(item.id);
    const progressPct = Math.round(((index + 1) / deck.length) * 100);

    container.innerHTML = `
      <div class="animate-view space-y-4">
        <!-- Barra Superior -->
        <div class="flex items-center justify-between gap-2">
          <button id="scr-abort-btn" type="button"
            class="tap-scale p-2.5 rounded-xl bg-white card-shadow border border-slate-200 text-slate-600">
            <i data-lucide="x" class="w-5 h-5 pointer-events-none"></i>
          </button>

          <div class="flex-1 mx-2">
            <div class="flex justify-between text-[11px] font-extrabold text-slate-500 mb-1">
              <span>Constructor SOV</span>
              <span>${index + 1} / ${deck.length}</span>
            </div>
            <div class="h-2 bg-slate-200 rounded-full overflow-hidden">
              <div class="h-full bg-violet-600 transition-all duration-300" style="width: ${progressPct}%"></div>
            </div>
          </div>

          <button id="scr-skip-btn" type="button"
            class="tap-scale px-3 py-2 rounded-xl bg-white card-shadow border border-slate-200 text-xs font-extrabold text-slate-600 flex items-center gap-1"
            title="Saltar ejercicio">
            <span>⏭️</span>
            <span class="hidden sm:inline">Saltar</span>
          </button>
        </div>

        <!-- Enunciado en Español -->
        <div class="bg-white rounded-3xl p-5 sm:p-6 card-shadow border border-slate-200/80 space-y-4">
          <div class="flex items-center justify-between">
            <span class="text-xs font-extrabold uppercase tracking-wider text-violet-600">
              Ordena en sintaxis coreana (S-O-V)
            </span>
            <button id="scr-flag-btn" type="button"
              class="tap-scale px-2.5 py-1 rounded-xl border text-xs font-bold ${
                flagged ? 'bg-amber-100 border-amber-300 text-amber-800' : 'bg-slate-50 border-slate-200 text-slate-400'
              }">
              📌
            </button>
          </div>

          <div class="text-xl sm:text-2xl font-extrabold text-slate-900">
            ${escapeHtml(item.es)}
          </div>

          <!-- Zona de Construcción (Answer Slot) -->
          <div class="min-h-[76px] p-3.5 rounded-2xl border-2 border-dashed ${
            status === 'correct'
              ? 'border-emerald-400 bg-emerald-50/60'
              : status === 'wrong'
              ? 'border-rose-400 bg-rose-50/60'
              : 'border-violet-200 bg-violet-50/30'
          } flex flex-wrap items-center gap-2">
            ${
              selectedTokens.length === 0
                ? `<span class="text-xs font-bold text-slate-400">Pulsa las fichas de abajo en orden...</span>`
                : selectedTokens
                    .map(
                      (tok, pos) => `
                      <button type="button" data-pos="${pos}" ${status !== 'building' ? 'disabled' : ''}
                        class="scr-selected-chip tap-scale px-3.5 py-2.5 rounded-xl bg-violet-600 text-white font-extrabold text-base shadow-2xs">
                        ${escapeHtml(tok.text)}
                      </button>
                    `
                    )
                    .join('')
            }
          </div>

          <!-- Banco de Fichas Táctiles -->
          <div class="pt-1 flex flex-wrap gap-2 justify-center">
            ${bankTokens
              .map(
                (tok) => `
                <button type="button" data-uid="${escapeHtml(tok.uid)}" ${tok.used || status !== 'building' ? 'disabled' : ''}
                  class="scr-bank-chip tap-scale px-4 py-3 rounded-2xl border-2 font-extrabold text-base transition ${
                    tok.used
                      ? 'border-slate-100 bg-slate-100 text-slate-300 cursor-default'
                      : 'border-slate-200 bg-white text-slate-900 card-shadow hover:border-violet-400'
                  }">
                  ${escapeHtml(tok.text)}
                </button>
              `
              )
              .join('')}
          </div>

          <!-- Retroalimentación tras comprobar -->
          ${
            status !== 'building'
              ? `<div class="p-4 rounded-2xl ${
                  status === 'correct' ? 'bg-emerald-50 text-emerald-900' : 'bg-rose-50 text-rose-900'
                } space-y-1.5">
                  <div class="flex items-center justify-between">
                    <span class="font-extrabold text-sm">
                      ${status === 'correct' ? '✅ ¡Orden SOV perfecto!' : '❌ Orden incorrecto'}
                    </span>
                    <button id="scr-audio-btn" type="button" class="tap-scale p-2 rounded-xl bg-white/80 text-slate-800">
                      <i data-lucide="volume-2" class="w-4 h-4 pointer-events-none"></i>
                    </button>
                  </div>
                  <div class="text-lg font-extrabold">${escapeHtml(item.ko)}</div>
                  ${
                    prefs.showPron && item.pron
                      ? `<div class="text-xs font-bold text-emerald-700">[${escapeHtml(item.pron)}]</div>`
                      : ''
                  }
                  ${
                    prefs.showRomaji
                      ? `<div class="text-xs font-semibold text-indigo-700">${escapeHtml(item.rom)}</div>`
                      : ''
                  }
                </div>`
              : ''
          }
        </div>

        <!-- Botones de Acción -->
        ${
          status === 'building'
            ? `<div class="flex gap-2.5">
                <button id="scr-clear-btn" type="button" ${selectedTokens.length === 0 ? 'disabled' : ''}
                  class="tap-scale px-4 py-4 rounded-2xl bg-white border border-slate-200 text-slate-600 font-extrabold text-sm disabled:opacity-40">
                  Limpiar
                </button>
                <button id="scr-check-btn" type="button" ${selectedTokens.length !== targetChunks.length ? 'disabled' : ''}
                  class="tap-scale flex-1 py-4 rounded-2xl bg-violet-600 text-white font-extrabold text-sm disabled:opacity-40">
                  Comprobar Orden
                </button>
              </div>`
            : `<button id="scr-next-btn" type="button"
                class="tap-scale w-full py-4 rounded-2xl bg-slate-900 text-white font-extrabold text-sm">
                ${index === deck.length - 1 ? 'Ver Resultados' : 'Siguiente Oración'}
              </button>`
        }
      </div>
    `;

    window.lucide?.createIcons();

    document.getElementById('scr-abort-btn')?.addEventListener('click', onAbort);

    document.getElementById('scr-skip-btn')?.addEventListener('click', () => {
      advanceNext();
    });

    document.getElementById('scr-flag-btn')?.addEventListener('click', () => {
      onToggleFlag(item.id);
      renderView();
    });

    document.querySelectorAll('.scr-bank-chip').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const uid = e.currentTarget.dataset.uid;
        const token = bankTokens.find((t) => t.uid === uid);
        if (!token || token.used) return;
        token.used = true;
        selectedTokens.push(token);
        renderView();
      });
    });

    document.querySelectorAll('.scr-selected-chip').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const pos = Number(e.currentTarget.dataset.pos);
        const [removed] = selectedTokens.splice(pos, 1);
        if (removed) removed.used = false;
        renderView();
      });
    });

    document.getElementById('scr-clear-btn')?.addEventListener('click', () => {
      bankTokens.forEach((t) => {
        t.used = false;
      });
      selectedTokens = [];
      renderView();
    });

    document.getElementById('scr-check-btn')?.addEventListener('click', () => {
      const built = selectedTokens.map((t) => t.text).join('');
      const expected = targetChunks.join('');
      const isOk = built === expected;

      evaluatedCount += 1;
      onRecordAttempt(item.id, isOk);

      if (isOk) {
        status = 'correct';
        correctCount += 1;
      } else {
        status = 'wrong';
        failedItems.push(item);
      }

      speakKorean(item.ko);
      renderView();
    });

    document.getElementById('scr-audio-btn')?.addEventListener('click', () => {
      speakKorean(item.ko);
    });

    document.getElementById('scr-next-btn')?.addEventListener('click', () => {
      advanceNext();
    });
  }

  function advanceNext() {
    if (index < deck.length - 1) {
      index += 1;
      setupCard();
      renderView();
    } else {
      onComplete({
        title: 'Constructor SOV Completado',
        subtitle: `Has construido ${correctCount} de ${evaluatedCount} oraciones`,
        total: evaluatedCount,
        correct: correctCount,
        failedItems
      });
    }
  }

  setupCard();
  registerRerender(renderView);
  renderView();
}