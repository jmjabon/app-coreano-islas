const STORAGE_KEY = 'hangul_flow_state_v1';

const DEFAULT_DATA = {
  srs: {}, // { [phraseId]: { peso: 1, fallos: 0, aciertos: 0 } }
  medals: {}, // { [islandId]: number (exámenes perfectos) }
  flags: [], // [phraseId] marcadas como duda/favorita (📌)
  edits: {}, // { [phraseId]: { ko, pron, rom, es } }
  prefs: {
    selectedIslands: [],
    isIslandsMenuOpen: true,
    sessionSize: 10,
    showRomaji: true,
    showPron: true,
    blindEs: false,
    blindKo: false
  }
};

function readStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_DATA);
    const parsed = JSON.parse(raw);
    return {
      srs: parsed.srs || {},
      medals: parsed.medals || {},
      flags: Array.isArray(parsed.flags) ? parsed.flags : [],
      edits: parsed.edits || {},
      prefs: {
        ...DEFAULT_DATA.prefs,
        ...(parsed.prefs || {})
      }
    };
  } catch (err) {
    console.error('Error leyendo localStorage:', err);
    return structuredClone(DEFAULT_DATA);
  }
}

function writeStore(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    console.error('Error guardando localStorage:', err);
  }
}

export const Storage = {
  getAll() {
    return readStore();
  },

  // --- PREFERENCIAS UI ---
  getPrefs() {
    return readStore().prefs;
  },

  updatePrefs(partial) {
    const data = readStore();
    data.prefs = { ...data.prefs, ...partial };
    writeStore(data);
    return data.prefs;
  },

  // --- SRS POR PESOS ---
  getPhraseStats(id) {
    const data = readStore();
    return data.srs[id] || { peso: 1, fallos: 0, aciertos: 0 };
  },

  getAllSrs() {
    return readStore().srs;
  },

  recordAttempt(id, isCorrect) {
    if (!id) return;
    const data = readStore();
    const current = data.srs[id] || { peso: 1, fallos: 0, aciertos: 0 };

    if (isCorrect) {
      current.aciertos += 1;
      current.peso = Math.max(1, current.peso - 1);
    } else {
      current.fallos += 1;
      current.peso += 2;
    }

    data.srs[id] = current;
    writeStore(data);
    return current;
  },

  // --- MARCADORES / DUDAS (📌) ---
  getFlags() {
    return readStore().flags;
  },

  isFlagged(id) {
    return readStore().flags.includes(id);
  },

  toggleFlag(id) {
    const data = readStore();
    const idx = data.flags.indexOf(id);
    if (idx === -1) {
      data.flags.push(id);
    } else {
      data.flags.splice(idx, 1);
    }
    writeStore(data);
    return idx === -1;
  },

  // --- EDICIONES PERSONALIZADAS DE FRASES ---
  getEdits() {
    return readStore().edits;
  },

  savePhraseEdit(id, fields) {
    const data = readStore();
    data.edits[id] = {
      ...(data.edits[id] || {}),
      ...fields
    };
    writeStore(data);
  },

  resetPhraseEdit(id) {
    const data = readStore();
    delete data.edits[id];
    writeStore(data);
  },

  // --- MEDALLAS POR ISLA ---
  getMedals() {
    return readStore().medals;
  },

  getIslandMedalCount(islandId) {
    return readStore().medals[islandId] || 0;
  },

  incrementIslandMedal(islandId) {
    if (!islandId) return 0;
    const data = readStore();
    data.medals[islandId] = (data.medals[islandId] || 0) + 1;
    writeStore(data);
    return data.medals[islandId];
  },

  getMedalTier(count) {
    if (count >= 10) return { tier: 'platino', label: 'Platino', icon: '💎', color: 'text-cyan-600 bg-cyan-50 border-cyan-200' };
    if (count >= 6) return { tier: 'oro', label: 'Oro', icon: '🥇', color: 'text-amber-600 bg-amber-50 border-amber-200' };
    if (count >= 3) return { tier: 'plata', label: 'Plata', icon: '🥈', color: 'text-slate-600 bg-slate-100 border-slate-300' };
    if (count >= 1) return { tier: 'bronce', label: 'Bronce', icon: '🥉', color: 'text-orange-700 bg-orange-50 border-orange-200' };
    return null;
  },

  // --- EXPORTAR / IMPORTAR BACKUP JSON ---
  exportBackup() {
    const data = readStore();
    const payload = {
      app: 'Hangul Flow',
      version: 1,
      exportedAt: new Date().toISOString(),
      state: data
    };
    const jsonString = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const today = new Date().toISOString().slice(0, 10);
    const filename = `hangul_flow_backup_${today}.json`;

    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  importBackup(rawJsonText) {
    const parsed = JSON.parse(rawJsonText);
    const incoming = parsed.state ? parsed.state : parsed;

    if (!incoming || typeof incoming !== 'object' || !incoming.srs || !incoming.medals) {
      throw new Error('El archivo seleccionado no es un respaldo válido de Hangul Flow.');
    }

    const restored = {
      srs: incoming.srs || {},
      medals: incoming.medals || {},
      flags: Array.isArray(incoming.flags) ? incoming.flags : [],
      edits: incoming.edits || {},
      prefs: {
        ...DEFAULT_DATA.prefs,
        ...(incoming.prefs || {})
      }
    };

    writeStore(restored);
    return restored;
  }
};