/**
 * Motor de Examen Reutilizable:
 * - Modo 1 ("placement"): Examen de Ubicación por materia (4-6 preguntas de básico a avanzado).
 * - Modo 2 ("skip"): Examen de Salto de Nivel ("⚡ Saltar aquí", 3-4 preguntas de nodos anteriores, aprueba con >= 75%).
 * - Modo 3 ("simulacro"): Evaluación Final escalable (hasta 20 preguntas balanceadas por unidad, 60s/pregunta entre 05:00 y 25:00) y nota sobre 100 (>= 51 aprueba).
 */

import { fetchSkillsDB } from "./api.js";
import { notifyMascotEvent } from "./mascot.js";
import {
  OPTION_LETTERS,
  STORAGE_KEY,
  appContext,
  dom,
  escapeHtml,
  findMateriaById,
  findSkillGlobal,
  formatMathTitleHtml,
  formatRichMathHtml,
  getActiveMateria,
  getAllStageSkills,
  getDiagnosticAreasForStage,
  getMateriaSkills,
  getMateriaUnidades,
  getShortSkillLabel,
  incrementMedallaCounter,
  launchConfetti,
  markPracticedToday,
  obtenerProgresoNodo,
  renderMath,
  renderRichMath,
  renderSkillsLoadError,
  resetState,
  saveState,
  showView,
  shuffleArrayFisherYates,
  shuffleQuestionOptions,
  state,
  updateGreetingUI,
  updateTopbar,
} from "./state.js";

const SIMULACRO_MAX_QUESTIONS = 20;
const SIMULACRO_SECONDS_PER_QUESTION = 60;
const SIMULACRO_MIN_DURATION_SECONDS = 300;
const SIMULACRO_MAX_DURATION_SECONDS = 1500;

export function computeSimulacroDurationSeconds(questionCount) {
  const count = Math.max(0, Number(questionCount) || 0);
  const raw = count * SIMULACRO_SECONDS_PER_QUESTION;
  return Math.max(
    SIMULACRO_MIN_DURATION_SECONDS,
    Math.min(SIMULACRO_MAX_DURATION_SECONDS, raw)
  );
}

const examSession = {
  mode: "placement", // "placement" | "skip" | "simulacro"
  materia: null,
  stageKey: null,
  targetSkill: null,
  targetUnit: null,
  targetIdx: -1,
  evaluatedSkills: [],
  questions: [],
  currentIndex: 0,
  selectedOption: null,
  selectedOptionIndex: -1,
  confirmed: false,
  answers: [],
  simulacroFilter: "all", // "all" | "review" | "passed"
  timerId: null,
  secondsLeft: 0,
  totalSeconds: 45,
  isGlobalTimer: false,
};

function attachShuffledOptions(questionObj) {
  const shuffled = shuffleQuestionOptions(
    questionObj.opciones,
    questionObj.respuesta_correcta
  );
  return {
    ...questionObj,
    opciones: shuffled.opciones,
    opciones_meta: shuffled.opcionesMeta,
    respuesta_correcta: shuffled.respuesta_correcta,
    indice_correcto: shuffled.indice_correcto,
  };
}

async function ensureSkillsLoaded() {
  if (appContext.skillsDB) return true;
  try {
    appContext.skillsDB = await fetchSkillsDB();
    appContext.skillsLoadFailed = false;
    return true;
  } catch (error) {
    console.error(error);
    renderSkillsLoadError(error.message);
    return false;
  }
}

function buildPlacementQuestionsForMateria(materia) {
  const skills = getMateriaSkills(materia);
  const bank = Array.isArray(materia?.preguntas_examen) ? materia.preguntas_examen : [];

  if (bank.length >= 4) {
    let selectedBank = bank;
    if (bank.length > 6) {
      // Seleccionar 6 preguntas espaciadas uniformemente desde el inicio hasta la última unidad
      const indices = new Set();
      for (let k = 0; k < 6; k += 1) {
        const idx = Math.round((k * (bank.length - 1)) / 5);
        indices.add(idx);
      }
      selectedBank = Array.from(indices)
        .sort((a, b) => a - b)
        .map((i) => bank[i]);
    }

    return selectedBank.map((q, idx) =>
      attachShuffledOptions({
        id: q.id || `placement_${materia.id}_${idx + 1}`,
        skill_id: q.skill_id || skills[Math.min(idx, skills.length - 1)]?.id || "",
        nivel_nodo: Number(q.nivel_nodo || idx + 1),
        tema: q.tema || skills[Math.min(idx, skills.length - 1)]?.nombre || materia.nombre,
        area: q.area || skills[Math.min(idx, skills.length - 1)]?.area || materia.nombre,
        tiempo_segundos: Number(q.tiempo_segundos) || 45,
        enunciado_latex: q.enunciado_latex || "",
        opciones: Array.isArray(q.opciones) ? q.opciones : [],
        respuesta_correcta: q.respuesta_correcta ?? "",
        explicacion_breve: q.explicacion_breve || "",
      })
    );
  }

  return skills.map((s, idx) => {
    const p1 = s.paso1_concepto || {};
    return attachShuffledOptions({
      id: `placement_fallback_${s.id}`,
      skill_id: s.id,
      nivel_nodo: idx + 1,
      tema: s.nombre,
      area: s.area || materia.nombre,
      tiempo_segundos: 45,
      enunciado_latex: p1.enunciado_latex || "",
      opciones: Array.isArray(p1.opciones) ? p1.opciones : [],
      respuesta_correcta: p1.respuesta_correcta ?? "",
      explicacion_breve: p1.explicacion || "",
    });
  });
}

function buildSkipQuestionsForTarget(materia, targetIdx, requiredBaseIds = []) {
  const skills = getMateriaSkills(materia);
  const ownSkillIds = new Set(skills.map((s) => s.id));
  const previousAll = skills.slice(0, Math.max(1, targetIdx));
  const requiredSet = new Set(
    (Array.isArray(requiredBaseIds) ? requiredBaseIds : []).filter((id) =>
      ownSkillIds.has(id)
    )
  );

  const prioritizedSkills = [
    ...previousAll.filter((s) => requiredSet.has(s.id)),
    ...previousAll.filter((s) => !requiredSet.has(s.id)),
  ];

  const activeIdx = skills.findIndex((s) => {
    const st = state.nodos_estado[s.id];
    return st === "active" || st === "blocker";
  });

  const startIdx = activeIdx >= 0 && activeIdx < targetIdx ? activeIdx : 0;
  let priorSkills = skills.slice(startIdx, targetIdx);
  if (priorSkills.length === 0) {
    priorSkills = previousAll;
  }

  const priorIds = new Set(priorSkills.map((s) => s.id));
  const bank = Array.isArray(materia?.preguntas_examen) ? materia.preguntas_examen : [];
  const selected = [];
  const usedPrompts = new Set();

  // 1. Preguntas del banco asociadas primero a bases requeridas o nodos previos
  bank.forEach((q) => {
    if (selected.length >= 4) return;
    if (
      (requiredSet.has(q.skill_id) || priorIds.has(q.skill_id)) &&
      q.enunciado_latex &&
      !usedPrompts.has(q.enunciado_latex)
    ) {
      usedPrompts.add(q.enunciado_latex);
      selected.push({
        id: q.id || `skip_bank_${selected.length + 1}`,
        skill_id: q.skill_id,
        tema: q.tema || materia.nombre,
        area: q.area || materia.nombre,
        tiempo_segundos: Number(q.tiempo_segundos) || 45,
        enunciado_latex: q.enunciado_latex,
        opciones: Array.isArray(q.opciones) ? q.opciones : [],
        respuesta_correcta: q.respuesta_correcta,
        explicacion_breve: q.explicacion_breve || "",
      });
    }
  });

  // 2. Completar hasta 4 preguntas usando paso1_concepto de bases requeridas y nodos previos
  prioritizedSkills.forEach((s) => {
    if (selected.length >= 4) return;
    const p1 = s.paso1_concepto;
    if (p1 && p1.enunciado_latex && !usedPrompts.has(p1.enunciado_latex)) {
      usedPrompts.add(p1.enunciado_latex);
      selected.push({
        id: `skip_p1_${s.id}`,
        skill_id: s.id,
        tema: s.nombre,
        area: s.area || materia.nombre,
        tiempo_segundos: 45,
        enunciado_latex: p1.enunciado_latex,
        opciones: Array.isArray(p1.opciones) ? p1.opciones : [],
        respuesta_correcta: p1.respuesta_correcta,
        explicacion_breve: p1.explicacion || "",
      });
    }
  });

  // 3. Fallback con cualquier pregunta restante de unidades anteriores si aún hay menos de 3
  if (selected.length < 3) {
    bank.forEach((q) => {
      if (selected.length >= 4) return;
      if (
        previousAll.some((s) => s.id === q.skill_id) &&
        q.enunciado_latex &&
        !usedPrompts.has(q.enunciado_latex)
      ) {
        usedPrompts.add(q.enunciado_latex);
        selected.push({
          id: q.id || `skip_extra_${selected.length + 1}`,
          skill_id: q.skill_id,
          tema: q.tema || materia.nombre,
          area: q.area || materia.nombre,
          tiempo_segundos: Number(q.tiempo_segundos) || 45,
          enunciado_latex: q.enunciado_latex,
          opciones: Array.isArray(q.opciones) ? q.opciones : [],
          respuesta_correcta: q.respuesta_correcta,
          explicacion_breve: q.explicacion_breve || "",
        });
      }
    });
  }

  return {
    questions: selected.slice(0, 4).map(attachShuffledOptions),
    evaluatedSkills: priorSkills,
  };
}

export async function startPlacementExam(materiaId = state.materia_activa) {
  if (!(await ensureSkillsLoaded())) return;

  const found =
    findMateriaById(materiaId) ||
    (() => {
      const active = getActiveMateria();
      return active ? { materia: active, stageKey: state.etapa || "pre_u" } : null;
    })();

  if (!found || !found.materia) return;

  const { materia, stageKey } = found;
  const questions = buildPlacementQuestionsForMateria(materia);
  if (questions.length === 0) return;

  stopDiagnosticTimer();
  state.etapa = stageKey;
  state.materia_activa = materia.id;
  saveState();

  Object.assign(examSession, {
    mode: "placement",
    materia,
    stageKey,
    targetSkill: null,
    targetIdx: -1,
    evaluatedSkills: getMateriaSkills(materia),
    questions,
    currentIndex: 0,
    selectedOption: null,
    confirmed: false,
    answers: [],
    timerId: null,
    secondsLeft: 0,
    totalSeconds: 45,
    isGlobalTimer: false,
  });

  if (dom["diag-mode-kicker"]) {
    dom["diag-mode-kicker"].textContent = `🎯 EXAMEN DE UBICACIÓN · ${materia.codigo || materia.nombre.toUpperCase()}`;
  }
  if (dom["diag-exam-title"]) {
    dom["diag-exam-title"].textContent = `Ubicación en ${materia.nombre}`;
  }
  if (dom["diag-footer-hint"]) {
    dom["diag-footer-hint"].innerHTML =
      `<i class="bi bi-lightning-charge-fill text-warning me-1"></i>Responde de básico a avanzado para desbloquear en verde los temas que ya dominas.`;
  }

  dom["diagnostic-quiz-panel"]?.classList.remove("d-none");
  dom["diagnostic-results-panel"]?.classList.add("d-none");

  updateGreetingUI();
  updateTopbar();
  showView("diagnostic");
  renderExamQuestion();
}

export async function startSkipExam(targetSkillId) {
  if (!(await ensureSkillsLoaded())) return;

  const found = findSkillGlobal(targetSkillId);
  if (!found) return;

  const { skill: targetSkill, materia, stageKey } = found;
  const skills = getMateriaSkills(materia);
  const targetIdx = skills.findIndex((s) => s.id === targetSkill.id);
  if (targetIdx < 1) return;

  const { questions, evaluatedSkills } = buildSkipQuestionsForTarget(materia, targetIdx);
  if (questions.length === 0) return;

  stopDiagnosticTimer();
  state.etapa = stageKey;
  state.materia_activa = materia.id;
  saveState();

  Object.assign(examSession, {
    mode: "skip",
    materia,
    stageKey,
    targetSkill,
    targetUnit: null,
    targetIdx,
    evaluatedSkills,
    questions,
    currentIndex: 0,
    selectedOption: null,
    confirmed: false,
    answers: [],
    timerId: null,
    secondsLeft: 0,
    totalSeconds: 45,
    isGlobalTimer: false,
  });

  if (dom["diag-mode-kicker"]) {
    dom["diag-mode-kicker"].textContent = `⚡ SALTO DE NIVEL · NODO #${targetSkill.ranking_criticidad}`;
  }
  if (dom["diag-exam-title"]) {
    dom["diag-exam-title"].textContent = `Saltar a: ${targetSkill.nombre}`;
  }
  if (dom["diag-footer-hint"]) {
    dom["diag-footer-hint"].innerHTML =
      `<i class="bi bi-shield-fill-check text-primary me-1"></i>Aprueba con <strong>&ge; 75%</strong> para desbloquear los temas anteriores y activar este nodo.`;
  }

  dom["diagnostic-quiz-panel"]?.classList.remove("d-none");
  dom["diagnostic-results-panel"]?.classList.add("d-none");

  updateGreetingUI();
  updateTopbar();
  showView("diagnostic");
  renderExamQuestion();
}

export async function startSkipUnitExam(materiaId, unitId) {
  if (!(await ensureSkillsLoaded())) return;

  const found = findMateriaById(materiaId);
  if (!found || !found.materia) return;

  const { materia, stageKey } = found;
  const unidades = getMateriaUnidades(materia);
  const unit = unidades.find((u) => u.id === unitId);
  if (!unit || !Array.isArray(unit.nodos_ids) || unit.nodos_ids.length === 0) return;

  const skills = getMateriaSkills(materia);
  const firstNodeId = unit.nodos_ids[0];
  const targetIdx = skills.findIndex((s) => s.id === firstNodeId);
  const targetSkill = targetIdx >= 0 ? skills[targetIdx] : null;
  if (!targetSkill || targetIdx < 1) return;

  const requiredBaseIds = (unit.bases_requeridas || []).map((b) => b.id);
  const { questions, evaluatedSkills } = buildSkipQuestionsForTarget(
    materia,
    targetIdx,
    requiredBaseIds
  );
  if (questions.length === 0) return;

  stopDiagnosticTimer();
  state.etapa = stageKey;
  state.materia_activa = materia.id;
  saveState();

  Object.assign(examSession, {
    mode: "skip",
    materia,
    stageKey,
    targetSkill,
    targetUnit: unit,
    targetIdx,
    evaluatedSkills,
    questions,
    currentIndex: 0,
    selectedOption: null,
    confirmed: false,
    answers: [],
    timerId: null,
    secondsLeft: 0,
    totalSeconds: 45,
    isGlobalTimer: false,
  });

  if (dom["diag-mode-kicker"]) {
    dom["diag-mode-kicker"].textContent = `⚡ VALIDAR BASES · ${materia.nombre.toUpperCase()}`;
  }
  if (dom["diag-exam-title"]) {
    dom["diag-exam-title"].textContent = `Adelantar a: ${unit.titulo}`;
  }
  if (dom["diag-footer-hint"]) {
    dom["diag-footer-hint"].innerHTML =
      `<i class="bi bi-shield-fill-check text-primary me-1"></i>Aprueba con <strong>&ge; 75%</strong> para desbloquear las unidades anteriores en verde y activar <strong>${escapeHtml(unit.titulo)}</strong>.`;
  }

  dom["diagnostic-quiz-panel"]?.classList.remove("d-none");
  dom["diagnostic-results-panel"]?.classList.add("d-none");

  updateGreetingUI();
  updateTopbar();
  showView("diagnostic");
  renderExamQuestion();
}

export async function startDiagnosticForStage(stageKey = state.etapa || "pre_u") {
  if (!(await ensureSkillsLoaded())) return;
  state.etapa = stageKey;
  const mat = getActiveMateria();
  if (mat) {
    await startPlacementExam(mat.id);
  }
}

function shuffleArray(list) {
  return shuffleArrayFisherYates(list);
}

export function buildSimulacroQuestionsForMateria(materia) {
  const skills = getMateriaSkills(materia);
  const bank = Array.isArray(materia?.preguntas_examen) ? materia.preguntas_examen : [];
  const sourcePool = [];
  const seenPrompts = new Set();

  bank.forEach((q, idx) => {
    const prompt = String(q.enunciado_latex || "").trim();
    if (!prompt || seenPrompts.has(prompt)) return;
    seenPrompts.add(prompt);
    const linkedSkill =
      skills.find((s) => s.id === q.skill_id) ||
      skills[Math.min(idx, Math.max(0, skills.length - 1))];
    sourcePool.push({
      id: q.id || `sim_bank_${materia.id}_${idx + 1}`,
      skill_id: q.skill_id || linkedSkill?.id || "",
      tema: q.tema || linkedSkill?.nombre || materia.nombre,
      area: q.area || linkedSkill?.area || materia.nombre,
      tiempo_segundos: SIMULACRO_MIN_DURATION_SECONDS,
      enunciado_latex: prompt,
      opciones: Array.isArray(q.opciones) ? q.opciones : [],
      respuesta_correcta: q.respuesta_correcta || "",
      explicacion_breve: q.explicacion_breve || "",
    });
  });

  if (sourcePool.length === 0) {
    skills.forEach((s) => {
      const p1 = s.paso1_concepto || {};
      const prompt = String(p1.enunciado_latex || p1.pregunta_latex || "").trim();
      if (!prompt || seenPrompts.has(prompt)) return;
      seenPrompts.add(prompt);
      sourcePool.push({
        id: `sim_p1_${s.id}`,
        skill_id: s.id,
        tema: s.nombre,
        area: s.area || materia.nombre,
        tiempo_segundos: SIMULACRO_MIN_DURATION_SECONDS,
        enunciado_latex: prompt,
        opciones: Array.isArray(p1.opciones) ? p1.opciones : [],
        respuesta_correcta: p1.respuesta_correcta || "",
        explicacion_breve: p1.explicacion || "",
      });
    });
  }

  // Agrupar preguntas por unidad (usando materia.unidades[].nodos_ids) con bucket de respaldo
  const unidades = getMateriaUnidades(materia);
  const skillToUnitId = new Map();
  const unitBuckets = new Map();
  unidades.forEach((u, uIdx) => {
    const unitKey = String(u?.id || `unit_${uIdx + 1}`);
    if (!unitBuckets.has(unitKey)) unitBuckets.set(unitKey, []);
    (Array.isArray(u?.nodos_ids) ? u.nodos_ids : []).forEach((nodeId) => {
      if (nodeId) skillToUnitId.set(String(nodeId), unitKey);
    });
  });
  const fallbackBucketKey = "__otras__";
  unitBuckets.set(fallbackBucketKey, []);

  sourcePool.forEach((q) => {
    const unitKey = skillToUnitId.get(String(q.skill_id || "")) || fallbackBucketKey;
    if (!unitBuckets.has(unitKey)) unitBuckets.set(unitKey, []);
    unitBuckets.get(unitKey).push(q);
  });

  let selected = [];
  if (sourcePool.length <= SIMULACRO_MAX_QUESTIONS) {
    selected = shuffleArray(sourcePool);
  } else {
    const activeBuckets = shuffleArray(
      Array.from(unitBuckets.values())
        .filter((bucket) => bucket.length > 0)
        .map((bucket) => shuffleArray(bucket))
    );
    const seenIds = new Set();
    let round = 0;

    while (selected.length < SIMULACRO_MAX_QUESTIONS) {
      let addedInRound = false;
      for (let b = 0; b < activeBuckets.length; b += 1) {
        if (selected.length >= SIMULACRO_MAX_QUESTIONS) break;
        const candidate = activeBuckets[b][round];
        if (!candidate) continue;
        if (!seenIds.has(candidate.id)) {
          seenIds.add(candidate.id);
          selected.push(candidate);
          addedInRound = true;
        }
      }
      if (!addedInRound) break;
      round += 1;
    }

    selected = shuffleArray(selected);
  }

  const totalDurationSeconds = computeSimulacroDurationSeconds(selected.length);
  return selected.map((q) =>
    attachShuffledOptions({
      ...q,
      tiempo_segundos: totalDurationSeconds,
    })
  );
}

export async function startSimulacroExam(materiaId = state.materia_activa) {
  if (!(await ensureSkillsLoaded())) return;

  const found =
    findMateriaById(materiaId) ||
    (() => {
      const active = getActiveMateria();
      return active ? { materia: active, stageKey: state.etapa || "pre_u" } : null;
    })();

  if (!found || !found.materia) return;

  const { materia, stageKey } = found;
  const questions = buildSimulacroQuestionsForMateria(materia);
  if (questions.length === 0) return;

  const totalDurationSeconds = computeSimulacroDurationSeconds(questions.length);

  stopDiagnosticTimer();
  state.etapa = stageKey;
  state.materia_activa = materia.id;
  saveState();

  Object.assign(examSession, {
    mode: "simulacro",
    materia,
    stageKey,
    targetSkill: null,
    targetIdx: -1,
    evaluatedSkills: getMateriaSkills(materia),
    questions,
    currentIndex: 0,
    selectedOption: null,
    confirmed: false,
    answers: [],
    timerId: null,
    secondsLeft: totalDurationSeconds,
    totalSeconds: totalDurationSeconds,
    isGlobalTimer: true,
  });

  if (dom["diag-mode-kicker"]) {
    dom["diag-mode-kicker"].textContent = `🏆 EVALUACIÓN FINAL · ${materia.codigo || materia.nombre.toUpperCase()}`;
  }
  if (dom["diag-exam-title"]) {
    dom["diag-exam-title"].textContent = `Evaluación Final: ${materia.nombre}`;
  }
  if (dom["diag-footer-hint"]) {
    dom["diag-footer-hint"].innerHTML =
      `<i class="bi bi-trophy-fill text-warning me-1"></i>Nota mínima de aprobación: <strong>51 / 100</strong> (+100 XP al aprobar).`;
  }

  dom["diagnostic-quiz-panel"]?.classList.remove("d-none");
  dom["diagnostic-results-panel"]?.classList.add("d-none");

  updateGreetingUI();
  updateTopbar();
  showView("diagnostic");
  startGlobalSimulacroTimer(totalDurationSeconds);
  renderExamQuestion();
}

function renderExamQuestion() {
  const questions = examSession.questions;
  const idx = examSession.currentIndex;
  const q = questions[idx];
  if (!q) return;

  examSession.selectedOption = null;
  examSession.selectedOptionIndex = -1;
  examSession.confirmed = false;

  if (dom["diag-current-num"]) dom["diag-current-num"].textContent = String(idx + 1);
  if (dom["diag-total-num"]) dom["diag-total-num"].textContent = String(questions.length);
  if (dom["diag-area-badge"]) {
    dom["diag-area-badge"].innerHTML = formatMathTitleHtml(q.tema || q.area || "General");
    renderMath(dom["diag-area-badge"]);
  }

  renderDiagnosticDots();

  if (dom["diag-question-latex"]) {
    renderRichMath(dom["diag-question-latex"], q.enunciado_latex || "");
  }

  if (dom["diag-feedback-box"]) {
    dom["diag-feedback-box"].className = "feedback-banner d-none mb-4";
    dom["diag-feedback-box"].textContent = "";
  }

  if (dom["btn-diag-next"]) {
    dom["btn-diag-next"].disabled = true;
    dom["btn-diag-next"].innerHTML =
      'Confirmar Respuesta <i class="bi bi-check2-circle ms-1"></i>';
  }

  const optionsContainer = dom["diag-options-container"];
  if (optionsContainer) {
    optionsContainer.innerHTML = "";
    const optionItems = Array.isArray(q.opciones_meta)
      ? q.opciones_meta
      : (q.opciones || []).map((texto) => ({
          texto,
          esCorrecta: texto === q.respuesta_correcta,
        }));

    optionItems.forEach((optItem, optIdx) => {
      const optionText = optItem.texto;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-card";
      btn.dataset.option = optionText;
      btn.dataset.optionIndex = String(optIdx);

      const keySpan = document.createElement("span");
      keySpan.className = "option-key";
      keySpan.textContent = OPTION_LETTERS[optIdx] || String(optIdx + 1);

      const textSpan = document.createElement("span");
      textSpan.className = "option-label";
      textSpan.innerHTML = formatRichMathHtml(optionText);

      btn.appendChild(keySpan);
      btn.appendChild(textSpan);

      btn.addEventListener("click", () => {
        if (examSession.confirmed) return;
        examSession.selectedOption = optionText;
        examSession.selectedOptionIndex = optIdx;
        Array.from(optionsContainer.children).forEach((el) => {
          el.classList.toggle("selected", el === btn);
        });
        if (dom["btn-diag-next"]) dom["btn-diag-next"].disabled = false;
      });

      optionsContainer.appendChild(btn);
    });

    renderMath(optionsContainer);
  }

  if (!examSession.isGlobalTimer) {
    startQuestionTimer(Number(q.tiempo_segundos) || 45);
  }
}

function renderDiagnosticDots() {
  const container = dom["diag-step-dots"];
  if (!container) return;
  container.innerHTML = "";

  examSession.questions.forEach((_q, i) => {
    const dot = document.createElement("span");
    dot.className = "diag-dot";
    const prevAnswer = examSession.answers[i];
    if (prevAnswer) {
      dot.classList.add(prevAnswer.isCorrect ? "is-correct" : "is-wrong");
    } else if (i === examSession.currentIndex) {
      dot.classList.add("is-current");
    }
    container.appendChild(dot);
  });
}

function startQuestionTimer(seconds) {
  stopDiagnosticTimer();
  examSession.isGlobalTimer = false;
  examSession.totalSeconds = seconds;
  examSession.secondsLeft = seconds;
  updateTimerUI();

  examSession.timerId = window.setInterval(() => {
    examSession.secondsLeft = Math.max(0, examSession.secondsLeft - 1);
    updateTimerUI();
    if (examSession.secondsLeft <= 0) {
      stopDiagnosticTimer();
      if (!examSession.confirmed) {
        evaluateCurrentExamQuestion(true);
      }
    }
  }, 1000);
}

function startGlobalSimulacroTimer(totalSeconds = SIMULACRO_MIN_DURATION_SECONDS) {
  stopDiagnosticTimer();
  const safeTotal = Math.max(
    SIMULACRO_MIN_DURATION_SECONDS,
    Math.min(
      SIMULACRO_MAX_DURATION_SECONDS,
      Math.floor(Number(totalSeconds) || SIMULACRO_MIN_DURATION_SECONDS)
    )
  );
  examSession.isGlobalTimer = true;
  examSession.totalSeconds = safeTotal;
  examSession.secondsLeft = safeTotal;
  updateTimerUI();

  examSession.timerId = window.setInterval(() => {
    examSession.secondsLeft = Math.max(0, examSession.secondsLeft - 1);
    updateTimerUI();
    if (examSession.secondsLeft <= 0) {
      stopDiagnosticTimer();
      autoSubmitSimulacroOnTimeout();
    }
  }, 1000);
}

function formatCountdownClock(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function stopDiagnosticTimer() {
  if (examSession.timerId !== null) {
    window.clearInterval(examSession.timerId);
    examSession.timerId = null;
  }
}

function updateTimerUI() {
  const left = examSession.secondsLeft;
  const total = Math.max(1, examSession.totalSeconds);
  const pct = Math.max(0, Math.min(100, Math.round((left / total) * 100)));

  if (dom["diag-timer-text"]) {
    dom["diag-timer-text"].textContent = examSession.isGlobalTimer
      ? formatCountdownClock(left)
      : `${left}s`;
  }
  if (dom["diag-timer-bar"]) {
    dom["diag-timer-bar"].style.width = `${pct}%`;
    dom["diag-timer-bar"].classList.toggle("timer-warning", pct <= 35 && pct > 15);
    dom["diag-timer-bar"].classList.toggle("timer-danger", pct <= 15);
  }
  if (dom["diag-timer-pill"]) {
    dom["diag-timer-pill"].classList.toggle("timer-warning", pct <= 35 && pct > 15);
    dom["diag-timer-pill"].classList.toggle("timer-danger", pct <= 15);
  }
}

export function handleDiagnosticNext() {
  if (!examSession.confirmed) {
    if (examSession.selectedOption === null) return;
    evaluateCurrentExamQuestion(false);
    return;
  }

  if (examSession.currentIndex + 1 < examSession.questions.length) {
    examSession.currentIndex += 1;
    renderExamQuestion();
  } else if (examSession.mode === "skip") {
    finishSkipExam();
  } else if (examSession.mode === "simulacro") {
    finishSimulacroExam(false);
  } else {
    finishPlacementExam();
  }
}

function evaluateCurrentExamQuestion(timedOut) {
  if (!examSession.isGlobalTimer) {
    stopDiagnosticTimer();
  }
  examSession.confirmed = true;

  const q = examSession.questions[examSession.currentIndex];
  const selected = timedOut ? null : examSession.selectedOption;
  const selectedIdx = timedOut ? -1 : examSession.selectedOptionIndex;
  const hasValidCorrectIdx =
    typeof q.indice_correcto === "number" && q.indice_correcto >= 0;
  const isCorrect = timedOut
    ? false
    : hasValidCorrectIdx
      ? selectedIdx === q.indice_correcto
      : Boolean(selected && selected === q.respuesta_correcta);

  examSession.answers[examSession.currentIndex] = {
    id: q.id,
    skill_id: q.skill_id,
    tema: q.tema,
    area: q.area,
    isCorrect,
    timedOut,
  };

  if (isCorrect && examSession.mode !== "simulacro") {
    state.xp += 15;
    updateTopbar();
    saveState();
  }

  const optionsContainer = dom["diag-options-container"];
  if (optionsContainer) {
    Array.from(optionsContainer.children).forEach((btn, optIdx) => {
      btn.disabled = true;
      const optValue = btn.dataset.option;
      const isOptionCorrect = hasValidCorrectIdx
        ? optIdx === q.indice_correcto
        : optValue === q.respuesta_correcta;
      const isOptionSelected =
        selectedIdx >= 0 ? optIdx === selectedIdx : optValue === selected;
      if (isOptionCorrect) {
        btn.classList.add("is-correct");
      } else if (isOptionSelected && !isCorrect) {
        btn.classList.add("is-wrong");
      }
    });
  }

  const feedbackBox = dom["diag-feedback-box"];
  if (feedbackBox) {
    feedbackBox.classList.remove("d-none", "is-success", "is-error");
    feedbackBox.classList.add(isCorrect ? "is-success" : "is-error");
    const prefix = timedOut
      ? "⏰ Tiempo agotado. "
      : isCorrect
        ? examSession.mode === "simulacro"
          ? "✅ ¡Correcto! "
          : "✅ ¡Correcto! (+15 XP) "
        : "❌ Respuesta incorrecta. ";
    feedbackBox.innerHTML = `<strong>${escapeHtml(prefix)}</strong>${formatRichMathHtml(q.explicacion_breve || "")}`;
    renderMath(feedbackBox);
  }

  renderDiagnosticDots();

  if (dom["btn-diag-next"]) {
    const isLast = examSession.currentIndex + 1 >= examSession.questions.length;
    dom["btn-diag-next"].disabled = false;
    dom["btn-diag-next"].innerHTML = isLast
      ? 'Ver Resultados <i class="bi bi-award-fill ms-1"></i>'
      : 'Siguiente Pregunta <i class="bi bi-arrow-right ms-1"></i>';
  }
}

const RADAR_MAX_AXES = 6;

/**
 * Divide o acorta una etiqueta de eje de Radar en máximo 2 líneas cortas
 * para evitar solapamientos y recortes en pantallas móviles (360px-400px).
 */
export function formatRadarAxisLabel(rawLabel, { isMobile = false } = {}) {
  const cleaned = String(rawLabel || "Tema")
    .replace(/^Unidad\s+\d+\s*[:.\-–—]\s*/i, "")
    .replace(/\([^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const maxLineLen = isMobile ? 12 : 16;
  if (cleaned.length <= maxLineLen) return cleaned;

  const words = cleaned.split(" ");
  const lines = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word.length > maxLineLen ? `${word.slice(0, maxLineLen - 1)}…` : word;
      continue;
    }
    if (`${current} ${word}`.length <= maxLineLen) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      if (lines.length === 1) {
        current = word.length > maxLineLen ? `${word.slice(0, maxLineLen - 1)}…` : word;
      } else {
        current = "";
        break;
      }
    }
  }

  if (current && lines.length < 2) {
    lines.push(current);
  }

  if (lines.length === 2) {
    const joined = lines.join(" ");
    if (joined.length < cleaned.length && !lines[1].endsWith("…")) {
      lines[1] =
        lines[1].length >= maxLineLen
          ? `${lines[1].slice(0, maxLineLen - 1).trim()}…`
          : `${lines[1]}…`;
    }
    return lines;
  }

  return lines[0] || cleaned.slice(0, maxLineLen);
}

/**
 * Construye los ejes del gráfico Radar ESTRICTAMENTE para la materia evaluada/seleccionada,
 * agrupando por sus unidades (4-6 ejes) o áreas/temas propios si tiene menos de 3 unidades.
 */
export function buildMateriaRadarData(
  materia,
  { answers = null, useAnswers = false } = {}
) {
  const rawLabels = [];
  const scoreMap = {};
  const fullLabels = {};
  const fullLabelsList = [];

  if (!materia) {
    return { rawLabels, scoreMap, fullLabels, fullLabelsList };
  }

  const skills = getMateriaSkills(materia);
  const unidades = getMateriaUnidades(materia);
  const validAnswers = Array.isArray(answers) ? answers.filter(Boolean) : [];

  const computeScoreForNodeIds = (nodeIds, fallbackNames = []) => {
    const idSet = new Set((nodeIds || []).map((id) => String(id)));
    const nameSet = new Set(
      (fallbackNames || []).map((n) => String(n || "").trim().toLowerCase()).filter(Boolean)
    );

    if (useAnswers && validAnswers.length > 0) {
      const matched = validAnswers.filter(
        (ans) =>
          (ans.skill_id && idSet.has(String(ans.skill_id))) ||
          (ans.tema && nameSet.has(String(ans.tema).trim().toLowerCase()))
      );
      if (matched.length > 0) {
        const okCount = matched.filter((a) => a.isCorrect).length;
        return Math.round((okCount / matched.length) * 100);
      }
    }

    if (nodeIds.length === 0) return 0;
    const sumPct = nodeIds.reduce(
      (acc, id) => acc + obtenerProgresoNodo(id, state).percent,
      0
    );
    return Math.max(0, Math.min(100, Math.round(sumPct / nodeIds.length)));
  };

  const addAxis = (keyBase, fullTitle, score) => {
    let key = String(keyBase || "Tema").trim() || "Tema";
    let suffix = 2;
    while (Object.prototype.hasOwnProperty.call(scoreMap, key)) {
      key = `${keyBase} (${suffix})`;
      suffix += 1;
    }
    rawLabels.push(key);
    scoreMap[key] = score;
    fullLabels[key] = fullTitle || key;
    fullLabelsList.push(fullTitle || key);
  };

  // 1. Preferir unidades de la materia (idealmente 3 a 6 ejes limpios)
  if (unidades.length >= 3) {
    const skillById = new Map(skills.map((s) => [s.id, s]));
    unidades.slice(0, RADAR_MAX_AXES).forEach((unit) => {
      const nodeIds = Array.isArray(unit.nodos_ids) ? unit.nodos_ids : [];
      const names = nodeIds.map((id) => skillById.get(id)?.nombre).filter(Boolean);
      const shortTitle =
        String(unit.titulo || "Unidad")
          .replace(/^Unidad\s+\d+\s*[:.\-–—]\s*/i, "")
          .trim() || unit.titulo;
      addAxis(shortTitle, unit.titulo, computeScoreForNodeIds(nodeIds, names));
    });
    return { rawLabels, scoreMap, fullLabels, fullLabelsList };
  }

  // 2. Si tiene < 3 unidades, agrupar por áreas propias de la materia (si hay 3..6)
  const areaBuckets = new Map();
  skills.forEach((s) => {
    const areaName = String(s.area || materia.nombre || "General").trim();
    if (!areaBuckets.has(areaName)) areaBuckets.set(areaName, []);
    areaBuckets.get(areaName).push(s);
  });

  if (areaBuckets.size >= 3 && areaBuckets.size <= RADAR_MAX_AXES) {
    areaBuckets.forEach((areaSkills, areaName) => {
      const nodeIds = areaSkills.map((s) => s.id);
      const names = areaSkills.map((s) => s.nombre);
      addAxis(areaName, areaName, computeScoreForNodeIds(nodeIds, names));
    });
    return { rawLabels, scoreMap, fullLabels, fullLabelsList };
  }

  // 3. Fallback: temas propios de la materia (máximo 6 ejes)
  skills.slice(0, RADAR_MAX_AXES).forEach((skill) => {
    const shortName = getShortSkillLabel(skill);
    addAxis(
      shortName,
      `#${skill.ranking_criticidad} ${skill.nombre}`,
      computeScoreForNodeIds([skill.id], [skill.nombre])
    );
  });

  return { rawLabels, scoreMap, fullLabels, fullLabelsList };
}

function computeUpdatedStageAreaScores() {
  const diagAreas = getDiagnosticAreasForStage(state.etapa);
  const stageSkills = getAllStageSkills(state.etapa);
  const prevScores = state.diagnostico_resultados?.areaScores || {};
  const areaScores = {};

  diagAreas.forEach((area) => {
    const areaSkills = stageSkills.filter((s) => s.area === area);
    const unlockedCount = areaSkills.filter(
      (s) => state.nodos_estado[s.id] === "unlocked"
    ).length;
    const unlockedPct =
      areaSkills.length > 0 ? Math.round((unlockedCount / areaSkills.length) * 100) : 0;
    areaScores[area] = Math.max(Number(prevScores[area] || 0), unlockedPct);
  });

  return { diagAreas, areaScores };
}

function finishPlacementExam() {
  stopDiagnosticTimer();

  const materia = examSession.materia || getActiveMateria();
  const skills = getMateriaSkills(materia);
  const totalCount = examSession.questions.length || 1;
  const correctCount = examSession.answers.filter((a) => a?.isCorrect).length;
  const overallPercent = Math.round((correctCount / totalCount) * 100);

  // Evalúa aciertos consecutivos desde el nodo 1 o porcentaje global logrado
  const skillPassMap = {};
  skills.forEach((s) => {
    const related = examSession.answers.filter((a) => a && a.skill_id === s.id);
    if (related.length > 0) {
      skillPassMap[s.id] = related.every((a) => a.isCorrect);
    }
  });

  let consecutiveUnlocked = 0;
  for (const s of skills) {
    if (skillPassMap[s.id]) {
      consecutiveUnlocked += 1;
    } else {
      break;
    }
  }

  const proportionalUnlocked =
    overallPercent >= 60 ? Math.floor((correctCount / totalCount) * skills.length) : 0;
  const unlockedCount =
    overallPercent === 100
      ? skills.length
      : Math.min(skills.length, Math.max(consecutiveUnlocked, proportionalUnlocked));

  skills.forEach((skill, idx) => {
    if (idx < unlockedCount) {
      state.nodos_estado[skill.id] = "unlocked";
      state.xp_otorgado_nodos[skill.id] = true;
      state.nodos_pasos[skill.id] = 3;
    } else if (idx === unlockedCount) {
      state.nodos_estado[skill.id] = "active";
      state.nodos_pasos[skill.id] = 0;
    } else {
      state.nodos_estado[skill.id] = "locked";
      state.nodos_pasos[skill.id] = 0;
    }
  });

  if (!state.materias_iniciadas || typeof state.materias_iniciadas !== "object") {
    state.materias_iniciadas = {};
  }
  state.materias_iniciadas[materia.id] = true;
  state.diagnostico_completado = true;

  const bonusXp = unlockedCount * 25;
  state.xp += bonusXp;
  state.racha = Math.max(1, state.racha);
  markPracticedToday();

  const { areaScores } = computeUpdatedStageAreaScores();
  const materiaRadar = buildMateriaRadarData(materia, { useAnswers: false });
  state.diagnostico_resultados = {
    overallPercent,
    areaScores,
    correctCount,
    totalCount,
  };

  saveState();
  updateTopbar();
  notifyMascotEvent("exam_passed");

  renderPlacementResults({
    materia,
    skills,
    unlockedCount,
    overallPercent,
    correctCount,
    totalCount,
    bonusXp,
    radarData: materiaRadar,
  });
}

function renderPlacementResults({
  materia,
  skills,
  unlockedCount,
  overallPercent,
  correctCount,
  totalCount,
  bonusXp,
  radarData,
}) {
  dom["diagnostic-quiz-panel"]?.classList.add("d-none");
  dom["diagnostic-results-panel"]?.classList.remove("d-none");
  dom["diag-result-metrics"]?.classList.add("d-none");
  dom["diag-breakdown-filters"]?.classList.add("d-none");

  if (dom["diag-result-pill"]) {
    dom["diag-result-pill"].textContent = `🎯 UBICACIÓN COMPLETADA · ${materia.nombre.toUpperCase()}`;
  }
  if (dom["diag-result-title"]) {
    dom["diag-result-title"].textContent = `Tu Punto de Partida en ${materia.nombre}`;
  }
  if (dom["diag-overall-score"]) {
    dom["diag-overall-score"].textContent =
      `${overallPercent}% (${correctCount}/${totalCount} aciertos) · ${unlockedCount}/${skills.length} temas desbloqueados (+${bonusXp} XP)`;
  }
  if (dom["diag-breakdown-heading"]) {
    dom["diag-breakdown-heading"].textContent = `Estado de Nodos en ${materia.nombre}`;
  }

  dom["diag-radar-col"]?.classList.remove("d-none");

  const summaryEl = dom["diag-area-summary"];
  if (summaryEl) {
    summaryEl.innerHTML = "";
    skills.forEach((skill) => {
      const st = state.nodos_estado[skill.id];
      const badgeClass =
        st === "unlocked"
          ? "text-bg-success"
          : st === "active"
            ? "text-bg-warning"
            : "text-bg-secondary";
      const badgeLabel =
        st === "unlocked"
          ? "🟢 Dominado"
          : st === "active"
            ? "🟡 Activo ahora"
            : "🔒 Pendiente";

      const row = document.createElement("div");
      row.className = "area-score-row d-flex justify-content-between align-items-center gap-2";
      row.innerHTML = `
        <div class="min-w-0">
          <div class="fw-bold small">#${escapeHtml(skill.ranking_criticidad)} ${formatMathTitleHtml(skill.nombre)}</div>
          <div class="text-secondary small">${escapeHtml(skill.area || materia.nombre)}</div>
        </div>
        <span class="badge rounded-pill flex-shrink-0 ${badgeClass}">${badgeLabel}</span>
      `;
      summaryEl.appendChild(row);
    });
  }

  if (dom["diag-recommendation-text"]) {
    const activeSkill = skills.find((s) => state.nodos_estado[s.id] === "active");
    if (!activeSkill) {
      dom["diag-recommendation-text"].innerHTML =
        `<strong>¡Dominio total!</strong> Desbloqueaste todos los nodos de <strong>${escapeHtml(materia.nombre)}</strong> en verde.`;
    } else if (unlockedCount > 0) {
      dom["diag-recommendation-text"].innerHTML =
        `<strong>¡Buen avance!</strong> Saltaste ${unlockedCount} tema(s) base y tu camino comienza directamente en <strong>#${escapeHtml(activeSkill.ranking_criticidad)} ${formatMathTitleHtml(activeSkill.nombre)}</strong>.`;
    } else {
      dom["diag-recommendation-text"].innerHTML =
        `<strong>Ruta paso a paso activada:</strong> Empezarás desde el <strong>Nodo #1 (${formatMathTitleHtml(activeSkill.nombre)})</strong> para construir una base sólida.`;
    }
  }

  if (dom["btn-go-to-path"]) {
    dom["btn-go-to-path"].innerHTML =
      `<i class="bi bi-signpost-split-fill me-2"></i>Ir al Camino de ${escapeHtml(materia.nombre)}`;
  }

  renderMath(dom["diagnostic-results-panel"]);

  appContext.diagRadarChartInstance = renderRadarOnCanvas(
    dom["diagnostic-radar-chart"],
    appContext.diagRadarChartInstance,
    radarData.rawLabels,
    radarData.scoreMap,
    {
      fullLabels: radarData.fullLabels,
      fullLabelsList: radarData.fullLabelsList,
      valueSuffix: "% de dominio",
    }
  );
}

function finishSkipExam() {
  stopDiagnosticTimer();

  const materia = examSession.materia || getActiveMateria();
  const targetSkill = examSession.targetSkill;
  const targetUnit = examSession.targetUnit;
  const skills = getMateriaSkills(materia);
  const targetIdx =
    examSession.targetIdx >= 0
      ? examSession.targetIdx
      : skills.findIndex((s) => s.id === targetSkill?.id);

  const totalCount = examSession.questions.length || 1;
  const correctCount = examSession.answers.filter((a) => a?.isCorrect).length;
  const overallPercent = Math.round((correctCount / totalCount) * 100);
  const passed = overallPercent >= 75;

  if (!state.materias_iniciadas || typeof state.materias_iniciadas !== "object") {
    state.materias_iniciadas = {};
  }
  state.materias_iniciadas[materia.id] = true;

  if (passed && targetIdx > 0 && targetSkill) {
    if (!state.nodos_pasos || typeof state.nodos_pasos !== "object") {
      state.nodos_pasos = {};
    }
    skills.forEach((s, idx) => {
      if (idx < targetIdx) {
        state.nodos_estado[s.id] = "unlocked";
        state.xp_otorgado_nodos[s.id] = true;
        state.nodos_pasos[s.id] = 3;
      } else if (idx === targetIdx) {
        if (state.nodos_estado[s.id] !== "unlocked") {
          state.nodos_estado[s.id] = "active";
          state.nodos_pasos[s.id] = 0;
        }
      }
    });
    state.xp += 60;
    state.racha += 1;
    state.diagnostico_completado = true;
    markPracticedToday();
    incrementMedallaCounter("salto_nivel", 1);
  }

  const { areaScores } = computeUpdatedStageAreaScores();
  const materiaRadar = buildMateriaRadarData(materia, { useAnswers: false });
  state.diagnostico_resultados = {
    overallPercent,
    areaScores,
    correctCount,
    totalCount,
  };

  saveState();
  updateTopbar();
  notifyMascotEvent(passed ? "exam_passed" : "mentor");

  renderSkipResults({
    passed,
    materia,
    targetSkill,
    targetUnit,
    overallPercent,
    correctCount,
    totalCount,
    radarData: materiaRadar,
  });
}

function autoSubmitSimulacroOnTimeout() {
  if (examSession.mode !== "simulacro") return;

  const currentIdx = examSession.currentIndex;
  const total = examSession.questions.length;
  for (let i = 0; i < total; i += 1) {
    if (!examSession.answers[i]) {
      const q = examSession.questions[i];
      const isCurrentPending = i === currentIdx && !examSession.confirmed;
      const selected = isCurrentPending ? examSession.selectedOption : null;
      const selectedIdx = isCurrentPending ? examSession.selectedOptionIndex : -1;
      const hasValidCorrectIdx =
        q && typeof q.indice_correcto === "number" && q.indice_correcto >= 0;
      const isCorrect = isCurrentPending
        ? hasValidCorrectIdx
          ? selectedIdx === q.indice_correcto
          : Boolean(selected && q && selected === q.respuesta_correcta)
        : false;
      examSession.answers[i] = {
        id: q?.id || `sim_${i}`,
        skill_id: q?.skill_id || "",
        tema: q?.tema || "General",
        area: q?.area || "General",
        isCorrect,
        timedOut: true,
      };
    }
  }
  finishSimulacroExam(true);
}

function finishSimulacroExam(timedOutGlobal = false) {
  stopDiagnosticTimer();
  examSession.isGlobalTimer = false;

  const materia = examSession.materia || getActiveMateria();
  const totalCount = examSession.questions.length || 1;
  const correctCount = examSession.answers.filter((a) => a?.isCorrect).length;
  const score100 = Math.round((correctCount / totalCount) * 100);
  const passed = score100 >= 51;

  if (!state.simulacros_mejor_nota || typeof state.simulacros_mejor_nota !== "object") {
    state.simulacros_mejor_nota = {};
  }
  const prevBest = Number(state.simulacros_mejor_nota[materia.id] || 0);
  state.simulacros_mejor_nota[materia.id] = Math.max(prevBest, score100);

  let xpAdded = 0;
  if (passed) {
    xpAdded = 100;
    state.xp += xpAdded;
    state.racha += 1;
    markPracticedToday();
    incrementMedallaCounter("simulacros_aprobados", 1);
  }

  const materiaRadar = buildMateriaRadarData(materia, {
    answers: examSession.answers,
    useAnswers: true,
  });
  saveState();
  updateTopbar();
  notifyMascotEvent(passed ? "exam_passed" : "mentor");

  renderSimulacroResults({
    passed,
    timedOutGlobal,
    materia,
    score100,
    correctCount,
    totalCount,
    xpAdded,
    radarData: materiaRadar,
  });

  if (passed) {
    launchConfetti();
  }
}

function renderSimulacroBreakdownList(materia, filterMode = "all") {
  const summaryEl = dom["diag-area-summary"];
  if (!summaryEl) return;

  examSession.simulacroFilter = filterMode;
  const indexedAnswers = examSession.answers
    .map((ans, idx) => (ans ? { ans, num: idx + 1 } : null))
    .filter(Boolean);

  // Ordenar primero los temas marcados con "Repasar" y luego los acertados
  const sorted = [...indexedAnswers].sort((a, b) => {
    if (a.ans.isCorrect !== b.ans.isCorrect) {
      return a.ans.isCorrect ? 1 : -1;
    }
    return a.num - b.num;
  });

  const filtered = sorted.filter(({ ans }) => {
    if (filterMode === "review") return !ans.isCorrect;
    if (filterMode === "passed") return Boolean(ans.isCorrect);
    return true;
  });

  const filterBar = dom["diag-breakdown-filters"];
  if (filterBar) {
    filterBar.querySelectorAll(".diag-filter-btn").forEach((btn) => {
      const isActive = btn.dataset.filter === filterMode;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", String(isActive));
    });
  }

  summaryEl.innerHTML = "";
  if (filtered.length === 0) {
    const emptyMsg =
      filterMode === "review"
        ? "🎉 ¡No tienes temas por repasar en esta evaluación!"
        : "No hay temas en esta categoría.";
    summaryEl.innerHTML = `<div class="area-score-row small text-secondary text-center">${escapeHtml(emptyMsg)}</div>`;
    return;
  }

  filtered.forEach(({ ans, num }) => {
    const row = document.createElement("div");
    row.className = `area-score-row d-flex justify-content-between align-items-center gap-2${
      ans.isCorrect ? "" : " is-review-row"
    }`;
    row.innerHTML = `
      <div class="min-w-0">
        <div class="fw-bold small">Pregunta #${num}: ${formatMathTitleHtml(ans.tema || materia.nombre)}</div>
        <div class="text-secondary area-score-sub">${
          ans.isCorrect ? "Tema acertado en la evaluación" : "Conviene repasar este nodo"
        }</div>
      </div>
      <span class="badge rounded-pill flex-shrink-0 ${ans.isCorrect ? "text-bg-success" : "text-bg-danger"}">
        ${ans.isCorrect ? "✅ Acertado" : "❌ Repasar"}
      </span>
    `;
    summaryEl.appendChild(row);
  });

  renderMath(summaryEl);
}

function renderSimulacroResults({
  passed,
  timedOutGlobal,
  materia,
  score100,
  correctCount,
  totalCount,
  xpAdded,
  radarData,
}) {
  dom["diagnostic-quiz-panel"]?.classList.add("d-none");
  dom["diagnostic-results-panel"]?.classList.remove("d-none");

  const wrongCount = Math.max(0, totalCount - correctCount);

  if (dom["diag-result-pill"]) {
    dom["diag-result-pill"].textContent = passed
      ? `🏆 ¡EVALUACIÓN FINAL APROBADA! · ${materia.nombre.toUpperCase()}`
      : `📝 EVALUACIÓN FINAL COMPLETADA · ${materia.nombre.toUpperCase()}`;
  }
  if (dom["diag-result-title"]) {
    dom["diag-result-title"].textContent = passed
      ? "¡Evaluación Final Aprobada!"
      : "Sigue reforzando estos temas";
  }
  if (dom["diag-overall-score"]) {
    const timeNote = timedOutGlobal ? " (entrega automática por tiempo)" : "";
    dom["diag-overall-score"].textContent = `${score100} / 100${timeNote}`;
  }

  const metricsEl = dom["diag-result-metrics"];
  if (metricsEl) {
    metricsEl.classList.remove("d-none");
    metricsEl.innerHTML = `
      <span class="diag-metric-pill is-success">
        <i class="bi bi-check-circle-fill" aria-hidden="true"></i>
        <span>Acertados: <strong>${correctCount}/${totalCount}</strong></span>
      </span>
      <span class="diag-metric-pill ${wrongCount > 0 ? "is-danger" : "is-neutral"}">
        <i class="bi bi-arrow-repeat" aria-hidden="true"></i>
        <span>Por repasar: <strong>${wrongCount}</strong></span>
      </span>
      <span class="diag-metric-pill is-info">
        <i class="bi bi-bullseye" aria-hidden="true"></i>
        <span>Precisión: <strong>${score100}%</strong></span>
      </span>
      ${
        passed
          ? `<span class="diag-metric-pill is-xp">
              <i class="bi bi-lightning-charge-fill" aria-hidden="true"></i>
              <span><strong>+${xpAdded} XP</strong></span>
            </span>`
          : `<span class="diag-metric-pill is-neutral">
              <i class="bi bi-flag-fill" aria-hidden="true"></i>
              <span>Mínimo: <strong>51/100</strong></span>
            </span>`
      }
    `;
  }

  if (dom["diag-breakdown-heading"]) {
    dom["diag-breakdown-heading"].textContent = "Temas de la Evaluación Final";
  }

  dom["diag-radar-col"]?.classList.remove("d-none");

  const failedTopics = [];
  const failedTopicSet = new Set();
  examSession.answers.forEach((ans) => {
    if (!ans || ans.isCorrect) return;
    const topicName = String(ans.tema || "").trim();
    if (topicName && !failedTopicSet.has(topicName)) {
      failedTopicSet.add(topicName);
      failedTopics.push({ tema: topicName, skillId: ans.skill_id || "" });
    }
  });

  // Filtros rápidos del desglose (Todos / Por repasar / Acertados)
  const filterBar = dom["diag-breakdown-filters"];
  if (filterBar) {
    filterBar.classList.remove("d-none");
    filterBar.innerHTML = "";
    const filterDefs = [
      { id: "all", label: `Todos (${totalCount})` },
      { id: "review", label: `Por repasar (${wrongCount})` },
      { id: "passed", label: `Acertados (${correctCount})` },
    ];
    filterDefs.forEach((f) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "diag-filter-btn";
      btn.dataset.filter = f.id;
      btn.textContent = f.label;
      btn.addEventListener("click", () => {
        renderSimulacroBreakdownList(materia, f.id);
      });
      filterBar.appendChild(btn);
    });
  }

  renderSimulacroBreakdownList(materia, "all");

  // Tarjeta de diagnóstico concisa (sin muro de texto de temas acertados)
  if (dom["diag-recommendation-text"]) {
    const recEl = dom["diag-recommendation-text"];
    let titleLabel = "¡Dominio alcanzado!";
    let summaryCopy = "";

    if (passed && failedTopics.length === 0) {
      titleLabel = "¡Dominio alcanzado!";
      summaryCopy =
        "Respondiste correctamente todos los temas evaluados. Dominio sólido en toda la materia.";
    } else if (passed && score100 >= 75) {
      titleLabel = "¡Dominio alcanzado!";
      summaryCopy =
        "Excelente resultado general. Refuerza estos temas puntuales para llegar al 100%:";
    } else if (passed) {
      titleLabel = "¡Dominio alcanzado! · Buen avance";
      summaryCopy =
        "Aprobaste la evaluación. Te recomendamos repasar estos temas para afianzar tu base:";
    } else {
      titleLabel = "Toca reforzar";
      summaryCopy =
        "Aún no alcanzas el mínimo de 51/100. Prioriza estos temas antes de volver a intentarlo:";
    }

    const chipsHtml =
      failedTopics.length > 0
        ? `<div class="diag-review-chips mt-2">${failedTopics
            .map(
              (item) =>
                `<button type="button" class="diag-review-chip" data-filter-review="1">${formatMathTitleHtml(item.tema)}</button>`
            )
            .join("")}</div>`
        : "";

    recEl.innerHTML = `
      <div class="diag-summary-title">${escapeHtml(titleLabel)}</div>
      <div class="diag-summary-copy">${escapeHtml(summaryCopy)}</div>
      ${chipsHtml}
    `;

    recEl.querySelectorAll(".diag-review-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        renderSimulacroBreakdownList(materia, "review");
        dom["diag-breakdown-heading"]?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      });
    });
  }

  if (dom["btn-go-to-path"]) {
    dom["btn-go-to-path"].innerHTML =
      `<i class="bi bi-signpost-split-fill me-2"></i>Volver al Camino de ${escapeHtml(materia.nombre)}`;
  }

  renderMath(dom["diagnostic-results-panel"]);

  appContext.diagRadarChartInstance = renderRadarOnCanvas(
    dom["diagnostic-radar-chart"],
    appContext.diagRadarChartInstance,
    radarData.rawLabels,
    radarData.scoreMap,
    {
      fullLabels: radarData.fullLabels,
      fullLabelsList: radarData.fullLabelsList,
      valueSuffix: "% de acierto",
    }
  );
}

function renderSkipResults({
  passed,
  materia,
  targetSkill,
  targetUnit = null,
  overallPercent,
  correctCount,
  totalCount,
  radarData,
}) {
  dom["diagnostic-quiz-panel"]?.classList.add("d-none");
  dom["diagnostic-results-panel"]?.classList.remove("d-none");
  dom["diag-result-metrics"]?.classList.add("d-none");
  dom["diag-breakdown-filters"]?.classList.add("d-none");

  if (dom["diag-result-pill"]) {
    dom["diag-result-pill"].textContent = passed
      ? "⚡ ¡UNIDAD DESBLOQUEADA!"
      : "🔒 SALTO NO ALCANZADO (MÍNIMO 75%)";
  }
  if (dom["diag-result-title"]) {
    const destLabel = targetUnit
      ? targetUnit.titulo
      : `#${targetSkill?.ranking_criticidad} ${targetSkill?.nombre}`;
    dom["diag-result-title"].textContent = passed
      ? `¡Salto exitoso a ${destLabel}!`
      : `Aún debes reforzar bases previas antes de saltar`;
  }
  if (dom["diag-overall-score"]) {
    dom["diag-overall-score"].textContent = passed
      ? `${overallPercent}% (${correctCount}/${totalCount} aciertos · Bono +60 XP)`
      : `${overallPercent}% (${correctCount}/${totalCount} aciertos · Se requiere ≥ 75%)`;
  }
  if (dom["diag-breakdown-heading"]) {
    dom["diag-breakdown-heading"].textContent = "Bases y Temas Previos Evaluados";
  }

  dom["diag-radar-col"]?.classList.remove("d-none");

  const summaryEl = dom["diag-area-summary"];
  const failedTopics = [];
  if (summaryEl) {
    summaryEl.innerHTML = "";
    examSession.answers.forEach((ans, idx) => {
      if (!ans) return;
      if (!ans.isCorrect && ans.tema && !failedTopics.includes(ans.tema)) {
        failedTopics.push(ans.tema);
      }
      const row = document.createElement("div");
      row.className = "area-score-row d-flex justify-content-between align-items-center gap-2";
      row.innerHTML = `
        <div class="min-w-0">
          <div class="fw-bold small">Pregunta #${idx + 1}: ${formatMathTitleHtml(ans.tema || materia.nombre)}</div>
          <div class="text-secondary area-score-sub">${
            ans.isCorrect ? "Concepto validado correctamente" : "Requiere repaso de este módulo"
          }</div>
        </div>
        <span class="badge rounded-pill flex-shrink-0 ${ans.isCorrect ? "text-bg-success" : "text-bg-danger"}">
          ${ans.isCorrect ? "✅ Correcto" : "❌ Falló"}
        </span>
      `;
      summaryEl.appendChild(row);
    });
  }

  if (dom["diag-recommendation-text"]) {
    if (passed) {
      const destHtml = targetUnit
        ? `la unidad <strong>${escapeHtml(targetUnit.titulo)}</strong>`
        : `<strong>#${escapeHtml(targetSkill?.ranking_criticidad)} ${formatMathTitleHtml(targetSkill?.nombre)}</strong>`;
      dom["diag-recommendation-text"].innerHTML =
        `<strong>¡Bases validadas!</strong> Todos los nodos anteriores quedaron marcados en verde y ya puedes comenzar ${destHtml} desde su primer tema activo en amarillo.`;
    } else {
      const chipsHtml =
        failedTopics.length > 0
          ? `<div class="diag-review-chips mt-2">${failedTopics
              .map((t) => `<span class="diag-review-chip">${formatMathTitleHtml(t)}</span>`)
              .join("")}</div>`
          : "";
      dom["diag-recommendation-text"].innerHTML =
        `<div class="diag-summary-title">Temas a reforzar</div><div class="diag-summary-copy">Repasa estos temas (o entra desde Práctica Libre bajo aviso) antes de volver a intentar validar bases:</div>${chipsHtml}`;
    }
  }

  if (dom["btn-go-to-path"]) {
    dom["btn-go-to-path"].innerHTML = passed
      ? `<i class="bi bi-lightning-charge-fill me-2"></i>Continuar en #${escapeHtml(targetSkill?.ranking_criticidad)} ${escapeHtml(targetSkill?.nombre)}`
      : '<i class="bi bi-arrow-left-circle-fill me-2"></i>Volver al Camino';
  }

  renderMath(dom["diagnostic-results-panel"]);

  appContext.diagRadarChartInstance = renderRadarOnCanvas(
    dom["diagnostic-radar-chart"],
    appContext.diagRadarChartInstance,
    radarData.rawLabels,
    radarData.scoreMap,
    {
      fullLabels: radarData.fullLabels,
      fullLabelsList: radarData.fullLabelsList,
      valueSuffix: "% de dominio",
    }
  );
}

function getRadarThemePalette() {
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  if (isDark) {
    return {
      fill: "rgba(56, 189, 248, 0.26)",
      border: "#38bdf8",
      pointBg: "#58cc02",
      pointBorder: "#0f172a",
      ticks: "#94a3b8",
      grid: "rgba(148, 163, 184, 0.28)",
      angleLines: "rgba(148, 163, 184, 0.28)",
      pointLabels: "#f1f5f9",
    };
  }
  return {
    fill: "rgba(28, 176, 246, 0.22)",
    border: "#1cb0f6",
    pointBg: "#58cc02",
    pointBorder: "#ffffff",
    ticks: "#64748b",
    grid: "#cbd5e1",
    angleLines: "#cbd5e1",
    pointLabels: "#0f172a",
  };
}

export function refreshDiagnosticRadarForTheme() {
  const chart = appContext.diagRadarChartInstance;
  if (!chart || !chart.options?.scales?.r) return;
  const palette = getRadarThemePalette();
  const ds = chart.data?.datasets?.[0];
  if (ds) {
    ds.backgroundColor = palette.fill;
    ds.borderColor = palette.border;
    ds.pointBackgroundColor = palette.pointBg;
    ds.pointBorderColor = palette.pointBorder;
  }
  chart.options.scales.r.ticks.color = palette.ticks;
  chart.options.scales.r.grid.color = palette.grid;
  chart.options.scales.r.angleLines.color = palette.angleLines;
  chart.options.scales.r.pointLabels.color = palette.pointLabels;
  chart.update("none");
}

export function renderRadarOnCanvas(
  canvas,
  previousInstance,
  labels,
  scoreMap,
  options = {}
) {
  if (!canvas || typeof window.Chart !== "function") return null;
  if (previousInstance && typeof previousInstance.destroy === "function") {
    previousInstance.destroy();
  }
  const existingChart = window.Chart.getChart?.(canvas);
  if (existingChart && existingChart !== previousInstance) {
    existingChart.destroy();
  }

  const rawLabels = Array.isArray(labels) ? labels : [];
  const values = rawLabels.map((label) => {
    const key = Array.isArray(label) ? label.join(" ") : label;
    return Number(scoreMap[key] || 0);
  });
  const fullLabels =
    options && options.fullLabels && typeof options.fullLabels === "object"
      ? options.fullLabels
      : null;
  const fullLabelsList = Array.isArray(options?.fullLabelsList)
    ? options.fullLabelsList
    : null;
  const valueSuffix =
    typeof options?.valueSuffix === "string" && options.valueSuffix.trim()
      ? options.valueSuffix.trim()
      : "% de progreso real";

  const isMobile =
    typeof window !== "undefined" &&
    (window.innerWidth <= 480 || (canvas.clientWidth > 0 && canvas.clientWidth <= 360));
  const displayLabels = rawLabels.map((lbl) =>
    Array.isArray(lbl) ? lbl : formatRadarAxisLabel(lbl, { isMobile })
  );
  const labelFontSize = isMobile ? 10 : rawLabels.length >= 6 ? 10 : 11;
  const palette = getRadarThemePalette();

  return new window.Chart(canvas.getContext("2d"), {
    type: "radar",
    data: {
      labels: displayLabels,
      datasets: [
        {
          label: "Dominio (%)",
          data: values,
          fill: true,
          backgroundColor: palette.fill,
          borderColor: palette.border,
          borderWidth: 2.5,
          pointBackgroundColor: palette.pointBg,
          pointBorderColor: palette.pointBorder,
          pointBorderWidth: 2,
          pointRadius: isMobile ? 4 : 5,
          pointHoverRadius: 7,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: {
        padding: {
          top: isMobile ? 6 : 8,
          right: isMobile ? 14 : 18,
          bottom: isMobile ? 6 : 8,
          left: isMobile ? 14 : 18,
        },
      },
      scales: {
        r: {
          min: 0,
          max: 100,
          ticks: {
            stepSize: 25,
            backdropColor: "transparent",
            color: palette.ticks,
            font: { size: isMobile ? 9 : 10, weight: "600" },
          },
          grid: { color: palette.grid },
          angleLines: { color: palette.angleLines },
          pointLabels: {
            color: palette.pointLabels,
            padding: isMobile ? 5 : 8,
            centerPointLabels: false,
            font: { family: "Nunito, sans-serif", size: labelFontSize, weight: "800" },
          },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: (items) => {
              const first = items?.[0];
              const idx = first?.dataIndex;
              if (fullLabelsList && typeof idx === "number" && fullLabelsList[idx]) {
                return fullLabelsList[idx];
              }
              const rawKey =
                typeof idx === "number" && rawLabels[idx] !== undefined
                  ? String(rawLabels[idx])
                  : Array.isArray(first?.label)
                    ? first.label.join(" ")
                    : String(first?.label || "");
              return fullLabels && fullLabels[rawKey] ? fullLabels[rawKey] : rawKey;
            },
            label: (ctx) => ` ${ctx.parsed.r}${valueSuffix}`,
          },
        },
      },
    },
  });
}

export function handleResetDiagnostic() {
  const activeMat = getActiveMateria();
  if (activeMat) {
    startPlacementExam(activeMat.id);
  }
}

export function handleFullProgressReset() {
  const confirmed = window.confirm(
    "¿Reiniciar todo tu progreso académico en todas las materias? Se limpiará tu avance actual."
  );
  if (!confirmed) return false;

  stopDiagnosticTimer();
  if (appContext.diagRadarChartInstance) {
    appContext.diagRadarChartInstance.destroy();
    appContext.diagRadarChartInstance = null;
  }
  if (appContext.skillsRadarChartInstance) {
    appContext.skillsRadarChartInstance.destroy();
    appContext.skillsRadarChartInstance = null;
  }

  if (appContext.currentUser) {
    const wasTester = Boolean(
      state.is_tester || appContext.currentUser.username === "tester"
    );
    const preservedName = appContext.currentUser.nombre || state.nombre || "";
    const preservedStage = state.etapa || appContext.currentUser.etapa || "pre_u";
    resetState(preservedName);
    state.etapa = preservedStage;
    state.is_tester = wasTester;
    state.onboarding_completado = true;
    saveState();
    updateGreetingUI();
    updateTopbar();
    return true;
  }

  resetState("");
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch (_error) {
    // Ignora fallo de limpieza
  }

  updateGreetingUI();
  updateTopbar();
  showView("stage-selector");
  return false;
}
