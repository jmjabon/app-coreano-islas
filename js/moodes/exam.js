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

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[?.!,~"'()\-_/]/g, '')
    .replace(/\s+/g, '')
    .trim();
}

function getChunksForPhrase(item) {
  if (Array.isArray(item.chunks) && item.chunks.length > 1) return [...item.chunks];
  const bySpace = String(item.ko || '').trim().split(/\s+/).filter(Boolean);
  return bySpace.length > 1 ? bySpace : Array.from(String(item.ko || '').trim());
}

/**
 * Examen de Medalla:
 * - Siempre 20 preguntas fijas.
 * - Ruleta de modos: Dictado, Constructor (Scramble) o Partículas (Cloze).
 * - Sin pistas (ni Romaji ni Fonética), sin botón de saltar.
 * - Evaluación completa al final: exige 100% de aciertos (0 errores) para medalla.
 */
export function renderExamMode(ctx) {
  const { container, deck, options, onRecordAttempt, onAbort, onComplete } = ctx;

  if (!deck || deck.length === 0) {
    onAbort();
    return;
  }

  // Construye las 20 preguntas asignando modo aleatorio a cada una
  const questions = deck.slice(0, 20).map((item, idx) => {
    const hasCloze = Boolean(item.cloze && item.cloze.stem && item.cloze.target && Array.isArray(item.cloze.distractors));
    const availableModes = hasCloze ? ['dictation', 'scramble', 'cloze'] : ['dictation', 'scramble'];
    const assignedMode = availableModes[Math.floor(Math.random() * availableModes.length)];

    return {
      qNum: idx + 1,
      item,
      mode: assignedMode,
      clozeOptions: hasCloze ? shuffle([...new Set([item.cloze.target, ...item.cloze.distractors.slice(0, 3)])]) : [],
      scrambleChunks: getChunksForPhrase(item)
    };
  });

  let index = 0;
  let correctCount = 0;
  const failedItems = [];

  // Estado local del turno
  let dictInput = '';
  let scrambleBank = [];
  let scrambleSelected = [];

  function initTurnState() {
    const q = questions[index];
    dictInput = '';
    if (q.mode === 'scramble') {
      const shuffled = shuffle(q.scrambleChunks);
      scrambleBank = shuffled.map((text, idx) => ({ uid: `${idx}_${text}`, text, used: false }));
      scrambleSelected = [];
    }
  }

  function submitAnswer(isCorrect) {
    const q = questions[index];
    onRecordAttempt(q.item.id, isCorrect);

    const modeLabels = {
      dictation: 'Dictado',
      scramble: 'Constructor SOV',
      cloze: 'Partículas'
    };

    if (isCorrect) {
      correctCount += 1;
    } else {
      failedItems.push({
        ...q.item,
        modeTag: `Pregunta #${q.qNum} · ${modeLabels[q.mode]}`
      });
    }

    if (index < questions.length - 1) {
      index += 1;
      initTurnState();
      renderView();
      if (questions[index].mode === 'dictation') {
        speakKorean(questions[index].item.ko);
      }
    } else {
      const isPerfect = failedItems.length === 0 && correctCount === questions.length;
      onComplete({
        title: isPerfect ? '🏆 ¡Examen Perfecto (20/20)!' : 'Examen Finalizado (No Superado)',
        subtitle: isPerfect
          ? '100% de aciertos sin errores.'
          : `Has acertado ${correctCount} de ${questions.length}. Se exige el 100% para medalla.`,
        total: questions.length,
        correct: correctCount,
        isPerfect,
        singleIslandId: options?.singleIslandId || null,
        failedItems
      });
    }
  }

  function renderView() {
    const q = questions[index];
    const progressPct = Math.round(((index + 1) / questions.length) * 100);

    const modeBadge = {
      dictation: { label: '🎧 Dictado', style: 'bg-teal-100 text-teal-800' },
      scramble: { label: '🧩 Constructor SOV', style: 'bg-violet-100 text-violet-800' },
      cloze: { label: '🎯 Partículas', style: 'bg-amber-100 text-amber-800' }
    }[q.mode];

    let bodyHtml = '';

    if (q.mode === 'dictation') {
      bodyHtml = `
        <div class="space-y-5 text-center">
          <p class="text-xs font-extrabold uppercase tracking-wider text-slate-400">
            Escucha y transcribe exactamente
          </p>
          <button id="ex-dic-play" type="button"
            class="tap-scale px-6 py-4 rounded-2xl bg-slate-900 text-white font-extrabold text-sm inline-flex items-center gap-2">
            <i data-lucide="volume-2" class="w-5 h-5 pointer-events-none"></i>
            <span>Reproducir Audio</span>
          </button>

          <form id="ex-dic-form" class="space-y-3">
            <input id="ex-dic-input" type="text" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false"
              value="${escapeHtml(dictInput)}"
              placeholder="Escribe en 한국어 o romanización..."
              class="w-full px-4 py-3.5 rounded-2xl border-2 border-slate-200 bg-slate-50 text-center font-extrabold text-lg outline-none focus:border-slate-900 focus:bg-white" />
            <button type="submit"
              class="tap-scale w-full py-4 rounded-2xl bg-amber-500 text-slate-950 font-extrabold text-sm">
              Confirmar Respuesta
            </button>
          </form>
        </div>
      `;
    } else if (q.mode === 'scramble') {
      bodyHtml = `
        <div class="space-y-4">
          <p class="text-xs font-extrabold uppercase tracking-wider text-slate-400">
            Construye la frase en orden SOV
          </p>
          <div class="text-xl font-extrabold text-slate-900">${escapeHtml(q.item.es)}</div>

          <div class="min-h-[72px] p-3 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 flex flex-wrap items-center gap-2">
            ${
              scrambleSelected.length === 0
                ? `<span class="text-xs font-bold text-slate-400">Toca las fichas en orden...</span>`
                : scrambleSelected
                    .map(
                      (tok, pos) => `
                      <button type="button" data-pos="${pos}"
                        class="ex-scr-sel tap-scale px-3.5 py-2 rounded-xl bg-slate-900 text-white font-extrabold text-base">
                        ${escapeHtml(tok.text)}
                      </button>
                    `
                    )
                    .join('')
            }
          </div>

          <div class="flex flex-wrap gap-2 justify-center pt-1">
            ${scrambleBank
              .map(
                (tok) => `
                <button type="button" data-uid="${escapeHtml(tok.uid)}" ${tok.used ? 'disabled' : ''}
                  class="ex-scr-bank tap-scale px-4 py-3 rounded-2xl border-2 font-extrabold text-base ${
                    tok.used ? 'border-slate-100 bg-slate-100 text-slate-300' : 'border-slate-200 bg-white text-slate-900'
                  }">
                  ${escapeHtml(tok.text)}
                </button>
              `
              )
              .join('')}
          </div>

          <div class="flex gap-2 pt-2">
            <button id="ex-scr-clear" type="button" ${scrambleSelected.length === 0 ? 'disabled' : ''}
              class="tap-scale px-4 py-4 rounded-2xl bg-slate-100 text-slate-600 font-extrabold text-sm disabled:opacity-40">
              Limpiar
            </button>
            <button id="ex-scr-submit" type="button" ${scrambleSelected.length !== q.scrambleChunks.length ? 'disabled' : ''}
              class="tap-scale flex-1 py-4 rounded-2xl bg-amber-500 text-slate-950 font-extrabold text-sm disabled:opacity-40">
              Confirmar Respuesta
            </button>
          </div>
        </div>
      `;
    } else {
      // Cloze
      const { stem, target } = q.item.cloze;
      const fullToken = `${stem}${target}`;
      const idx = q.item.ko.indexOf(fullToken);
      const masked =
        idx === -1
          ? `${escapeHtml(stem)}<span class="px-2.5 py-0.5 rounded-lg bg-amber-100 border border-amber-400">___</span>`
          : `${escapeHtml(q.item.ko.slice(0, idx + stem.length))}<span class="px-2.5 py-0.5 rounded-lg bg-amber-100 border border-amber-400">___</span>${escapeHtml(q.item.ko.slice(idx + fullToken.length))}`;

      bodyHtml = `
        <div class="space-y-5 text-center">
          <p class="text-xs font-extrabold uppercase tracking-wider text-slate-400">
            Selecciona la partícula exacta
          </p>
          <div class="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-relaxed">${masked}</div>
          <div class="text-sm font-semibold text-slate-600">${escapeHtml(q.item.es)}</div>

          <div class="grid grid-cols-2 gap-3 pt-1">
            ${q.clozeOptions
              .map(
                (opt) => `
                <button type="button" data-opt="${escapeHtml(opt)}"
                  class="ex-cloze-opt tap-scale py-4 rounded-2xl border-2 border-slate-200 bg-slate-50 hover:border-amber-500 font-extrabold text-xl text-slate-900">
                  ${escapeHtml(opt)}
                </button>
              `
              )
              .join('')}
          </div>
        </div>
      `;
    }

    container.innerHTML = `
      <div class="animate-view space-y-4">
        <!-- Cabecera Estricta de Examen -->
        <div class="flex items-center justify-between gap-2">
          <button id="ex-abort-btn" type="button"
            class="tap-scale p-2.5 rounded-xl bg-white card-shadow border border-slate-200 text-rose-600"
            title="Abandonar examen">
            <i data-lucide="x" class="w-5 h-5 pointer-events-none"></i>
          </button>

          <div class="flex-1 mx-2">
            <div class="flex justify-between text-[11px] font-extrabold text-slate-700 mb-1">
              <span>EXAMEN DE MEDALLA (SIN PISTAS)</span>
              <span>${q.qNum} / 20</span>
            </div>
            <div class="h-2 bg-slate-200 rounded-full overflow-hidden">
              <div class="h-full bg-amber-500 transition-all duration-300" style="width: ${progressPct}%"></div>
            </div>
          </div>

          <span class="px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold ${modeBadge.style}">
            ${modeBadge.label}
          </span>
        </div>

        <div class="bg-white rounded-3xl p-6 sm:p-8 card-shadow border-2 border-amber-200/80">
          ${bodyHtml}
        </div>
      </div>
    `;

    window.lucide?.createIcons();

    document.getElementById('ex-abort-btn')?.addEventListener('click', () => {
      if (confirm('¿Seguro que quieres abandonar el examen? Perderás el intento actual.')) {
        onAbort();
      }
    });

    if (q.mode === 'dictation') {
      document.getElementById('ex-dic-play')?.addEventListener('click', () => speakKorean(q.item.ko));
      document.getElementById('ex-dic-input')?.addEventListener('input', (e) => {
        dictInput = e.target.value;
      });
      document.getElementById('ex-dic-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const norm = normalizeText(dictInput);
        if (!norm) return;
        const ok = [
          normalizeText(q.item.ko),
          normalizeText(q.item.rom),
          q.item.pron ? normalizeText(q.item.pron) : ''
        ]
          .filter(Boolean)
          .includes(norm);
        submitAnswer(ok);
      });
    } else if (q.mode === 'scramble') {
      document.querySelectorAll('.ex-scr-bank').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          const tok = scrambleBank.find((t) => t.uid === e.currentTarget.dataset.uid);
          if (!tok || tok.used) return;
          tok.used = true;
          scrambleSelected.push(tok);
          renderView();
        });
      });
      document.querySelectorAll('.ex-scr-sel').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          const [rem] = scrambleSelected.splice(Number(e.currentTarget.dataset.pos), 1);
          if (rem) rem.used = false;
          renderView();
        });
      });
      document.getElementById('ex-scr-clear')?.addEventListener('click', () => {
        scrambleBank.forEach((t) => {
          t.used = false;
        });
        scrambleSelected = [];
        renderView();
      });
      document.getElementById('ex-scr-submit')?.addEventListener('click', () => {
        const built = scrambleSelected.map((t) => t.text).join('');
        const expected = q.scrambleChunks.join('');
        submitAnswer(built === expected);
      });
    } else {
      document.querySelectorAll('.ex-cloze-opt').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          submitAnswer(e.currentTarget.dataset.opt === q.item.cloze.target);
        });
      });
    }
  }

  initTurnState();
  renderView();
  if (questions[0].mode === 'dictation') {
    speakKorean(questions[0].item.ko);
  }
}