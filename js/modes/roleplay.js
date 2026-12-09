import { speakKorean, stopAudio } from '../audio.js';
import { escapeHtml } from '../app.js';

export function renderRoleplayMode(ctx) {
  const { container, roleplays, prefs, registerRerender, onAbort, onComplete } = ctx;

  if (!roleplays || roleplays.length === 0) {
    container.innerHTML = `
      <div class="animate-view bg-white rounded-3xl p-6 card-shadow border border-slate-200 text-center space-y-4 mt-4">
        <h3 class="font-extrabold text-lg text-slate-900">Sin escenarios de Role-Play</h3>
        <p class="text-sm text-slate-500">Añade diálogos en <code>data/roleplay.json</code> para activar este modo.</p>
        <button id="rp-empty-back" type="button" class="tap-scale w-full py-3.5 rounded-2xl bg-slate-900 text-white font-extrabold text-sm">
          Volver al Menú
        </button>
      </div>
    `;
    document.getElementById('rp-empty-back')?.addEventListener('click', onAbort);
    return;
  }

  let selectedScenario = null;
  let showTranslations = true;
  let step = 'dialogue'; // 'dialogue' | 'quiz'
  let qIndex = 0;
  let qCorrect = 0;
  let selectedAnswer = null;

  function playFullDialogue(lines) {
    let idx = 0;
    function nextLine() {
      if (idx >= lines.length) return;
      const line = lines[idx];
      idx += 1;
      speakKorean(line.ko, {
        pitch: line.pitch || 1.0,
        rate: 0.9,
        onEnd: () => {
          setTimeout(nextLine, 350);
        }
      });
    }
    nextLine();
  }

  function renderSelector() {
    container.innerHTML = `
      <div class="animate-view space-y-4">
        <div class="flex items-center gap-3">
          <button id="rp-abort-btn" type="button"
            class="tap-scale p-2.5 rounded-xl bg-white card-shadow border border-slate-200 text-slate-600">
            <i data-lucide="arrow-left" class="w-5 h-5 pointer-events-none"></i>
          </button>
          <div>
            <h2 class="font-extrabold text-lg text-slate-900">Role-Play Situacional</h2>
            <p class="text-xs text-slate-500">Conversaciones reales en Corea + test de comprensión</p>
          </div>
        </div>

        <div class="space-y-3">
          ${roleplays
            .map(
              (sc) => `
              <button type="button" data-sc-id="${sc.id}"
                class="rp-select-btn tap-scale w-full bg-white rounded-3xl p-5 card-shadow border border-slate-200/80 text-left flex items-center justify-between gap-3 hover:border-pink-300">
                <div class="flex items-center gap-3.5 min-w-0 pointer-events-none">
                  <div class="w-12 h-12 rounded-2xl bg-pink-50 text-2xl flex items-center justify-center shrink-0">
                    ${sc.icon || '💬'}
                  </div>
                  <div class="min-w-0">
                    <div class="font-extrabold text-base text-slate-900 truncate">${escapeHtml(sc.title)}</div>
                    <p class="text-xs text-slate-500 line-clamp-2">${escapeHtml(sc.context)}</p>
                  </div>
                </div>
                <i data-lucide="chevron-right" class="w-5 h-5 text-slate-400 shrink-0 pointer-events-none"></i>
              </button>
            `
            )
            .join('')}
        </div>
      </div>
    `;

    window.lucide?.createIcons();

    document.getElementById('rp-abort-btn')?.addEventListener('click', onAbort);
    document.querySelectorAll('.rp-select-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const id = e.currentTarget.dataset.scId;
        selectedScenario = roleplays.find((r) => r.id === id) || null;
        step = 'dialogue';
        qIndex = 0;
        qCorrect = 0;
        selectedAnswer = null;
        renderView();
      });
    });
  }

  function renderDialogue() {
    const sc = selectedScenario;
    container.innerHTML = `
      <div class="animate-view space-y-4">
        <div class="flex items-center justify-between gap-2">
          <button id="rp-back-list" type="button"
            class="tap-scale p-2.5 rounded-xl bg-white card-shadow border border-slate-200 text-slate-600">
            <i data-lucide="arrow-left" class="w-5 h-5 pointer-events-none"></i>
          </button>

          <div class="flex-1 min-w-0 px-1">
            <h2 class="font-extrabold text-base text-slate-900 truncate">${sc.icon || '💬'} ${escapeHtml(sc.title)}</h2>
            <p class="text-[11px] text-slate-500 truncate">${escapeHtml(sc.context)}</p>
          </div>

          <button id="rp-toggle-tr" type="button"
            class="tap-scale px-3 py-2 rounded-xl border text-xs font-extrabold ${
              showTranslations ? 'bg-pink-50 border-pink-200 text-pink-700' : 'bg-white border-slate-200 text-slate-500'
            }">
            ${showTranslations ? '👁️ Ocultar ES' : '🙈 Ver ES'}
          </button>
        </div>

        <!-- Botón Reproducir Escena Completa -->
        <button id="rp-play-all" type="button"
          class="tap-scale w-full py-3.5 rounded-2xl bg-pink-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-xs">
          <i data-lucide="play" class="w-4 h-4 pointer-events-none"></i>
          <span>Escuchar Diálogo Completo</span>
        </button>

        <!-- Burbujas de Diálogo -->
        <div class="space-y-3">
          ${(sc.lines || [])
            .map((line, idx) => {
              const isUser = line.role === 'user';
              return `
                <div class="flex flex-col ${isUser ? 'items-end' : 'items-start'}">
                  <span class="text-[10px] font-extrabold text-slate-400 px-2 mb-1">
                    ${escapeHtml(line.speaker)}
                  </span>
                  <div class="max-w-[88%] rounded-3xl p-4 card-shadow border ${
                    isUser
                      ? 'bg-indigo-600 text-white border-indigo-600 rounded-br-md'
                      : 'bg-white text-slate-900 border-slate-200/80 rounded-bl-md'
                  } space-y-1.5">
                    <div class="flex items-start justify-between gap-3">
                      <div class="font-extrabold text-base leading-snug">${escapeHtml(line.ko)}</div>
                      <button type="button" data-line-idx="${idx}"
                        class="rp-line-play tap-scale p-1.5 rounded-xl ${
                          isUser ? 'bg-indigo-500 text-white' : 'bg-slate-100 text-slate-700'
                        } shrink-0">
                        <i data-lucide="volume-2" class="w-4 h-4 pointer-events-none"></i>
                      </button>
                    </div>

                    ${
                      prefs.showPron && line.pron
                        ? `<div class="text-xs font-bold ${isUser ? 'text-indigo-200' : 'text-emerald-600'}">[${escapeHtml(line.pron)}]</div>`
                        : ''
                    }

                    ${
                      prefs.showRomaji
                        ? `<div class="text-xs font-medium ${isUser ? 'text-indigo-100' : 'text-indigo-600'}">${escapeHtml(line.rom)}</div>`
                        : ''
                    }

                    ${
                      showTranslations
                        ? `<div class="text-xs pt-1 border-t ${
                            isUser ? 'border-indigo-500 text-indigo-50' : 'border-slate-100 text-slate-600'
                          }">${escapeHtml(line.es)}</div>`
                        : ''
                    }
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>

        <button id="rp-start-quiz" type="button"
          class="tap-scale w-full py-4 rounded-2xl bg-slate-900 text-white font-extrabold text-sm flex items-center justify-center gap-2">
          <span>Pasar al Test de Comprensión (${(sc.questions || []).length} preguntas)</span>
          <i data-lucide="arrow-right" class="w-4 h-4 pointer-events-none"></i>
        </button>
      </div>
    `;

    window.lucide?.createIcons();

    document.getElementById('rp-back-list')?.addEventListener('click', () => {
      stopAudio();
      selectedScenario = null;
      renderView();
    });

    document.getElementById('rp-toggle-tr')?.addEventListener('click', () => {
      showTranslations = !showTranslations;
      renderView();
    });

    document.getElementById('rp-play-all')?.addEventListener('click', () => {
      playFullDialogue(sc.lines || []);
    });

    document.querySelectorAll('.rp-line-play').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const line = sc.lines[Number(e.currentTarget.dataset.lineIdx)];
        if (line) speakKorean(line.ko, { pitch: line.pitch || 1.0 });
      });
    });

    document.getElementById('rp-start-quiz')?.addEventListener('click', () => {
      stopAudio();
      step = 'quiz';
      qIndex = 0;
      qCorrect = 0;
      selectedAnswer = null;
      renderView();
    });
  }

  function renderQuiz() {
    const sc = selectedScenario;
    const questions = sc.questions || [];
    const q = questions[qIndex];

    container.innerHTML = `
      <div class="animate-view space-y-4">
        <div class="flex items-center justify-between">
          <button id="rp-quiz-back" type="button"
            class="tap-scale px-3 py-2 rounded-xl bg-white card-shadow border border-slate-200 text-xs font-extrabold text-slate-600">
            ← Releer diálogo
          </button>
          <span class="text-xs font-extrabold text-pink-600">
            Comprensión · ${qIndex + 1} / ${questions.length}
          </span>
        </div>

        <div class="bg-white rounded-3xl p-6 card-shadow border border-slate-200/80 space-y-4">
          <h3 class="text-lg font-extrabold text-slate-900">${escapeHtml(q.question)}</h3>

          <div class="space-y-2.5">
            ${q.options
              .map((opt, idx) => {
                let style = 'border-slate-200 bg-slate-50/70 text-slate-800';
                if (selectedAnswer !== null) {
                  if (idx === q.answerIndex) {
                    style = 'border-emerald-500 bg-emerald-50 text-emerald-900';
                  } else if (idx === selectedAnswer) {
                    style = 'border-rose-500 bg-rose-50 text-rose-900';
                  } else {
                    style = 'border-slate-100 bg-slate-50 text-slate-300';
                  }
                }
                return `
                  <button type="button" data-opt-idx="${idx}" ${selectedAnswer !== null ? 'disabled' : ''}
                    class="rp-opt-btn tap-scale w-full p-4 rounded-2xl border-2 text-left font-bold text-sm transition ${style}">
                    ${escapeHtml(opt)}
                  </button>
                `;
              })
              .join('')}
          </div>

          ${
            selectedAnswer !== null
              ? `<div class="p-4 rounded-2xl ${
                  selectedAnswer === q.answerIndex ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'
                } text-xs space-y-1">
                  <div class="font-extrabold">
                    ${selectedAnswer === q.answerIndex ? '✅ ¡Correcto!' : '💡 Explicación:'}
                  </div>
                  <p>${escapeHtml(q.explanation)}</p>
                </div>`
              : ''
          }
        </div>

        ${
          selectedAnswer !== null
            ? `<button id="rp-next-q" type="button"
                class="tap-scale w-full py-4 rounded-2xl bg-slate-900 text-white font-extrabold text-sm">
                ${qIndex === questions.length - 1 ? 'Finalizar Escenario' : 'Siguiente Pregunta'}
              </button>`
            : ''
        }
      </div>
    `;

    document.getElementById('rp-quiz-back')?.addEventListener('click', () => {
      step = 'dialogue';
      renderView();
    });

    document.querySelectorAll('.rp-opt-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const idx = Number(e.currentTarget.dataset.optIdx);
        selectedAnswer = idx;
        if (idx === q.answerIndex) qCorrect += 1;
        renderView();
      });
    });

    document.getElementById('rp-next-q')?.addEventListener('click', () => {
      if (qIndex < questions.length - 1) {
        qIndex += 1;
        selectedAnswer = null;
        renderView();
      } else {
        onComplete({
          title: `Role-Play: ${sc.title}`,
          subtitle: `Test de comprensión: ${qCorrect} de ${questions.length} aciertos`,
          total: questions.length,
          correct: qCorrect,
          failedItems: []
        });
      }
    });
  }

  function renderView() {
    if (!selectedScenario) renderSelector();
    else if (step === 'dialogue') renderDialogue();
    else renderQuiz();
  }

  registerRerender(renderView);
  renderView();
}