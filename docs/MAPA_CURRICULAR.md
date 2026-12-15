# Mapa Curricular Maestro — Skill-Path

Arquitectura curricular oficial de **Skill-Path**, diseñada de forma **100% agnóstica** (válida para educación media, formación preuniversitaria, autodidactas y primeros ciclos de educación superior, sin dependencias institucionales ni códigos de carrera).

---

## 1. Principios de Arquitectura (Molde v2)

Toda submateria nueva o actualización de un archivo existente en `data/materias/*.json` debe cumplir el estándar **Molde v2**:

1. **Tamaño modular por submateria**: entre **12 y 18 nodos** organizados en **3 a 5 unidades**, de modo que cada ruta sea manejable en móvil y PC sin saturar el mapa vertical.
2. **Diseño atómico y progresivo**: 1 nodo = 1 habilidad o método concreto, encadenado por `prerrequisito_id` con dificultad creciente entre nodos y unidades.
3. **Autonomía progresiva interna**: dentro de cada nodo, `paso1_concepto`, `paso2_practica` y `paso3_reto_foto` conservan la misma complejidad matemática o conceptual e incrementan únicamente la autonomía del estudiante (concepto → práctica guiada → desarrollo completo en cuaderno).
4. **Evaluación Final y Baúl de Errores**: cada submateria incluye un banco mínimo de **20 preguntas** en `preguntas_examen`, balanceadas por unidad y vinculadas por `skill_id` para alimentar el Baúl de Errores Activo y el diagnóstico de refuerzo.
5. **Conservación de IDs existentes**: los `id` de materias y nodos ya publicados (`aritmetica_inicial`, `aritmetica`, `algebra_base`, `trigonometria`, `geometria_analitica`, `calculo_1`, `fisica_1`) se preservan intactos para no romper progreso guardado ni sincronización en la nube.
6. **Agrupación jerárquica en dos niveles**:
   - **Nivel 1 — Materias Grandes (`grupos` en `data/red_conocimientos.json`)**: 6 grandes áreas del conocimiento ordenadas pedagógicamente. La interfaz oculta automáticamente cualquier grupo que aún no tenga submaterias activas cargadas en `data/materias/*.json`.
   - **Nivel 2 — Submaterias (`materias` con `grupo_id` y `orden_en_grupo`)**: rutas concretas enlazadas entre sí mediante prerrequisitos y correquisitos en la Red de Conocimientos.

---

## 2. Las 6 Materias Grandes (Ola 1 y Ola 2)

- **Ola 1 (Núcleo prioritario)**: columna vertebral desde fundamentos numéricos hasta cálculo diferencial/integral y mecánica clásica.
- **Ola 2 (Expansión)**: extensión hacia álgebra lineal, cálculo avanzado, física superior y probabilidad/estadística.

---

### 1. Aritmética (`id: "aritmetica"`, orden 1)

| Submateria (`id`) | Título sugerido | Ola | Estado | Alcance y temas clave |
| --- | --- | --- | --- | --- |
| `aritmetica_inicial` | Aritmética Inicial | Ola 1 | Lista (12 nodos) | Números naturales, valor posicional, cuatro operaciones básicas, orden básico con paréntesis, primeras fracciones visuales y decimales cotidianos. |
| `aritmetica` | Aritmética | Ola 1 | Lista (15 nodos) | Recta numérica, enteros y regla de signos, jerarquía de operaciones, divisibilidad (MCM/MCD), fracciones complejas, decimales, porcentajes, razones/proporciones y notación científica. |

---

### 2. Álgebra (`id: "algebra"`, orden 2)

| Submateria (`id`) | Título sugerido | Ola | Estado | Alcance y temas clave |
| --- | --- | --- | --- | --- |
| `algebra_base` | Álgebra I: Expresiones y Factorización | Ola 1 | Activa (en migración a Molde v2) | Leyes de exponentes y radicales, operaciones con polinomios, **división polinómica**, **regla de Ruffini y teorema del residuo**, productos notables, factorización completa, fracciones algebraicas y racionalización. |
| `algebra_ecuaciones` | Álgebra II: Ecuaciones, Inecuaciones y Sistemas | Ola 1 | Planificada | Ecuaciones lineales y literales, despeje de fórmulas, sistemas $2\times 2$ y $3\times 3$, ecuaciones cuadráticas con **introducción a números complejos cuando $\Delta < 0$**, ecuaciones racionales/radicales, valor absoluto e inecuaciones con tablas de signos. |
| `algebra_lineal` | Álgebra Lineal | Ola 2 | Planificada | Enfoque puro: vectores en $\mathbb{R}^n$, álgebra de matrices, determinantes, método de **Gauss-Jordan**, espacios y subespacios vectoriales, independencia lineal, transformaciones lineales y **valores/vectores propios**. |

---

### 3. Geometría y Trigonometría (`id: "geometria_trigonometria"`, orden 3)

| Submateria (`id`) | Título sugerido | Ola | Estado | Alcance y temas clave |
| --- | --- | --- | --- | --- |
| `geometria_plana` | Geometría Plana, 3D y Medida | Ola 1 | Planificada | **Sistemas de unidades y conversiones**, ángulos y rectas paralelas, triángulos (congruencia, semejanza, Pitágoras), polígonos, circunferencia, perímetros, áreas planas y **áreas/volúmenes de sólidos 3D** (prismas, cilindros, pirámides, conos y esferas). |
| `trigonometria` | Trigonometría Aplicada | Ola 1 | Activa (en migración a Molde v2) | En paralelo con `geometria_analitica` tras `geometria_plana` + `algebra_base`. Razones trigonométricas, círculo unitario, ley de senos y cosenos, identidades fundamentales/pitagóricas, ángulo compuesto/doble/mitad y ecuaciones trigonométricas. |
| `geometria_analitica` | Geometría Analítica | Ola 1 | Activa (en migración a Molde v2) | En paralelo con `trigonometria` tras `geometria_plana` + `algebra_base`. Plano cartesiano, distancias y punto medio, pendiente y recta (tangente/normal, paralelismo y perpendicularidad), circunferencia, parábola, elipse e hipérbola. |

---

### 4. Cálculo (`id: "calculo"`, orden 4)

| Submateria (`id`) | Título sugerido | Ola | Estado | Alcance y temas clave |
| --- | --- | --- | --- | --- |
| `precalculo_funciones` | Precálculo y Funciones | Ola 1 | Planificada | Concepto de función, **dominios con inecuaciones aplicadas**, composición e inversa, **transformaciones gráficas**, funciones polinómicas y racionales, **exponenciales y logaritmos**, y **progresiones aritméticas/geométricas + teorema del binomio**. |
| `calculo_1` | Cálculo Diferencial | Ola 1 | Activa (en migración a Molde v2) | Límites algebraicos y trigonométricos, continuidad, definición y reglas de derivación, regla de la cadena, derivación implícita y logarítmica, análisis de curvas, razones de cambio relacionadas y optimización. |
| `calculo_integral` | Cálculo Integral | Ola 1 | Planificada | Antiderivadas e integral indefinida, sustitución, integración por partes, fracciones parciales, sustituciones trigonométricas, integral definida, teorema fundamental del cálculo, áreas entre curvas, volúmenes de revolución e integrales impropias. |
| `calculo_series` | Sucesiones, Series y Curvas | Ola 2 | Planificada | **Sucesiones numéricas**, criterios de convergencia de **series**, series de potencias y **series de Taylor/Maclaurin**, **coordenadas polares** y **ecuaciones paramétricas**. |
| `calculo_multivariable` | Cálculo Multivariable | Ola 2 | Planificada | Funciones de varias variables, límites y derivadas parciales, gradiente y derivadas direccionales, optimización con multiplicadores de Lagrange, integrales dobles/triples y cálculo vectorial básico. |
| `ecuaciones_diferenciales` | Ecuaciones Diferenciales | Ola 2 | Planificada | EDO de primer orden (separables, lineales, exactas), modelado de crecimiento y mezclas, EDO lineales de segundo orden con coeficientes constantes, variación de parámetros, sistemas lineales y transformada de Laplace. |

---

### 5. Física (`id: "fisica"`, orden 5)

| Submateria (`id`) | Título sugerido | Ola | Estado | Alcance y temas clave |
| --- | --- | --- | --- | --- |
| `fisica_1` | Física I: Medición, Vectores y Cinemática | Ola 1 | Activa (en migración a Molde v2) | Magnitudes físicas, **análisis dimensional**, **cifras significativas**, **conversiones compuestas**, álgebra y descomposición vectorial, cinemática 1D (MRU, MRUV, caída libre) y movimiento en 2D (tiro parabólico y movimiento circular). |
| `fisica_dinamica` | Física II: Dinámica, Energía y Rotación | Ola 1 | Planificada | Leyes de Newton, diagramas de cuerpo libre, fricción y poleas, dinámica circular, trabajo y conservación de la energía, impulso y cantidad de movimiento, **equilibrio estático y torque**, y **dinámica rotacional**. |
| `fisica_fluidos_ondas` | Fluidos, Ondas y Óptica | Ola 2 | Planificada | Estática y dinámica de **fluidos** (Pascal, Arquímedes, Bernoulli), **movimiento armónico simple (MAS)**, **ondas mecánicas**, **sonido** (efecto Doppler) y **óptica geométrica** (reflexión, refracción, espejos y lentes). |
| `fisica_termo` | Termodinámica | Ola 2 | Planificada | Temperatura y dilatación, calorimetría y transferencia de calor, gases ideales, primera y segunda ley de la termodinámica, ciclos térmicos y entropía. |
| `fisica_electro` | Electricidad y Magnetismo | Ola 2 | Planificada | Carga y ley de Coulomb, campo y potencial eléctrico, capacitancia, circuitos de corriente continua (Ohm, Kirchhoff), campo magnético, fuerza de Lorentz e inducción electromagnética (Faraday). |

---

### 6. Probabilidad y Estadística (`id: "probabilidad_estadistica"`, orden 6 — Ola 2)

| Submateria (`id`) | Título sugerido | Ola | Estado | Alcance y temas clave |
| --- | --- | --- | --- | --- |
| `estadistica_descriptiva` | Estadística Descriptiva | Ola 2 | Planificada | Tipos de variables, tablas de frecuencia, visualización gráfica, medidas de tendencia central, posición (cuartiles/percentiles), dispersión (varianza, desviación estándar) y correlación lineal básica. |
| `probabilidad_combinatoria` | Probabilidad y Combinatoria | Ola 2 | Planificada | Principios de conteo, permutaciones y combinaciones (**recoge combinatoria fuera de Álgebra**), espacios muestrales, probabilidad condicional, regla de la multiplicación, teorema de Bayes y variables aleatorias discretas/continuas. |
| `estadistica_inferencial` | Estadística Inferencial | Ola 2 | Planificada | Distribuciones muestrales, teorema del límite central, estimación puntual, intervalos de confianza, pruebas de hipótesis ($z$, $t$, $\chi^2$) y regresión lineal inferencial. |

---

## 3. Dependencias Principales entre Submaterias

```mermaid
flowchart LR
  aini["aritmetica_inicial"] --> arit["aritmetica"]
  arit --> alg1["algebra_base"]
  arit --> geoP["geometria_plana"]
  arit --> fis1["fisica_1"]
  alg1 --> alg2["algebra_ecuaciones"]
  alg1 --> trig["trigonometria"]
  alg1 --> geoA["geometria_analitica"]
  geoP --> trig
  geoP --> geoA
  alg2 --> pre["precalculo_funciones"]
  trig --> pre
  geoA --> pre
  pre --> cal1["calculo_1"]
  cal1 --> cal2["calculo_integral"]
  cal2 --> calS["calculo_series"]
  cal2 --> calM["calculo_multivariable"]
  cal2 --> edo["ecuaciones_diferenciales"]
  alg2 --> algL["algebra_lineal"]
  trig --> fis1
  geoA --> fis1
  fis1 --> fis2["fisica_dinamica"]
  fis2 --> fisFO["fisica_fluidos_ondas"]
  fis2 --> fisT["fisica_termo"]
  fis2 --> fisE["fisica_electro"]
  alg2 --> estD["estadistica_descriptiva"]
  estD --> prob["probabilidad_combinatoria"]
  prob --> estI["estadistica_inferencial"]
```
