/**
 * Renderizado de Camino vertical (con Inicio de Materia, "⚡ Saltar aquí" y Temas Críticos clicables),
 * Catálogo Multi-Materia, Mis Skills (Analítica 100% por Materia) y Avance Global para Perfil.
 */

import { buildMateriaRadarData, renderRadarOnCanvas } from "./diagnostic.js";
import { renderKnowledgeNetwork } from "./network.js";
import {
  appContext,
  calcularDominioMateria,
  calcularPreparacionExamen,
  dom,
  ensureConsistentNodeStatesForStage,
  ensureMateriaFirstNodeActive,
  errorMatchesMateria,
  escapeHtml,
  findGroupForMateria,
  findMateriaById,
  findSkillGlobal,
  formatMathTitleHtml,
  getActiveCurriculumGroups,
  getActiveMateria,
  getActiveMateriaSkills,
  getAllMaterias,
  getKnowledgeNetwork,
  getMateriaSkills,
  getMateriaUnidades,
  getShortSkillLabel,
  getStageMaterias,
  hideBootstrapModal,
  isMateriaIniciada,
  obtenerFallosRepetitivos,
  obtenerMedallas,
  obtenerMetricasIAMateria,
  obtenerPrioridadTema,
  obtenerProgresoNodo,
  obtenerRangoFNI,
  renderMath,
  saveState,
  showBootstrapModal,
  state,
  updateGreetingUI,
  updateTopbar,
} from "./state.js";

const SUBJECT_ICON_COLORS = Object.freeze({
  green: "subject-icon-green",
  teal: "subject-icon-teal",
  coral: "subject-icon-coral",
  blue: "subject-icon-blue",
  purple: "subject-icon-purple",
  amber: "subject-icon-amber",
});

function getSubjectIconClass(color) {
  return SUBJECT_ICON_COLORS[color] || "subject-icon-blue";
}

function getGroupAccentClass(color) {
  const valid = new Set(["green", "teal", "coral", "blue", "purple", "amber"]);
  return valid.has(color) ? `group-accent-${color}` : "group-accent-blue";
}

function computeGroupProgress(group) {
  const materias = Array.isArray(group?.materias) ? group.materias : [];
  let totalNodes = 0;
  let doneNodes = 0;
  let totalWeightedPct = 0;

  materias.forEach((mat) => {
    const skills = getMateriaSkills(mat);
    totalNodes += skills.length;
    skills.forEach((s) => {
      const prog = obtenerProgresoNodo(s.id, state);
      if (prog.status === "unlocked") doneNodes += 1;
      totalWeightedPct += prog.percent;
    });
  });

  const pct =
    totalNodes > 0 ? Math.max(0, Math.min(100, Math.round(totalWeightedPct / totalNodes))) : 0;
  return { totalNodes, doneNodes, pct };
}

function getMateriaPrerequisiteNames(materiaId) {
  const network = getKnowledgeNetwork();
  const conns = Array.isArray(network?.conexiones) ? network.conexiones : [];
  const names = [];
  const seen = new Set();

  conns.forEach((conn) => {
    if (conn.destino !== materiaId || conn.tipo !== "prerrequisito") return;
    if (!conn.origen || seen.has(conn.origen)) return;
    seen.add(conn.origen);
    const found = findMateriaById(conn.origen)?.materia;
    if (found?.nombre) {
      names.push(found.nombre);
    }
  });

  return names;
}

let openNodeHandler = () => {};
let enterSectionHandler = () => {};
let skipToNodeHandler = () => {};
let skipToUnitHandler = () => {};
let startSimulacroHandler = () => {};
let overcomeErrorHandler = () => {};

let pendingUnitSkip = {
  materia: null,
  unit: null,
  firstNodeId: null,
};

export function configureSkilltreeHandlers({
  onOpenNode,
  onEnterSection,
  onSkipToNode,
  onSkipToUnit,
  onStartSimulacro,
  onOvercomeError,
} = {}) {
  if (typeof onOpenNode === "function") openNodeHandler = onOpenNode;
  if (typeof onEnterSection === "function") enterSectionHandler = onEnterSection;
  if (typeof onSkipToNode === "function") skipToNodeHandler = onSkipToNode;
  if (typeof onSkipToUnit === "function") skipToUnitHandler = onSkipToUnit;
  if (typeof onStartSimulacro === "function") startSimulacroHandler = onStartSimulacro;
  if (typeof onOvercomeError === "function") overcomeErrorHandler = onOvercomeError;
}

export function openUnitBasesModal(materia, unit) {
  if (!materia || !unit) return;
  const firstNodeId = Array.isArray(unit.nodos_ids) ? unit.nodos_ids[0] || null : null;
  pendingUnitSkip = { materia, unit, firstNodeId };

  if (dom["unit-bases-modal-subject"]) {
    dom["unit-bases-modal-subject"].textContent =
      `CHECK DE BASES · ${materia.codigo || materia.nombre.toUpperCase()}`;
  }
  if (dom["unit-bases-modal-title"]) {
    dom["unit-bases-modal-title"].textContent = unit.titulo || "Adelantar de Unidad";
  }
  if (dom["unit-bases-modal-desc"]) {
    dom["unit-bases-modal-desc"].textContent =
      unit.descripcion ||
      "Revisa tus conocimientos previos antes de adelantar a esta unidad.";
  }

  const listEl = dom["unit-bases-list"];
  const bases = Array.isArray(unit.bases_requeridas) ? unit.bases_requeridas : [];
  let doneCount = 0;

  if (listEl) {
    listEl.innerHTML = "";
    if (bases.length === 0) {
      listEl.innerHTML =
        '<div class="unit-base-item is-done"><span class="small fw-semibold text-dark">Sin bases previas obligatorias para esta unidad.</span><span class="badge rounded-pill text-bg-success">✅ Listo</span></div>';
    } else {
      bases.forEach((base) => {
        const isDone = state.nodos_estado?.[base.id] === "unlocked";
        if (isDone) doneCount += 1;

        const foundBase = findSkillGlobal(base.id);
        const isCrossSubject = Boolean(foundBase && foundBase.materia?.id !== materia.id);
        const sourceTag = isCrossSubject
          ? `<span class="text-secondary d-block" style="font-size: 0.72rem;">Base de ${escapeHtml(foundBase.materia.nombre)}</span>`
          : "";
        const jumpBtn =
          !isDone && isCrossSubject
            ? '<button type="button" class="btn btn-duo btn-duo-outline-secondary btn-sm py-1 px-2 btn-jump-cross-base" style="font-size: 0.74rem;">Ir</button>'
            : "";

        const row = document.createElement("div");
        row.className = `unit-base-item ${isDone ? "is-done" : "is-pending"}`;
        row.innerHTML = `
          <div class="me-2" style="min-width: 0;">
            <span class="small fw-bold text-dark d-block">${escapeHtml(base.nombre || base.id)}</span>
            ${sourceTag}
          </div>
          <div class="d-flex align-items-center gap-2 flex-shrink-0">
            <span class="badge rounded-pill ${isDone ? "text-bg-success" : "text-bg-warning text-dark"}">
              ${isDone ? "✅ Dominado" : "⚠️ Base pendiente"}
            </span>
            ${jumpBtn}
          </div>
        `;
        row.querySelector(".btn-jump-cross-base")?.addEventListener("click", () => {
          state.etapa = foundBase.stageKey;
          state.materia_activa = foundBase.materia.id;
          appContext.skillsSelectedMateriaId = foundBase.materia.id;
          if (!state.materias_iniciadas || typeof state.materias_iniciadas !== "object") {
            state.materias_iniciadas = {};
          }
          state.materias_iniciadas[foundBase.materia.id] = true;
          ensureConsistentNodeStatesForStage(foundBase.stageKey);
          saveState();
          hideBootstrapModal(dom["unitBasesModal"]);
          enterSectionHandler("camino");
          window.requestAnimationFrame(() => scrollToPathNode(foundBase.skill.id));
        });
        listEl.appendChild(row);
      });
    }
  }

  if (dom["unit-bases-summary-badge"]) {
    const allDone = bases.length > 0 && doneCount === bases.length;
    dom["unit-bases-summary-badge"].className = `badge rounded-pill ${
      allDone ? "text-bg-success" : "text-bg-warning text-dark"
    }`;
    dom["unit-bases-summary-badge"].textContent = `${doneCount}/${bases.length} dominadas`;
  }

  showBootstrapModal(dom["unitBasesModal"]);
}

export function handleUnitValidateAndSkip() {
  const { materia, unit } = pendingUnitSkip;
  if (!materia || !unit) return;
  hideBootstrapModal(dom["unitBasesModal"]);
  skipToUnitHandler(materia.id, unit.id);
}

export function handleUnitFreePractice() {
  const { materia, unit, firstNodeId } = pendingUnitSkip;
  if (!materia || !unit || !firstNodeId) return;

  const foundMat = findMateriaById(materia.id);
  if (foundMat?.stageKey) {
    state.etapa = foundMat.stageKey;
  }
  state.materia_activa = materia.id;
  if (!state.materias_iniciadas || typeof state.materias_iniciadas !== "object") {
    state.materias_iniciadas = {};
  }
  state.materias_iniciadas[materia.id] = true;

  if (!state.nodos_pasos || typeof state.nodos_pasos !== "object") {
    state.nodos_pasos = {};
  }
  const currentSt = state.nodos_estado?.[firstNodeId] || "locked";
  if (currentSt === "locked") {
    state.nodos_estado[firstNodeId] = "active";
    state.nodos_pasos[firstNodeId] = 0;
  }

  saveState();
  updateTopbar();
  hideBootstrapModal(dom["unitBasesModal"]);
  renderCaminoSection();
  window.requestAnimationFrame(() => scrollToPathNode(firstNodeId));
}

export function scrollToPathNode(skillId) {
  const container = dom["duolingo-path-container"];
  if (!skillId || !container) return false;

  const wrapper = Array.from(container.querySelectorAll("[data-skill-id]")).find(
    (el) => el.dataset.skillId === skillId
  );
  if (!wrapper) return false;

  wrapper.scrollIntoView({ behavior: "smooth", block: "center" });
  const labelCard = wrapper.querySelector(".node-label-card");
  if (labelCard) {
    labelCard.classList.remove("is-highlighted");
    void labelCard.offsetWidth;
    labelCard.classList.add("is-highlighted");
    window.setTimeout(() => labelCard.classList.remove("is-highlighted"), 1800);
  }
  return true;
}

/* ========================================================================
   Sección A: Camino (Tarjeta de Inicio de Materia + Árbol Vertical)
   ======================================================================== */

function renderSubjectOnboardingCard(materia, skills) {
  const unidades = getMateriaUnidades(materia);
  const unitsCount = unidades.length;
  const topicsCount = skills.length;
  const diagBankCount = Array.isArray(materia?.preguntas_examen)
    ? materia.preguntas_examen.length
    : 0;

  if (dom["onboarding-subject-code"]) {
    const nivelLabel =
      Number(materia?.nivel ?? (materia?.etapa === "facultad" ? 1 : 0)) === 0
        ? "NIVEL 0 · FUNDAMENTOS"
        : `NIVEL ${Number(materia?.nivel || 1)}`;
    dom["onboarding-subject-code"].textContent = materia.codigo
      ? `${materia.codigo} · ${nivelLabel}`
      : nivelLabel;
  }
  if (dom["onboarding-subject-title"]) {
    dom["onboarding-subject-title"].textContent = materia.nombre;
  }
  if (dom["onboarding-subject-desc"]) {
    dom["onboarding-subject-desc"].textContent =
      materia.descripcion ||
      "Elige si deseas comenzar desde el tema #1 o tomar una evaluación rápida para desbloquear lo que ya dominas.";
  }
  if (dom["onboarding-subject-icon"]) {
    const colorClass = getSubjectIconClass(materia.color);
    dom["onboarding-subject-icon"].className =
      `subject-icon-box subject-onboarding-icon ${colorClass}`;
    dom["onboarding-subject-icon"].innerHTML =
      `<i class="bi ${escapeHtml(materia.icono || "bi-book-fill")}" aria-hidden="true"></i>`;
  }

  if (dom["onboarding-meta-row"]) {
    const unitsText = unitsCount === 1 ? "1 unidad" : `${unitsCount} unidades`;
    const topicsText = topicsCount === 1 ? "1 tema" : `${topicsCount} temas`;
    const diagText =
      diagBankCount > 0
        ? `${diagBankCount} ${diagBankCount === 1 ? "pregunta" : "preguntas"} de diagnóstico`
        : "Diagnóstico disponible";

    dom["onboarding-meta-row"].innerHTML = `
      <span class="onboarding-meta-chip">
        <i class="bi bi-layers-fill" aria-hidden="true"></i>
        <span>${escapeHtml(unitsText)}</span>
      </span>
      <span class="onboarding-meta-chip">
        <i class="bi bi-bookmark-check-fill" aria-hidden="true"></i>
        <span>${escapeHtml(topicsText)}</span>
      </span>
      <span class="onboarding-meta-chip">
        <i class="bi bi-bullseye" aria-hidden="true"></i>
        <span>${escapeHtml(diagText)}</span>
      </span>
    `;
  }

  if (dom["onboarding-syllabus-details"]) {
    dom["onboarding-syllabus-details"].open = false;
  }
  if (dom["onboarding-syllabus-label"]) {
    const unitsText = unitsCount === 1 ? "1 unidad" : `${unitsCount} unidades`;
    const topicsText = topicsCount === 1 ? "1 tema" : `${topicsCount} temas`;
    dom["onboarding-syllabus-label"].textContent =
      `Ver temario del curso (${unitsText} · ${topicsText})`;
  }

  const syllabusContent = dom["onboarding-syllabus-content"];
  if (syllabusContent) {
    syllabusContent.innerHTML = "";
    const skillById = new Map(skills.map((s) => [s.id, s]));

    if (unidades.length > 0) {
      unidades.forEach((unit, idx) => {
        const unitSkills = (Array.isArray(unit.nodos_ids) ? unit.nodos_ids : [])
          .map((nid) => skillById.get(nid))
          .filter(Boolean);
        if (unitSkills.length === 0) return;

        const unitCard = document.createElement("div");
        unitCard.className = "onboarding-syllabus-unit";
        const countLabel =
          unitSkills.length === 1 ? "1 tema" : `${unitSkills.length} temas`;

        unitCard.innerHTML = `
          <div class="onboarding-syllabus-unit-head">
            <span class="onboarding-syllabus-unit-title">${escapeHtml(unit.titulo || `Unidad ${idx + 1}`)}</span>
            <span class="onboarding-syllabus-unit-count">${escapeHtml(countLabel)}</span>
          </div>
          <ol class="onboarding-syllabus-topics">
            ${unitSkills
              .map(
                (s) => `
              <li class="onboarding-syllabus-topic-item">
                <span class="onboarding-syllabus-topic-num">#${escapeHtml(s.ranking_criticidad)}</span>
                <span class="onboarding-syllabus-topic-name">${escapeHtml(s.nombre)}</span>
              </li>`
              )
              .join("")}
          </ol>
        `;
        syllabusContent.appendChild(unitCard);
      });
    }

    if (syllabusContent.children.length === 0 && skills.length > 0) {
      const fallbackCard = document.createElement("div");
      fallbackCard.className = "onboarding-syllabus-unit";
      fallbackCard.innerHTML = `
        <div class="onboarding-syllabus-unit-head">
          <span class="onboarding-syllabus-unit-title">Temas del curso</span>
          <span class="onboarding-syllabus-unit-count">${escapeHtml(skills.length === 1 ? "1 tema" : `${skills.length} temas`)}</span>
        </div>
        <ol class="onboarding-syllabus-topics">
          ${skills
            .map(
              (s) => `
            <li class="onboarding-syllabus-topic-item">
              <span class="onboarding-syllabus-topic-num">#${escapeHtml(s.ranking_criticidad)}</span>
              <span class="onboarding-syllabus-topic-name">${escapeHtml(s.nombre)}</span>
            </li>`
            )
            .join("")}
        </ol>
      `;
      syllabusContent.appendChild(fallbackCard);
    }
  }
}

export function renderCaminoSection() {
  const materia = getActiveMateria();
  const skills = getMateriaSkills(materia);
  const container = dom["duolingo-path-container"];
  if (!materia || !container) return;

  const isTester = Boolean(state.is_tester);
  const initiated = isTester || isMateriaIniciada(materia.id);
  dom["view-camino"]?.classList.toggle("is-subject-onboarding", !initiated);
  dom["subject-onboarding-card"]?.classList.toggle("d-none", initiated);
  dom["camino-main-row"]?.classList.toggle("d-none", !initiated);

  if (!initiated) {
    renderSubjectOnboardingCard(materia, skills);
    window.scrollTo(0, 0);
    return;
  }

  ensureMateriaFirstNodeActive(materia, { markInitiated: isTester });
  ensureConsistentNodeStatesForStage(state.etapa);

  if (dom["path-route-title"]) {
    dom["path-route-title"].textContent = `${materia.nombre} (${materia.codigo || ""})`;
  }
  if (dom["path-route-desc"]) {
    dom["path-route-desc"].textContent =
      materia.descripcion ||
      "Supera los 3 pasos de cada nodo o usa '⚡ Adelantar a esta unidad' en el encabezado de cada unidad.";
  }
  if (dom["ranking-materia-code"]) {
    dom["ranking-materia-code"].textContent = materia.codigo || materia.nombre;
  }

  const readinessPct = calcularPreparacionExamen(materia, state);
  if (dom["path-readiness-badge"]) {
    dom["path-readiness-badge"].textContent = `Preparación para Examen: ${readinessPct}%`;
  }
  if (dom["path-readiness-bar"]) {
    dom["path-readiness-bar"].style.width = `${readinessPct}%`;
  }

  container.innerHTML = "";

  const unidades = getMateriaUnidades(materia);
  const skillById = new Map(skills.map((s) => [s.id, s]));

  unidades.forEach((unit, unitIdx) => {
    const unitSkills = (unit.nodos_ids || [])
      .map((nid) => skillById.get(nid))
      .filter(Boolean);
    if (unitSkills.length === 0) return;

    const totalInUnit = unitSkills.length;
    const doneInUnit = unitSkills.filter(
      (skill) => state.nodos_estado[skill.id] === "unlocked"
    ).length;
    const allLockedInUnit = unitSkills.every(
      (skill) => (state.nodos_estado[skill.id] || "locked") === "locked"
    );
    const unitPct =
      totalInUnit > 0 ? Math.round((doneInUnit / totalInUnit) * 100) : 0;

    const unitBanner = document.createElement("div");
    unitBanner.className = `unit-divider-banner unit-theme-${unitIdx % 4}`;
    unitBanner.dataset.unitId = unit.id;
    unitBanner.innerHTML = `
      <div class="unit-banner-top d-flex flex-wrap align-items-center justify-content-between gap-2">
        <div class="unit-divider-title">${escapeHtml(unit.titulo)}</div>
        <span class="unit-progress-pill">${doneInUnit}/${totalInUnit} dominados</span>
      </div>
      ${
        unit.descripcion
          ? `<div class="unit-divider-desc">${escapeHtml(unit.descripcion)}</div>`
          : ""
      }
      <div class="unit-divider-track mt-2" aria-hidden="true">
        <div class="unit-divider-fill" style="width: ${unitPct}%;"></div>
      </div>
    `;

    if (unitIdx > 0 && (allLockedInUnit || isTester)) {
      const advanceBtn = document.createElement("button");
      advanceBtn.type = "button";
      advanceBtn.className = "btn btn-unit-advance mt-2";
      advanceBtn.textContent = "⚡ Adelantar unidad";
      advanceBtn.setAttribute(
        "aria-label",
        `Revisar bases requeridas para adelantar a ${unit.titulo}`
      );
      advanceBtn.addEventListener("click", () => openUnitBasesModal(materia, unit));
      unitBanner.appendChild(advanceBtn);
    }

    container.appendChild(unitBanner);

    const nodesGroup = document.createElement("div");
    nodesGroup.className = "unit-nodes-group";

    unitSkills.forEach((skill, idxInUnit) => {
      const prog = obtenerProgresoNodo(skill.id, state);
      const priority = obtenerPrioridadTema(skill);
      const status = prog.status;
      const canOpenNode = status !== "locked" || isTester;

      const wrapper = document.createElement("div");
      wrapper.className = "path-node-wrapper";
      wrapper.dataset.skillId = skill.id;

      if (idxInUnit > 0) {
        const prevSkill = unitSkills[idxInUnit - 1];
        const prevDone = state.nodos_estado[prevSkill.id] === "unlocked";
        const connector = document.createElement("div");
        connector.className = `path-connector${prevDone ? " is-completed" : ""}`;
        wrapper.appendChild(connector);
      }

      const ring = document.createElement("div");
      ring.className = "path-node-ring";

      if (status === "active" || status === "blocker") {
        const floatTag = document.createElement("span");
        floatTag.className = `node-floating-tag${status === "blocker" ? " is-blocker" : ""}`;
        floatTag.textContent = status === "blocker" ? "¡REFUERZO!" : "¡EMPEZAR!";
        ring.appendChild(floatTag);
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `path-node-btn node-${status}`;
      btn.disabled = !canOpenNode;
      btn.setAttribute(
        "aria-label",
        `Tema #${skill.ranking_criticidad}: ${skill.nombre} (${prog.badgeText})`
      );

      let iconClass = isTester ? "bi-play-fill" : "bi-lock-fill";
      if (status === "unlocked") iconClass = "bi-check-lg";
      else if (status === "active") iconClass = "bi-star-fill";
      else if (status === "blocker") iconClass = "bi-exclamation-triangle-fill";

      btn.innerHTML = `
        <i class="bi ${iconClass}"></i>
        <span class="node-rank-badge">#${escapeHtml(skill.ranking_criticidad)}</span>
      `;

      if (canOpenNode) {
        btn.addEventListener("click", () => openNodeHandler(skill.id));
      }

      ring.appendChild(btn);
      wrapper.appendChild(ring);

      const labelCard = document.createElement("div");
      labelCard.className = "node-label-card";

      const dotStates =
        status === "unlocked"
          ? ["done", "done", "done"]
          : status === "locked"
            ? ["", "", ""]
            : [
                prog.steps >= 1 ? "done" : "current",
                prog.steps >= 2 ? "done" : prog.steps === 1 ? "current" : "",
                prog.steps === 2 ? "current" : "",
              ];

      labelCard.innerHTML = `
        <div class="node-label-title">#${escapeHtml(skill.ranking_criticidad)} · ${escapeHtml(skill.nombre)}</div>
        <div class="node-label-meta">${escapeHtml(priority.label)} · +${escapeHtml(skill.xp)} XP</div>
        <div class="node-substeps-dots" aria-hidden="true">
          <span class="substep-dot ${dotStates[0]}"></span>
          <span class="substep-dot ${dotStates[1]}"></span>
          <span class="substep-dot ${dotStates[2]}"></span>
        </div>
      `;

      wrapper.appendChild(labelCard);
      nodesGroup.appendChild(wrapper);
    });

    container.appendChild(nodesGroup);
  });

  renderSimulacroPathNode(container, materia, skills);
  renderCriticalRanking(skills);
}

function renderSimulacroPathNode(container, materia, skills) {
  if (!container || !materia || !skills.length) return;

  const isTester = Boolean(state.is_tester);
  const total = skills.length;
  const unlockedCount = skills.filter((s) => state.nodos_estado[s.id] === "unlocked").length;
  const requiredCount = Math.ceil(total * 0.6);
  const unlocked = isTester || unlockedCount >= requiredCount;
  const missing = Math.max(0, requiredCount - unlockedCount);
  const bestScore = state.simulacros_mejor_nota?.[materia.id];

  const wrapper = document.createElement("div");
  wrapper.className = "path-node-wrapper path-node-simulacro";

  const connector = document.createElement("div");
  connector.className = `path-connector${unlocked ? " is-completed" : ""}`;
  wrapper.appendChild(connector);

  const ring = document.createElement("div");
  ring.className = "path-node-ring";

  if (unlocked) {
    const floatTag = document.createElement("span");
    floatTag.className = "node-floating-tag is-simulacro";
    floatTag.textContent =
      typeof bestScore === "number" ? `MEJOR: ${bestScore}/100` : "¡DESAFÍO FINAL!";
    ring.appendChild(floatTag);
  }

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `path-node-btn ${unlocked ? "node-simulacro" : "node-locked"}`;
  btn.disabled = !unlocked;
  btn.setAttribute(
    "aria-label",
    unlocked
      ? `Iniciar Evaluación Final de ${materia.nombre}`
      : `Simulacro bloqueado: faltan ${missing} temas`
  );
  btn.innerHTML = unlocked
    ? '<i class="bi bi-trophy-fill"></i><span class="node-rank-badge">FINAL</span>'
    : '<i class="bi bi-lock-fill"></i><span class="node-rank-badge">60%</span>';

  if (unlocked) {
    btn.addEventListener("click", () => startSimulacroHandler(materia.id));
  }

  ring.appendChild(btn);
  wrapper.appendChild(ring);

  const bankCount = Array.isArray(materia?.preguntas_examen) && materia.preguntas_examen.length > 0
    ? Math.min(20, materia.preguntas_examen.length)
    : Math.min(20, skills.length);
  const estSeconds = Math.max(300, Math.min(1500, bankCount * 60));
  const estMinsLabel = `${String(Math.floor(estSeconds / 60)).padStart(2, "0")}:00`;

  const labelCard = document.createElement("div");
  labelCard.className = `node-label-card${unlocked ? " node-label-simulacro" : ""}`;
  labelCard.innerHTML = `
    <div class="node-label-title">🏆 Evaluación Final</div>
    <div class="node-label-meta">${
      unlocked
        ? `${bankCount} preguntas · ${estMinsLabel} min · Apruebas con ≥ 51/100 (+100 XP)${
            typeof bestScore === "number" ? ` · Mejor nota: ${bestScore}/100` : ""
          }`
        : `Domina ${requiredCount} temas (${unlockedCount}/${requiredCount} listos · ≥ 60%)`
    }</div>
  `;

  if (unlocked) {
    const startBtn = document.createElement("button");
    startBtn.type = "button";
    startBtn.className = "btn btn-duo btn-duo-green btn-skip-level mt-2";
    startBtn.textContent = "🏆 Iniciar Evaluación Final (+100 XP)";
    startBtn.addEventListener("click", () => startSimulacroHandler(materia.id));
    labelCard.appendChild(startBtn);
  }

  wrapper.appendChild(labelCard);
  container.appendChild(wrapper);
}

export function renderCriticalRanking(skills = getActiveMateriaSkills()) {
  const listEl = dom["critical-ranking-list"];
  if (!listEl) return;

  if (skills.length === 0) {
    listEl.innerHTML =
      '<div class="small text-secondary">Elige una materia para ver sus temas críticos.</div>';
    return;
  }

  const isTester = Boolean(state.is_tester);
  listEl.innerHTML = "";
  skills.forEach((skill) => {
    const prog = obtenerProgresoNodo(skill.id, state);
    const priority = obtenerPrioridadTema(skill);
    const isBlocker = prog.status === "blocker";
    const isActive = prog.status === "active";
    const isUnlocked = prog.status === "unlocked";

    const item = document.createElement("button");
    item.type = "button";
    item.className = `ranking-item-btn w-100 text-start${isBlocker ? " is-priority" : ""}`;
    item.setAttribute(
      "aria-label",
      isActive || isBlocker || isTester
        ? `Practicar tema #${skill.ranking_criticidad} ${skill.nombre} (${prog.label})`
        : `Ubicar nodo #${skill.ranking_criticidad} ${skill.nombre} en el Camino (${prog.label})`
    );

    item.innerHTML = `
      <div class="d-flex justify-content-between align-items-start gap-2">
        <div class="small fw-bold text-dark">
          #${escapeHtml(skill.ranking_criticidad)} ${escapeHtml(skill.nombre)}
        </div>
        <span class="badge rounded-pill ${prog.badgeClass} flex-shrink-0">${escapeHtml(prog.badgeText)}</span>
      </div>
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-1 mt-1">
        <span class="priority-pill ${priority.badgeClass}">${escapeHtml(priority.label)}</span>
        <span class="fw-bold small ${
          isBlocker
            ? "progress-label-blocker"
            : isUnlocked
              ? "progress-label-unlocked"
              : "progress-label-default"
        }">${escapeHtml(prog.label)}</span>
      </div>
      <div class="ranking-progress-bar" aria-hidden="true">
        <div class="ranking-progress-fill ${prog.barClass}" style="width: ${prog.barWidth}%;"></div>
      </div>
    `;

    item.addEventListener("click", () => {
      if (isActive || isBlocker || isTester) {
        openNodeHandler(skill.id);
      } else {
        scrollToPathNode(skill.id);
      }
    });

    listEl.appendChild(item);
  });
}

/* ========================================================================
   Sección B: Materias (Navegación en 2 Niveles: Materias Grandes -> Submaterias)
   ======================================================================== */

function openSubmateriaCamino(mat) {
  if (!mat) return;
  const matStageKey = mat.etapa || (Number(mat.nivel ?? 0) === 0 ? "pre_u" : "facultad");
  const initiated = Boolean(state.is_tester) || isMateriaIniciada(mat.id);

  state.etapa = matStageKey;
  state.materia_activa = mat.id;
  appContext.skillsSelectedMateriaId = mat.id;
  ensureMateriaFirstNodeActive(mat, {
    markInitiated: Boolean(state.is_tester),
    persist: false,
  });
  if (initiated || state.is_tester) {
    ensureConsistentNodeStatesForStage(matStageKey, { persist: false });
  }
  saveState();
  enterSectionHandler("camino");
}

function renderMateriasGroupsOverview(container, activeGroups) {
  const row = document.createElement("div");
  row.className = "row g-3 g-md-4";

  activeGroups.forEach((group) => {
    const { totalNodes, doneNodes, pct } = computeGroupProgress(group);
    const routeCount = group.materias.length;
    const routeLabel = routeCount === 1 ? "1 ruta" : `${routeCount} rutas`;
    const containsActive = group.materias.some((m) => m.id === state.materia_activa);
    const iconColorClass = getSubjectIconClass(group.color);
    const accentClass = getGroupAccentClass(group.color);

    const col = document.createElement("div");
    col.className = "col-12 col-md-6";

    const card = document.createElement("article");
    card.className = `duo-card subject-group-card ${accentClass} p-3 p-sm-4 h-100 d-flex flex-column${containsActive ? " is-active-subject" : ""}`;
    card.dataset.groupId = group.id;

    card.innerHTML = `
      <div class="d-flex align-items-start gap-3 mb-2 min-w-0">
        <span class="subject-icon-box ${iconColorClass}">
          <i class="bi ${escapeHtml(group.icono || "bi-journals")}" aria-hidden="true"></i>
        </span>
        <div class="min-w-0 flex-grow-1">
          <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
            <span class="badge rounded-pill text-bg-light border text-secondary">${escapeHtml(routeLabel)}</span>
            ${
              containsActive
                ? '<span class="badge rounded-pill subject-active-badge">Activa</span>'
                : ""
            }
          </div>
          <h3 class="h5 fw-black mb-0">${escapeHtml(group.nombre)}</h3>
        </div>
      </div>

      <p class="small text-secondary subject-card-desc mb-3">${escapeHtml(group.descripcion || "")}</p>

      <div class="mb-3">
        <div class="d-flex justify-content-between align-items-center small fw-bold mb-1 gap-2">
          <span class="text-secondary">${doneNodes}/${totalNodes} temas dominados</span>
          <span class="text-success flex-shrink-0">${pct}%</span>
        </div>
        <div class="duo-progress-track duo-progress-track-slim">
          <div class="duo-progress-fill" style="width: ${pct}%;"></div>
        </div>
      </div>

      <div class="mt-auto pt-1">
        <button type="button" class="btn btn-duo btn-duo-outline-primary w-100 btn-open-subject-group">
          <span>Ver ${routeCount === 1 ? "ruta" : "rutas"}</span>
          <i class="bi bi-arrow-right ms-2" aria-hidden="true"></i>
        </button>
      </div>
    `;

    const openGroup = () => {
      appContext.selectedMateriaGroupId = group.id;
      renderMateriasSection();
    };

    card.addEventListener("click", (event) => {
      if (event.target.closest("button")) return;
      openGroup();
    });
    card.querySelector(".btn-open-subject-group")?.addEventListener("click", openGroup);

    col.appendChild(card);
    row.appendChild(col);
  });

  container.appendChild(row);
}

function renderMateriaGroupDetail(container, group) {
  const { totalNodes, doneNodes, pct } = computeGroupProgress(group);
  const routeCount = group.materias.length;
  const routeLabel = routeCount === 1 ? "1 ruta" : `${routeCount} rutas`;
  const iconColorClass = getSubjectIconClass(group.color);

  const detailWrap = document.createElement("div");
  detailWrap.className = "subject-group-detail-view";

  const headerSection = document.createElement("header");
  headerSection.className = "subject-group-detail-header";
  headerSection.innerHTML = `
    <div class="subject-group-detail-topbar">
      <button type="button" id="btn-materias-group-back" class="btn btn-duo btn-duo-outline-secondary btn-sm btn-group-back">
        <i class="bi bi-arrow-left me-1" aria-hidden="true"></i>Volver a materias
      </button>
      <span class="subject-group-route-counter">${escapeHtml(routeLabel)}</span>
    </div>

    <div class="subject-group-context-panel">
      <div class="d-flex align-items-start gap-3 min-w-0">
        <span class="subject-icon-box subject-icon-box-sm ${iconColorClass}">
          <i class="bi ${escapeHtml(group.icono || "bi-journals")}" aria-hidden="true"></i>
        </span>
        <div class="min-w-0 flex-grow-1">
          <h3 class="subject-group-context-title">${escapeHtml(group.nombre)}</h3>
          <p class="subject-group-context-desc">${escapeHtml(group.descripcion || "")}</p>
        </div>
      </div>

      <div class="subject-group-context-progress">
        <div class="d-flex justify-content-between align-items-center small fw-bold mb-1 gap-2">
          <span class="text-secondary">Progreso del área · ${doneNodes}/${totalNodes} temas</span>
          <span class="text-success flex-shrink-0">${pct}%</span>
        </div>
        <div class="duo-progress-track duo-progress-track-slim">
          <div class="duo-progress-fill subject-group-progress-fill"></div>
        </div>
      </div>
    </div>
  `;

  const progressFill = headerSection.querySelector(".subject-group-progress-fill");
  if (progressFill) {
    progressFill.style.width = `${pct}%`;
  }

  headerSection.querySelector("#btn-materias-group-back")?.addEventListener("click", () => {
    appContext.selectedMateriaGroupId = null;
    renderMateriasSection();
  });

  detailWrap.appendChild(headerSection);

  const divider = document.createElement("div");
  divider.className = "subject-group-routes-divider";
  divider.innerHTML = `
    <span class="subject-group-routes-label">
      <i class="bi bi-signpost-split me-1" aria-hidden="true"></i>ELIGE TU RUTA
    </span>
    <span class="subject-group-routes-line" aria-hidden="true"></span>
  `;
  detailWrap.appendChild(divider);

  const row = document.createElement("div");
  row.className = "row g-3 g-md-4";

  group.materias.forEach((mat) => {
    const skills = getMateriaSkills(mat);
    const doneMat = skills.filter((s) => state.nodos_estado?.[s.id] === "unlocked").length;
    const pctMat = calcularDominioMateria(mat, state);
    const initiated = Boolean(state.is_tester) || isMateriaIniciada(mat.id);
    const isCurrentActive = state.materia_activa === mat.id;
    const nivel = Number(mat.nivel ?? (mat.etapa === "facultad" ? 1 : 0));
    const iconColorClassMat = getSubjectIconClass(mat.color || group.color);
    const levelText = mat.codigo ? `Nivel ${nivel} · ${mat.codigo}` : `Nivel ${nivel}`;
    const btnLabel = initiated ? "Continuar" : "Entrar";
    const prereqNames = getMateriaPrerequisiteNames(mat.id);
    const prereqText =
      prereqNames.length > 0
        ? `Bases sugeridas: ${prereqNames.join(", ")}`
        : "Punto de inicio recomendado";

    const col = document.createElement("div");
    col.className = "col-12 col-md-6";

    const card = document.createElement("article");
    card.className = `duo-card subject-catalog-card p-3 p-sm-4 h-100 d-flex flex-column${isCurrentActive ? " is-active-subject" : ""}`;
    card.dataset.materiaId = mat.id;

    card.innerHTML = `
      <div class="d-flex align-items-start gap-3 mb-2 min-w-0">
        <span class="subject-icon-box ${iconColorClassMat}">
          <i class="bi ${escapeHtml(mat.icono || "bi-book-fill")}" aria-hidden="true"></i>
        </span>
        <div class="min-w-0 flex-grow-1">
          <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
            <span class="small fw-bold text-secondary">${escapeHtml(levelText)}</span>
            ${
              isCurrentActive
                ? '<span class="badge rounded-pill subject-active-badge">Activa</span>'
                : ""
            }
          </div>
          <h4 class="h5 fw-black mb-0">${escapeHtml(mat.nombre)}</h4>
        </div>
      </div>

      <p class="small text-secondary subject-card-desc mb-2">${escapeHtml(mat.descripcion || "")}</p>

      <div class="subject-prereq-meta small text-secondary mb-3">
        <i class="bi bi-diagram-3 me-1" aria-hidden="true"></i>${escapeHtml(prereqText)}
      </div>

      <div class="mb-3">
        <div class="d-flex justify-content-between align-items-center small fw-bold mb-1 gap-2">
          <span class="text-secondary">${doneMat}/${skills.length} temas</span>
          <span class="text-success flex-shrink-0">${pctMat}%</span>
        </div>
        <div class="duo-progress-track duo-progress-track-slim">
          <div class="duo-progress-fill" style="width: ${pctMat}%;"></div>
        </div>
      </div>

      <div class="mt-auto pt-1">
        <button type="button" class="btn btn-duo btn-duo-green w-100 btn-go-subject-path">
          ${btnLabel}
        </button>
      </div>
    `;

    card.querySelector(".btn-go-subject-path")?.addEventListener("click", () => {
      openSubmateriaCamino(mat);
    });

    col.appendChild(card);
    row.appendChild(col);
  });

  detailWrap.appendChild(row);
  container.appendChild(detailWrap);
}

function normalizeMateriasSearchText(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function setMateriasSearchQuery(rawQuery = "") {
  appContext.materiasSearchQuery = String(rawQuery || "");
  if (dom["materias-search-input"] && dom["materias-search-input"].value !== appContext.materiasSearchQuery) {
    dom["materias-search-input"].value = appContext.materiasSearchQuery;
  }
  dom["btn-materias-search-clear"]?.classList.toggle(
    "d-none",
    appContext.materiasSearchQuery.trim().length === 0
  );
  if (appContext.activeSection === "materias" && appContext.materiasViewMode !== "network") {
    renderMateriasSection();
  }
}

function renderMateriasSearchResults(container, activeGroups, rawQuery) {
  const normQuery = normalizeMateriasSearchText(rawQuery);
  const groupById = new Map(activeGroups.map((g) => [g.id, g]));
  const matches = [];

  activeGroups.forEach((group) => {
    const groupNorm = normalizeMateriasSearchText(group.nombre);
    (group.materias || []).forEach((mat) => {
      const skills = getMateriaSkills(mat);
      const units = getMateriaUnidades(mat);

      const directHaystack = normalizeMateriasSearchText(
        `${mat.nombre || ""} ${mat.codigo || ""} ${mat.descripcion || ""} ${group.nombre || ""}`
      );
      const directMatch = directHaystack.includes(normQuery) || groupNorm.includes(normQuery);

      let matchedTopic = "";
      if (!directMatch) {
        const unitMatch = units.find((u) =>
          normalizeMateriasSearchText(u.titulo).includes(normQuery)
        );
        const skillMatch = skills.find((s) =>
          normalizeMateriasSearchText(s.nombre).includes(normQuery)
        );
        if (skillMatch) {
          matchedTopic = `Tema: ${skillMatch.nombre}`;
        } else if (unitMatch) {
          matchedTopic = `Unidad: ${unitMatch.titulo}`;
        } else {
          return;
        }
      }

      matches.push({
        mat,
        group: groupById.get(mat.grupo_id) || group,
        skills,
        matchedTopic,
      });
    });
  });

  const headerRow = document.createElement("div");
  headerRow.className = "materias-search-summary d-flex flex-wrap align-items-center justify-content-between gap-2";
  headerRow.innerHTML = `
    <span class="small fw-bold text-secondary">
      ${matches.length === 1 ? "1 resultado" : `${matches.length} resultados`} para «${escapeHtml(rawQuery.trim())}»
    </span>
  `;
  container.appendChild(headerRow);

  if (matches.length === 0) {
    const emptyBox = document.createElement("div");
    emptyBox.className = "duo-card materias-search-empty text-center p-4";
    emptyBox.innerHTML = `
      <i class="bi bi-search fs-3 text-secondary d-block mb-2" aria-hidden="true"></i>
      <div class="fw-bold text-dark mb-1">Sin coincidencias para «${escapeHtml(rawQuery.trim())}»</div>
      <p class="small text-secondary mb-3">
        Prueba con otro nombre de materia, código o tema (por ejemplo: derivadas, vectores o fracciones).
      </p>
      <button type="button" class="btn btn-duo btn-duo-outline-secondary btn-sm btn-clear-materias-search-empty">
        Limpiar búsqueda
      </button>
    `;
    emptyBox.querySelector(".btn-clear-materias-search-empty")?.addEventListener("click", () => {
      setMateriasSearchQuery("");
      dom["materias-search-input"]?.focus();
    });
    container.appendChild(emptyBox);
    return;
  }

  const listWrap = document.createElement("div");
  listWrap.className = "materias-search-results-list";

  matches.forEach(({ mat, group, skills, matchedTopic }) => {
    const doneMat = skills.filter((s) => state.nodos_estado?.[s.id] === "unlocked").length;
    const pctMat = calcularDominioMateria(mat, state);
    const initiated = Boolean(state.is_tester) || isMateriaIniciada(mat.id);
    const isCurrentActive = state.materia_activa === mat.id;
    const nivel = Number(mat.nivel ?? (mat.etapa === "facultad" ? 1 : 0));
    const iconColorClassMat = getSubjectIconClass(mat.color || group?.color);
    const levelText = mat.codigo ? `Nivel ${nivel} · ${mat.codigo}` : `Nivel ${nivel}`;

    const item = document.createElement("article");
    item.className = `duo-card materias-search-result-card${isCurrentActive ? " is-active-subject" : ""}`;
    item.dataset.materiaId = mat.id;

    item.innerHTML = `
      <div class="materias-search-result-main min-w-0">
        <div class="d-flex align-items-start gap-2 gap-sm-3 min-w-0">
          <span class="subject-icon-box subject-icon-box-sm ${iconColorClassMat}">
            <i class="bi ${escapeHtml(mat.icono || "bi-book-fill")}" aria-hidden="true"></i>
          </span>
          <div class="min-w-0 flex-grow-1">
            <div class="d-flex flex-wrap align-items-center gap-1 gap-sm-2 mb-1">
              <span class="badge rounded-pill text-bg-light border text-secondary">
                <i class="bi ${escapeHtml(group?.icono || "bi-journals")} me-1" aria-hidden="true"></i>${escapeHtml(group?.nombre || "Materia")}
              </span>
              <span class="small fw-bold text-secondary">${escapeHtml(levelText)}</span>
              ${
                isCurrentActive
                  ? '<span class="badge rounded-pill subject-active-badge">Activa</span>'
                  : ""
              }
            </div>
            <h4 class="h6 fw-black mb-1">${escapeHtml(mat.nombre)}</h4>
            ${
              matchedTopic
                ? `<div class="materias-search-match-hint small text-primary fw-semibold mb-1">${escapeHtml(matchedTopic)}</div>`
                : ""
            }
            <div class="materias-search-progress">
              <div class="d-flex justify-content-between align-items-center small fw-bold mb-1 gap-2">
                <span class="text-secondary">${doneMat}/${skills.length} temas</span>
                <span class="text-success flex-shrink-0">${pctMat}%</span>
              </div>
              <div class="duo-progress-track duo-progress-track-slim">
                <div class="duo-progress-fill materias-search-progress-fill"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="materias-search-result-action">
        <button type="button" class="btn btn-duo btn-duo-green btn-sm w-100 btn-go-subject-path">
          ${initiated ? "Continuar" : "Entrar"}
        </button>
      </div>
    `;

    const fillEl = item.querySelector(".materias-search-progress-fill");
    if (fillEl) {
      fillEl.style.width = `${pctMat}%`;
    }

    item.querySelector(".btn-go-subject-path")?.addEventListener("click", () => {
      openSubmateriaCamino(mat);
    });

    listWrap.appendChild(item);
  });

  container.appendChild(listWrap);
}

export function renderMateriasSection() {
  const container = dom["subjects-catalog-container"];
  if (!appContext.skillsDB) return;

  const allMaterias = getAllMaterias();
  const activeGroups = getActiveCurriculumGroups();

  if (dom["materias-kicker"]) {
    dom["materias-kicker"].textContent =
      `${activeGroups.length} MATERIAS · ${allMaterias.length} RUTAS ACTIVAS`;
  }
  if (dom["materias-stage-pill"]) {
    dom["materias-stage-pill"].textContent = `${allMaterias.length} Rutas · Acceso Libre`;
  }

  const mode = appContext.materiasViewMode === "network" ? "network" : "levels";
  dom["btn-materias-view-levels"]?.classList.toggle("active", mode === "levels");
  dom["btn-materias-view-levels"]?.setAttribute("aria-selected", String(mode === "levels"));
  dom["btn-materias-view-network"]?.classList.toggle("active", mode === "network");
  dom["btn-materias-view-network"]?.setAttribute("aria-selected", String(mode === "network"));

  dom["materias-levels-view"]?.classList.toggle("d-none", mode !== "levels");
  dom["materias-network-view"]?.classList.toggle("d-none", mode !== "network");

  if (mode === "network") {
    renderKnowledgeNetwork();
    return;
  }

  if (!container) return;
  container.innerHTML = "";

  const searchQuery = String(appContext.materiasSearchQuery || "");
  if (dom["materias-search-input"] && dom["materias-search-input"].value !== searchQuery) {
    dom["materias-search-input"].value = searchQuery;
  }
  dom["btn-materias-search-clear"]?.classList.toggle("d-none", searchQuery.trim().length === 0);

  if (searchQuery.trim().length > 0) {
    renderMateriasSearchResults(container, activeGroups, searchQuery);
    return;
  }

  const selectedGroup = appContext.selectedMateriaGroupId
    ? activeGroups.find((g) => g.id === appContext.selectedMateriaGroupId) || null
    : null;

  if (!selectedGroup) {
    appContext.selectedMateriaGroupId = null;
    renderMateriasGroupsOverview(container, activeGroups);
  } else {
    renderMateriaGroupDetail(container, selectedGroup);
  }
}

/* ========================================================================
   Helpers de Rango, Medallas y Avance Global (Exclusivos de Perfil)
   ======================================================================== */

export function renderRankCard(prefix) {
  const rank = obtenerRangoFNI(state.xp);
  const levelEl = dom[`${prefix}-rank-level`];
  const titleEl = dom[`${prefix}-rank-title`];
  const xpEl = dom[`${prefix}-rank-xp`];
  const nextEl = dom[`${prefix}-rank-next-label`];
  const barEl = dom[`${prefix}-rank-bar`];

  if (levelEl) levelEl.textContent = `Nivel ${rank.nivel}`;
  if (titleEl) titleEl.textContent = rank.titulo;
  if (xpEl) xpEl.textContent = `⚡ ${rank.xpActual} XP`;
  if (nextEl) {
    if (rank.xpSiguiente !== null) {
      const remaining = Math.max(0, rank.xpSiguiente - rank.xpActual);
      nextEl.textContent = `Faltan ${remaining} XP para el siguiente rango (${rank.xpSiguiente} XP)`;
    } else {
      nextEl.textContent = "¡Rango máximo de Maestro alcanzado!";
    }
  }
  if (barEl) {
    barEl.style.width = `${rank.progresoPct}%`;
    barEl.setAttribute("aria-valuenow", String(rank.progresoPct));
  }
}

export function renderMedalsGrid(containerEl, countEl, kpiEl = null) {
  if (!containerEl) return;
  const medals = obtenerMedallas(state);
  const unlockedTotal = medals.filter((m) => m.desbloqueada).length;
  const summaryText = `${unlockedTotal}/${medals.length}`;

  if (countEl) {
    countEl.textContent = summaryText;
  }
  if (kpiEl) {
    kpiEl.textContent = summaryText;
  }

  containerEl.innerHTML = "";
  medals.forEach((medal) => {
    const tile = document.createElement("div");
    tile.className = `medal-tile ${medal.desbloqueada ? "is-unlocked" : "is-locked"}`;
    tile.title = medal.descripcion;
    const statusLabel = medal.desbloqueada ? "Desbloqueada" : "Por desbloquear";
    const statusIcon = medal.desbloqueada ? "bi-check-lg" : "bi-lock-fill";
    const statusClass = medal.desbloqueada ? "is-unlocked" : "is-locked";
    tile.innerHTML = `
      <span
        class="medal-tile-status-badge ${statusClass}"
        aria-label="${statusLabel}"
        title="${statusLabel}"
      >
        <i class="bi ${statusIcon}" aria-hidden="true"></i>
      </span>
      <span class="medal-tile-icon" aria-hidden="true">${escapeHtml(medal.icono)}</span>
      <div class="medal-tile-name">${escapeHtml(medal.nombre)}</div>
      <div class="medal-tile-desc">${escapeHtml(medal.descripcion)}</div>
    `;
    containerEl.appendChild(tile);
  });
}

export function renderGlobalSubjectsProgress(containerEl, badgeEl) {
  if (!containerEl || !appContext.skillsDB) return;

  const entries = [];
  [0, 1].forEach((lvl) => {
    const label = lvl === 0 ? "Nivel 0" : "Nivel 1";
    getAllMaterias()
      .filter((m) => Number(m.nivel ?? (m.etapa === "facultad" ? 1 : 0)) === lvl)
      .forEach((mat) => {
        const skills = getMateriaSkills(mat);
        const done = skills.filter((s) => state.nodos_estado[s.id] === "unlocked").length;
        const pct = calcularDominioMateria(mat, state);
        entries.push({ mat, stageLabel: label, done, total: skills.length, pct });
      });
  });

  if (badgeEl) {
    const totalSkills = entries.reduce((acc, e) => acc + e.total, 0);
    const totalDone = entries.reduce((acc, e) => acc + e.done, 0);
    const avgPct =
      entries.length > 0
        ? Math.round(entries.reduce((acc, e) => acc + e.pct, 0) / entries.length)
        : 0;
    badgeEl.textContent = `${avgPct}% promedio · ${totalDone}/${totalSkills} temas`;
  }

  containerEl.innerHTML = "";
  entries.forEach(({ mat, stageLabel, done, total, pct }) => {
    const row = document.createElement("div");
    row.className = "profile-subject-row";
    const fillStyle =
      pct >= 75 ? "" : pct > 0 ? "background: linear-gradient(90deg, #1cb0f6 0%, #58cc02 100%);" : "";
    row.innerHTML = `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1">
        <div class="d-flex align-items-center gap-2" style="min-width: 0;">
          <i class="bi ${escapeHtml(mat.icono || "bi-book-fill")} text-primary"></i>
          <span class="fw-bold small text-dark">${escapeHtml(mat.nombre)}</span>
          <span class="badge rounded-pill text-bg-light border text-secondary" style="font-size: 0.7rem;">${escapeHtml(stageLabel)}</span>
        </div>
        <div class="small fw-bold ${pct > 0 ? "text-success" : "text-secondary"}">
          ${done}/${total} temas · ${pct}%
        </div>
      </div>
      <div class="duo-progress-track duo-progress-track-slim">
        <div class="duo-progress-fill" style="width: ${pct}%; ${fillStyle}"></div>
      </div>
    `;
    containerEl.appendChild(row);
  });
}

/* ========================================================================
   Sección C: Mis Skills (Analítica 100% Específica por Materia)
   ======================================================================== */

export function getSkillsSelectedMateria() {
  const materias = getAllMaterias();
  if (materias.length === 0) return null;

  if (appContext.skillsSelectedMateriaId) {
    const resolved = findMateriaById(appContext.skillsSelectedMateriaId)?.materia;
    if (resolved) {
      appContext.skillsSelectedMateriaId = resolved.id;
      return resolved;
    }
  }

  const activeMat = getActiveMateria();
  const chosen =
    activeMat && materias.some((m) => m.id === activeMat.id) ? activeMat : materias[0];
  appContext.skillsSelectedMateriaId = chosen?.id || null;
  return chosen || null;
}

function normalizeSkillsCompareText(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function getPendingErrorsForSkill(skill, selectedMat) {
  const history = Array.isArray(state.historial_errores) ? state.historial_errores : [];
  if (!skill || history.length === 0) return [];
  const skillNorm = normalizeSkillsCompareText(skill.nombre);
  if (!skillNorm) return [];

  return history.filter((entry) => {
    if (!entry || entry.superado) return false;
    if (selectedMat && !errorMatchesMateria(entry, selectedMat)) return false;
    const temaNorm = normalizeSkillsCompareText(entry.tema);
    if (!temaNorm) return false;
    return (
      temaNorm === skillNorm ||
      temaNorm.includes(skillNorm) ||
      skillNorm.includes(temaNorm)
    );
  });
}

function getSkillsUnitsWithFallback(selectedMat, skills) {
  const rawUnits = getMateriaUnidades(selectedMat);
  if (rawUnits.length > 0) return rawUnits;
  return [
    {
      id: `${selectedMat?.id || "materia"}_temas`,
      titulo: "Temas",
      descripcion: "",
      bases_requeridas: [],
      nodos_ids: skills.map((s) => s.id),
    },
  ];
}

function selectSkillsMateria(mat) {
  if (!mat) return;
  const matStageKey =
    mat.etapa || (Number(mat.nivel ?? 0) === 0 ? "pre_u" : "facultad");

  state.etapa = matStageKey;
  state.materia_activa = mat.id;
  appContext.skillsSelectedMateriaId = mat.id;
  appContext.skillsSelectedGroupId = findGroupForMateria(mat)?.id || null;
  appContext.skillsOpenUnitIds = null;
  appContext.skillsOpenUnitsMateriaId = null;

  ensureMateriaFirstNodeActive(mat, {
    markInitiated: Boolean(state.is_tester),
    persist: false,
  });
  if (state.is_tester || isMateriaIniciada(mat.id)) {
    ensureConsistentNodeStatesForStage(matStageKey, { persist: false });
  }

  saveState();
  updateGreetingUI();
  updateTopbar();
  renderSkillsSection();
}

function renderSkillsSubjectSelector(selectedMat) {
  const groupContainer = dom["skills-group-selector"];
  const subContainer = dom["skills-subsubject-selector"];
  if (!groupContainer || !subContainer) return;

  const activeGroups = getActiveCurriculumGroups();
  groupContainer.innerHTML = "";
  subContainer.innerHTML = "";

  if (activeGroups.length === 0) return;

  const groupFromSelected = selectedMat
    ? activeGroups.find((g) => g.materias.some((m) => m.id === selectedMat.id)) || null
    : null;
  const activeGroup =
    groupFromSelected ||
    activeGroups.find((g) => g.id === appContext.skillsSelectedGroupId) ||
    activeGroups[0];

  appContext.skillsSelectedGroupId = activeGroup?.id || null;

  // Nivel 1: Chips compactos de Materias Grandes
  activeGroups.forEach((group) => {
    const isSelectedGroup = activeGroup && group.id === activeGroup.id;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `skills-group-chip${isSelectedGroup ? " active" : ""}`;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(Boolean(isSelectedGroup)));
    btn.dataset.groupId = group.id;
    btn.innerHTML = `
      <i class="bi ${escapeHtml(group.icono || "bi-journals")}" aria-hidden="true"></i>
      <span class="skills-group-chip-label">${escapeHtml(group.nombre)}</span>
    `;
    btn.addEventListener("click", () => {
      if (isSelectedGroup) return;
      const targetMat =
        group.materias.find((m) => m.id === state.materia_activa) ||
        group.materias.find((m) => isMateriaIniciada(m.id)) ||
        group.materias[0];
      if (targetMat) {
        selectSkillsMateria(targetMat);
      }
    });
    groupContainer.appendChild(btn);
  });

  // Nivel 2: Submaterias del grupo seleccionado con indicador de avance
  const subMaterias = Array.isArray(activeGroup?.materias) ? activeGroup.materias : [];
  subMaterias.forEach((mat) => {
    const isSelected = selectedMat && mat.id === selectedMat.id;
    const pct = calcularDominioMateria(mat, state);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `skills-subsubject-pill${isSelected ? " active" : ""}`;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(Boolean(isSelected)));
    btn.dataset.materiaId = mat.id;
    btn.innerHTML = `
      <span class="skills-subsubject-name">${escapeHtml(mat.nombre)}</span>
      <span class="skills-subsubject-pct">${pct}%</span>
    `;
    btn.addEventListener("click", () => {
      if (selectedMat && mat.id === selectedMat.id) return;
      selectSkillsMateria(mat);
    });
    subContainer.appendChild(btn);
  });
}

function renderSkillsKpis(selectedMat, skills) {
  const domainPct = calcularDominioMateria(selectedMat, state);
  const completedCount = skills.filter(
    (s) => state.nodos_estado[s.id] === "unlocked"
  ).length;

  const aiStats = obtenerMetricasIAMateria(selectedMat.id, state);
  const history = Array.isArray(state.historial_errores) ? state.historial_errores : [];
  const pendingErrors = history.filter(
    (e) => e && !e.superado && errorMatchesMateria(e, selectedMat)
  ).length;
  const blockerNodes = skills.filter(
    (s) => state.nodos_estado[s.id] === "blocker"
  ).length;
  const alertsTotal = pendingErrors + blockerNodes;

  if (dom["skills-kpi-mastery"]) {
    dom["skills-kpi-mastery"].textContent = `${domainPct}%`;
  }
  if (dom["skills-kpi-mastery-bar"]) {
    dom["skills-kpi-mastery-bar"].style.width = `${domainPct}%`;
  }
  if (dom["skills-kpi-mastery-sub"]) {
    dom["skills-kpi-mastery-sub"].textContent = isMateriaIniciada(selectedMat.id)
      ? `Avance real en ${skills.length} temas`
      : "Materia aún sin iniciar";
  }

  if (dom["skills-kpi-completed"]) {
    dom["skills-kpi-completed"].textContent = `${completedCount}/${skills.length}`;
  }
  if (dom["skills-kpi-completed-sub"]) {
    dom["skills-kpi-completed-sub"].textContent =
      skills.length > 0 && completedCount === skills.length
        ? "¡Todos dominados!"
        : `${completedCount} de ${skills.length} temas dominados`;
  }

  if (dom["skills-kpi-ai-accuracy"]) {
    if (aiStats.intentos === 0) {
      dom["skills-kpi-ai-accuracy"].textContent = "Sin intentos aún";
      dom["skills-kpi-ai-accuracy"].className =
        "skills-kpi-value skills-kpi-value-sm text-secondary";
    } else {
      dom["skills-kpi-ai-accuracy"].textContent = `${aiStats.precisionPct}%`;
      dom["skills-kpi-ai-accuracy"].className = "skills-kpi-value text-primary";
    }
  }
  if (dom["skills-kpi-ai-detail"]) {
    dom["skills-kpi-ai-detail"].textContent =
      aiStats.intentos === 0
        ? "Sube tu primera foto"
        : `${aiStats.aprobados} aprob. de ${aiStats.intentos} evaluac.`;
  }

  if (dom["skills-kpi-alerts"]) {
    dom["skills-kpi-alerts"].textContent = String(alertsTotal);
    dom["skills-kpi-alerts"].className = `skills-kpi-value ${
      alertsTotal > 0 ? "text-danger" : "text-success"
    }`;
  }
  if (dom["skills-kpi-alerts-sub"]) {
    dom["skills-kpi-alerts-sub"].textContent = `${pendingErrors} en Baúl · ${blockerNodes} críticos`;
  }
}

function renderPreExamWarnings(selectedMat) {
  const emptyEl = dom["pre-exam-warnings-empty"];
  const listEl = dom["pre-exam-warnings-list"];
  if (!listEl) return;

  if (dom["pre-exam-warnings-badge"]) {
    dom["pre-exam-warnings-badge"].textContent = selectedMat
      ? `Top 3 · ${selectedMat.nombre}`
      : "Top 3 Alertas";
  }

  const topWarnings = obtenerFallosRepetitivos(state, selectedMat);
  if (topWarnings.length === 0) {
    emptyEl?.classList.remove("d-none");
    listEl.classList.add("d-none");
    listEl.innerHTML = "";
    return;
  }

  emptyEl?.classList.add("d-none");
  listEl.classList.remove("d-none");
  listEl.innerHTML = "";

  topWarnings.forEach((item, idx) => {
    const row = document.createElement("div");
    row.className = "pre-exam-warning-item";
    const tipoLabel =
      item.tipo_error === "fallo_prerrequisito" ? "Base previa" : "Error operativo";
    row.innerHTML = `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div class="fw-bold text-dark small">
          ${idx + 1}. ${escapeHtml(item.tema)}: <span class="text-danger-emphasis">${escapeHtml(item.resumen)}</span>
        </div>
        <div class="d-flex align-items-center gap-1 flex-shrink-0">
          <span class="badge rounded-pill text-bg-light border text-secondary">${escapeHtml(tipoLabel)}</span>
          <span class="badge rounded-pill text-bg-warning text-dark">${item.count}×</span>
        </div>
      </div>
    `;
    listEl.appendChild(row);
  });
}

function skillMatchesTopicFilter(prog, pendingErrors, filterKey) {
  if (filterKey === "pending") return prog.status !== "unlocked";
  if (filterKey === "unlocked") return prog.status === "unlocked";
  if (filterKey === "error") {
    return prog.status === "blocker" || pendingErrors.length > 0;
  }
  return true;
}

export function setSkillsTopicFilter(filterKey = "all") {
  const valid = new Set(["all", "pending", "unlocked", "error"]);
  const nextFilter = valid.has(filterKey) ? filterKey : "all";
  appContext.skillsTopicFilter = nextFilter;

  const selectedMat = getSkillsSelectedMateria();
  if (!selectedMat) return;
  const skills = getMateriaSkills(selectedMat);

  if (nextFilter === "error" || nextFilter === "unlocked") {
    const units = getSkillsUnitsWithFallback(selectedMat, skills);
    const skillById = new Map(skills.map((s) => [s.id, s]));
    const matchingUnitIds = new Set();
    units.forEach((unit) => {
      const hasMatch = (unit.nodos_ids || []).some((nid) => {
        const skill = skillById.get(nid);
        if (!skill) return false;
        const prog = obtenerProgresoNodo(skill.id, state);
        const pendingErrors = getPendingErrorsForSkill(skill, selectedMat);
        return skillMatchesTopicFilter(prog, pendingErrors, nextFilter);
      });
      if (hasMatch) matchingUnitIds.add(unit.id);
    });
    appContext.skillsOpenUnitIds = matchingUnitIds;
    appContext.skillsOpenUnitsMateriaId = selectedMat.id;
  } else {
    appContext.skillsOpenUnitIds = null;
    appContext.skillsOpenUnitsMateriaId = null;
  }

  renderSkillsTopicsBreakdown(selectedMat, skills);
}

export function toggleAllSkillsUnits() {
  const selectedMat = getSkillsSelectedMateria();
  if (!selectedMat) return;
  const skills = getMateriaSkills(selectedMat);
  const units = getSkillsUnitsWithFallback(selectedMat, skills);
  const skillById = new Map(skills.map((s) => [s.id, s]));
  const filterKey = appContext.skillsTopicFilter || "all";

  const visibleUnitIds = units
    .filter((unit) =>
      (unit.nodos_ids || []).some((nid) => {
        const skill = skillById.get(nid);
        if (!skill) return false;
        const prog = obtenerProgresoNodo(skill.id, state);
        const pendingErrors = getPendingErrorsForSkill(skill, selectedMat);
        return skillMatchesTopicFilter(prog, pendingErrors, filterKey);
      })
    )
    .map((u) => u.id);

  if (visibleUnitIds.length === 0) return;

  const currentOpen =
    appContext.skillsOpenUnitIds instanceof Set ? appContext.skillsOpenUnitIds : new Set();
  const allOpen = visibleUnitIds.every((id) => currentOpen.has(id));

  appContext.skillsOpenUnitIds = allOpen ? new Set() : new Set(visibleUnitIds);
  appContext.skillsOpenUnitsMateriaId = selectedMat.id;
  renderSkillsTopicsBreakdown(selectedMat, skills);
}

function renderSkillsTopicsBreakdown(selectedMat, skills) {
  const listEl = dom["skills-topics-breakdown"];
  if (!listEl) return;

  const filterKey = appContext.skillsTopicFilter || "all";
  const units = getSkillsUnitsWithFallback(selectedMat, skills);
  const skillById = new Map(skills.map((s) => [s.id, s]));

  if (dom["skills-topics-heading"]) {
    dom["skills-topics-heading"].textContent = `Desglose por Unidades · ${selectedMat.nombre}`;
  }
  if (dom["skills-topics-count"]) {
    dom["skills-topics-count"].textContent = `${skills.length} temas`;
  }

  const skillMetaMap = new Map();
  const counts = { all: skills.length, pending: 0, unlocked: 0, error: 0 };

  skills.forEach((skill) => {
    const prog = obtenerProgresoNodo(skill.id, state);
    const pendingErrors = getPendingErrorsForSkill(skill, selectedMat);
    const hasError = prog.status === "blocker" || pendingErrors.length > 0;
    if (prog.status === "unlocked") counts.unlocked += 1;
    else counts.pending += 1;
    if (hasError) counts.error += 1;
    skillMetaMap.set(skill.id, { prog, pendingErrors, hasError });
  });

  // Actualizar chips de filtro rápido
  const filtersContainer = dom["skills-topic-filters"];
  if (filtersContainer) {
    const labels = {
      all: "Todos",
      pending: "Pendientes",
      unlocked: "Dominados",
      error: "Con error",
    };
    filtersContainer.querySelectorAll(".skills-filter-chip[data-topic-filter]").forEach((btn) => {
      const key = btn.dataset.topicFilter || "all";
      const isActive = key === filterKey;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", String(isActive));
      const countVal = counts[key] ?? 0;
      btn.innerHTML = `<span>${escapeHtml(labels[key] || key)}</span><span class="skills-filter-count">${countVal}</span>`;
    });
  }

  // Filtrar unidades y temas
  const visibleUnits = [];
  units.forEach((unit) => {
    const unitSkills = (unit.nodos_ids || [])
      .map((nid) => skillById.get(nid))
      .filter(Boolean);
    if (unitSkills.length === 0) return;

    const doneInUnit = unitSkills.filter(
      (s) => skillMetaMap.get(s.id)?.prog.status === "unlocked"
    ).length;
    const filteredSkills = unitSkills.filter((s) => {
      const meta = skillMetaMap.get(s.id);
      return meta && skillMatchesTopicFilter(meta.prog, meta.pendingErrors, filterKey);
    });

    if (filteredSkills.length > 0) {
      visibleUnits.push({
        unit,
        totalInUnit: unitSkills.length,
        doneInUnit,
        filteredSkills,
      });
    }
  });

  // Inicializar estado de acordeones abiertos (primera unidad incompleta por defecto)
  if (
    !(appContext.skillsOpenUnitIds instanceof Set) ||
    appContext.skillsOpenUnitsMateriaId !== selectedMat.id
  ) {
    const defaultOpen = new Set();
    if (filterKey === "error" || filterKey === "unlocked") {
      visibleUnits.forEach((entry) => defaultOpen.add(entry.unit.id));
    } else {
      const firstIncomplete =
        visibleUnits.find((entry) => entry.doneInUnit < entry.totalInUnit) ||
        visibleUnits[0] ||
        null;
      if (firstIncomplete) {
        defaultOpen.add(firstIncomplete.unit.id);
      }
    }
    appContext.skillsOpenUnitIds = defaultOpen;
    appContext.skillsOpenUnitsMateriaId = selectedMat.id;
  }

  const openSet = appContext.skillsOpenUnitIds;
  const toggleAllBtn = dom["btn-skills-toggle-all-units"];
  if (toggleAllBtn) {
    if (visibleUnits.length === 0) {
      toggleAllBtn.classList.add("d-none");
    } else {
      toggleAllBtn.classList.remove("d-none");
      const allOpen = visibleUnits.every((entry) => openSet.has(entry.unit.id));
      toggleAllBtn.textContent = allOpen ? "Colapsar todo" : "Expandir todo";
      toggleAllBtn.setAttribute("aria-expanded", String(allOpen));
    }
  }

  listEl.innerHTML = "";

  if (visibleUnits.length === 0) {
    const emptyMessages = {
      error: "No tienes temas con errores pendientes en esta materia.",
      unlocked: "Aún no tienes temas dominados en esta materia.",
      pending: "¡Felicidades! Ya dominaste todos los temas de esta materia.",
      all: "No hay temas disponibles para esta materia.",
    };
    const emptyIcon =
      filterKey === "error" || filterKey === "pending"
        ? "bi-check-circle text-success"
        : "bi-inbox text-secondary";
    const emptyBox = document.createElement("div");
    emptyBox.className = "skills-topics-empty text-center p-4";
    emptyBox.innerHTML = `
      <i class="bi ${emptyIcon} fs-3 d-block mb-2" aria-hidden="true"></i>
      <div class="small text-secondary">${escapeHtml(emptyMessages[filterKey] || emptyMessages.all)}</div>
    `;
    listEl.appendChild(emptyBox);
    return;
  }

  visibleUnits.forEach(({ unit, totalInUnit, doneInUnit, filteredSkills }) => {
    const isOpen = openSet.has(unit.id);
    const unitPct = totalInUnit > 0 ? Math.round((doneInUnit / totalInUnit) * 100) : 0;

    const accordion = document.createElement("div");
    accordion.className = `skills-unit-accordion${isOpen ? " is-open" : ""}`;
    accordion.dataset.unitId = unit.id;

    const triggerBtn = document.createElement("button");
    triggerBtn.type = "button";
    triggerBtn.className = "skills-unit-accordion-trigger";
    triggerBtn.setAttribute("aria-expanded", String(isOpen));
    triggerBtn.innerHTML = `
      <div class="skills-unit-trigger-main min-w-0 flex-grow-1">
        <div class="skills-unit-trigger-top">
          <span class="skills-unit-title">${escapeHtml(unit.titulo)}</span>
          <span class="skills-unit-count">${doneInUnit}/${totalInUnit}</span>
        </div>
        <div class="skills-unit-mini-track" aria-hidden="true">
          <div class="skills-unit-mini-fill${unitPct === 100 ? " is-complete" : ""}"></div>
        </div>
      </div>
      <i class="bi bi-chevron-down skills-unit-chevron" aria-hidden="true"></i>
    `;
    const miniFill = triggerBtn.querySelector(".skills-unit-mini-fill");
    if (miniFill) {
      miniFill.style.width = `${unitPct}%`;
    }

    const bodyEl = document.createElement("div");
    bodyEl.className = `skills-unit-accordion-body${isOpen ? "" : " d-none"}`;

    triggerBtn.addEventListener("click", () => {
      if (openSet.has(unit.id)) {
        openSet.delete(unit.id);
      } else {
        openSet.add(unit.id);
      }
      renderSkillsTopicsBreakdown(selectedMat, skills);
    });

    filteredSkills.forEach((skill) => {
      const { prog, pendingErrors, hasError } = skillMetaMap.get(skill.id);

      let statusLabel = "Pendiente";
      let statusCls = "is-locked";
      if (hasError) {
        statusLabel = prog.status === "blocker" ? "Refuerzo" : "Con error";
        statusCls = "is-error";
      } else if (prog.status === "unlocked") {
        statusLabel = "Dominado";
        statusCls = "is-unlocked";
      } else if (prog.status === "active") {
        statusLabel = "En curso";
        statusCls = "is-active";
      }

      let secondaryHtml = "";
      if (pendingErrors.length > 0) {
        secondaryHtml = `<span class="skills-topic-sub is-error">⚠️ ${escapeHtml(pendingErrors[0].resumen)}</span>`;
      } else if (prog.status === "blocker") {
        secondaryHtml = `<span class="skills-topic-sub is-error">⚠️ Refuerzo prioritario pendiente</span>`;
      } else if (prog.status === "active") {
        const stepInfo = prog.steps > 0 ? ` · Paso ${prog.steps}/3` : "";
        secondaryHtml = `<span class="skills-topic-sub is-next">Siguiente recomendado${stepInfo}</span>`;
      }

      const rowBtn = document.createElement("button");
      rowBtn.type = "button";
      rowBtn.className = `skills-topic-row ${statusCls}`;
      rowBtn.dataset.skillId = skill.id;
      rowBtn.setAttribute(
        "aria-label",
        `Ir al tema #${skill.ranking_criticidad} ${skill.nombre} en Camino (${statusLabel})`
      );
      rowBtn.innerHTML = `
        <span class="skills-topic-row-main min-w-0">
          <span class="skills-topic-headline">
            <span class="skills-topic-num">#${escapeHtml(skill.ranking_criticidad)}</span>
            <span class="skills-topic-title">${formatMathTitleHtml(skill.nombre)}</span>
          </span>
          ${secondaryHtml}
        </span>
        <span class="skills-topic-row-meta flex-shrink-0">
          <span class="skills-status-pill ${statusCls}">${escapeHtml(statusLabel)}</span>
          <i class="bi bi-arrow-right skills-topic-arrow" aria-hidden="true"></i>
        </span>
      `;

      rowBtn.addEventListener("click", () => {
        const matStageKey =
          selectedMat.etapa || (Number(selectedMat.nivel ?? 0) === 0 ? "pre_u" : "facultad");
        state.etapa = matStageKey;
        state.materia_activa = selectedMat.id;
        appContext.skillsSelectedMateriaId = selectedMat.id;
        appContext.skillsSelectedGroupId = findGroupForMateria(selectedMat)?.id || null;
        ensureMateriaFirstNodeActive(selectedMat, {
          markInitiated: Boolean(state.is_tester),
          persist: false,
        });
        if (state.is_tester || isMateriaIniciada(selectedMat.id)) {
          ensureConsistentNodeStatesForStage(matStageKey, { persist: false });
        }
        saveState();
        updateGreetingUI();
        updateTopbar();
        enterSectionHandler("camino");
        window.requestAnimationFrame(() => scrollToPathNode(skill.id));
      });

      bodyEl.appendChild(rowBtn);
    });

    accordion.appendChild(triggerBtn);
    accordion.appendChild(bodyEl);
    listEl.appendChild(accordion);
  });

  renderMath(listEl);
}

function buildCurriculumGroupsRadarData() {
  const groups = getActiveCurriculumGroups().slice(0, 6);
  const rawLabels = [];
  const scoreMap = {};
  const fullLabels = {};
  const fullLabelsList = [];

  groups.forEach((group) => {
    const { pct } = computeGroupProgress(group);
    const key = String(group.nombre || group.id || "Área").trim();
    rawLabels.push(key);
    scoreMap[key] = pct;
    fullLabels[key] = group.nombre || key;
    fullLabelsList.push(group.nombre || key);
  });

  return { rawLabels, scoreMap, fullLabels, fullLabelsList };
}

function renderSkillsRadarChart(selectedMat) {
  const mode = appContext.skillsRadarMode === "groups" ? "groups" : "subject";
  const btnSubject = dom["btn-skills-radar-subject"];
  const btnGroups = dom["btn-skills-radar-groups"];

  if (btnSubject) {
    btnSubject.classList.toggle("active", mode === "subject");
    btnSubject.setAttribute("aria-pressed", String(mode === "subject"));
  }
  if (btnGroups) {
    btnGroups.classList.toggle("active", mode === "groups");
    btnGroups.setAttribute("aria-pressed", String(mode === "groups"));
  }

  let radarData;
  if (mode === "groups") {
    radarData = buildCurriculumGroupsRadarData();
    if (dom["skills-radar-title"]) {
      dom["skills-radar-title"].textContent = "Radar por Áreas Globales";
    }
    if (dom["skills-radar-subtitle"]) {
      dom["skills-radar-subtitle"].textContent =
        "Resumen de dominio (0% a 100%) agrupado por Materias Grandes.";
    }
  } else {
    radarData = buildMateriaRadarData(selectedMat, { useAnswers: false });
    if (dom["skills-radar-title"]) {
      dom["skills-radar-title"].textContent = `Radar de Dominio — ${selectedMat.nombre}`;
    }
    if (dom["skills-radar-subtitle"]) {
      dom["skills-radar-subtitle"].textContent =
        "Avance real (0% a 100%) por unidad en la materia seleccionada.";
    }
  }

  appContext.skillsRadarChartInstance = renderRadarOnCanvas(
    dom["skills-radar-chart"],
    appContext.skillsRadarChartInstance,
    radarData.rawLabels,
    radarData.scoreMap,
    {
      fullLabels: radarData.fullLabels,
      fullLabelsList: radarData.fullLabelsList,
      valueSuffix: "% de progreso real",
    }
  );
}

export function setSkillsRadarMode(mode = "subject") {
  appContext.skillsRadarMode = mode === "groups" ? "groups" : "subject";
  const selectedMat = getSkillsSelectedMateria();
  if (!selectedMat) return;
  renderSkillsRadarChart(selectedMat);
}

export function renderSkillsSection() {
  const selectedMat = getSkillsSelectedMateria();
  if (!selectedMat) return;

  const skills = getMateriaSkills(selectedMat);

  if (dom["skills-selected-badge"]) {
    const nivel = Number(selectedMat.nivel ?? (selectedMat.etapa === "facultad" ? 1 : 0));
    const badgeParts = [selectedMat.codigo, `Nivel ${nivel}`].filter(Boolean);
    dom["skills-selected-badge"].textContent = badgeParts.join(" · ") || selectedMat.nombre;
  }

  renderSkillsSubjectSelector(selectedMat);
  renderSkillsKpis(selectedMat, skills);
  renderSkillsRadarChart(selectedMat);
  renderPreExamWarnings(selectedMat);
  renderErrorVault();
  renderSkillsTopicsBreakdown(selectedMat, skills);
}

export function refreshSkillsRadarForTheme() {
  if (appContext.activeSection !== "skills" && !appContext.skillsRadarChartInstance) {
    return;
  }
  const selectedMat = getSkillsSelectedMateria();
  if (!selectedMat) return;
  renderSkillsRadarChart(selectedMat);
}

export function setVaultFilterScope(scope = "subject") {
  appContext.vaultFilterScope = scope === "all" ? "all" : "subject";
  renderErrorVault();
}

export function renderErrorVault() {
  const listEl = dom["error-vault-list"];
  const countEl = dom["error-vault-count"];
  const emptyEl = dom["error-vault-empty"];
  const emptyTextEl = dom["error-vault-empty-text"];
  const clearBtn = dom["btn-clear-vault"];
  const btnSubject = dom["btn-vault-scope-subject"];
  const btnAll = dom["btn-vault-scope-all"];

  const selectedMat = getSkillsSelectedMateria();
  const scope = appContext.vaultFilterScope === "all" ? "all" : "subject";

  if (btnSubject) {
    btnSubject.classList.toggle("active", scope === "subject");
    btnSubject.setAttribute("aria-pressed", String(scope === "subject"));
    btnSubject.textContent = selectedMat
      ? `Solo ${selectedMat.nombre}`
      : "Solo esta materia";
  }
  if (btnAll) {
    btnAll.classList.toggle("active", scope === "all");
    btnAll.setAttribute("aria-pressed", String(scope === "all"));
  }

  const history = Array.isArray(state.historial_errores)
    ? state.historial_errores
    : [];

  const reversedAll = [...history].reverse();
  const matchingSubject = selectedMat
    ? reversedAll.filter((entry) => errorMatchesMateria(entry, selectedMat))
    : reversedAll;
  const otherSubjects = selectedMat
    ? reversedAll.filter((entry) => !errorMatchesMateria(entry, selectedMat))
    : [];

  const entriesToShow =
    scope === "subject" ? matchingSubject : [...matchingSubject, ...otherSubjects];

  const pendingInView = entriesToShow.filter((item) => !item?.superado).length;

  if (countEl) {
    countEl.textContent =
      pendingInView > 0 ? `${pendingInView} pend.` : String(entriesToShow.length);
  }
  emptyEl?.classList.toggle("d-none", entriesToShow.length > 0);
  if (emptyTextEl) {
    emptyTextEl.textContent =
      scope === "subject" && selectedMat
        ? `Sin errores registrados en ${selectedMat.nombre}. Resuelve retos en el Paso 3 para activar la memoria longitudinal.`
        : "Aún no hay errores guardados. Resuelve un reto en el Paso 3 para activar la memoria longitudinal.";
  }
  clearBtn?.classList.toggle("d-none", history.length === 0);

  if (!listEl) return;
  listEl.innerHTML = "";

  entriesToShow.forEach((entry) => {
    const isResolved = Boolean(entry && entry.superado);
    const resumen = typeof entry === "string" ? entry : entry.resumen || "";
    const tema = typeof entry === "object" && entry ? entry.tema : "";
    const materiaLabel = typeof entry === "object" && entry ? entry.materia : "";
    const fecha = typeof entry === "object" && entry ? entry.fecha : "";

    const li = document.createElement("li");
    li.className = `vault-item${isResolved ? " vault-item-resolved" : ""}`;

    const statusBadge = isResolved
      ? '<span class="badge rounded-pill text-bg-success flex-shrink-0">✅ Superado</span>'
      : '<span class="badge rounded-pill text-bg-warning text-dark flex-shrink-0">Pendiente</span>';

    const metaParts = [materiaLabel, tema, fecha].filter(Boolean);

    li.innerHTML = `
      <div class="d-flex justify-content-between align-items-start gap-2">
        <div class="fw-bold ${isResolved ? "text-success-emphasis" : "text-danger-emphasis"}">${escapeHtml(resumen)}</div>
        ${statusBadge}
      </div>
      ${
        metaParts.length > 0
          ? `<div class="text-secondary mt-1" style="font-size: 0.75rem;">${escapeHtml(metaParts.join(" · "))}</div>`
          : ""
      }
    `;

    if (!isResolved && typeof entry === "object" && entry) {
      const actionWrap = document.createElement("div");
      actionWrap.className = "mt-2";
      const fixBtn = document.createElement("button");
      fixBtn.type = "button";
      fixBtn.className = "btn btn-duo btn-duo-amber btn-sm btn-overcome-error";
      fixBtn.textContent = "🔁 Superar este error";
      fixBtn.addEventListener("click", () => overcomeErrorHandler(entry));
      actionWrap.appendChild(fixBtn);
      li.appendChild(actionWrap);
    }

    listEl.appendChild(li);
  });
}
