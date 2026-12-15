import { computed, effect, Injectable, signal, untracked } from '@angular/core';
import { CategoryInterface, presetCategoryInterface } from '../models/category.model';
import type { PlanCategory } from '../models/budget-plan';
import { AuthService } from './auth.service';
import { CategoriesRepository } from './categories-repository.service';
import { debounceTime, fromEvent } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

const GUEST_STORAGE_KEY = 'getter:guest-budget'
const userMetaKey = (userId: string) => `getter:user-meta:${userId}`

/** Presets propios que se pueden guardar (los públicos no cuentan). */
export const MAX_USER_PRESETS = 6
export const PALETTE_SIZE = 8
/** Balance con el que siempre abre la app: no se guarda entre visitas. */
export const DEFAULT_TOTAL_BALANCE = 1_000_000

interface GuestState {
  categories: CategoryInterface[]
  presets?: presetCategoryInterface[]
  /** Colores automáticos ya asignados (id → posición en la paleta): no cambian al recargar. */
  autoColors?: Record<string, number>
}

/**
 * Lo que la tabla de Supabase no guarda, por usuario y en este navegador:
 * orden de las filas, colores y borrados aún sin confirmar.
 */
interface UserMeta {
  order: string[]
  colors: Record<string, number>
  autoColors?: Record<string, number>
  /** Ya se crearon las categorías de ejemplo: si luego borra todas, no vuelven. */
  seeded?: boolean
  pendingDeletes?: string[]
}

type CategoryDraft = Omit<CategoryInterface, 'id' | 'assignedAmount'>

const DEFAULT_CATEGORIES: readonly CategoryDraft[] = [
  { name: 'Ahorro', percentage: 20, isLocked: false, iconName: 'savings' },
  { name: 'Emergencia', percentage: 10, isLocked: false, iconName: 'health' },
  { name: 'Gastos Hogar', percentage: 25, isLocked: false, iconName: 'house' },
  { name: 'Transporte', percentage: 15, isLocked: false, iconName: 'transport' },
  { name: 'Gustos propios', percentage: 30, isLocked: false, iconName: 'entertainment' },
]

const PUBLIC_PRESET_ID = 'public-basic'

@Injectable({
  providedIn: 'root'
})
export class BudgetService {
  constructor(private authService: AuthService, private catsRep: CategoriesRepository) {
    fromEvent(window, 'resize')
      .pipe(
        debounceTime(150),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        this.windowWidth.set(window.innerWidth)
      })

    // Carga los datos del dueño actual (invitado o usuario) cuando se sabe quién es.
    effect(() => {
      if (!this.authService.ready()) return
      const user = this.authService.currentUser()
      untracked(() => user ? this.loadUser(user.id) : this.loadGuest())
    })

    // Guarda en este navegador lo que corresponde al dueño de los datos en pantalla.
    effect(() => {
      const owner = this.dataOwner()
      const categories = this.categories()
      const presets = this.savedPresets()
      const autoColors = this.autoColorSlots()
      if (!owner) return
      untracked(() => {
        if (owner === 'guest') {
          this.writeStorage(GUEST_STORAGE_KEY, { categories, presets, autoColors } satisfies GuestState)
        } else {
          const meta = this.readUserMeta(owner)
          this.writeStorage(userMetaKey(owner), {
            ...meta,
            order: categories.map(cat => String(cat.id)),
            colors: Object.fromEntries(categories.filter(cat => cat.color).map(cat => [String(cat.id), cat.color!])),
            autoColors,
          } satisfies UserMeta)
        }
      })
    })

    // Invitado con dos pestañas abiertas: la otra pestaña ve los cambios en vez de pisarlos.
    fromEvent<StorageEvent>(window, 'storage')
      .pipe(takeUntilDestroyed())
      .subscribe(event => {
        if (event.key === GUEST_STORAGE_KEY && this.dataOwner() === 'guest') this.loadGuest()
      })
  }

  /** Dueño de los datos en pantalla: null mientras cargan; 'guest' o el id del usuario. */
  private readonly dataOwner = signal<string | null>(null)
  readonly loading = computed(() => this.dataOwner() === null)
  /** Cada carga invalida las anteriores: una respuesta tardía no pisa datos más nuevos. */
  private loadToken = 0
  private readonly seeding = new Map<string, Promise<CategoryInterface[]>>()
  /** Mensaje cuando el servidor rechaza un cambio (se vuelve a cargar lo guardado). */
  readonly syncError = signal<string | null>(null)
  /** Hay una escritura en curso que cambia toda la lista (preset o importación). */
  readonly busy = signal(false)

  windowWidth = signal<number>(window.innerWidth);
  categories = signal<CategoryInterface[]>([])
  totalBalance = signal<number>(DEFAULT_TOTAL_BALANCE);
  uiConfig = signal<any>(null);

  /** Presets guardados por el usuario (Supabase) o el invitado (este navegador). */
  readonly savedPresets = signal<presetCategoryInterface[]>([])
  readonly publicPresets: readonly presetCategoryInterface[] = [
    { preset_id: PUBLIC_PRESET_ID, preset_name: 'Presupuesto básico', categories: this.defaultCategories() },
  ]
  readonly userPresets = computed(() => [...this.publicPresets, ...this.savedPresets()])
  readonly canSavePreset = computed(() =>
    this.savedPresets().length < MAX_USER_PRESETS && this.categories().length > 0 && !this.loading())

  isPublicPreset(preset: presetCategoryInterface) {
    return preset.preset_id === PUBLIC_PRESET_ID
  }

  uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
  unlockedCatGetter = computed(() => this.categories().filter(cat => cat.isLocked == false))

  /** Copias nuevas cada vez: nadie puede modificar los valores de ejemplo por referencia. */
  private defaultCategories(): CategoryInterface[] {
    return DEFAULT_CATEGORIES.map((cat, i) => ({ ...cat, id: i + 1, assignedAmount: 0 }))
  }

  // ── Carga ────────────────────────────────────────────────────────────

  private loadGuest() {
    this.loadToken++
    const saved = this.readGuestState()
    this.savedPresets.set(saved?.presets ?? [])
    this.restoreColorSlots(saved?.autoColors)
    this.categories.set(this.withAmounts(saved?.categories ?? this.defaultCategories()))
    this.dataOwner.set('guest')
  }

  /** initial: al abrir la app. En una resincronización no se tocan los borrados con "Deshacer" abierto. */
  private async loadUser(userId: string, initial = true) {
    const token = ++this.loadToken
    // Nada en pantalla hasta tener lo del servidor: ni las del invitado ni las de otro usuario.
    this.dataOwner.set(null)
    this.categories.set([])
    this.savedPresets.set([])
    const meta = this.readUserMeta(userId)
    try {
      const pending = meta.pendingDeletes ?? []
      if (initial && pending.length) {
        // Borrados que no se alcanzaron a confirmar (se recargó durante el "Deshacer").
        await this.catsRep.deleteMany(pending)
        this.writeStorage(userMetaKey(userId), { ...this.readUserMeta(userId), pendingDeletes: [] })
      }
      const [presets, stored] = await Promise.all([this.catsRep.getAllPresets(), this.catsRep.getAllCats()])
      if (token !== this.loadToken) return
      let categories = initial ? stored : stored.filter(cat => !pending.includes(String(cat.id)))
      if (categories.length === 0 && !meta.seeded) {
        categories = await this.seedDefaults(userId)
        if (token !== this.loadToken) return
      }
      this.savedPresets.set(presets)
      const latest = this.readUserMeta(userId)
      this.restoreColorSlots(latest.autoColors)
      this.categories.set(this.withAmounts(this.applyMeta(categories, latest)))
      this.dataOwner.set(userId)
    } catch (error) {
      if (token !== this.loadToken) return
      console.error(error)
      this.syncError.set('No se pudieron cargar tus categorías. Revisa tu conexión y recarga la página.')
    }
  }

  /** Crea las categorías de ejemplo una sola vez por usuario, aunque la carga se dispare dos veces. */
  private seedDefaults(userId: string): Promise<CategoryInterface[]> {
    let seeding = this.seeding.get(userId)
    if (!seeding) {
      seeding = this.catsRep.createMany(DEFAULT_CATEGORIES.map(cat => ({ ...cat }))).then(created => {
        this.writeStorage(userMetaKey(userId), { ...this.readUserMeta(userId), seeded: true })
        return created
      })
      seeding.catch(() => this.seeding.delete(userId))
      this.seeding.set(userId, seeding)
    }
    return seeding
  }

  /** Vuelve a leer del servidor después de un error, para mostrar lo que de verdad quedó guardado. */
  private resync(message: string, error: unknown) {
    console.error(error)
    this.syncError.set(message)
    const user = this.authService.currentUser()
    if (user) this.loadUser(user.id, false)
  }

  private applyMeta(categories: CategoryInterface[], meta: UserMeta): CategoryInterface[] {
    const position = new Map(meta.order.map((id, i) => [id, i]))
    return categories
      .map((cat, i) => ({ cat: { ...cat, color: meta.colors[String(cat.id)] }, i }))
      .sort((a, b) =>
        (position.get(String(a.cat.id)) ?? Infinity) - (position.get(String(b.cat.id)) ?? Infinity) || a.i - b.i)
      .map(({ cat }) => cat)
  }

  private withAmounts(categories: CategoryInterface[]): CategoryInterface[] {
    const total = this.totalBalance()
    return categories.map(cat => ({ ...cat, assignedAmount: (cat.percentage / 100) * total }))
  }

  private readGuestState(): GuestState | null {
    try {
      const raw = localStorage.getItem(GUEST_STORAGE_KEY)
      if (!raw) return null
      const parsed = JSON.parse(raw) as Partial<GuestState>
      if (!Array.isArray(parsed.categories)) return null
      return {
        categories: parsed.categories,
        presets: Array.isArray(parsed.presets) ? parsed.presets : [],
        autoColors: parsed.autoColors && typeof parsed.autoColors === 'object' ? parsed.autoColors : {},
      }
    } catch {
      return null
    }
  }

  private readUserMeta(userId: string): UserMeta {
    try {
      const parsed = JSON.parse(localStorage.getItem(userMetaKey(userId)) ?? 'null') as Partial<UserMeta> | null
      return {
        ...parsed,
        order: Array.isArray(parsed?.order) ? parsed.order : [],
        colors: parsed?.colors && typeof parsed.colors === 'object' ? parsed.colors : {},
      }
    } catch {
      return { order: [], colors: {} }
    }
  }

  private writeStorage(key: string, value: unknown) {
    try {
      const json = JSON.stringify(value)
      // Sin cambios no se escribe: evita que dos pestañas se reenvíen el mismo estado.
      if (localStorage.getItem(key) !== json) localStorage.setItem(key, json)
    } catch { /* almacenamiento bloqueado o lleno: se sigue sin persistir */ }
  }

  private get remoteUserId(): string | null {
    const owner = this.dataOwner()
    return owner && owner !== 'guest' ? owner : null
  }

  private isRemote(id: string | number): id is string {
    return this.remoteUserId !== null && this.uuidPattern.test(String(id))
  }

  // ── Animación de cifras ─────────────────────────────────────────────

  /**
   * Las cifras solo cuentan hasta su nuevo valor cuando el cambio viene de una
   * acción puntual. Escribir el balance (teclado, alta frecuencia) cambia al instante.
   */
  private animateNumbersUntil = 0
  markAnimatedChange() {
    this.animateNumbersUntil = performance.now() + 120
  }
  shouldAnimateNumbers() {
    return performance.now() < this.animateNumbersUntil
  }

  // ── Colores ─────────────────────────────────────────────────────────

  /**
   * Color de cada categoría. Si la persona eligió uno, se respeta. Si no, se
   * asigna el primer color libre y se queda con la categoría (por id): borrar
   * o reordenar no repinta a las demás. Sin colores libres, gris "otras".
   */
  private colorSlots = new Map<string, number>()
  private restoreColorSlots(saved: Record<string, number> | undefined) {
    this.colorSlots = new Map(Object.entries(saved ?? {}).filter(([, slot]) => Number.isInteger(slot)))
  }

  /** Posición en la paleta (0–7, o -1 = "otras") de cada categoría sin color elegido. */
  readonly autoColorSlots = computed(() => {
    const cats = this.categories()
    const ids = new Set(cats.map(cat => String(cat.id)))
    for (const id of [...this.colorSlots.keys()]) {
      if (!ids.has(id)) this.colorSlots.delete(id)
    }
    const chosen = new Set(cats.filter(cat => cat.color).map(cat => cat.color! - 1))
    for (const cat of cats) {
      const id = String(cat.id)
      if (cat.color) {
        this.colorSlots.delete(id)
        continue
      }
      const current = this.colorSlots.get(id)
      // Se conserva su color salvo que la persona lo haya elegido para otra categoría.
      if (current !== undefined && current >= 0 && !chosen.has(current)) continue
      const used = new Set([...chosen, ...[...this.colorSlots.entries()].filter(([other]) => other !== id).map(([, slot]) => slot)])
      const free = Array.from({ length: PALETTE_SIZE }, (_, i) => i).find(slot => !used.has(slot))
      this.colorSlots.set(id, free ?? -1)
    }
    return Object.fromEntries(this.colorSlots)
  })

  readonly categoryColors = computed(() => {
    const auto = this.autoColorSlots()
    const colors: Record<string, string> = {}
    for (const cat of this.categories()) {
      const slot = cat.color ? cat.color - 1 : auto[String(cat.id)] ?? -1
      colors[String(cat.id)] = slot >= 0 ? `var(--series-${slot + 1})` : 'var(--series-other)'
    }
    return colors
  })

  colorOf(id: string | number): string {
    return this.categoryColors()[String(id)] ?? 'var(--series-other)'
  }

  // ── Resumen ─────────────────────────────────────────────────────────

  /** Resumen del reparto para el bloque principal. */
  readonly allocation = computed(() => {
    const total = this.totalBalance()
    const assignedPct = this.categories().reduce((acc, cat) => acc + cat.percentage, 0)
    const availablePct = Number((100 - assignedPct).toFixed(2))
    const state: 'complete' | 'pending' | 'over' =
      Math.abs(availablePct) < 0.005 ? 'complete' : availablePct > 0 ? 'pending' : 'over'
    // "Todo asignado" se muestra igual en todas las cifras: sin restos de redondeo
    // (p. ej. 100,005% → Asignado 100% y Disponible $0, no 100,01% y $50).
    if (state === 'complete') {
      return {
        total,
        assignedPct: 100,
        assignedAmount: total,
        availablePct: 0,
        availableAmount: 0,
        state,
        unlockedCount: this.unlockedCatGetter().length,
      }
    }
    return {
      total,
      assignedPct,
      assignedAmount: (Math.min(assignedPct, 100) / 100) * total,
      availablePct,
      // Con el porcentaje sin redondear, para que Asignado + Disponible = Balance.
      availableAmount: (Math.abs(100 - assignedPct) / 100) * total,
      state,
      unlockedCount: this.unlockedCatGetter().length,
    }
  })

  totalAssigned = computed(() => {
    return this.categories()
      .reduce((acc, cat) => acc + (cat.assignedAmount || 0), 0);
  })

  totalPercentage = computed(() => {
    const result = Number(this.categories()
      .reduce((acc, cat) => acc - cat.percentage, 0).toFixed(2)) + 100
    return result
  })

  // ── Cambios en categorías ───────────────────────────────────────────
  // Todos cambian la pantalla al instante y luego se guardan. Si el servidor
  // falla, se avisa y se recarga lo guardado: la pantalla nunca miente.

  async distributePercentage(): Promise<void> {
    const unlocked = this.unlockedCatGetter().length
    if (unlocked === 0) return
    this.markAnimatedChange()
    const share = this.totalPercentage() / unlocked
    const updated = this.categories().map(cat => cat.isLocked ? cat : { ...cat, percentage: cat.percentage + share })
    this.categories.set(this.withAmounts(updated))
    const toUpload = updated.filter(cat => !cat.isLocked && this.isRemote(cat.id))
    try {
      await Promise.all(toUpload.map(cat => this.catsRep.update({ percentage: cat.percentage }, cat.id as string)))
    } catch (error) {
      this.resync('No se pudo guardar el reparto. Se recargaron tus datos.', error)
    }
  }

  updateTotalAssigned(newTotal: number) {
    this.totalBalance.set(newTotal);
    this.categories.update(cats => this.withAmounts(cats));
  }

  async updateCategory(id: string | number, changes: Partial<Omit<CategoryInterface, 'id' | 'assignedAmount'>>) {
    this.markAnimatedChange()
    this.categories.update(cats => this.withAmounts(cats.map(cat => cat.id === id ? { ...cat, ...changes } : cat)))
    if (!this.isRemote(id)) return
    // El color vive en este navegador; al servidor solo va lo que su tabla guarda.
    const { color, ...remote } = changes
    if (Object.keys(remote).length === 0) return
    try {
      await this.catsRep.update(remote, id)
    } catch (error) {
      this.resync('No se pudo guardar el cambio. Se recargaron tus datos.', error)
    }
  }

  toggleLock(id: string | number) {
    const cat = this.categories().find(item => item.id === id)
    if (cat) this.updateCategory(id, { isLocked: !cat.isLocked })
  }

  /** Agrega una categoría. Con sesión, la fila usa el id que genera Supabase. */
  async addCategory(draft: CategoryDraft): Promise<void> {
    let category: CategoryInterface
    if (this.remoteUserId) {
      category = { ...(await this.catsRep.create(draft)), color: draft.color }
    } else {
      category = { ...draft, id: crypto.randomUUID(), assignedAmount: 0 }
    }
    // Después del await: la ventana de animación empieza cuando cambian los datos.
    this.markAnimatedChange()
    this.categories.update(cats => this.withAmounts([...cats, category]))
  }

  /** Quita la fila de la pantalla; el borrado en el servidor espera al "Deshacer". */
  removeLocally(id: string | number) {
    this.markAnimatedChange()
    this.categories.update(list => list.filter(cat => cat.id !== id))
    const userId = this.remoteUserId
    if (userId && this.isRemote(id)) {
      const meta = this.readUserMeta(userId)
      this.writeStorage(userMetaKey(userId), { ...meta, pendingDeletes: [...(meta.pendingDeletes ?? []), id] })
    }
  }

  restore(category: CategoryInterface, index: number) {
    this.markAnimatedChange()
    this.forgetPendingDelete(category.id)
    this.categories.update(list => {
      const next = [...list]
      next.splice(Math.min(index, next.length), 0, category)
      return this.withAmounts(next)
    })
  }

  async commitDelete(id: string | number) {
    if (!this.isRemote(id)) return
    try {
      await this.catsRep.deleteCat(id)
      this.forgetPendingDelete(id)
    } catch (error) {
      this.resync('No se pudo eliminar la categoría. Se recargaron tus datos.', error)
    }
  }

  private forgetPendingDelete(id: string | number) {
    const userId = this.remoteUserId
    if (!userId) return
    const meta = this.readUserMeta(userId)
    if (!meta.pendingDeletes?.length) return
    this.writeStorage(userMetaKey(userId), { ...meta, pendingDeletes: meta.pendingDeletes.filter(item => item !== id) })
  }

  importPlan(plan: PlanCategory[]) {
    const current = this.categories()
    const drafts: CategoryDraft[] = plan.map(({ name, percentage }) => ({
      name, percentage, isLocked: false,
      iconName: current.find(cat => cat.name === name)?.iconName ?? 'shopping-cart',
    }))
    return this.replaceDrafts(drafts, 'No se pudo importar el plan.')
  }

  replaceCategories(next: CategoryInterface[], autoColors: Record<string, number> = {}) {
    const drafts: CategoryDraft[] = next.map(({ id, assignedAmount, totalAmount, ...cat }) => ({
      ...cat,
      isLocked: cat.isLocked ?? false,
    }))
    const slots = next.map(cat => autoColors[String(cat.id)])
    return this.replaceDrafts(drafts, 'No se pudo aplicar el preset.', slots)
  }

  /** Primero crea las categorías nuevas y solo después borra las anteriores. */
  private async replaceDrafts(drafts: CategoryDraft[], failure: string, slots: number[] = []): Promise<boolean> {
    if (this.loading() || this.busy()) return false
    const previous = this.categories()
    // Al deshacer, cada categoría recupera también su color automático.
    const keepColors = (ids: (string | number)[]) => ids.forEach((id, i) => {
      const slot = slots[i]
      if (slot !== undefined) this.colorSlots.set(String(id), slot)
    })
    if (!this.remoteUserId) {
      const local = drafts.map(cat => ({ ...cat, id: crypto.randomUUID(), assignedAmount: 0 }))
      keepColors(local.map(cat => cat.id))
      this.markAnimatedChange()
      this.categories.set(this.withAmounts(local))
      return true
    }
    const token = this.loadToken
    this.busy.set(true)
    this.syncError.set(null)
    try {
      const created = await this.catsRep.createMany(drafts)
      if (token !== this.loadToken) return false
      if (created.length !== drafts.length) throw new Error('Faltan categorías en la respuesta del servidor.')
      await this.catsRep.deleteMany(previous.map(cat => cat.id).filter((id): id is string => this.isRemote(id)))
      if (token !== this.loadToken) return false
      keepColors(created.map(cat => cat.id))
      this.markAnimatedChange()
      this.categories.set(this.withAmounts(created.map((cat, i) => ({ ...cat, color: drafts[i].color }))))
      return true
    } catch (error) {
      if (token === this.loadToken) this.resync(`${failure} Se recargaron tus datos.`, error)
      return false
    } finally {
      this.busy.set(false)
    }
  }

  // ── Presets ─────────────────────────────────────────────────────────

  nextPresetName(): string {
    const names = new Set(this.userPresets().map(preset => preset.preset_name))
    let n = this.savedPresets().length + 1
    while (names.has(`Preset ${n}`)) n++
    return `Preset ${n}`
  }

  async savePreset(name: string) {
    if (!this.canSavePreset()) return
    const preset: presetCategoryInterface = {
      preset_id: crypto.randomUUID(),
      // El mismo nombre en pantalla y en el servidor.
      preset_name: name.trim() || this.nextPresetName(),
      categories: this.categories().map(cat => ({ ...cat, assignedAmount: 0 })),
    }
    this.savedPresets.update(presets => [...presets, preset])
    if (!this.remoteUserId) return
    try {
      await this.catsRep.createPreset(preset.preset_id, preset.preset_name, preset.categories)
    } catch (error) {
      console.error(error)
      this.savedPresets.update(presets => presets.filter(item => item.preset_id !== preset.preset_id))
      this.syncError.set('No se pudo guardar el preset.')
    }
  }

  async deletePreset(presetId: string) {
    const before = this.savedPresets()
    this.savedPresets.update(presets => presets.filter(preset => preset.preset_id !== presetId))
    if (!this.remoteUserId) return
    try {
      await this.catsRep.deletePreset(presetId)
    } catch (error) {
      console.error(error)
      this.savedPresets.set(before)
      this.syncError.set('No se pudo eliminar el preset.')
    }
  }

  /** ¿Las categorías actuales son las de este preset (mismos nombres y porcentajes)? */
  matchesPreset(preset: presetCategoryInterface): boolean {
    const current = this.categories()
    if (current.length !== preset.categories.length) return false
    return current.every((cat, i) =>
      cat.name === preset.categories[i].name && Math.abs(cat.percentage - preset.categories[i].percentage) < 0.005)
  }
}
