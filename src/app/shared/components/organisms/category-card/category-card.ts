import { AfterViewInit, Component, DestroyRef, ElementRef, effect, inject, signal, untracked } from '@angular/core';
import { Category } from '../../molecules/category/category';
import { BudgetService } from '../../../../core/services/budget.service';
import { CategoryInterface } from '../../../../core/models/category.model';
import { FormsModule } from '@angular/forms';

/** Tiempo para deshacer un borrado antes de confirmarlo en el servidor. */
const UNDO_MS = 5000;
/** Escalonado entre filas que entran a la vez (preset); tope para no pasar de ~300 ms. */
const STAGGER_MS = 40;
const STAGGER_MAX_MS = 200;

interface PendingDelete {
  category: CategoryInterface;
  index: number;
}

@Component({
  selector: 'app-category-card',
  imports: [Category, FormsModule],
  templateUrl: './category-card.html',
  styleUrl: './category-card.css',
})
export class CategoryCard implements AfterViewInit {
  constructor(public budgetService: BudgetService) {
    // Calcula el retraso de entrada solo para las filas nuevas de este cambio.
    effect(() => {
      const ids = this.budgetService.categories().map(cat => cat.id);
      untracked(() => {
        const delays = new Map<string | number, number>();
        let order = 0;
        for (const id of ids) {
          if (!this.knownIds.has(id)) {
            delays.set(id, Math.min(order * STAGGER_MS, STAGGER_MAX_MS));
            order++;
          }
        }
        this.knownIds = new Set(ids);
        this.enterDelays = delays;
      });
    });
    inject(DestroyRef).onDestroy(() => this.commitPendingDelete());
  }

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private knownIds = new Set<string | number>();
  private enterDelays = new Map<string | number, number>();
  /** Las filas del primer render no se animan: la lista ya estaba ahí. */
  readonly rowsReady = signal(false);

  readonly pendingDelete = signal<PendingDelete | null>(null);
  private undoTimer: ReturnType<typeof setTimeout> | undefined;

  ngAfterViewInit() {
    requestAnimationFrame(() => this.rowsReady.set(true));
  }

  enterDelay(id: string | number) {
    return `${this.enterDelays.get(id) ?? 0}ms`;
  }

  lockCategory(categoryId: string | number) {
    this.budgetService.toggleLock(categoryId);
  }

  editCategory(event: { id: string | number; category: CategoryInterface }) {
    const { name, percentage, color } = event.category;
    this.budgetService.updateCategory(event.id, { name, percentage, color });
  }

  /**
   * Borra de la lista al instante y ofrece "Deshacer" durante 5 s. El borrado en el
   * servidor se confirma cuando el aviso se cierra; si se recarga antes, se confirma
   * al volver a abrir la app (la categoría no reaparece).
   */
  removeCategory(categoryId: string | number) {
    this.commitPendingDelete();
    const cats = this.budgetService.categories();
    const index = cats.findIndex(cat => cat.id === categoryId);
    if (index === -1) return;
    this.pendingDelete.set({ category: cats[index], index });
    this.budgetService.removeLocally(categoryId);
    this.startUndoTimer();
    // El botón borrado desaparece: el foco pasa a "Deshacer".
    setTimeout(() => this.host.nativeElement.querySelector<HTMLButtonElement>('.undo-btn')?.focus());
  }

  undoDelete() {
    const pending = this.pendingDelete();
    if (!pending) return;
    clearTimeout(this.undoTimer);
    this.pendingDelete.set(null);
    this.budgetService.restore(pending.category, pending.index);
    setTimeout(() => this.host.nativeElement
      .querySelector<HTMLButtonElement>(`[aria-label="Editar ${CSS.escape(pending.category.name)}"]`)?.focus());
  }

  dismissUndo() {
    this.commitPendingDelete();
  }

  /** Pausa la cuenta atrás mientras el aviso tiene el puntero o el foco. */
  pauseUndo() {
    clearTimeout(this.undoTimer);
  }

  /**
   * Tras borrar, el foco pasa a "Deshacer". Si se borró con el mouse ese foco no
   * debe congelar la cuenta atrás; con teclado sí (la persona está ahí, leyendo).
   */
  pauseOnKeyboardFocus(event: FocusEvent) {
    if ((event.target as HTMLElement).matches(':focus-visible')) this.pauseUndo();
  }

  resumeUndo() {
    if (this.pendingDelete()) this.startUndoTimer();
  }

  private startUndoTimer() {
    clearTimeout(this.undoTimer);
    this.undoTimer = setTimeout(() => this.commitPendingDelete(), UNDO_MS);
  }

  private commitPendingDelete() {
    clearTimeout(this.undoTimer);
    const pending = this.pendingDelete();
    if (!pending) return;
    this.pendingDelete.set(null);
    this.budgetService.commitDelete(pending.category.id);
  }
}
