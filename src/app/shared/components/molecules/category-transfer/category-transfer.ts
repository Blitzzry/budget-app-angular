import { DecimalPipe } from '@angular/common';
import { Component, ElementRef, computed, inject, output, signal, viewChild } from '@angular/core';
import {
  MAX_CATEGORIES,
  PLAN_FILENAME,
  parsePlan,
  serializePlan,
} from '../../../../core/models/budget-plan';
import type { CategoryInterface } from '../../../../core/models/category.model';
import { BudgetService } from '../../../../core/services/budget.service';
import { Icon } from '../../atoms/icon/icon';

const MAX_FILE_BYTES = 64 * 1024;

export interface PreviousBudget {
  categories: CategoryInterface[];
  autoColors: Record<string, number>;
}

@Component({
  selector: 'app-category-transfer',
  imports: [DecimalPipe, Icon],
  templateUrl: './category-transfer.html',
  styleUrl: './category-transfer.css',
})
export class CategoryTransfer {
  readonly budget = inject(BudgetService);
  readonly imported = output<PreviousBudget>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly disabled = computed(() => this.budget.loading() || this.budget.busy());

  readonly prompt = `Crea un presupuesto mensual con lo que ya sabes de mis ingresos, gastos, deudas y metas. Si te falta información, pregúntame primero. Reparte el 100 % entre un máximo de ${MAX_CATEGORIES} categorías. Genera el archivo ${PLAN_FILENAME} siguiendo este ejemplo. Si no puedes adjuntar el archivo, responde solo con el JSON.`;
  readonly example =
    '{"categories":[{"name":"Hogar","percentage":60},{"name":"Ahorro","percentage":40}]}';
  readonly copyState = signal<'idle' | 'copied' | 'manual'>('idle');
  readonly pasteMode = signal(false);
  readonly file = signal<File | null>(null);
  readonly reading = signal(false);
  readonly text = signal('');
  readonly error = signal('');
  readonly importing = signal(false);
  readonly preview = computed(() => {
    const text = this.text();
    if (!text.trim()) return null;
    try {
      return { ...parsePlan(text), error: '' };
    } catch (error) {
      return { error: (error as Error).message, categories: null, total: 0 };
    }
  });

  open() {
    this.copyState.set('idle');
    this.setMode(false);
    this.dialog().nativeElement.showModal();
  }

  async copyPrompt(content: HTMLElement) {
    try {
      await navigator.clipboard.writeText(`${this.prompt}\n${this.example}`);
      this.copyState.set('copied');
    } catch {
      window.getSelection()?.selectAllChildren(content);
      this.copyState.set('manual');
    }
  }

  exportPlan() {
    const json = serializePlan(this.budget.categories());
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = PLAN_FILENAME;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  setMode(paste: boolean) {
    this.pasteMode.set(paste);
    this.file.set(null);
    this.reading.set(false);
    this.text.set('');
    this.error.set('');
  }

  async attach(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    this.setMode(false);
    this.file.set(file);
    if (!file.name.toLowerCase().endsWith('.json')) {
      this.error.set('Elige un archivo con extensión .json.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      this.error.set('El archivo supera el límite de 64 KB.');
      return;
    }
    this.reading.set(true);
    try {
      const text = await file.text();
      if (this.file() !== file) return;
      if (!text.trim()) this.error.set('El archivo está vacío.');
      this.text.set(text);
    } catch {
      if (this.file() === file) this.error.set('No se pudo leer el archivo. Vuelve a adjuntarlo.');
    } finally {
      if (this.file() === file) this.reading.set(false);
    }
  }

  async confirm() {
    const categories = this.preview()?.categories;
    if (!categories || this.disabled() || this.importing()) return;
    const previous = {
      categories: this.budget.categories(),
      autoColors: this.budget.autoColorSlots(),
    };
    this.importing.set(true);
    try {
      if (await this.budget.importPlan(categories)) {
        this.dialog().nativeElement.close();
        this.imported.emit(previous);
      } else {
        this.error.set(this.budget.syncError() ?? 'No se pudo importar el plan.');
      }
    } finally {
      this.importing.set(false);
    }
  }
}
