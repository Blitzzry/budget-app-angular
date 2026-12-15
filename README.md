# Getter — presupuesto por porcentajes

Getter reparte tu balance en categorías por porcentaje (Ahorro, Hogar, Transporte…)
y te dice al instante cuánto dinero le toca a cada una, cuánto falta por asignar y
si te pasaste del 100 %. Se puede usar sin cuenta (los datos quedan en el navegador)
o con sesión (las categorías se guardan en Supabase).

Producción: <https://getter-kappa.vercel.app>

## Funcionalidades

- **Balance total** con formato colombiano (`3.500.000`) y barra de reparto por categoría.
  Siempre abre en `1.000.000`: el monto no se guarda entre visitas.
- **Categorías**: crear, editar nombre / porcentaje / monto (uno recalcula el otro),
  elegir color, bloquear y eliminar con **Deshacer** durante 5 s.
- **Repartir**: distribuye en partes iguales lo que falta (o quita lo que sobra)
  entre las categorías **no bloqueadas**.
- **Presets**: un preset de ejemplo más hasta 6 propios. Aplicar uno reemplaza las
  categorías y se puede deshacer durante 8 s.
- **Importar y exportar categorías en JSON** con vista previa, opción de deshacer
  y un prompt para pedirle a una IA un presupuesto personalizado.
- **Cuentas** con Supabase Auth (registro e inicio de sesión con correo).
- **Responsive** (móvil, tablet, escritorio), accesible con teclado y lector de
  pantalla, y con animaciones que respetan `prefers-reduced-motion`.

## Stack

| Área | Herramienta |
| --- | --- |
| Framework | Angular 21 (componentes standalone, signals, sin zone.js) |
| Estilos | Tailwind CSS 4 + CSS por componente con tokens en `src/styles.css` |
| Backend | Supabase (Postgres + Auth) vía `@supabase/supabase-js` |
| Pruebas | Vitest + jsdom con el builder `@angular/build:unit-test` |
| Íconos | SVG de Bootstrap Icons embebidos en `atoms/icon` |

## Empezar

Requisitos: **Node 20.19+, 22.12+ o 24+** y npm.

```bash
npm install
```

```bash
npm start
```

La app queda en `http://localhost:4200/`. Para usar otro puerto:

```bash
npx ng serve --port 4317
```

### Compartir un presupuesto

En **Mis categorías**, abre **Importar / Exportar** (**JSON** en móvil).
**Exportar JSON** descarga `presupuesto.json` con los nombres y porcentajes del
reparto actual. El balance, los montos, los bloqueos, los colores y los datos
de la cuenta quedan fuera del archivo.

```json
{
  "categories": [
    { "name": "Hogar", "percentage": 60 },
    { "name": "Ahorro", "percentage": 40 }
  ]
}
```

Para crear un plan personalizado, pulsa **Copiar prompt** y pégalo en la IA
que elijas. Getter no envía información a la IA. Adjunta el archivo `.json`
(hasta 64 KB) o pega el JSON y revisa la vista previa. Se admiten de 1 a 14
categorías con nombre y porcentaje numérico entre 0 y 100. La suma puede ser
menor del 100 % para dejar parte del balance disponible.

**Importar** reemplaza todas las categorías, incluidas las bloqueadas, y
recalcula los montos con el balance actual. Puedes usar **Deshacer** durante
8 segundos, antes de hacer otro cambio.

### Scripts

| Comando | Qué hace |
| --- | --- |
| `npm start` | Servidor de desarrollo con recarga automática |
| `npm run build` | Build de producción en `dist/` |
| `npm run watch` | Build de desarrollo que se regenera al guardar |
| `npm test` | Pruebas unitarias en modo observador |
| `npm run test:ci` | Pruebas unitarias una sola vez (para CI o antes de un commit) |

## Configurar Supabase

La URL del proyecto y la **anon key** están en `src/environments/environment.ts`.
La anon key es pública por diseño: la seguridad depende de las políticas RLS de la
base de datos. **Nunca** pongas ahí la `service_role` key.

La app usa dos tablas. Este esquema de referencia sale de lo que el código lee y
escribe (`core/services/categories-repository.service.ts`):

```sql
create table public.categories (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users on delete cascade,
  name            text not null,
  percentage      numeric not null default 0,
  assigned_amount numeric not null default 0,
  locked          boolean not null default false,
  icon_name       text not null,
  created_at      timestamptz not null default now()
);

create table public.preset_cats (
  preset_id   text primary key,           -- lo genera la app (crypto.randomUUID)
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  preset_name text not null,
  categories  jsonb not null
);

-- Cada usuario solo ve y modifica sus filas.
alter table public.categories  enable row level security;
alter table public.preset_cats enable row level security;

create policy "dueño" on public.categories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "dueño" on public.preset_cats
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
```

> La app no envía `user_id` al insertar: la columna debe tomar `auth.uid()` por defecto.

## Cómo se guardan los datos

`core/services/budget.service.ts` es la única fuente de verdad de la pantalla.

| Quién | Categorías y presets | Orden y colores |
| --- | --- | --- |
| Invitado | `localStorage` → `getter:guest-budget` | mismo lugar |
| Con sesión | Supabase (`categories`, `preset_cats`) | `localStorage` → `getter:user-meta:<id>` |

Reglas que siguen todos los cambios:

1. **Optimistas**: la pantalla cambia al instante y luego se guarda.
2. **Si el servidor falla**, aparece un aviso y se recarga lo que de verdad quedó
   guardado: la pantalla nunca muestra datos que no existen.
3. **Borrar** espera al "Deshacer". Si se recarga la página antes, el borrado
   pendiente se confirma al volver a abrir (la categoría no reaparece).
4. **Aplicar un preset** crea primero las categorías nuevas y solo después borra
   las anteriores: si algo falla a mitad, no se pierde nada.
5. Las categorías de ejemplo se crean **una sola vez** por usuario. Si las borra
   todas, no vuelven.
6. Mientras `AuthService.ready()` es `false` no se carga nada, para no mostrarle a
   un usuario con sesión los datos del invitado.

El **color** de cada categoría se guarda solo en el navegador. Las que no tienen color
elegido reciben uno automático de la paleta `--series-1…8`, que se queda con la
categoría aunque se borren o reordenen otras.

## Estructura

```text
src/
├── app/
│   ├── core/
│   │   ├── models/              # CategoryInterface, presets y filas de Supabase
│   │   └── services/            # Budget (estado), CategoriesRepository (SQL), Auth, Supabase
│   ├── features/dashboard/      # Página principal: arma el tablero
│   └── shared/components/       # Atomic design
│       ├── atoms/               # icon, animated-number, brand
│       ├── molecules/           # category, total-balance, preset-card, topbar, create-distribute-cat
│       └── organisms/           # category-card (lista + deshacer), auth (log-in, sign-up)
├── environments/                # URL y anon key de Supabase
├── testing/                     # Dobles de prueba y setup de Vitest (no van al build)
└── styles.css                   # Tokens de color, tipografía, animaciones y utilidades
```

Rutas: `/` (tablero), `/logIn` y `/signUp`.

## Pruebas

```bash
npm run test:ci
```

Las pruebas están en archivos `*.spec.ts`, junto a cada servicio y componente.
Ninguna habla con Supabase:

- `src/testing/fakes.ts` reemplaza `AuthService` y `CategoriesRepository` por versiones
  en memoria con espías de Vitest. `provideFakeBackend()` los registra en el `TestBed`,
  `fakeAuth().currentUser.set(fakeUser())` simula una sesión y
  `fakeRepo().failNext('update')` simula un error 500 en la siguiente llamada.
- `settle()` ejecuta los `effect` pendientes y resuelve las promesas encadenadas.
  Úsalo después de cambiar la sesión o de llamar al servicio.
- `src/testing/setup.ts` completa lo que jsdom no trae (por ejemplo `CSS.escape`).

Qué cubren:

| Archivo | Cubre |
| --- | --- |
| `budget.service.spec.ts` | Carga de invitado y usuario, persistencia, repartir, colores, deshacer, borrados pendientes, presets y errores del servidor |
| `budget-plan.spec.ts` y `category-transfer.spec.ts` | Formato JSON, prompt, validación de archivos, vista previa, guardado y recuperación del plan anterior |
| `categories-repository.service.spec.ts` | Conversión fila ↔ modelo, inserción en bloque, `update` sin fila, borrado con `in` |
| `auth.service.spec.ts` | Sesión inicial, `ready`, refresco del token, login, registro y cierre de sesión |
| Componentes | Edición y validaciones, topes de porcentaje, deshacer con temporizador, presets, barra de reparto, accesibilidad básica (etiquetas, `aria-*`) |

Convenciones para nuevas pruebas:

- Los nombres de los tests describen el comportamiento en español: «no deja pasar de lo libre».
- Prueba lo que ve o hace la persona (texto, botones, eventos), no detalles internos.
- Los componentes usan campos normales además de signals. Después de cambiar uno
  desde el test, llama a `fixture.changeDetectorRef.markForCheck()` antes de
  `detectChanges()`; los specs ya traen un helper `render()` que lo hace.
- Para temporizadores usa `vi.useFakeTimers()` y restáuralos en `afterEach`.

## Accesibilidad y diseño

- La tabla de categorías usa `role="table"` con filas y celdas, y la lista avisa
  `aria-busy` mientras carga.
- Todos los botones de íconos tienen `aria-label`. Al borrar o aplicar un preset,
  el foco pasa a **Deshacer**.
- Las cifras cuentan hasta su nuevo valor en 300 ms solo cuando cambian por una
  acción (no al escribir) y nunca con movimiento reducido.
- La paleta de categorías (`--series-1…8`) está validada para daltonismo. El color
  nunca es la única pista: cada parte tiene nombre y porcentaje.

## Problemas conocidos

- El bundle inicial pesa ~612 kB, más que el presupuesto de 500 kB de `angular.json`
  (solo es un aviso). Casi todo es `supabase-js`.
- `category.css` pesa 5,1 kB frente al aviso de 4 kB por componente.
- `angular.json` permite un host de ngrok en `serve.allowedHosts` para probar desde
  el celular. Quítalo si ya no lo usas.

## Historial

Resumen del historial de commits:

| Fecha | Hito |
| --- | --- |
| Mayo 2026 | Primera versión: átomos, lista de categorías y mock de datos. Luego editar, bloquear y eliminar, porcentaje libre y primeros presets |
| Junio 2026 | Calculadora de porcentajes y formato de números |
| Julio 2026 | Supabase: tablas, repositorio SQL, cálculo de porcentaje dentro de cada categoría, rutas de login y registro |
| Agosto 2026 | Registro e inicio de sesión integrados, lógica de Repartir, arreglos de crear, borrar y montos, primer diseño responsive y presets guardados |
| Septiembre 2026 | Limpieza de logs y ancho de ventana con RxJS |
| Diciembre 2026 | Auditoría de UI/UX y accesibilidad, rediseño de jerarquía visual y animaciones, colores por categoría, presets renovados, arreglo de categorías duplicadas o perdidas al recargar, y esta suite de pruebas |
