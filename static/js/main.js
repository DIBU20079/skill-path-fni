/**
 * Punto de entrada ES Module: inicialización, autenticación, navegación de secciones y perfil.
 */

import {
  apiDemoLogin,
  apiLogin,
  apiLogout,
  apiMe,
  apiRegister,
  apiTesterSync,
  fetchSkillsDB,
} from "./api.js";
import {
  abrirRetoSuperarError,
  checkStep1,
  checkStep2,
  cleanupModalResources,
  closeNodeModal,
  configureChallengeHandlers,
  goToModalStep,
  handleAuditWithAI,
  handleGenerateDynamicExercise,
  handleGenerateGuidedExample,
  handleReinforcePrerequisiteClick,
  handleReturnToOriginalNodeClick,
  handleShowAnalogousExample,
  modalSession,
  openNodeModal,
  renderModalMath,
  resetStep3ForCorrection,
  revealAllGuidedSteps,
  revealNextGuidedStep,
  selectPracticeDifficulty,
  setupPhotoDropzoneEvents,
  switchModalTab,
  toggleStep3FormulasDrawer,
} from "./challenge.js";
import {
  handleDiagnosticNext,
  refreshDiagnosticRadarForTheme,
  startPlacementExam,
  startSimulacroExam,
  startSkipExam,
  startSkipUnitExam,
  stopDiagnosticTimer,
} from "./diagnostic.js";
import {
  closeMascotPopover,
  initMascotUI,
  renderMascotProfileCard,
  syncMascotUI,
} from "./mascot.js";
import {
  configureNetworkHandlers,
  destroyKnowledgeNetwork,
  fitNetworkAll,
  refreshNetworkTheme,
  zoomNetworkIn,
  zoomNetworkOut,
  centerNetworkSelection,
} from "./network.js";
import {
  configureSkilltreeHandlers,
  handleUnitFreePractice,
  handleUnitValidateAndSkip,
  refreshSkillsRadarForTheme,
  renderCaminoSection,
  renderErrorVault,
  renderGlobalSubjectsProgress,
  renderMateriasSection,
  renderMedalsGrid,
  renderRankCard,
  renderSkillsSection,
  scrollToPathNode,
  setMateriasSearchQuery,
  setSkillsRadarMode,
  setSkillsTopicFilter,
  setVaultFilterScope,
  toggleAllSkillsUnits,
} from "./skilltree.js";
import {
  appContext,
  cacheDom,
  calcularDominioMateria,
  clearSessionLocalState,
  dom,
  ensureConsistentNodeStatesForStage,
  ensureMateriaFirstNodeActive,
  escapeHtml,
  findGroupForMateria,
  findMateriaById,
  findSkillGlobal,
  getActiveCurriculumGroups,
  getActiveMateria,
  getAllCurriculumSkills,
  getAllMaterias,
  getAllStageSkills,
  getDiagnosticAreasForStage,
  getMateriaSkills,
  getStageMaterias,
  hideBootstrapModal,
  hydrateStateFromUser,
  isMateriaIniciada,
  obtenerRangoFNI,
  renderMath,
  renderSkillsLoadError,
  saveState,
  shouldShowOnboarding,
  showBootstrapModal,
  showView,
  startMateriaFromScratch,
  state,
  updateGreetingUI,
  updateTopbar,
} from "./state.js";

const THEME_STORAGE_KEY = "skillpath_theme";

function getPreferredTheme() {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch (_error) {
    // Ignora restricciones de localStorage
  }
  if (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  ) {
    return "dark";
  }
  return "light";
}

function syncThemeControlsUI(theme) {
  const isDark = theme === "dark";
  const topbarBtn = dom["btn-topbar-theme-toggle"];
  const topbarIcon = dom["topbar-theme-icon"];

  if (topbarBtn) {
    topbarBtn.setAttribute(
      "aria-label",
      isDark ? "Cambiar a tema claro" : "Cambiar a modo oscuro"
    );
    topbarBtn.setAttribute("aria-pressed", String(isDark));
    topbarBtn.title = isDark ? "Cambiar a tema claro" : "Cambiar a modo oscuro";
  }
  if (topbarIcon) {
    topbarIcon.classList.toggle("bi-sun", isDark);
    topbarIcon.classList.toggle("bi-moon-stars", !isDark);
  }

  dom["btn-profile-theme-light"]?.classList.toggle("active", !isDark);
  dom["btn-profile-theme-light"]?.setAttribute("aria-pressed", String(!isDark));
  dom["btn-profile-theme-dark"]?.classList.toggle("active", isDark);
  dom["btn-profile-theme-dark"]?.setAttribute("aria-pressed", String(isDark));

  if (dom["profile-theme-status"]) {
    dom["profile-theme-status"].textContent = isDark
      ? "Modo oscuro activo. Puedes volver al tema claro cuando quieras."
      : "Tema claro activo. Activa el modo oscuro para reducir el brillo en sesiones nocturnas.";
  }
}

function applyTheme(theme, { persist = false, refreshCharts = true } = {}) {
  const normalized = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", normalized);

  if (persist) {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalized);
    } catch (_error) {
      // Ignora fallos de almacenamiento local
    }
  }

  syncThemeControlsUI(normalized);

  if (refreshCharts) {
    refreshSkillsRadarForTheme();
    refreshDiagnosticRadarForTheme();
    refreshNetworkTheme();
  }
}

function toggleTheme() {
  const current =
    document.documentElement.getAttribute("data-theme") === "dark"
      ? "dark"
      : "light";
  applyTheme(current === "dark" ? "light" : "dark", {
    persist: true,
    refreshCharts: true,
  });
}

function closeTopbarSubjectMenu() {
  const menu = dom["topbar-subject-menu"];
  const btn = dom["btn-topbar-subject"];
  if (menu) menu.classList.add("d-none");
  if (btn) btn.setAttribute("aria-expanded", "false");
}

function renderTopbarSubjectMenu() {
  const menu = dom["topbar-subject-menu"];
  if (!menu) return;

  const activeGroups = getActiveCurriculumGroups();
  menu.innerHTML = "";

  if (activeGroups.length === 0) {
    menu.innerHTML =
      '<div class="small text-secondary px-3 py-2">No hay materias disponibles.</div>';
    return;
  }

  activeGroups.forEach((group) => {
    const groupSection = document.createElement("div");
    groupSection.className = "topbar-subject-group";

    const groupHeader = document.createElement("div");
    groupHeader.className = "topbar-subject-group-header";
    groupHeader.innerHTML = `
      <i class="bi ${escapeHtml(group.icono || "bi-journals")}" aria-hidden="true"></i>
      <span>${escapeHtml(group.nombre)}</span>
    `;
    groupSection.appendChild(groupHeader);

    group.materias.forEach((mat) => {
      const isCurrent = state.materia_activa === mat.id;
      const pct = calcularDominioMateria(mat, state);
      const itemBtn = document.createElement("button");
      itemBtn.type = "button";
      itemBtn.className = `topbar-subject-item${isCurrent ? " is-current" : ""}`;
      itemBtn.setAttribute("role", "menuitem");
      itemBtn.dataset.materiaId = mat.id;
      itemBtn.innerHTML = `
        <span class="topbar-subject-item-name text-truncate">${escapeHtml(mat.nombre)}</span>
        <span class="topbar-subject-item-meta">
          <span>${pct}%</span>
          ${isCurrent ? '<i class="bi bi-check-lg" aria-hidden="true"></i>' : ""}
        </span>
      `;
      itemBtn.addEventListener("click", () => {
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
        closeTopbarSubjectMenu();
        if (appContext.activeSection === "skills") {
          enterAppSection("skills");
        } else if (
          appContext.activeSection === "materias" &&
          appContext.materiasViewMode === "network"
        ) {
          appContext.networkSelectedType = null;
          appContext.networkSelectedId = null;
          enterAppSection("materias");
        } else {
          enterAppSection("camino");
        }
      });
      groupSection.appendChild(itemBtn);
    });

    menu.appendChild(groupSection);
  });

  const footer = document.createElement("div");
  footer.className = "topbar-subject-menu-footer";
  const allBtn = document.createElement("button");
  allBtn.type = "button";
  allBtn.className = "topbar-subject-all-btn";
  allBtn.innerHTML =
    '<i class="bi bi-grid-fill me-2" aria-hidden="true"></i>Ver todas las materias';
  allBtn.addEventListener("click", () => {
    closeTopbarSubjectMenu();
    appContext.materiasViewMode = "levels";
    appContext.selectedMateriaGroupId = null;
    enterAppSection("materias");
  });
  footer.appendChild(allBtn);
  menu.appendChild(footer);
}

function toggleTopbarSubjectMenu() {
  const menu = dom["topbar-subject-menu"];
  const btn = dom["btn-topbar-subject"];
  if (!menu || !btn) return;
  const willOpen = menu.classList.contains("d-none");
  if (willOpen) {
    closeMascotPopover();
    renderTopbarSubjectMenu();
    menu.classList.remove("d-none");
    btn.setAttribute("aria-expanded", "true");
  } else {
    closeTopbarSubjectMenu();
  }
}

function refreshActiveSection() {
  if (appContext.activeSection === "camino") renderCaminoSection();
  else if (appContext.activeSection === "materias") renderMateriasSection();
  else if (appContext.activeSection === "skills") renderSkillsSection();
  else if (appContext.activeSection === "perfil") renderPerfilSection();
}

export function enterAppSection(sectionName) {
  const validSections = ["camino", "materias", "skills", "perfil"];
  const target = validSections.includes(sectionName) ? sectionName : "materias";
  appContext.activeSection = target;

  if (!appContext.skillsDB || getAllMaterias().length === 0) {
    showView("stage-selector");
    return;
  }
  if (!state.etapa) {
    state.etapa = "pre_u";
  }

  ensureConsistentNodeStatesForStage(state.etapa);
  const activeMat = getActiveMateria();
  if (activeMat) {
    ensureMateriaFirstNodeActive(activeMat, {
      markInitiated: Boolean(state.is_tester),
    });
  }

  if (target === "skills" && activeMat) {
    appContext.skillsSelectedMateriaId = activeMat.id;
    appContext.skillsSelectedGroupId = findGroupForMateria(activeMat)?.id || null;
  }

  document.querySelectorAll(".nav-section-btn[data-section]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.section === target);
  });

  showView(target);
  updateGreetingUI();
  updateTopbar();

  if (target === "camino") {
    renderCaminoSection();
  } else if (target === "materias") {
    renderMateriasSection();
  } else if (target === "skills") {
    renderSkillsSection();
  } else if (target === "perfil") {
    renderPerfilSection();
  }
}

/* ========================================================================
   Sección D: Perfil y Modal Dedicado de Ajustes
   ======================================================================== */

function openSettingsModal() {
  if (dom["profile-name-input"]) {
    dom["profile-name-input"].value = state.nombre || "";
  }
  dom["profile-name-saved-msg"]?.classList.add("d-none");
  syncThemeControlsUI(
    document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light"
  );
  showBootstrapModal(dom["settingsModal"]);
}

function closeSettingsModal() {
  hideBootstrapModal(dom["settingsModal"]);
}

function renderPerfilSection() {
  updateGreetingUI();

  const allSkills = getAllCurriculumSkills();
  const doneTotal = allSkills.filter(
    (s) => state.nodos_estado[s.id] === "unlocked"
  ).length;
  const rank = obtenerRangoFNI(state.xp);
  const username = appContext.currentUser?.username || "estudiante";

  if (dom["profile-name-input"]) dom["profile-name-input"].value = state.nombre || "";
  if (dom["profile-username-handle"]) {
    dom["profile-username-handle"].textContent = `@${username}`;
  }
  if (dom["profile-rank-badge"]) {
    dom["profile-rank-badge"].textContent = `🏅 ${rank.titulo}`;
  }
  if (dom["profile-xp"]) dom["profile-xp"].textContent = String(state.xp || 0);
  if (dom["profile-streak"]) dom["profile-streak"].textContent = String(state.racha || 0);
  if (dom["profile-completed"]) {
    dom["profile-completed"].textContent = `${doneTotal}/${allSkills.length}`;
  }

  dom["profile-name-saved-msg"]?.classList.add("d-none");

  const isFacultad = state.etapa === "facultad";
  const isTester = Boolean(state.is_tester);

  dom["profile-tester-badge"]?.classList.toggle("d-none", !isTester);
  dom["profile-tester-card"]?.classList.toggle("d-none", !isTester);
  dom["profile-tester-feedback"]?.classList.add("d-none");

  if (dom["btn-tester-stage-preu"]) {
    dom["btn-tester-stage-preu"].className = `btn btn-duo btn-sm ${
      !isFacultad ? "btn-duo-blue" : "btn-duo-outline-secondary"
    }`;
  }
  if (dom["btn-tester-stage-facultad"]) {
    dom["btn-tester-stage-facultad"].className = `btn btn-duo btn-sm ${
      isFacultad ? "btn-duo-green" : "btn-duo-outline-secondary"
    }`;
  }

  renderRankCard("profile");
  renderMascotProfileCard();
  renderMedalsGrid(
    dom["profile-medals-grid"],
    dom["profile-medals-unlocked-count"],
    dom["profile-medals-kpi"]
  );
  renderGlobalSubjectsProgress(
    dom["profile-subjects-progress-list"],
    dom["profile-global-summary-badge"]
  );
}

function handleProfileNameSave(event) {
  event.preventDefault();
  const newName = (dom["profile-name-input"]?.value || "").trim();
  if (!newName) return;

  state.nombre = newName;
  if (appContext.currentUser) appContext.currentUser.nombre = newName;
  saveState();
  updateGreetingUI();
  dom["profile-name-saved-msg"]?.classList.remove("d-none");
}

function switchStageFromProfile(targetStage) {
  if (!appContext.skillsDB?.[targetStage]) return;
  const materias = getStageMaterias(targetStage);
  state.etapa = targetStage;
  if (appContext.currentUser) appContext.currentUser.etapa = targetStage;
  if (!materias.some((m) => m.id === state.materia_activa)) {
    const initiatedMat = materias.find((m) => isMateriaIniciada(m.id));
    state.materia_activa = (initiatedMat || materias[0])?.id || null;
  }
  appContext.skillsSelectedMateriaId = state.materia_activa || null;
  ensureConsistentNodeStatesForStage(targetStage);
  saveState();

  updateGreetingUI();
  updateTopbar();
  renderPerfilSection();
}

function setTesterSyncLoading(isLoading) {
  const btn = dom["btn-tester-sync-all"];
  if (btn) btn.disabled = isLoading;
  dom["btn-tester-sync-label"]?.classList.toggle("d-none", isLoading);
  dom["btn-tester-sync-spinner"]?.classList.toggle("d-none", !isLoading);
}

async function handleTesterSyncAll() {
  if (!state.is_tester) return;
  const feedbackEl = dom["profile-tester-feedback"];
  if (feedbackEl) {
    feedbackEl.className = "alert alert-success d-none mt-3 mb-0";
    feedbackEl.textContent =
      "✅ Sandbox de Tester sincronizado y desbloqueado para todas las materias actuales.";
  }

  setTesterSyncLoading(true);
  try {
    appContext.skillsDB = await fetchSkillsDB();
    const syncedUser = await apiTesterSync(state.etapa);
    hydrateStateFromUser(syncedUser);
    updateGreetingUI();
    updateTopbar();
    renderPerfilSection();
    feedbackEl?.classList.remove("d-none");
  } catch (error) {
    console.error("Error sincronizando Modo Tester:", error);
    if (feedbackEl) {
      feedbackEl.textContent = `❌ ${error.message || "No se pudo sincronizar el sandbox."}`;
      feedbackEl.className = "alert alert-danger mt-3 mb-0";
    }
  } finally {
    setTesterSyncLoading(false);
  }
}

/* ========================================================================
   Autenticación Cloud, Sesiones y Enlace de Eventos
   ======================================================================== */

function setPasswordInputVisible(inputEl, toggleBtn, visible) {
  if (!inputEl || !toggleBtn) return;
  inputEl.type = visible ? "text" : "password";
  toggleBtn.setAttribute("aria-pressed", String(visible));
  toggleBtn.setAttribute(
    "aria-label",
    visible ? "Ocultar contraseña" : "Mostrar contraseña"
  );
  const icon = toggleBtn.querySelector("i");
  if (icon) {
    icon.classList.toggle("bi-eye", !visible);
    icon.classList.toggle("bi-eye-slash", visible);
  }
}

function resetAuthPasswordToggles() {
  setPasswordInputVisible(
    dom["auth-login-password"],
    dom["btn-toggle-login-password"],
    false
  );
  setPasswordInputVisible(
    dom["auth-reg-password"],
    dom["btn-toggle-reg-password"],
    false
  );
}

function togglePasswordVisibility(inputEl, toggleBtn) {
  if (!inputEl || !toggleBtn) return;
  const shouldShow = inputEl.type === "password";
  setPasswordInputVisible(inputEl, toggleBtn, shouldShow);
}

function switchAuthTab(mode) {
  const isRegister = mode === "register";
  dom["tab-auth-login"]?.classList.toggle("active", !isRegister);
  dom["tab-auth-register"]?.classList.toggle("active", isRegister);
  dom["tab-auth-login"]?.setAttribute("aria-selected", String(!isRegister));
  dom["tab-auth-register"]?.setAttribute("aria-selected", String(isRegister));
  dom["form-auth-login"]?.classList.toggle("d-none", isRegister);
  dom["form-auth-register"]?.classList.toggle("d-none", !isRegister);
  dom["auth-login-error"]?.classList.add("d-none");
  dom["auth-reg-error"]?.classList.add("d-none");
  resetAuthPasswordToggles();
}

function setAuthLoading(kind, isLoading) {
  const buttonIds = {
    login: "btn-auth-login",
    register: "btn-auth-register",
    demo: "btn-auth-demo-login",
  };
  const labelPrefix = {
    login: "btn-auth-login",
    register: "btn-auth-register",
    demo: "btn-auth-demo",
  }[kind];

  const btn = dom[buttonIds[kind]];
  if (btn) btn.disabled = isLoading;
  dom[`${labelPrefix}-label`]?.classList.toggle("d-none", isLoading);
  dom[`${labelPrefix}-spinner`]?.classList.toggle("d-none", !isLoading);
}

function showAuthBoxError(el, message) {
  if (!el) return;
  el.textContent = message;
  el.classList.remove("d-none");
}

function renderOnboardingSubjects() {
  const grid = dom["onboarding-subjects-grid"];
  if (!grid) return;

  const materias = getAllMaterias();
  grid.innerHTML = "";

  materias.forEach((mat) => {
    const levelTag =
      Number(mat.nivel ?? (mat.etapa === "facultad" ? 1 : 0)) === 0
        ? "Nivel 0"
        : "Nivel 1";
    const matStage = mat.etapa || (Number(mat.nivel) === 0 ? "pre_u" : "facultad");

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "onboarding-subject-pick";
    btn.dataset.materiaId = mat.id;
    btn.innerHTML = `
      <span class="subject-icon-box onboarding-subject-icon">
        <i class="bi ${escapeHtml(mat.icono || "bi-book-fill")}"></i>
      </span>
      <span class="min-w-0 flex-grow-1 text-start">
        <span class="d-block fw-black text-dark">${escapeHtml(mat.nombre)}</span>
        <span class="d-block small text-secondary">${escapeHtml(levelTag)}${mat.codigo ? ` · ${escapeHtml(mat.codigo)}` : ""}</span>
      </span>
      <i class="bi bi-chevron-right text-secondary flex-shrink-0"></i>
    `;
    btn.addEventListener("click", () => {
      state.onboarding_completado = true;
      state.etapa = matStage;
      state.materia_activa = mat.id;
      appContext.skillsSelectedMateriaId = mat.id;
      ensureMateriaFirstNodeActive(mat, { markInitiated: false, persist: false });
      if (appContext.currentUser) {
        appContext.currentUser.etapa = matStage;
      }
      saveState({ immediate: true });
      enterAppSection("camino");
    });
    grid.appendChild(btn);
  });
}

function startQuickOnboarding() {
  const nombre = state.nombre || appContext.currentUser?.nombre || "Estudiante";
  if (dom["onboarding-welcome-title"]) {
    dom["onboarding-welcome-title"].textContent = `¡Hola, ${nombre}!`;
  }
  dom["onboarding-step-1"]?.classList.remove("d-none");
  dom["onboarding-step-2"]?.classList.add("d-none");
  renderOnboardingSubjects();
  showView("onboarding");
}

async function applyAuthenticatedUser(userData) {
  hydrateStateFromUser(userData);
  updateGreetingUI();
  updateTopbar();
  syncMascotUI({ resetEvent: true });

  if (shouldShowOnboarding()) {
    startQuickOnboarding();
    return;
  }

  const allMaterias = getAllMaterias();
  const activeInitiated =
    state.materia_activa && isMateriaIniciada(state.materia_activa);
  const anyInitiated = allMaterias.find((m) => isMateriaIniciada(m.id));

  if (state.is_tester && state.materia_activa) {
    appContext.materiasViewMode = "levels";
    enterAppSection("materias");
  } else if (activeInitiated) {
    enterAppSection("camino");
  } else if (anyInitiated) {
    state.etapa = anyInitiated.etapa || state.etapa;
    state.materia_activa = anyInitiated.id;
    saveState();
    enterAppSection("camino");
  } else {
    appContext.materiasViewMode = "levels";
    enterAppSection("materias");
  }
}

async function handleLoginSubmit(event) {
  event.preventDefault();
  const errorEl = dom["auth-login-error"];
  errorEl?.classList.add("d-none");

  const username = (dom["auth-login-username"]?.value || "").trim().toLowerCase();
  const password = dom["auth-login-password"]?.value || "";

  if (!username || !password) {
    showAuthBoxError(errorEl, "Ingresa tu usuario y contraseña para continuar.");
    return;
  }

  setAuthLoading("login", true);
  try {
    const user = await apiLogin(username, password);
    if (dom["auth-login-password"]) dom["auth-login-password"].value = "";
    resetAuthPasswordToggles();
    await applyAuthenticatedUser(user);
  } catch (error) {
    showAuthBoxError(errorEl, error.message || "No se pudo iniciar sesión.");
  } finally {
    setAuthLoading("login", false);
  }
}

async function handleRegisterSubmit(event) {
  event.preventDefault();
  const errorEl = dom["auth-reg-error"];
  errorEl?.classList.add("d-none");

  const nombre = (dom["auth-reg-nombre"]?.value || "").trim();
  const username = (dom["auth-reg-username"]?.value || "").trim().toLowerCase();
  const password = dom["auth-reg-password"]?.value || "";
  const selectedStage = document.querySelector('input[name="auth_reg_stage"]:checked');
  const etapa = selectedStage?.value === "facultad" ? "facultad" : "pre_u";

  if (nombre.length < 2) {
    showAuthBoxError(errorEl, "Ingresa un nombre de al menos 2 caracteres.");
    dom["auth-reg-nombre"]?.focus();
    return;
  }
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    showAuthBoxError(
      errorEl,
      "Usuario inválido: usa 3 a 32 caracteres en minúsculas, números, '.', '_' o '-' sin espacios."
    );
    dom["auth-reg-username"]?.focus();
    return;
  }
  if (password.length < 4) {
    showAuthBoxError(errorEl, "La contraseña debe tener al menos 4 caracteres.");
    dom["auth-reg-password"]?.focus();
    return;
  }

  setAuthLoading("register", true);
  try {
    const user = await apiRegister({ nombre, username, password, etapa });
    if (dom["auth-reg-password"]) dom["auth-reg-password"].value = "";
    resetAuthPasswordToggles();
    await applyAuthenticatedUser(user);
  } catch (error) {
    showAuthBoxError(errorEl, error.message || "No se pudo crear la cuenta.");
  } finally {
    setAuthLoading("register", false);
  }
}

async function handleDemoLoginClick() {
  dom["auth-global-error"]?.classList.add("d-none");
  setAuthLoading("demo", true);
  try {
    const user = await apiDemoLogin();
    await applyAuthenticatedUser(user);
  } catch (error) {
    if (dom["auth-global-error-text"]) {
      dom["auth-global-error-text"].textContent =
        error.message || "No se pudo iniciar la sesión demo.";
    }
    dom["auth-global-error"]?.classList.remove("d-none");
  } finally {
    setAuthLoading("demo", false);
  }
}

async function handleLogoutClick() {
  try {
    await apiLogout();
  } catch (_error) {
    // Limpieza local garantizada aunque falle red
  }

  stopDiagnosticTimer();
  destroyKnowledgeNetwork();
  closeTopbarSubjectMenu();
  appContext.selectedMateriaGroupId = null;
  appContext.networkSelectedType = null;
  appContext.networkSelectedId = null;
  if (appContext.diagRadarChartInstance) {
    appContext.diagRadarChartInstance.destroy();
    appContext.diagRadarChartInstance = null;
  }
  if (appContext.skillsRadarChartInstance) {
    appContext.skillsRadarChartInstance.destroy();
    appContext.skillsRadarChartInstance = null;
  }

  clearSessionLocalState();
  closeSettingsModal();
  closeMascotPopover();
  dom["auth-login-error"]?.classList.add("d-none");
  dom["auth-reg-error"]?.classList.add("d-none");
  updateGreetingUI();
  updateTopbar();
  syncMascotUI({ resetEvent: true });
  switchAuthTab("login");
  showView("stage-selector");
  window.scrollTo(0, 0);
}

function bindEvents() {
  // Autenticación: pestañas, formularios, cambio rápido y visibilidad de contraseña
  dom["tab-auth-login"]?.addEventListener("click", () => switchAuthTab("login"));
  dom["tab-auth-register"]?.addEventListener("click", () => switchAuthTab("register"));
  dom["btn-auth-go-register"]?.addEventListener("click", () => {
    switchAuthTab("register");
    dom["auth-reg-nombre"]?.focus();
  });
  dom["btn-toggle-login-password"]?.addEventListener("click", () =>
    togglePasswordVisibility(
      dom["auth-login-password"],
      dom["btn-toggle-login-password"]
    )
  );
  dom["btn-toggle-reg-password"]?.addEventListener("click", () =>
    togglePasswordVisibility(
      dom["auth-reg-password"],
      dom["btn-toggle-reg-password"]
    )
  );
  dom["form-auth-login"]?.addEventListener("submit", handleLoginSubmit);
  dom["form-auth-register"]?.addEventListener("submit", handleRegisterSubmit);
  dom["btn-auth-demo-login"]?.addEventListener("click", handleDemoLoginClick);
  dom["btn-auth-retry"]?.addEventListener("click", () => window.location.reload());

  // Bienvenida rápida de 2 pasos (usuarios nuevos)
  dom["btn-onboarding-continue"]?.addEventListener("click", () => {
    dom["onboarding-step-1"]?.classList.add("d-none");
    dom["onboarding-step-2"]?.classList.remove("d-none");
  });
  dom["btn-onboarding-explore-all"]?.addEventListener("click", () => {
    state.onboarding_completado = true;
    appContext.materiasViewMode = "levels";
    saveState({ immediate: true });
    enterAppSection("materias");
  });

  dom["btn-profile-logout"]?.addEventListener("click", handleLogoutClick);
  dom["btn-topbar-subject"]?.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleTopbarSubjectMenu();
  });
  document.addEventListener("click", (event) => {
    const anchor = dom["topbar-subject-anchor"];
    if (!anchor || dom["topbar-subject-menu"]?.classList.contains("d-none")) return;
    if (!anchor.contains(event.target)) {
      closeTopbarSubjectMenu();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeTopbarSubjectMenu();
    }
  });

  const goHome = (event) => {
    event.preventDefault();
    closeTopbarSubjectMenu();
    if (appContext.currentUser) {
      appContext.selectedMateriaGroupId = null;
      enterAppSection("materias");
    } else {
      stopDiagnosticTimer();
      showView("stage-selector");
    }
  };
  dom["brand-home-link"]?.addEventListener("click", goHome);
  dom["sidebar-home-link"]?.addEventListener("click", goHome);

  // Barra de navegación de 4 secciones
  document.querySelectorAll(".nav-section-btn[data-section]").forEach((btn) => {
    btn.addEventListener("click", () => {
      closeTopbarSubjectMenu();
      const section = btn.dataset.section;
      if (section === "materias") {
        appContext.selectedMateriaGroupId = null;
      }
      if (section) enterAppSection(section);
    });
  });

  dom["btn-go-subjects"]?.addEventListener("click", () => {
    appContext.selectedMateriaGroupId = null;
    enterAppSection("materias");
  });
  dom["btn-onboarding-back-subjects"]?.addEventListener("click", () => {
    appContext.selectedMateriaGroupId = null;
    enterAppSection("materias");
  });

  // Inicio de materia nueva: Empezar desde cero vs Hacer Examen de Ubicación
  dom["btn-start-from-scratch"]?.addEventListener("click", () => {
    const activeMat = getActiveMateria();
    if (activeMat) {
      startMateriaFromScratch(activeMat.id);
      enterAppSection("camino");
    }
  });

  const launchActiveMateriaPlacement = () => {
    const activeMat = getActiveMateria();
    if (activeMat) {
      startPlacementExam(activeMat.id);
    }
  };
  dom["btn-start-placement-exam"]?.addEventListener("click", launchActiveMateriaPlacement);
  dom["btn-path-placement"]?.addEventListener("click", launchActiveMateriaPlacement);

  // Motor de examen reutilizable (Ubicación y Salto de nivel)
  dom["btn-diag-next"]?.addEventListener("click", handleDiagnosticNext);
  dom["btn-diag-cancel"]?.addEventListener("click", () => {
    stopDiagnosticTimer();
    enterAppSection("camino");
  });
  dom["btn-go-to-path"]?.addEventListener("click", () => enterAppSection("camino"));

  // Enfoque del radar en Mis Skills (Esta materia vs Áreas globales)
  dom["btn-skills-radar-subject"]?.addEventListener("click", () =>
    setSkillsRadarMode("subject")
  );
  dom["btn-skills-radar-groups"]?.addEventListener("click", () =>
    setSkillsRadarMode("groups")
  );

  // Filtros rápidos y acordeones de unidades en Mis Skills
  dom["btn-skills-toggle-all-units"]?.addEventListener("click", toggleAllSkillsUnits);
  dom["skills-topic-filters"]?.addEventListener("click", (event) => {
    const chip = event.target.closest(".skills-filter-chip[data-topic-filter]");
    if (!chip) return;
    setSkillsTopicFilter(chip.dataset.topicFilter || "all");
  });

  // Baúl de Errores Activo (filtros + limpieza)
  dom["btn-vault-scope-subject"]?.addEventListener("click", () =>
    setVaultFilterScope("subject")
  );
  dom["btn-vault-scope-all"]?.addEventListener("click", () =>
    setVaultFilterScope("all")
  );
  dom["btn-clear-vault"]?.addEventListener("click", () => {
    state.historial_errores = [];
    saveState();
    renderErrorVault();
    if (appContext.activeSection === "skills") {
      renderSkillsSection();
    }
  });

  // Modal Check de Bases antes de adelantar a una Unidad
  dom["btn-unit-validate-skip"]?.addEventListener("click", handleUnitValidateAndSkip);
  dom["btn-unit-free-practice"]?.addEventListener("click", handleUnitFreePractice);

  // Perfil, Modal de Ajustes, Tema Claro/Oscuro y Panel Modo Tester
  dom["btn-open-settings"]?.addEventListener("click", openSettingsModal);
  dom["btn-close-settings-modal"]?.addEventListener("click", closeSettingsModal);
  dom["btn-topbar-theme-toggle"]?.addEventListener("click", toggleTheme);
  dom["btn-profile-theme-light"]?.addEventListener("click", () =>
    applyTheme("light", { persist: true, refreshCharts: true })
  );
  dom["btn-profile-theme-dark"]?.addEventListener("click", () =>
    applyTheme("dark", { persist: true, refreshCharts: true })
  );
  dom["profile-name-form"]?.addEventListener("submit", handleProfileNameSave);
  dom["btn-tester-stage-preu"]?.addEventListener("click", () => switchStageFromProfile("pre_u"));
  dom["btn-tester-stage-facultad"]?.addEventListener("click", () => switchStageFromProfile("facultad"));
  dom["btn-tester-sync-all"]?.addEventListener("click", handleTesterSyncAll);

  // Modal de 2 pestañas (Aprender / Practicar) + Generación IA + Baúl Activo
  dom["btn-close-lesson-modal"]?.addEventListener("click", closeNodeModal);
  dom["tab-modal-learn"]?.addEventListener("click", () => switchModalTab("learn"));
  dom["tab-modal-practice"]?.addEventListener("click", () => switchModalTab("practice"));
  dom["btn-learn-go-practice"]?.addEventListener("click", () => switchModalTab("practice"));
  dom["learn-receta-details"]?.addEventListener("toggle", () => {
    if (dom["learn-receta-details"]?.open) {
      renderModalMath(dom["learn-receta-details"]);
    }
  });
  dom["learn-traps-details"]?.addEventListener("toggle", () => {
    if (dom["learn-traps-details"]?.open) {
      renderModalMath(dom["learn-traps-details"]);
    }
  });
  dom["btn-reveal-next-step"]?.addEventListener("click", revealNextGuidedStep);
  dom["btn-reveal-all-steps"]?.addEventListener("click", revealAllGuidedSteps);
  dom["btn-gen-guided-example"]?.addEventListener("click", handleGenerateGuidedExample);

  dom["btn-generate-ai-exercise"]?.addEventListener("click", () =>
    handleGenerateDynamicExercise({ stayOnCurrentStep: false })
  );
  dom["btn-toggle-step3-formulas"]?.addEventListener("click", toggleStep3FormulasDrawer);
  dom["btn-diff-base"]?.addEventListener("click", () => selectPracticeDifficulty("base"));
  dom["btn-diff-desafio"]?.addEventListener("click", () =>
    selectPracticeDifficulty("desafio")
  );
  dom["btn-step3-generate-ai"]?.addEventListener("click", () =>
    handleGenerateDynamicExercise({ stayOnCurrentStep: true })
  );

  dom["stepper-step-1"]?.addEventListener("click", () => goToModalStep(1));
  dom["stepper-step-2"]?.addEventListener("click", () => {
    if (modalSession.maxUnlockedStep >= 2) goToModalStep(2);
  });
  dom["stepper-step-3"]?.addEventListener("click", () => {
    if (modalSession.maxUnlockedStep >= 3) goToModalStep(3);
  });

  dom["btn-step1-check"]?.addEventListener("click", checkStep1);
  dom["btn-step1-next"]?.addEventListener("click", () => goToModalStep(2));

  dom["btn-step2-hint"]?.addEventListener("click", () => {
    dom["step2-hint-box"]?.classList.toggle("d-none");
    renderModalMath(dom["step2-hint-box"]);
  });
  dom["btn-step2-check"]?.addEventListener("click", checkStep2);
  dom["step2-answer-input"]?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (!dom["btn-step2-next"]?.classList.contains("d-none")) {
        goToModalStep(3);
      } else {
        checkStep2();
      }
    }
  });
  dom["btn-step2-next"]?.addEventListener("click", () => goToModalStep(3));

  setupPhotoDropzoneEvents();

  dom["btn-show-analogous"]?.addEventListener("click", handleShowAnalogousExample);
  dom["btn-audit-ai"]?.addEventListener("click", handleAuditWithAI);
  dom["btn-upload-correction"]?.addEventListener("click", resetStep3ForCorrection);
  dom["btn-reinforce-prereq"]?.addEventListener("click", handleReinforcePrerequisiteClick);
  dom["btn-return-to-node"]?.addEventListener("click", handleReturnToOriginalNodeClick);
  dom["btn-complete-node"]?.addEventListener("click", () => {
    hideBootstrapModal(dom["nodeLessonModal"]);
  });

  // Buscador rápido en Materias
  dom["materias-search-input"]?.addEventListener("input", (event) => {
    setMateriasSearchQuery(event.target.value);
  });
  dom["btn-materias-search-clear"]?.addEventListener("click", () => {
    setMateriasSearchQuery("");
    dom["materias-search-input"]?.focus();
  });

  // Selector de Vista en Materias (Red de Conocimientos vs Vista por Niveles) y Controles Cytoscape
  dom["btn-materias-view-network"]?.addEventListener("click", () => {
    appContext.materiasViewMode = "network";
    renderMateriasSection();
  });
  dom["btn-materias-view-levels"]?.addEventListener("click", () => {
    appContext.materiasViewMode = "levels";
    renderMateriasSection();
  });
  dom["btn-net-zoom-in"]?.addEventListener("click", zoomNetworkIn);
  dom["btn-net-zoom-out"]?.addEventListener("click", zoomNetworkOut);
  dom["btn-net-center"]?.addEventListener("click", centerNetworkSelection);
  dom["btn-net-fit"]?.addEventListener("click", fitNetworkAll);

  dom["nodeLessonModal"]?.addEventListener("hidden.bs.modal", () => {
    cleanupModalResources();
  });
}

async function init() {
  cacheDom();
  configureNetworkHandlers({
    onOpenSubjectCamino: (materiaId) => {
      const found = findMateriaById(materiaId);
      if (!found) return;
      state.etapa = found.stageKey;
      state.materia_activa = found.materia.id;
      appContext.skillsSelectedMateriaId = found.materia.id;
      ensureMateriaFirstNodeActive(found.materia, {
        markInitiated: Boolean(state.is_tester),
        persist: false,
      });
      if (state.is_tester || isMateriaIniciada(found.materia.id)) {
        ensureConsistentNodeStatesForStage(found.stageKey, { persist: false });
      }
      saveState();
      enterAppSection("camino");
    },
    onJumpToTopic: (materiaId, nodoId) => {
      const found = findMateriaById(materiaId);
      if (!found) return;
      state.etapa = found.stageKey;
      state.materia_activa = found.materia.id;
      appContext.skillsSelectedMateriaId = found.materia.id;
      ensureMateriaFirstNodeActive(found.materia, {
        markInitiated: true,
        persist: false,
      });
      ensureConsistentNodeStatesForStage(found.stageKey, { persist: false });
      saveState();
      enterAppSection("camino");
      window.requestAnimationFrame(() => scrollToPathNode(nodoId));
    },
  });
  configureSkilltreeHandlers({
    onOpenNode: openNodeModal,
    onEnterSection: enterAppSection,
    onSkipToNode: startSkipExam,
    onSkipToUnit: startSkipUnitExam,
    onStartSimulacro: startSimulacroExam,
    onOvercomeError: abrirRetoSuperarError,
  });
  configureChallengeHandlers({
    onRefreshActiveSection: refreshActiveSection,
    onRenderErrorVault: renderErrorVault,
  });

  bindEvents();
  initMascotUI();
  applyTheme(getPreferredTheme(), { persist: false, refreshCharts: false });
  updateGreetingUI();
  updateTopbar();

  try {
    appContext.skillsDB = await fetchSkillsDB();
    appContext.skillsLoadFailed = false;
  } catch (error) {
    console.error("Error cargando /api/skills:", error);
    renderSkillsLoadError(error.message);
    return;
  }

  try {
    const me = await apiMe();
    if (me) {
      await applyAuthenticatedUser(me);
      return;
    }
  } catch (error) {
    console.warn("No se pudo validar sesión activa:", error);
    if (dom["auth-global-error"] && dom["auth-global-error-text"]) {
      dom["auth-global-error-text"].textContent =
        error.message || "Error al consultar sesión en la nube.";
      dom["auth-global-error"].classList.remove("d-none");
    }
  }

  clearSessionLocalState();
  updateGreetingUI();
  updateTopbar();
  showView("stage-selector");
}

// Aplicar tema preferido de inmediato para evitar parpadeo inicial
document.documentElement.setAttribute("data-theme", getPreferredTheme());

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
