import { speakKorean, getBatchimInfo } from '../audio.js';
import { escapeHtml } from '../app.js';

/**
 * Resuelve automáticamente la concordancia de batchim al insertar un slot en una fórmula:
 * - {slot} -> texto directo
 * - {slot:은/는} -> 은 (batchim) / 는 (vocal)
 * - {slot:이/가} -> 이 (batchim) / 가 (vocal)
 * - {slot:을/를} -> 을 (batchim) / 를 (vocal)
 * - {slot:으로/로} -> 으로 (batchim excepto ㄹ) / 로 (vocal o batchim ㄹ)
 * - {slot:와/과} -> 과 (batchim) / 와 (vocal)
 * - {slot:이에요/예요} -> 이에요 (batchim) / 예요 (vocal)
 */
export function resolveKoreanSlot(pattern, slotKo) {
  const { hasBatchim, isRieul } = getBatchimInfo(slotKo);

  return String(pattern || '').replace(/\{slot(?::([^}]+))?\}/g, (_, particlePair) => {
    if (!particlePair) return slotKo;

    switch (particlePair) {
      case '은/는':
        return `${slotKo}${hasBatchim ? '은' : '는'}`;
      case '이/가':
        return `${slotKo}${hasBatchim ? '이' : '가'}`;
      case '을/를':
        return `${slotKo}${hasBatchim ? '을' : '를'}`;
      case '으로/로':
        return `${slotKo}${hasBatchim && !isRieul ? '으로' : '로'}`;
      case '와/과':
        return `${slotKo}${hasBatchim ? '과' : '와'}`;
      case '이에요/예요':
        return `${slotKo}${hasBatchim ? '이에요' : '예요'}`;
      default: {
        const [withBatchim, withoutBatchim] = particlePair.split('/');
        return `${slotKo}${hasBatchim ? withBatchim : withoutBatchim || withBatchim}`;
      }
    }
  });
}

function getAllSlotsFromTemplate(tpl) {
  const list = [];
  (tpl.categories || []).forEach((cat) => {
    (cat.items || []).forEach((item) => {
      list.push({ ...item, categoryName: cat.name });
    });
  });
  return list;
}

export function renderStructuresMode(ctx) {
  const { container, templates, prefs, registerRerender, onAbort, onComplete } = ctx;

  if (!templates || templates.length === 0) {
    container.innerHTML = `
      <div class="animate-view bg-white rounded-3xl p-6 card-shadow border border-slate-200 text-center space-y-4 mt-4">
        <h3 class="font-extrabold text-lg text-slate-900">Sin plantillas cargadas</h3>
        <p class="text-sm text-slate-500">Añade plantillas en <code>data/templates.json</code> para usar este módulo.</p>
        <button id="tpl-empty-back" type="button" class="tap-scale w-full py-3.5 rounded-2xl bg-slate-900 text-white font-extrabold text-sm">
          Volver al Menú
        </button>
      </div>
    `;
    document.getElementById('tpl-empty-back')?.addEventListener('click', onAbort);
    return;
  }

  let subView = 'hub'; // 'hub' | 'guide' | 'drill'
  const drillConfig = {
    selectedTemplateIds: new Set(templates.map((t) => t.id)),
    turns: 10,
    level: 1 // 1 = Familiarización (pista KO + Romaji), 2 = Producción Real (solo ES)
  };

  let drillQueue = [];
  let drillIndex = 0;
  let drillCorrect = 0;
  let drillRevealed = false;
  let timeLeft = 5;
  let timerId = null;

  function clearDrillTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function startDrillTimer() {
    clearDrillTimer();
    timeLeft = 5;
    timerId = setInterval(() => {
      timeLeft -= 1;
      const badge = document.getElementById('drill-timer-badge');
      if (badge) {
        badge.textContent = `⏱️ ${Math.max(0, timeLeft)}s`;
      }
      if (timeLeft <= 0) {
        clearDrillTimer();
        if (!drillRevealed) {
          drillRevealed = true;
          const current = drillQueue[drillIndex];
          if (current) speakKorean(current.fullKo);
          renderView();
        }
      }
    }, 1000);
  }

  function buildDrillQueue() {
    const activeTemplates = templates.filter((t) => drillConfig.selectedTemplateIds.has(t.id));
    const pool = [];

    activeTemplates.forEach((tpl) => {
      const slots = getAllSlotsFromTemplate(tpl);
      slots.forEach((slot) => {
        const fullKo = resolveKoreanSlot(tpl.pattern, slot.ko);
        const fullEs = String(tpl.esPattern || '').replace('{slot}', slot.es);
        pool.push({
          tpl,
          slot,
          fullKo,
          fullEs
        });
      });
    });

    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    const result = [];
    while (result.length < drillConfig.turns && shuffled.length > 0) {
      result.push(...shuffled);
    }
    return result.slice(0, drillConfig.turns);
  }

  // ==========================================================================
  // RENDERIZADO DEL HUB INTERMEDIO
  // ==========================================================================
  function renderHub() {
    clearDrillTimer();
    container.innerHTML = `
      <div class="animate-view space-y-5">
        <div class="flex items-center gap-3">
          <button id="str-abort-btn" type="button"
            class="tap-scale p-2.5 rounded-xl bg-white card-shadow border border-slate-200 text-slate-600">
            <i data-lucide="arrow-left" class="w-5 h-5 pointer-events-none"></i>
          </button>
          <div>
            <h2 class="font-extrabold text-lg text-slate-900">Estructuras y Marcos</h2>
            <p class="text-xs text-slate-500">Fórmulas sintácticas con concordancia automática de batchim</p>
          </div>
        </div>

        <!-- Dos Submodos -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button id="btn-open-guide" type="button"
            class="tap-scale bg-white rounded-3xl p-5 card-shadow border-2 border-emerald-200 text-left space-y-2">
            <div class="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <i data-lucide="book-marked" class="w-6 h-6 pointer-events-none"></i>
            </div>
            <h3 class="font-extrabold text-base text-slate-900">1. Guía de Plantillas</h3>
            <p class="text-xs text-slate-500">
              Explora las ${templates.length} fórmulas clave y sus ~20 piezas por micro-campo semántico con audio.
            </p>
          </button>

          <div class="bg-white rounded-3xl p-5 card-shadow border border-slate-200/80 space-y-3">
            <div class="flex items-center gap-3">
              <div class="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <i data-lucide="zap" class="w-6 h-6 pointer-events-none"></i>
              </div>
              <div>
                <h3 class="font-extrabold text-base text-slate-900">2. Práctica Flexible (Drill)</h3>
                <p class="text-xs text-slate-500">Entrenamiento rápido con cuenta atrás de 5s</p>
              </div>
            </div>
          </div>
        </div>

        <!-- Configuración del Drill -->
        <div class="bg-white rounded-3xl p-5 card-shadow border border-slate-200/80 space-y-4">
          <h3 class="font-extrabold text-sm text-slate-900">Configurar Práctica Flexible</h3>

          <!-- Nivel Cognitivo -->
          <div class="space-y-1.5">
            <label class="text-xs font-bold text-slate-500">Nivel de andamiaje cognitivo:</label>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" data-lvl="1"
                class="drill-lvl-btn tap-scale p-3 rounded-2xl border-2 text-left transition ${
                  drillConfig.level === 1
                    ? 'border-indigo-600 bg-indigo-50/70 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-500'
                }">
                <div class="font-extrabold text-xs">Nivel 1 · Familiarización</div>
                <div class="text-[11px] opacity-80 mt-0.5">Muestra pista en coreano + romaji</div>
              </button>

              <button type="button" data-lvl="2"
                class="drill-lvl-btn tap-scale p-3 rounded-2xl border-2 text-left transition ${
                  drillConfig.level === 2
                    ? 'border-indigo-600 bg-indigo-50/70 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-500'
                }">
                <div class="font-extrabold text-xs">Nivel 2 · Producción Real</div>
                <div class="text-[11px] opacity-80 mt-0.5">Solo concepto en español</div>
              </button>
            </div>
          </div>

          <!-- Volumen de Turnos -->
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-slate-500">Turnos de entrenamiento:</span>
            <div class="flex gap-1.5 bg-slate-100 p-1 rounded-xl">
              ${[5, 10, 20]
                .map(
                  (t) => `
                  <button type="button" data-turns="${t}"
                    class="drill-turns-btn tap-scale px-3.5 py-1.5 rounded-lg text-xs font-extrabold ${
                      drillConfig.turns === t ? 'bg-indigo-600 text-white' : 'text-slate-600'
                    }">
                    ${t}
                  </button>
                `
                )
                .join('')}
            </div>
          </div>

          <!-- Selección de Plantillas -->
          <div class="space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-slate-500">
                Plantillas activas (${drillConfig.selectedTemplateIds.size}/${templates.length}):
              </span>
              <button id="drill-toggle-all-tpl" type="button" class="text-xs font-extrabold text-indigo-600">
                Alternar todas
              </button>
            </div>

            <div class="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              ${templates
                .map((tpl) => {
                  const active = drillConfig.selectedTemplateIds.has(tpl.id);
                  return `
                    <button type="button" data-tpl-id="${tpl.id}"
                      class="drill-tpl-toggle tap-scale w-full p-3 rounded-xl border text-left flex items-center justify-between gap-2 ${
                        active ? 'border-indigo-500 bg-indigo-50/50 text-slate-900' : 'border-slate-200 bg-slate-50 text-slate-400'
                      }">
                      <div class="min-w-0 pointer-events-none">
                        <div class="font-extrabold text-sm truncate">${escapeHtml(tpl.pattern)}</div>
                        <div class="text-xs truncate">${escapeHtml(tpl.esPattern)}</div>
                      </div>
                      <span class="w-5 h-5 rounded-md border flex items-center justify-center shrink-0 pointer-events-none ${
                        active ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300'
                      }">
                        ${active ? '✓' : ''}
                      </span>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>

          <button id="btn-start-drill" type="button" ${drillConfig.selectedTemplateIds.size === 0 ? 'disabled' : ''}
            class="tap-scale w-full py-4 rounded-2xl bg-indigo-600 text-white font-extrabold text-sm disabled:opacity-40">
            Iniciar Práctica Flexible (${drillConfig.turns} turnos)
          </button>
        </div>
      </div>
    `;

    window.lucide?.createIcons();

    document.getElementById('str-abort-btn')?.addEventListener('click', onAbort);
    document.getElementById('btn-open-guide')?.addEventListener('click', () => {
      subView = 'guide';
      renderView();
    });

    document.querySelectorAll('.drill-lvl-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        drillConfig.level = Number(e.currentTarget.dataset.lvl);
        renderView();
      });
    });

    document.querySelectorAll('.drill-turns-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        drillConfig.turns = Number(e.currentTarget.dataset.turns);
        renderView();
      });
    });

    document.getElementById('drill-toggle-all-tpl')?.addEventListener('click', () => {
      if (drillConfig.selectedTemplateIds.size === templates.length) {
        drillConfig.selectedTemplateIds.clear();
      } else {
        drillConfig.selectedTemplateIds = new Set(templates.map((t) => t.id));
      }
      renderView();
    });

    document.querySelectorAll('.drill-tpl-toggle').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const id = e.currentTarget.dataset.tplId;
        if (drillConfig.selectedTemplateIds.has(id)) {
          drillConfig.selectedTemplateIds.delete(id);
        } else {
          drillConfig.selectedTemplateIds.add(id);
        }
        renderView();
      });
    });

    document.getElementById('btn-start-drill')?.addEventListener('click', () => {
      drillQueue = buildDrillQueue();
      if (!drillQueue.length) return;
      drillIndex = 0;
      drillCorrect = 0;
      drillRevealed = false;
      subView = 'drill';
      renderView();
      startDrillTimer();
    });
  }

  // ==========================================================================
  // SUBMODO 1: GUÍA DE PLANTILLAS Y SLOTS CATEGORIZADOS
  // ==========================================================================
  function renderGuide() {
    clearDrillTimer();
    container.innerHTML = `
      <div class="animate-view space-y-4">
        <div class="flex items-center justify-between gap-2">
          <button id="guide-back-hub" type="button"
            class="tap-scale p-2.5 rounded-xl bg-white card-shadow border border-slate-200 text-slate-600">
            <i data-lucide="arrow-left" class="w-5 h-5 pointer-events-none"></i>
          </button>
          <div class="flex-1">
            <h2 class="font-extrabold text-lg text-slate-900">Guía de Plantillas</h2>
            <p class="text-xs text-slate-500">Toca cualquier pieza para oír la frase completa conjugada</p>
          </div>
        </div>

        <div class="space-y-3">
          ${templates
            .map(
              (tpl) => `
              <details class="bg-white rounded-3xl card-shadow border border-slate-200/80 overflow-hidden">
                <summary class="p-5 cursor-pointer space-y-1.5 select-none active:bg-slate-50">
                  <div class="flex items-center justify-between gap-2">
                    <span class="px-2.5 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-extrabold">
                      ${escapeHtml(tpl.tag || 'Estructura')}
                    </span>
                    <span class="text-xs font-bold text-slate-400">Ver vocabulario ▾</span>
                  </div>
                  <div class="text-xl font-extrabold text-slate-900">${escapeHtml(tpl.pattern)}</div>
                  ${
                    prefs.showRomaji && tpl.romPattern
                      ? `<div class="text-xs font-semibold text-indigo-600">${escapeHtml(tpl.romPattern)}</div>`
                      : ''
                  }
                  <div class="text-sm font-bold text-slate-700">${escapeHtml(tpl.esPattern)}</div>
                  <p class="text-xs text-slate-500 pt-0.5">${escapeHtml(tpl.explanation)}</p>
                </summary>

                <div class="px-5 pb-5 pt-2 border-t border-slate-100 space-y-3">
                  ${(tpl.categories || [])
                    .map(
                      (cat) => `
                      <div class="space-y-1.5">
                        <div class="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                          ${escapeHtml(cat.name)}
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          ${(cat.items || [])
                            .map((slot) => {
                              const resolved = resolveKoreanSlot(tpl.pattern, slot.ko);
                              return `
                                <button type="button" data-full-ko="${escapeHtml(resolved)}"
                                  class="tpl-slot-play tap-scale p-2.5 rounded-xl bg-slate-50 hover:bg-emerald-50 border border-slate-200/70 text-left flex items-center justify-between gap-2">
                                  <div class="min-w-0 pointer-events-none">
                                    <div class="font-extrabold text-sm text-slate-900 truncate">${escapeHtml(slot.ko)}</div>
                                    <div class="text-[11px] text-slate-500 truncate">
                                      ${prefs.showRomaji ? `${escapeHtml(slot.rom)} · ` : ''}${escapeHtml(slot.es)}
                                    </div>
                                  </div>
                                  <i data-lucide="volume-2" class="w-4 h-4 text-emerald-600 shrink-0 pointer-events-none"></i>
                                </button>
                              `;
                            })
                            .join('')}
                        </div>
                      </div>
                    `
                    )
                    .join('')}
                </div>
              </details>
            `
            )
            .join('')}
        </div>
      </div>
    `;

    window.lucide?.createIcons();

    document.getElementById('guide-back-hub')?.addEventListener('click', () => {
      subView = 'hub';
      renderView();
    });

    document.querySelectorAll('.tpl-slot-play').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        speakKorean(e.currentTarget.dataset.fullKo);
      });
    });
  }

  // ==========================================================================
  // SUBMODO 2: PRÁCTICA FLEXIBLE (DRILL CON CUENTA ATRÁS DE 5S)
  // ==========================================================================
  function renderDrill() {
    const turn = drillQueue[drillIndex];
    const progressPct = Math.round(((drillIndex + 1) / drillQueue.length) * 100);

    container.innerHTML = `
      <div class="animate-view space-y-4">
        <div class="flex items-center justify-between gap-2">
          <button id="drill-exit-btn" type="button"
            class="tap-scale p-2.5 rounded-xl bg-white card-shadow border border-slate-200 text-slate-600">
            <i data-lucide="x" class="w-5 h-5 pointer-events-none"></i>
          </button>

          <div class="flex-1 mx-2">
            <div class="flex justify-between text-[11px] font-extrabold text-slate-500 mb-1">
              <span>Drill Nivel ${drillConfig.level}</span>
              <span>${drillIndex + 1} / ${drillQueue.length}</span>
            </div>
            <div class="h-2 bg-slate-200 rounded-full overflow-hidden">
              <div class="h-full bg-indigo-600 transition-all duration-300" style="width: ${progressPct}%"></div>
            </div>
          </div>

          <span id="drill-timer-badge"
            class="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-extrabold text-xs">
            ⏱️ ${Math.max(0, timeLeft)}s
          </span>
        </div>

        <div class="bg-white rounded-3xl p-6 sm:p-8 card-shadow border border-slate-200/80 space-y-5 text-center">
          <div class="inline-block px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-extrabold">
            Fórmula: ${escapeHtml(turn.tpl.pattern)}
          </div>

          <!-- Estímulo en Español -->
          <div class="space-y-1">
            <div class="text-xs font-bold text-slate-400 uppercase">Produce en coreano:</div>
            <div class="text-2xl font-extrabold text-slate-900">${escapeHtml(turn.fullEs)}</div>
          </div>

          <!-- Pista según Nivel Cognitivo -->
          ${
            drillConfig.level === 1 && !drillRevealed
              ? `<div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
                  <div class="text-[11px] font-bold text-slate-400">Pieza a insertar (Nivel 1):</div>
                  <div class="text-xl font-extrabold text-indigo-700">${escapeHtml(turn.slot.ko)}</div>
                  ${
                    prefs.showRomaji
                      ? `<div class="text-xs font-semibold text-slate-500">${escapeHtml(turn.slot.rom)}</div>`
                      : ''
                  }
                </div>`
              : ''
          }

          <!-- Solución Revelada -->
          ${
            drillRevealed
              ? `<div class="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
                  <div class="text-2xl sm:text-3xl font-extrabold text-emerald-950">${escapeHtml(turn.fullKo)}</div>
                  ${
                    prefs.showRomaji
                      ? `<div class="text-xs font-semibold text-emerald-700">Pieza: ${escapeHtml(turn.slot.rom)}</div>`
                      : ''
                  }
                  <button id="drill-audio-btn" type="button"
                    class="tap-scale px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5">
                    <i data-lucide="volume-2" class="w-4 h-4 pointer-events-none"></i>
                    <span>Repetir audio</span>
                  </button>
                </div>`
              : ''
          }
        </div>

        ${
          !drillRevealed
            ? `<button id="drill-reveal-btn" type="button"
                class="tap-scale w-full py-4 rounded-2xl bg-indigo-600 text-white font-extrabold text-sm">
                Comprobar mi Respuesta
              </button>`
            : `<div class="grid grid-cols-2 gap-3">
                <button id="drill-miss-btn" type="button"
                  class="tap-scale py-4 rounded-2xl bg-rose-50 border-2 border-rose-200 text-rose-700 font-extrabold text-sm">
                  😅 Me trabé
                </button>
                <button id="drill-hit-btn" type="button"
                  class="tap-scale py-4 rounded-2xl bg-emerald-600 text-white font-extrabold text-sm">
                  ⚡ ¡Fluido!
                </button>
              </div>`
        }
      </div>
    `;

    window.lucide?.createIcons();

    document.getElementById('drill-exit-btn')?.addEventListener('click', () => {
      clearDrillTimer();
      subView = 'hub';
      renderView();
    });

    document.getElementById('drill-reveal-btn')?.addEventListener('click', () => {
      clearDrillTimer();
      drillRevealed = true;
      speakKorean(turn.fullKo);
      renderView();
    });

    document.getElementById('drill-audio-btn')?.addEventListener('click', () => {
      speakKorean(turn.fullKo);
    });

    document.getElementById('drill-miss-btn')?.addEventListener('click', () => {
      nextDrillTurn(false);
    });

    document.getElementById('drill-hit-btn')?.addEventListener('click', () => {
      nextDrillTurn(true);
    });
  }

  function nextDrillTurn(wasFluid) {
    if (wasFluid) drillCorrect += 1;
    if (drillIndex < drillQueue.length - 1) {
      drillIndex += 1;
      drillRevealed = false;
      renderView();
      startDrillTimer();
    } else {
      clearDrillTimer();
      onComplete({
        title: 'Drill de Estructuras Completado',
        subtitle: `Respuestas fluidas: ${drillCorrect} de ${drillQueue.length}`,
        total: drillQueue.length,
        correct: drillCorrect,
        failedItems: []
      });
    }
  }

  function renderView() {
    if (subView === 'hub') renderHub();
    else if (subView === 'guide') renderGuide();
    else renderDrill();
  }

  registerRerender(renderView);
  renderView();
}