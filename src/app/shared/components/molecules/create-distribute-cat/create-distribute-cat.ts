import { Component, computed, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { BudgetService } from '../../../../core/services/budget.service';
import { MAX_CATEGORIES } from '../../../../core/models/budget-plan';
import { Icon } from '../../atoms/icon/icon';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-create-distribute-cat',
  imports: [Icon, FormsModule, DecimalPipe],
  templateUrl: './create-distribute-cat.html',
  styleUrl: './create-distribute-cat.css',
})
export class CreateDistributeCat {
  constructor(public budgetService: BudgetService) {}
  readonly maxCategories = MAX_CATEGORIES;
  name = '';
  percentage: number | null = null;
  error = signal<string | null>(null);
  /** Evita el doble envío (dos clics rápidos creaban dos filas en el servidor). */
  readonly saving = signal(false);
  readonly freePct = computed(() => Math.max(0, this.budgetService.totalPercentage()));
  readonly disabled = computed(() => this.saving() || this.budgetService.loading() || this.budgetService.busy());

  async addCategory() {
    if (this.disabled()) return;
    const name = this.name.trim();
    const percentage = Number(this.percentage) || 0;
    const available = Math.max(0, this.budgetService.totalPercentage());

    if (!name) {
      this.error.set('Escribe un nombre para la categoría.');
      return;
    }
    if (percentage < 0) {
      this.error.set('El porcentaje no puede ser negativo.');
      return;
    }
    if (percentage > available) {
      this.error.set(`Solo queda ${available.toLocaleString('es-CO')}% disponible.`);
      return;
    }

    this.saving.set(true);
    try {
      await this.budgetService.addCategory({
        name,
        percentage,
        isLocked: false,
        iconName: 'shopping-cart'
      });
      this.name = '';
      this.percentage = null;
      this.error.set(null);
    } catch (error) {
      console.error(error);
      this.error.set('No se pudo guardar la categoría. Inténtalo de nuevo.');
    } finally {
      this.saving.set(false);
    }
  }

  clearError() {
    if (this.error()) this.error.set(null);
  }
}
