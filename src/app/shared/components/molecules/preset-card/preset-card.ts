import { Component, DestroyRef, ElementRef, computed, inject, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BudgetService, MAX_USER_PRESETS } from '../../../../core/services/budget.service';
import { CategoryInterface, presetCategoryInterface } from '../../../../core/models/category.model';
import { Icon } from '../../atoms/icon/icon';

/** Tiempo para deshacer un preset aplicado. */
const UNDO_MS = 8000;

interface PresetView {
  preset: presetCategoryInterface;
  isPublic: boolean;
  inUse: boolean;
  segments: { name: string; percentage: number }[];
  summary: string;
  barLabel: string;
}

@Component({
  selector: 'app-preset-card',
  imports: [Icon, FormsModule],
  templateUrl: './preset-card.html',
  styleUrl: './preset-card.css',
})
export class PresetCard {
  constructor(public budgetService: BudgetService) {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.undoTimer));
  }

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly pct = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
  readonly maxPresets = MAX_USER_PRESETS;

  presetName = '';
  /** Preset cuyo borrado espera confirmación. */
  readonly confirmingId = signal<string | null>(null);
  /** Último preset aplicado, con las categorías de antes para poder deshacer. */
  readonly lastApplied = linkedSignal<CategoryInterface[], {
    name: string; previous: CategoryInterface[]; autoColors: Record<string, number>
  } | null>({
    source: () => this.budgetService.categories(),
    computation: () => null,
  });
  private undoTimer: ReturnType<typeof setTimeout> | undefined;

  readonly presets = computed<PresetView[]>(() => this.budgetService.userPresets().map(preset => {
    const segments = preset.categories.map(cat => ({ name: cat.name, percentage: cat.percentage }));
    const total = segments.reduce((acc, seg) => acc + seg.percentage, 0);
    const count = segments.length;
    return {
      preset,
      isPublic: this.budgetService.isPublicPreset(preset),
      inUse: this.budgetService.matchesPreset(preset),
      segments,
      summary: `${count} ${count === 1 ? 'categoría' : 'categorías'} · ${this.pct.format(total)}%`,
      barLabel: segments.map(seg => `${seg.name} ${this.pct.format(seg.percentage)}%`).join(', '),
    };
  }));

  readonly savedCount = computed(() => this.budgetService.savedPresets().length);

  async apply(view: PresetView) {
    if (view.inUse || this.budgetService.busy()) return;
    const previous = this.budgetService.categories();
    const autoColors = { ...this.budgetService.autoColorSlots() };
    if (!await this.budgetService.replaceCategories(view.preset.categories)) return;
    this.lastApplied.set({ name: view.preset.preset_name, previous, autoColors });
    clearTimeout(this.undoTimer);
    this.undoTimer = setTimeout(() => this.lastApplied.set(null), UNDO_MS);
    // "Usar" desaparece (el preset queda en uso): el foco pasa a "Deshacer".
    setTimeout(() => this.host.nativeElement.querySelector<HTMLButtonElement>('.applied .undo-btn')?.focus());
  }

  async undoApply() {
    const last = this.lastApplied();
    if (!last) return;
    clearTimeout(this.undoTimer);
    this.lastApplied.set(null);
    await this.budgetService.replaceCategories(last.previous, last.autoColors);
  }

  save() {
    if (!this.budgetService.canSavePreset()) return;
    this.budgetService.savePreset(this.presetName);
    this.presetName = '';
  }

  askDelete(presetId: string) {
    this.confirmingId.set(presetId);
    // El botón de la papelera desaparece: el foco pasa a "Eliminar".
    setTimeout(() => this.host.nativeElement.querySelector<HTMLButtonElement>('.confirm-delete')?.focus());
  }

  cancelDelete(presetId: string) {
    this.confirmingId.set(null);
    setTimeout(() => this.host.nativeElement
      .querySelector<HTMLButtonElement>(`[data-delete="${CSS.escape(presetId)}"]`)?.focus());
  }

  async confirmDelete(presetId: string) {
    this.confirmingId.set(null);
    await this.budgetService.deletePreset(presetId);
  }
}
