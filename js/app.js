import { Storage } from './storage.js';
import { speakKorean, unlockAudio, stopAudio } from './audio.js';
import { renderGuidedMode } from './modes/guided.js';
import { renderFlashcardsMode } from './modes/flashcards.js';
import { renderScrambleMode } from './modes/scramble.js';
import { renderClozeMode } from './modes/cloze.js';
import { renderStructuresMode } from './modes/structures.js';
import { renderDictationMode } from './modes/dictation.js';
import { renderRoleplayMode } from './modes/roleplay.js';
import { renderExamMode } from './modes/exam.js';

export const MACRO_BLOCKS = [
  {
    id: 'movilidad',
    title: '1. Movilidad y Alojamiento',
    color: 'indigo',
    islands: [
      { id: 'aeropuerto', name: 'Aeropuerto (Incheon)', icon: '✈️' },
      { id: 'metro_bus', name: 'Metro, Bus y T-money', icon: '🚇' },
      { id: 'ktx_taxi', name: 'KTX y Taxis', icon: '🚄' },
      { id: 'hotel', name: 'Hotel y Hanok Stay', icon: '🏨' },
      { id: 'equipaje', name: 'Equipaje y Taquillas', icon: '🧳' }
    ]
  },
  {
    id: 'gastronomia',
    title: '2. Gastronomía y Compras',
    color: 'amber',
    islands: [
      { id: 'restaurante', name: 'Restaurantes y BBQ', icon: '🥩' },
      { id: 'cafeteria', name: 'Cafeterías y Postres', icon: '☕' },
      { id: 'conveniencia', name: 'Tiendas 24h (CU/GS25)', icon: '🏪' },
      { id: 'compras', name: 'Compras y Tax-Free', icon: '🛍️' },
      { id: 'mercados', name: 'Mercados y Street Food', icon: '🍢' }
    ]
  },
  {
    id: 'cultura',
    title: '3. Cultura, Turismo y Ocio',
    color: 'emerald',
    islands: [
      { id: 'turismo', name: 'Turismo y Palacios', icon: '🏯' },
      { id: 'jjimjilbang', name: 'Jjimjilbang y Tradición', icon: '♨️' },
      { id: 'ocio', name: 'Ocio y Vida Nocturna', icon: '🎤' },
      { id: 'clima', name: 'Clima y Estaciones', icon: '🌦️' },
      { id: 'tiempo', name: 'Tiempo y Cantidades', icon: '⏰' }
    ]
  },
  {
    id: 'interaccion',
    title: '4. Interacción y Salud',
    color: 'rose',
    islands: [
      { id: 'lubricante', name: 'Lubricante Social', icon: '🙇' },
      { id: 'social', name: 'Socialización Básica', icon: '👋' },
      { id: 'alergias', name: 'Alergias, Picante y Dieta', icon: '🌶️' },
      { id: 'farmacia', name: 'Farmacia y Salud', icon: '💊' },
      { id: 'emergencias', name: 'Emergencias y Ayuda', icon: '🆘' }
    ]
  }
];

export const ALL_ISLANDS = MACRO_BLOCKS.flatMap((b) =>
  b.islands.map((isl) => ({ ...isl, blockId: b.id, blockTitle: b.title }))
);

const appEl = document.getElementById('app');
const modalEl = document.getElementById('modal-container');

export const State = {
  rawVocab: [],
  templates: [],
  roleplays: [],
  prefs: Storage.getPrefs(),
  view: 'menu', // 'menu' | 'mode' | 'report' | 'manager'
  activeMode: null,
  sessionDeck: [],
  sessionOptions: {},
  lastReport: null,
  managerFilter: {
    island: 'all',
    onlyFlagged: false,
    search: ''
  }
};

// ============================================================================
// UTILIDADES DE DATOS Y MUESTREO PONDERADO SRS
// ============================================================================
export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function getEffectiveVocab() {
  const edits = Storage.getEdits();
  return State.rawVocab.map((item) => {
    const custom = edits[item.id];
    if (!custom) return item;
    return {
      ...item,
      ko: custom.ko ?? item.ko,
      pron: custom.pron !== undefined ? custom.pron : item.pron,
      rom: custom.rom ?? item.rom,
      es: custom.es ?? item.es,
      isEdited: true
    };
  });
}

function getSelectedPool() {
  const selectedSet = new Set(State.prefs.selectedIslands);
  return getEffectiveVocab().filter((item) => selectedSet.has(item.island));
}

function getWeaknessesPool() {
  const srs = Storage.getAllSrs();
  const flags = new Set(Storage.getFlags());
  return getEffectiveVocab().filter((item) => {
    const st = srs[item.id];
    return (st && (st.fallos > 0 || st.peso > 1)) || flags.has(item.id);
  });
}

/**
 * Muestreo sin reemplazo ponderado por el peso SRS de cada frase.
 */
function weightedSample(items, count) {
  const srs = Storage.getAllSrs();
  const remaining = items.map((item) => ({
    item,
    weight: Math.max(1, srs[item.id]?.peso || 1)
  }));

  const target = Math.min(count, remaining.length);
  const chosen = [];

  while (chosen.length < target && remaining.length > 0) {
    const totalWeight = remaining.reduce((sum, entry) => sum + entry.weight, 0);
    let r = Math.random() * totalWeight;
    let pickedIdx = 0;

    for (let i = 0; i < remaining.length; i++) {
      r -= remaining[i].weight;
      if (r <= 0) {
        pickedIdx = i;
        break;
      }
    }

    chosen.push(remaining[pickedIdx].item);
    remaining.splice(pickedIdx, 1);
  }

  return chosen;
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// ============================================================================
// CABECERA PERSISTENTE Y TOGGLES DE LECTURA
// ============================================================================
function syncHeaderToggles() {
  const romBtn = document.getElementById('toggle-romaji-btn');
  const pronBtn = document.getElementById('toggle-pron-btn');

  if (romBtn) {
    romBtn.className = State.prefs.showRomaji
      ? 'tap-scale px-2.5 py-2 rounded-xl text-xs font-bold border border-indigo-200 bg-indigo-50 text-indigo-700 transition flex items-center gap-1.5'
      : 'tap-scale px-2.5 py-2 rounded-xl text-xs font-bold border border-slate-200 bg-white text-slate-400 transition flex items-center gap-1.5';
  }

  if (pronBtn) {
    pronBtn.className = State.prefs.showPron
      ? 'tap-scale px-2.5 py-2 rounded-xl text-xs font-bold border border-emerald-200 bg-emerald-50 text-emerald-700 transition flex items-center gap-1.5'
      : 'tap-scale px-2.5 py-2 rounded-xl text-xs font-bold border border-slate-200 bg-white text-slate-400 transition flex items-center gap-1.5';
  }
}

function bindGlobalHeader() {
  document.getElementById('header-home-btn')?.addEventListener('click', () => {
    stopAudio();
    State.view = 'menu';
    State.activeMode = null;
    render();
  });

  document.getElementById('toggle-romaji-btn')?.addEventListener('click', () => {
    State.prefs = Storage.updatePrefs({ showRomaji: !State.prefs.showRomaji });
    syncHeaderToggles();
    if (State.view === 'mode' && typeof State.rerenderCurrentMode === 'function') {
      State.rerenderCurrentMode();
    } else if (State.view === 'manager') {
      renderManager();
    }
  });

  document.getElementById('toggle-pron-btn')?.addEventListener('click', () => {
    State.prefs = Storage.updatePrefs({ showPron: !State.prefs.showPron });
    syncHeaderToggles();
    if (State.view === 'mode' && typeof State.rerenderCurrentMode === 'function') {
      State.rerenderCurrentMode();
    } else if (State.view === 'manager') {
      renderManager();
    }
  });

  syncHeaderToggles();
}

// ============================================================================
// INICIALIZACIÓN DE DATOS
// ============================================================================
async function init() {
  document.body.addEventListener('touchstart', unlockAudio, { once: true, passive: true });
  document.body.addEventListener('click', unlockAudio, { once: true });

  bindGlobalHeader();

  try {
    const [vocabRes, tplRes, rpRes] = await Promise.all([
      fetch('./data/vocab.json'),
      fetch('./data/templates.json'),
      fetch('./data/roleplay.json')
    ]);

    if (!vocabRes.ok) throw new Error('No se pudo cargar data/vocab.json');
    State.rawVocab = await vocabRes.json();
    State.templates = tplRes.ok ? await tplRes.json() : [];
    State.roleplays = rpRes.ok ? await rpRes.json() : [];

    // Si es la primera vez que abre la app, selecciona el primer bloque por defecto
    if (!State.prefs.selectedIslands || State.prefs.selectedIslands.length === 0) {
      const defaultIslands = MACRO_BLOCKS[0].islands.map((i) => i.id);
      State.prefs = Storage.updatePrefs({ selectedIslands: defaultIslands });
    }

    render();
  } catch (err) {
    appEl.innerHTML = `
      <div class="bg-white rounded-3xl p-6 card-shadow border border-rose-200 text-center space-y-3 mt-6">
        <div class="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
          <i data-lucide="alert-triangle" class="w-6 h-6"></i>
        </div>
        <h2 class="font-extrabold text-slate-900 text-lg">Faltan archivos de datos</h2>
        <p class="text-sm text-slate-600">${escapeHtml(err.message)}</p>
        <p class="text-xs text-slate-400">Asegúrate de haber completado la Fase 5 con los archivos JSON en la carpeta <code>/data</code>.</p>
      </div>
    `;
    window.lucide?.createIcons();
  }
}

// ============================================================================
// RENDERIZADOR PRINCIPAL
// ============================================================================
export function render() {
  State.rerenderCurrentMode = null;

  if (State.view === 'menu') {
    renderMainMenu();
  } else if (State.view === 'report') {
    renderPostSessionReport();
  } else if (State.view === 'manager') {
    renderManager();
  } else if (State.view === 'mode') {
    launchActiveMode();
  }

  window.lucide?.createIcons();
}

// ============================================================================
// VISTA 1: MENÚ PRINCIPAL (MACRO-BLOQUES, ISLAS, VOLUMEN Y MODOS)
// ============================================================================
function renderMainMenu() {
  const selectedSet = new Set(State.prefs.selectedIslands);
  const selectedPool = getSelectedPool();
  const weaknesses = getWeaknessesPool();
  const totalVocab = getEffectiveVocab().length;
  const isSingleIsland = State.prefs.selectedIslands.length === 1;
  const singleIslandObj = isSingleIsland
    ? ALL_ISLANDS.find((i) => i.id === State.prefs.selectedIslands[0])
    : null;

  const sessionSizes = [5, 10, 15, 20];

  appEl.innerHTML = `
    <div class="animate-view space-y-5">
      <!-- Desplegable Persistente de Islas Lingüísticas -->
      <details id="islands-details" ${State.prefs.isIslandsMenuOpen ? 'open' : ''}
        class="bg-white rounded-3xl card-shadow border border-slate-200/80 overflow-hidden">
        <summary class="p-4 sm:p-5 cursor-pointer flex items-center justify-between gap-3 select-none active:bg-slate-50">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <i data-lucide="compass" class="w-5 h-5 pointer-events-none"></i>
            </div>
            <div>
              <h2 class="font-extrabold text-slate-900 text-base">Islas Lingüísticas</h2>
              <p class="text-xs text-slate-500">
                <strong class="text-indigo-600">${selectedSet.size}</strong> de ${ALL_ISLANDS.length} islas ·
                <strong>${selectedPool.length}</strong> frases activas
              </p>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <span class="text-xs font-bold text-slate-400 hidden sm:inline">
              ${State.prefs.isIslandsMenuOpen ? 'Ocultar' : 'Seleccionar'}
            </span>
            <div class="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center">
              <i data-lucide="${State.prefs.isIslandsMenuOpen ? 'chevron-up' : 'chevron-down'}" class="w-4 h-4 pointer-events-none"></i>
            </div>
          </div>
        </summary>

        <div class="px-4 pb-5 pt-2 border-t border-slate-100 space-y-4">
          <!-- Controles Globales -->
          <div class="flex items-center justify-between gap-2 bg-slate-50 p-2 rounded-2xl">
            <span class="text-xs font-bold text-slate-500 pl-2">Selección rápida:</span>
            <div class="flex gap-1.5">
              <button id="btn-select-all-islands" type="button"
                class="tap-scale px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700">
                Todas
              </button>
              <button id="btn-clear-all-islands" type="button"
                class="tap-scale px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-500 hover:bg-rose-50 hover:text-rose-600">
                Ninguna
              </button>
            </div>
          </div>

          <!-- 4 Macro-Bloques Contextuales -->
          <div class="space-y-4">
            ${MACRO_BLOCKS.map((block) => {
              const blockIds = block.islands.map((i) => i.id);
              const activeCount = blockIds.filter((id) => selectedSet.has(id)).length;
              return `
                <div class="rounded-2xl border border-slate-200/80 p-3.5 bg-slate-50/40 space-y-2.5">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                      <span class="font-extrabold text-xs uppercase tracking-wider text-slate-700">
                        ${escapeHtml(block.title)}
                      </span>
                      <span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-200/70 text-slate-600">
                        ${activeCount}/${blockIds.length}
                      </span>
                    </div>
                    <div class="flex gap-1.5">
                      <button type="button" data-block-mark="${block.id}"
                        class="block-mark-btn tap-scale px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-indigo-600">
                        Marcar bloque
                      </button>
                      <button type="button" data-block-unmark="${block.id}"
                        class="block-unmark-btn tap-scale px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-500">
                        Quitar bloque
                      </button>
                    </div>
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    ${block.islands
                      .map((isl) => {
                        const isSelected = selectedSet.has(isl.id);
                        const medalCount = Storage.getIslandMedalCount(isl.id);
                        const medal = Storage.getMedalTier(medalCount);
                        return `
                          <button type="button" data-isla="${isl.id}"
                            class="island-chip tap-scale p-3 rounded-xl border-2 text-left flex items-center justify-between gap-2 transition ${
                              isSelected
                                ? 'border-indigo-600 bg-indigo-50/70 text-slate-900 shadow-2xs'
                                : 'border-slate-200/80 bg-white text-slate-600 hover:border-slate-300'
                            }">
                            <div class="flex items-center gap-2.5 min-w-0 pointer-events-none">
                              <span class="text-lg shrink-0 pointer-events-none">${isl.icon}</span>
                              <span class="text-xs font-bold truncate pointer-events-none">${escapeHtml(isl.name)}</span>
                            </div>
                            <div class="flex items-center gap-1.5 shrink-0 pointer-events-none">
                              ${
                                medal
                                  ? `<span class="px-1.5 py-0.5 rounded-md border text-[11px] font-extrabold ${medal.color} pointer-events-none" title="Medalla ${medal.label} (${medalCount} perfectos)">
                                      ${medal.icon}
                                    </span>`
                                  : ''
                              }
                              <span class="w-4 h-4 rounded-full border flex items-center justify-center pointer-events-none ${
                                isSelected ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300'
                              }">
                                ${isSelected ? '<span class="w-1.5 h-1.5 rounded-full bg-white"></span>' : ''}
                              </span>
                            </div>
                          </button>
                        `;
                      })
                      .join('')}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </details>

      <!-- Selector de Volumen de Sesión -->
      <div class="bg-white rounded-3xl p-4 card-shadow border border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
            <i data-lucide="sliders-horizontal" class="w-4 h-4 pointer-events-none"></i>
          </div>
          <div>
            <span class="text-xs font-extrabold text-slate-900 block">Volumen de sesión</span>
            <span class="text-[11px] text-slate-500">Aplica a práctica (Examen siempre 20)</span>
          </div>
        </div>

        <div class="flex items-center gap-1.5 bg-slate-100 p-1 rounded-2xl">
          ${sessionSizes
            .map((sz) => {
              const active = Number(State.prefs.sessionSize) === sz;
              return `
                <button type="button" data-size="${sz}"
                  class="session-size-btn tap-scale px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition ${
                    active ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }">
                  ${sz}
                </button>
              `;
            })
            .join('')}
        </div>
      </div>

      <!-- Entrenar Debilidades (SRS + Marcadas) -->
      <button id="btn-train-weaknesses" type="button" ${weaknesses.length === 0 ? 'disabled' : ''}
        class="tap-scale w-full p-4 rounded-3xl border flex items-center justify-between gap-3 transition ${
          weaknesses.length > 0
            ? 'bg-gradient-to-r from-rose-50 to-amber-50 border-rose-200 text-slate-900 card-shadow'
            : 'bg-slate-100/70 border-slate-200 text-slate-400 cursor-not-allowed'
        }">
        <div class="flex items-center gap-3 text-left">
          <div class="w-11 h-11 rounded-2xl ${
            weaknesses.length > 0 ? 'bg-rose-600 text-white' : 'bg-slate-200 text-slate-400'
          } flex items-center justify-center shrink-0">
            <i data-lucide="flame" class="w-5 h-5 pointer-events-none"></i>
          </div>
          <div>
            <h3 class="font-extrabold text-sm">Entrenar Debilidades y Dudas (📌)</h3>
            <p class="text-xs text-slate-600">
              ${
                weaknesses.length > 0
                  ? `${weaknesses.length} frase(s) con fallos acumulados o marcadas`
                  : 'Sin fallos acumulados por ahora'
              }
            </p>
          </div>
        </div>
        ${
          weaknesses.length > 0
            ? `<span class="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold shrink-0">Reforzar</span>`
            : ''
        }
      </button>

      <!-- Modos de Entrenamiento -->
      <div class="space-y-2.5">
        <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-400 px-1">
          Modos de Entrenamiento
        </h3>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${renderModeCard('guided', 'Estudio Guiado', 'Frases de tus islas con audio nativo y fonética', 'book-open', 'bg-sky-50 text-sky-600', selectedPool.length === 0)}
          ${renderModeCard('flashcards', 'Flashcards Activas', 'Doble modo ciego (ocultar ES / KO) y audio', 'layers', 'bg-indigo-50 text-indigo-600', selectedPool.length === 0)}
          ${renderModeCard('scramble', 'Constructor SOV', 'Ordena bloques táctiles en sintaxis coreana', 'puzzle', 'bg-violet-50 text-violet-600', selectedPool.length === 0)}
          ${renderModeCard('cloze', 'Tiro a Partículas', 'Elige 은/는, 이/가, 을/를, 에/에서 con Leitner +3', 'target', 'bg-amber-50 text-amber-600', selectedPool.length === 0)}
          ${renderModeCard('dictation', 'Dictado Auditivo', 'Escucha ko-KR y escribe en Hangul o Romaji', 'headphones', 'bg-teal-50 text-teal-600', selectedPool.length === 0)}
          ${renderModeCard('structures', 'Estructuras y Marcos', 'Guía de plantillas + Drill Nivel 1/2 con batchim', 'blocks', 'bg-emerald-50 text-emerald-600', false)}
          ${renderModeCard('roleplay', 'Role-Play Situacional', 'Diálogos reales en Corea + test de comprensión', 'messages-square', 'bg-pink-50 text-pink-600', false)}
        </div>
      </div>

      <!-- Examen de Medalla (Evaluación Estricta) -->
      <div class="bg-white rounded-3xl p-5 card-shadow border-2 border-amber-200/90 space-y-3">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-3">
            <div class="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <i data-lucide="trophy" class="w-6 h-6 pointer-events-none"></i>
            </div>
            <div>
              <div class="flex items-center gap-2">
                <h3 class="font-extrabold text-slate-900 text-base">Examen de Medalla</h3>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 uppercase">
                  20 Preguntas · 100%
                </span>
              </div>
              <p class="text-xs text-slate-600 mt-0.5">
                ${
                  isSingleIsland && singleIslandObj
                    ? `Optas a medalla en: <strong>${singleIslandObj.icon} ${escapeHtml(singleIslandObj.name)}</strong>`
                    : 'Selecciona <strong>1 sola isla</strong> para desbloquear medallas (Bronce → Platino).'
                }
              </p>
            </div>
          </div>
        </div>

        <button id="btn-start-exam" type="button" ${selectedPool.length === 0 ? 'disabled' : ''}
          class="tap-scale w-full py-3.5 px-4 rounded-2xl font-extrabold text-sm flex items-center justify-center gap-2 transition ${
            selectedPool.length > 0
              ? 'bg-slate-900 hover:bg-slate-800 text-white'
              : 'bg-slate-100 text-slate-400 cursor-not-allowed'
          }">
          <i data-lucide="shield-check" class="w-5 h-5 pointer-events-none"></i>
          <span>Iniciar Examen de 20 Preguntas</span>
        </button>
      </div>

      <!-- Utilidades: Gestor de Frases y Backup JSON -->
      <div class="bg-white rounded-3xl p-4 card-shadow border border-slate-200/80 space-y-3">
        <div class="flex items-center justify-between">
          <span class="text-xs font-extrabold uppercase tracking-wider text-slate-400">Datos y Respaldo</span>
          <span class="text-[11px] font-semibold text-slate-400">${totalVocab} frases en base</span>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button id="btn-open-manager" type="button"
            class="tap-scale py-3 px-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5">
            <i data-lucide="list-filter" class="w-4 h-4 text-indigo-600 pointer-events-none"></i>
            <span>Gestor de Frases</span>
          </button>

          <button id="btn-export-backup" type="button"
            class="tap-scale py-3 px-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5">
            <i data-lucide="download" class="w-4 h-4 text-emerald-600 pointer-events-none"></i>
            <span>Exportar Progreso</span>
          </button>

          <label class="tap-scale py-3 px-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer">
            <i data-lucide="upload" class="w-4 h-4 text-amber-600 pointer-events-none"></i>
            <span>Importar Progreso</span>
            <input id="input-import-backup" type="file" accept=".json,application/json" class="hidden" />
          </label>
        </div>
      </div>
    </div>
  `;

  bindMainMenuEvents(selectedPool, weaknesses);
}

function renderModeCard(modeId, title, subtitle, iconName, iconStyle, disabled) {
  return `
    <button type="button" data-mode="${modeId}" ${disabled ? 'disabled' : ''}
      class="mode-launch-btn tap-scale bg-white rounded-2xl p-4 card-shadow border border-slate-200/80 text-left flex items-center gap-3.5 transition ${
        disabled ? 'opacity-45 cursor-not-allowed' : 'hover:border-indigo-300'
      }">
      <div class="w-11 h-11 rounded-2xl ${iconStyle} flex items-center justify-center shrink-0 pointer-events-none">
        <i data-lucide="${iconName}" class="w-5 h-5 pointer-events-none"></i>
      </div>
      <div class="min-w-0 pointer-events-none">
        <div class="font-extrabold text-sm text-slate-900 truncate pointer-events-none">${escapeHtml(title)}</div>
        <p class="text-[11px] text-slate-500 line-clamp-2 pointer-events-none">${escapeHtml(subtitle)}</p>
      </div>
    </button>
  `;
}

function bindMainMenuEvents(selectedPool, weaknesses) {
// Persistencia de apertura/cierre de <details> (evita bucle infinito en WebKit/Safari)
  const detailsEl = document.getElementById('islands-details');
  detailsEl?.addEventListener('toggle', () => {
    if (detailsEl.open === State.prefs.isIslandsMenuOpen) return;
    State.prefs = Storage.updatePrefs({ isIslandsMenuOpen: detailsEl.open });
    renderMainMenu();
    window.lucide?.createIcons();
  });

  // Botones globales Todas / Ninguna
  document.getElementById('btn-select-all-islands')?.addEventListener('click', () => {
    State.prefs = Storage.updatePrefs({ selectedIslands: ALL_ISLANDS.map((i) => i.id) });
    render();
  });

  document.getElementById('btn-clear-all-islands')?.addEventListener('click', () => {
    State.prefs = Storage.updatePrefs({ selectedIslands: [] });
    render();
  });

  // Botones por Macro-Bloque
  document.querySelectorAll('.block-mark-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const blockId = e.currentTarget.dataset.blockMark;
      const block = MACRO_BLOCKS.find((b) => b.id === blockId);
      if (!block) return;
      const merged = new Set([...State.prefs.selectedIslands, ...block.islands.map((i) => i.id)]);
      State.prefs = Storage.updatePrefs({ selectedIslands: [...merged] });
      render();
    });
  });

  document.querySelectorAll('.block-unmark-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const blockId = e.currentTarget.dataset.blockUnmark;
      const block = MACRO_BLOCKS.find((b) => b.id === blockId);
      if (!block) return;
      const toRemove = new Set(block.islands.map((i) => i.id));
      const filtered = State.prefs.selectedIslands.filter((id) => !toRemove.has(id));
      State.prefs = Storage.updatePrefs({ selectedIslands: filtered });
      render();
    });
  });

  // Chips de islas individuales (siempre leyendo e.currentTarget.dataset.isla)
  document.querySelectorAll('.island-chip').forEach((chip) => {
    chip.addEventListener('click', (e) => {
      const islaId = e.currentTarget.dataset.isla;
      if (!islaId) return;
      const set = new Set(State.prefs.selectedIslands);
      if (set.has(islaId)) {
        set.delete(islaId);
      } else {
        set.add(islaId);
      }
      State.prefs = Storage.updatePrefs({ selectedIslands: [...set] });
      render();
    });
  });

  // Selector de tamaño de sesión
  document.querySelectorAll('.session-size-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const size = Number(e.currentTarget.dataset.size) || 10;
      State.prefs = Storage.updatePrefs({ sessionSize: size });
      render();
    });
  });

  // Entrenar debilidades
  document.getElementById('btn-train-weaknesses')?.addEventListener('click', () => {
    if (!weaknesses.length) return;
    const deck = weightedSample(weaknesses, Number(State.prefs.sessionSize) || 10);
    startPracticeSession('flashcards', deck, { isWeaknessDrill: true });
  });

  // Lanzadores de modos de práctica
  document.querySelectorAll('.mode-launch-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const mode = e.currentTarget.dataset.mode;
      if (!mode) return;

      if (mode === 'structures' || mode === 'roleplay') {
        startPracticeSession(mode, [], {});
        return;
      }

      if (!selectedPool.length) return;
      const size = Number(State.prefs.sessionSize) || 10;
      // Para Cloze pasamos todo el pool ponderado para que pre-filtre sin quedarse corto
      const deck =
        mode === 'cloze'
          ? weightedSample(selectedPool, selectedPool.length)
          : weightedSample(selectedPool, size);

      startPracticeSession(mode, deck, { targetSize: size });
    });
  });

  // Examen de Medalla (20 preguntas fijas)
  document.getElementById('btn-start-exam')?.addEventListener('click', () => {
    if (!selectedPool.length) return;
    let examPool = shuffle(selectedPool);
    // Si la isla tuviera menos de 20 frases, completa sin duplicar seguidas
    while (examPool.length < 20) {
      examPool = examPool.concat(shuffle(selectedPool));
    }
    const fixed20 = examPool.slice(0, 20);
    const singleIslandId =
      State.prefs.selectedIslands.length === 1 ? State.prefs.selectedIslands[0] : null;

    startPracticeSession('exam', fixed20, { singleIslandId });
  });

  // Gestor y Backup
  document.getElementById('btn-open-manager')?.addEventListener('click', () => {
    State.view = 'manager';
    render();
  });

  document.getElementById('btn-export-backup')?.addEventListener('click', () => {
    Storage.exportBackup();
  });

  document.getElementById('input-import-backup')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const restored = Storage.importBackup(reader.result);
        State.prefs = restored.prefs;
        syncHeaderToggles();
        alert('Progreso restaurado con éxito.');
        render();
      } catch (err) {
        alert('No se pudo importar el respaldo: ' + err.message);
      }
    };
    reader.readAsText(file);
  });
}

// ============================================================================
// ORQUESTACIÓN DE MODOS DE PRÁCTICA Y EXAMEN
// ============================================================================
function startPracticeSession(mode, deck, options = {}) {
  stopAudio();
  State.activeMode = mode;
  State.sessionDeck = deck;
  State.sessionOptions = options;
  State.view = 'mode';
  render();
}

function launchActiveMode() {
  const mode = State.activeMode;
  const deck = State.sessionDeck;
  const targetSize = State.sessionOptions.targetSize || Number(State.prefs.sessionSize) || 10;

  const commonContext = {
    container: appEl,
    deck,
    allVocab: getEffectiveVocab(),
    templates: State.templates,
    roleplays: State.roleplays,
    prefs: State.prefs,
    targetSize,
    options: State.sessionOptions,
    updatePrefs: (partial) => {
      State.prefs = Storage.updatePrefs(partial);
      syncHeaderToggles();
    },
    onRecordAttempt: (phraseId, isCorrect) => {
      Storage.recordAttempt(phraseId, isCorrect);
    },
    onToggleFlag: (phraseId) => Storage.toggleFlag(phraseId),
    isFlagged: (phraseId) => Storage.isFlagged(phraseId),
    registerRerender: (fn) => {
      State.rerenderCurrentMode = fn;
    },
    onSizeAdjusted: (realCount) => {
      State.sessionOptions.adjustedSize = realCount;
    },
    onAbort: () => {
      stopAudio();
      State.view = 'menu';
      State.activeMode = null;
      render();
    },
    onComplete: (reportData) => {
      stopAudio();
      State.lastReport = {
        mode,
        ...reportData
      };
      State.view = 'report';
      render();
    }
  };

  switch (mode) {
    case 'guided':
      renderGuidedMode(commonContext);
      break;
    case 'flashcards':
      renderFlashcardsMode(commonContext);
      break;
    case 'scramble':
      renderScrambleMode(commonContext);
      break;
    case 'cloze':
      renderClozeMode(commonContext);
      break;
    case 'structures':
      renderStructuresMode(commonContext);
      break;
    case 'dictation':
      renderDictationMode(commonContext);
      break;
    case 'roleplay':
      renderRoleplayMode(commonContext);
      break;
    case 'exam':
      renderExamMode(commonContext);
      break;
    default:
      State.view = 'menu';
      render();
  }
}

// ============================================================================
// VISTA 2: REPORTE POST-SESIÓN Y RE-ENTRENAMIENTO DE FALLOS
// ============================================================================
function renderPostSessionReport() {
  const rep = State.lastReport || {};
  const total = rep.total || 0;
  const correct = rep.correct || 0;
  const failedItems = Array.isArray(rep.failedItems) ? rep.failedItems : [];
  const pct = total > 0 ? Math.round((correct / total) * 100) : 100;

  // Si fue examen perfecto de una única isla, otorgar medalla
  let medalEarnedBanner = '';
  if (rep.mode === 'exam' && rep.isPerfect && rep.singleIslandId) {
    const newCount = Storage.incrementIslandMedal(rep.singleIslandId);
    const tier = Storage.getMedalTier(newCount);
    const islandObj = ALL_ISLANDS.find((i) => i.id === rep.singleIslandId);
    if (tier && islandObj) {
      medalEarnedBanner = `
        <div class="p-4 rounded-2xl border-2 ${tier.color} text-center space-y-1">
          <div class="text-3xl">${tier.icon}</div>
          <div class="font-extrabold text-sm">¡Medalla de ${tier.label} en ${escapeHtml(islandObj.name)}!</div>
          <div class="text-xs opacity-80">Exámenes perfectos en esta isla: ${newCount}</div>
        </div>
      `;
    }
  }

  appEl.innerHTML = `
    <div class="animate-view space-y-5 pt-2">
      <div class="bg-white rounded-3xl p-6 card-shadow border border-slate-200/80 text-center space-y-4">
        <div class="w-16 h-16 rounded-3xl mx-auto flex items-center justify-center ${
          failedItems.length === 0 ? 'bg-emerald-100 text-emerald-600' : 'bg-indigo-100 text-indigo-600'
        }">
          <i data-lucide="${failedItems.length === 0 ? 'award' : 'bar-chart-3'}" class="w-8 h-8"></i>
        </div>

        <div>
          <h2 class="text-2xl font-extrabold text-slate-900">
            ${rep.title || 'Sesión Completada'}
          </h2>
          <p class="text-sm text-slate-500 mt-1">
            ${rep.subtitle || `Has acertado ${correct} de ${total} (${pct}%)`}
          </p>
        </div>

        ${medalEarnedBanner}

        ${
          total > 0
            ? `<div class="grid grid-cols-3 gap-2 pt-2">
                <div class="p-3 rounded-2xl bg-slate-50">
                  <div class="text-lg font-extrabold text-slate-900">${total}</div>
                  <div class="text-[11px] font-semibold text-slate-400">Turnos</div>
                </div>
                <div class="p-3 rounded-2xl bg-emerald-50">
                  <div class="text-lg font-extrabold text-emerald-700">${correct}</div>
                  <div class="text-[11px] font-semibold text-emerald-600">Aciertos</div>
                </div>
                <div class="p-3 rounded-2xl bg-rose-50">
                  <div class="text-lg font-extrabold text-rose-700">${failedItems.length}</div>
                  <div class="text-[11px] font-semibold text-rose-600">Fallos</div>
                </div>
              </div>`
            : ''
        }
      </div>

      ${
        failedItems.length > 0
          ? `<div class="bg-white rounded-3xl p-5 card-shadow border border-slate-200/80 space-y-3">
              <div class="flex items-center justify-between">
                <h3 class="font-extrabold text-sm text-slate-900">Repaso de Fallos (${failedItems.length})</h3>
                <button id="btn-retry-failed" type="button"
                  class="tap-scale px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-extrabold flex items-center gap-1.5">
                  <i data-lucide="rotate-ccw" class="w-3.5 h-3.5 pointer-events-none"></i>
                  <span>Re-entrenar fallos</span>
                </button>
              </div>

              <div class="divide-y divide-slate-100">
                ${failedItems
                  .map(
                    (f) => `
                    <div class="py-3 flex items-center justify-between gap-3">
                      <div class="min-w-0">
                        ${
                          f.modeTag
                            ? `<span class="inline-block px-2 py-0.5 rounded-md bg-rose-50 text-rose-600 text-[10px] font-extrabold uppercase mb-1">${escapeHtml(f.modeTag)}</span>`
                            : ''
                        }
                        <div class="font-extrabold text-base text-slate-900">${escapeHtml(f.ko)}</div>
                        <div class="text-xs text-slate-500">${escapeHtml(f.es)}</div>
                      </div>
                      <button type="button" data-ko="${escapeHtml(f.ko)}"
                        class="report-audio-btn tap-scale p-2.5 rounded-xl bg-slate-100 text-slate-700 shrink-0">
                        <i data-lucide="volume-2" class="w-4 h-4 pointer-events-none"></i>
                      </button>
                    </div>
                  `
                  )
                  .join('')}
              </div>
            </div>`
          : ''
      }

      <button id="btn-report-home" type="button"
        class="tap-scale w-full py-4 rounded-2xl bg-slate-900 text-white font-extrabold text-sm">
        Volver al Menú Principal
      </button>
    </div>
  `;

  document.querySelectorAll('.report-audio-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => speakKorean(e.currentTarget.dataset.ko));
  });

  document.getElementById('btn-retry-failed')?.addEventListener('click', () => {
    // Deduplicar por id de frase
    const uniqueMap = new Map();
    failedItems.forEach((item) => {
      if (item.id && !uniqueMap.has(item.id)) uniqueMap.set(item.id, item);
    });
    const retryDeck = [...uniqueMap.values()];
    const retryMode = rep.mode === 'exam' ? 'flashcards' : rep.mode;
    startPracticeSession(retryMode, retryDeck, { targetSize: retryDeck.length });
  });

  document.getElementById('btn-report-home')?.addEventListener('click', () => {
    State.view = 'menu';
    State.activeMode = null;
    render();
  });
}

// ============================================================================
// VISTA 3: GESTOR DE FRASES (CONSULTA, EDICIÓN Y MARCADORES 📌)
// ============================================================================
function renderManager() {
  const vocab = getEffectiveVocab();
  const flags = new Set(Storage.getFlags());
  const srs = Storage.getAllSrs();
  const { island, onlyFlagged, search } = State.managerFilter;
  const query = search.trim().toLowerCase();

  const filtered = vocab.filter((item) => {
    if (island !== 'all' && item.island !== island) return false;
    if (onlyFlagged && !flags.has(item.id)) return false;
    if (query) {
      const hay = `${item.ko} ${item.rom} ${item.es} ${item.pron || ''}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  appEl.innerHTML = `
    <div class="animate-view space-y-4">
      <div class="flex items-center justify-between gap-3">
        <div class="flex items-center gap-2.5">
          <button id="mgr-back-btn" type="button"
            class="tap-scale p-2.5 rounded-xl bg-white card-shadow border border-slate-200 text-slate-700">
            <i data-lucide="arrow-left" class="w-5 h-5 pointer-events-none"></i>
          </button>
          <div>
            <h2 class="font-extrabold text-lg text-slate-900">Gestor de Frases</h2>
            <p class="text-xs text-slate-500">${filtered.length} mostradas de ${vocab.length}</p>
          </div>
        </div>
      </div>

      <!-- Filtros -->
      <div class="bg-white rounded-3xl p-4 card-shadow border border-slate-200/80 space-y-3">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <select id="mgr-island-select"
            class="w-full px-3 py-2.5 rounded-xl bg-slate-100 text-slate-800 font-bold text-sm outline-none">
            <option value="all" ${island === 'all' ? 'selected' : ''}>Todas las islas (${vocab.length})</option>
            ${ALL_ISLANDS.map(
              (isl) =>
                `<option value="${isl.id}" ${island === isl.id ? 'selected' : ''}>${isl.icon} ${escapeHtml(isl.name)}</option>`
            ).join('')}
          </select>

          <input id="mgr-search-input" type="search" value="${escapeHtml(search)}"
            placeholder="Buscar en coreano, romaji o español..."
            class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 text-slate-800 font-medium outline-none" />
        </div>

        <div class="flex items-center justify-between">
          <button id="mgr-flag-filter" type="button"
            class="tap-scale px-3 py-1.5 rounded-xl text-xs font-extrabold border transition flex items-center gap-1.5 ${
              onlyFlagged
                ? 'bg-amber-100 border-amber-300 text-amber-800'
                : 'bg-slate-50 border-slate-200 text-slate-600'
            }">
            <span>📌 Solo marcadas (${flags.size})</span>
          </button>
        </div>
      </div>

      <!-- Listado de Frases -->
      <div class="space-y-2.5">
        ${
          filtered.length === 0
            ? `<div class="bg-white rounded-3xl p-8 text-center text-sm text-slate-400 card-shadow">
                No hay frases que coincidan con el filtro actual.
              </div>`
            : filtered
                .map((item) => {
                  const isFlagged = flags.has(item.id);
                  const stat = srs[item.id] || { peso: 1, fallos: 0, aciertos: 0 };
                  const islObj = ALL_ISLANDS.find((i) => i.id === item.island);
                  return `
                    <div class="bg-white rounded-2xl p-4 card-shadow border border-slate-200/80 space-y-2">
                      <div class="flex items-start justify-between gap-2">
                        <div class="space-y-1 min-w-0">
                          <div class="flex flex-wrap items-center gap-1.5">
                            <span class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                              ${islObj ? `${islObj.icon} ${escapeHtml(islObj.name)}` : escapeHtml(item.island)}
                            </span>
                            <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-600">
                              Peso: ${stat.peso} · ✓${stat.aciertos} ✗${stat.fallos}
                            </span>
                            ${
                              item.isEdited
                                ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700">Editada</span>`
                                : ''
                            }
                          </div>

                          <div class="text-lg font-extrabold text-slate-900 pt-0.5">${escapeHtml(item.ko)}</div>
                          ${
                            State.prefs.showPron && item.pron
                              ? `<div class="text-xs font-bold text-emerald-600">[${escapeHtml(item.pron)}]</div>`
                              : ''
                          }
                          ${
                            State.prefs.showRomaji
                              ? `<div class="text-xs font-medium text-indigo-600">${escapeHtml(item.rom)}</div>`
                              : ''
                          }
                          <div class="text-sm text-slate-700">${escapeHtml(item.es)}</div>
                        </div>

                        <div class="flex flex-col gap-1.5 shrink-0">
                          <button type="button" data-ko="${escapeHtml(item.ko)}"
                            class="mgr-audio-btn tap-scale p-2.5 rounded-xl bg-slate-100 text-slate-700">
                            <i data-lucide="volume-2" class="w-4 h-4 pointer-events-none"></i>
                          </button>
                          <button type="button" data-id="${item.id}"
                            class="mgr-flag-btn tap-scale p-2.5 rounded-xl border text-xs font-bold ${
                              isFlagged
                                ? 'bg-amber-100 border-amber-300 text-amber-800'
                                : 'bg-white border-slate-200 text-slate-400'
                            }">
                            📌
                          </button>
                          <button type="button" data-id="${item.id}"
                            class="mgr-edit-btn tap-scale p-2.5 rounded-xl bg-indigo-50 text-indigo-600">
                            <i data-lucide="pencil" class="w-4 h-4 pointer-events-none"></i>
                          </button>
                        </div>
                      </div>
                    </div>
                  `;
                })
                .join('')
        }
      </div>
    </div>
  `;

  document.getElementById('mgr-back-btn')?.addEventListener('click', () => {
    State.view = 'menu';
    render();
  });

  document.getElementById('mgr-island-select')?.addEventListener('change', (e) => {
    State.managerFilter.island = e.target.value;
    render();
  });

  document.getElementById('mgr-search-input')?.addEventListener('input', (e) => {
    State.managerFilter.search = e.target.value;
    renderManager();
    window.lucide?.createIcons();
    const input = document.getElementById('mgr-search-input');
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  });

  document.getElementById('mgr-flag-filter')?.addEventListener('click', () => {
    State.managerFilter.onlyFlagged = !State.managerFilter.onlyFlagged;
    render();
  });

  document.querySelectorAll('.mgr-audio-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => speakKorean(e.currentTarget.dataset.ko));
  });

  document.querySelectorAll('.mgr-flag-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      Storage.toggleFlag(e.currentTarget.dataset.id);
      render();
    });
  });

  document.querySelectorAll('.mgr-edit-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const id = e.currentTarget.dataset.id;
      const item = vocab.find((v) => v.id === id);
      if (item) openEditPhraseModal(item);
    });
  });
}

function openEditPhraseModal(item) {
  modalEl.innerHTML = `
    <div id="edit-modal-bg" class="fixed inset-0 bg-slate-900/45 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div class="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl p-6 space-y-4 shadow-2xl">
        <div class="flex items-center justify-between">
          <h3 class="font-extrabold text-lg text-slate-900">Editar Frase (${escapeHtml(item.id)})</h3>
          <button id="close-edit-modal" type="button" class="p-2 rounded-xl bg-slate-100 text-slate-600">
            <i data-lucide="x" class="w-4 h-4 pointer-events-none"></i>
          </button>
        </div>

        <div class="space-y-3">
          <div>
            <label class="block text-xs font-bold text-slate-500 mb-1">Coreano (Hangul)</label>
            <input id="edit-ko" type="text" value="${escapeHtml(item.ko)}"
              class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 font-bold text-slate-900 outline-none" />
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-500 mb-1">Pronunciación Fonética Real (opcional)</label>
            <input id="edit-pron" type="text" value="${escapeHtml(item.pron || '')}"
              class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 font-medium text-emerald-700 outline-none" />
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-500 mb-1">Romanización</label>
            <input id="edit-rom" type="text" value="${escapeHtml(item.rom)}"
              class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 font-medium text-indigo-700 outline-none" />
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-500 mb-1">Traducción al Español</label>
            <input id="edit-es" type="text" value="${escapeHtml(item.es)}"
              class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 font-medium text-slate-900 outline-none" />
          </div>
        </div>

        <div class="flex gap-2 pt-2">
          ${
            item.isEdited
              ? `<button id="reset-edit-btn" type="button"
                  class="tap-scale px-4 py-3 rounded-2xl bg-rose-50 text-rose-600 font-bold text-xs">
                  Restaurar original
                </button>`
              : ''
          }
          <button id="save-edit-btn" type="button"
            class="tap-scale flex-1 py-3 rounded-2xl bg-indigo-600 text-white font-extrabold text-sm">
            Guardar cambios
          </button>
        </div>
      </div>
    </div>
  `;

  window.lucide?.createIcons();
  const close = () => {
    modalEl.innerHTML = '';
  };

  document.getElementById('close-edit-modal')?.addEventListener('click', close);
  document.getElementById('edit-modal-bg')?.addEventListener('click', (e) => {
    if (e.target.id === 'edit-modal-bg') close();
  });

  document.getElementById('reset-edit-btn')?.addEventListener('click', () => {
    Storage.resetPhraseEdit(item.id);
    close();
    render();
  });

  document.getElementById('save-edit-btn')?.addEventListener('click', () => {
    const ko = document.getElementById('edit-ko').value.trim();
    const pronRaw = document.getElementById('edit-pron').value.trim();
    const rom = document.getElementById('edit-rom').value.trim();
    const es = document.getElementById('edit-es').value.trim();

    if (!ko || !es) {
      alert('El texto en coreano y español son obligatorios.');
      return;
    }

    Storage.savePhraseEdit(item.id, {
      ko,
      pron: pronRaw || null,
      rom,
      es
    });
    close();
    render();
  });
}

init();